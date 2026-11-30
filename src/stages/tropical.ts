// =============================================================
//  tropical.ts — レースコース1「トロピカル・スカイアイランド」
//   南国の島・青い海・ヤシの木・港・桟橋・滝・海上ゲート・洞窟・大アーチ・気球・観客席
// =============================================================
import { RaceStage } from '../race/RaceStage';
import { ENV } from './env';
import { Vec3, Quat, fbm2, RNG, smoothstep, mat4, clamp } from '../engine/math';
import { MeshBuilder, mixColor } from '../engine/geometry';
import * as P from '../world/props';
import { makeSignCanvas } from '../world/Stage';

export class TropicalStage extends RaceStage {
  id = 'tropical'; name = 'トロピカル・スカイアイランド';
  constructor() {
    super('tropical');
    this.size = 900; this.terrainRes = 180; this.meadowClusters = 450; this.ambience = 'beach';
    this.env = ENV.tropical();
    this.world.waterLevel = 0;
    this.corridorR = 13;
  }
  heightAt(x: number, z: number): number {
    // 島の形（ゆがんだ楕円）
    const wx = x + (fbm2(x * 0.004, z * 0.004, 3) - 0.5) * 120;
    const wz = z + (fbm2(x * 0.004 + 9, z * 0.004 + 3, 3) - 0.5) * 120;
    const r = Math.hypot(wx / 1.05, (wz + 10) / 1.15);
    const mask = 1 - smoothstep(170, 270, r);
    let h = mask * (3 + fbm2(x * 0.012, z * 0.012, 4) * 12) - (1 - mask) * 14;
    // 北側の丘（滝と洞窟）
    h += 70 * Math.exp(-((x + 30) ** 2 / (2 * 85 ** 2) + (z + 255) ** 2 / (2 * 45 ** 2)));
    h += 40 * Math.exp(-((x + 90) ** 2 / (2 * 50 ** 2) + (z + 175) ** 2 / (2 * 40 ** 2)));
    // 東の港と南のビーチは平らに
    const beach = smoothstep(140, 175, z) * (1 - smoothstep(230, 260, z));
    h = h * (1 - beach * 0.85) + beach * 1.5;
    // 小島
    for (const [ix, iz, ir, ih] of [[300, -180, 34, 9], [-290, 160, 40, 11], [260, 190, 26, 6], [-300, -200, 30, 14], [90, -330, 28, 10]]) {
      const d = Math.hypot(x - ix, z - iz);
      h = Math.max(h, ih * (1 - smoothstep(ir * 0.4, ir, d)) - 14 * smoothstep(ir * 0.6, ir * 1.6, d));
    }
    // コースの通路を確保
    const cave = this.inCave(x, z);
    h = this.carve(x, z, h, cave ? 7 : 4);
    return h;
  }
  private inCave(x: number, z: number) {
    const [a, b] = this.course.cave!;
    const s0 = this.controlS[a] - 6, s1 = this.controlS[b] + 6;
    const n = this.path.nearest2D(x, z, 40);
    if (n.i < 0) return false;
    const s = this.path.samples[n.i].s;
    return s > s0 && s < s1 && n.d < 30;
  }
  terrainColor(x: number, z: number, h: number, slope: number): [number, number, number] {
    const n = fbm2(x * 0.05, z * 0.05, 2);
    if (h < -2) return mixColor('#3fb7b0', '#2a8f9a', clamp(-h / 12, 0, 1));
    if (h < 2.2) return mixColor('#e9cf94', '#dcbd7a', n);
    if (slope > 0.75) return mixColor('#a08a6c', '#8c7558', n);
    if (h > 45) return mixColor('#7fb069', '#a08a6c', smoothstep(45, 70, h));
    return mixColor('#5db35a', '#3f9149', n * 0.8 + smoothstep(10, 40, h) * 0.3);
  }

  protected buildScene() {
    const rng = new RNG(2024);
    const w = this.world;
    w.boundsRadius = 420; w.boundsCenter.set(0, 0, -10); w.ceiling = 140;
    const path = this.path;
    // ---- ヤシの木・植物 ----
    let palms = 0;
    for (let i = 0; i < 1400 && palms < 340; i++) {
      const x = rng.range(-320, 320), z = rng.range(-320, 260);
      const h = this.heightAt(x, z);
      if (h < 1.6 || h > 40) continue;
      if (!this.clear(x, z, 4)) continue;
      const s = rng.range(0.8, 1.25);
      const ph = 9 * s;
      this.place(x, h - 0.3, z, 0, (b) => P.palmTree(b, ph, rng.range(0.6, 1.6), rng), 1, true);
      w.addCyl(x, h - 1, z, 0.5, ph, 'tree');
      palms++;
    }
    for (let i = 0; i < 260; i++) {
      const x = rng.range(-300, 300), z = rng.range(-300, 240);
      const h = this.heightAt(x, z);
      if (h < 2 || !this.clear(x, z, 2)) continue;
      if (rng.chance(0.5)) this.place(x, h - 0.2, z, 0, (b) => P.bush(b, rng.range(0.8, 1.6), rng, '#55b35a'));
      else this.place(x, h - 0.2, z, 0, (b) => P.rock(b, rng.range(0.6, 1.8), rng, '#b9a587'));
    }
    // ---- スタート地点：スタジアム ----
    const startS = this.controlS[0];
    const st = path.at(startS);
    const yaw = Math.atan2(-st.t.x, -st.t.z);
    const rl0 = Math.hypot(st.t.x, st.t.z) || 1;
    const rx = st.t.z / rl0, rz = -st.t.x / rl0;
    for (const side of [-1, 1]) {
      // 観客席はスタート後の直線の両脇に（通路と重ならないよう確認）
      const ox = st.p.x + st.t.x * 42 + rx * side * 27, oz = st.p.z + st.t.z * 42 + rz * side * 27;
      if (this.clear(ox, oz, 6, 8)) {
        this.place(ox, this.heightAt(ox, oz) - 0.2, oz, yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2), (b) => P.grandstand(b, 50, 7, rng, side > 0 ? '#ff6f61' : '#3fa9f5'));
        const back = new Vec3(rx * side * 5, 0, rz * side * 5);
        w.addBox(ox + back.x, 5, oz + back.z, 6, 6, 26, yaw, 'stand');
      }
      // 旗
      for (let k = -2; k <= 2; k++) {
        const fx = st.p.x + rx * side * 17 + st.t.x * (k * 14 + 20), fz = st.p.z + rz * side * 17 + st.t.z * (k * 14 + 20);
        if (this.clear(fx, fz, 0, 9)) this.place(fx, this.heightAt(fx, fz), fz, 0, (b) => P.flag(b, rng.pick(['#ffd23f', '#ff6f61', '#3fa9f5', '#43c59e']), 7));
      }
    }
    // スタート台（グリッド）
    for (let k = 0; k < 8; k++) {
      const row = Math.floor(k / 2), col = k % 2;
      const rl = Math.hypot(st.t.x, st.t.z) || 1;
      const gx = st.p.x - st.t.x * (8 + row * 7) + (st.t.z / rl) * (col ? 4 : -4);
      const gz = st.p.z - st.t.z * (8 + row * 7) - (st.t.x / rl) * (col ? 4 : -4);
      this.place(gx, this.heightAt(gx, gz), gz, yaw, (b) => { b.color('#2b2d42').cylinder(2, 2, 0.3, 12); b.color('#ffffff', 0.5).push().translate(0, 0.31, 0).rotateX(Math.PI / 2).torus(1.6, 0.08, 20, 3).pop(); });
    }
    // ---- 東の港 ----
    const hx = 160, hz = 40;
    for (let i = 0; i < 3; i++) {
      const px = hx + i * 18, pz = hz + 30;
      if (!this.clear(px, pz - 20, 4)) continue;
      this.place(px, 0, pz, 0, (b) => P.pier(b, 44, 3.5));
      w.addBox(px, 1.2, pz - 22, 1.8, 0.5, 22, 0, 'pier');
    }
    const boatColors = ['#ff6f61', '#3fa9f5', '#ffd23f', '#43c59e', '#8a5cff'];
    for (let i = 0; i < 7; i++) {
      const bx = hx + 8 + (i % 3) * 18 + rng.range(-3, 3), bz = hz + 12 - Math.floor(i / 3) * 16;
      if (!this.clear(bx, bz, 6)) continue;
      const mb = new MeshBuilder(); P.boat(mb, boatColors[i % 5], rng.range(7, 10));
      const ph = rng.range(0, 6), by = rng.range(0, 6.28);
      this.addDynamic(mb, (t, _dt, m) => {
        const q = new Quat().setYawPitchRoll(by, Math.sin(t * 0.9 + ph) * 0.04, Math.sin(t * 0.7 + ph) * 0.05);
        mat4.compose(m, new Vec3(bx, -0.2 + Math.sin(t * 1.1 + ph) * 0.2, bz), q);
      });
      w.addBox(bx, 1, bz, 2, 1.5, 4.5, by, 'boat');
    }
    // 港町の家
    for (let i = 0; i < 14; i++) {
      const x = rng.range(120, 230), z = rng.range(70, 150);
      const h = this.heightAt(x, z);
      if (h < 1.5 || !this.clear(x, z, 8)) continue;
      const yw = rng.pick([0, Math.PI / 2, Math.PI, -Math.PI / 2]);
      this.place(x, h - 0.2, z, yw, (b) => P.house(b, 7, 6, 4, rng.pick(['#fffaf0', '#fde2e4', '#e2ece9', '#fff1c1', '#cddafd']), rng.pick(['#ff6f61', '#3fa9f5', '#43c59e', '#f4a261'])));
      w.addBox(x, h + 3, z, 4.2, 4, 4.2, yw, 'house');
    }
    // 市場
    for (let i = 0; i < 5; i++) { const x = 140 + i * 5, z = 95; if (this.clear(x, z, 3)) this.place(x, this.heightAt(x, z), z, 0, (b) => P.marketStall(b, rng.pick(['#ff6f61', '#3fa9f5', '#43c59e']), '#ffffff')); }
    // ---- 灯台（西） ----
    const lx = -232, lz = -118;
    this.place(lx, this.heightAt(lx, lz) - 0.5, lz, 0, (b) => P.lighthouse(b), 1.3);
    w.addCyl(lx, this.heightAt(lx, lz), lz, 3.4, 30, 'lighthouse');
    this.landmarks.push({ id: 'lighthouse', name: '灯台', pos: new Vec3(lx, 15, lz) });
    // ---- 大アーチ（海上） ----
    const as = path.at(this.controlS[this.course.arch!]);
    const ayaw = Math.atan2(-as.t.x, -as.t.z);
    const am = new MeshBuilder();
    am.push().rotateY(ayaw);
    P.rockArch(am, 30, as.p.y + 14, 4, rng, '#c2a178');
    am.pop();
    const ab = this.at(as.p.x, as.p.z);
    ab.push().translate(as.p.x, 0, as.p.z); ab.merge(am); ab.pop();
    for (const side of [-1, 1]) {
      const px = as.p.x + Math.cos(ayaw) * side * 15, pz = as.p.z - Math.sin(ayaw) * side * 15;
      w.addCyl(px, -10, pz, 5.5, as.p.y + 10, 'arch');
    }
    w.addBox(as.p.x, as.p.y + 16, as.p.z, 18, 4, 4, ayaw, 'arch');
    this.landmarks.push({ id: 'arch', name: '大アーチ', pos: as.p.clone() });
    // ---- 滝 ----
    const ws = path.at(this.controlS[this.course.waterfall!]);
    const fx = ws.p.x - 6, fz = ws.p.z - 40;
    const top = this.heightAt(fx, fz - 6) + 2;
    const fallMesh = new MeshBuilder();
    for (let i = 0; i < 6; i++) {
      fallMesh.color(i % 2 ? '#cdefff' : '#9fdcff', 0.35).push().translate(-6 + i * 2.4, top / 2, 0).box(2.4, top, 0.6).pop();
    }
    this.addDynamic(fallMesh, (t, _dt, m) => { mat4.compose(m, new Vec3(fx, Math.sin(t * 8) * 0.05, fz), new Quat()); }, { translucent: true, tint: [1, 1, 1, 0.75], emis: 1 });
    // 滝つぼ
    this.place(fx, this.heightAt(fx, fz + 8) + 0.2, fz + 8, 0, (b) => { b.color('#7fd4ff', 0.25).cylinder(12, 12, 0.3, 16); for (let k = 0; k < 8; k++) P.rock(b.push().rotateY(k).translate(12, 0, 0), 1.6, rng, '#8d8d8d'), b.pop(); });
    this.waterfallPos = new Vec3(fx, 1, fz + 4);
    this.waterfallTop = top;
    this.landmarks.push({ id: 'waterfall', name: '滝', pos: new Vec3(fx, top * 0.6, fz) });
    // ---- 洞窟の天井 ----
    const [c0, c1] = this.course.cave!;
    for (let s = this.controlS[c0] - 4; s < this.controlS[c1] + 4; s += 4) {
      const p = path.pointAt(s), tg = path.at(s).t;
      const yw = Math.atan2(-tg.x, -tg.z);
      const mb = new MeshBuilder();
      mb.push().translate(p.x, 0, p.z).rotateY(yw);
      mb.color(mixColor('#7d6b58', '#5c4d3f', rng.next()));
      mb.push().translate(0, p.y + 8.5, 0).scale(14, 3 + rng.next() * 2, 3).sphere(1, 7, 4).pop();
      for (const side of [-1, 1]) mb.push().translate(side * 11, p.y, 0).scale(4, 10, 3).sphere(1, 6, 4).pop();
      // 光る鉱石
      if (rng.chance(0.5)) mb.color(rng.pick(['#7ff0ff', '#ff9ef0', '#b9ff7f']), 1).push().translate(rng.range(-7, 7), p.y + 5.5, 0).scale(0.4, 0.8, 0.4).sphere(1, 5, 3).pop();
      mb.pop();
      this.at(p.x, p.z).merge(mb);
      w.addBox(p.x, p.y + 9, p.z, 12, 2.2, 2.4, yw, 'cave');
    }
    const cp = path.pointAt(this.controlS[c0]);
    this.landmarks.push({ id: 'cave', name: '洞窟', pos: cp });
    // ---- 気球 ----
    const bs = path.at(this.controlS[6]);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const bx = bs.p.x + Math.cos(ang) * rng.range(28, 55), bz = bs.p.z + Math.sin(ang) * rng.range(28, 55);
      if (!this.clear(bx, bz, 8, 10)) continue;
      const by = bs.p.y + rng.range(-4, 16);
      const mb = new MeshBuilder();
      const cols = [['#ff6f61', '#ffd23f'], ['#3fa9f5', '#ffffff'], ['#43c59e', '#ffd23f'], ['#8a5cff', '#ff9ec7'], ['#ff8c42', '#ffffff'], ['#e63946', '#f1faee']][i];
      P.balloon(mb, cols[0], cols[1]);
      const ph = rng.range(0, 6);
      const col = w.addDynamic({ kind: 'sphere', c: new Vec3(bx, by + 5, bz), h: new Vec3(4.2, 0, 0), tag: 'balloon' });
      this.addDynamic(mb, (t, _dt, m) => {
        const yy = by + Math.sin(t * 0.4 + ph) * 3;
        mat4.compose(m, new Vec3(bx, yy, bz), new Quat().setAxisAngle(0, 1, 0, t * 0.1 + ph));
        col.c.set(bx, yy + 5, bz);
      });
    }
    this.landmarks.push({ id: 'balloons', name: '気球', pos: bs.p.clone() });
    // ---- 海上ゲートの浮き台・観客船 ----
    for (const gi of [4, 11]) {
      const g = path.at(this.controlS[gi]);
      if (this.heightAt(g.p.x, g.p.z) > 0) continue;
      this.place(g.p.x, 0, g.p.z, Math.atan2(-g.t.x, -g.t.z), (b) => { b.color('#ffd23f').push().translate(0, -0.3, 0).box(16, 0.8, 4).pop(); b.color('#ff6f61'); for (const sx of [-7, 7]) b.push().translate(sx, 0, 0).sphere(1.2, 8, 6).pop(); });
    }
    {
      const g = path.at(this.controlS[5] + 30);
      const sx = g.p.x + 40, sz = g.p.z;
      if (this.clear(sx, sz, 10)) {
        this.place(sx, 0, sz, Math.PI / 2, (b) => { b.color('#f1faee').push().translate(0, 0, 0).box(10, 2, 26).pop(); b.push().translate(0, 1, 0); P.grandstand(b, 22, 3, rng, '#ffd23f'); b.pop(); });
        w.addBox(sx, 2, sz, 5, 4, 13, Math.PI / 2, 'barge');
      }
    }
    // ---- 遠景のヨット ----
    for (let i = 0; i < 8; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(380, 520);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      this.place(x, 0, z, rng.range(0, 6), (b) => { P.boat(b, '#ffffff', 6); b.color('#ffffff').push().translate(0, 2, 0).cylinder(0.1, 0.1, 9, 4).pop(); b.color('#fffaf0').tri(0, 3, 0.2, 0, 11, 0.2, 0, 3, -3.5); b.tri(0, 3, -3.5, 0, 11, 0.2, 0, 3, 0.2); });
    }
    // 看板
    const sign = makeSignCanvas(['SKY ISLAND GP'], '#ffd23f', '#10274d', 512, 96, { border: '#10274d' });
    this.addSign(sign, 24, 4.5, new Vec3(st.p.x - st.t.x * 2, st.p.y + 9.5, st.p.z - st.t.z * 2), yaw, [0, 0], 1, 1.2);
    this.spawn.copy(st.p);
    this.spawnYaw = yaw;
    this.mapShapes.push({ type: 'circle', x: 0, z: -10, r: 240, color: '#69c063' });
  }
  waterfallPos = new Vec3();
  waterfallTop = 20;
  update(dt: number) {
    super.update(dt);
  }
}
