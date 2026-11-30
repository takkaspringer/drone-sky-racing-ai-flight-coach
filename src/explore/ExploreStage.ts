// =============================================================
//  ExploreStage.ts — 散策マップの基底（名所・宝箱・コイン・充電ポート・隠しエリア・NPC）
// =============================================================
import { Stage } from '../world/Stage';
import { Vec3, Quat, mat4, RNG } from '../engine/math';
import { MeshBuilder } from '../engine/geometry';
import * as P from '../world/props';

export interface POI { id: string; name: string; pos: Vec3; icon?: string; showOnMap?: boolean; }
export interface HiddenZone { id: string; name: string; pos: Vec3; r: number; }
export interface MovingTarget { id: string; pos: Vec3; vel: Vec3; }

export abstract class ExploreStage extends Stage {
  pois: Record<string, POI> = {};
  chests: { id: string; pos: Vec3; hint: string }[] = [];
  coins: Vec3[] = [];
  chargers: Vec3[] = [];
  hidden: HiddenZone[] = [];
  movers: Record<string, MovingTarget> = {};
  /** NPC（捜索ミッション）: id → 位置 */
  npcs: Record<string, Vec3> = {};
  description = '';
  fxPoints: { pos: Vec3; kind: string }[] = [];
  subtitle = '';

  poi(id: string, name: string, pos: Vec3, icon = '●', showOnMap = true) {
    this.pois[id] = { id, name, pos, icon, showOnMap };
    this.landmarks.push({ id, name, pos });
    return pos;
  }
  /** 地面の上の位置 */
  g(x: number, z: number, up = 0) {
    // 描画される地形（グリッド補間）と解析式の高い方に置く：急斜面で埋まらないように
    return new Vec3(x, Math.max(this.heightAt(x, z), this.world.groundHeight(x, z), this.world.waterLevel) + up, z);
  }
  /** 充電ポート（ヘリパッド）を置く */
  charger(x: number, y: number, z: number) {
    this.place(x, y, z, 0, (b) => {
      P.helipad(b, 4, true);
      b.color('#43c59e', 1).push().translate(0, 0.35, 0).box(0.6, 0.05, 2).pop();
      b.push().translate(0, 0.35, 0).rotateY(0.6).box(0.4, 0.05, 1.3).pop();
    });
    this.world.addBox(x, y + 0.15, z, 4, 0.2, 4, 0, 'pad');
    this.chargers.push(new Vec3(x, y + 0.3, z));
  }
  /** コインを線上に並べる */
  coinLine(a: Vec3, b: Vec3, n: number) {
    for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); this.coins.push(a.clone().lerpTo(b, t)); }
  }
  coinRing(c: Vec3, r: number, n: number) {
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.coins.push(new Vec3(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r)); }
  }
  chest(id: string, pos: Vec3, hint: string) { this.chests.push({ id, pos, hint }); }
  hiddenZone(id: string, name: string, pos: Vec3, r: number) { this.hidden.push({ id, name, pos, r }); }

  /** 手を振る人（捜索対象） */
  addPerson(id: string, pos: Vec3, shirt = '#ff6f61') {
    const b = new MeshBuilder();
    b.color('#3a4a6b').push().translate(-0.18, 0, 0).boxBase(0.22, 0.85, 0.25).pop().push().translate(0.18, 0, 0).boxBase(0.22, 0.85, 0.25).pop();
    b.color(shirt).push().translate(0, 0.85, 0).boxBase(0.62, 0.8, 0.34).pop();
    b.color('#f1c27d').push().translate(0, 1.85, 0).box(0.42, 0.42, 0.4).pop();
    b.color('#3b2a1a').push().translate(0, 2.1, 0).box(0.46, 0.14, 0.44).pop();
    b.color(shirt).push().translate(-0.42, 1.2, 0).box(0.18, 0.6, 0.2).pop();
    const arm = new MeshBuilder();
    arm.color(shirt).push().translate(0, 0.3, 0).box(0.18, 0.7, 0.2).pop();
    arm.color('#f1c27d').push().translate(0, 0.72, 0).box(0.16, 0.16, 0.16).pop();
    this.addDynamic(b, (_t, _dt, m) => mat4.compose(m, pos, new Quat()));
    this.addDynamic(arm, (t, _dt, m) => {
      const q = new Quat().setAxisAngle(0, 0, 1, -0.6 - Math.sin(t * 6) * 0.5);
      mat4.compose(m, new Vec3(pos.x + 0.42, pos.y + 1.45, pos.z), q);
    });
    this.npcs[id] = pos;
  }
  addDog(id: string, pos: Vec3) {
    const b = new MeshBuilder();
    b.color('#c68642').push().translate(0, 0.45, 0).box(0.9, 0.4, 0.35).pop();
    b.push().translate(0.55, 0.7, 0).box(0.35, 0.35, 0.3).pop();
    b.color('#8d5524').push().translate(0.62, 0.92, 0.12).box(0.1, 0.18, 0.08).pop().push().translate(0.62, 0.92, -0.12).box(0.1, 0.18, 0.08).pop();
    b.color('#c68642');
    for (const [x, z] of [[-0.35, 0.12], [-0.35, -0.12], [0.35, 0.12], [0.35, -0.12]]) b.push().translate(x, 0, z).boxBase(0.1, 0.3, 0.1).pop();
    b.color('#e53935').push().translate(0.42, 0.6, 0).box(0.08, 0.1, 0.38).pop();
    this.addDynamic(b, (t, _dt, m) => mat4.compose(m, new Vec3(pos.x, pos.y + Math.abs(Math.sin(t * 5)) * 0.15, pos.z), new Quat().setAxisAngle(0, 1, 0, Math.sin(t * 0.5) * 1.2)));
    this.npcs[id] = pos;
  }
  /** 周回する移動体（鳥・ボート・気球など）を追加し、追跡ミッションに使う */
  addMover(id: string, mesh: MeshBuilder, center: Vec3, rx: number, rz: number, speed: number, bob = 0, faceMove = true) {
    const mv: MovingTarget = { id, pos: center.clone(), vel: new Vec3() };
    this.movers[id] = mv;
    this.addDynamic(mesh, (t, _dt, m) => {
      const a = t * speed;
      const x = center.x + Math.cos(a) * rx, z = center.z + Math.sin(a) * rz, y = center.y + Math.sin(t * 0.7) * bob;
      mv.vel.set(-Math.sin(a) * rx * speed, 0, Math.cos(a) * rz * speed);
      mv.pos.set(x, y, z);
      const yaw = faceMove ? Math.atan2(-mv.vel.x, -mv.vel.z) : 0;
      mat4.compose(m, mv.pos, new Quat().setAxisAngle(0, 1, 0, yaw));
    });
    return mv;
  }
  /** 散らばる装飾のヘルパー */
  scatter(rng: RNG, n: number, area: [number, number, number, number], fn: (x: number, z: number, h: number) => boolean | void) {
    let placed = 0;
    for (let i = 0; i < n * 4 && placed < n; i++) {
      const x = rng.range(area[0], area[1]), z = rng.range(area[2], area[3]);
      const h = this.heightAt(x, z);
      if (fn(x, z, h) !== false) placed++;
    }
  }
}

export function birdMesh(color = '#5d4037') {
  const b = new MeshBuilder();
  b.color(color).push().scale(0.5, 0.4, 1.2).sphere(0.6, 8, 5).pop();
  b.color('#ffffff').push().translate(0, 0.1, -0.7).sphere(0.28, 6, 4).pop();
  b.color('#ffb300').push().translate(0, 0.05, -1.0).rotateX(-Math.PI / 2).cylinder(0.08, 0, 0.3, 4).pop();
  b.color(color);
  b.tri(-0.2, 0.1, -0.2, -2.2, 0.4, 0.2, -0.2, 0.1, 0.5); b.tri(-0.2, 0.1, 0.5, -2.2, 0.4, 0.2, -0.2, 0.1, -0.2);
  b.tri(0.2, 0.1, 0.5, 2.2, 0.4, 0.2, 0.2, 0.1, -0.2); b.tri(0.2, 0.1, -0.2, 2.2, 0.4, 0.2, 0.2, 0.1, 0.5);
  return b;
}
export function deerMesh() {
  const b = new MeshBuilder();
  b.color('#a0662f').push().translate(0, 1.2, 0).box(0.6, 0.6, 1.4).pop();
  b.push().translate(0, 1.8, -0.7).rotateX(0.4).box(0.3, 0.8, 0.3).pop();
  b.push().translate(0, 2.2, -0.95).box(0.32, 0.32, 0.5).pop();
  b.color('#f5e6c8').push().translate(0, 1.05, 0.72).box(0.2, 0.2, 0.05).pop();
  b.color('#6d4c41');
  for (const [x, z] of [[-0.2, -0.5], [0.2, -0.5], [-0.2, 0.5], [0.2, 0.5]]) b.push().translate(x, 0, z).boxBase(0.12, 0.9, 0.12).pop();
  b.push().translate(-0.15, 2.45, -0.9).rotateZ(0.4).cylinder(0.04, 0.03, 0.6, 3).pop();
  b.push().translate(0.15, 2.45, -0.9).rotateZ(-0.4).cylinder(0.04, 0.03, 0.6, 3).pop();
  return b;
}
