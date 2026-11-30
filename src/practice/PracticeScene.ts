// =============================================================
//  PracticeScene.ts — 練習モード（20カリキュラム）
//   ステップ形式のガイド付きレッスン・スティック発光ガイド・採点・アドバイス・苦手分析
// =============================================================
import { FlightScene } from '../game/FlightScene';
import type { Game } from '../game/Game';
import lessonsData from '../../data/lessons.json';
import { IndoorArena, LawnPark, ObstacleField } from '../stages/practice';
import type { Stage } from '../world/Stage';
import { Vec3, Quat, mat4, clamp, wrapAngle, DEG } from '../engine/math';
import { MeshBuilder } from '../engine/geometry';
import type { GPUMesh } from '../engine/renderer';
import { Gate, buildGateMesh } from '../race/Gates';
import { DroneEntity } from '../game/DroneEntity';
import { h, clear, fmtTime, svg } from '../ui/dom';
import { ICON } from '../ui/icons';
import { btn, stars, infoToggle } from '../ui/UI';
import { stickDiagram, Axis } from '../ui/screens/controls';
import { stickLabels } from '../input/types';
import type { CameraMode } from '../save/settings';
import type { ActionButton } from '../input/types';
import { AI_COACH } from '../ai/aiConfig';
import { setLastReport, PART_EN } from '../ai/flightReport';
import { openCoach, lessonTitleEn } from '../ai/coachUI';
import { uiLang, jaLessonTitle } from '../ai/i18nEn';

const AXIS_JA: Record<Axis, string> = { throttle: '上昇・下降（スロットル）', pitch: '前進・後進（ピッチ）', yaw: '旋回（ヨー）', roll: '左右移動（ロール）' };

export interface StepDef { type: string; text: string; axes?: Axis[]; axis?: Axis; dir?: number; height?: number; pos?: number[]; abs?: boolean; r?: number; time?: number; y?: number; tol?: number; deg?: number; stay?: number; points?: number[][]; circle?: number[]; eight?: number[]; band?: number[]; keepYaw?: boolean; faceIn?: boolean; gates?: number[][]; noCrash?: number; measure?: boolean; }
export interface LessonDef { id: string; no: number; title: string; stage: string; camera: CameraMode; skills: string[]; intro: string; steps: StepDef[]; }
export const LESSONS: LessonDef[] = lessonsData.lessons as LessonDef[];

export function gradeOf(score: number) { return score >= 90 ? 'S' : score >= 75 ? 'A' : score >= 60 ? 'B' : 'C'; }

export class PracticeScene extends FlightScene {
  name = 'practice';
  lesson: LessonDef;
  stepIdx = -1;
  private stepT = 0;
  private hold = 0;
  private sub = 0;
  private routePts: Vec3[] = [];
  private gateObjs: { gate: Gate; mesh: GPUMesh; glow: GPUMesh }[] = [];
  private box!: GPUMesh;
  private pillar!: GPUMesh;
  private arrow!: GPUMesh;
  private m = mat4.create();
  private elCard!: HTMLElement;
  private started = false;
  private finished = false;
  private origin = new Vec3();
  private startYaw = 0;
  // 計測
  private errSum = 0; private errN = 0;
  private altSamples: number[] = [];
  private jerkSum = 0; private jerkN = 0;
  private lastInp = { t: 0, p: 0, y: 0, r: 0 };
  private totalT = 0;
  private landErr = -1;
  private landSpeed = 0;
  private stepCrashBase = 0;

  constructor(game: Game, lessonId: string) {
    super(game);
    this.lesson = LESSONS.find((l) => l.id === lessonId) || LESSONS[0];
    this.allowPilotCam = true;
    this.gaugeMode = 'hp';
  }
  createStage(): Stage { return this.lesson.stage === 'indoor' ? new IndoorArena() : this.lesson.stage === 'obstacle' ? new ObstacleField() : new LawnPark(); }

  protected setup() {
    const g = this.game, r = g.renderer;
    this.origin.copy(this.stage.spawn); this.origin.y = this.stage.world.groundHeight(this.origin.x, this.origin.z);
    this.startYaw = this.stage.spawnYaw;
    g.rig.pilotPos.set(this.origin.x, this.origin.y + 1.6, this.origin.z + (this.lesson.stage === 'indoor' ? 8 : 12));
    g.rig.mode = this.lesson.camera;
    g.rig.snap();
    const bb = new MeshBuilder(); bb.color('#ffffff', 1).box(1, 1, 1); this.box = r.createMesh(bb.build()); this.box.castShadow = false;
    const pb = new MeshBuilder(); pb.color('#ffffff', 1).cylinder(1, 1, 1, 12, false); this.pillar = r.createMesh(pb.build()); this.pillar.castShadow = false;
    const ab = new MeshBuilder(); ab.color('#ffffff', 1); ab.tri(-0.6, 0, 0.5, 0, 0, -0.8, 0.6, 0, 0.5); ab.tri(-0.2, 0, 0.5, 0.2, 0, 0.5, 0.2, 0, 1.4); ab.tri(-0.2, 0, 0.5, 0.2, 0, 1.4, -0.2, 0, 1.4); this.arrow = r.createMesh(ab.build());
    g.audio.playSong('practice');
    this.controlEnabled = false;
    this.showIntro();
  }
  /** モードに応じたスティック名に置換 */
  fmt(text: string) {
    const lab = stickLabels(this.game.settings.stickMode);
    const en = AI_COACH && uiLang() === 'en';
    const which = (a: Axis) => (lab.left.y === a || lab.left.x === a ? (en ? 'left stick' : '左スティック') : (en ? 'right stick' : '右スティック'));
    return text.replace(/\{(throttle|pitch|yaw|roll)\}/g, (_, a) => which(a as Axis));
  }
  private showIntro() {
    const g = this.game, L = this.lesson;
    const mainAxes = (L.steps.find((s) => s.axes && s.type !== 'takeoff')?.axes || L.steps[0].axes || ['throttle']) as Axis[];
    const anim = mainAxes.slice(0, 2).map((a) => ({ axis: a, dir: 1 as const }));
    const close = g.ui.modal(h('div', { class: 'panel dialog lesson-intro', style: 'max-width:720px' },
      h('div', { class: 'li-head' }, h('div', { class: 'ribbon' }, `レッスン ${L.no}`), h('h3', null, L.title)),
      h('div', { class: 'scroll li-body' },
        h('div', { class: 'li-text' }, this.fmt(L.intro)),
        h('div', { class: 'li-diag' }, stickDiagram(g.settings.stickMode, anim),
          h('div', { class: 'li-cap' }, `操作モード${g.settings.stickMode}・光っている方向に動かすスティックです`))),
      h('div', { class: 'li-note' }, '※ 成績はゲーム内の評価です（実際の操縦資格・実地試験の合格を保証するものではありません）'),
      h('div', { class: 'btns li-btns' }, btn('練習一覧へ', () => { close(); this.quitToSelect(); }, { cls: 'white' }), btn('はじめる', () => { close(); this.begin(); }, { icon: 'play', cls: 'mint', autofocus: true }))));
  }
  private begin() {
    this.started = true;
    this.controlEnabled = true;
    this.game.input.reset();
    this.nextStep();
  }
  private get step(): StepDef | undefined { return this.lesson.steps[this.stepIdx]; }
  /** 相対/絶対位置を解決 */
  P(p: number[], abs = false) {
    if (abs) return new Vec3(p[0], p[1] + (this.stage.world.groundHeight(p[0], p[2]) * (p[1] === 0 ? 1 : 0)), p[2]);
    const x = this.origin.x + p[0], z = this.origin.z + p[2];
    return new Vec3(x, this.origin.y + p[1], z);
  }
  private nextStep() {
    const g = this.game;
    this.stepIdx++;
    this.stepT = 0; this.hold = 0; this.sub = 0;
    this.stepCrashBase = this.crashes;
    for (const go of this.gateObjs) { g.renderer.disposeMesh(go.mesh); g.renderer.disposeMesh(go.glow); }
    this.gateObjs = [];
    if (this.stepIdx >= this.lesson.steps.length) { this.finish(); return; }
    const s = this.step!;
    // スティック確認のステップでは機体は飛ばさない
    this.controlEnabled = s.type !== 'stick' && s.type !== 'explain';
    g.input.highlight((s.axes || (s.axis ? [s.axis] : [])) as Axis[]);
    this.routePts = [];
    if (s.type === 'route') {
      if (s.points) this.routePts = s.points.map((p) => this.P(p, s.abs));
      else if (s.circle) { const [cx, cy, cz, r, n] = s.circle; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2 + Math.PI / 2; this.routePts.push(this.P([cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r])); } }
      else if (s.eight) {
        const [cx, cy, cz, r] = s.eight;
        const pts: number[][] = [];
        for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 2; pts.push([cx + r + Math.cos(a + Math.PI) * r * -1 - r * 0, cy, cz + Math.sin(a) * r]); }
        // 右の円（時計回り）→ 左の円（反時計回り）
        const right: number[][] = [], left: number[][] = [];
        for (let i = 0; i <= 8; i++) { const a = Math.PI - (i / 8) * Math.PI * 2; right.push([cx + r + Math.cos(a) * r, cy, cz + Math.sin(a) * r]); }
        for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI * 2; left.push([cx - r + Math.cos(a) * r, cy, cz + Math.sin(a) * r]); }
        void pts;
        this.routePts = [...right, ...left].map((p) => this.P(p));
      }
    }
    if (s.type === 'gates' && s.gates) {
      for (const gd of s.gates) {
        const pos = this.P([gd[0], gd[1], gd[2]]);
        const def = { pos, yaw: gd[3] || 0, w: 7, h: 5, shape: 'frame' as const, color: '#3fa9f5' };
        // 常設ゲートと重なる場合は見た目のみ省略
        const gate = new Gate(def);
        const meshes = buildGateMesh(def, 999);
        this.gateObjs.push({ gate, mesh: g.renderer.createMesh(meshes.frame.build()), glow: g.renderer.createMesh(meshes.glow.build()) });
      }
    }
    if (s.type === 'explain') {
      this.controlEnabled = false;
      g.input.highlight([]);
      // 1 画面に収まる短い説明＋小さな図。長い説明は「くわしく見る」で開く
      const close = g.ui.modal(h('div', { class: 'panel dialog lesson-point' },
        h('h3', null, 'ポイント'),
        h('div', { class: 'lp-lead' }, `よくできました！ モード${g.settings.stickMode}のスティックはこうなっています。`),
        h('div', { class: 'lp-diag' }, stickDiagram(g.settings.stickMode, undefined, true)),
        infoToggle('くわしく見る', h('div', { class: 'lp-more' }, this.fmt(s.text))),
        h('div', { class: 'btns' }, btn('つぎへ', () => { close(); this.controlEnabled = true; this.nextStep(); }, { icon: 'next', cls: 'mint', autofocus: true }))));
      return;
    }
    this.updateCard();
    if (this.stepIdx > 0) g.audio.sfx('checkpoint');
  }

  // ---------------- HUD ----------------
  protected hudContent() {
    this.elCard = h('div', { class: 'lesson-card' });
    return [this.elCard, h('div', { class: 'tl' }, h('div', { class: 'chip outline-thin' }, svg(ICON.practice), `レッスン${this.lesson.no}：${this.lesson.title}`))];
  }
  private updateCard(progress = 0, extra = '') {
    const s = this.step;
    if (!s) return;
    clear(this.elCard);
    this.elCard.append(h('div', { class: 'st' }, `ステップ ${this.stepIdx + 1} / ${this.lesson.steps.length}`), h('div', { class: 'tx' }, this.fmt(s.text)), h('div', { style: `font-size:14px;font-weight:800;color:#e0483b;min-height:${extra ? 0 : 0}px` }, extra), h('div', { class: 'pg' }, h('i', { style: `width:${Math.round(clamp(progress, 0, 1) * 100)}%` })));
  }

  // ---------------- 判定 ----------------
  protected fixedUpdate(dt: number) {
    if (!this.started || this.finished || this.paused) return;
    const s = this.step;
    if (!s) return;
    const st = this.player.state;
    const g = this.game;
    this.stepT += dt; this.totalT += dt;
    const agl = st.pos.y - this.stage.world.groundHeight(st.pos.x, st.pos.z);
    // 操作のなめらかさ
    const inp = this.player.input;
    this.jerkSum += Math.abs(inp.throttle - this.lastInp.t) + Math.abs(inp.pitch - this.lastInp.p) + Math.abs(inp.yaw - this.lastInp.y) + Math.abs(inp.roll - this.lastInp.r);
    this.jerkN++;
    this.lastInp = { t: inp.throttle, p: inp.pitch, y: inp.yaw, r: inp.roll };
    // 衝突制限
    if (s.noCrash !== undefined && this.crashes - this.stepCrashBase > s.noCrash) { this.failLesson('ぶつかりすぎてしまった'); return; }
    if (st.hp <= 0) { this.failLesson('機体が壊れてしまった'); return; }
    let progress = 0, extra = '';
    switch (s.type) {
      case 'stick': {
        const v = g.input.flight[s.axis!] * (s.dir || 1);
        if (v > 0.65) this.hold += dt; else this.hold = Math.max(0, this.hold - dt);
        progress = this.hold / 0.6;
        if (this.hold >= 0.6) this.nextStep();
        break;
      }
      case 'takeoff':
        progress = agl / (s.height || 1.5);
        if (!st.landed && agl >= (s.height || 1.5)) { g.save.data.stats.takeoffs++; g.progress.unlock('first_takeoff'); this.nextStep(); }
        break;
      case 'hover': case 'point': {
        const target = this.P(s.pos!, s.abs);
        const r = s.r || 1.2;
        const d = st.pos.dist(target);
        const inside = s.type === 'hover' ? Math.abs(st.pos.x - target.x) < r && Math.abs(st.pos.y - target.y) < r && Math.abs(st.pos.z - target.z) < r : d < r;
        let ok = inside && !st.landed;
        if (s.keepYaw && Math.abs(wrapAngle(st.yaw - this.startYaw)) > 25 * DEG) { ok = false; extra = '機首の向きは変えずに！'; }
        if (s.faceIn) {
          const toPilot = Math.atan2(-(g.rig.pilotPos.x - st.pos.x), -(g.rig.pilotPos.z - st.pos.z));
          if (Math.abs(wrapAngle(st.yaw - toPilot)) > 35 * DEG) { ok = false; extra = '機首をこちら（操縦者）に向けたまま！'; }
        }
        this.hold = ok ? this.hold + dt : (s.type === 'hover' ? 0 : Math.max(0, this.hold - dt));
        if (s.measure && inside) { this.errSum += d; this.errN++; this.altSamples.push(st.pos.y - target.y); }
        const need = s.time ?? 1;
        progress = ok ? this.hold / need : clamp(1 - d / 30, 0, 0.6);
        if (!inside && !extra) extra = `目標まで ${d.toFixed(1)}m`;
        if (this.hold >= need) this.nextStep();
        break;
      }
      case 'altitude': {
        const ok = Math.abs(agl - s.y!) < (s.tol || 0.6) && !st.landed;
        this.hold = ok ? this.hold + dt : 0;
        progress = ok ? this.hold / (s.time || 2) : clamp(agl / s.y!, 0, 0.8);
        extra = `いまの高さ ${agl.toFixed(1)}m → 目標 ${s.y}m`;
        if (this.hold >= (s.time || 2)) this.nextStep();
        break;
      }
      case 'yaw': {
        const target = this.startYaw + (s.deg || 0) * DEG;
        const err = Math.abs(wrapAngle(st.yaw - target));
        const moved = Math.hypot(st.vel.x, st.vel.z);
        const ok = err < (s.tol || 12) * DEG && moved < 2.5;
        this.hold = ok ? this.hold + dt : 0;
        progress = ok ? this.hold / (s.time || 1.5) : clamp(1 - err / Math.PI, 0, 0.8);
        extra = `向きのずれ ${Math.round((err * 180) / Math.PI)}°${moved >= 2.5 ? '　位置は動かさずに' : ''}`;
        if (this.hold >= (s.time || 1.5)) this.nextStep();
        break;
      }
      case 'route': {
        const tgt = this.routePts[this.sub];
        const r = s.r || 2;
        if (s.band && this.sub > 0 && (agl < s.band[0] || agl > s.band[1])) { extra = `高さ ${agl.toFixed(1)}m（${s.band[0]}〜${s.band[1]}mを保とう）`; this.altPenalty += dt; }
        if (s.keepYaw && Math.abs(wrapAngle(st.yaw - this.startYaw)) > 30 * DEG) extra = '機首の向きは変えずに！';
        if (s.measure && this.sub > 0) {
          // 区間の線分からのずれ
          const a = this.routePts[this.sub - 1], b = tgt;
          const ab = Vec3.sub(b, a), ap = Vec3.sub(st.pos, a);
          const t = clamp(ap.dot(ab) / Math.max(1e-6, ab.lenSq()), 0, 1);
          const proj = a.clone().addScaled(ab, t);
          this.errSum += proj.dist(st.pos); this.errN++;
          if (s.band) this.altSamples.push(agl - (s.band[0] + s.band[1]) / 2);
        }
        if (st.pos.dist(tgt) < r) { this.sub++; g.audio.sfx('checkpoint'); if (this.sub >= this.routePts.length) { this.nextStep(); return; } }
        progress = this.sub / this.routePts.length;
        if (!extra) extra = `ポイント ${this.sub + 1} / ${this.routePts.length}　（${st.pos.dist(tgt).toFixed(1)}m）`;
        break;
      }
      case 'gates': {
        const go = this.gateObjs[this.sub];
        if (go && go.gate.crossed(this.player.prevPos, st.pos, 0.3)) {
          this.sub++; g.audio.sfx('gate');
          const p = go.gate.def.pos; g.particles.burst(p.x, p.y, p.z, 20, 8, 0.5, 0.3, [0.5, 0.9, 1]);
          if (this.sub >= this.gateObjs.length) { this.nextStep(); return; }
        }
        if (go && s.measure) { const off = Vec3.sub(st.pos, go.gate.def.pos); const side = go.gate.side(st.pos); if (Math.abs(side) < 3) { this.errSum += Math.hypot(off.dot(go.gate.right), off.dot(go.gate.up)); this.errN++; } }
        progress = this.sub / Math.max(1, this.gateObjs.length);
        extra = `ゲート ${Math.min(this.sub + 1, this.gateObjs.length)} / ${this.gateObjs.length}`;
        break;
      }
      case 'land': {
        const target = this.P(s.pos!, s.abs);
        const hd = Math.hypot(st.pos.x - target.x, st.pos.z - target.z);
        extra = `パッド中心まで 水平 ${hd.toFixed(1)}m`;
        if (!st.landed) this.landSpeed = Math.max(0, -st.vel.y);
        if (st.landed) {
          if (hd < (s.r || 1.6)) { this.landErr = hd; g.audio.sfx('land'); this.nextStep(); return; }
          extra = 'パッドの外に着陸した…もう一度離陸してやり直そう';
        }
        progress = clamp(1 - hd / 20, 0, 0.9);
        break;
      }
    }
    // 倒す方向のガイド（矢印・見本アニメ）と、逆方向に倒したときの指摘
    const gd = this.computeGuide();
    g.input.guide(gd);
    let wrong = '';
    for (const [ax, dir] of Object.entries(gd) as [Axis, number][]) {
      if (dir && inp[ax] * dir < -0.45) wrong = ax;
    }
    this.wrongT = wrong ? this.wrongT + dt : 0;
    if (this.wrongT > 0.5 && !extra.startsWith('逆')) extra = `逆方向です！ ${AXIS_JA[wrong as Axis]}は、光っている矢印の向きに倒しましょう`;
    if (this.wrongT > 0.5 && this.wrongT - dt <= 0.5) { this.wrongCount[wrong as Axis] = (this.wrongCount[wrong as Axis] || 0) + 1; g.audio.sfx('warn', { vol: 0.5 }); }
    if (Math.floor(this.stepT * 10) !== Math.floor((this.stepT - dt) * 10)) this.updateCard(progress, extra);
  }
  private wrongT = 0;
  /** 逆方向に倒した回数（苦手分析・アドバイス用） */
  wrongCount: Partial<Record<Axis, number>> = {};
  /** いまのステップで、どの軸をどちらへ倒せば目標に近づくか */
  private computeGuide(): Partial<Record<Axis, number>> {
    const s = this.step;
    const st = this.player.state;
    if (!s || !this.started || this.finished) return {};
    const allow = (s.axes || (s.axis ? [s.axis] : ['throttle', 'pitch', 'yaw', 'roll'])) as Axis[];
    const out: Partial<Record<Axis, number>> = {};
    const put = (ax: Axis, v: number) => { if (allow.includes(ax)) out[ax] = v; };
    const toward = (t: Vec3, tolH = 1.0, tolV = 0.5, faceTarget = false) => {
      const d = Vec3.sub(t, st.pos);
      const f = st.headingForward(new Vec3()), r = st.headingRight(new Vec3());
      const df = d.x * f.x + d.z * f.z, dr = d.x * r.x + d.z * r.z;
      put('pitch', Math.abs(df) > tolH ? Math.sign(df) : 0);
      put('roll', Math.abs(dr) > tolH ? Math.sign(dr) : 0);
      put('throttle', Math.abs(d.y) > tolV ? Math.sign(d.y) : 0);
      if (faceTarget && Math.hypot(d.x, d.z) > 3) {
        const err = wrapAngle(Math.atan2(-d.x, -d.z) - st.yaw);
        put('yaw', Math.abs(err) > 0.35 ? (err < 0 ? 1 : -1) : 0);
      }
    };
    switch (s.type) {
      case 'stick': return { [s.axis!]: s.dir || 1 };
      case 'takeoff': return { throttle: 1 };
      case 'altitude': { const dy = (s.y || 0) - (st.pos.y - this.stage.world.groundHeight(st.pos.x, st.pos.z)); return { throttle: Math.abs(dy) > (s.tol || 0.6) * 0.7 ? Math.sign(dy) : 0 }; }
      case 'yaw': { const err = wrapAngle(this.startYaw + (s.deg || 0) * DEG - st.yaw); return { yaw: Math.abs(err) > (s.tol || 12) * DEG * 0.6 ? (err < 0 ? 1 : -1) : 0 }; }
      case 'hover': case 'point': toward(this.P(s.pos!, s.abs), s.type === 'hover' ? 0.5 : 1, 0.4); break;
      case 'route': { const t = this.routePts[this.sub]; if (t) toward(t, 1.2, 0.6, allow.includes('yaw')); break; }
      case 'gates': { const go = this.gateObjs[this.sub]; if (go) toward(go.gate.def.pos, 1.0, 0.6, allow.includes('yaw')); break; }
      case 'land': {
        const t = this.P(s.pos!, s.abs);
        const hd = Math.hypot(st.pos.x - t.x, st.pos.z - t.z);
        if (hd > (s.r || 1.6) * 0.5) { toward(new Vec3(t.x, st.pos.y, t.z), 0.6, 9); }
        else out.throttle = -1;
        break;
      }
    }
    return out;
  }
  private altPenalty = 0;

  private failLesson(reason: string) {
    if (this.finished) return;
    this.finished = true;
    const g = this.game;
    g.audio.sfx('fail');
    this.controlEnabled = false;
    if (AI_COACH) setLastReport({ kind: 'practice-fail', lessonId: this.lesson.id, lessonNo: this.lesson.no, lessonTitle: jaLessonTitle(this.lesson.id, this.lesson.title), lessonTitleEn: lessonTitleEn(this.lesson.id), skills: this.lesson.skills.slice(),
      reason, stepIndex: this.stepIdx, stepCount: this.lesson.steps.length, timeSec: Math.round(this.totalT * 10) / 10, crashes: this.crashes, wrongInputs: { ...this.wrongCount }, stickMode: g.settings.stickMode, assist: g.settings.assist });
    const close = g.ui.modal(h('div', { class: 'panel dialog' }, h('h3', null, 'レッスン失敗'), h('div', { class: 'msg' }, `${reason}\n落ち着いて、もう一度やってみよう。スピードを落とすと成功しやすくなります。`),
      h('div', { class: 'btns' }, btn('練習一覧', () => { close(); this.quitToSelect(); }, { cls: 'white' }), AI_COACH ? btn('AIコーチ', () => openCoach(g), { icon: 'chart', cls: 'yellow ai-coach-btn' }) : null, btn('もう一度', () => { close(); this.restart(); }, { icon: 'retry', cls: 'mint', autofocus: true }))));
  }

  private finish() {
    if (this.finished) return;
    this.finished = true;
    const g = this.game, d = g.save.data;
    this.controlEnabled = false;
    g.input.highlight([]); g.input.guide(null);
    const par = this.lesson.steps.length * 14 + 10;
    const avgErr = this.errN ? this.errSum / this.errN : 0.6;
    const mean = this.altSamples.reduce((a, b) => a + b, 0) / Math.max(1, this.altSamples.length);
    const std = Math.sqrt(this.altSamples.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, this.altSamples.length));
    const jerk = this.jerkN ? (this.jerkSum / this.jerkN) * 120 : 0;
    const parts: [string, number][] = [
      ['操縦の正確性', clamp(100 - avgErr * 28, 20, 100)],
      ['高度の安定性', clamp(100 - std * 45 - this.altPenalty * 4, 20, 100)],
      ['クリア時間', clamp(100 - Math.max(0, this.totalT - par) * 1.2, 30, 100)],
      ['衝突回数', clamp(100 - this.crashes * 22, 0, 100)],
      ['スムーズさ', clamp(100 - Math.max(0, jerk - 0.8) * 9, 30, 100)],
    ];
    if (this.landErr >= 0) parts.push(['着陸精度', clamp(100 - this.landErr * 45 - Math.max(0, this.landSpeed - 1.5) * 15, 10, 100)]);
    if (this.lesson.id === 'L01') parts.splice(0, parts.length, ['理解度', 100]);
    const score = Math.round(parts.reduce((a, b) => a + b[1], 0) / parts.length);
    const grade = gradeOf(score);
    const starsN = grade === 'S' ? 3 : grade === 'A' ? 2 : 1;
    const rec = d.practice[this.lesson.id] || { score: 0, grade: 'C', stars: 0, clears: 0 };
    if (AI_COACH) setLastReport({
      kind: 'practice', lessonId: this.lesson.id, lessonNo: this.lesson.no, lessonTitle: jaLessonTitle(this.lesson.id, this.lesson.title), lessonTitleEn: lessonTitleEn(this.lesson.id), skills: this.lesson.skills.slice(),
      parts: parts.map(([k, v]) => ({ key: k, ja: k, en: PART_EN[k] || k, value: Math.round(v) })), score, grade,
      timeSec: Math.round(this.totalT * 10) / 10, parSec: par, crashes: this.crashes, wrongInputs: { ...this.wrongCount },
      landingErrorM: this.landErr >= 0 ? Math.round(this.landErr * 100) / 100 : null, landingSpeed: this.landErr >= 0 ? Math.round(this.landSpeed * 100) / 100 : null,
      stickMode: g.settings.stickMode, assist: g.settings.assist, camera: String(g.settings.camera), prevBestScore: rec.score, clearsBefore: rec.clears, cleared: true,
    });
    const first = rec.clears === 0;
    rec.clears++;
    if (score > rec.score) { rec.score = score; rec.grade = grade; }
    rec.stars = Math.max(rec.stars, starsN);
    rec.best = { ...(rec.best || {}), [`mode${g.settings.stickMode}`]: 1 };
    d.practice[this.lesson.id] = rec;
    // 苦手分析
    const worst = parts.slice().sort((a, b) => a[1] - b[1])[0];
    for (const sk of this.lesson.skills) d.weakSkills[sk] = Math.round(((d.weakSkills[sk] ?? 70) * 0.6 + score * 0.4));
    g.progress.addXP(first ? 120 : 40);
    g.progress.addCoins(first ? 80 : 20);
    g.progress.dailyProgress('practice_1');
    const clears = Object.values(d.practice).filter((p) => p.clears > 0).length;
    if (clears >= 10) g.progress.unlock('practice_10');
    if (clears >= LESSONS.length) g.progress.unlock('practice_all');
    if (this.lesson.id === 'L04' && grade === 'S') g.progress.unlock('hover_master');
    const modeKey = `mode${g.settings.stickMode}`;
    const modeClears = Object.values(d.practice).filter((p) => p.best?.[modeKey]).length;
    if (modeClears >= 10) g.progress.unlock(g.settings.stickMode === 1 ? 'mode1_master' : 'mode2_master');
    g.save.save();
    g.audio.sfx(grade === 'S' || grade === 'A' ? 'mission' : 'checkpoint');
    const p = this.player.state.pos; g.particles.confetti(p.x, p.y + 2, p.z, 50);
    let advice = ADVICE[worst[0]] || 'その調子！次のレッスンにも挑戦しよう。';
    // 逆方向に倒すことが多かった操作があれば、それを優先して伝える
    const wr = (Object.entries(this.wrongCount) as [Axis, number][]).sort((a, b) => b[1] - a[1])[0];
    if (wr && wr[1] >= 2) {
      const lab = stickLabels(g.settings.stickMode);
      const side = lab.left.x === wr[0] || lab.left.y === wr[0] ? '左' : '右';
      advice = `${AXIS_JA[wr[0]]}を逆に倒すことが${wr[1]}回ありました。モード${g.settings.stickMode}では${side}スティックです。スティックの矢印と見本の動きを見てから、ゆっくり倒してみましょう。` + '\n' + advice;
    }
    const rec2 = recommend(g);
    const nextL = LESSONS.find((l) => l.no === this.lesson.no + 1);
    // 1 画面に収まるクリア画面：評価・覚えた操作・ひとことアドバイス・3 つのボタン（常に画面内）。細かい点数は「くわしく見る」
    const shortAdvice = advice.split('\n').pop()!.split('。')[0] + '。';
    const close = g.ui.modal(h('div', { class: 'panel dialog lesson-clear' },
      h('div', { class: 'lc-head' },
        h('div', { class: 'ribbon' }, 'レッスンクリア！'),
        h('div', { class: `grade ${grade}` }, grade),
        h('div', { class: 'lc-score' }, h('b', null, `${score}点`), stars(starsN))),
      h('div', { class: 'lc-row' }, h('span', { class: 'lc-k' }, '覚えた操作'), h('span', { class: 'lc-chips' }, ...this.lesson.skills.map((k) => h('span', { class: 'tag' }, k)))),
      h('div', { class: 'lc-row' }, h('span', { class: 'lc-k' }, 'アドバイス'), h('span', { class: 'lc-adv' }, shortAdvice)),
      infoToggle('くわしく見る',
        h('div', { class: 'muted', style: 'font-size:13px;margin-bottom:4px' }, `レッスン${this.lesson.no}「${this.lesson.title}」　タイム ${fmtTime(this.totalT)}　衝突 ${this.crashes}回`),
        ...parts.map(([n, v]) => h('div', { class: 'statbar' }, h('span', { class: 'lb', style: 'width:110px' }, n), h('div', { class: 'bars' }, ...Array.from({ length: 10 }, (_, i) => h('i', { class: i < Math.round(v / 10) ? 'on' : '' }))), h('span', { class: 'val' }, String(Math.round(v))))),
        h('div', { style: 'margin-top:6px;line-height:1.6' }, advice),
        rec2 && rec2.id !== this.lesson.id ? h('div', { style: 'margin-top:6px;font-weight:700' }, `おすすめ：レッスン${rec2.no}「${rec2.title}」`) : null),
      h('div', { class: 'lc-note' }, '※ ゲーム内の評価です（資格の合格を保証するものではありません）'),
      h('div', { class: 'btns' },
        btn('一覧へ', () => { close(); this.quitToSelect(); }, { icon: 'back', cls: 'white' }),
        btn('もう一度', () => { close(); this.restart(); }, { icon: 'retry', cls: 'white' }),
        AI_COACH ? btn('AIコーチ', () => openCoach(g), { icon: 'chart', cls: 'yellow ai-coach-btn' }) : null,
        nextL ? btn('次のレッスンへ', () => { close(); this.game.setScene(() => new PracticeScene(this.game, nextL.id)); }, { icon: 'next', cls: 'mint lc-next', autofocus: true })
          : btn('練習一覧へ', () => { close(); this.quitToSelect(); }, { icon: 'next', cls: 'mint lc-next', autofocus: true }))));
  }

  private demo: DroneEntity | null = null;
  private demoFrom = new Vec3();
  /** 見本の機体：目標へ向かう動きを半透明の機体で見せる（ステップ開始直後と、逆に倒したとき） */
  private renderDemo(dt: number) {
    const s = this.step;
    if (!s || !this.started || this.finished) return;
    let target: Vec3 | null = null;
    if ((s.type === 'point' || s.type === 'hover') && s.pos) target = this.P(s.pos, s.abs);
    else if (s.type === 'route') target = this.routePts[this.sub] || null;
    else if (s.type === 'gates') { const go = this.gateObjs[this.sub]; if (go) target = go.gate.def.pos.clone().addScaled(go.gate.normal, 4); }
    if (!target) return;
    if (this.stepT < 0.05) this.demoFrom.copy(this.player.state.pos);
    const show = this.stepT < 7 || this.wrongT > 0.5;
    if (!show) return;
    if (!this.demo) {
      this.demo = new DroneEntity(this.player.spec, { ...this.game.playerLook(), color: '#ffffff' });
      this.demo.attach(this.game.renderer);
      this.demo.state.ghost = 999;
    }
    const from = this.wrongT > 0.5 ? this.player.state.pos : this.demoFrom;
    const k = Math.min(1, (this.totalT % 2.6) / 2.0);
    const e = k * k * (3 - 2 * k);
    const ds = this.demo.state;
    ds.pos.copy(from).lerpTo(target, e);
    ds.quat.setYawPitchRoll(this.player.state.yaw, -0.15 * Math.sin(e * Math.PI), 0);
    ds.motor = 0.6;
    this.demo.render(this.game.renderer, dt);
  }

  protected renderExtra(dt = 1 / 60) {
    const r = this.game.renderer;
    const s = this.step;
    const t = this.totalT;
    if (!s || this.finished) return;
    this.renderDemo(dt);
    const pulse = 0.25 + Math.sin(t * 5) * 0.08;
    if ((s.type === 'hover' || s.type === 'point') && s.pos) {
      const p = this.P(s.pos, s.abs), rr = (s.r || 1.2) * 2;
      mat4.compose(this.m, p, new Quat(), rr, s.type === 'hover' ? rr : 0.15, rr);
      r.drawAdditive(this.box, this.m, s.type === 'hover' ? [0.3, 1, 0.6, pulse] : [1, 0.8, 0.3, pulse + 0.2], 1);
      if (s.type === 'point') { mat4.compose(this.m, new Vec3(p.x, this.stage.world.groundHeight(p.x, p.z), p.z), new Quat(), 0.3, p.y - this.stage.world.groundHeight(p.x, p.z), 0.3); r.drawAdditive(this.pillar, this.m, [1, 0.8, 0.3, 0.5], 1); }
    }
    if (s.type === 'altitude') {
      const p = this.player.state.pos;
      const gy = this.stage.world.groundHeight(p.x, p.z);
      mat4.compose(this.m, new Vec3(p.x, gy + s.y!, p.z), new Quat(), 4, 0.06, 4);
      r.drawAdditive(this.box, this.m, [0.3, 0.9, 1, 0.6], 1);
    }
    if (s.type === 'yaw') {
      const p = this.player.state.pos;
      const yaw = this.startYaw + (s.deg || 0) * DEG;
      const dir = new Vec3(-Math.sin(yaw), 0, -Math.cos(yaw));
      mat4.compose(this.m, p.clone().addScaled(dir, 2.6), new Quat().setAxisAngle(0, 1, 0, yaw), 1.6, 1.6, 1.6);
      r.drawAdditive(this.arrow, this.m, [1, 0.85, 0.3, 0.9], 1);
    }
    if (s.type === 'route') {
      this.routePts.forEach((p, i) => {
        if (i < this.sub) return;
        const next = i === this.sub;
        mat4.compose(this.m, p, new Quat(), (s.r || 2) * (next ? 1 : 0.5), 0.12, (s.r || 2) * (next ? 1 : 0.5));
        r.drawAdditive(this.box, this.m, next ? [1, 0.85, 0.3, 0.9] : [0.5, 0.8, 1, 0.35], 1);
        if (next) { const gy = this.stage.world.groundHeight(p.x, p.z); mat4.compose(this.m, new Vec3(p.x, gy, p.z), new Quat(), 0.25, p.y - gy, 0.25); r.drawAdditive(this.pillar, this.m, [1, 0.85, 0.3, 0.4], 1); }
      });
    }
    if (s.type === 'gates') {
      this.gateObjs.forEach((go, i) => {
        r.draw(go.mesh, go.gate.matrix);
        r.drawAdditive(go.glow, go.gate.matrix, i === this.sub ? [0.3, 0.9, 1, 0.8] : i < this.sub ? [0.3, 1, 0.5, 0.2] : [1, 1, 1, 0.2], 1);
      });
    }
    if (s.type === 'land' && s.pos) {
      const p = this.P(s.pos, s.abs);
      mat4.compose(this.m, new Vec3(p.x, this.stage.world.groundHeight(p.x, p.z) + 0.05, p.z), new Quat(), (s.r || 1.6) * 2, 0.04, (s.r || 1.6) * 2);
      r.drawAdditive(this.box, this.m, [0.3, 1, 0.6, pulse + 0.2], 1);
    }
  }
  onAction(a: ActionButton) {
    if (!this.started && (a === 'confirm' || a === 'item')) return;
    super.onAction(a);
  }
  resetPlayer(manual = false) {
    this.player.state.reset(this.stage.spawn, this.startYaw, true);
    this.game.rig.snap();
    if (manual) this.game.ui.toast('スタート地点に戻りました', 'reset');
  }
  protected restart() { this.game.setScene(() => new PracticeScene(this.game, this.lesson.id)); }
  protected quitToSelect() { this.game.go('practiceSelect'); }
  protected disposeExtra() {
    const r = this.game.renderer;
    [this.box, this.pillar, this.arrow].forEach((m) => m && r.disposeMesh(m));
    this.demo?.dispose(); this.demo = null;
    for (const go of this.gateObjs) { r.disposeMesh(go.mesh); r.disposeMesh(go.glow); }
    this.game.input.highlight([]); this.game.input.guide(null);
  }
}

const ADVICE: Record<string, string> = {
  '操縦の正確性': '目標に近づいたらスピードを落とし、小さくスティックを当てて微調整しましょう。行き過ぎたら反対方向に少しだけ。',
  '高度の安定性': '前後左右に動くときも、スロットルを中央付近でそっと保ちましょう。高度計の数字をこまめに確認するのがコツ。',
  'クリア時間': '迷わず動けるよう、次の目標の方向を先に確認してから動き出しましょう。',
  '衝突回数': '障害物の近くでは速度を落とし、「機体後方」視点で周囲をよく見ましょう。',
  'スムーズさ': 'スティックを急にはじかず、ゆっくり倒してゆっくり戻すと機体の動きがなめらかになります。Expo設定を上げるのも効果的。',
  '着陸精度': '着陸の前にパッドの真上でいったん静止し、真下にゆっくり降ろしましょう。',
};

/** 苦手分析から次のおすすめレッスン */
export function recommend(game: Game): LessonDef | null {
  const d = game.save.data;
  const notCleared = LESSONS.find((l) => !(d.practice[l.id]?.clears > 0));
  const weak = Object.entries(d.weakSkills).sort((a, b) => a[1] - b[1])[0];
  if (weak && weak[1] < 70) {
    const l = LESSONS.find((x) => x.skills.includes(weak[0]) && (d.practice[x.id]?.score ?? 0) < 80);
    if (l) return l;
  }
  return notCleared || null;
}
