// =============================================================
//  neon.ts — レースコース2「ネオン・メガシティ」（夜の未来都市）
//   ネオン看板・高層ビル・ビルの谷間・立体交差（高架）・屋上・空中トンネル
//   急上昇と急下降・夜景・動く広告・リニアトレイン・エアカー
// =============================================================
import { RaceStage } from '../race/RaceStage';
import { ENV } from './env';
import { Vec3, Quat, RNG, mat4, clamp } from '../engine/math';
import { MeshBuilder, mixColor } from '../engine/geometry';
import * as P from '../world/props';
import { makeSignCanvas } from '../world/Stage';

const NEON = ['#ff2bd6', '#00e5ff', '#ffe600', '#7cff4f', '#ff6b2b', '#a86bff', '#ff3864'];
const AD_TEXTS: [string[], string, string][] = [
  [['SKY COLA', 'ソラ・コーラ'], '#ff2b6a', '#ffffff'], [['DRONE EXPO 2050'], '#101a40', '#00e5ff'], [['ネオン食堂', '24H OPEN'], '#2b0b3f', '#ffe600'],
  [['空飛ぶピザ', 'DELIVERY 3min'], '#ff6b2b', '#ffffff'], [['HOLO MART'], '#0b2b3f', '#7cff4f'], [['CYBER CAFE ☕'], '#1a0033', '#ff2bd6'],
  [['SAFE FLIGHT', '安全飛行'], '#003b5c', '#ffffff'], [['MEGA CITY GP'], '#ffe600', '#10274d'], [['未来銀行'], '#0a0a2a', '#a86bff'], [['RAMEN 拉麺'], '#5c0000', '#ffd23f'],
];

export class NeonCityStage extends RaceStage {
  id = 'neon'; name = 'ネオン・メガシティ';
  constructor() {
    super('neon');
    this.size = 700; this.terrainRes = 70; this.ambience = 'city';
    this.env = ENV.city();
    this.world.waterLevel = -6;
    this.corridorR = 11;
  }
  heightAt(x: number, z: number) {
    // 運河（南西）以外は平坦
    const canal = Math.abs(z - 255) < 18 && Math.abs(x) < 300 ? -8 : 0;
    return canal;
  }
  terrainColor(x: number, z: number, h: number): [number, number, number] {
    if (h < -1) return [0.12, 0.12, 0.2];
    const street = this.isStreet(x) || this.isStreet(z);
    return street ? [0.16, 0.16, 0.22] : mixColor('#2a2a3a', '#303046', (Math.floor(x / 3) + Math.floor(z / 3)) % 2 ? 0.3 : 0);
  }
  private isStreet(v: number) { const m = ((v % 75) + 75) % 75; return m < 11 || m > 64; }

  protected buildScene() {
    const rng = new RNG(4242);
    const w = this.world;
    w.boundsRadius = 300; w.ceiling = 160;
    const path = this.path;
    // ---- 道路のレーンマーク ----
    for (let k = -3; k <= 3; k++) {
      const v = k * 75;
      for (let u = -260; u < 260; u += 10) {
        this.place(v, 0.05, u, 0, (b) => b.color('#ffd23f', 0.6).box(0.3, 0.02, 4));
        this.place(u, 0.05, v, 0, (b) => b.color('#ffffff', 0.5).box(4, 0.02, 0.3));
      }
    }
    // ---- ビル ----
    const blocks: [number, number][] = [];
    for (let bx = -3; bx < 3; bx++) for (let bz = -3; bz < 3; bz++) blocks.push([bx * 75 + 37.5, bz * 75 + 37.5]);
    let signIdx = 0;
    for (const [cx, cz] of blocks) {
      for (const [ox, oz] of [[-13.5, -13.5], [13.5, -13.5], [-13.5, 13.5], [13.5, 13.5]]) {
        const x = cx + ox, z = cz + oz;
        const lot = 23;
        const c = this.corridor(x, z);
        let hgt = rng.range(24, 105) * (1 - Math.hypot(x, z) / 600);
        const far = c.d > lot * 0.72 + this.corridorR;
        if (!far) hgt = Math.min(hgt, c.y - 9);
        if (hgt < 7) {
          // 広場（木とベンチ）
          this.place(x, 0, z, 0, (b) => { b.color('#2f3a4f').boxBase(lot, 0.3, lot); for (let i = 0; i < 4; i++) { b.push().translate((i % 2 ? 1 : -1) * 6, 0.3, (i < 2 ? 1 : -1) * 6); P.roundTree(b, 6, rng, '#2e7d5a'); b.pop(); } b.color('#7ff0ff', 1).push().translate(0, 0.35, 0).rotateX(Math.PI / 2).torus(4, 0.15, 20, 3).pop(); });
          w.addCyl(x, 0, z, 9, 6.5, 'plaza');
          continue;
        }
        const wdt = lot - rng.range(0, 4), dpt = lot - rng.range(0, 4);
        const col = rng.pick(['#2b2f4a', '#323a5c', '#1f2a44', '#3a2f55', '#26364f', '#40405a']);
        const winC = rng.pick(['#ffe9a8', '#9be7ff', '#ffd1f5', '#c6ffb3']);
        this.place(x, 0, z, 0, (b) => P.building(b, wdt, dpt, hgt, col, rng, 1, winC));
        w.addBox(x, hgt / 2, z, wdt / 2 + 0.2, hgt / 2 + 0.3, dpt / 2 + 0.2, 0, 'building');
        // ネオンの縁取り
        const neon = rng.pick(NEON);
        this.place(x, 0, z, 0, (b) => {
          b.color(neon, 1);
          b.push().translate(0, hgt + 0.7, dpt / 2 + 0.25).box(wdt + 0.6, 0.25, 0.15).pop();
          b.push().translate(0, hgt + 0.7, -dpt / 2 - 0.25).box(wdt + 0.6, 0.25, 0.15).pop();
          b.push().translate(wdt / 2 + 0.25, hgt + 0.7, 0).box(0.15, 0.25, dpt + 0.6).pop();
          b.push().translate(-wdt / 2 - 0.25, hgt + 0.7, 0).box(0.15, 0.25, dpt + 0.6).pop();
          if (rng.chance(0.5)) { b.push().translate(wdt / 2 + 0.06, hgt / 2, dpt / 2 + 0.06).box(0.2, hgt, 0.2).pop(); }
        });
        // 屋上ヘリポート（低いビル）
        if (!far && hgt > 10 && rng.chance(0.4)) this.place(x, hgt + 0.6, z, 0, (b) => P.helipad(b, 4, true));
        // 看板（通りに面した側）
        if (rng.chance(0.55) && hgt > 14) {
          const [lines, bg, fg] = AD_TEXTS[signIdx++ % AD_TEXTS.length];
          const face = rng.int(0, 3);
          const yaw = [0, Math.PI / 2, Math.PI, -Math.PI / 2][face];
          const nx = Math.sin(yaw), nz = Math.cos(yaw);
          const half = face % 2 ? wdt / 2 : dpt / 2;
          const sw = Math.min(lot - 6, 14), sh = sw * 0.45;
          const sy = rng.range(8, Math.max(9, hgt - sh));
          const scroll = rng.chance(0.4);
          const cnv = makeSignCanvas(lines, bg, fg, 512, 230, { glow: fg, border: fg });
          this.addSign(cnv, sw, sh, new Vec3(x + nx * (half + 0.4), sy, z + nz * (half + 0.4)), yaw, scroll ? [0.08, 0] : [0, 0], 1, 1.5);
        }
      }
    }
    // ---- 立体交差（高架道路） ----
    const hs = path.at(this.controlS[this.course.highway!]);
    const deckY = hs.p.y + 9;
    const hb = new MeshBuilder();
    hb.color('#4a4f63').push().translate(0, deckY, hs.p.z).box(560, 1.4, 16).pop();
    hb.color('#ffd23f', 0.7).push().translate(0, deckY + 0.72, hs.p.z).box(560, 0.05, 0.3).pop();
    hb.color('#7a8094');
    for (const side of [-1, 1]) hb.push().translate(0, deckY + 1.3, hs.p.z + side * 7.8).box(560, 1.2, 0.3).pop();
    for (let x = -270; x <= 270; x += 30) {
      if (Math.abs(x - hs.p.x) < 14) continue;
      hb.push().translate(x, 0, hs.p.z).cylinder(1.2, 1.2, deckY - 0.7, 8).pop();
    }
    hb.color('#00e5ff', 1);
    for (let x = -270; x <= 270; x += 12) hb.push().translate(x, deckY - 0.75, hs.p.z + 7.5).box(3, 0.15, 0.15).pop();
    this.at(0, hs.p.z).merge(hb);
    w.addBox(0, deckY, hs.p.z, 280, 0.9, 8.5, 0, 'highway');
    for (let x = -270; x <= 270; x += 30) if (Math.abs(x - hs.p.x) >= 14) w.addCyl(x, 0, hs.p.z, 1.3, deckY, 'pillar');
    // 高架を走る車
    for (let i = 0; i < 10; i++) {
      const cb = new MeshBuilder(); P.car(cb, rng.pick(['#ff3864', '#00e5ff', '#ffe600', '#ffffff', '#7cff4f']));
      const lane = i % 2 ? -3.5 : 3.5, dir = i % 2 ? 1 : -1, off = rng.range(0, 540);
      this.addDynamic(cb, (t, _dt, m) => {
        const x = ((off + t * 18 * dir) % 540 + 540) % 540 - 270;
        mat4.compose(m, new Vec3(x, deckY + 0.7, hs.p.z + lane), new Quat().setAxisAngle(0, 1, 0, dir > 0 ? -Math.PI / 2 : Math.PI / 2));
      });
    }
    this.landmarks.push({ id: 'highway', name: '立体交差', pos: new Vec3(hs.p.x, deckY, hs.p.z) });
    // ---- 空中トンネル ----
    const [t0, t1] = this.course.tunnel!;
    const tunnelGlass = new MeshBuilder();
    for (let s = this.controlS[t0] - 10; s <= this.controlS[t1] + 10; s += 5) {
      const p = path.pointAt(s), tg = path.at(s).t;
      const yaw = Math.atan2(-tg.x, -tg.z);
      const mb = this.at(p.x, p.z);
      mb.push().translate(p.x, p.y, p.z).rotateY(yaw);
      mb.color(Math.floor(s / 5) % 2 ? '#00e5ff' : '#ff2bd6', 1).push().torus(7.8, 0.35, 20, 4).pop();
      mb.color('#5a6078').push().translate(0, -7.8, 0).box(2, 0.6, 1).pop();
      mb.pop();
      // リングの当たり判定
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const q = new Quat().setAxisAngle(0, 1, 0, yaw).multiply(new Quat().setAxisAngle(0, 0, 1, a + Math.PI / 2));
        const c = new Vec3(Math.cos(a) * 8.1, Math.sin(a) * 8.1, 0).applyQuat(new Quat().setAxisAngle(0, 1, 0, yaw)).add(p);
        w.add({ kind: 'box', c, h: new Vec3(2.6, 0.4, 0.4), q, tag: 'tunnel' });
      }
      tunnelGlass.push().translate(p.x, p.y, p.z).rotateY(yaw).push().scale(1, 1, 0.7).cylinderZ(8.2, 5.2, 16).pop().pop();
    }
    this.addDynamic(tunnelGlass, (_t, _dt, m) => mat4.identity(m), { translucent: true, tint: [0.5, 0.9, 1, 0.12], emis: 0.5 });
    // トンネルを支えるタワー
    for (const s of [this.controlS[t0] - 8, (this.controlS[t0] + this.controlS[t1]) / 2, this.controlS[t1] + 8]) {
      const p = path.pointAt(s), tg = path.at(s).t;
      const rx = tg.z, rz = -tg.x;
      for (const side of [-1, 1]) {
        const x = p.x + rx * side * 16, z = p.z + rz * side * 16;
        this.place(x, 0, z, 0, (b) => { b.color('#3a3f58').boxBase(4, p.y + 12, 4); b.color('#00e5ff', 1).push().translate(0, p.y + 12, 0).box(4.4, 0.4, 4.4).pop(); });
        w.addBox(x, (p.y + 12) / 2, z, 2.2, (p.y + 12) / 2, 2.2, 0, 'tower');
      }
    }
    this.landmarks.push({ id: 'tunnel', name: '空中トンネル', pos: path.pointAt(this.controlS[t0]) });
    // ---- リニアトレイン（高架線路を横切る） ----
    const ts = path.at(this.controlS[this.course.train!]);
    const railY = ts.p.y + 7;
    const rb = new MeshBuilder();
    const railYaw = Math.atan2(-ts.t.x, -ts.t.z) + Math.PI / 2;
    rb.push().translate(ts.p.x, 0, ts.p.z).rotateY(railYaw);
    rb.color('#5a6078').push().translate(0, railY - 1.2, 0).box(600, 1, 4).pop();
    rb.color('#ff2bd6', 1).push().translate(0, railY - 0.65, 2.05).box(600, 0.15, 0.1).pop();
    for (let x = -280; x <= 280; x += 35) { if (Math.abs(x) < 14) continue; rb.color('#4a4f63').push().translate(x, 0, 0).boxBase(1.6, railY - 1.7, 1.6).pop(); }
    rb.pop();
    this.at(ts.p.x, ts.p.z).merge(rb);
    const trainB = new MeshBuilder();
    for (let k = 0; k < 4; k++) {
      trainB.push().translate(k * 13 - 20, 0, 0);
      trainB.color('#eef2f7').push().translate(0, 1.8, 0).box(12.4, 3.4, 3.4).pop();
      trainB.color('#00e5ff', 1).push().translate(0, 2.2, 1.72).box(11, 0.8, 0.05).pop();
      trainB.color('#00e5ff', 1).push().translate(0, 2.2, -1.72).box(11, 0.8, 0.05).pop();
      trainB.color('#ff2bd6', 1).push().translate(0, 0.25, 0).box(12.4, 0.2, 3.5).pop();
      trainB.pop();
    }
    trainB.color('#eef2f7').push().translate(-27, 1.8, 0).scale(1.6, 1, 1).sphere(1.7, 8, 6).pop();
    const trainCol = w.addDynamic({ kind: 'box', c: new Vec3(), h: new Vec3(27, 2, 1.9), q: new Quat(), tag: 'train' });
    const rq = new Quat().setAxisAngle(0, 1, 0, railYaw);
    const along = new Vec3(1, 0, 0).applyQuat(rq);
    this.addDynamic(trainB, (t, _dt, m) => {
      const cyc = 16, u = (t % cyc) / cyc;
      const x = -330 + u * 660;
      const pos = new Vec3(ts.p.x, railY - 0.7, ts.p.z).addScaled(along, x);
      mat4.compose(m, pos, rq);
      trainCol.c.copy(pos).add(new Vec3(0, 1.8, 0)).addScaled(along, -6);
      this.world.setDynamicRotation(trainCol, rq);
    });
    this.landmarks.push({ id: 'train', name: 'リニアトレイン', pos: new Vec3(ts.p.x, railY, ts.p.z) });
    // ---- エアカー（上空を周回） ----
    for (let i = 0; i < 12; i++) {
      const cb = new MeshBuilder();
      const c = rng.pick(NEON);
      cb.color('#dfe6ef').push().scale(1.2, 0.6, 2).sphere(1.2, 10, 6).pop();
      cb.color('#8fd3ff', 0.4).push().translate(0, 0.5, -0.4).scale(0.9, 0.5, 1).sphere(0.9, 8, 5).pop();
      cb.color(c, 1).push().translate(0, -0.6, 0).rotateX(Math.PI / 2).torus(1.4, 0.12, 16, 3).pop();
      const R = rng.range(120, 260), y = rng.range(75, 110), spd = rng.range(0.05, 0.12) * (i % 2 ? 1 : -1), ph = rng.range(0, 6.28);
      this.addDynamic(cb, (t, _dt, m) => {
        const a = ph + t * spd;
        mat4.compose(m, new Vec3(Math.cos(a) * R, y + Math.sin(t + ph) * 2, Math.sin(a) * R), new Quat().setAxisAngle(0, 1, 0, -a + (spd > 0 ? Math.PI : 0)));
      });
    }
    // ---- 街灯・ネオンポール ----
    for (let k = -3; k <= 3; k++) for (let u = -240; u <= 240; u += 30) {
      for (const [x, z, yaw] of [[k * 75 + 10, u, Math.PI], [u, k * 75 + 10, Math.PI / 2]] as [number, number, number][]) {
        if (!this.clear(x, z, 1, 6)) continue;
        this.place(x, 0, z, yaw, (b) => P.streetLight(b, 1));
      }
    }
    // 運河の橋
    for (const x of [-150, -75, 0, 75, 150]) this.place(x, 0, 255, 0, (b) => { b.color('#4a4f63').push().translate(0, -0.3, 0).box(16, 0.8, 40).pop(); b.color('#00e5ff', 1).push().translate(7.8, 0.4, 0).box(0.2, 0.2, 40).pop(); b.push().translate(-7.8, 0.4, 0).box(0.2, 0.2, 40).pop(); });
    // 地上の車
    for (let i = 0; i < 24; i++) {
      const lane = rng.int(-3, 3) * 75 + (rng.chance(0.5) ? 3.5 : -3.5);
      const alongX = rng.chance(0.5);
      const cb = new MeshBuilder(); P.car(cb, rng.pick(['#ff3864', '#00e5ff', '#ffe600', '#eeeeee', '#7cff4f', '#a86bff']));
      const off = rng.range(0, 520), dir = lane > 0 ? 1 : -1, spd = rng.range(8, 14);
      this.addDynamic(cb, (t, _dt, m) => {
        const u = ((off + t * spd * dir) % 520 + 520) % 520 - 260;
        const pos = alongX ? new Vec3(u, 0, lane) : new Vec3(lane, 0, u);
        const yaw = alongX ? (dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (dir > 0 ? Math.PI : 0);
        mat4.compose(m, pos, new Quat().setAxisAngle(0, 1, 0, yaw));
      });
    }
    // スタート地点の看板・観客
    const st = path.at(this.controlS[0]);
    const yaw0 = Math.atan2(-st.t.x, -st.t.z);
    this.addSign(makeSignCanvas(['MEGA CITY GP'], '#0a0a2a', '#ff2bd6', 512, 110, { glow: '#ff2bd6', border: '#00e5ff' }), 22, 4.6, new Vec3(st.p.x, st.p.y + 10, st.p.z + 2), yaw0, [0, 0], 1, 1.6);
    for (const side of [-1, 1]) {
      const x = st.p.x + side * 10;
      if (this.clear(x, st.p.z + 8, 0, 5)) this.place(x, 0, st.p.z + 8, side > 0 ? -Math.PI / 2 : Math.PI / 2, (b) => P.grandstand(b, 30, 4, rng, '#a86bff'));
    }
    this.spawn.copy(st.p); this.spawnYaw = yaw0;
    // ミニマップ用
    for (const [cx, cz] of blocks) this.mapShapes.push({ type: 'rect', x: cx, z: cz, w: 52, d: 52, color: '#3a3f63' });
    this.landmarks.push({ id: 'tower', name: 'メガタワー', pos: new Vec3(-112, 60, -112) });
    void clamp;
  }
}
