// =============================================================
//  RaceScene.ts — レースモード本体
//   コース紹介 → グリッド → 3,2,1,GO → レース → ゴール → 表彰台 → リザルト
//   形式: グランプリ / シングルレース / タイムアタック / アイテムなし
// =============================================================
import { FlightScene, FIXED_DT } from '../game/FlightScene';
import type { Game } from '../game/Game';
import { DRONES } from '../game/Game';
import { DroneEntity } from '../game/DroneEntity';
import { RaceStage, COURSES, CourseDef } from './RaceStage';
import { GateSet, Gate } from './Gates';
import { ItemBoxes, ItemId, rollItem, itemInfo } from './Items';
import { RaceStyle, lapMedal, MEDAL_NAME, medalRank } from './RaceStyle';
import { AIPilot, AI_NAMES } from './AIPilot';
import { Vec3, Quat, mat4, RNG, clamp, damp } from '../engine/math';
import { h, svg, fmtTime, clear } from '../ui/dom';
import { ICON, IconName } from '../ui/icons';
import { btn, stars } from '../ui/UI';
import { AI_COACH } from '../ai/aiConfig';
import { setLastReport } from '../ai/flightReport';
import { openCoach } from '../ai/coachUI';
import { MiniMap, type MapDot } from '../ui/MiniMap';
import { MeshBuilder } from '../engine/geometry';
import type { GPUMesh } from '../engine/renderer';
import { TropicalStage } from '../stages/tropical';
import { NeonCityStage } from '../stages/neon';
import { MountainStage } from '../stages/mountain';
import type { Stage } from '../world/Stage';

export type RaceFormat = 'grandprix' | 'single' | 'timeattack' | 'pure';
export type Difficulty = 'easy' | 'normal' | 'hard';
export interface RaceConfig {
  format: RaceFormat;
  course: string;
  difficulty: Difficulty;
  gp?: { index: number; points: Record<string, number>; courses: string[] };
  /** ベンチマーク：紹介を省き、自機も自動操縦 */
  benchmark?: boolean;
  /** 乱数の種（テスト用。省略時は時刻） */
  seed?: number;
}
export const DIFF_NAME: Record<Difficulty, string> = { easy: '初心者', normal: '中級者', hard: '上級者' };
export const FORMAT_NAME: Record<RaceFormat, string> = { grandprix: 'グランプリ', single: 'シングルレース', timeattack: 'タイムアタック', pure: 'アイテムなしレース' };
const GP_POINTS = [15, 12, 10, 8, 6, 4, 2, 1];

interface Racer {
  id: string;
  name: string;
  drone: DroneEntity;
  ai: AIPilot | null;
  lap: number;
  nextGate: number;
  lastGate: number;
  finished: boolean;
  finishTime: number;
  lapStart: number;
  lapTimes: number[];
  item: ItemId | null;
  itemRoll: number;
  itemHold: number;
  trackIdx: number;
  score: number;
  rank: number;
  crashT: number;
  wrongT: number;
  colorCss: string;
  itemCooldown: number;
  stuckT: number;
  progScore: number;
}

export function makeStage(id: string): RaceStage {
  if (id === 'neon') return new NeonCityStage();
  if (id === 'mountain') return new MountainStage();
  return new TropicalStage();
}

export class RaceScene extends FlightScene {
  name = 'race';
  cfg: RaceConfig;
  course: CourseDef;
  rs!: RaceStage;
  gates!: GateSet;
  items: ItemBoxes | null = null;
  racers: Racer[] = [];
  me!: Racer;
  phase: 'intro' | 'grid' | 'race' | 'finish' | 'podium' | 'results' = 'intro';
  raceTime = 0;
  phaseT = 0;
  countdown = 3;
  private rng = new RNG(Date.now() & 0xffff);
  /** 統計用の計測（CPU の衝突・復帰・ゲートやり直し） */
  stats = { impacts: 0, respawns: 0, stuckRespawns: 0, recoveries: 0, crashes: 0, log: [] as { s: number; x: number; y: number; z: number; kind: string; v: number; ev: string; g?: string; t?: number; ng?: number; ph?: string }[] };
  private gateS: number[] = [];
  private mm = new MiniMap(300);
  // HUD 要素
  private elRank!: HTMLElement;
  private elLap!: HTMLElement;
  private elTime!: HTMLElement;
  private elItem!: HTMLElement;
  private elItemName!: HTMLElement;
  private elCenter!: HTMLElement;
  private elSub!: HTMLElement;
  private elWarn!: HTMLElement;
  private elMarker!: HTMLElement;
  private elEdge!: HTMLElement;
  private elEdgeDist!: HTMLElement;
  private elNames!: HTMLElement;
  private elSplit!: HTMLElement;
  /** スタイルポイント（パーフェクトゲート・コンボ・ニアミスなど） */
  style!: RaceStyle;
  private prevImpact = 0;
  private elIntro: HTMLElement | null = null;
  private startDash: 'none' | 'ok' | 'early' = 'none';
  private dashPressedAt = -1;
  private ghostRec: number[] = [];
  private ghostRecT = 0;
  private ghostData: number[] | null = null;
  private ghostStartT = -1;
  private ghostDrone: DroneEntity | null = null;
  private podiumMesh: GPUMesh | null = null;
  private bestLapPrev = Infinity;
  private noMiss = true;
  private noMissLap = true;
  private lastCrashCount = 0;
  private wrongWayShown = false;
  private stuckHintShown = false;

  constructor(game: Game, cfg: RaceConfig) {
    super(game);
    if (cfg.seed !== undefined) this.rng = new RNG(cfg.seed);
    this.cfg = cfg;
    this.course = COURSES.find((c) => c.id === cfg.course)!;
    this.gaugeMode = 'hp';
  }
  createStage(): Stage { this.rs = makeStage(this.cfg.course); return this.rs; }

  get key() { return `${this.cfg.course}:${this.cfg.format === 'grandprix' ? 'single' : this.cfg.format}:${this.cfg.difficulty}`; }

  protected setup() {
    const g = this.game;
    const rs = this.rs;
    // ゲート
    this.gates = new GateSet(g.renderer);
    for (const gd of this.course.gates) {
      const sp = rs.path.at(rs.controlS[gd.i]);
      const yaw = Math.atan2(-sp.t.x, -sp.t.z);
      const pitch = Math.asin(clamp(sp.t.y, -0.5, 0.5)) * 0.8;
      const pos = new Vec3(...(this.course.path[gd.i] as [number, number, number]));
      this.gates.add({ pos, yaw, pitch, w: gd.w, h: gd.h, shape: gd.shape as 'ring' | 'frame', start: (gd as { start?: boolean }).start, narrow: (gd as { narrow?: boolean }).narrow, s: rs.controlS[gd.i], color: ['#ff6f61', '#3fa9f5', '#8a5cff'][this.course.difficulty === 'easy' ? 0 : this.course.difficulty === 'normal' ? 2 : 1] }, rs.world.floorHeight(pos.x, pos.z), rs.world);
      this.gateS.push(rs.controlS[gd.i]);
    }
    // 風
    for (const w of this.course.winds || []) rs.world.winds.push({ c: new Vec3(...(w.c as [number, number, number])), r: w.r, h: w.h, v: new Vec3(...(w.v as [number, number, number])), gust: w.gust });
    // アイテム
    const useItems = this.cfg.format === 'grandprix' || this.cfg.format === 'single';
    if (useItems) {
      this.items = new ItemBoxes(g.renderer);
      for (const it of this.course.items) {
        const s = it.s * rs.path.length;
        const sp = rs.path.at(s);
        const right = new Vec3(sp.t.z, 0, -sp.t.x).normalize();
        for (let k = 0; k < it.n; k++) this.items.add(sp.p.clone().addScaled(right, (k - (it.n - 1) / 2) * 3.4));
      }
    }
    // 参加者
    const startS = this.gateS[0];
    const st = rs.path.at(startS);
    const yaw = Math.atan2(-st.t.x, -st.t.z);
    const right = new Vec3(st.t.z, 0, -st.t.x).normalize();
    const gridPos = (k: number) => {
      const row = Math.floor(k / 2), col = k % 2;
      const p = st.p.clone().addScaled(st.t, -(7 + row * 5.5)).addScaled(right, col ? 4 : -4);
      p.y = Math.max(rs.world.floorHeight(p.x, p.z) + 2.2, st.p.y - 1.5);
      return p;
    };
    const solo = this.cfg.format === 'timeattack';
    const n = solo ? 1 : 8;
    // プレイヤーのグリッド位置（グランプリは前戦の順位の逆、通常は最後尾寄り）
    const playerSlot = solo ? 0 : this.cfg.format === 'grandprix' && this.cfg.gp && this.cfg.gp.index > 0 ? this.gpGridSlot() : 5;
    const aiPool = AI_NAMES.slice();
    // 難易度ごとの CPU 基準速度（m/s）と使用機体
    const refSpeed = { easy: 14.5, normal: 19.5, hard: 26 }[this.cfg.difficulty] * (this.course.difficulty === 'hard' ? 1.05 : 1);
    const pool = { easy: ['sora', 'pico', 'lens', 'titan'], normal: ['sora', 'pico', 'falcon', 'bolt', 'titan', 'lens'], hard: ['falcon', 'bolt', 'comet', 'pico'] }[this.cfg.difficulty];
    const aiDrones = DRONES.filter((d) => pool.includes(d.id));
    let aiIdx = 0;
    for (let k = 0; k < n; k++) {
      const pos = gridPos(k);
      if (k === playerSlot) {
        this.player.state.reset(pos, yaw, false);
        this.player.safePos.copy(pos); this.player.safeYaw = yaw;
        this.me = this.addRacer('player', g.save.data.playerName, this.player, null, '#ffd23f');
        continue;
      }
      const pers = aiPool[aiIdx % aiPool.length];
      const def = aiDrones[(aiIdx * 3 + this.cfg.course.length) % aiDrones.length];
      const colors = ['#ff6f61', '#3fa9f5', '#43c59e', '#8a5cff', '#ff9ec7', '#ff8c42', '#2b2d42', '#e8edf2'];
      const d = new DroneEntity(def, { shape: def.shape, color: colors[aiIdx % colors.length], accent: def.accent, glow: def.glow, decal: aiIdx % 2 ? 'd_stripe' : 'd_number' });
      d.attach(g.renderer);
      d.model.assist = 'standard';
      d.state.reset(pos, yaw, false);
      d.safePos.copy(pos); d.safeYaw = yaw;
      d.name = pers.name;
      const ai = new AIPilot(pers, 1000 + aiIdx * 77 + this.rng.int(0, 999));
      ai.speedMul = ai.baseMul = Math.min(1.05, (refSpeed * (0.9 + pers.skill * 0.12)) / def.maxSpeed);
      ai.trackIdx = rs.path.track(pos, 0, 9999);
      this.addRacer('cpu' + aiIdx, pers.name, d, ai, colors[aiIdx % colors.length]);
      aiIdx++;
    }
    // レース用の初心者アシストは少し速く
    this.player.model.beginnerSpeedFactor = 0.8;
    // ゴースト（タイムアタック）
    if (solo) {
      const rec = g.save.data.races[this.key];
      if (rec?.ghost) {
        this.ghostData = rec.ghost.split(',').map(Number);
        this.ghostDrone = new DroneEntity(this.player.spec, { ...g.playerLook(), color: '#9be7ff' });
        this.ghostDrone.attach(g.renderer);
        this.ghostDrone.state.ghost = 999;
        this.bestLapPrev = rec.bestLap ?? Infinity;
      }
    }
    if (g.save.data.races[this.key]?.bestLap) this.bestLapPrev = g.save.data.races[this.key].bestLap!;
    // ミニマップ
    this.mm.path = rs.path.samples.filter((_, i) => i % 3 === 0).map((s) => ({ x: s.p.x, z: s.p.z, y: s.p.y }));
    this.mm.branches = rs.branches.map((b) => b.path.samples.map((s) => ({ x: s.p.x, z: s.p.z })));
    this.mm.setBounds(this.mm.path, 40);
    this.mm.shapes = rs.mapShapes;
    // 演出
    g.audio.playSong('none');
    this.controlEnabled = false;
    this.phase = 'intro';
    this.phaseT = 0;
    this.showIntro();
    g.input.setSticksVisible(false);
    if (this.cfg.benchmark) { this.skipIntro(); this.enableAutopilot(); }
  }
  private gpGridSlot() {
    // 前戦までの合計ポイントが高いほど後ろ（逆グリッド）
    const pts = this.cfg.gp!.points;
    const myPts = pts.player || 0;
    const better = Object.entries(pts).filter(([k, v]) => k !== 'player' && v > myPts).length;
    return clamp(7 - better, 0, 7);
  }
  private addRacer(id: string, name: string, d: DroneEntity, ai: AIPilot | null, color: string): Racer {
    const r: Racer = { id, name, drone: d, ai, lap: 0, nextGate: 0, lastGate: this.gates.gates.length - 1, finished: false, finishTime: 0, lapStart: 0, lapTimes: [], item: null, itemRoll: 0, itemHold: 0, trackIdx: this.rs.path.track(d.state.pos, 0, 9999), score: 0, rank: 1, crashT: 0, wrongT: 0, colorCss: color, itemCooldown: this.rng.range(2, 6), stuckT: 0, progScore: -1 };
    if (!ai) d.onImpact = (sp, water) => this.onPlayerImpact(sp, water);
    this.racers.push(r);
    return r;
  }

  // ---------------- HUD ----------------
  protected hudContent() {
    this.elRank = h('div', { class: 'rank outline' }, '8', h('small', null, 'th'));
    this.elLap = h('div', { class: 'lap' }, 'LAP 1/3');
    this.elTime = h('div', { class: 'timer outline' }, '0:00.00');
    this.elItem = h('div', { class: 'itembox tap', onpointerdown: (e: Event) => { e.stopPropagation(); this.useItem(this.me); } });
    this.elItemName = h('div', { class: 'nm outline-thin' });
    this.elItem.appendChild(this.elItemName);
    this.elCenter = h('div', { class: 'center-msg outline' });
    this.elSub = h('div', { class: 'sub-msg outline' });
    this.elWarn = h('div', { class: 'warn', style: 'display:none' });
    this.elMarker = h('div', { class: 'marker outline-thin', style: 'display:none' }, h('div', { class: 'arrow', html: '<svg viewBox="0 0 24 24"><path d="M12 22 L4 8 L12 12 L20 8 Z" fill="#ffd23f" stroke="#10274d" stroke-width="2" stroke-linejoin="round"/></svg>' }), h('span', { class: 'dst' }, ''));
    this.elEdgeDist = h('div', { class: 'edge-dist', style: 'display:none' });
    this.elEdge = h('div', { class: 'edge-arrow', style: 'display:none', html: '<svg viewBox="0 0 24 24"><path d="M4 12 L20 4 L15 12 L20 20 Z" fill="#ffd23f" stroke="#10274d" stroke-width="2" stroke-linejoin="round"/></svg>' });
    this.elNames = h('div', { class: 'names' });
    this.elSplit = h('div', { class: 'split', style: 'display:none' });
    const mm = h('div', { class: 'minimap' }, this.mm.canvas);
    const solo = this.cfg.format === 'timeattack' || this.cfg.format === 'pure';
    this.style = new RaceStyle(this.game);
    return [
      h('div', { class: 'tl' }, solo && this.cfg.format === 'timeattack' ? null : this.elRank, this.elLap, this.elTime, this.elSplit, this.style.elScore, this.style.elRival),
      this.style.elPops,
      h('div', { class: 'tc' }, this.items ? this.elItem : null),
      mm, this.elCenter, this.elSub, this.elWarn, this.elMarker, this.elEdge, this.elEdgeDist, this.elNames,
    ];
  }

  private showIntro() {
    const c = this.course;
    const diffTag = { easy: ['easy', '初心者向け'], normal: ['mid', '中級者向け'], hard: ['hard', '上級者向け'] }[c.difficulty as 'easy' | 'normal' | 'hard'];
    this.elIntro = h('div', { class: 'screen', style: 'justify-content:flex-end;align-items:flex-start;pointer-events:auto', onclick: () => this.skipIntro() },
      h('div', { class: 'panel course-intro', style: 'max-width:520px;animation:tileIn .5s both' },
        h('div', { class: 'row' }, h('span', { class: `tag ${diffTag[0]}` }, diffTag[1]), h('span', { class: 'tag' }, `${c.laps}周`), h('span', { class: 'tag' }, FORMAT_NAME[this.cfg.format]), this.cfg.format !== 'timeattack' ? h('span', { class: 'tag' }, `CPU：${DIFF_NAME[this.cfg.difficulty]}`) : null),
        h('h3', { class: 'ci-name' }, c.name),
        h('div', { class: 'ci-desc' }, c.description),
        h('div', { class: 'muted ci-skill' }, '必要な技術：' + c.skills.join('・')),
        this.cfg.gp ? h('div', { style: 'margin-top:6px;font-weight:800;color:var(--grape)' }, `グランプリ 第${this.cfg.gp.index + 1}戦 / 全${this.cfg.gp.courses.length}戦`) : null,
        h('div', { class: 'muted ci-skip' }, '画面をタップでスキップ')));
    this.game.ui.setScreen({ el: this.elIntro, onBack: () => this.skipIntro() });
  }
  private skipIntro() {
    if (this.phase !== 'intro') return;
    this.game.ui.setScreen(null);
    this.elIntro = null;
    this.phase = 'grid';
    this.phaseT = 0;
    this.countdown = 4;
    this.game.input.setSticksVisible(true);
    this.game.rig.snap();
    this.game.audio.playSong((this.course.song as never) || 'race');
    this.game.audio.musicIntensity = 0.4;
    this.elSub.textContent = 'GO! の合図に合わせて前進するとスタートダッシュ！';
  }

  // ---------------- ループ ----------------
  update(dt: number) {
    if (this.paused) return;
    const g = this.game;
    this.phaseT += dt;
    if (this.phase === 'intro') {
      // コース紹介（カメラがコースを先回りして飛ぶ）
      const L = this.rs.path.length;
      const s = this.gateS[0] + (this.phaseT / 7) * L;
      const p = this.rs.path.pointAt(s), ahead = this.rs.path.pointAt(s + 25);
      const cam = g.rig.cam;
      cam.pos.copy(p).add(new Vec3(0, 7, 0));
      ahead.y += 2;
      cam.lookAt(ahead);
      cam.fov = 70;
      if (this.phaseT > 7) this.skipIntro();
      this.holdDrones();
      this.updateHud(dt);
      return;
    }
    if (this.phase === 'grid') {
      this.holdDrones();
      this.updateCommonHud();
      g.rig.update(this.player, g.settings, this.rs.world, dt);
      // スタート前は少し高い位置から、グリッド全体とスタートゲートが見えるカメラに
      if (g.rig.mode === 'chase' && this.phaseT < 3.4) {
        const cam = g.rig.cam, ps = this.player.state.pos, gp = this.gates.gates[0].def.pos;
        const back = Vec3.sub(ps, gp); back.y = 0; back.normalize();
        const want = ps.clone().addScaled(back, 9); want.y = Math.max(ps.y + 4.5, this.rs.world.floorHeight(want.x, want.z) + 3);
        cam.pos.lerpTo(want, Math.min(1, 1 - this.phaseT / 3.4) * 0.9 + 0.1);
        cam.lookAt(gp.clone().lerpTo(ps, 0.45));
        g.rig.snap();
      }
      const prev = this.countdown;
      this.countdown = 4 - this.phaseT;
      const cd = Math.ceil(this.countdown);
      this.updateLamps();
      if (cd !== Math.ceil(prev) && cd <= 3 && cd >= 1) { this.flashCenter(String(cd)); g.audio.sfx('count'); }
      // スタートダッシュ判定
      const pressing = g.input.flight.pitch > 0.5 || (g.settings.assist === 'expert' ? g.input.flight.throttle > 0.4 : false);
      if (pressing && this.dashPressedAt < 0) this.dashPressedAt = this.countdown;
      if (!pressing) this.dashPressedAt = -1;
      if (this.countdown <= 0) {
        this.phase = 'race';
        this.phaseT = 0;
        this.raceTime = 0;
        this.flashCenter('GO!');
        g.audio.sfx('go');
        g.audio.musicIntensity = 1;
        this.elSub.textContent = '';
        this.controlEnabled = true;
        for (const r of this.racers) r.lapStart = 0;
        if (this.dashPressedAt > 0 && this.dashPressedAt <= 1.0) { this.startDash = 'ok'; this.player.state.boost = 1.3; this.player.state.boostPower = 0.9; g.audio.sfx('boost'); this.game.ui.toast('スタートダッシュ成功！', 'bolt'); }
        else if (this.dashPressedAt > 2.0) { this.startDash = 'early'; this.player.state.jammed = 0.8; this.game.ui.toast('フライング！ 少し出遅れた…', 'info'); }
        for (const r of this.racers) if (r.ai && this.rng.chance(r.ai.p.skill * 0.7)) { r.drone.state.boost = 0.9; r.drone.state.boostPower = 0.7; }
      }
      this.updateHud(dt);
      return;
    }
    super.update(dt);
    this.raceTime += dt;
    this.updateLamps();
    // スタイル評価（ぶつかった検知・ニアミス・近道・ライバル）
    if (this.phase === 'race' && !this.me.finished && !this.autoPilot) {
      const ps = this.player.state;
      if (ps.impactTimer > this.prevImpact + 1e-6) this.style.onImpact();
      this.style.update(dt, ps.pos, ps.vel, this.rs.world, this.rs.branches, () => this.rivalInfo());
    }
    this.prevImpact = this.player.state.impactTimer;
    this.updateHud(dt);
  }
  /** 自機を自動操縦に（ベンチマーク・デモ用） */
  enableAutopilot() {
    this.me.ai = new AIPilot({ name: 'auto', skill: 0.85, aggression: 0.8, lineOffset: 0, mistakeRate: 0.01, itemSmart: 0.7 }, 7);
    this.me.ai.speedMul = this.me.ai.baseMul = 0.9;
    this.me.ai.trackIdx = this.me.trackIdx;
    this.autoPilot = true;
    this.demoPilot = true;
  }
  demoPilot = false;
  get benchReady() { return this.phase === 'race' || this.phase === 'finish'; }
  private updateLamps() {
    const L = this.rs.startLamps;
    if (!L.length) return;
    const red = this.phase === 'grid' ? Math.min(5, Math.floor(this.phaseT / 0.75)) : 0;
    const green = this.phase === 'race' && this.raceTime < 3;
    L.forEach((d, i) => {
      if (green) { d.tint = [0.1, 1, 0.25, 1]; d.emis = 1.3; }
      else if (i < red) { d.tint = [1, 0.1, 0.06, 1]; d.emis = 1.3; }
      else { d.tint = [0.22, 0.08, 0.08, 1]; d.emis = 0.1; }
    });
  }
  private screenT = 0;
  /** 大型モニターに中継風の順位表を描く */
  private drawScreen(dt: number) {
    const sc = this.rs.screen;
    if (!sc) return;
    this.screenT -= dt;
    if (this.screenT > 0) return;
    this.screenT = 0.5;
    const c = sc.canvas, x = c.getContext('2d')!;
    const W = c.width, H = c.height;
    const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#13234a'); gr.addColorStop(1, '#0a1230');
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ff2d55'; x.fillRect(16, 14, 74, 30);
    x.fillStyle = '#fff'; x.font = '900 22px "DSR Rounded","M PLUS Rounded 1c","Hiragino Maru Gothic ProN","BIZ UDPGothic",sans-serif'; x.textBaseline = 'middle'; x.fillText('● LIVE', 22, 30);
    x.fillStyle = '#ffd23f'; x.font = '900 26px "DSR Rounded","M PLUS Rounded 1c","Hiragino Maru Gothic ProN","BIZ UDPGothic",sans-serif'; x.textAlign = 'right';
    const lapTxt = this.phase === 'race' || this.phase === 'finish' ? `LAP ${Math.max(1, Math.min(this.course.laps, this.me.lap))}/${this.course.laps}` : 'GRID';
    x.fillText(lapTxt, W - 18, 30); x.textAlign = 'left';
    const sorted = this.racers.slice().sort((a, b) => a.rank - b.rank).slice(0, 5);
    sorted.forEach((r, i) => {
      const y = 62 + i * 44;
      x.fillStyle = r === this.me ? 'rgba(255,210,63,.9)' : 'rgba(255,255,255,.1)';
      x.fillRect(16, y, W - 32, 38);
      x.fillStyle = r === this.me ? '#10274d' : '#fff';
      x.font = 'italic 900 28px "DSR Rounded","M PLUS Rounded 1c","Hiragino Maru Gothic ProN","BIZ UDPGothic",sans-serif'; x.fillText(String(r.rank), 28, y + 20);
      x.fillStyle = r.colorCss; x.fillRect(64, y + 8, 8, 22);
      x.fillStyle = r === this.me ? '#10274d' : '#fff'; x.font = '900 24px "DSR Rounded","M PLUS Rounded 1c","Hiragino Maru Gothic ProN","BIZ UDPGothic",sans-serif';
      x.fillText(r.name.slice(0, 10), 84, y + 20);
    });
    this.game.renderer.updateSign(sc.sign.mesh, c);
  }
  /** スタート前は全機をその場でホバリング */
  private holdDrones() {
    for (const r of this.racers) {
      const s = r.drone.state;
      s.vel.set(0, 0, 0);
      s.motor = 0.45 + Math.sin(this.phaseT * 9 + r.drone.spec.maxSpeed) * 0.03;
      s.pos.y += Math.sin(this.phaseT * 2 + r.trackIdx) * 0.002;
    }
  }

  protected fixedUpdate(dt: number) {
    const g = this.game;
    const rs = this.rs;
    const t = this.raceTime;
    const drones = this.racers.map((r) => r.drone);
    if ((this.me.finished || this.demoPilot) && this.me.ai) {
      const ng = this.gates.gates[this.me.nextGate];
      this.me.ai.drive(this.player, rs.path, ng.def.pos, this.gateS[this.me.nextGate], null, drones, rs.world, dt, t, ng);
    }
    for (const r of this.racers) {
      if (r === this.me) continue;
      const d = r.drone;
      if (r.crashT > 0) { r.crashT -= dt; if (r.crashT <= 0) this.respawn(r); continue; }
      if (r.finished) { // ゴール後は流す
        r.ai!.speedMul = 0.55;
      }
      const ng = this.gates.gates[r.nextGate];
      // 接戦を作る調整：プレイヤーから大きく離れた CPU を少しだけ加減速（難易度で強さが変わる）
      if (!r.finished && this.phase === 'race' && !this.me.finished) {
        const gap = (r.score - this.me.score) / 10000; // ゲート数の差
        const k = { easy: 0.05, normal: 0.035, hard: 0.02 }[this.cfg.difficulty];
        const adj = gap > 1.2 ? -k * Math.min(1, (gap - 1.2) / 2) : gap < -1.5 ? k * 1.2 * Math.min(1, (-gap - 1.5) / 2) : 0;
        r.ai!.speedMul = r.ai!.baseMul * (1 + adj);
      }
      const br = r.ai!.useShortcut ? (rs.branches[r.ai!.branchIdx]?.path ?? null) : null;
      const rec0 = r.ai!.recovering;
      r.ai!.drive(d, rs.path, ng.def.pos, this.gateS[r.nextGate], br, drones, rs.world, dt, t, ng);
      const it0 = d.state.impactTimer;
      d.step(dt, rs.world, d.state.ghost > 0 ? 'drone' : undefined);
      if (d.state.impactTimer > it0 + 1e-6) { this.stats.impacts++; this.statLog(r, 'impact', d.lastHitKind); }
      if (r.ai!.recovering && !rec0 && this.phase === 'race' && !r.finished) { this.stats.recoveries++; this.statLog(r, 'recover', ''); }
      if (d.state.hp <= 0) this.crash(r);
      this.aiItems(r, dt);
    }
    if (this.me.crashT > 0) {
      this.me.crashT -= dt;
      this.player.state.vel.scale(0.9);
      if (this.me.crashT <= 0) this.respawn(this.me);
    } else if (this.player.state.hp <= 0) this.crash(this.me);
    // 機体同士の接触
    for (let i = 0; i < drones.length; i++) for (let j = i + 1; j < drones.length; j++) {
      const a = drones[i].state, b = drones[j].state;
      if (a.ghost > 0 || b.ghost > 0) continue;
      const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, dz = b.pos.z - a.pos.z;
      const dist = Math.hypot(dx, dy, dz), rr = drones[i].collisionRadius + drones[j].collisionRadius;
      if (dist < rr && dist > 1e-4) {
        const nx = dx / dist, ny = dy / dist, nz = dz / dist, push = (rr - dist) / 2;
        a.pos.x -= nx * push; a.pos.y -= ny * push; a.pos.z -= nz * push;
        b.pos.x += nx * push; b.pos.y += ny * push; b.pos.z += nz * push;
        const rv = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny + (b.vel.z - a.vel.z) * nz;
        if (rv < 0) {
          const imp = -rv * 0.6;
          a.vel.x -= nx * imp; a.vel.y -= ny * imp; a.vel.z -= nz * imp;
          b.vel.x += nx * imp; b.vel.y += ny * imp; b.vel.z += nz * imp;
          if (-rv > 3) {
            drones[i].model.applyImpact(a, -rv * 0.5, drones[i].spec); drones[j].model.applyImpact(b, -rv * 0.5, drones[j].spec);
            if (drones[i].isPlayer || drones[j].isPlayer) { g.audio.sfx('hit', { vol: 0.6 }); g.rig.addShake(0.4); g.particles.sparks((a.pos.x + b.pos.x) / 2, (a.pos.y + b.pos.y) / 2, (a.pos.z + b.pos.z) / 2, 10); }
          }
        }
      }
    }
    // ゲート・周回・アイテム
    for (const r of this.racers) {
      if (r.crashT > 0) continue;
      this.checkGates(r);
      if (this.items && !r.finished && !r.item && r.itemRoll <= 0 && this.items.check(r.drone)) {
        r.itemRoll = r === this.me ? 1.4 : 0.8;
        if (r === this.me) g.audio.sfx('itemBox');
      }
      if (r.itemRoll > 0) {
        r.itemRoll -= dt;
        if (r === this.me && Math.floor(r.itemRoll * 12) !== Math.floor((r.itemRoll + dt) * 12)) g.audio.sfx('roulette');
        if (r.itemRoll <= 0) { r.item = rollItem(r.rank, this.racers.length, this.rng); r.itemHold = 0; if (r === this.me) { g.audio.sfx('itemGet'); } }
      }
    }
    this.items?.update(dt);
    // ブーストリング
    for (const r of this.racers) {
      if (r.crashT > 0 || r.finished && r !== this.me) continue;
      const a = r.drone.prevPos, b = r.drone.state.pos;
      for (const br of rs.boostRings) {
        const da = (a.x - br.pos.x) * br.dir.x + (a.y - br.pos.y) * br.dir.y + (a.z - br.pos.z) * br.dir.z;
        const db = (b.x - br.pos.x) * br.dir.x + (b.y - br.pos.y) * br.dir.y + (b.z - br.pos.z) * br.dir.z;
        if (!(da < 0 && db >= 0)) continue;
        const u = da / (da - db);
        const cx = a.x + (b.x - a.x) * u - br.pos.x, cy = a.y + (b.y - a.y) * u - br.pos.y, cz = a.z + (b.z - a.z) * u - br.pos.z;
        if (Math.hypot(cx, cy, cz) > br.r + 0.6) continue;
        this.applyBoostRing(r, br);
      }
    }
    // 引っかかり対策：CPU が6秒進めなければ直前のゲートへ戻す。プレイヤーにはリセットを案内
    if (this.phase === 'race' || this.phase === 'finish') for (const r of this.racers) {
      if (r.finished || r.crashT > 0) { r.stuckT = 0; continue; }
      if (r.score > r.progScore + 40) { r.progScore = r.score; r.stuckT = 0; continue; }
      r.stuckT += dt;
      if (r !== this.me && r.stuckT > (r.ai?.recovering ? 8 : 6)) { r.stuckT = 0; this.stats.stuckRespawns++; this.statLog(r, 'stuck', ''); this.respawn(r); }
      if (r === this.me && r.stuckT > 5 && !this.stuckHintShown) { this.stuckHintShown = true; this.game.ui.toast('動けないときは右上のリセットボタン（キーボード: R）で復帰できます', 'reset'); }
    }
    // 順位
    for (const r of this.racers) {
      r.trackIdx = rs.path.track(r.drone.state.pos, r.trackIdx, 25);
      const sNow = rs.path.samples[r.trackIdx].s;
      const prevS = this.gateS[r.lastGate], nextS = this.gateS[r.nextGate];
      const seg = rs.path.ahead(prevS, nextS) || rs.path.length;
      const along = clamp(rs.path.ahead(prevS, sNow), 0, seg);
      const gatesDone = Math.max(0, (r.lap - 1)) * this.gates.gates.length + (r.lap > 0 ? (r.nextGate === 0 ? this.gates.gates.length : r.nextGate) : 0);
      r.score = r.finished ? 1e9 - r.finishTime : gatesDone * 10000 + (along / seg) * 9999;
    }
    const sorted = this.racers.slice().sort((a, b) => b.score - a.score);
    sorted.forEach((r, i) => (r.rank = i + 1));
    // 逆走・ゲート通過忘れ
    if (!this.me.finished && this.me.lap > 0) {
      const tg = rs.path.samples[this.me.trackIdx].t;
      const v = this.player.state.vel;
      if (v.x * tg.x + v.y * tg.y + v.z * tg.z < -3) this.me.wrongT += dt; else this.me.wrongT = Math.max(0, this.me.wrongT - dt * 2);
    }
    // ゴーストの記録（8Hz）
    this.ghostRecT += dt;
    if (this.ghostRecT >= 0.125 && this.me.lap > 0 && !this.me.finished) {
      this.ghostRecT = 0;
      const s = this.player.state;
      this.ghostRec.push(+s.pos.x.toFixed(1), +s.pos.y.toFixed(1), +s.pos.z.toFixed(1), +s.yaw.toFixed(2), +s.pitch.toFixed(2), +s.roll.toFixed(2));
    }
    // 衝突回数（ノーミス判定）
    if (this.crashes !== this.lastCrashCount) { this.lastCrashCount = this.crashes; this.noMiss = false; this.noMissLap = false; }
    // 全員ゴール or プレイヤーゴール後一定時間
    if (this.phase === 'finish' && (this.racers.every((r) => r.finished) || this.phaseT > 14)) this.endRace();
  }

  private applyBoostRing(r: Racer, br: { pos: Vec3; dir: Vec3; r: number; onBranch: number }) {
    const s = r.drone.state;
    s.boost = Math.max(s.boost, br.onBranch >= 0 ? 1.9 : 1.4);
    s.boostPower = Math.max(s.boostPower, 0.9);
    s.impulse.addScaled(br.dir, br.onBranch >= 0 ? 7 : 5);
    if (r === this.me) {
      const g = this.game;
      g.audio.sfx('boost', { vol: 0.8 });
      g.rig.fovKick = 13;
      g.particles.burst(br.pos.x, br.pos.y, br.pos.z, 34, 11, 0.55, 0.4, br.onBranch >= 0 ? [1, 0.7, 0.2] : [0.3, 1, 1]);
      this.boostCount++;
      if (br.onBranch >= 0) this.flashSub('エキスパートブースト！');
    }
  }
  private boostCount = 0;
  private flashSub(text: string) {
    this.elSub.textContent = text;
    this.elSub.classList.remove('pop'); void this.elSub.offsetWidth; this.elSub.classList.add('pop');
    clearTimeout((this.elSub as unknown as { _t: number })._t);
    (this.elSub as unknown as { _t: number })._t = window.setTimeout(() => (this.elSub.textContent = ''), 1300);
  }

  private checkGates(r: Racer) {
    const d = r.drone;
    const gate = this.gates.gates[r.nextGate];
    if (!gate.crossed(d.prevPos, d.state.pos, r === this.me ? 0.6 : 1.2)) return;
    const g = this.game;
    const isStart = r.nextGate === 0;
    r.lastGate = r.nextGate;
    r.nextGate = (r.nextGate + 1) % this.gates.gates.length;
    d.safePos.copy(gate.def.pos); d.safeYaw = gate.def.yaw;
    if (r === this.me && (!isStart || r.lap > 0) && !this.autoPilot) this.style.onGate(gate, d.prevPos, d.state.pos);
    if (r === this.me && isStart && r.lap > 0 && !this.autoPilot) this.style.onLap();
    if (r === this.me && !isStart) {
      g.audio.sfx('gate');
      const p = gate.def.pos;
      g.particles.burst(p.x, p.y, p.z, 26, 9, 0.6, 0.35, [1, 0.9, 0.4]);
      g.rig.fovKick = 6;
    }
    if (isStart) {
      if (r.lap > 0) {
        const lt = this.raceTime - r.lapStart;
        r.lapTimes.push(lt);
        if (r === this.me) this.onLapComplete(lt);
      }
      r.lapStart = this.raceTime;
      if (r === this.me && r.lap === 0) this.ghostStartT = this.raceTime;
      r.lap++;
      if (r.ai) { r.ai.useShortcut = this.rs.branches.length > 0 && this.rng.chance(r.ai.p.skill * 0.7); r.ai.branchIdx = this.rng.int(0, Math.max(0, this.rs.branches.length - 1)); }
      if (r.lap > this.course.laps) {
        r.finished = true;
        r.finishTime = this.raceTime;
        r.lap = this.course.laps;
        if (r === this.me) this.onPlayerFinish();
      } else if (r === this.me && r.lap > 1) {
        if (r.lap === this.course.laps) { this.flashCenter('FINAL LAP'); g.audio.sfx('finalLap'); g.audio.musicIntensity = 1.25; this.hud.classList.add('final'); }
        else { g.audio.sfx('lap'); this.flashCenter(`LAP ${r.lap}`); }
      }
    }
  }
  /** すぐ前（80m 以内）の相手、いなければすぐ後ろ（25m 以内）に迫る相手 */
  private rivalInfo() {
    if (this.cfg.format === 'timeattack') return null;
    const me = this.me, p = this.player.state.pos;
    const front = this.racers.find((r) => r.rank === me.rank - 1 && !r.finished);
    if (front) { const d = front.drone.state.pos.dist(p); if (d < 80) return { name: front.name, color: front.colorCss, dist: d, ahead: true }; }
    const back = this.racers.find((r) => r.rank === me.rank + 1);
    if (back) { const d = back.drone.state.pos.dist(p); if (d < 25) return { name: back.name, color: back.colorCss, dist: d, ahead: false }; }
    return null;
  }
  private onLapComplete(lt: number) {
    const g = this.game;
    const diff = lt - this.bestLapPrev;
    if (isFinite(this.bestLapPrev)) {
      this.elSplit.style.display = '';
      this.elSplit.className = `split ${diff <= 0 ? 'good' : 'bad'}`;
      this.elSplit.textContent = `LAP ${fmtTime(lt)}  ${diff <= 0 ? '−' : '+'}${Math.abs(diff).toFixed(2)}`;
      setTimeout(() => (this.elSplit.style.display = 'none'), 3500);
    }
    if (lt < this.bestLapPrev) this.bestLapPrev = lt;
    if (this.noMissLap) g.progress.dailyProgress('nomiss_lap');
    this.noMissLap = true;
  }
  private onPlayerFinish() {
    const g = this.game;
    this.phase = 'finish';
    this.phaseT = 0;
    this.controlEnabled = false;
    this.flashCenter(this.cfg.format === 'timeattack' ? 'FINISH!' : this.me.rank === 1 ? 'WIN!' : 'FINISH!');
    g.audio.sfx('goal');
    g.audio.playSong('result');
    const p = this.player.state.pos;
    g.particles.confetti(p.x, p.y + 2, p.z, 120);
    g.input.setSticksVisible(false);
    // 大接戦ならスローモーション
    const close = this.cfg.format !== 'timeattack' && this.racers.some((r) => r !== this.me && ((r.finished && this.raceTime - r.finishTime < 0.7) || (!r.finished && r.drone.state.pos.dist(p) < 14)));
    if (close) { g.slowmo(1.8, 0.3); this.flashSub('大接戦！'); }
    // プレイヤーは自動操縦に切り替え
    this.me.ai = new AIPilot({ name: 'auto', skill: 0.8, aggression: 0.3, lineOffset: 0, mistakeRate: 0, itemSmart: 0 }, 1);
    this.me.ai.speedMul = 0.5;
    this.me.ai.trackIdx = this.me.trackIdx;
    this.player.model.assist = 'standard';
    this.autoPilot = true;
  }
  private crash(r: Racer) {
    this.stats.crashes++;
    if (r !== this.me) this.statLog(r, 'crash', r.drone.lastHitKind);
    const g = this.game;
    r.crashT = 1.4;
    const p = r.drone.state.pos;
    g.particles.burst(p.x, p.y, p.z, 40, 10, 0.9, 0.5, [1, 0.6, 0.2], -8);
    g.particles.burst(p.x, p.y, p.z, 20, 4, 1.4, 0.9, [0.4, 0.4, 0.45], 2);
    r.drone.visible = false;
    if (r === this.me) { g.audio.sfx('crash'); this.flashCenter('CRASH!'); g.vibrate([60, 40, 120]); g.save.data.stats.crashes++; this.noMiss = false; }
  }
  /** CPU 統計用の記録（ベンチ・テスト時のみ。最大 2000 件） */
  private statLog(r: Racer, ev: string, kind: string) {
    if (this.stats.log.length >= 2000) return;
    const p = r.drone.state.pos;
    let g: string | undefined;
    if (kind === 'gate') {
      // 最寄りのゲートに対する局所座標（横, 縦, 前後）と進入角
      let best = this.gates.gates[0], bd = Infinity, bi = 0;
      this.gates.gates.forEach((x, i) => { const d = x.def.pos.dist(p); if (d < bd) { bd = d; best = x; bi = i; } });
      const c = best.def.pos, v = r.drone.state.vel;
      const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
      const lx = dx * best.right.x + dy * best.right.y + dz * best.right.z, ly = dx * best.up.x + dy * best.up.y + dz * best.up.z, ln = best.side(p);
      const vn = v.x * best.normal.x + v.y * best.normal.y + v.z * best.normal.z;
      g = `#${bi}${bi === r.nextGate ? '(次)' : ''} 横${lx.toFixed(1)}/${(best.def.w / 2).toFixed(1)} 縦${ly.toFixed(1)}/${(best.def.h / 2).toFixed(1)} 前後${ln.toFixed(1)} 角${(Math.acos(Math.max(-1, Math.min(1, vn / Math.max(0.1, v.len())))) * 57.3).toFixed(0)}°`;
    }
    this.stats.log.push({ s: Math.round(this.rs.path.samples[r.ai?.trackIdx ?? 0]?.s ?? 0), x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z), kind, v: Math.round(r.drone.state.vel.len()), ev, g, t: Math.round(this.raceTime ?? 0), ng: r.nextGate, ph: this.phase });
  }
  private respawn(r: Racer) {
    this.stats.respawns++;
    const d = r.drone;
    const gate = this.gates.gates[r.lastGate];
    const pos = gate.def.pos.clone().addScaled(gate.normal, 3);
    d.state.reset(pos, gate.def.yaw, false);
    d.state.hp = d.state.maxHp * 0.7;
    d.state.ghost = 1.5;
    d.visible = true;
    // コース上の位置もゲートの場所に合わせ直す（離れた場所の区間を拾わないように）
    const gi = Math.max(0, this.rs.path.samples.findIndex((sm) => sm.s >= this.gateS[r.lastGate]));
    r.trackIdx = this.rs.path.track(pos, gi, 20);
    if (r.ai) r.ai.trackIdx = r.trackIdx;
    r.progScore = -1; r.stuckT = 0;
    if (r === this.me) { this.game.rig.snap(); this.game.audio.sfx('whoosh'); }
  }
  /** プレイヤーの手動リセット（最後のゲートへ） */
  resetPlayer(manual = false) {
    if (this.phase !== 'race' || this.me.crashT > 0) return;
    this.respawn(this.me);
    if (manual) this.game.ui.toast('最後に通過したゲートに戻りました', 'reset');
  }

  // ---------------- アイテム ----------------
  useItem(r: Racer) {
    if (!r.item || this.phase !== 'race' || r.crashT > 0) return;
    const g = this.game;
    const s = r.drone.state;
    const id = r.item;
    r.item = null;
    const isMe = r === this.me;
    const vol = isMe ? 1 : 0.35;
    switch (id) {
      case 'turbo': s.boost = 3; s.boostPower = 1; if (isMe) { g.audio.sfx('boost', { vol }); g.rig.fovKick = 12; } break;
      case 'wind': s.boost = 1.2; s.boostPower = 1.4; s.impulse.copy(s.forward(new Vec3())).scale(14); if (isMe) { g.audio.sfx('wind', { vol }); g.rig.fovKick = 10; } break;
      case 'shield': s.shield = 8; s.jammed = 0; if (isMe) g.audio.sfx('shield', { vol }); break;
      case 'ghost': s.ghost = 5; if (isMe) g.audio.sfx('ghost', { vol }); break;
      case 'stabilizer': s.stabilizer = 6; s.jammed = 0; if (isMe) g.audio.sfx('stabilize', { vol }); break;
      case 'recovery': s.hp = Math.min(s.maxHp, s.hp + 45); if (isMe) g.audio.sfx('heal', { vol }); break;
      case 'jam': {
        if (isMe) g.audio.sfx('jam');
        const p = s.pos;
        g.particles.burst(p.x, p.y, p.z, 40, 18, 0.5, 0.5, [0.8, 0.4, 1]);
        for (const o of this.racers) {
          if (o === r || o.finished) continue;
          if (o.drone.state.pos.dist(p) < 28) {
            if (o.drone.state.shield > 0) continue;
            o.drone.state.jammed = 2.2;
            if (o === this.me) { g.audio.sfx('jammed'); g.ui.toast(`${r.name} のジャミングパルス！`, 'info'); g.rig.addShake(0.5); }
          }
        }
        break;
      }
    }
    if (isMe) {
      const p = s.pos; g.particles.burst(p.x, p.y, p.z, 16, 5, 0.5, 0.3, r.drone.glowRGB);
    }
  }
  private aiItems(r: Racer, dt: number) {
    if (!r.item || !r.ai) return;
    r.itemHold += dt;
    const s = r.drone.state;
    const smart = r.ai.p.itemSmart;
    let use = r.itemHold > 6 + (1 - smart) * 4;
    const kappa = this.rs.path.curvatureAhead(this.rs.path.samples[r.trackIdx].s, 40);
    switch (r.item) {
      case 'turbo': case 'wind': {
        // 加速系は次のゲートの手前（約70m以内）では使わない（減速して正面から入る必要があるため）
        const toGate = this.rs.path.ahead(this.rs.path.samples[r.trackIdx].s, this.gateS[r.nextGate]);
        use = (use || (kappa < 0.008 && r.itemHold > 1)) && (toGate > 70 || r.itemHold > 16);
        break;
      }
      case 'recovery': use = use || s.hp < 60; break;
      case 'jam': use = use || this.racers.some((o) => o !== r && o.drone.state.pos.dist(s.pos) < 18 && o.rank < r.rank); break;
      case 'shield': case 'stabilizer': case 'ghost': use = use || r.itemHold > 2 * (1 - smart) + 1; break;
    }
    if (use) this.useItem(r);
  }

  onAction(a: Parameters<FlightScene['onAction']>[0]) {
    if (this.phase === 'intro' && (a === 'confirm' || a === 'item')) { this.skipIntro(); return; }
    if (this.phase === 'race' && a === 'item' && !this.paused) { this.useItem(this.me); return; }
    if (this.phase === 'grid' && (a === 'camera')) { this.cycleCamera(); return; }
    if (this.phase === 'race' || this.phase === 'grid') super.onAction(a);
    else if (a === 'pause' && this.phase === 'intro') this.skipIntro();
  }

  // ---------------- HUD 更新 ----------------
  private flashCenter(text: string) {
    const el = this.elCenter;
    el.textContent = text;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    clearTimeout((el as unknown as { _t: number })._t);
    (el as unknown as { _t: number })._t = window.setTimeout(() => (el.textContent = ''), 1100);
  }
  private prevRank = 0;
  private spurtShown = false;
  private updateHud(_dt: number) {
    const g = this.game;
    this.drawScreen(_dt);
    const me = this.me;
    const rk = me.rank;
    const suf = rk === 1 ? 'st' : rk === 2 ? 'nd' : rk === 3 ? 'rd' : 'th';
    if (rk !== this.prevRank) {
      const up = this.prevRank > 0 && rk < this.prevRank, down = this.prevRank > 0 && rk > this.prevRank;
      clear(this.elRank);
      this.elRank.append(String(rk), h('small', null, suf));
      this.elRank.className = `rank outline r${Math.min(rk, 4)}`;
      if ((up || down) && this.phase === 'race') {
        void this.elRank.offsetWidth;
        this.elRank.classList.add(up ? 'up' : 'down');
        this.elRank.appendChild(h('i', { class: 'delta' }, up ? '▲' : '▼'));
        if (up) g.audio.sfx('overtake'); else g.audio.sfx('overtaken');
      }
      this.prevRank = rk;
    }
    // ラストスパート：最終ラップ後半で前後のライバルが近い
    if (!this.spurtShown && this.phase === 'race' && me.lap === this.course.laps && !me.finished) {
      const lapS = this.rs.path.ahead(this.gateS[0], this.rs.path.samples[me.trackIdx].s);
      if (lapS > this.rs.path.length * 0.7) {
        const close = this.racers.some((r) => r !== me && Math.abs(r.rank - me.rank) === 1 && r.drone.state.pos.dist(this.player.state.pos) < 35);
        if (close) { this.spurtShown = true; this.flashSub('ラストスパート！'); g.audio.sfx('spurt'); g.audio.musicIntensity = 1.4; }
      }
    }
    const lapN = Math.max(1, Math.min(me.lap, this.course.laps));
    const lapKey = `${lapN}/${this.course.laps}`;
    if (this.elLap.dataset.k !== lapKey) {
      this.elLap.dataset.k = lapKey;
      clear(this.elLap);
      this.elLap.append(h('b', null, 'LAP'), h('span', { class: 'n' }, String(lapN)), h('span', { class: 'of' }, `/${this.course.laps}`));
      const pips = h('span', { class: 'pips' });
      for (let i = 1; i <= this.course.laps; i++) pips.appendChild(h('i', { class: i < lapN ? 'done' : i === lapN ? 'cur' : '' }));
      this.elLap.appendChild(pips);
      this.elLap.classList.toggle('final', lapN === this.course.laps && this.course.laps > 1);
    }
    this.elTime.textContent = fmtTime(this.phase === 'race' || this.phase === 'finish' ? (me.finished ? me.finishTime : this.raceTime) : 0);
    // アイテム表示
    if (this.items) {
      const rolling = me.itemRoll > 0;
      this.elItem.classList.toggle('rolling', rolling);
      const shown = rolling ? (['turbo', 'shield', 'ghost', 'wind', 'stabilizer', 'jam', 'recovery'] as ItemId[])[Math.floor(performance.now() / 90) % 7] : me.item;
      const cur = this.elItem.dataset.it || '';
      if (cur !== (shown || '')) {
        this.elItem.dataset.it = shown || '';
        Array.from(this.elItem.querySelectorAll('.icon')).forEach((e) => e.remove());
        if (shown) this.elItem.insertBefore(svg(ICON[itemInfo(shown).icon as IconName]), this.elItemName);
        this.elItemName.textContent = shown && !rolling ? itemInfo(shown).name : rolling ? '？？？' : '';
      }
    }
    // 警告
    let warn = '';
    if (this.phase === 'race' && !me.finished) {
      if (me.wrongT > 1.5) warn = '逆走しています！';
      else if (me.lap > 0) {
        const ahead = this.rs.path.ahead(this.gateS[me.nextGate], this.rs.path.samples[me.trackIdx].s);
        if (ahead > 18 && ahead < this.rs.path.length * 0.5) warn = 'ゲートを通過していません！戻りましょう';
      }
    }
    if (warn !== this.elWarn.textContent) { this.elWarn.textContent = warn; this.elWarn.style.display = warn ? '' : 'none'; if (warn && !this.wrongWayShown) { g.audio.sfx('warn'); } this.wrongWayShown = !!warn; }
    // 次のゲートのマーカー
    const cam = g.rig.cam;
    const ng = this.gates.gates[me.nextGate];
    const scr = { x: 0, y: 0, z: 0 };
    const showMarker = (this.phase === 'race' || this.phase === 'grid') && !me.finished;
    if (showMarker && cam.project(ng.def.pos, scr) && scr.x > 0.03 && scr.x < 0.97 && scr.y > 0.05 && scr.y < 0.95) {
      this.elMarker.style.display = '';
      this.elMarker.style.left = `${scr.x * 100}%`;
      this.elMarker.style.top = `calc(${scr.y * 100}% - ${ng.def.h * 3 + 30}px)`;
      (this.elMarker.querySelector('.dst') as HTMLElement).textContent = `${Math.round(ng.def.pos.dist(this.player.state.pos))}m`;
      this.elEdge.style.display = 'none';
    } else {
      this.elMarker.style.display = 'none';
      if (showMarker) {
        // 画面外：端に矢印
        const v = ng.def.pos.clone().sub(cam.pos);
        const x = v.dot(cam.right), y = v.dot(cam.up);
        const ang = Math.atan2(-y, x);
        const ex = 50 + Math.cos(ang) * 42, ey = 50 + Math.sin(ang) * 38;
        this.elEdge.style.display = '';
        this.elEdge.style.left = `${ex}%`; this.elEdge.style.top = `${ey}%`;
        this.elEdge.style.transform = `rotate(${(ang * 180) / Math.PI + 180}deg)`;
        // 画面外の次のゲートまでの距離（矢印の横に。文字は回転させない）
        this.elEdgeDist.style.display = ''; this.elEdgeDist.style.left = `${50 + Math.cos(ang) * 34}%`; this.elEdgeDist.style.top = `${50 + Math.sin(ang) * 30}%`;
        this.elEdgeDist.textContent = `次のゲート ${Math.round(ng.def.pos.dist(this.player.state.pos))}m`;
      } else this.elEdge.style.display = 'none';
    }
    if (this.elEdge.style.display === 'none') this.elEdgeDist.style.display = 'none';
    // ライバルの名前
    clear(this.elNames);
    if (this.phase === 'race' || this.phase === 'grid') {
      for (const r of this.racers) {
        if (r === me || !r.drone.visible) continue;
        const p = r.drone.state.pos;
        const d = p.dist(cam.pos);
        if (d > 55) continue;
        const pp = p.clone(); pp.y += 1.2;
        if (!cam.project(pp, scr) || scr.x < 0 || scr.x > 1 || scr.y < 0 || scr.y > 1) continue;
        this.elNames.appendChild(h('div', { class: 'nm', style: `left:${scr.x * 100}%;top:${scr.y * 100}%;border-left:4px solid ${r.colorCss}` }, this.phase === 'race' ? `${r.rank} ${r.name}` : r.name));
      }
    }
    // ミニマップ
    const dots: MapDot[] = this.racers.filter((r) => r !== me).map((r) => ({ x: r.drone.state.pos.x, z: r.drone.state.pos.z, color: r.colorCss, r: 3.6, dy: r.drone.state.pos.y - this.player.state.pos.y }));
    const gp = ng.def.pos;
    dots.push({ x: gp.x, z: gp.z, color: '#7ff0ff', r: 3, ring: true } as never);
    if (this.ghostDrone) { const gs = this.ghostDrone.state.pos; dots.push({ x: gs.x, z: gs.z, color: '#9be7ff', r: 3 }); }
    this.mm.draw(dots, this.player.state.pos, this.player.state.yaw);
    // 音：最も近いライバル
    let nd = 999, pan = 0;
    for (const r of this.racers) { if (r === me) continue; const d = r.drone.state.pos.dist(this.player.state.pos); if (d < nd) { nd = d; pan = r.drone.state.pos.clone().sub(cam.pos).dot(cam.right) / Math.max(1, d); } }
    g.audio.updateRivals(nd, pan);
  }

  protected frameUpdate(dt: number) {
    // ゴースト再生
    if (this.ghostDrone && this.ghostData && this.ghostStartT >= 0) {
      const f = (this.raceTime - this.ghostStartT) / 0.125;
      const n = this.ghostData.length / 6 - 1;
      const i0 = Math.min(Math.max(0, Math.floor(f)), n), i1 = Math.min(i0 + 1, n), u = Math.min(1, Math.max(0, f - i0));
      const d = this.ghostData, a = i0 * 6, b = i1 * 6;
      const gs = this.ghostDrone.state;
      gs.pos.set(d[a] + (d[b] - d[a]) * u, d[a + 1] + (d[b + 1] - d[a + 1]) * u, d[a + 2] + (d[b + 2] - d[a + 2]) * u);
      gs.quat.setYawPitchRoll(d[a + 3], d[a + 4], d[a + 5]); gs.motor = 0.6;
    }
    if (this.phase === 'finish') {
      // ゴール後の演出カメラ
      this.game.rig.cinematic(this.player.state.pos, this.phaseT, 9, 2.5, 0.35);
    }
    void dt;
  }

  protected renderExtra(dt: number) {
    const g = this.game, r = g.renderer;
    this.gates.render(this.me.nextGate, (this.me.nextGate + 1) % this.gates.gates.length, this.raceTime + this.phaseT);
    this.items?.render(this.raceTime + this.phaseT, g.rig.cam.pos);
    for (const rc of this.racers) {
      if (rc === this.me) continue;
      const p = rc.drone.state.pos;
      if (p.dist(g.rig.cam.pos) > r.quality.drawDistance) continue;
      rc.drone.render(r, dt, g.particles, undefined, false);
    }
    if (this.ghostDrone && this.ghostStartT >= 0 && !this.me.finished) this.ghostDrone.render(r, dt);
    if (this.podiumMesh) r.draw(this.podiumMesh, this.podiumMatrix);
    // ステージ固有のパーティクル演出
    this.stageFx(dt);
  }
  private fxT = 0;
  private stageFx(dt: number) {
    this.fxT += dt;
    const g = this.game;
    const st = this.rs as unknown as { waterfallPos?: Vec3; waterfallTop?: number };
    if (st.waterfallPos && g.rig.cam.pos.dist(st.waterfallPos) < 160) {
      for (let i = 0; i < 3; i++) {
        const p = st.waterfallPos;
        g.particles.emit(p.x + (Math.random() - 0.5) * 12, p.y + Math.random() * 2, p.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, 2 + Math.random() * 2, 1.4, 1.2, 3, [0.9, 0.97, 1], 0.35, -1, 0.5);
      }
    }
  }

  // ---------------- 終了・表彰台・リザルト ----------------
  private podiumMatrix = mat4.create();
  private endRace() {
    if (this.phase === 'podium' || this.phase === 'results') return;
    // 未ゴールの CPU は予測タイム
    for (const r of this.racers) {
      if (r.finished) continue;
      const remainLaps = this.course.laps - Math.max(0, r.lap - 1);
      const avg = r.lapTimes.length ? r.lapTimes.reduce((a, b) => a + b, 0) / r.lapTimes.length : (this.course.targetLap[0] * 1.15);
      r.finishTime = this.raceTime + avg * Math.max(0.2, remainLaps - (r.score % 10000) / 10000 / this.gates.gates.length);
      r.finished = true;
    }
    const sorted = this.racers.slice().sort((a, b) => a.finishTime - b.finishTime);
    sorted.forEach((r, i) => (r.rank = i + 1));
    if (this.cfg.format === 'timeattack' || this.racers.length < 3) { this.showResults(); return; }
    this.showPodium(sorted);
  }
  private showPodium(sorted: Racer[]) {
    const g = this.game;
    this.phase = 'podium';
    this.phaseT = 0;
    const st = this.rs.path.at(this.gateS[0]);
    const base = st.p.clone().addScaled(st.t, 20);
    base.y = this.rs.world.floorHeight(base.x, base.z) + 0.1;
    const right = new Vec3(st.t.z, 0, -st.t.x).normalize();
    const b = new MeshBuilder();
    const yaw = Math.atan2(-st.t.x, -st.t.z) + Math.PI;
    b.push().rotateY(yaw);
    // 表彰台（機体の見た目に合わせた大きさ）。台の前面に順位の色帯
    b.color('#ffd23f').push().translate(0, 0, 0).boxBase(2.2, 1.6, 2.2).pop();
    b.color('#cfd8e6').push().translate(-2.4, 0, 0).boxBase(2.2, 1.1, 2.2).pop();
    b.color('#e8a062').push().translate(2.4, 0, 0).boxBase(2.2, 0.7, 2.2).pop();
    b.color('#ffffff', 0.6).push().translate(0, 0.6, -1.12).boxBase(1.2, 0.5, 0.05).pop();
    b.color('#ffffff', 0.6).push().translate(-2.4, 0.4, -1.12).boxBase(0.9, 0.35, 0.05).pop();
    b.color('#ffffff', 0.6).push().translate(2.4, 0.2, -1.12).boxBase(0.6, 0.3, 0.05).pop();
    b.color('#10274d').push().translate(0, -0.2, 0).boxBase(8, 0.25, 3.4).pop();
    b.pop();
    this.podiumMesh = g.renderer.createMesh(b.build());
    mat4.compose(this.podiumMatrix, base, new Quat());
    const spots = [[0, 1.6 + 0.9], [-2.4, 1.1 + 0.9], [2.4, 0.7 + 0.9]];
    // 右方向はコース進行方向を背にして見たとき
    sorted.slice(0, 3).forEach((r, i) => {
      const p = base.clone().addScaled(right, spots[i][0]);
      p.y += spots[i][1] - 0.2;
      r.drone.state.reset(p, yaw, false);
      this.podiumSpots.set(r, p.clone());
      r.drone.visible = true;
      r.crashT = 0;
    });
    for (const r of sorted.slice(3)) r.drone.visible = false;
    this.podiumBase = base;
    this.podiumYaw = yaw;
    g.input.setSticksVisible(false);
    g.ui.setHud(null);
    const top = sorted[0];
    const msg = h('div', { class: 'screen', style: 'pointer-events:auto;justify-content:flex-end;align-items:center', onclick: () => this.showResults() },
      h('div', { class: 'outline', style: 'font-size:46px;font-weight:800;font-style:italic;animation:pop2 .6s both' }, top === this.me ? '優勝おめでとう！' : `優勝：${top.name}`),
      h('div', { class: 'outline-thin', style: 'font-size:16px;margin-top:6px' }, 'タップで結果へ'));
    g.ui.setScreen({ el: msg, onBack: () => this.showResults() });
    g.audio.sfx('fanfare');
    this.podiumConfettiT = 0;
  }
  private podiumBase = new Vec3();
  private podiumSpots = new Map<Racer, Vec3>();
  private podiumYaw = 0;
  private podiumConfettiT = 0;

  render(dt: number) {
    if (this.phase === 'podium' || this.phase === 'results') {
      const g = this.game;
      this.phaseT += dt;
      // 表彰台の機体はその場でホバリング
      for (const r of this.racers) { const s = r.drone.state; s.vel.set(0, 0, 0); s.motor = 0.45; const sp = this.podiumSpots.get(r); if (sp) s.pos.set(sp.x, sp.y + Math.sin(this.phaseT * 2 + r.rank) * 0.12, sp.z); s.quat.setYawPitchRoll(this.podiumYaw, 0, Math.sin(this.phaseT * 1.5 + r.rank) * 0.05); }
      const fwd = new Vec3(-Math.sin(this.podiumYaw), 0, -Math.cos(this.podiumYaw));
      const cp = this.podiumBase.clone().addScaled(fwd, 7.5 + Math.sin(this.phaseT * 0.3) * 0.8);
      cp.y += 2.6;
      const rr = new Vec3(fwd.z, 0, -fwd.x);
      cp.addScaled(rr, Math.sin(this.phaseT * 0.25) * 2.5);
      g.rig.cam.pos.copy(cp);
      g.rig.cam.lookAt(this.podiumBase.clone().add(new Vec3(0, 1.7, 0)));
      g.rig.cam.fov = 50;
      this.podiumConfettiT -= dt;
      if (this.podiumConfettiT <= 0) { this.podiumConfettiT = 0.6; const p = this.podiumBase; g.particles.confetti(p.x + (Math.random() - 0.5) * 6, p.y + 7, p.z + (Math.random() - 0.5) * 4, 40); }
      if (this.phase === 'podium' && this.phaseT > 7) this.showResults();
    }
    super.render(dt);
  }

  private showResults() {
    if (this.phase === 'results') return;
    const g = this.game;
    this.phase = 'results';
    const d = g.save.data;
    const me = this.me;
    const rank = me.rank;
    const total = me.finishTime;
    const bestLap = Math.min(...me.lapTimes, Infinity);
    const key = this.key;
    const rec = d.races[key] || (d.races[key] = { plays: 0, wins: 0 });
    if (AI_COACH) setLastReport({ kind: 'race', course: String((this.course as { name?: string }).name || this.cfg.course), format: this.cfg.format, difficulty: this.cfg.difficulty,
      rank: this.cfg.format === 'timeattack' ? null : rank, racers: this.racers.length, totalSec: Math.round(total * 100) / 100, lapSec: me.lapTimes.map((t) => Math.round(t * 100) / 100),
      bestLapSec: isFinite(bestLap) ? Math.round(bestLap * 100) / 100 : null, prevBestLapSec: rec.bestLap ? Math.round(rec.bestLap * 100) / 100 : null, targetLapSec: [...this.course.targetLap],
      crashes: this.crashes, noMiss: this.noMiss, stickMode: g.settings.stickMode, assist: g.settings.assist, camera: String(g.rig.mode) });
    rec.plays = (rec.plays || 0) + 1;
    const newBestTotal = !rec.bestTotal || total < rec.bestTotal;
    const newBestLap = isFinite(bestLap) && (!rec.bestLap || bestLap < rec.bestLap);
    if (newBestTotal) rec.bestTotal = total;
    if (newBestLap) rec.bestLap = bestLap;
    // スター評価
    let starsN: number;
    const tl = this.course.targetLap;
    if (this.cfg.format === 'timeattack') starsN = bestLap <= tl[2] ? 3 : bestLap <= tl[1] ? 2 : bestLap <= tl[0] ? 1 : 0;
    else starsN = rank === 1 ? 3 : rank <= 3 ? 2 : 1;
    if (this.cfg.format !== 'timeattack') rec.bestRank = Math.min(rec.bestRank || 9, rank);
    rec.stars = Math.max(rec.stars || 0, starsN);
    if (this.cfg.format === 'timeattack' && newBestTotal && this.ghostRec.length) rec.ghost = this.ghostRec.join(',');
    d.stats.races++;
    if (rank === 1 && this.cfg.format !== 'timeattack') { d.stats.wins++; rec.wins = (rec.wins || 0) + 1; }
    // 報酬
    const diffK = { easy: 1, normal: 1.5, hard: 2.2 }[this.cfg.difficulty];
    const coins = Math.round((this.cfg.format === 'timeattack' ? 40 + starsN * 30 : [160, 120, 100, 80, 60, 50, 40, 30][rank - 1]) * diffK);
    const xp = Math.round((60 + starsN * 40) * diffK);
    g.progress.addCoins(coins);
    g.progress.addXP(xp);
    // スタイルポイントのボーナスとコースメダル
    const styleCoins = this.style.bonusCoins;
    if (styleCoins > 0) g.progress.addCoins(styleCoins);
    const medal = lapMedal(bestLap, tl);
    const newMedal = medalRank(medal) > medalRank(rec.medal);
    if (newMedal) rec.medal = medal;
    // 実績
    g.progress.unlock('first_race');
    g.progress.dailyProgress('race_any');
    if (rank <= 3 && this.cfg.format !== 'timeattack') g.progress.dailyProgress('race_top3');
    if (rank === 1 && this.cfg.format !== 'timeattack') {
      g.progress.unlock('first_win');
      const courses = ['tropical', 'neon', 'mountain'];
      if (courses.every((c) => Object.entries(d.races).some(([k, r]) => k.startsWith(c + ':') && r.bestRank === 1))) g.progress.unlock('win_all_courses');
      if (g.rig.mode === 'fpv' || g.rig.mode === 'fpvWide') g.progress.unlock('fpv_master');
    }
    if (this.noMiss) g.progress.unlock('no_miss');
    if (this.cfg.format === 'timeattack' && newBestTotal && rec.plays > 1) g.progress.unlock('time_attack');
    if (g.settings.assist === 'expert' && g.settings.expertMode === 'acro') g.progress.unlock('acro_pilot');
    // グランプリのポイント
    let gpTable: HTMLElement | null = null;
    let gpNext: (() => void) | null = null;
    if (this.cfg.gp) {
      const gp = this.cfg.gp;
      const sorted = this.racers.slice().sort((a, b) => a.rank - b.rank);
      sorted.forEach((r, i) => { gp.points[r.id] = (gp.points[r.id] || 0) + GP_POINTS[i]; });
      const names: Record<string, string> = {}; this.racers.forEach((r) => (names[r.id] = r.name));
      const standing = Object.entries(gp.points).sort((a, b) => b[1] - a[1]);
      gpTable = h('div', { class: 'panel', style: 'min-width:240px' }, h('h3', null, `グランプリ総合（${gp.index + 1}/${gp.courses.length}）`),
        ...standing.map(([id, p], i) => h('div', { class: `result-row ${id === 'player' ? 'me' : ''}`, style: `animation-delay:${i * 0.05}s` }, h('span', { class: 'pos' }, String(i + 1)), h('span', { class: 'nm' }, names[id] || id), h('span', { class: 'tm' }, `${p}pt`))));
      const last = gp.index >= gp.courses.length - 1;
      if (!last) gpNext = () => g.setScene(() => new RaceScene(g, { ...this.cfg, course: gp.courses[gp.index + 1], gp: { ...gp, index: gp.index + 1 } }));
      else {
        const myPos = standing.findIndex(([id]) => id === 'player') + 1;
        const prev = d.grandPrix[this.cfg.difficulty] || 9;
        d.grandPrix[this.cfg.difficulty] = Math.min(prev, myPos);
        if (myPos === 1) { g.progress.unlock('grandprix_gold'); if (this.cfg.difficulty === 'hard') g.progress.unlock('grandprix_gold_all'); g.progress.addCoins(500); }
        gpTable.appendChild(h('div', { style: 'margin-top:10px;font-weight:800;font-size:20px;text-align:center' }, myPos === 1 ? '🏆 グランプリ優勝！ ボーナス +500コイン' : `総合 ${myPos}位`));
      }
    }
    g.save.save();
    // 画面
    const rows = this.racers.slice().sort((a, b) => a.rank - b.rank).map((r, i) => h('div', { class: `result-row ${r === me ? 'me' : ''}`, style: `animation-delay:${i * 0.06}s` },
      h('span', { class: 'pos' }, String(r.rank)), h('span', { style: `width:12px;height:12px;border-radius:50%;background:${r.colorCss}` }), h('span', { class: 'nm' }, r.name), h('span', { class: 'tm' }, fmtTime(r.finishTime))));
    const lapList = me.lapTimes.map((t, i) => h('div', { class: 'row', style: 'justify-content:space-between;font-weight:800' }, h('span', null, `LAP ${i + 1}`), h('span', { style: t === bestLap ? 'color:var(--coral)' : '' }, fmtTime(t))));
    const el = h('div', { class: 'screen dim', style: 'align-items:center;justify-content:center' },
      h('div', { class: 'row result-wrap', style: 'gap:16px;align-items:stretch;flex-wrap:wrap;justify-content:center;max-height:100%;overflow:auto' },
        h('div', { class: 'panel result-main', style: 'min-width:300px' },
          h('div', { class: 'ribbon', style: 'margin-top:-30px' }, this.cfg.format === 'timeattack' ? 'タイムアタック結果' : 'レース結果'),
          h('div', { class: 'row', style: 'justify-content:space-between;margin:10px 0' },
            h('div', { class: 'result-big' }, this.cfg.format === 'timeattack' ? fmtTime(total) : `${rank}位`),
            stars(starsN)),
          newBestTotal ? h('div', { class: 'tag fiction', style: 'margin-bottom:6px' }, '自己ベスト更新！') : null,
          this.cfg.format === 'timeattack' ? null : h('div', null, ...rows),
          h('div', { style: 'margin-top:8px' }, ...lapList),
          h('div', { class: 'muted', style: 'font-size:13px;margin-top:4px' }, `ベストラップ ${fmtTime(bestLap)} ／ 自己ベスト ${fmtTime(rec.bestLap ?? Infinity)}`),
          h('div', { class: 'reward', style: 'margin-top:10px' }, h('span', { class: 'pill' }, svg(ICON.coin), `+${coins}`), h('span', { class: 'pill' }, svg(ICON.star), `+${xp} XP`), this.noMiss ? h('span', { class: 'pill' }, svg(ICON.shield), 'ノーミス！') : null)),
        gpTable,
        h('div', { class: 'panel style-result', style: 'min-width:230px' },
          h('h3', null, 'スタイル'),
          h('div', { class: 'style-total' }, String(this.style.points), h('small', null, ' pt')),
          ...this.style.summary().map(([k, v], i) => h('div', { class: 'result-row', style: `animation-delay:${0.2 + i * 0.06}s` }, h('span', { class: 'nm' }, k), h('span', { class: 'tm' }, v))),
          h('div', { class: 'reward', style: 'margin-top:8px' }, h('span', { class: 'pill' }, svg(ICON.coin), `ボーナス +${styleCoins}`)),
          h('div', { class: 'medal-box' },
            medal ? h('div', { class: `medal ${medal}` }, h('span', null, MEDAL_NAME[medal][0])) : h('div', { class: 'medal none' }, h('span', null, '−')),
            h('div', null, h('b', null, medal ? `${MEDAL_NAME[medal]}メダル` : 'メダルなし'), newMedal ? h('div', { class: 'tag fiction' }, 'NEW!') : null,
              h('div', { class: 'muted', style: 'font-size:12px' }, `ベストラップ目標　金 ${fmtTime(tl[2])}／銀 ${fmtTime(tl[1])}／銅 ${fmtTime(tl[0])}`)))),
        h('div', { class: 'result-btns' },
          gpNext ? btn('次のレースへ', gpNext, { icon: 'next', cls: 'mint', autofocus: true }) : null,
          AI_COACH ? btn('AIコーチ', () => openCoach(g), { icon: 'chart', cls: 'yellow ai-coach-btn' }) : null,
          !this.cfg.gp ? btn('もう一度', () => g.setScene(() => new RaceScene(g, this.cfg)), { icon: 'retry', cls: 'mint', autofocus: true }) : null,
          btn('コース選択', () => g.go('raceSelect'), { icon: 'race' }),
          btn('タイトルへ', () => g.go('title'), { icon: 'home', cls: 'white' }))));
    g.ui.setScreen({ el, onBack: () => g.go('raceSelect') });
  }

  protected restart() { this.game.setScene(() => new RaceScene(this.game, this.cfg.gp ? { ...this.cfg, gp: { ...this.cfg.gp, points: {} , index: 0 }, course: this.cfg.gp.courses[0] } : this.cfg)); }
  protected quitToSelect() { this.game.go('raceSelect'); }
  protected pauseExtra() {
    return [h('div', { class: 'muted', style: 'text-align:center;font-size:14px' }, `${this.course.name} ／ ${FORMAT_NAME[this.cfg.format]}`)];
  }
  protected disposeExtra() {
    this.gates?.dispose();
    this.items?.dispose();
    for (const r of this.racers) if (r.drone !== this.player) r.drone.dispose();
    this.ghostDrone?.dispose();
    if (this.podiumMesh) this.game.renderer.disposeMesh(this.podiumMesh);
  }
}
void damp; void FIXED_DT; void Gate;
