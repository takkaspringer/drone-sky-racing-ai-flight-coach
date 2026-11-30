// =============================================================
//  FlightScene.ts — 飛行を伴うモード（レース/散策/練習）の共通基盤
//  ・固定タイムステップ(120Hz)の物理と描画の分離
//  ・ポーズメニュー、カメラ切替、リセット、共通HUD
// =============================================================
import type { Game, Scene } from './Game';
import { DroneEntity } from './DroneEntity';
import type { Stage } from '../world/Stage';
import { h, svg } from '../ui/dom';
import { ICON } from '../ui/icons';
import { btn } from '../ui/UI';
import { ActionButton } from '../input/types';
import { Vec3 } from '../engine/math';
import { optionsScreen } from '../ui/screens/options';
import { controlsScreen } from '../ui/screens/controls';
import type { CameraMode } from '../save/settings';

export const FIXED_DT = 1 / 120;
const CAM_ORDER: CameraMode[] = ['chase', 'rear', 'fpv', 'fpvWide'];
export const CAM_NAMES: Record<CameraMode, string> = { chase: '三人称追従', rear: '機体後方', fpv: 'FPV', fpvWide: '広角FPV', pilot: '操縦者視点（目視）' };

export abstract class FlightScene implements Scene {
  abstract name: string;
  game: Game;
  stage!: Stage;
  player!: DroneEntity;
  paused = false;
  /** 操作を受け付けるか */
  controlEnabled = true;
  /** 操作不可の間も外部(自動操縦)の入力を保持する */
  autoPilot = false;
  /** ベンチマーク用の自動飛行 */
  benchFly = false;
  protected acc = 0;
  protected hud!: HTMLDivElement;
  protected hudSpeed!: HTMLElement;
  protected hudAlt!: HTMLElement;
  protected hudGauge!: HTMLElement;
  protected hudGaugeBar!: HTMLElement;
  protected hudGaugeLabel!: HTMLElement;
  protected camBtn!: HTMLButtonElement;
  protected pauseEl: HTMLElement | null = null;
  protected flightTime = 0;
  protected cameraModes: CameraMode[] = CAM_ORDER;
  protected allowPilotCam = false;
  /** 衝突回数 */
  crashes = 0;
  /** ゴースト・障害物無視のタグ */
  protected ghostTag?: string;
  gaugeMode: 'hp' | 'battery' = 'hp';

  constructor(game: Game) { this.game = game; }

  abstract createStage(): Stage;
  /** 固定ステップごとの処理（AI・判定など） */
  protected fixedUpdate(_dt: number) { /* override */ }
  /** フレームごとの処理（HUD 等） */
  protected frameUpdate(_dt: number) { /* override */ }
  /** モード固有の描画 */
  protected renderExtra(_dt: number) { /* override */ }
  protected abstract restart(): void;
  protected abstract quitToSelect(): void;
  protected abstract hudContent(): HTMLElement[];
  protected pauseExtra(): HTMLElement[] { return []; }

  async enter() {
    const g = this.game;
    this.stage = this.createStage();
    this.stage.build(g.renderer);
    this.player = this.makePlayer();
    this.player.state.reset(this.stage.spawn, this.stage.spawnYaw, true);
    this.player.safePos.copy(this.stage.spawn);
    this.player.safeYaw = this.stage.spawnYaw;
    g.rig.mode = g.settings.camera === 'pilot' && !this.allowPilotCam ? 'chase' : g.settings.camera;
    g.rig.snap();
    g.rig.photoMode = false;
    this.buildHud();
    g.input.setSticksVisible(true);
    g.input.reset();
    g.audio.setAmbience(this.stage.ambience);
    g.audio.startMotor();
    this.setup();
  }
  /** 派生クラス用の追加セットアップ */
  protected setup() { /* override */ }

  makePlayer() {
    const g = this.game;
    const id = g.save.data.selectedDrone;
    const d = new DroneEntity(g.droneDef(id), g.playerLook(id));
    d.isPlayer = true;
    d.name = g.save.data.playerName;
    d.attach(g.renderer);
    this.applyFlightSettings(d);
    d.onImpact = (sp, water) => this.onPlayerImpact(sp, water);
    return d;
  }
  applyFlightSettings(d: DroneEntity) {
    const s = this.game.settings;
    d.model.assist = s.assist;
    d.model.expertMode = s.expertMode;
  }
  protected onPlayerImpact(speed: number, water: boolean) {
    const g = this.game;
    if (water) { g.audio.sfx('splash'); const p = this.player.state.pos; g.particles.burst(p.x, p.y, p.z, 30, 6, 0.8, 0.35, [0.8, 0.95, 1], -12); }
    else if (speed > 4) { g.audio.sfx('hit', { vol: Math.min(1, speed / 12) }); const p = this.player.state.pos; g.particles.sparks(p.x, p.y, p.z, Math.min(24, Math.floor(speed * 2))); }
    else g.audio.sfx('scrape');
    g.rig.addShake(Math.min(1, speed / 10));
    if (speed > 4) { this.crashes++; g.vibrate(Math.min(120, speed * 8)); g.save.data.stats.crashes++; }
  }

  exit() {
    const g = this.game;
    g.audio.stopMotor();
    g.audio.setAmbience('none');
    this.player?.dispose();
    this.stage?.dispose();
    this.disposeExtra();
    g.renderer.overlay = [0, 0, 0, 0];
    g.renderer.radialBlur = 0;
    g.save.data.stats.flightTime += this.flightTime;
    g.save.saveSoon();
  }
  protected disposeExtra() { /* override */ }

  // ---------------- HUD ----------------
  protected buildHud() {
    const g = this.game;
    this.hudSpeed = h('span', { class: 'v' }, '0');
    this.hudAlt = h('span', { class: 'v' }, '0');
    this.hudGaugeBar = h('i', { style: 'width:100%' });
    this.hudGaugeLabel = h('span', null, this.gaugeMode === 'hp' ? '耐久' : 'バッテリー');
    this.hudGauge = h('div', { class: 'gauge outline-thin' }, h('div', { style: 'font-size:13px;display:flex;justify-content:space-between' }, this.hudGaugeLabel, h('span', { class: 'gv' }, '100%')), h('div', { class: 'bar' }, this.hudGaugeBar));
    this.camBtn = btn(null, () => this.cycleCamera(), { icon: 'eye', cls: 'ghost small', title: '視点切替' }) as HTMLButtonElement;
    const pauseBtn = btn(null, () => this.openPause(), { icon: 'pause', cls: 'ghost small', title: 'ポーズ' });
    const resetBtn = btn(null, () => this.resetPlayer(true), { icon: 'reset', cls: 'ghost small', title: 'リセット' });
    [this.camBtn, pauseBtn, resetBtn].forEach((b) => b.classList.add('tap'));
    // 速度計（円弧）と高度計（縦バー）
    this.hudArc = h('div', { class: 'arc', html: '<svg viewBox="0 0 120 68"><path class="trk" d="M10 62 A50 50 0 0 1 110 62"/><path class="val" d="M10 62 A50 50 0 0 1 110 62"/></svg>' });
    this.hudAltBar = h('i');
    this.speedLines = h('div', { class: 'speedlines' });
    this.hud = h('div', { class: 'hud' },
      this.speedLines,
      h('div', { class: 'tr' }, this.camBtn, resetBtn, pauseBtn),
      h('div', { class: 'speedo' },
        h('div', { class: 'spd' }, this.hudArc, h('div', { class: 'num outline' }, this.hudSpeed, h('div', { class: 'u' }, 'km/h'))),
        h('div', { class: 'altm' }, h('div', { class: 'tape' }, this.hudAltBar), h('div', { class: 'num outline' }, this.hudAlt, h('div', { class: 'u' }, '高度 m'))),
        this.hudGauge),
      ...this.hudContent());
    g.ui.setHud(this.hud);
  }
  protected hudArc!: HTMLElement;
  protected hudAltBar!: HTMLElement;
  protected speedLines!: HTMLElement;
  protected updateCommonHud() {
    const s = this.player.state;
    const sp = s.vel.len();
    this.hudSpeed.textContent = String(Math.round(sp * 3.6));
    const ground = this.stage.world.groundHeight(s.pos.x, s.pos.z);
    const alt = Math.max(0, s.pos.y - Math.max(ground, this.stage.world.waterLevel) - 0.4);
    this.hudAlt.textContent = alt.toFixed(1);
    const frac = Math.min(1, sp / (this.player.spec.maxSpeed * 1.15));
    const val = this.hudArc.querySelector('.val') as SVGPathElement | null;
    if (val) { val.style.strokeDashoffset = String(158 * (1 - frac)); val.classList.toggle('boost', s.boost > 0); }
    this.hudAltBar.style.height = `${Math.min(100, (alt / 60) * 100)}%`;
    // 集中線：速いときとブースト中
    const sl = Math.max(0, (frac - 0.55) / 0.45) * 0.55 + (s.boost > 0 ? 0.45 : 0);
    this.speedLines.style.opacity = this.game.settings.motionBlur > 0 || s.boost > 0 ? String(Math.min(0.9, sl)) : String(Math.min(0.5, sl * 0.6));
    const v = this.gaugeMode === 'hp' ? s.hp / s.maxHp : s.battery / 100;
    this.hudGaugeBar.style.width = `${Math.round(v * 100)}%`;
    (this.hudGauge.querySelector('.gv') as HTMLElement).textContent = `${Math.round(v * 100)}%`;
    this.hudGauge.classList.toggle('low', v < 0.3);
  }

  cycleCamera() {
    const g = this.game;
    const list = this.allowPilotCam ? [...this.cameraModes, 'pilot' as CameraMode] : this.cameraModes;
    const i = list.indexOf(g.rig.mode);
    g.rig.mode = list[(i + 1) % list.length];
    g.rig.snap();
    g.settings.camera = g.rig.mode;
    g.save.saveSoon();
    g.ui.toast(`視点：${CAM_NAMES[g.rig.mode]}`, 'eye');
  }

  /** 機体をリセット（最後の安全地点へ） */
  resetPlayer(manual = false) {
    const p = this.player;
    p.state.reset(p.safePos.clone().add(new Vec3(0, 1.5, 0)), p.safeYaw, false);
    p.state.vel.set(0, 0, 0);
    if (p.state.hp <= 0) p.state.hp = p.state.maxHp * 0.6;
    this.game.rig.snap();
    if (manual) this.game.audio.sfx('whoosh');
  }

  // ---------------- ポーズ ----------------
  pause() { if (!this.paused) this.openPause(); }
  openPause() {
    if (this.paused) return;
    const g = this.game;
    this.paused = true;
    g.input.setSticksVisible(false);
    g.audio.updateMotor(0, 0, false);
    const el = h('div', { class: 'screen dim', style: 'align-items:center;justify-content:center' },
      h('div', { class: 'panel pause-panel' },
        h('div', { class: 'ribbon pp-title' }, 'ポーズ'),
        btn('再開', () => this.resume(), { icon: 'play', cls: 'mint pp-resume', autofocus: true }),
        btn('やり直す', async () => { if (await g.ui.confirm('最初からやり直しますか？\n現在の進行状況は失われます。')) { this.closePause(); this.restart(); } }, { icon: 'retry' }),
        ...this.pauseExtra(),
        h('div', { class: 'row pp-row' },
          btn('操作方法', () => g.ui.pushScreen(controlsScreen(g, () => g.ui.popScreen())), { icon: 'pad', cls: 'white small' }),
          btn('オプション', () => g.ui.pushScreen(optionsScreen(g, () => { g.ui.popScreen(); this.applyFlightSettings(this.player); }, true)), { icon: 'gear', cls: 'white small' })),
        btn('選択画面へ', async () => { if (await g.ui.confirm('ステージ選択に戻りますか？\n現在の進行状況は失われます。')) { this.closePause(); this.quitToSelect(); } }, { icon: 'back', cls: 'yellow' }),
        btn('タイトルへ', async () => { if (await g.ui.confirm('タイトルに戻りますか？\n現在の進行状況は失われます。')) { this.closePause(); g.go('title'); } }, { icon: 'home', cls: 'coral' })));
    this.pauseEl = el;
    g.ui.setScreen({ el, onBack: () => this.resume() });
  }
  protected closePause() {
    this.paused = false;
    this.game.ui.setScreen(null);
    this.pauseEl = null;
  }
  resume() {
    this.closePause();
    this.game.input.setSticksVisible(true);
    this.game.input.reset();
  }

  onAction(a: ActionButton) {
    if (this.paused) return;
    if (a === 'pause') this.openPause();
    else if (a === 'camera') this.cycleCamera();
    else if (a === 'reset') this.resetPlayer(true);
  }

  // ---------------- ループ ----------------
  update(dt: number) {
    const g = this.game;
    if (this.paused) return;
    this.acc += dt;
    let n = 0;
    while (this.acc >= FIXED_DT && n < 12) {
      this.acc -= FIXED_DT; n++;
      if (this.benchFly) {
        // ベンチマーク：一定の高さで円を描いて飛び続ける（カメラが動き、描画負荷が変化する）
        const ps = this.player.state, gh = this.stage.world.floorHeight(ps.pos.x, ps.pos.z);
        Object.assign(this.player.input, { throttle: ps.pos.y - gh < 28 ? 0.8 : ps.pos.y - gh > 34 ? -0.3 : 0, pitch: 0.75, yaw: 0.18, roll: 0 });
      } else if (this.controlEnabled && !this.autoPilot) Object.assign(this.player.input, g.input.flight);
      else if (!this.autoPilot) { this.player.input.throttle = this.player.state.landed ? -1 : 0; this.player.input.pitch = this.player.input.roll = this.player.input.yaw = 0; }
      this.player.step(FIXED_DT, this.stage.world, this.player.state.ghost > 0 ? 'drone' : this.ghostTag);
      this.fixedUpdate(FIXED_DT);
    }
    if (n >= 12) this.acc = 0;
    this.flightTime += dt;
    const st = g.save.data.stats;
    if (!this.player.state.landed) {
      st.distance += this.player.state.vel.len() * dt;
      if (g.settings.stickMode === 1) st.mode1Time += dt; else st.mode2Time += dt;
      if (g.rig.mode === 'fpv' || g.rig.mode === 'fpvWide') st.fpvTime += dt;
    }
    g.rig.update(this.player, g.settings, this.stage.world, dt);
    g.audio.updateMotor(this.player.state.motor, this.player.state.vel.len(), this.player.state.boost > 0);
    this.updateCommonHud();
    this.frameUpdate(dt);
    // 演出：ブースト時の放射ブラー
    const r = g.renderer;
    const boostK = this.player.state.boost > 0 ? 1 : 0;
    r.radialBlur += ((boostK * (g.settings.motionBlur > 0 ? 1 : 0.5)) - r.radialBlur) * Math.min(1, dt * 6);
    const hpLow = this.player.state.hp < 25 ? 0.12 + Math.sin(performance.now() / 200) * 0.05 : 0;
    const fl = this.player.flash * 0.35;
    r.overlay = fl > 0 ? [1, 0.3, 0.2, fl] : hpLow > 0 ? [0.8, 0.1, 0.1, hpLow] : [0, 0, 0, 0];
  }

  render(dt: number) {
    const g = this.game, r = g.renderer;
    this.stage.update(this.paused ? 0 : dt);
    this.stage.render(r);
    const ps = this.player.state.pos;
    const fpv = (g.rig.mode === 'fpv' || g.rig.mode === 'fpvWide') || g.rig.photoMode;
    if (!fpv) this.player.render(r, dt, g.particles, this.stage.world.floorHeight(ps.x, ps.z), !r.quality.shadowSize);
    this.renderExtra(dt);
    g.particles.submit(r);
    r.shadowFocus.set(ps.x, Math.max(0, ps.y - 10), ps.z);
    r.render(g.rig.cam, this.stage.env);
    this.afterRender();
  }
  protected afterRender() { /* 写真撮影など */ }
}

export function hudIcon(name: keyof typeof ICON) { return svg(ICON[name]); }
