import { BUILD_CONFIG } from '../config/build';
// =============================================================
//  UI.ts — 画面レイヤー管理・ダイアログ・トースト・メニュー操作（キー/パッド）
// =============================================================
import { h, clear, svg } from './dom';
import { ICON, IconName } from './icons';
import css from './style.css';
import type { AudioSystem } from '../audio/AudioSystem';

export interface ScreenHandle { el: HTMLElement; onBack?: () => void; }

export class UI {
  root: HTMLElement;
  screenLayer: HTMLDivElement;
  hudLayer: HTMLDivElement;
  modalLayer: HTMLDivElement;
  toastLayer: HTMLDivElement;
  curtain: HTMLDivElement;
  current: ScreenHandle | null = null;
  private stack: ScreenHandle[] = [];
  audio: AudioSystem | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    // 体験版表示（どの画面でも端に小さく常時表示。BUILD_CONFIG で一元管理）
    if (BUILD_CONFIG.isDemo) { const b = document.createElement('div'); b.className = 'demo-badge'; b.textContent = BUILD_CONFIG.demoLabel; document.body.appendChild(b); }
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    this.hudLayer = h('div', { class: 'layer hud-layer' });
    this.screenLayer = h('div', { class: 'layer screen-layer' });
    this.modalLayer = h('div', { class: 'layer modal-layer' });
    this.toastLayer = h('div', { class: 'layer toasts' });
    this.curtain = h('div', { class: 'layer curtain' });
    const rot = h('div', { class: 'rotate-prompt' }, h('div', { class: 'phone' }), h('div', null, 'スマートフォンを横向きにしてください'), h('div', { style: 'font-size:14px;opacity:.8' }, 'このゲームは横画面で遊ぶように作られています'));
    root.append(this.hudLayer, this.screenLayer, this.modalLayer, this.toastLayer, this.curtain, rot);
    // クリック音
    root.addEventListener('pointerdown', (e) => {
      const t = (e.target as HTMLElement).closest('.btn,.mode-tile,.list-item,.card[data-click],.seg button,.tabs button,.q-choice');
      if (t && !t.classList.contains('silent')) this.audio?.sfx('click');
    });
    this.initNav();
  }

  /** 画面を切り替え（スタックを置き換え） */
  setScreen(s: ScreenHandle | null) {
    clear(this.screenLayer);
    this.stack = [];
    this.current = s;
    if (s) { this.screenLayer.appendChild(s.el); this.stack.push(s); this.autoFocus(s.el); }
  }
  /** 画面を重ねる（オプション等） */
  pushScreen(s: ScreenHandle) {
    if (this.current) this.current.el.style.display = 'none';
    this.screenLayer.appendChild(s.el);
    this.stack.push(s);
    this.current = s;
    this.autoFocus(s.el);
  }
  popScreen() {
    const s = this.stack.pop();
    if (s) s.el.remove();
    this.current = this.stack[this.stack.length - 1] || null;
    if (this.current) { this.current.el.style.display = ''; this.autoFocus(this.current.el); }
  }
  hasScreen() { return this.stack.length > 0; }
  setHud(el: HTMLElement | null) { clear(this.hudLayer); if (el) this.hudLayer.appendChild(el); }

  async fade(fn: () => void | Promise<void>) {
    this.curtain.classList.add('on');
    await new Promise((r) => setTimeout(r, 260));
    await fn();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    this.curtain.classList.remove('on');
  }

  private toastQueue: { text: string; icon: IconName; kind: string }[] = [];
  toast(text: string, icon: IconName = 'star', kind = '') {
    // 同じ文言が表示中・待ち中なら重ねない
    for (const c of Array.from(this.toastLayer.children)) if (!c.classList.contains('out') && c.textContent === text) return;
    if (this.toastQueue.some((q) => q.text === text)) return;
    // 背の低い画面（スマホ横＋ブラウザのバー）では 1 つずつ順番に。画面の内容やボタンを覆わない
    const short = (window.visualViewport?.height ?? innerHeight) < 420;
    const max = short ? 1 : 3;
    if (this.toastLayer.querySelectorAll('.toast:not(.out)').length >= max) {
      if (short) { if (this.toastQueue.length < 6) this.toastQueue.push({ text, icon, kind }); return; }
      this.toastLayer.firstElementChild!.remove();
    }
    const el = h('div', { class: `toast ${kind}` }, svg(ICON[icon]), h('span', null, text));
    this.toastLayer.appendChild(el);
    const life = (kind === 'ach' ? 3200 : 2200) * (short ? 0.8 : 1);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); const n = this.toastQueue.shift(); if (n) this.toast(n.text, n.icon, n.kind); }, 320); }, life);
  }

  confirm(message: string, yes = 'はい', no = 'いいえ', title?: string): Promise<boolean> {
    return new Promise((res) => {
      const close = (v: boolean) => { bg.remove(); res(v); };
      const bg = h('div', { class: 'modal-bg' },
        h('div', { class: 'panel dialog' },
          title ? h('h3', null, title) : null,
          h('div', { class: 'msg' }, message),
          h('div', { class: 'btns' },
            h('button', { class: 'btn white', onclick: () => close(false) }, no),
            h('button', { class: 'btn coral', onclick: () => close(true) }, yes))));
      this.modalLayer.appendChild(bg);
      this.autoFocus(bg);
    });
  }
  alert(message: string | HTMLElement, title?: string, ok = 'OK'): Promise<void> {
    return new Promise((res) => {
      const bg = h('div', { class: 'modal-bg' },
        fitDialog(h('div', { class: 'panel dialog' }, title ? h('h3', null, title) : null, h('div', { class: 'msg' }, message),
          h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { bg.remove(); res(); } }, ok)))));
      this.modalLayer.appendChild(bg);
      this.autoFocus(bg);
    });
  }
  /** 任意の要素をモーダル表示。閉じる関数を返す */
  modal(content: HTMLElement, onClose?: () => void) {
    const bg = h('div', { class: 'modal-bg' }, fitDialog(content));
    const close = () => { bg.remove(); onClose?.(); };
    this.modalLayer.appendChild(bg);
    this.autoFocus(bg);
    return close;
  }
  hasModal() { return this.modalLayer.childElementCount > 0; }
  clearModals() { clear(this.modalLayer); }

  // ---------------- キーボード／パッドでのメニュー操作 ----------------
  private focusables(): HTMLElement[] {
    const scope = this.modalLayer.lastElementChild as HTMLElement || this.current?.el;
    if (!scope) return [];
    return Array.from(scope.querySelectorAll<HTMLElement>('.btn:not([disabled]),.mode-tile,.list-item,.card[data-click],.q-choice:not(.out),.seg button,.tabs button,input'))
      .filter((e) => e.offsetParent !== null);
  }
  private autoFocus(el: HTMLElement) {
    // タッチ操作時は自動フォーカスしない（フォーカス枠が邪魔になるため）
    if (matchMedia('(pointer:coarse)').matches) return;
    requestAnimationFrame(() => {
      const f = el.querySelector<HTMLElement>('[data-autofocus]') || null;
      if (f) f.focus({ preventScroll: true });
    });
  }
  private move(dx: number, dy: number) {
    const list = this.focusables();
    if (!list.length) return;
    const cur = document.activeElement as HTMLElement;
    if (!cur || !list.includes(cur)) { list[0].focus(); return; }
    const r0 = cur.getBoundingClientRect();
    const cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    let best: HTMLElement | null = null, bestScore = Infinity;
    for (const e of list) {
      if (e === cur) continue;
      const r = e.getBoundingClientRect();
      const ex = r.left + r.width / 2, ey = r.top + r.height / 2;
      const vx = ex - cx, vy = ey - cy;
      const along = vx * dx + vy * dy;
      if (along <= 4) continue;
      const perp = Math.abs(vx * dy - vy * dx);
      const score = along + perp * 2.2;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); this.audio?.sfx('hover'); }
  }
  private initNav() {
    window.addEventListener('keydown', (e) => {
      if (!this.hasScreen() && !this.hasModal()) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' && e.key !== 'Escape' && e.key !== 'Enter') return;
      const k = e.key;
      if (k === 'ArrowUp') { this.move(0, -1); e.preventDefault(); }
      else if (k === 'ArrowDown') { this.move(0, 1); e.preventDefault(); }
      else if (k === 'ArrowLeft') { this.move(-1, 0); e.preventDefault(); }
      else if (k === 'ArrowRight') { this.move(1, 0); e.preventDefault(); }
      else if (k === 'Escape' || k === 'Backspace') {
        if (tag === 'INPUT' && k === 'Backspace') return;
        if (this.hasModal()) { const b = this.modalLayer.lastElementChild?.querySelector<HTMLElement>('.btn.white,.btn[data-close]'); b?.click(); }
        else this.current?.onBack?.();
      }
    });
    window.addEventListener('pad-nav', (e) => {
      if (!this.hasScreen() && !this.hasModal()) return;
      const i = (e as CustomEvent).detail as number;
      if (i === 12) this.move(0, -1); else if (i === 13) this.move(0, 1); else if (i === 14) this.move(-1, 0); else if (i === 15) this.move(1, 0);
    });
  }
  /** パッドのA/Bボタン（ゲームから呼ぶ） */
  padConfirm() { const a = document.activeElement as HTMLElement; if (a && this.focusables().includes(a)) a.click(); else this.move(0, 1); }
  padBack() {
    if (this.hasModal()) { const b = this.modalLayer.lastElementChild?.querySelector<HTMLElement>('.btn.white,.btn[data-close]'); b?.click(); }
    else this.current?.onBack?.();
  }
}

/** ボタン生成ヘルパー */
/**
 * ダイアログを「本文（はみ出す分だけ中でスクロール）＋ボタン行（常に下端に表示）」の形に組み替える。
 * 画面の高さが足りなくても、ボタンが画面外に押し出されて進めなくなることがないようにする（全ダイアログ共通）。
 */
export function fitDialog(el: HTMLElement) {
  if (!el.classList.contains('dialog') || el.querySelector(':scope > .dlg-body')) return el;
  const kids = Array.from(el.children) as HTMLElement[];
  const foot = kids.filter((k) => k.classList.contains('btns'));
  const lastBtns = foot[foot.length - 1];
  const head = kids.filter((k) => k.classList.contains('dlg-head'));
  const body = h('div', { class: 'dlg-body' });
  for (const k of kids) if (k !== lastBtns && !head.includes(k)) body.appendChild(k);
  el.insertBefore(body, lastBtns || null);
  if (lastBtns) lastBtns.classList.add('dlg-foot');
  const more = () => body.classList.toggle('more', body.scrollHeight > body.clientHeight + 4 && body.scrollTop + body.clientHeight < body.scrollHeight - 4);
  body.addEventListener('scroll', more, { passive: true });
  requestAnimationFrame(() => requestAnimationFrame(more));
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(more).observe(body);
  return el;
}
export function btn(label: string | null, onClick: () => void, opts: { icon?: IconName; cls?: string; autofocus?: boolean; disabled?: boolean; title?: string } = {}) {
  const b = h('button', { class: `btn ${opts.cls || ''} ${label ? '' : 'icon-only'}`, onclick: (e: Event) => { e.stopPropagation(); if (!(e.currentTarget as HTMLElement).hasAttribute('disabled')) onClick(); }, title: opts.title || label || '' },
    opts.icon ? svg(ICON[opts.icon]) : null, label ? h('span', null, label) : null);
  if (opts.autofocus) b.dataset.autofocus = '1';
  if (opts.disabled) b.setAttribute('disabled', '');
  // アイコンだけのボタンにも読み上げ用の名前を付ける
  if (!label) { const nm = opts.title || ICON_NAME[opts.icon || ''] || ''; if (nm) { b.setAttribute('aria-label', nm); if (!b.title) b.title = nm; } }
  return b;
}
const ICON_NAME: Record<string, string> = { back: '戻る', pause: '一時停止', retry: 'やり直し', home: 'タイトルへ', camera: 'カメラ', eye: '視点切り替え', map: '地図', flag: 'ミッション', fullscreen: '全画面', close: '閉じる', next: '次へ', play: 'スタート', gear: '設定', plus: '拡大', minus: '縮小', zoomIn: '拡大', zoomOut: '縮小', photo: '写真を撮る', album: 'アルバム', reset: 'やり直し', quiz: 'クイズ' };
export function stars(n: number, max = 3) {
  const s = h('span', { class: 'stars' });
  for (let i = 0; i < max; i++) s.appendChild(svg(ICON.star, `icon ${i < n ? 'on' : ''}`));
  return s;
}

/** 説明の開閉（普段は「i」ボタンだけ。押したときに説明を表示） */
export function infoToggle(label: string, ...content: (HTMLElement | string | null)[]) {
  const panel = document.createElement('div');
  panel.className = 'info-panel';
  panel.append(...(content.filter((c) => c !== null) as (HTMLElement | string)[]));
  const b = document.createElement('button');
  b.className = 'info-toggle';
  b.innerHTML = `<i>i</i><span></span>`;
  (b.querySelector('span') as HTMLElement).textContent = label;
  const wrap = document.createElement('div');
  wrap.className = 'info-wrap';
  b.onclick = (e) => { e.stopPropagation(); wrap.classList.toggle('open'); };
  wrap.append(b, panel);
  return wrap;
}
