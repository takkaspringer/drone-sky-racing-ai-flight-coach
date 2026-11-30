// =============================================================
//  explore_town.ts — 散策ステージ2「スカイタウン」
//   広大な街・公園・駅・ショッピングエリア・ビル街・住宅街・河川・橋・工事現場・スタジアム・屋上ヘリポート
//   ※ 架空の「安全管理された飛行シミュレーション環境」として設定
// =============================================================
import { ExploreStage } from '../explore/ExploreStage';
import { ENV } from './env';
import { Vec3, Quat, fbm2, RNG, smoothstep, mat4 } from '../engine/math';
import { MeshBuilder, mixColor } from '../engine/geometry';
import * as P from '../world/props';
import { makeSignCanvas } from '../world/Stage';

export class SkyTown extends ExploreStage {
  id = 'town'; name = 'スカイタウン';
  description = '架空の安全管理された飛行シミュレーション都市。配達・点検・空撮に挑戦しよう。';
  constructor() {
    super();
    this.size = 1400; this.terrainRes = 140; this.meadowClusters = 500; this.ambience = 'city';
    this.env = ENV.park();
    this.env.water = { level: -3, deep: [0.12, 0.38, 0.55], shallow: [0.3, 0.6, 0.7], wave: 0.2 };
    this.world.waterLevel = -3;
  }
  heightAt(x: number, z: number) {
    // 東西に流れる川
    const river = Math.abs(z - Math.sin(x * 0.004) * 30) < 26 ? -7 : 0;
    const bank = smoothstep(26, 34, Math.abs(z - Math.sin(x * 0.004) * 30));
    let h = river < 0 ? -7 : bank * 0.6;
    // 公園の丘
    h += 10 * Math.exp(-((x - 230) ** 2 + (z + 230) ** 2) / (2 * 50 ** 2));
    // 郊外の丘陵
    const d = Math.max(Math.abs(x), Math.abs(z));
    h += smoothstep(480, 640, d) * (20 + fbm2(x * 0.01, z * 0.01, 3) * 40);
    return h;
  }
  riverZ(x: number) { return Math.sin(x * 0.004) * 30; }
  terrainColor(x: number, z: number, h: number): [number, number, number] {
    if (h < -2) return [0.45, 0.42, 0.35];
    const dp = Math.hypot(x - 230, z + 230);
    if (dp < 120) return mixColor('#79c96a', '#62b35a', fbm2(x * 0.05, z * 0.05, 2));
    if (Math.abs(z - this.riverZ(x)) < 40) return mixColor('#88b86a', '#6fa85a', fbm2(x * 0.05, z * 0.05, 2));
    const street = (((x % 80) + 80) % 80) < 12 || (((z % 80) + 80) % 80) < 12;
    if (Math.max(Math.abs(x), Math.abs(z)) > 480) return mixColor('#7fb069', '#5e8f45', fbm2(x * 0.02, z * 0.02, 2));
    return street ? [0.36, 0.37, 0.42] : mixColor('#b9ab95', '#a7997f', fbm2(x * 0.1, z * 0.1, 2) * 0.7);
  }

  protected buildScene() {
    const rng = new RNG(777);
    const w = this.world;
    w.boundsRadius = 700; w.ceiling = 180;
    const rz = (x: number) => this.riverZ(x);
    const inRiver = (x: number, z: number, m = 40) => Math.abs(z - rz(x)) < m;
    const reserved: [number, number, number][] = []; // x, z, r
    const free = (x: number, z: number, r: number) => !inRiver(x, z, 40 + r) && reserved.every(([a, b, c]) => Math.hypot(x - a, z - b) > c + r);
    // ---- 時計台の広場（スタート） ----
    const plaza = this.poi('clock', '時計台広場', this.g(0, -110), '🕰');
    reserved.push([0, -110, 40]);
    this.place(plaza.x, 0, plaza.z, 0, (b) => {
      // 石畳の広場（同心円の模様）
      const rings = ['#d9b99b', '#c48f6a', '#e6cfae', '#b5795a', '#e8d6bb', '#c9a27e'];
      for (let i = 0; i < rings.length; i++) b.color(rings[i]).push().translate(0, 0.02 * i, 0).cylinder(26 - i * 4, 26 - i * 4, 0.2, 32).pop();
      // 花壇：レンガの縁取り＋植え込み＋季節の花（色違い）
      const prng = new RNG(808);
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * Math.PI * 2 + 0.2;
        b.push().translate(Math.cos(a) * 19, 0, Math.sin(a) * 19);
        b.color('#a1675a').cylinder(2.6, 2.6, 0.7, 14);
        b.color('#f0e2cf').push().translate(0, 0.7, 0).cylinder(2.75, 2.75, 0.12, 14).pop();
        b.color('#5a3f2e').push().translate(0, 0.72, 0).cylinder(2.35, 2.35, 0.08, 14).pop();
        b.push().translate(0, 0.7, 0); P.bush(b, 1.5, prng, '#4f9e4a'); b.pop();
        const fc = ['#ff6f91', '#ffd23f', '#ffffff', '#ff9671', '#b48cff'][k % 5];
        for (let f = 0; f < 14; f++) { const fa = f * 2.4, fr = 1.4 + (f % 3) * 0.3; b.push().translate(Math.cos(fa) * fr, 0.75, Math.sin(fa) * fr).scale(1.3); P.flower(b, prng, fc); b.pop(); }
        b.pop();
      }
      // ベンチと街灯（花壇の間）
      for (let k = 0; k < 8; k++) {
        const a = (k + 0.5) / 8 * Math.PI * 2 + 0.2;
        b.push().translate(Math.cos(a) * 21, 0.2, Math.sin(a) * 21).rotateY(-a + Math.PI / 2); P.bench(b); b.pop();
        if (k % 2 === 0) { b.push().translate(Math.cos(a) * 24.5, 0.2, Math.sin(a) * 24.5); P.streetLight(b); b.pop(); }
      }
      // 時計台：レンガ色の塔・白い縁取り・四面の時計・青い屋根
      b.color('#c0634a').push().translate(0, 0.3, 0).boxBase(6, 24, 6).pop();
      b.color('#f5ede4');
      for (const y of [0.3, 8, 16, 23.4]) b.push().translate(0, y, 0).boxBase(6.6, 0.6, 6.6).pop();
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.push().translate(sx * 2.9, 0.3, sz * 2.9).boxBase(0.6, 24, 0.6).pop();
      b.color('#fff3e0').push().translate(0, 24, 0).boxBase(7, 6, 7).pop();
      b.color('#ffffff', 0.4); for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) b.push().rotateY(r).translate(0, 27, 3.55).cylinderZ(2.2, 0.1, 16).pop();
      b.color('#263238'); for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { b.push().rotateY(r).translate(0, 27.5, 3.68).box(0.18, 1.3, 0.05).pop(); b.push().rotateY(r).translate(0.45, 27, 3.68).box(1.0, 0.16, 0.05).pop(); }
      b.color('#2f6fd6').push().translate(0, 30, 0).cylinder(5.2, 0.01, 6, 4).pop();
      b.color('#ffd23f', 1).push().translate(0, 36.2, 0).sphere(0.5, 6, 4).pop();
    });
    w.addBox(plaza.x, 15, plaza.z, 3.6, 15, 3.6, 0, 'clock');
    // 花壇・街灯の当たり判定
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2 + 0.2; w.addCyl(plaza.x + Math.cos(a) * 19, 0, plaza.z + Math.sin(a) * 19, 2.6, 2.2);
      const a2 = (k + 0.5) / 8 * Math.PI * 2 + 0.2; if (k % 2 === 0) w.addCyl(plaza.x + Math.cos(a2) * 24.5, 0, plaza.z + Math.sin(a2) * 24.5, 0.25, 6.2);
    }
    this.landmarks.find((l) => l.id === 'clock')!.pos = new Vec3(plaza.x, 27, plaza.z);
    this.pois.clock.pos = new Vec3(plaza.x, 27, plaza.z);
    // スタート地点：時計台が正面に見える位置と向き
    this.charger(31, 0.25, -110);
    this.spawn.set(31, 0.8, -110); this.spawnYaw = Math.PI / 2 + 0.12;
    // ---- 駅と線路 ----
    const stx = -220, stz = -170;
    reserved.push([stx, stz, 60]);
    this.place(stx, 0, stz, 0, (b) => {
      b.color('#eceff1').boxBase(80, 1.2, 10);
      b.color('#90a4ae').push().translate(0, 1.2, 0).boxBase(80, 0.2, 10).pop();
      b.color('#b0bec5'); for (let x = -36; x <= 36; x += 12) b.push().translate(x, 1.2, 0).cylinder(0.25, 0.25, 5, 6).pop();
      b.color('#1e88e5').push().translate(0, 6.2, 0).box(82, 0.4, 12).pop();
      b.color('#fafafa').push().translate(0, 0, -16).boxBase(30, 10, 12).pop();
      b.color('#1e88e5').push().translate(0, 10, -16).boxBase(32, 1.2, 14).pop();
    });
    w.addBox(stx, 6.2, stz, 41, 0.3, 6, 0, 'station');
    w.addBox(stx, 5, stz - 16, 15, 5, 6, 0, 'station');
    this.addSign(makeSignCanvas(['スカイタウン駅', 'SKY TOWN STA.'], '#1e88e5', '#ffffff', 512, 160), 14, 4.4, new Vec3(stx, 8, stz - 9.8), 0);
    this.poi('station', 'スカイタウン駅', new Vec3(stx, 8, stz), '🚉');
    // 線路と電車（東西に往復）
    const railZ = stz + 8;
    this.place(0, 0, railZ, 0, (b) => { b.color('#6d6d6d').push().translate(0, 0.1, 0).box(1200, 0.2, 4).pop(); b.color('#9e9e9e').push().translate(0, 0.25, -0.8).box(1200, 0.1, 0.15).pop().push().translate(0, 0.25, 0.8).box(1200, 0.1, 0.15).pop(); });
    const tb = new MeshBuilder();
    for (let k = 0; k < 4; k++) {
      tb.push().translate(k * 15.5 - 23, 0, 0);
      tb.color('#f5f5f5').push().translate(0, 2.1, 0).box(15, 3.4, 3.2).pop();
      tb.color('#43a047').push().translate(0, 1.0, 0).box(15.05, 0.8, 3.25).pop();
      tb.color('#90caf9', 0.25).push().translate(0, 2.6, 1.62).box(13, 1.0, 0.05).pop().push().translate(0, 2.6, -1.62).box(13, 1.0, 0.05).pop();
      tb.pop();
    }
    const trainCol = w.addDynamic({ kind: 'box', c: new Vec3(), h: new Vec3(31, 2.2, 1.7), q: new Quat(), tag: 'train' });
    const tmv = { id: 'train', pos: new Vec3(), vel: new Vec3() };
    this.movers.train = tmv;
    this.addDynamic(tb, (t, _dt, m) => {
      const L = 1100, sp = 11, ph = (t * sp) % (2 * L); // 初心者スタイル（約13m/s）でも並走できる速さ
      const x = ph < L ? -550 + ph : 550 - (ph - L);
      tmv.vel.set(ph < L ? sp : -sp, 0, 0);
      tmv.pos.set(x, 2.2, railZ);
      mat4.compose(m, new Vec3(x, 0.3, railZ), new Quat());
      trainCol.c.set(x, 2.4, railZ);
    });
    // ---- 川と橋 ----
    const bridges: Vec3[] = [];
    for (const bx of [-320, -120, 80, 280]) {
      const z = rz(bx);
      this.place(bx, 0, z, 0, (b) => {
        b.color('#b0bec5').push().translate(0, 1.0, 0).box(16, 1.2, 72).pop();
        b.color('#eceff1').push().translate(7.6, 2.1, 0).box(0.3, 1.0, 72).pop().push().translate(-7.6, 2.1, 0).box(0.3, 1.0, 72).pop();
        b.color('#90a4ae'); for (const zz of [-18, 18]) b.push().translate(0, -7, zz).boxBase(12, 8, 2).pop();
      });
      w.addBox(bx, 1.4, z, 8, 1, 36, 0, 'bridge');
      for (const zz of [-18, 18]) w.addBox(bx, -3, z + zz, 6, 4, 1, 0, 'pier');
      bridges.push(new Vec3(bx, -2.2, z));
    }
    this.bridgeUnders = bridges;
    this.poi('river', 'ゆうやけ川', new Vec3(-100, 4, rz(-100)), '🌊');
    // 川のボート
    const boat = new MeshBuilder(); P.boat(boat, '#ff7043', 8);
    const bmv = { id: 'boat', pos: new Vec3(), vel: new Vec3() };
    this.movers.boat = bmv;
    this.addDynamic(boat, (t, _dt, m) => {
      const L = 900, sp = 6, ph = (t * sp) % (2 * L);
      const x = ph < L ? -450 + ph : 450 - (ph - L);
      const z = rz(x);
      bmv.pos.set(x, -2.5, z); bmv.vel.set(ph < L ? sp : -sp, 0, 0);
      mat4.compose(m, new Vec3(x, -3.2, z), new Quat().setAxisAngle(0, 1, 0, ph < L ? -Math.PI / 2 : Math.PI / 2));
    });
    // ---- 公園 ----
    const park = this.poi('park', 'そよかぜ公園', this.g(230, -230), '🌳');
    reserved.push([230, -230, 115]);
    this.place(park.x, this.heightAt(park.x, park.z), park.z, 0, (b) => {
      b.color('#90caf9', 0.2).cylinder(9, 9, 0.4, 20);
      b.color('#eceff1').push().translate(0, 0, 0).cylinder(10, 10, 0.3, 20, false).pop();
      b.color('#cfd8dc').push().translate(0, 0.4, 0).cylinder(1.2, 0.8, 2.4, 10).pop();
      b.color('#b3e5fc', 0.6).push().translate(0, 2.8, 0).sphere(1.4, 8, 6).pop();
    });
    this.fountain = new Vec3(park.x, this.heightAt(park.x, park.z) + 4, park.z);
    this.fxPoints.push({ pos: this.fountain.clone(), kind: 'fountain' });
    this.scatter(rng, 90, [130, 330, -330, -130], (x, z, h) => {
      if (Math.hypot(x - park.x, z - park.z) < 16 || Math.hypot(x - park.x, z - park.z) > 105) return false;
      const s = rng.range(0.8, 1.3);
      this.place(x, h - 0.2, z, 0, (b) => P.roundTree(b, 9 * s, rng), 1, true);
      w.addCyl(x, h, z, 0.6, 6 * s, 'tree'); w.addSphere(x, h + 6 * s, z, 3 * s, 'tree');
    });
    for (let i = 0; i < 8; i++) { const a = i * 0.785; this.place(park.x + Math.cos(a) * 18, this.heightAt(park.x, park.z), park.z + Math.sin(a) * 18, -a, (b) => P.bench(b)); }
    this.addDog('dog', this.g(park.x + 60, park.z + 45));
    // ---- ショッピングエリア ----
    const shop = this.poi('shopping', 'にぎわい商店街', this.g(0, -260), '🛍');
    reserved.push([0, -260, 60]);
    for (let i = 0; i < 10; i++) {
      for (const side of [-1, 1]) {
        const x = -54 + i * 12, z = -260 + side * 14;
        const hgt = rng.range(7, 13);
        const col = rng.pick(['#ffe0b2', '#f8bbd0', '#c8e6c9', '#bbdefb', '#fff9c4', '#d1c4e9']);
        this.place(x, 0, z, side > 0 ? Math.PI : 0, (b) => { b.color(col).boxBase(11, hgt, 10); b.color(rng.pick(['#ff6f61', '#3fa9f5', '#43c59e', '#ffd23f'])); for (let k = 0; k < 4; k++) b.push().translate(-4.1 + k * 2.75, 3.4, -5.6).rotateX(-0.3).box(2.75, 0.12, 2).pop(); b.color('#90caf9', 0.25).push().translate(0, 1.6, -5.02).box(9, 2.6, 0.05).pop(); });
        w.addBox(x, hgt / 2, z, 5.6, hgt / 2, 5.1, 0, 'shop');
      }
    }
    this.addSign(makeSignCanvas(['にぎわい商店街'], '#ff6f61', '#ffffff', 512, 100, { border: '#ffffff' }), 16, 3.2, new Vec3(0, 10, -229), Math.PI);
    this.deliveryShop = this.g(-6, -248, 1);
    this.addPerson('shopkeeper', this.g(-8, -246), '#43c59e');
    // ---- ビル街（オフィス） ----
    const office = this.poi('office', 'スカイビジネス街', this.g(-250, 200), '🏢');
    const rooftops: Vec3[] = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const x = -340 + i * 60, z = 120 + j * 55;
      if (!free(x, z, 22)) continue;
      const hgt = rng.range(40, 110);
      const col = rng.pick(['#90a4ae', '#b0bec5', '#78909c', '#cfd8dc', '#a1b5c6']);
      this.place(x, 0, z, 0, (b) => P.building(b, 26, 26, hgt, col, rng, 0));
      w.addBox(x, hgt / 2, z, 13.2, hgt / 2 + 0.3, 13.2, 0, 'building');
      if ((i + j) % 3 === 0) { this.place(x, hgt + 0.6, z, 0, (b) => P.helipad(b, 5)); rooftops.push(new Vec3(x, hgt + 0.95, z)); }
      if ((i * j) % 4 === 1) this.charger(x, hgt + 0.6, z), rooftops.push(new Vec3(x, hgt + 0.95, z));
      reserved.push([x, z, 18]);
    }
    this.rooftops = rooftops;
    const tall = rooftops.reduce((a, b) => (b.y > a.y ? b : a), rooftops[0] || new Vec3(-250, 60, 200));
    this.poi('heliport', '屋上ヘリポート', tall, '🚁');
    // アンテナ塔
    const ant = this.g(-380, 60);
    this.place(ant.x, ant.y, ant.z, 0, (b) => P.antennaTower(b, 60));
    w.addCyl(ant.x, ant.y, ant.z, 2.5, 60, 'antenna');
    this.poi('antenna', '電波塔', new Vec3(ant.x, ant.y + 40, ant.z), '📡');
    // ---- 住宅街 ----
    const res = this.poi('residential', 'ひだまり住宅街', this.g(250, 250), '🏡');
    const houses: Vec3[] = [];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) {
      const x = 160 + i * 34 + rng.range(-3, 3), z = 170 + j * 34 + rng.range(-3, 3);
      if (!free(x, z, 10)) continue;
      const yaw = rng.pick([0, Math.PI]);
      this.place(x, this.heightAt(x, z), z, yaw, (b) => P.house(b, 9, 8, 5, rng.pick(['#fff3e0', '#e3f2fd', '#fce4ec', '#f1f8e9', '#fffde7']), rng.pick(['#e57373', '#5c6bc0', '#8d6e63', '#26a69a', '#ffb74d'])));
      w.addBox(x, 3.5, z, 5.2, 4.5, 4.8, yaw, 'house');
      this.place(x + 8, this.heightAt(x + 8, z), z, 0, (b) => P.roundTree(b, 6, rng), 1, true);
      houses.push(new Vec3(x, 9.5, z));
    }
    this.houses = houses;
    // ---- 工事現場 ----
    const con = this.poi('construction', '工事現場', this.g(20, 230), '🏗');
    reserved.push([20, 230, 50]);
    this.place(con.x, 0, con.z, 0, (b) => {
      b.color('#d7ccc8').boxBase(60, 0.2, 50);
      b.color('#90a4ae');
      for (let x = -12; x <= 12; x += 6) for (let z = -9; z <= 9; z += 6) b.push().translate(x, 0, z).boxBase(0.5, 30, 0.5).pop();
      for (let y = 6; y <= 30; y += 6) b.push().translate(0, y, 0).boxBase(25, 0.4, 19).pop();
      b.color('#ff9800'); for (let x = -28; x <= 28; x += 4) b.push().translate(x, 0, 24).boxBase(0.2, 2, 0.2).pop();
      b.push().translate(0, 1.5, 24).box(56, 0.3, 0.1).pop();
    });
    for (let x = -12; x <= 12; x += 6) for (let z = -9; z <= 9; z += 6) w.addCyl(con.x + x, 0, con.z + z, 0.4, 30, 'frame');
    for (let y = 6; y <= 30; y += 6) w.addBox(con.x, y + 0.2, con.z, 12.5, 0.2, 9.5, 0, 'frame');
    const cr = this.g(con.x - 22, con.z - 14);
    this.place(cr.x, cr.y, cr.z, 0.4, (b) => P.crane(b, 46));
    w.addBox(cr.x, 23, cr.z, 1.4, 23, 1.4, 0.4, 'crane');
    this.poi('crane', 'タワークレーン', new Vec3(cr.x, cr.y + 40, cr.z), '🏗', false);
    this.craneBase = new Vec3(cr.x, cr.y, cr.z);
    // ---- スタジアム ----
    const sta = this.poi('stadium', 'スカイスタジアム', this.g(400, -40), '🏟');
    reserved.push([400, -40, 75]);
    this.place(sta.x, 0, sta.z, 0, (b) => P.stadium(b, 60, 45, rng, '#1e88e5'));
    for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; w.addBox(sta.x + Math.cos(a) * 64, 4.5, sta.z + Math.sin(a) * 49, 4.5, 4.5, 7, -a, 'stand'); }
    this.pois.stadium.pos = new Vec3(sta.x, 6, sta.z);
    this.landmarks.find((l) => l.id === 'stadium')!.pos = this.pois.stadium.pos;
    // ---- その他の街並み ----
    for (let x = -460; x <= 460; x += 80) for (let z = -460; z <= 460; z += 80) {
      for (const [ox, oz] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) {
        const bx = x + 40 + ox, bz = z + 40 + oz;
        if (!free(bx, bz, 15)) continue;
        if (Math.max(Math.abs(bx), Math.abs(bz)) > 470) continue;
        const hgt = rng.range(10, 34);
        const col = rng.pick(['#eceff1', '#d7ccc8', '#cfd8dc', '#ffe0b2', '#dcedc8', '#c5cae9']);
        this.place(bx, 0, bz, 0, (b) => P.building(b, 22, 22, hgt, col, rng, 0));
        w.addBox(bx, hgt / 2, bz, 11.2, hgt / 2 + 0.3, 11.2, 0, 'building');
      }
    }
    // 街路樹と街灯・車
    for (let x = -440; x <= 440; x += 40) for (const z of [-200, 120, 280, -340]) {
      if (!free(x + 6, z, 2)) continue;
      this.place(x + 6, 0, z + 7, 0, (b) => P.streetLight(b));
    }
    for (let i = 0; i < 20; i++) {
      const lane = rng.pick([-160, -80, 80, 160, 240, 320, -240, -320]) + 3;
      const cb = new MeshBuilder(); P.car(cb, rng.pick(['#e53935', '#1e88e5', '#fdd835', '#eeeeee', '#43a047', '#212121']));
      const off = rng.range(0, 900), dir = i % 2 ? 1 : -1, sp = rng.range(7, 12), alongX = i % 3 === 0;
      this.addDynamic(cb, (t, _dt, m) => {
        const u = ((off + t * sp * dir) % 900 + 900) % 900 - 450;
        let px = alongX ? u : lane, pz = alongX ? lane : u;
        if (inRiver(px, pz, 30)) { px = alongX ? u : lane; pz = alongX ? lane + 200 : u; }
        mat4.compose(m, new Vec3(px, 0, pz), new Quat().setAxisAngle(0, 1, 0, alongX ? (dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (dir > 0 ? Math.PI : 0)));
      });
    }
    // 郊外の木
    this.scatter(rng, 160, [-650, 650, -650, 650], (x, z, h) => {
      if (Math.max(Math.abs(x), Math.abs(z)) < 490) return false;
      this.place(x, h - 0.3, z, 0, (b) => P.pineTree(b, rng.range(9, 14), rng), 1, true);
    });
    // 秘密基地（ビルの谷間の隠しエリア）
    const hid = this.g(-470, -420);
    this.place(hid.x, hid.y, hid.z, 0, (b) => { b.color('#455a64').boxBase(14, 5, 10); b.color('#26c6da', 1).push().translate(0, 5, 0).rotateX(Math.PI / 2).torus(4, 0.3, 20, 4).pop(); b.color('#ffd23f').push().translate(0, 2, 5.02).box(4, 3, 0.05).pop(); });
    w.addBox(hid.x, hid.y + 2.5, hid.z, 7, 2.5, 5, 0, 'base');
    this.hiddenZone('secret_base', 'ドローン秘密基地', new Vec3(hid.x, hid.y + 8, hid.z), 30);
    this.poi('secret_base', 'ドローン秘密基地', new Vec3(hid.x, hid.y + 8, hid.z), '❓', false);
    // ---- コイン ----
    this.coinRing(new Vec3(plaza.x, 34, plaza.z), 14, 10);
    for (const b of bridges) this.coins.push(b.clone().add(new Vec3(0, 0.8, 0)));
    this.coinLine(new Vec3(-60, 30, -255), new Vec3(60, 30, -255), 8);
    this.coinRing(new Vec3(sta.x, 22, sta.z), 30, 12);
    this.coinLine(new Vec3(con.x - 10, 8, con.z), new Vec3(con.x + 10, 26, con.z), 6);
    this.coinRing(new Vec3(park.x, this.heightAt(park.x, park.z) + 10, park.z), 24, 10);
    this.coinLine(new Vec3(-340, 70, 120), new Vec3(-160, 70, 285), 10);
    // ---- 川沿いのモノレール（高架を往復。車両には当たり判定あり） ----
    {
      const mz = (x: number) => rz(x) + 32, MY = 15;
      const X0 = -440, X1 = 440;
      this.poi('monorail', 'リバーサイド・モノレール', new Vec3(0, MY + 3, mz(0)), '🚝');
      for (let x = X0; x < X1; x += 10) {
        const x2 = x + 10, z1 = mz(x), z2 = mz(x2), len = Math.hypot(10, z2 - z1), yaw = Math.atan2(-(z2 - z1), 10);
        this.place((x + x2) / 2, MY, (z1 + z2) / 2, yaw, (b) => { b.color('#e8edf2').box(len + 0.2, 1.4, 1.6); b.color('#3fa9f5').push().translate(0, -0.55, 0).box(len + 0.2, 0.3, 1.7).pop(); });
        this.world.addBox((x + x2) / 2, MY, (z1 + z2) / 2, len / 2 + 0.1, 0.7, 0.8, yaw, 'monorail');
        if (Math.round(x) % 40 === 0) {
          this.place(x, 0, z1, 0, (b) => { b.color('#cfd8dc').cylinder(0.9, 0.7, MY - 0.7, 10); b.color('#b0bec5').push().translate(0, MY - 1.4, 0).box(2.6, 0.8, 2.2).pop(); });
          this.world.addCyl(x, 0, z1, 0.9, MY - 0.7, 'monorail');
        }
      }
      // 終点の小さな駅
      for (const ex of [X0, X1]) this.place(ex, 0, mz(ex), 0, (b) => { b.color('#fafafa').push().translate(0, MY - 2, 0).boxBase(18, 0.6, 10).pop(); b.color('#3fa9f5').push().translate(0, MY + 4, 0).boxBase(20, 0.5, 11).pop(); for (const sx of [-8, 8]) for (const sz of [-4, 4]) b.color('#cfd8dc').push().translate(sx, 0, sz).boxBase(0.6, MY + 4, 0.6).pop(); });
      const mb = new MeshBuilder();
      for (let k = 0; k < 3; k++) {
        mb.push().translate(k * 9.4 - 9.4, 0, 0);
        mb.color('#ffffff').push().translate(0, 1.9, 0).box(9, 2.6, 2.6).pop();
        mb.color('#ff6f61').push().translate(0, 0.9, 0).box(9.05, 0.6, 2.65).pop();
        mb.color('#90caf9', 0.25).push().translate(0, 2.3, 1.32).box(7.6, 0.9, 0.05).pop().push().translate(0, 2.3, -1.32).box(7.6, 0.9, 0.05).pop();
        if (k !== 1) mb.color('#263238').push().translate(k === 0 ? -4.4 : 4.4, 2.3, 0).box(0.3, 1.0, 2.2).pop();
        mb.pop();
      }
      const monoCol = this.world.addDynamic({ kind: 'box', c: new Vec3(), h: new Vec3(14.2, 1.4, 1.35), q: new Quat(), tag: 'monorail' });
      const mmv = { id: 'monorail', pos: new Vec3(), vel: new Vec3() };
      this.movers.monorail = mmv;
      const tq = new Quat(), tp = new Vec3();
      this.addDynamic(mb, (t, _dt, m) => {
        const L = X1 - X0 - 30, sp = 9, ph = (t * sp + 200) % (2 * L);
        const x = ph < L ? X0 + 15 + ph : X1 - 15 - (ph - L), dir = ph < L ? 1 : -1;
        const z = mz(x), dz = (mz(x + dir) - z) * dir;
        const yaw = Math.atan2(-dz, dir);
        tq.setYawPitchRoll(yaw, 0, 0);
        tp.set(x, MY + 0.7, z);
        mat4.compose(m, tp, tq);
        mmv.vel.set(dir * sp, 0, dz * sp); mmv.pos.set(x, MY + 2, z);
        monoCol.c.set(x, MY + 2.1, z); monoCol.q!.copy(tq); monoCol.qi!.copy(tq).invert();
      });
    }
    // ---- 港の工場（えんとつから煙） ----
    {
      const fx = -480, fz = 300;
      this.poi('factory', 'みなと工場', new Vec3(fx, 22, fz), '🏭');
      this.place(fx, 0, fz, 0, (b) => {
        b.color('#b0bec5').push().translate(0, 0, 0).boxBase(46, 12, 30).pop();
        // のこぎり屋根
        for (let i = 0; i < 5; i++) { b.color('#78909c').push().translate(-18 + i * 9, 12, 0).rotateZ(0.5).box(10, 0.5, 30).pop(); b.color('#cfe8ff', 0.15).push().translate(-14 + i * 9, 13.6, 0).box(0.3, 3, 29).pop(); }
        b.color('#eceff1').push().translate(0, 0, 18).boxBase(30, 8, 6).pop();
        for (const [cx, cz, h] of [[-12, -8, 34], [6, -8, 40]]) {
          b.color('#d84315').push().translate(cx, 12, cz).cylinder(2.2, 1.6, h - 12, 12).pop();
          for (let k = 0; k < 3; k++) b.color(k % 2 ? '#ffffff' : '#d84315').push().translate(cx, h - 6 + k * 2, cz).cylinder(1.75, 1.7, 2, 12).pop();
        }
        b.color('#ffd23f').push().translate(-20, 0, 18).boxBase(4, 3, 4).pop();
      });
      this.world.addBox(fx, 6, fz, 23, 7.5, 15, 0, 'building');
      this.world.addCyl(fx - 12, 12, fz - 8, 2.2, 22, 'building');
      this.world.addCyl(fx + 6, 12, fz - 8, 2.2, 28, 'building');
      this.fxPoints.push({ pos: new Vec3(fx - 12, 35, fz - 8), kind: 'smoke' });
      this.fxPoints.push({ pos: new Vec3(fx + 6, 41, fz - 8), kind: 'smoke' });
      this.addSign(makeSignCanvas(['みなと工場', 'MINATO WORKS'], '#455a64', '#ffffff', 512, 160), 16, 5, new Vec3(fx, 6, fz + 21.2), 0);
    }
    // ---- 屋上庭園のあるビル ----
    {
      const gx = -478, gz = -200, H = 28;
      this.poi('rooftop', '屋上庭園', new Vec3(gx, H + 2, gz), '🌿');
      const rng2 = new RNG(4321);
      this.place(gx, 0, gz, 0, (b) => {
        P.building(b, 26, 22, H, '#f3e5d0', rng2);
        b.color('#8d6e63').push().translate(0, H, 0).boxBase(25, 0.5, 21).pop();
        b.color('#7cb342').push().translate(0, H + 0.5, 0).boxBase(23, 0.2, 19).pop();
        // 小道と池
        b.color('#e0cfb1').push().translate(0, H + 0.72, 0).box(3, 0.05, 19).pop();
        b.color('#4fc3f7').push().translate(6, H + 0.72, 4).cylinder(3, 3, 0.06, 16).pop();
        for (let i = 0; i < 6; i++) { b.push().translate(-7 + (i % 3) * 3.5, H + 0.7, -6 + Math.floor(i / 3) * 10); P.roundTree(b, 4 + (i % 2), rng2, '#5dbb63'); b.pop(); }
        for (let i = 0; i < 24; i++) { b.push().translate(rng2.range(-10, 10), H + 0.7, rng2.range(-8, 8)).scale(1.3); P.flower(b, rng2, ['#ff8fb8', '#ffd23f', '#ffffff', '#b48cff'][i % 4]); b.pop(); }
        b.push().translate(-5, H + 0.7, 7); P.bench(b); b.pop();
        b.color('#ffffff').push().translate(0, H + 0.5, 10.4).box(25, 1.2, 0.15).pop().push().translate(0, H + 0.5, -10.4).box(25, 1.2, 0.15).pop();
      });
      this.world.addBox(gx, H / 2, gz, 13, H / 2 + 0.6, 11, 0, 'building');
      this.charger(gx + 8, H + 0.8, gz - 6);
    }
    // ---- 宝箱 ----
    this.chest('t_clock', new Vec3(plaza.x + 2.6, 30.3, plaza.z + 2.6), '時計台の屋根の近く');
    this.chest('t_bridge', this.bridgeUnders[1].clone().add(new Vec3(0, 0, 10)), '2番目の橋の下');
    this.chest('t_crane', new Vec3(cr.x, cr.y + 47, cr.z), 'タワークレーンのてっぺん');
    this.chest('t_park', this.g(park.x - 70, park.z + 30, 0.2), '公園の森の奥');
    this.chest('t_stadium', this.g(sta.x, sta.z, 0.2), 'スタジアムのグラウンド中央');
    this.chest('t_roof', tall.clone().add(new Vec3(3, 0, 3)), 'いちばん高いビルの屋上');
    this.chest('t_secret', this.g(hid.x + 10, hid.z + 9, 0.2), 'ドローン秘密基地のそば');
    this.chest('t_station', new Vec3(stx + 30, 6.6, stz), '駅のホームの屋根の上');
    // ミニマップ
    for (let x = -460; x <= 460; x += 80) for (let z = -460; z <= 460; z += 80) this.mapShapes.push({ type: 'rect', x: x + 40, z: z + 40, w: 66, d: 66, color: '#c9c3b8' });
    this.mapShapes.push({ type: 'circle', x: 230, z: -230, r: 110, color: '#79c96a' });
    this.mapShapes.push({ type: 'rect', x: 0, z: 0, w: 1100, d: 56, color: '#4f87b8' });
    void shop; void res; void office;
  }
  bridgeUnders: Vec3[] = [];
  rooftops: Vec3[] = [];
  houses: Vec3[] = [];
  fountain = new Vec3();
  deliveryShop = new Vec3();
  craneBase = new Vec3();
}
