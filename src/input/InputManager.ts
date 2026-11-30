// =============================================================
//  InputManager.ts — タッチ（バーチャルプロポ）/ キーボード / ゲームパッド / USB-RCプロポ
//  すべてを StickPair（物理スティック位置）→ モード変換 → FlightInput に統一する
// =============================================================
import { FlightInput, StickPair, ActionButton, mapSticks, shapeAxis, emptyInput, stickLabels } from './types';
import type { Settings } from '../save/settings';
import { t } from '../core/i18n';

interface TouchStick {
  side: 'left' | 'right';
  el: HTMLDivElement;
  base: HTMLDivElement;
  knob: HTMLDivElement;
  labels: HTMLDivElement[];
  pointerId: number | null;
  cx: number; cy: number; radius: number;
  x: number; y: number;
  /** 非自動復帰で保持する縦軸 */
  heldY: number;
}

const KEY_LEFT = { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] };
const KEY_RIGHT = { up: ['ArrowUp', 'KeyI'], down: ['ArrowDown', 'KeyK'], left: ['ArrowLeft', 'KeyJ'], right: ['ArrowRight', 'KeyL'] };
const KEY_ACTIONS: Record<string, ActionButton> = {
  Space: 'item', KeyC: 'camera', Escape: 'pause', KeyP: 'pause', KeyR: 'reset', KeyF: 'shutter', KeyV: 'photoMode',
  Enter: 'confirm', Backspace: 'back', KeyM: 'map', KeyE: 'zoomIn', KeyQ: 'zoomOut',
};
const PAD_ACTIONS: [number, ActionButton][] = [[0, 'item'], [1, 'back'], [3, 'camera'], [2, 'reset'], [9, 'pause'], [7, 'shutter'], [5, 'zoomIn'], [4, 'zoomOut'], [8, 'map'], [6, 'photoMode']];

export type InputSource = 'touch' | 'keyboard' | 'gamepad';

export class InputManager {
  settings: Settings;
  /** 現在のスティック位置（-1..1） */
  sticks: StickPair = { lx: 0, ly: 0, rx: 0, ry: 0 };
  /** 整形済みの機体入力 */
  flight: FlightInput = emptyInput();
  lastSource: InputSource = 'keyboard';
  enabled = true;
  /** スティックUI表示 */
  sticksVisible = false;

  private keys = new Set<string>();
  private kb: StickPair = { lx: 0, ly: 0, rx: 0, ry: 0 };
  private pad: StickPair = { lx: 0, ly: 0, rx: 0, ry: 0 };
  private padDirect: FlightInput | null = null;
  private pressed = new Set<ActionButton>();
  private padPrev: boolean[] = [];
  private touch: TouchStick[] = [];
  private root: HTMLDivElement;
  private listeners: ((a: ActionButton) => void)[] = [];
  gamepadInfo: { id: string; axes: number[]; buttons: number[] } | null = null;
  /** スロットル（キーボード・非自動復帰時）の保持値 */
  private kbThrottleHold = -1;

  constructor(settings: Settings, uiRoot: HTMLElement) {
    this.settings = settings;
    this.root = document.createElement('div');
    this.root.className = 'sticks-layer';
    uiRoot.appendChild(this.root);
    this.touch = [this.makeStick('left'), this.makeStick('right')];
    this.applyLayout();
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
    window.addEventListener('resize', () => this.applyLayout());
  }

  onAction(fn: (a: ActionButton) => void) { this.listeners.push(fn); }
  /** UIボタンなどから押下を通知 */
  press(a: ActionButton) {
    this.pressed.add(a);
    for (const l of this.listeners) l(a);
  }
  /** このフレームで押されたか（取得で消費） */
  consume(a: ActionButton) { const had = this.pressed.has(a); this.pressed.delete(a); return had; }
  clearPressed() { this.pressed.clear(); }

  /** 設定変更時：入力を一度リセット */
  reset() {
    this.releaseAll();
    this.kbThrottleHold = -1;
    for (const s of this.touch) s.heldY = this.isThrottleAxis(s.side) && this.settings.throttleHold ? -1 : 0;
    this.applyLayout();
  }
  releaseAll() {
    this.keys.clear();
    this.kb = { lx: 0, ly: 0, rx: 0, ry: 0 };
    for (const s of this.touch) { s.pointerId = null; s.x = 0; s.y = this.holdY(s); this.renderStick(s); s.el.classList.remove('active'); }
  }
  private isThrottleAxis(side: 'left' | 'right') {
    return (this.settings.stickMode === 2) === (side === 'left');
  }
  private holdY(s: TouchStick) {
    return this.settings.throttleHold && this.settings.assist === 'expert' && this.isThrottleAxis(s.side) ? s.heldY : 0;
  }

  // ---------------- キーボード ----------------
  private onKey(e: KeyboardEvent, down: boolean) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (down) {
      if (!this.keys.has(e.code) && KEY_ACTIONS[e.code]) this.press(KEY_ACTIONS[e.code]);
      this.keys.add(e.code);
      this.lastSource = 'keyboard';
    } else this.keys.delete(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Backspace') e.preventDefault();
  }
  private keyAxis(neg: string[], pos: string[]) {
    let v = 0;
    for (const k of pos) if (this.keys.has(k)) v += 1;
    for (const k of neg) if (this.keys.has(k)) v -= 1;
    return Math.max(-1, Math.min(1, v));
  }
  private updateKeyboard(dt: number) {
    const fine = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 0.45 : 1;
    const ramp = (cur: number, target: number) => {
      const rate = target === 0 ? 9 : 5;
      const d = target - cur;
      const step = rate * dt;
      return Math.abs(d) < step ? target : cur + Math.sign(d) * step;
    };
    const tl = { x: this.keyAxis(KEY_LEFT.left, KEY_LEFT.right) * fine, y: this.keyAxis(KEY_LEFT.down, KEY_LEFT.up) * fine };
    const tr = { x: this.keyAxis(KEY_RIGHT.left, KEY_RIGHT.right) * fine, y: this.keyAxis(KEY_RIGHT.down, KEY_RIGHT.up) * fine };
    this.kb.lx = ramp(this.kb.lx, tl.x); this.kb.rx = ramp(this.kb.rx, tr.x);
    const holdThrottle = this.settings.throttleHold && this.settings.assist === 'expert';
    const thrLeft = this.settings.stickMode === 2;
    if (holdThrottle) {
      const ty = thrLeft ? tl.y : tr.y;
      this.kbThrottleHold = Math.max(-1, Math.min(1, this.kbThrottleHold + ty * dt * 0.9));
      if (thrLeft) { this.kb.ly = this.kbThrottleHold; this.kb.ry = ramp(this.kb.ry, tr.y); }
      else { this.kb.ry = this.kbThrottleHold; this.kb.ly = ramp(this.kb.ly, tl.y); }
    } else {
      this.kb.ly = ramp(this.kb.ly, tl.y); this.kb.ry = ramp(this.kb.ry, tr.y);
    }
  }

  // ---------------- ゲームパッド / RCプロポ ----------------
  private updateGamepad() {
    this.padDirect = null;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) { this.gamepadInfo = null; this.pad = { lx: 0, ly: 0, rx: 0, ry: 0 }; return; }
    this.gamepadInfo = { id: gp.id, axes: gp.axes.slice(), buttons: gp.buttons.map((b) => b.value) };
    const map = this.settings.gamepad;
    const read = (i: number) => {
      const ax = map.axes[i];
      let v = gp!.axes[ax] ?? 0;
      const c = map.calib[i] || [-1, 0, 1];
      v = v >= c[1] ? (v - c[1]) / Math.max(1e-3, c[2] - c[1]) : (v - c[1]) / Math.max(1e-3, c[1] - c[0]);
      v = Math.max(-1, Math.min(1, v));
      return map.invert[i] ? -v : v;
    };
    if (map.type === 'sticks') {
      const p = { lx: read(0), ly: read(1), rx: read(2), ry: read(3) };
      if (Math.abs(p.lx) + Math.abs(p.ly) + Math.abs(p.rx) + Math.abs(p.ry) > 0.3) this.lastSource = 'gamepad';
      this.pad = p;
    } else {
      // チャンネル直接割り当て（RCプロポ）
      this.padDirect = { throttle: read(0), pitch: read(1), yaw: read(2), roll: read(3) };
      this.lastSource = 'gamepad';
      // 表示用に物理スティック位置へ逆変換
      const f = this.padDirect;
      this.pad = this.settings.stickMode === 1
        ? { lx: f.yaw, ly: f.pitch, rx: f.roll, ry: f.throttle }
        : { lx: f.yaw, ly: f.throttle, rx: f.roll, ry: f.pitch };
    }
    gp.buttons.forEach((b, i) => {
      const was = this.padPrev[i];
      if (b.pressed && !was) {
        const a = PAD_ACTIONS.find((x) => x[0] === i);
        if (a) this.press(a[1]);
        if (i === 12 || i === 13 || i === 14 || i === 15) window.dispatchEvent(new CustomEvent('pad-nav', { detail: i }));
        this.lastSource = 'gamepad';
      }
      this.padPrev[i] = b.pressed;
    });
  }

  // ---------------- タッチ（バーチャルプロポ） ----------------
  private makeStick(side: 'left' | 'right'): TouchStick {
    const el = document.createElement('div');
    el.className = `vstick vstick-${side}`;
    const base = document.createElement('div'); base.className = 'vstick-base';
    const knob = document.createElement('div'); knob.className = 'vstick-knob';
    base.appendChild(knob);
    const labels: HTMLDivElement[] = [];
    for (const pos of ['top', 'bottom', 'left', 'right']) {
      const l = document.createElement('div'); l.className = `vstick-label ${pos}`; base.appendChild(l); labels.push(l);
    }
    // 練習用ガイド：倒す方向の矢印と、見本として動く半透明のつまみ
    const guide = document.createElement('div'); guide.className = 'vstick-guide';
    guide.innerHTML = '<div class="g-ghost"></div><svg class="g-arrow" viewBox="0 0 40 40"><path d="M20 3 L35 22 L26 22 L26 37 L14 37 L14 22 L5 22 Z"/></svg>';
    base.appendChild(guide);
    el.appendChild(base);
    this.root.appendChild(el);
    const s: TouchStick = { side, el, base, knob, labels, pointerId: null, cx: 0, cy: 0, radius: 60, x: 0, y: 0, heldY: 0 };
    const zone = document.createElement('div');
    zone.className = `vstick-zone vstick-zone-${side}`;
    this.root.insertBefore(zone, this.root.firstChild);
    const down = (e: PointerEvent) => {
      if (!this.sticksVisible || s.pointerId !== null) return;
      e.preventDefault();
      s.pointerId = e.pointerId;
      try { zone.setPointerCapture(e.pointerId); } catch { /* noop */ }
      this.lastSource = 'touch';
      if (this.settings.floatingSticks) {
        const r = this.root.getBoundingClientRect();
        s.cx = e.clientX - r.left; s.cy = e.clientY - r.top;
        // スロットル保持中は縦位置を維持するため、基準点を補正
        s.cy += this.holdY(s) * s.radius;
        this.placeStick(s);
      }
      el.classList.add('active');
      move(e);
    };
    const move = (e: PointerEvent) => {
      if (s.pointerId !== e.pointerId) return;
      e.preventDefault();
      const r = this.root.getBoundingClientRect();
      let dx = (e.clientX - r.left - s.cx) / s.radius, dy = -(e.clientY - r.top - s.cy) / s.radius;
      const l = Math.hypot(dx, dy);
      // 正方形ゲート風（実機プロポに近い）: 各軸を独立にクランプ
      if (l > 1.42) { dx /= l / 1.42; dy /= l / 1.42; }
      s.x = Math.max(-1, Math.min(1, dx));
      s.y = Math.max(-1, Math.min(1, dy));
      if (this.holdY(s) !== 0 || (this.settings.throttleHold && this.settings.assist === 'expert' && this.isThrottleAxis(s.side))) s.heldY = s.y;
      this.renderStick(s);
    };
    const up = (e: PointerEvent) => {
      if (s.pointerId !== e.pointerId) return;
      s.pointerId = null;
      s.x = 0; s.y = this.holdY(s);
      el.classList.remove('active');
      if (this.settings.floatingSticks) this.applyLayout();
      this.renderStick(s);
    };
    zone.addEventListener('pointerdown', down);
    zone.addEventListener('pointermove', move);
    zone.addEventListener('pointerup', up);
    zone.addEventListener('pointercancel', up);
    zone.addEventListener('lostpointercapture', up);
    return s;
  }
  private placeStick(s: TouchStick) {
    s.el.style.left = `${s.cx}px`;
    s.el.style.top = `${s.cy}px`;
  }
  applyLayout() {
    const st = this.settings;
    const w = this.root.clientWidth || window.innerWidth, h = this.root.clientHeight || window.innerHeight;
    const short = Math.min(w, h);
    const size = Math.max(90, Math.min(190, short * 0.3)) * st.stickSize;
    // 端末の安全領域（ノッチ・パンチホール・ホームバー）と、スティック横の操作ラベルの幅を考えて、画面からはみ出さない位置に置く
    const safe = this.safeInsets();
    const labW = st.stickLabels ? 50 : 8, labH = st.stickLabels ? 20 : 6;
    const margin = size * 0.5 + labW + 6 + (st.stickOffsetX - 1) * size * 0.62;
    const bottom = size * 0.5 + labH + 6 + Math.max(0, st.stickOffsetY - 1) * size * 0.62;
    for (const s of this.touch) {
      s.radius = size * 0.42;
      s.base.style.width = s.base.style.height = `${size}px`;
      s.knob.style.width = s.knob.style.height = `${size * 0.42}px`;
      s.cx = s.side === 'left' ? margin + safe.l : w - margin - safe.r;
      s.cy = h - bottom - safe.b;
      this.placeStick(s);
      s.el.style.opacity = String(st.stickOpacity);
      this.renderStick(s);
    }
    this.updateLabels();
  }
  /** CSS の env(safe-area-inset-*)（--sal 等）を数値で取得 */
  private safeInsets() {
    const p = document.createElement('div');
    p.style.cssText = 'position:fixed;visibility:hidden;padding-left:var(--sal,0px);padding-right:var(--sar,0px);padding-bottom:var(--sab,0px)';
    (document.getElementById('ui') || document.body).appendChild(p);
    const cs = getComputedStyle(p);
    const r = { l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0 };
    p.remove();
    return r;
  }
  updateLabels() {
    const lab = stickLabels(this.settings.stickMode);
    const name: Record<string, [string, string]> = {
      throttle: [t('stick.up'), t('stick.down')], pitch: [t('stick.fwd'), t('stick.back')],
      yaw: [t('stick.yawL'), t('stick.yawR')], roll: [t('stick.left'), t('stick.right')],
    };
    for (const s of this.touch) {
      const m = lab[s.side];
      const [top, bottom] = name[m.y], [left, right] = name[m.x];
      const texts = [top, bottom, left, right];
      s.labels.forEach((l, i) => { l.textContent = texts[i]; l.style.display = this.settings.stickLabels ? '' : 'none'; });
      s.el.dataset.y = m.y; s.el.dataset.x = m.x;
    }
  }
  private renderStick(s: TouchStick) {
    const r = s.radius;
    s.knob.style.transform = `translate(calc(-50% + ${s.x * r}px), calc(-50% + ${-s.y * r}px))`;
  }
  setSticksVisible(v: boolean) {
    this.sticksVisible = v;
    this.root.classList.toggle('visible', v);
    if (!v) this.releaseAll();
  }
  /** 練習ガイド用：指定軸を光らせる */
  highlight(axes: ('throttle' | 'pitch' | 'yaw' | 'roll')[]) {
    const lab = stickLabels(this.settings.stickMode);
    for (const s of this.touch) {
      const m = lab[s.side];
      const hy = axes.includes(m.y as never), hx = axes.includes(m.x as never);
      s.el.classList.toggle('hl-y', hy);
      s.el.classList.toggle('hl-x', hx);
    }
  }
  /** 練習モード：どの軸をどちらへ倒すべきかを矢印と見本アニメで示す（値は -1/0/+1） */
  guide(dirs: Partial<Record<'throttle' | 'pitch' | 'yaw' | 'roll', number>> | null) {
    const lab = stickLabels(this.settings.stickMode);
    for (const s of this.touch) {
      const m = lab[s.side];
      const dx = dirs ? Math.sign(dirs[m.x] || 0) : 0, dy = dirs ? Math.sign(dirs[m.y] || 0) : 0;
      const key = `${dx},${dy}`;
      if (s.el.dataset.guide === key) continue;
      s.el.dataset.guide = key;
      s.el.classList.toggle('guiding', !!(dx || dy));
      const k = dx && dy ? 0.72 : 1;
      s.el.style.setProperty('--gx', `${dx * s.radius * k}px`);
      s.el.style.setProperty('--gy', `${-dy * s.radius * k}px`);
      s.el.style.setProperty('--ga', `${Math.atan2(dx, dy) * 180 / Math.PI}deg`);
    }
  }
  /** スティック要素（練習モードの説明用） */
  getStickElements() { return this.touch.map((s) => s.el); }

  // ---------------- 毎フレーム ----------------
  update(dt: number) {
    this.updateKeyboard(dt);
    this.updateGamepad();
    const [L, R] = this.touch;
    const pick = (a: number, b: number, c: number) => {
      // 一番大きい入力を採用（複数機器の同時使用を許容）
      let v = a; if (Math.abs(b) > Math.abs(v)) v = b; if (Math.abs(c) > Math.abs(v)) v = c; return v;
    };
    const holdL = this.holdY(L), holdR = this.holdY(R);
    const tl = { x: L.pointerId !== null ? L.x : 0, y: L.pointerId !== null ? L.y : holdL };
    const tr = { x: R.pointerId !== null ? R.x : 0, y: R.pointerId !== null ? R.y : holdR };
    const st = this.sticks;
    st.lx = pick(tl.x, this.kb.lx, this.pad.lx);
    st.ly = pick(tl.y, this.kb.ly, this.pad.ly);
    st.rx = pick(tr.x, this.kb.rx, this.pad.rx);
    st.ry = pick(tr.y, this.kb.ry, this.pad.ry);
    // 自動復帰しないスロットルを使う上級設定では、未操作時は底（-1）にする
    const set = this.settings;
    if (!this.enabled) { this.flight.throttle = this.flight.pitch = this.flight.yaw = this.flight.roll = 0; return; }
    const raw = this.padDirect && this.lastSource === 'gamepad' ? { ...this.padDirect } : mapSticks(st, set.stickMode, emptyInput());
    const dz = set.deadzone, ex = set.expo, se = set.sensitivity;
    this.flight.pitch = shapeAxis(raw.pitch, dz, ex, se);
    this.flight.roll = shapeAxis(raw.roll, dz, ex, se);
    this.flight.yaw = shapeAxis(raw.yaw, dz, ex * 0.5, se);
    // スロットルは Expo を弱めに（上昇下降の微調整を残す）
    const holdMode = set.throttleHold && set.assist === 'expert';
    this.flight.throttle = holdMode ? raw.throttle : shapeAxis(raw.throttle, dz, ex * 0.3, 1);
    // 表示更新（キーボード・パッド入力もプロポに反映して学習しやすくする）
    for (const s of this.touch) {
      if (s.pointerId !== null) continue;
      const x = s.side === 'left' ? st.lx : st.rx, y = s.side === 'left' ? st.ly : st.ry;
      if (x !== s.x || y !== s.y) { s.x = x; s.y = y; this.renderStick(s); }
    }
  }
}
