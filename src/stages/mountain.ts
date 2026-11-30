// =============================================================
//  mountain.ts — レースコース3「スカイマウンテン・エクストリーム」
//   山岳地帯・渓谷・吊り橋・風車・洞窟・崖・雲海・狭いゲート・大きな高低差・分岐（近道）
// =============================================================
import { RaceStage } from '../race/RaceStage';
import { ENV } from './env';
import { Vec3, Quat, fbm2, RNG, smoothstep, mat4, clamp } from '../engine/math';
import { MeshBuilder, mixColor } from '../engine/geometry';
import * as P from '../world/props';
import { makeSignCanvas } from '../world/Stage';

export class MountainStage extends RaceStage {
  id = 'mountain'; name = 'スカイマウンテン・エクストリーム';
  constructor() {
    super('mountain');
    this.size = 1000; this.terrainRes = 170; this.meadowClusters = 550; this.ambience = 'mountain';
    this.env = ENV.mountain();
    this.world.waterLevel = 19;
    this.env.water!.level = 19;
    this.corridorR = 11;
  }
  heightAt(x: number, z: number) {
    const n = fbm2(x * 0.004 + 10, z * 0.004 + 4, 5);
    const ridge = 1 - Math.abs(fbm2(x * 0.007, z * 0.007, 3) * 2 - 1);
    let h = 45 + n * 110 + ridge * 45;
    // 遠くほど高い山脈
    const d = Math.hypot(x, z * 0.8);
    h += smoothstep(280, 480, d) * 90;
    const cave = this.inCave(x, z);
    h = this.carve(x, z, h, cave ? 9 : 6, this.corridorR, this.corridorR * 3.2);
    return h;
  }
  private inCave(x: number, z: number) {
    const [a, b] = this.course.cave!;
    const n = this.path.nearest2D(x, z, 40);
    if (n.i < 0 || n.d > 34) return false;
    const s = this.path.samples[n.i].s;
    return s > this.controlS[a] + 8 && s < this.controlS[b] - 4;
  }
  terrainColor(x: number, z: number, h: number, slope: number): [number, number, number] {
    const n = fbm2(x * 0.03, z * 0.03, 2);
    if (h < 21) return mixColor('#7a8c6a', '#6b7b5c', n);
    if (h > 150) return mixColor('#f2f6fa', '#dfe7ef', n);
    if (slope > 0.9) return mixColor('#8b7f74', '#6f655c', n);
    if (slope > 0.55) return mixColor('#8d8a73', '#7b8b5a', n);
    if (h > 120) return mixColor('#9aa38a', '#e9eef3', smoothstep(120, 150, h));
    return mixColor('#7fae5a', '#5e8f45', n * 0.8 + smoothstep(40, 110, h) * 0.3);
  }

  protected buildScene() {
    const rng = new RNG(8080);
    const w = this.world;
    w.boundsRadius = 440; w.boundsCenter.set(-60, 0, 30); w.ceiling = 240;
    w.gustStrength = 1.5;
    const path = this.path;
    // ---- 針葉樹 ----
    let trees = 0;
    for (let i = 0; i < 2600 && trees < 520; i++) {
      const x = rng.range(-420, 360), z = rng.range(-380, 420);
      const h = this.heightAt(x, z);
      if (h < 21 || h > 140) continue;
      if (!this.clear(x, z, 3, this.corridorR + 3)) continue;
      const e = 0.6;
      const slope = Math.abs(this.heightAt(x + e, z) - h) / e;
      if (slope > 0.9) continue;
      const s = rng.range(0.8, 1.5);
      this.place(x, h - 0.4, z, rng.range(0, 6), (b) => P.pineTree(b, 11 * s, rng, h > 105), 1, true);
      w.addCyl(x, h - 1, z, 1.6 * s, 10 * s, 'tree');
      trees++;
    }
    for (let i = 0; i < 300; i++) {
      const x = rng.range(-400, 340), z = rng.range(-360, 400);
      const h = this.heightAt(x, z);
      if (h < 20 || !this.clear(x, z, 3)) continue;
      this.place(x, h - 0.5, z, 0, (b) => P.rock(b, rng.range(1, 3.5), rng, '#8a8478'));
    }
    // ---- スタート台（山頂の台地） ----
    const st = path.at(this.controlS[0]);
    const yaw0 = Math.atan2(-st.t.x, -st.t.z);
    const gy = this.heightAt(st.p.x, st.p.z + 10);
    this.place(st.p.x, gy, st.p.z + 14, yaw0, (b) => { b.color('#8d6e63').boxBase(30, 1.2, 46); b.color('#ffffff', 0.4); for (let i = -1; i <= 1; i++) b.push().translate(i * 8, 1.22, 0).box(0.3, 0.02, 40).pop(); });
    w.addBox(st.p.x, gy + 0.6, st.p.z + 14, 15, 0.6, 23, yaw0, 'deck');
    for (const side of [-1, 1]) {
      const cx = st.p.x + side * 24, cz = st.p.z + 20;
      this.place(cx, this.heightAt(cx, cz) - 0.3, cz, side > 0 ? -Math.PI / 2 : Math.PI / 2, (b) => P.cabin(b, 8, 6, 3.4));
      w.addBox(cx, this.heightAt(cx, cz) + 3, cz, 4.5, 4, 4, 0, 'cabin');
      this.place(st.p.x + side * 18, gy, st.p.z + 2, 0, (b) => P.flag(b, side > 0 ? '#ff5a36' : '#3fa9f5', 8));
    }
    if (this.clear(st.p.x + 34, st.p.z + 6, 8)) this.place(st.p.x + 34, this.heightAt(st.p.x + 34, st.p.z + 6) - 0.3, st.p.z + 6, -Math.PI / 2, (b) => P.grandstand(b, 26, 4, rng, '#ff5a36'));
    this.addSign(makeSignCanvas(['SKY MOUNTAIN', 'EXTREME'], '#1d3557', '#ffd23f', 512, 200, { border: '#ffd23f' }), 16, 6.2, new Vec3(st.p.x, st.p.y + 9, st.p.z - 1), yaw0, [0, 0], 1, 1.2);
    this.spawn.copy(st.p); this.spawnYaw = yaw0;
    // ---- 吊り橋 ----
    const bs = path.at(this.controlS[this.course.bridge!]);
    const byaw = Math.atan2(-bs.t.x, -bs.t.z) + Math.PI / 2;
    const deckY = bs.p.y + 17;
    const bb = new MeshBuilder();
    bb.push().translate(bs.p.x, deckY, bs.p.z).rotateY(byaw).rotateY(Math.PI / 2);
    P.suspensionBridge(bb, 90, 3.4, 4);
    bb.pop();
    this.at(bs.p.x, bs.p.z).merge(bb);
    const bq = new Quat().setAxisAngle(0, 1, 0, byaw);
    w.add({ kind: 'box', c: new Vec3(bs.p.x, deckY - 2.5, bs.p.z), h: new Vec3(45, 1.6, 2), q: bq, tag: 'bridge' });
    this.landmarks.push({ id: 'bridge', name: '吊り橋', pos: new Vec3(bs.p.x, deckY, bs.p.z) });
    // ---- 風車群（回転する羽根は当たり判定あり） ----
    const ws = path.at(this.controlS[this.course.windmills!]);
    const right = new Vec3(ws.t.z, 0, -ws.t.x).normalize();
    const mills: [number, number][] = [[-1, -22], [1, -6], [-1, 12], [1, 28]];
    for (const [side, along] of mills) {
      const base = ws.p.clone().addScaled(ws.t, along).addScaled(right, side * 21);
      const gh = this.heightAt(base.x, base.z) - 0.5;
      const towerH = clamp(ws.p.y - gh - 2, 8, 18);
      const faceYaw = Math.atan2(-right.x * side, -right.z * side);
      this.place(base.x, gh, base.z, faceYaw, (b) => P.windmillTower(b, towerH));
      w.addCyl(base.x, gh, base.z, 3.3, towerH + 3, 'windmill');
      const hub = new Vec3(base.x, gh + towerH - 0.5, base.z).addScaled(new Vec3(Math.sin(faceYaw), 0, Math.cos(faceYaw)), 3.2);
      const rb = new MeshBuilder(); P.windmillRotor(rb, 8);
      const spd = rng.range(0.6, 0.9) * (side > 0 ? 1 : -1);
      const blades = [0, 1, 2, 3].map(() => w.addDynamic({ kind: 'box', c: new Vec3(), h: new Vec3(0.9, 4.2, 0.3), q: new Quat(), tag: 'blade', bounce: 0.6, damage: 1.5 }));
      const fq = new Quat().setAxisAngle(0, 1, 0, faceYaw);
      this.addDynamic(rb, (t, _dt, m) => {
        const ang = t * spd;
        const q = fq.clone().multiply(new Quat().setAxisAngle(0, 0, 1, ang));
        mat4.compose(m, hub, q);
        blades.forEach((c, i) => {
          const qa = fq.clone().multiply(new Quat().setAxisAngle(0, 0, 1, ang + (i * Math.PI) / 2));
          c.c.copy(new Vec3(0.4, 4.5, 0.4).applyQuat(qa).add(hub));
          this.world.setDynamicRotation(c, qa);
        });
      });
    }
    this.landmarks.push({ id: 'windmills', name: '風車の丘', pos: ws.p.clone() });
    // 遠景の風力発電
    for (let i = 0; i < 7; i++) {
      const x = -300 + i * 70, z = -330 + Math.sin(i) * 30;
      const h = this.heightAt(x, z);
      if (!this.clear(x, z, 25)) continue;
      this.place(x, h - 1, z, 0, (b) => P.turbineTower(b, 46));
      const rb = new MeshBuilder(); P.turbineRotor(rb, 20);
      const hub = new Vec3(x, h - 1 + 46, z - 3.2), sp = 0.4 + i * 0.03;
      this.addDynamic(rb, (t, _dt, m) => mat4.compose(m, hub, new Quat().setAxisAngle(0, 0, 1, t * sp + i)));
    }
    // ---- 洞窟の天井 ----
    const [c0, c1] = this.course.cave!;
    for (let s = this.controlS[c0] + 8; s < this.controlS[c1] - 4; s += 4) {
      const p = path.pointAt(s), tg = path.at(s).t;
      const yw = Math.atan2(-tg.x, -tg.z);
      const mb = new MeshBuilder();
      mb.push().translate(p.x, 0, p.z).rotateY(yw);
      mb.color(mixColor('#6f655c', '#544c45', rng.next()));
      mb.push().translate(0, p.y + 9.5, 0).scale(16, 4, 3).sphere(1, 7, 4).pop();
      if (rng.chance(0.6)) mb.color('#a4f4ff', 1).push().translate(rng.range(-6, 6), p.y + 6.5, 0).scale(0.5, 1.4, 0.5).cylinder(1, 0, 1, 5).pop();
      mb.pop();
      this.at(p.x, p.z).merge(mb);
      w.addBox(p.x, p.y + 10, p.z, 14, 2.6, 2.4, yw, 'cave');
    }
    this.landmarks.push({ id: 'cave', name: '山の洞窟', pos: path.pointAt(this.controlS[c0] + 10) });
    // ---- 近道の入り口に看板 ----
    if (this.shortcut) {
      const sc = this.shortcut.samples[4];
      this.place(sc.p.x + 6, this.heightAt(sc.p.x + 6, sc.p.z), sc.p.z, 0, (b) => { b.color('#6d4c41').cylinder(0.2, 0.2, 3, 5); b.color('#ffd23f').push().translate(0, 3, 0).box(2.4, 1.2, 0.2).pop(); b.color('#e53935').push().translate(0, 3, 0.11).box(0.5, 0.8, 0.02).pop(); });
      this.landmarks.push({ id: 'shortcut', name: '岩の裂け目（近道）', pos: sc.p.clone() });
    }
    // ---- 雲海 ----
    const cloud = new MeshBuilder();
    for (let i = 0; i < 160; i++) {
      const x = rng.range(-420, 300), z = rng.range(-380, -60);
      const y = rng.range(56, 66);
      if (this.heightAt(x, z) > y + 4) continue;
      const c = this.corridor(x, z);
      if (c.d < 22 && Math.abs(c.y - y) < 14) continue;
      cloud.color('#ffffff', 0.6).push().translate(x, y, z).scale(rng.range(14, 30), rng.range(3, 6), rng.range(14, 30)).sphere(1, 8, 5).pop();
    }
    this.addDynamic(cloud, (t, _dt, m) => mat4.compose(m, new Vec3(Math.sin(t * 0.05) * 6, 0, 0), new Quat()), { translucent: true, tint: [1, 1, 1, 0.55], emis: 0.7 });
    this.landmarks.push({ id: 'clouds', name: '雲海', pos: new Vec3(-60, 62, -220) });
    // ---- 崖の上の狭いゲート付近：岩柱 ----
    for (const gi of [6, 13]) {
      const g = path.at(this.controlS[gi]);
      const r2 = new Vec3(g.t.z, 0, -g.t.x).normalize();
      for (const side of [-1, 1]) {
        const p = g.p.clone().addScaled(r2, side * 9);
        const gh = this.heightAt(p.x, p.z);
        this.place(p.x, gh - 2, p.z, rng.range(0, 6), (b) => { b.color('#8b7f74').cylinder(3, 2, g.p.y - gh + 10, 6); b.color('#7b6f64').push().translate(0, g.p.y - gh + 10, 0).sphere(2.4, 6, 4).pop(); });
        w.addCyl(p.x, gh - 2, p.z, 3, g.p.y - gh + 13, 'pillar');
      }
    }
    // ---- 山小屋の村（渓谷の下流） ----
    for (let i = 0; i < 6; i++) {
      const x = rng.range(60, 160), z = rng.range(120, 220);
      const h = this.heightAt(x, z);
      if (h < 21 || !this.clear(x, z, 8)) continue;
      this.place(x, h - 0.3, z, rng.range(0, 6), (b) => P.cabin(b));
    }
    // ミニマップ
    this.mapShapes.push({ type: 'circle', x: -60, z: 30, r: 420, color: '#7fae5a' });
  }
}
