import { Diagnostics } from './Diagnostics';
// =============================================================
//  Game.ts — ゲーム全体の管理（シーン切替・ループ・各サブシステム）
// =============================================================
import { Renderer } from '../engine/renderer';
import { MeshBuilder } from '../engine/geometry';
import { onViewportChange } from '../core/viewport';
import { Particles } from '../engine/particles';
import { InputManager } from '../input/InputManager';
import { AudioSystem } from '../audio/AudioSystem';
import { SaveManager } from '../save/SaveManager';
import { UI } from '../ui/UI';
import { Progress } from './Progress';
import { CameraRig } from './CameraRig';
import { ActionButton } from '../input/types';
import dronesData from '../../data/drones.json';
import type { DroneSpec } from '../flight/FlightModel';
import type { DroneLook } from '../world/DroneModels';
import { setLanguage } from '../core/i18n';

export interface Scene {
  name: string;
  enter(): void | Promise<void>;
  exit(): void;
  update(dt: number): void;
  render(dt: number): void;
  /** 一時停止（バックグラウンド移行時など） */
  pause?(): void;
  onAction?(a: ActionButton): void;
  paused?: boolean;
}

export type DroneDef = DroneSpec & { nameEn: string; category: string; description: string; shape: string; color: string; accent: string; glow: string; unlock: { type: string; value?: number | string } };
export const DRONES: DroneDef[] = dronesData.drones as unknown as DroneDef[];

export class Game {
  canvas: HTMLCanvasElement;
  renderer: Renderer;
  ui: UI;
  input: InputManager;
  audio = new AudioSystem();
  save = new SaveManager();
  progress: Progress;
  particles = new Particles();
  rig = new CameraRig();
  scene: Scene | null = null;
  private last = 0;
  private acc = 0;
  fps = 60;
  /** 時間の進み（スローモーション演出用） */
  timeScale = 1;
  private slowmoT = 0;
  private slowmoScale = 0.35;
  slowmo(sec: number, scale = 0.35) { this.slowmoT = sec; this.slowmoScale = scale; }
  private fpsAcc = 0;
  private fpsN = 0;
  private frameTimes: number[] = [];
  private fpsEl: HTMLDivElement | null = null;
  /** シーン生成関数（循環参照回避のため外部から登録） */
  scenes: Record<string, (arg?: unknown) => Scene> = {};
  switching = false;
  diag!: Diagnostics;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.ui = new UI(uiRoot);
    this.ui.audio = this.audio;
    this.input = new InputManager(this.save.data.settings, this.ui.hudLayer.parentElement!);
    this.progress = new Progress(this.save, this.ui, this.audio);
    // 診断・ベンチマークは開発版だけ（公開用ビルドではコードごと除かれる）
    if (__DEV__) this.diag = new Diagnostics(this);
    this.applySettings();
    this.input.onAction((a) => {
      if (this.ui.hasModal() || (this.ui.hasScreen() && !this.scene?.paused === false)) {
        if (a === 'confirm' || a === 'item') { /* UIはクリックで処理 */ }
      }
      if (a === 'back' && (this.ui.hasModal() || this.ui.hasScreen())) this.ui.padBack();
      this.scene?.onAction?.(a);
    });
    // 最初の操作で音声を有効化
    const unlock = () => { this.audio.unlock(); };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    // バックグラウンド移行で自動ポーズ
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.scene?.pause?.(); this.audio.suspend(); this.save.save(); }
      else this.audio.resume();
    });
    window.addEventListener('pagehide', () => this.save.save());
    // ブラウザのピンチズーム・ダブルタップズーム・コンテキストメニュー抑止
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => { if (!(e.target as HTMLElement).closest('input,textarea')) e.preventDefault(); });
    document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest('.scroll,.dlg-body')) e.preventDefault(); }, { passive: false });
    window.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    const updOrient = () => document.body.classList.toggle('need-landscape', !!this.scene && this.scene.name !== 'title' && this.scene.name !== 'quiz');
    setInterval(updOrient, 1000);
    // 表示範囲が変わった（回転・アドレスバーの出入り）ら：押したままの指を解除し、スティックを置き直す。
    // 飛行中に縦向きになったら一時停止（横に戻したらポーズ画面から「再開」で安全に続けられる）
    let wasPortrait = false;
    onViewportChange((w, h) => {
      const portrait = h > w * 1.05;
      if (portrait !== wasPortrait) {
        this.input.releaseAll();
        // 説明などのダイアログを開いているときは、ゲームはもう止まっているのでポーズ画面は重ねない
        if (portrait && this.scene && this.scene.name !== 'title' && this.scene.name !== 'quiz' && !this.ui.hasModal()) this.scene.pause?.();
      }
      wasPortrait = portrait;
      this.input.applyLayout();
      this.renderer.resize();
      updOrient();
    });
  }

  get settings() { return this.save.data.settings; }

  applySettings() {
    const s = this.settings;
    this.renderer.setQuality(s.quality);
    // 曲面（円柱・球など）の分割数：画質が高いほど丸く（次に読み込むステージ・機体から反映）
    MeshBuilder.detail = ({ low: 1, medium: 1.25, high: 1.5, ultra: 1.75 } as Record<string, number>)[s.quality] ?? 1.25;
    this.particles.max = this.renderer.quality.particles;
    this.audio.setVolumes({ master: s.volMaster, bgm: s.volBgm, se: s.volSe, motor: s.volMotor, ambient: s.volAmbient });
    this.renderer.motionBlur = s.motionBlur * 0.6;
    this.input.settings = s;
    this.input.reset();
    document.documentElement.style.setProperty('--hud', String(s.hudScale));
    setLanguage(s.language);
    if (s.showFps && !this.fpsEl) { this.fpsEl = document.createElement('div'); this.fpsEl.className = 'fpsbox'; this.fpsEl.style.cssText = 'position:fixed;left:50%;bottom:2px;transform:translateX(-50%);font:700 11px monospace;color:#fff;background:rgba(0,0,0,.45);padding:1px 6px;border-radius:6px;z-index:50;pointer-events:none'; document.body.appendChild(this.fpsEl); }
    if (!s.showFps && this.fpsEl) { this.fpsEl.remove(); this.fpsEl = null; }
  }

  droneDef(id: string) { return DRONES.find((d) => d.id === id) || DRONES[0]; }
  /** プレイヤー機の見た目（カスタマイズ反映） */
  playerLook(id = this.save.data.selectedDrone): DroneLook {
    const d = this.droneDef(id);
    const l = this.save.data.looks[id] || {};
    return { shape: d.shape, color: l.color || d.color, accent: d.accent, glow: l.glow || d.glow, decal: l.decal, prop: l.prop };
  }

  async setScene(make: () => Scene, fade = true) {
    if (this.switching) return;
    this.switching = true;
    const doSwitch = async () => {
      if (this.scene) { try { this.scene.exit(); } catch (e) { console.error(e); } }
      this.particles.clear();
      this.input.setSticksVisible(false);
      this.input.highlight([]);
      this.ui.setHud(null);
      this.ui.setScreen(null);
      this.ui.clearModals();
      this.scene = make();
      document.body.dataset.scene = this.scene.name;
      await this.scene.enter();
      this.acc = 0;
    };
    try {
      if (fade) await this.ui.fade(doSwitch); else await doSwitch();
    } finally { this.switching = false; }
  }
  go(name: string, arg?: unknown) { const f = this.scenes[name]; if (f) this.setScene(() => f(arg)); }

  start() {
    const frame = (t: number) => {
      requestAnimationFrame(frame);
      // メニュー画面（背景の3Dのみ）は30FPSに抑えて、発熱とバッテリー消費を減らす
      const menu = !!this.scene && ['title', 'garage', 'records', 'raceSelect', 'exploreSelect', 'practiceSelect', 'quiz'].includes(this.scene.name);
      const cap = menu ? Math.min(this.settings.fpsCap || 60, 30) : this.settings.fpsCap;
      if (this.last && cap) {
        const minDt = 1000 / cap - 1.5;
        if (t - this.last < minDt) return;
      }
      if (__DEV__ && this.last) this.diag.frame(t - this.last);
      const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 1 / 60;
      this.last = t;
      this.tick(dt);
    };
    requestAnimationFrame(frame);
  }

  private tick(dt: number) {
    const tWork = performance.now();
    this.input.update(dt);
    // パッドのA/B をメニュー操作に
    if (this.ui.hasModal() || (this.ui.hasScreen() && (!this.scene || this.scene.paused || this.scene.name === 'title' || this.scene.name === 'quiz' || this.scene.name === 'garage'))) {
      if (this.input.consume('item') || this.input.consume('confirm')) this.ui.padConfirm();
    }
    if (this.scene) {
      try {
        // スローモーション演出（ゴール前の接戦など）
        if (this.slowmoT > 0) { this.slowmoT -= dt; this.timeScale = this.slowmoT > 0 ? this.slowmoScale : 1; }
        const sdt = dt * this.timeScale;
        this.scene.update(sdt);
        this.renderer.time += sdt;
        this.particles.update(sdt);
        this.scene.render(sdt);
        // ベンチマーク中は GPU の処理完了まで待って、1フレームの実負荷（CPU＋GPU）を測る
        if (__DEV__ && this.diag.bench) { this.renderer.gl.finish(); this.diag.bench.work(performance.now() - tWork); }
      } catch (e) { console.error(e); }
    }
    this.input.clearPressed();
    // FPS 計測と動的解像度
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc > 0.5) {
      this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0;
      if (this.fpsEl) this.fpsEl.textContent = `${this.fps.toFixed(0)} FPS / ${this.renderer.drawCalls} draws / ${(this.renderer.triangles / 1000).toFixed(0)}k tris / scale ${(this.renderer.dynamicScale * 100).toFixed(0)}%`;
    }
    if (this.settings.dynamicRes) {
      this.frameTimes.push(dt);
      if (this.frameTimes.length >= 45) {
        const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
        this.frameTimes.length = 0;
        const target = 1 / (this.settings.fpsCap || 60);
        if (avg > target * 1.2 && this.renderer.dynamicScale > 0.55) this.renderer.dynamicScale = Math.max(0.55, this.renderer.dynamicScale - 0.1);
        else if (avg < target * 1.05 && this.renderer.dynamicScale < 1) this.renderer.dynamicScale = Math.min(1, this.renderer.dynamicScale + 0.05);
      }
    }
  }

  vibrate(ms: number | number[]) {
    if (this.settings.vibration && navigator.vibrate) { try { navigator.vibrate(ms); } catch { /* noop */ } }
  }
  async toggleFullscreen() {
    const de = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    try {
      if (!document.fullscreenElement && !d.webkitFullscreenElement) {
        if (de.requestFullscreen) await de.requestFullscreen({ navigationUI: 'hide' });
        else if (de.webkitRequestFullscreen) await de.webkitRequestFullscreen();
        else { this.ui.alert('このブラウザは全画面表示に対応していません。\niPhone/iPad の場合は、共有メニューの「ホーム画面に追加」から起動すると全画面で遊べます。', '全画面表示'); return; }
        try { await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch { /* 対応していない端末 */ }
      } else {
        if (document.exitFullscreen) await document.exitFullscreen(); else d.webkitExitFullscreen?.();
      }
    } catch {
      this.ui.toast('全画面表示にできませんでした', 'info');
    }
  }
  fullscreenSupported() {
    const de = document.documentElement as HTMLElement & { webkitRequestFullscreen?: unknown };
    return !!(de.requestFullscreen || de.webkitRequestFullscreen);
  }
}
