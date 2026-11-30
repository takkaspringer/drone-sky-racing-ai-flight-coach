// =============================================================
//  explore_island.ts — 散策ステージ1「ワンダーアイランド」
//   南国の島々・ビーチ・森林・遺跡・小さな村・灯台・滝・洞窟・隠し島・展望台・難破船
// =============================================================
import { ExploreStage, birdMesh } from '../explore/ExploreStage';
import { ENV } from './env';
import { Vec3, Quat, fbm2, RNG, smoothstep, mat4, clamp } from '../engine/math';
import { MeshBuilder, mixColor } from '../engine/geometry';
import * as P from '../world/props';

export class WonderIsland extends ExploreStage {
  id = 'island'; name = 'ワンダーアイランド';
  description = '南国の島々で宝探し・観光・空撮を楽しもう。';
  constructor() {
    super();
    this.size = 1500; this.terrainRes = 200; this.meadowClusters = 900; this.ambience = 'beach';
    this.env = ENV.tropical();
    this.world.waterLevel = 0;
  }
  heightAt(x: number, z: number) {
    const wx = x + (fbm2(x * 0.003, z * 0.003, 3) - 0.5) * 160, wz = z + (fbm2(x * 0.003 + 5, z * 0.003 + 2, 3) - 0.5) * 160;
    const r = Math.hypot(wx / 1.1, wz);
    const mask = 1 - smoothstep(330, 430, r);
    let h = mask * (2.5 + fbm2(x * 0.01, z * 0.01, 4) * 14) - (1 - mask) * 16;
    // 北の山（展望台）
    h += 95 * Math.exp(-((x) ** 2 / (2 * 110 ** 2) + (z + 280) ** 2 / (2 * 80 ** 2)));
    // 西の高台（洞窟）
    h += 45 * Math.exp(-((x + 190) ** 2 / (2 * 60 ** 2) + (z + 230) ** 2 / (2 * 50 ** 2)));
    // 東の岬（灯台）
    h += 22 * Math.exp(-((x - 340) ** 2 / (2 * 40 ** 2) + (z + 120) ** 2 / (2 * 40 ** 2)));
    // 南のビーチは平坦に
    h = h * (1 - smoothstep(220, 300, z) * 0.7);
    // 遺跡の台地
    const dr = Math.hypot(x + 120, z + 60);
    if (dr < 50) h = h + (8 - h) * (1 - smoothstep(30, 50, dr));
    // 村
    const dv = Math.hypot(x - 180, z - 150);
    if (dv < 70) h = h + (3.5 - h) * (1 - smoothstep(45, 70, dv));
    // 小島・隠し島・砂州
    for (const [ix, iz, ir, ih] of [[-560, -480, 60, 16], [-380, 260, 40, 2.5], [520, 300, 45, 9], [460, -420, 35, 12], [-560, 120, 30, 7]]) {
      const d = Math.hypot(x - ix, z - iz);
      h = Math.max(h, ih * (1 - smoothstep(ir * 0.35, ir, d)) - 16 * smoothstep(ir * 0.6, ir * 1.8, d));
    }
    return h;
  }
  terrainColor(x: number, z: number, h: number, slope: number): [number, number, number] {
    const n = fbm2(x * 0.05, z * 0.05, 2);
    if (h < -2) return mixColor('#3fb7b0', '#2a7f9a', clamp(-h / 14, 0, 1));
    if (h < 2.4) return mixColor('#e9cf94', '#dcbd7a', n);
    if (slope > 0.8) return mixColor('#a08a6c', '#8c7558', n);
    if (h > 70) return mixColor('#7fb069', '#9a8f7a', smoothstep(70, 95, h));
    if (Math.hypot(x + 120, z + 60) < 34) return mixColor('#cbbd9a', '#b9a982', n);
    // 草地：大きなムラ（日なたの黄緑〜しげみの深緑）で単調にしない
    const big = fbm2(x * 0.012 + 3.1, z * 0.012 - 1.7, 3);
    const g = mixColor('#74ac58', '#467f48', clamp(n * 0.7 + smoothstep(10, 50, h) * 0.3, 0, 1));
    const y = mixColor('#a6bd66', '#86a656', n);
    const t = smoothstep(0.55, 0.75, big) * 0.55;
    return [g[0] + (y[0] - g[0]) * t, g[1] + (y[1] - g[1]) * t, g[2] + (y[2] - g[2]) * t];
  }

  protected buildScene() {
    const rng = new RNG(31337);
    const w = this.world;
    w.boundsRadius = 800; w.ceiling = 200;
    // ---- 南のビーチ（スタート地点） ----
    const beach = this.poi('beach', 'サンセットビーチ', this.g(0, 300, 0), '🏖');
    this.charger(0, this.heightAt(0, 290) + 0.1, 290);
    this.spawn.set(0, this.heightAt(0, 290) + 0.8, 290); this.spawnYaw = 0;
    for (let i = 0; i < 6; i++) {
      const x = -90 + i * 36, z = 318;
      this.place(x, this.heightAt(x, z), z, 0, (b) => { b.color('#ffffff').cylinder(0.08, 0.08, 2.6, 4); b.color(i % 2 ? '#ff6f61' : '#3fa9f5').push().translate(0, 2.5, 0).cylinder(1.6, 0.01, 0.8, 8).pop(); b.color('#3fa9f5').push().translate(1.2, 0.2, 0.5).box(0.8, 0.1, 1.8).pop(); });
    }
    // ライフガードタワー
    const lg = this.g(60, 310);
    this.place(lg.x, lg.y, lg.z, 0, (b) => { b.color('#ffffff'); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.push().translate(sx, 0, sz).cylinder(0.12, 0.12, 4, 5).pop(); b.color('#ff6f61').push().translate(0, 4, 0).boxBase(2.6, 1.6, 2.6).pop(); b.color('#ffd23f').push().translate(0, 5.6, 0).cylinder(2, 0.01, 1, 4).pop(); });
    w.addBox(lg.x, lg.y + 3, lg.z, 1.4, 3, 1.4, 0, 'tower');
    this.poi('lifeguard', 'ライフガードタワー', new Vec3(lg.x, lg.y + 6, lg.z), '🛟');
    // ---- 港 ----
    const hb = this.poi('harbor', 'のんびり港', this.g(270, 300), '⚓');
    for (let i = 0; i < 3; i++) { const x = 250 + i * 22; this.place(x, 0, 330, 0, (b) => P.pier(b, 50, 3.5)); w.addBox(x, 1.2, 305, 1.8, 0.5, 25, 0, 'pier'); }
    for (let i = 0; i < 5; i++) {
      const bx = 260 + i * 12, bz = 290 - (i % 2) * 14;
      const mb = new MeshBuilder(); P.boat(mb, ['#ff6f61', '#3fa9f5', '#ffd23f', '#43c59e', '#8a5cff'][i], 8);
      const ph = rng.range(0, 6);
      this.addDynamic(mb, (t, _dt, m) => mat4.compose(m, new Vec3(bx, -0.2 + Math.sin(t + ph) * 0.2, bz), new Quat().setYawPitchRoll(0.3 * i, 0, Math.sin(t * 0.8 + ph) * 0.05)));
      w.addBox(bx, 1, bz, 2, 1.5, 4.5, 0.3 * i, 'boat');
    }
    this.charger(240, this.heightAt(240, 270) + 0.1, 270);
    // ---- 村 ----
    const vil = this.poi('village', 'ヤシの木村', this.g(180, 150), '🏠');
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, r = 28 + (i % 2) * 14;
      const x = vil.x + Math.cos(a) * r, z = vil.z + Math.sin(a) * r;
      this.place(x, this.heightAt(x, z) - 0.2, z, -a + Math.PI / 2, (b) => P.house(b, 7, 6, 4, rng.pick(['#fffaf0', '#fde2e4', '#e2ece9', '#fff1c1', '#cddafd']), rng.pick(['#ff6f61', '#3fa9f5', '#43c59e', '#f4a261'])));
      w.addBox(x, this.heightAt(x, z) + 3, z, 4.2, 4, 4.2, -a + Math.PI / 2, 'house');
    }
    // 井戸・市場
    this.place(vil.x, vil.y, vil.z, 0, (b) => { b.color('#b0a089').cylinder(1.6, 1.6, 1, 10); b.color('#5d4037').push().translate(-1.4, 0, 0).cylinder(0.12, 0.12, 3, 4).pop().push().translate(1.4, 0, 0).cylinder(0.12, 0.12, 3, 4).pop(); b.color('#a1745a').push().translate(0, 3, 0).cylinder(1.9, 0.01, 1, 4).pop(); });
    for (let i = 0; i < 4; i++) this.place(vil.x - 12 + i * 6, vil.y, vil.z + 12, 0, (b) => P.marketStall(b, rng.pick(['#ff6f61', '#3fa9f5', '#43c59e']), '#ffffff'));
    this.charger(vil.x + 16, vil.y + 0.1, vil.z - 6);
    // 荷物の受け取り場所（港の倉庫）
    this.place(230, this.heightAt(230, 250), 250, 0, (b) => { b.color('#a1887f').boxBase(10, 6, 8); b.color('#6d4c41').push().translate(0, 6, 0).boxBase(11, 0.6, 9).pop(); b.color('#ffd23f').push().translate(0, 2, 4.02).box(4, 4, 0.05).pop(); });
    w.addBox(230, this.heightAt(230, 250) + 3, 250, 5, 3.3, 4, 0, 'warehouse');
    this.poi('warehouse', '港の倉庫', this.g(230, 262, 1), '📦', false);
    // ---- 森 ----
    const forest = this.poi('forest', 'ジャングルの森', this.g(-210, 80), '🌴');
    this.scatter(rng, 240, [-320, -100, -20, 200], (x, z, h) => {
      if (h < 2.5 || h > 40) return false;
      if (Math.hypot(x + 120, z + 60) < 55) return false;
      const s = rng.range(0.8, 1.4);
      if (rng.chance(0.55)) { this.place(x, h - 0.3, z, 0, (b) => P.palmTree(b, 9 * s, rng.range(0.4, 1.4), rng), 1, true); w.addCyl(x, h - 1, z, 0.5, 9 * s, 'tree'); }
      else { this.place(x, h - 0.3, z, 0, (b) => P.roundTree(b, 10 * s, rng, '#3f9e4d'), 1, true); w.addCyl(x, h - 1, z, 0.6, 6 * s, 'tree'); w.addSphere(x, h + 6.5 * s, z, 3.2 * s, 'tree'); }
    });
    // ---- 遺跡 ----
    const ruins = this.poi('ruins', '古代の遺跡', this.g(-120, -60), '🏛');
    this.place(ruins.x, ruins.y - 0.3, ruins.z, 0.3, (b) => P.temple(b, 16, 10, rng));
    w.addBox(ruins.x, ruins.y + 6, ruins.z, 9, 6.5, 6, 0.3, 'temple');
    const pillars: Vec3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3, x = ruins.x + Math.cos(a) * 32, z = ruins.z + Math.sin(a) * 32;
      const ph = this.heightAt(x, z);
      this.place(x, ph - 0.2, z, 0, (b) => P.ruinsPillar(b, 9, rng, i % 3 === 2));
      w.addCyl(x, ph, z, 0.8, 10, 'pillar');
      pillars.push(new Vec3(x, ph + 11, z));
    }
    this.pillarTops = pillars;
    // ---- 灯台（東の岬） ----
    const lh = this.g(345, -125);
    this.place(lh.x, lh.y - 0.5, lh.z, 0, (b) => P.lighthouse(b), 1.4);
    w.addCyl(lh.x, lh.y - 1, lh.z, 3.6, 31, 'lighthouse');
    this.poi('lighthouse', '白い灯台', new Vec3(lh.x, lh.y + 16, lh.z), '🗼');
    this.charger(lh.x - 18, lh.y + 0.1, lh.z + 10);
    // ---- 北の山・展望台 ----
    const peak = this.g(0, -280);
    this.place(peak.x, peak.y - 1, peak.z, 0, (b) => {
      b.color('#8d6e63'); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.push().translate(sx * 3, 0, sz * 3).cylinder(0.3, 0.3, 9, 6).pop();
      b.color('#a1887f').push().translate(0, 9, 0).boxBase(9, 0.6, 9).pop();
      b.color('#ffffff').push().translate(0, 9.6, 0).boxBase(0.2, 1.1, 9).pop();
      b.color('#d84315').push().translate(0, 12, 0).cylinder(6.5, 0.01, 2.5, 4).pop();
      b.color('#6d4c41'); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.push().translate(sx * 4, 9.6, sz * 4).cylinder(0.15, 0.15, 2.5, 4).pop();
    });
    w.addBox(peak.x, peak.y + 8.6, peak.z, 4.5, 0.4, 4.5, 0, 'deck');
    w.addCyl(peak.x, peak.y - 1, peak.z, 1.0, 9.5, 'deckleg');
    this.poi('deck', '山頂の展望台', new Vec3(peak.x, peak.y + 9.3, peak.z), '🔭');
    // ---- 滝 ----
    const fall = this.g(90, -200);
    const top = this.heightAt(90, -215) + 1;
    const fm = new MeshBuilder();
    for (let i = 0; i < 5; i++) fm.color(i % 2 ? '#cdefff' : '#9fdcff', 0.35).push().translate(-5 + i * 2.5, (top - fall.y) / 2, 0).box(2.5, Math.max(4, top - fall.y), 0.6).pop();
    this.addDynamic(fm, (t, _dt, m) => mat4.compose(m, new Vec3(fall.x, fall.y + Math.sin(t * 8) * 0.05, fall.z - 8), new Quat()), { translucent: true, tint: [1, 1, 1, 0.75] });
    this.place(fall.x, fall.y + 0.2, fall.z, 0, (b) => { b.color('#7fd4ff', 0.25).cylinder(12, 12, 0.3, 16); });
    this.poi('waterfall', 'レインボー滝', new Vec3(fall.x, (top + fall.y) / 2, fall.z - 8), '💧');
    this.fxPoints.push({ pos: new Vec3(fall.x, fall.y + 1, fall.z - 4), kind: 'mist' });
    // ---- 洞窟（グロット） ----
    const cave = this.g(-200, -235);
    const cb = this.at(cave.x, cave.z);
    cb.push().translate(cave.x, cave.y - 2, cave.z);
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI;
      cb.color(mixColor('#7d6b58', '#5c4d3f', rng.next())).push().translate(Math.cos(a) * 11, Math.sin(a) * 9, 0).scale(5, 4, 22).sphere(1, 7, 4).pop();
    }
    cb.color('#3a3028').push().translate(0, 0, -14).scale(14, 12, 3).sphere(1, 8, 5).pop();
    cb.color('#7ff0ff', 1).push().translate(-5, 2, -6).scale(0.5, 1.2, 0.5).sphere(1, 5, 3).pop();
    cb.color('#ff9ef0', 1).push().translate(6, 1.5, -9).scale(0.5, 1.4, 0.5).sphere(1, 5, 3).pop();
    cb.pop();
    w.addBox(cave.x, cave.y + 9, cave.z, 12, 2, 22, 0, 'cave');
    w.addBox(cave.x - 12.5, cave.y + 3, cave.z, 2, 7, 22, 0, 'cave');
    w.addBox(cave.x + 12.5, cave.y + 3, cave.z, 2, 7, 22, 0, 'cave');
    w.addBox(cave.x, cave.y + 3, cave.z - 15, 12, 8, 2, 0, 'cave');
    this.poi('cave', 'ひみつの洞窟', new Vec3(cave.x, cave.y + 3, cave.z + 18), '🕳');
    this.caveInside = new Vec3(cave.x, cave.y + 3, cave.z - 8);
    // ---- 難破船 ----
    const ship = this.g(-380, 260);
    this.place(ship.x, ship.y - 1.2, ship.z, 0.7, (b) => P.shipwreck(b), 1.3);
    w.addBox(ship.x, ship.y + 2, ship.z, 4, 3.5, 12, 0.7, 'ship');
    this.poi('ship', '難破船', new Vec3(ship.x, ship.y + 4, ship.z), '⚓', false);
    // ---- 隠し島 ----
    const hid = this.g(-560, -480);
    this.place(hid.x, hid.y - 0.3, hid.z, 0.8, (b) => P.rockArch(b, 18, 14, 3, rng, '#c2a178'));
    for (let i = 0; i < 6; i++) { const a = i; const x = hid.x + Math.cos(a) * 22, z = hid.z + Math.sin(a) * 22; this.place(x, this.heightAt(x, z) - 0.3, z, 0, (b) => P.palmTree(b, 9, 1, rng), 1, true); }
    this.hiddenZone('hidden_isle', '幻の隠し島', hid.clone().add(new Vec3(0, 10, 0)), 50);
    this.poi('hidden_isle', '幻の隠し島', hid.clone().add(new Vec3(0, 8, 0)), '❓', false);
    this.charger(hid.x + 12, hid.y + 0.1, hid.z + 14);
    // ---- 迷子の観光客・気球 ----
    this.addPerson('tourist', this.g(-245, 40), '#ff9800');
    const bm = new MeshBuilder(); P.balloon(bm, '#ff6f61', '#ffd23f');
    this.addMover('balloon', bm, new Vec3(80, 60, 60), 120, 90, 0.05, 6, false);
    const birds = birdMesh('#ffffff');
    this.addMover('gull', birds, new Vec3(150, 30, 250), 60, 40, 0.18, 4);
    // ---- 装飾（ヤシ・岩） ----
    this.scatter(rng, 260, [-420, 460, -420, 340], (x, z, h) => {
      if (h < 1.8 || h > 60) return false;
      if (Math.hypot(x - 180, z - 150) < 50 || Math.hypot(x + 120, z + 60) < 50 || Math.hypot(x, z - 290) < 14) return false;
      if (rng.chance(0.75)) { const s = rng.range(0.8, 1.3); this.place(x, h - 0.3, z, 0, (b) => P.palmTree(b, 9 * s, rng.range(0.5, 1.6), rng), 1, true); w.addCyl(x, h - 1, z, 0.5, 9 * s, 'tree'); }
      else this.place(x, h - 0.2, z, 0, (b) => P.rock(b, rng.range(0.8, 2), rng, '#b9a587'));
    });
    // ---- コイン ----
    this.coinLine(this.g(0, 280, 4), this.g(0, 200, 6), 6);
    this.coinRing(new Vec3(vil.x, vil.y + 12, vil.z), 22, 8);
    this.coinLine(new Vec3(lh.x - 40, 8, lh.z + 60), new Vec3(lh.x - 10, lh.y + 20, lh.z + 10), 6);
    this.coinRing(new Vec3(ruins.x, ruins.y + 16, ruins.z), 32, 10);
    this.coinLine(new Vec3(cave.x, cave.y + 3, cave.z + 26), this.caveInside.clone(), 6);
    this.coinLine(this.g(100, 50, 20), this.g(240, -40, 30), 8);
    this.coinRing(new Vec3(peak.x, peak.y + 20, peak.z), 16, 10);
    this.coinLine(new Vec3(-300, 6, 200), new Vec3(-380, 6, 250), 6);
    this.coinRing(new Vec3(fall.x, fall.y + 14, fall.z - 2), 8, 8);
    // ---- 空から見える地上絵（ドローンの形。地上からは白い線にしか見えない） ----
    {
      const gx = 20, gz = 100;
      const geo = this.poi('geoglyph', '空から見える地上絵', this.g(gx, gz, 30), '✏');
      const chalk = '#f6eedb';
      const b = this.at(gx, gz);
      b.color(chalk);
      // 地形に沿った白い帯（3m ごとに分割して地面の起伏に合わせる）
      const strip = (x0: number, z0: number, x1: number, z1: number, wd: number) => {
        const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 3));
        const nx = -(z1 - z0) / L * wd / 2, nz = (x1 - x0) / L * wd / 2;
        for (let i = 0; i < n; i++) {
          const ax = gx + x0 + (x1 - x0) * i / n, az = gz + z0 + (z1 - z0) * i / n, bx = gx + x0 + (x1 - x0) * (i + 1) / n, bz = gz + z0 + (z1 - z0) * (i + 1) / n;
          const y = (x: number, z: number) => Math.max(this.heightAt(x, z), this.world.groundHeight(x, z)) + 0.18;
          const p0 = [ax + nx, y(ax + nx, az + nz), az + nz], p1 = [ax - nx, y(ax - nx, az - nz), az - nz], p2 = [bx - nx, y(bx - nx, bz - nz), bz - nz], p3 = [bx + nx, y(bx + nx, bz + nz), bz + nz];
          b.tri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
          b.tri(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
          b.tri(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p1[0], p1[1], p1[2]);
          b.tri(p0[0], p0[1], p0[2], p3[0], p3[1], p3[2], p2[0], p2[1], p2[2]);
        }
      };
      const circle = (cx: number, cz: number, r: number, wd: number, seg = 28) => { for (let i = 0; i < seg; i++) { const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2; strip(cx + Math.cos(a0) * r, cz + Math.sin(a0) * r, cx + Math.cos(a1) * r, cz + Math.sin(a1) * r, wd); } };
      // 胴体（角の丸い四角）・4 本のアーム・4 つのプロペラの輪・機首の矢印
      strip(-9, -9, 9, -9, 2.2); strip(9, -9, 9, 9, 2.2); strip(9, 9, -9, 9, 2.2); strip(-9, 9, -9, -9, 2.2);
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { strip(sx * 9, sz * 9, sx * 22, sz * 22, 2.2); circle(sx * 30, sz * 30, 11, 1.8); circle(sx * 30, sz * 30, 3, 1.6, 12); }
      strip(0, -14, -6, -24, 2); strip(0, -14, 6, -24, 2); strip(-6, -24, 6, -24, 2);
      circle(0, 0, 4, 1.6, 14);
      this.coinRing(new Vec3(gx, geo.y + 25, gz), 24, 10);
    }
    // ---- 海のアスレチック（浮き島・輪くぐり・すべり台） ----
    {
      const ax = -170, az = 440;
      this.poi('athletic', '海のアスレチック', new Vec3(ax, 4, az), '🛟');
      const cols = ['#ff6f61', '#ffd23f', '#43c59e', '#3fa9f5', '#b48cff', '#ff9ec7'];
      const pts: Vec3[] = [];
      for (let i = 0; i < 7; i++) {
        const x = ax + (i - 3) * 16, z = az + Math.sin(i * 1.3) * 14;
        pts.push(new Vec3(x, 0, z));
        // 浮き島（ふちが白いマット）
        this.place(x, 0, z, i * 0.4, (b) => {
          b.color(cols[i % cols.length]).push().translate(0, -0.3, 0).boxBase(6, 1.1, 6).pop();
          b.color('#ffffff').push().translate(0, 0.8, 0).boxBase(6.3, 0.15, 6.3).pop();
          b.color(cols[(i + 2) % cols.length]).push().translate(0, 0.95, 0).boxBase(5, 0.05, 5).pop();
        });
        this.world.addBox(x, 0.3, z, 3.1, 0.65, 3.1, i * 0.4);
        // 浮き島の間に輪（くぐれる。輪そのものは浮き輪のような柔らかい素材という設定で当たり判定なし）
        if (i < 6) {
          const hx = x + 8, hz = az + Math.sin((i + 0.5) * 1.3) * 14, hy = 3.5 + (i % 3) * 1.8;
          this.place(hx, hy, hz, Math.PI / 2 + 0.25, (b) => { b.color(cols[(i + 3) % cols.length]).torus(2.6, 0.32, 20, 6); b.color('#ffffff').push().translate(0, -hy / 2 - 1.3, 0).box(0.25, hy - 1.2, 0.25).pop(); });
        }
      }
      // 端のすべり台つきタワー
      this.place(ax + 64, 0, az + 6, -0.3, (b) => {
        b.color('#3fa9f5').push().translate(0, -0.4, 0).boxBase(8, 9, 8).pop();
        b.color('#ffd23f').push().translate(0, 8.6, 0).boxBase(9, 0.5, 9).pop();
        b.color('#ff6f61').push().translate(0, 9.1, 0).cylinder(5.5, 0.1, 3, 4).pop();
        b.color('#43c59e').push().translate(-8, 4.2, 0).rotateZ(0.62).box(15, 0.4, 3.4).pop();
      });
      this.world.addBox(ax + 64, 4.2, az + 6, 4, 4.6, 4, -0.3);
      // ブイのライン
      for (let k = 0; k < 16; k++) this.place(ax - 70 + k * 10, 0, az + 30, 0, (b) => b.color(k % 2 ? '#ffffff' : '#ff6f61').push().translate(0, 0.2, 0).sphere(0.7, 7, 5).pop());
      this.coinLine(new Vec3(ax - 40, 5, az), new Vec3(ax + 50, 5, az + 4), 8);
    }
    // ---- 宝箱 ----
    this.chest('i_beach', this.g(-110, 300, 0.2), 'ビーチの西のはし、岩のかげ');
    this.chest('i_cave', this.caveInside.clone().add(new Vec3(0, -2.6, -2)), 'ひみつの洞窟のいちばん奥');
    this.chest('i_deck', new Vec3(peak.x + 2.5, peak.y + 9.3, peak.z + 2.5), '山頂の展望台の上');
    this.chest('i_ship', this.g(-385, 268, 3.6), '難破船の甲板');
    this.chest('i_light', this.g(lh.x + 10, lh.z - 14, 0.2), '灯台の裏側');
    this.chest('i_hidden', this.g(hid.x - 6, hid.z, 0.2), '幻の隠し島の岩のアーチの下');
    this.chest('i_ruins', new Vec3(ruins.x, ruins.y + 13.2, ruins.z), '遺跡の屋根の上');
    this.chest('i_fall', this.g(fall.x + 14, fall.z + 4, 0.2), '滝つぼのそば');
    // ミニマップ
    this.mapShapes.push({ type: 'circle', x: 0, z: -10, r: 380, color: '#69c063' });
    this.mapShapes.push({ type: 'circle', x: -560, z: -480, r: 40, color: '#69c063' });
    this.mapShapes.push({ type: 'circle', x: 0, z: -280, r: 70, color: '#8fae6c' });
    void beach; void hb; void forest;
  }
  pillarTops: Vec3[] = [];
  caveInside = new Vec3();
}
