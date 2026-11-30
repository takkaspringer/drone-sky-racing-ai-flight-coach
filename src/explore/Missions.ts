// =============================================================
//  Missions.ts — 散策ミッションの判定エンジン（データ駆動）
// =============================================================
import missionsData from '../../data/missions.json';
import { Vec3, clamp } from '../engine/math';
import type { ExploreStage } from './ExploreStage';
import type { DroneEntity } from '../game/DroneEntity';
import type { Camera } from '../engine/renderer';

export type MissionType = 'reach' | 'treasure' | 'photo' | 'delivery' | 'route' | 'land' | 'hover' | 'narrow' | 'mapnav' | 'rings' | 'search' | 'follow' | 'battery' | 'landmarks' | 'slalom' | 'altitude' | 'inspect' | 'speed' | 'hidden';
export interface MissionDef { id: string; map: string; type: MissionType; title: string; desc: string; skill: string; params: Record<string, unknown>; par: number; reward: number; secret?: boolean; }
export const MISSIONS: MissionDef[] = missionsData.missions as MissionDef[];

export const TYPE_INFO: Record<MissionType, { name: string; icon: string }> = {
  reach: { name: '到達', icon: 'flag' }, treasure: { name: '宝探し', icon: 'gift' }, photo: { name: '空撮', icon: 'camera' },
  delivery: { name: '配達', icon: 'item' }, route: { name: 'ルート', icon: 'map' }, land: { name: '着陸', icon: 'target' },
  hover: { name: 'ホバリング', icon: 'target' }, narrow: { name: '狭所通過', icon: 'shield' }, mapnav: { name: '地図ナビ', icon: 'map' },
  rings: { name: 'リング', icon: 'race' }, search: { name: '捜索', icon: 'eye' }, follow: { name: '追従', icon: 'drone' },
  battery: { name: '省エネ', icon: 'battery' }, landmarks: { name: 'フォトラリー', icon: 'album' }, slalom: { name: 'スラローム', icon: 'practice' },
  altitude: { name: '高度維持', icon: 'chart' }, inspect: { name: '点検', icon: 'info' }, speed: { name: 'タイムアタック', icon: 'bolt' }, hidden: { name: '隠しエリア', icon: 'eye' },
};

type PosSpec = string | number[] | { at: string; off: number[] };

export function resolvePos(stage: ExploreStage, spec: PosSpec): Vec3 {
  if (Array.isArray(spec)) return new Vec3(spec[0], spec[1], spec[2]);
  if (typeof spec === 'object') return resolvePos(stage, spec.at).add(new Vec3(spec.off[0], spec.off[1], spec.off[2]));
  const [kind, id] = spec.startsWith('@') ? ['@', spec.slice(1)] : spec.split(':');
  if (kind === 'poi') return stage.pois[id]?.pos.clone() ?? new Vec3();
  if (kind === 'chest') return stage.chests.find((c) => c.id === id)?.pos.clone() ?? new Vec3();
  if (kind === 'npc') return stage.npcs[id]?.clone() ?? new Vec3();
  if (kind === 'mover') return stage.movers[id]?.pos.clone() ?? new Vec3();
  if (kind === '@') { const v = (stage as unknown as Record<string, unknown>)[id]; if (v instanceof Vec3) return v.clone(); }
  return new Vec3();
}
export function resolveList(stage: ExploreStage, spec: unknown): Vec3[] {
  if (typeof spec === 'string' && spec.startsWith('@')) {
    const v = (stage as unknown as Record<string, unknown>)[spec.slice(1)];
    if (Array.isArray(v)) return (v as Vec3[]).map((x) => x.clone());
  }
  if (Array.isArray(spec)) return (spec as PosSpec[]).map((s) => resolvePos(stage, s));
  return [];
}

export interface Marker { pos: Vec3; kind: 'target' | 'ring' | 'area' | 'pickup' | 'drop' | 'photo' | 'next'; r: number; label?: string; hideWorld?: boolean; done?: boolean; }

export interface MissionCtx { stage: ExploreStage; drone: DroneEntity; dt: number; time: number; crashed: boolean; agl: number; }

export interface PhotoShot { cam: Camera; zoom: number; pitch: number; }

/** 写真の評価（0..100）: 被写体が画面内・中央寄り・距離・向き・遮蔽 */
export function scorePhoto(stage: ExploreStage, subject: Vec3, shot: PhotoShot, dist?: [number, number], facing?: number, tol?: number, top?: boolean, bonus = 1) {
  const cam = shot.cam;
  const scr = { x: 0, y: 0, z: 0 };
  if (!cam.project(subject, scr)) return { score: 0, reason: '被写体が写っていません' };
  if (scr.x < 0.02 || scr.x > 0.98 || scr.y < 0.02 || scr.y > 0.98) return { score: 0, reason: '被写体が画面の外です' };
  const d = cam.pos.dist(subject);
  // さえぎり判定：被写体の中心・少し上・上部のどれかが見えていればよい
  // （名所の基準点が建物や地形の内側にあっても、外から見えていれば撮影できる）
  let visible = false;
  for (const up of [0, 4, 10]) {
    const tp = subject.clone(); tp.y += up;
    const dd = cam.pos.dist(tp);
    const dir = Vec3.sub(tp, cam.pos).normalize();
    const occ = stage.world.raycast(cam.pos, dir, dd);
    if (occ >= dd - Math.max(6, dd * 0.12)) { visible = true; break; }
  }
  if (!visible) return { score: 10, reason: '手前の物にさえぎられています' };
  let s = 100;
  const cx = Math.hypot(scr.x - 0.5, scr.y - 0.5);
  s -= clamp((cx - 0.12) * 120, 0, 40);
  let reason = 'いい写真！';
  if (dist) {
    if (d < dist[0]) { s -= clamp((dist[0] - d) * 3, 0, 60); reason = 'もう少し離れて撮ろう'; }
    if (d > dist[1]) { s -= clamp((d - dist[1]) * 1.2, 0, 60); reason = 'もう少し近づいて（またはズームして）撮ろう'; }
  }
  // ズームで見かけの距離を補正
  if (dist && shot.zoom > 1.2 && d > dist[1]) s += Math.min(25, (shot.zoom - 1) * 15);
  if (facing !== undefined) {
    const v = Vec3.sub(cam.pos, subject);
    const ang = (Math.atan2(v.x, v.z) * 180) / Math.PI;
    let diff = Math.abs(((ang - facing + 540) % 360) - 180);
    const t = tol ?? 45;
    if (diff > t) { s -= clamp((diff - t) * 1.5, 0, 70); reason = '撮影する方向がちがうみたい'; }
  }
  if (top) {
    if (shot.pitch > -0.8) { s -= 50; reason = 'もっと真上から、カメラを下に向けて撮ろう'; }
  }
  s = clamp(s * bonus, 0, 100);
  return { score: Math.round(s), reason: s >= 70 ? reason === 'いい写真！' || s >= 85 ? 'すばらしい写真！' : reason : reason };
}

export class MissionRunner {
  def: MissionDef;
  stage: ExploreStage;
  time = 0;
  progress = 0;
  status: 'running' | 'done' | 'failed' = 'running';
  failReason = '';
  stars = 0;
  crashes = 0;
  text = '';
  markers: Marker[] = [];
  /** 内部状態 */
  private idx = 0;
  private hold = 0;
  private carrying = false;
  private found = false;
  private photos: Set<string> = new Set();
  private pts: Vec3[] = [];
  private target = new Vec3();
  private startPos = new Vec3();
  photoScore = 0;
  private inspectDone: boolean[] = [];
  private slalomSide: number[] = [];

  constructor(def: MissionDef, stage: ExploreStage, drone: DroneEntity) {
    this.def = def;
    this.stage = stage;
    const p = def.params;
    this.startPos.copy(drone.state.pos);
    switch (def.type) {
      case 'reach': case 'mapnav': case 'battery': case 'land': case 'hover':
        this.target = resolvePos(stage, p.target as PosSpec); break;
      case 'speed': this.target = resolvePos(stage, p.target as PosSpec); this.pts = resolveList(stage, p.via || []); break;
      case 'treasure': this.target = stage.chests.find((c) => c.id === p.chest)?.pos.clone() ?? new Vec3(); break;
      case 'route': case 'rings': case 'narrow': this.pts = resolveList(stage, p.points); break;
      case 'slalom': {
        const base = resolveList(stage, p.points);
        const off = (p.offset as number) || 6;
        this.pts = base.map((b, i) => b.clone().add(new Vec3(0, 0, (i % 2 ? 1 : -1) * off)));
        this.slalomSide = base.map((_, i) => (i % 2 ? 1 : -1));
        this.poles = base;
        break;
      }
      case 'delivery': this.pts = [resolvePos(stage, p.pickup as PosSpec), resolvePos(stage, p.drop as PosSpec)]; break;
      case 'search': this.target = stage.npcs[p.npc as string]?.clone() ?? new Vec3(); this.areaCenter = resolvePos(stage, p.area as PosSpec); break;
      case 'inspect': {
        const c = resolvePos(stage, p.center as PosSpec);
        const n = (p.n as number) || 4, r = (p.r as number) || 15;
        this.target = c;
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.pts.push(new Vec3(c.x + Math.cos(a) * r, c.y + ((p.h as number) || 0), c.z + Math.sin(a) * r)); }
        this.inspectDone = this.pts.map(() => false);
        break;
      }
      case 'hidden': { const z = stage.hidden.find((h) => h.id === p.zone); if (z) this.target = z.pos.clone(); break; }
    }
    // 安全策：経由点が地面に埋まっていたら地面の少し上に持ち上げる
    for (const q of [...this.pts, ...this.poles]) { const gy = stage.world.floorHeight(q.x, q.z); if (q.y < gy + 2) q.y = gy + 3; }
    if (def.type === 'battery') drone.state.battery = Math.min(drone.state.battery, (p.startBattery as number) || 60);
    this.update({ stage, drone, dt: 0, time: 0, crashed: false, agl: 0 });
  }
  poles: Vec3[] = [];
  private areaCenter = new Vec3();

  get timeLimit() { return (this.def.params.time as number) || 0; }

  update(c: MissionCtx) {
    if (this.status !== 'running') return;
    const p = this.def.params;
    const d = c.drone, s = d.state;
    const pos = s.pos;
    this.time += c.dt;
    if (c.crashed) this.crashes++;
    if (this.timeLimit && this.time > this.timeLimit) return this.fail('時間切れ！');
    if (p.noCrash && c.crashed) return this.fail('ぶつかってしまった！');
    this.markers = [];
    const R = (p.radius as number) || 8;
    switch (this.def.type) {
      case 'reach': case 'battery': case 'mapnav': case 'hidden': {
        const dist = pos.dist(this.target);
        const r = this.def.type === 'hidden' ? (this.stage.hidden.find((h) => h.id === p.zone)?.r ?? 40) : R;
        this.markers.push({ pos: this.target, kind: 'target', r, hideWorld: this.def.type === 'mapnav' || this.def.type === 'hidden', label: '目的地' });
        this.text = this.def.type === 'mapnav' ? `地図（Mキー/マップボタン）で場所を確認しよう　残り ${Math.round(dist)}m` : this.def.type === 'hidden' ? '手がかりを頼りに探してみよう' : `目的地まで ${Math.round(dist)}m`;
        if (this.def.type === 'battery') this.text += `　バッテリー ${Math.round(s.battery)}%（目標 ${p.minBattery}%以上）`;
        this.progress = clamp(1 - dist / Math.max(1, this.startPos.dist(this.target)), 0, 1);
        if (dist < r) {
          if (this.def.type === 'battery' && s.battery < (p.minBattery as number)) return this.fail(`バッテリーが ${Math.round(s.battery)}% しか残っていない…`);
          return this.complete();
        }
        if (this.def.type === 'battery' && s.battery <= 0.5) return this.fail('バッテリー切れ！');
        break;
      }
      case 'speed': {
        // 経由地 → 目的地
        const next = this.idx < this.pts.length ? this.pts[this.idx] : this.target;
        const dist = pos.dist(next);
        this.markers.push({ pos: next, kind: 'target', r: R });
        this.text = `残り ${Math.max(0, this.timeLimit - this.time).toFixed(1)}秒　次の地点まで ${Math.round(dist)}m`;
        if (dist < R) { if (this.idx < this.pts.length) { this.idx++; this.cue('checkpoint'); } else return this.complete(); }
        this.progress = this.idx / (this.pts.length + 1);
        break;
      }
      case 'treasure': {
        const dist = pos.dist(this.target);
        const chest = this.stage.chests.find((x) => x.id === p.chest);
        this.text = `ヒント：${chest?.hint ?? ''}${dist < 60 ? '　近いぞ！' : ''}`;
        if (dist < 60) this.markers.push({ pos: this.target, kind: 'target', r: 4, label: '宝箱' });
        else this.markers.push({ pos: this.target, kind: 'area', r: 70, hideWorld: true });
        if (dist < 5) return this.complete();
        break;
      }
      case 'land': case 'hover': {
        const dist = pos.dist(this.target);
        const hDist = Math.hypot(pos.x - this.target.x, pos.z - this.target.z);
        this.markers.push({ pos: this.target, kind: 'target', r: R });
        if (this.def.type === 'land') {
          this.text = s.landed ? 'もう少し中心に！' : `着陸地点まで ${Math.round(dist)}m　ゆっくり降りよう`;
          if (s.landed && hDist < R && Math.abs(pos.y - this.target.y) < 3) { this.landErr = hDist; return this.complete(); }
        } else {
          const dur = (p.duration as number) || 10;
          const inside = dist < R && !s.landed;
          this.hold = inside ? this.hold + c.dt : Math.max(0, this.hold - c.dt * 2);
          this.progress = this.hold / dur;
          this.text = inside ? `その調子！ ${Math.max(0, dur - this.hold).toFixed(1)}秒` : `目標地点まで ${Math.round(dist)}m（円の中でホバリング）`;
          if (this.hold >= dur) return this.complete();
        }
        break;
      }
      case 'route': case 'rings': case 'narrow': case 'slalom': {
        const next = this.pts[this.idx];
        this.pts.forEach((q, i) => { if (i >= this.idx) this.markers.push({ pos: q, kind: this.def.type === 'route' ? 'target' : 'ring', r: R, label: i === this.idx ? `${i + 1}` : undefined, done: i < this.idx }); });
        if (this.def.type === 'slalom') this.poles.forEach((q) => this.markers.push({ pos: q, kind: 'area', r: 1, label: '' }));
        const band = p.band as [number, number] | undefined;
        if (band && (c.agl < band[0] - 0.5 || c.agl > band[1] + 0.5) && this.idx > 0) {
          this.warnT += c.dt;
          if (this.warnT > 1.5) return this.fail(`高度が範囲外（${band[0]}〜${band[1]}m）になった！`);
        } else this.warnT = 0;
        this.text = `${this.idx + 1} / ${this.pts.length} 番目のポイントへ　${Math.round(pos.dist(next))}m${band ? `　高度 ${c.agl.toFixed(1)}m（${band[0]}〜${band[1]}m）` : ''}${this.timeLimit ? `　残り ${Math.max(0, this.timeLimit - this.time).toFixed(0)}秒` : ''}`;
        if (pos.dist(next) < R) {
          this.idx++;
          this.cue('checkpoint');
          if (this.idx >= this.pts.length) return this.complete();
        }
        this.progress = this.idx / this.pts.length;
        break;
      }
      case 'delivery': {
        const [pick, drop] = this.pts;
        if (!this.carrying) {
          this.markers.push({ pos: pick, kind: 'pickup', r: R, label: '受け取り' });
          this.text = `荷物を受け取ろう：${Math.round(pos.dist(pick))}m（近くでゆっくり）`;
          if (pos.dist(pick) < R + 2 && s.vel.len() < 6) { this.carrying = true; s.payload = 1; this.cue('pickup'); }
        } else {
          this.markers.push({ pos: drop, kind: 'drop', r: R, label: 'お届け先' });
          this.text = `お届け先まで ${Math.round(pos.dist(drop))}m${this.timeLimit ? `　残り ${Math.max(0, this.timeLimit - this.time).toFixed(0)}秒` : ''}`;
          if (pos.dist(drop) < R + 2 && s.vel.len() < 5) { s.payload = 0; this.cue('deliver'); return this.complete(); }
        }
        this.progress = this.carrying ? 0.5 + 0.5 * clamp(1 - pos.dist(drop) / Math.max(1, pick.dist(drop)), 0, 1) : 0;
        break;
      }
      case 'search': {
        const areaR = (p.areaR as number) || 100;
        this.markers.push({ pos: this.areaCenter, kind: 'area', r: areaR, hideWorld: true });
        const dist = pos.dist(this.target);
        if (!this.found) {
          this.text = '捜索エリア（地図の円）の上空から探そう';
          if (dist < 45) {
            const dir = Vec3.sub(this.target.clone().add(new Vec3(0, 1, 0)), pos).normalize();
            if (this.stage.world.raycast(pos, dir, dist - 1) === Infinity) { this.found = true; this.cue('checkpoint'); }
          }
        } else {
          const above = this.target.clone().add(new Vec3(0, 6, 0));
          this.markers.push({ pos: above, kind: 'target', r: 5, label: '発見！' });
          const hd = Math.hypot(pos.x - this.target.x, pos.z - this.target.z);
          const ok = hd < 6 && pos.y > this.target.y + 2 && pos.y < this.target.y + 20;
          this.hold = ok ? this.hold + c.dt : Math.max(0, this.hold - c.dt);
          this.text = ok ? `その位置をキープ！ ${Math.max(0, 3 - this.hold).toFixed(1)}秒` : '見つけた！真上に移動してホバリングしよう';
          this.progress = 0.5 + this.hold / 6;
          if (this.hold >= 3) return this.complete();
        }
        break;
      }
      case 'follow': {
        const mv = this.stage.movers[p.mover as string];
        if (!mv) break;
        const band = p.band as [number, number];
        const dur = (p.duration as number) || 20;
        const dist = pos.dist(mv.pos);
        const ok = dist >= band[0] && dist <= band[1];
        this.hold = ok ? this.hold + c.dt : Math.max(0, this.hold - c.dt * 0.5);
        this.markers.push({ pos: mv.pos.clone(), kind: 'target', r: 3, label: `${Math.round(dist)}m` });
        this.text = ok ? `いい距離！ ${Math.max(0, dur - this.hold).toFixed(1)}秒` : dist < band[0] ? `近すぎる！${band[0]}m以上はなれて` : `${band[0]}〜${band[1]}mまで近づこう（今 ${Math.round(dist)}m）`;
        this.progress = this.hold / dur;
        if (this.hold >= dur) return this.complete();
        break;
      }
      case 'altitude': {
        const band = p.band as [number, number];
        const dur = (p.duration as number) || 20;
        const minSp = (p.minSpeed as number) || 0;
        const ok = c.agl >= band[0] && c.agl <= band[1] && s.vel.len() >= minSp && !s.landed;
        this.hold = ok ? this.hold + c.dt : Math.max(0, this.hold - c.dt * 1.5);
        this.text = `高度 ${c.agl.toFixed(1)}m（${band[0]}〜${band[1]}m）${ok ? `　あと ${Math.max(0, dur - this.hold).toFixed(1)}秒` : s.vel.len() < minSp ? '　止まらずに飛び続けよう' : ''}`;
        this.progress = this.hold / dur;
        if (this.hold >= dur) return this.complete();
        break;
      }
      case 'inspect': {
        const holdT = (p.hold as number) || 2;
        let nearest = -1;
        this.pts.forEach((q, i) => { if (!this.inspectDone[i]) { this.markers.push({ pos: q, kind: 'target', r: 4, label: `点検${i + 1}` }); if (pos.dist(q) < 5) nearest = i; } });
        const toC = Vec3.sub(this.target, pos); toC.y = 0; toC.normalize();
        const f = s.headingForward(new Vec3());
        const facing = f.dot(toC) > 0.85;
        if (nearest >= 0) {
          const ok = facing && s.vel.len() < 2;
          this.hold = ok ? this.hold + c.dt : Math.max(0, this.hold - c.dt);
          this.text = !facing ? '機首を点検対象のほうに向けよう' : s.vel.len() >= 2 ? '止まって静止しよう' : `点検中… ${Math.max(0, holdT - this.hold).toFixed(1)}秒`;
          if (this.hold >= holdT) { this.inspectDone[nearest] = true; this.hold = 0; this.cue('checkpoint'); }
        } else { this.hold = 0; this.text = `点検ポイントへ移動しよう（残り ${this.inspectDone.filter((x) => !x).length}か所）`; }
        this.progress = this.inspectDone.filter(Boolean).length / this.pts.length;
        if (this.inspectDone.every(Boolean)) return this.complete();
        break;
      }
      case 'photo': case 'landmarks': {
        const subs = this.def.type === 'photo' ? [p.subject as string] : (p.subjects as string[]);
        for (const id of subs) if (!this.photos.has(id)) this.markers.push({ pos: this.stage.pois[id]?.pos ?? new Vec3(), kind: 'photo', r: 6, label: this.stage.pois[id]?.name });
        this.text = this.def.type === 'photo' ? `${this.stage.pois[subs[0]]?.name ?? ''}を撮影しよう（カメラボタン/Vキーで写真モード）` : `撮影済み ${this.photos.size} / ${subs.length}：${subs.filter((x) => !this.photos.has(x)).map((x) => this.stage.pois[x]?.name).join('・')}`;
        this.progress = this.photos.size / subs.length;
        break;
      }
    }
  }
  private warnT = 0;
  landErr = 0;
  /** 写真撮影時に呼ぶ。合格した被写体を返す */
  onPhoto(shot: PhotoShot, bonus = 1): { score: number; reason: string } | null {
    if (this.status !== 'running') return null;
    const p = this.def.params;
    if (this.def.type === 'photo') {
      const sub = this.stage.pois[p.subject as string];
      if (!sub) return null;
      const r = scorePhoto(this.stage, sub.pos, shot, p.dist as [number, number], p.facing as number | undefined, p.tol as number | undefined, !!p.top, bonus);
      if (r.score >= 60) { this.photoScore = r.score; this.photos.add(sub.id); this.complete(); }
      return r;
    }
    if (this.def.type === 'landmarks') {
      let best: { score: number; reason: string } | null = null;
      for (const id of p.subjects as string[]) {
        if (this.photos.has(id)) continue;
        const sub = this.stage.pois[id];
        const r = scorePhoto(this.stage, sub.pos, shot, p.dist as [number, number], undefined, undefined, false, bonus);
        if (r.score >= 55) { this.photos.add(id); this.cue('checkpoint'); }
        if (!best || r.score > best.score) best = { score: r.score, reason: r.score >= 55 ? `${sub.name}を撮影！` : r.reason };
      }
      if (this.photos.size >= (p.subjects as string[]).length) { this.photoScore = 90; this.complete(); }
      return best;
    }
    return null;
  }
  cueFn: ((name: string) => void) | null = null;
  private cue(n: string) { this.cueFn?.(n); }
  private complete() {
    this.status = 'done';
    this.progress = 1;
    const par = this.def.par;
    let st = 1;
    if (this.def.type === 'photo') st = this.photoScore >= 90 ? 3 : this.photoScore >= 75 ? 2 : 1;
    else if (this.def.type === 'land') st = this.landErr < 1.2 && this.time < par * 1.3 ? 3 : this.landErr < 2.5 ? 2 : 1;
    else st = this.time <= par && this.crashes === 0 ? 3 : this.time <= par * 1.6 && this.crashes <= 2 ? 2 : 1;
    this.stars = st;
  }
  private fail(r: string) { this.status = 'failed'; this.failReason = r; }
}

/** フォトコンテストの賞（写真の評価点から） */
export function photoAward(score: number): { name: string; cls: string } {
  return score >= 90 ? { name: 'グランプリ', cls: 'gp' } : score >= 75 ? { name: '金賞', cls: 'gold' } : score >= 60 ? { name: '銀賞', cls: 'silver' } : score >= 40 ? { name: '銅賞', cls: 'bronze' } : score > 0 ? { name: '入選', cls: 'entry' } : { name: '選外', cls: 'none' };
}
