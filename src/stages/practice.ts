// =============================================================
//  practice.ts — 練習ステージ 3種
//   1. 屋内ドローン練習場（体育館型・ネット・床マーキング）
//   2. 屋外の芝生広場（公園・パイロン・ヘリパッド）
//   3. 本格的な障害物コース（ポール・ゲート・トンネル・ネット）
// =============================================================
import { Stage } from '../world/Stage';
import { ENV } from './env';
import { Vec3, fbm2, RNG } from '../engine/math';
import { mixColor } from '../engine/geometry';
import * as P from '../world/props';

export class IndoorArena extends Stage {
  id = 'indoor'; name = '屋内ドローン練習場';
  W = 64; D = 44; H = 16;
  constructor() { super(); this.size = 240; this.terrainRes = 24; this.ambience = 'indoor'; this.env = ENV.indoor(); this.spawn.set(0, 0.6, 12); this.spawnYaw = 0; }
  heightAt() { return 0; }
  terrainColor(): [number, number, number] { return [0.45, 0.47, 0.5]; }
  protected buildScene() {
    const { W, D, H } = this;
    const w = this.world;
    w.boundsRadius = 200;
    w.ceiling = H - 1;
    const b = this.at(0, 0);
    // 床（木目のコート）
    for (let i = 0; i < 16; i++) b.color(i % 2 ? '#d8a865' : '#cf9d5a').push().translate(-W / 2 + (i + 0.5) * (W / 16), 0.02, 0).box(W / 16, 0.04, D).pop();
    // コートライン
    b.color('#ffffff');
    b.push().translate(0, 0.05, 0).box(W - 4, 0.01, 0.15).pop();
    b.push().translate(0, 0.05, D / 2 - 2).box(W - 4, 0.01, 0.15).pop();
    b.push().translate(0, 0.05, -D / 2 + 2).box(W - 4, 0.01, 0.15).pop();
    b.push().translate(W / 2 - 2, 0.05, 0).box(0.15, 0.01, D - 4).pop();
    b.push().translate(-W / 2 + 2, 0.05, 0).box(0.15, 0.01, D - 4).pop();
    b.color('#2f80ed').push().translate(0, 0.05, 0).torus(6, 0.08, 32, 3).pop();
    // 離着陸パッド
    P.helipad(b.push().translate(0, 0, 12), 2.2); b.pop();
    P.helipad(b.push().translate(0, 0, -12), 2.2); b.pop();
    // 壁
    const wall = '#e7ebf0', trim = '#2f80ed';
    b.color(wall);
    b.push().translate(0, H / 2, -D / 2 - 0.5).box(W + 2, H, 1).pop();
    b.push().translate(0, H / 2, D / 2 + 0.5).box(W + 2, H, 1).pop();
    b.push().translate(-W / 2 - 0.5, H / 2, 0).box(1, H, D).pop();
    b.push().translate(W / 2 + 0.5, H / 2, 0).box(1, H, D).pop();
    b.color(trim);
    for (const z of [-D / 2 + 0.02, D / 2 - 0.02]) b.push().translate(0, 1.2, z).box(W, 2.4, 0.06).pop();
    for (const x of [-W / 2 + 0.02, W / 2 - 0.02]) b.push().translate(x, 1.2, 0).box(0.06, 2.4, D).pop();
    // 天井と照明
    b.color('#b8c0cc').push().translate(0, H + 0.5, 0).box(W + 2, 1, D + 2).pop();
    for (let x = -24; x <= 24; x += 12) for (let z = -14; z <= 14; z += 14) {
      b.color('#fffbe8', 1).push().translate(x, H - 0.3, z).box(4, 0.2, 1.2).pop();
      b.color('#6b7280').push().translate(x, H - 0.1, z).box(4.4, 0.2, 1.6).pop();
    }
    // 鉄骨梁
    b.color('#8a94a6');
    for (let x = -W / 2 + 4; x < W / 2; x += 8) b.push().translate(x, H - 1, 0).box(0.4, 0.8, D).pop();
    // 防護ネット（ネット＝半透明に見えるように細い格子）
    b.color('#2d3748');
    for (let x = -W / 2 + 3; x <= W / 2 - 3; x += 1.5) b.push().translate(x, H / 2, -D / 2 + 3).box(0.04, H - 2, 0.04).pop();
    for (let y = 1; y < H - 1; y += 1.5) b.push().translate(0, y, -D / 2 + 3).box(W - 6, 0.04, 0.04).pop();
    // 観覧スペース・ベンチ・ロッカー
    for (let x = -24; x <= 24; x += 4) { b.push().translate(x, 0, D / 2 - 2).rotateY(Math.PI); P.bench(b); b.pop(); }
    b.color('#4a90d9');
    for (let i = 0; i < 6; i++) b.push().translate(-W / 2 + 1.2, 1, -10 + i * 1.1).box(0.8, 2, 1).pop();
    // スコアボード
    b.color('#1a202c').push().translate(0, H - 4, -D / 2 + 0.1).box(10, 4, 0.2).pop();
    b.color('#48bb78', 1).push().translate(0, H - 4, -D / 2 + 0.25).box(9, 0.3, 0.05).pop();
    // 窓（光）
    b.color('#cfe8ff', 0.6);
    for (let x = -24; x <= 24; x += 8) { b.push().translate(x, H - 3, D / 2 + 0.02).box(5, 2.2, 0.05).pop(); }
    // 当たり判定（壁・天井）
    w.addBox(0, H / 2, -D / 2 - 0.5, W / 2 + 1, H, 0.5, 0, 'wall');
    w.addBox(0, H / 2, D / 2 + 0.5, W / 2 + 1, H, 0.5, 0, 'wall');
    w.addBox(-W / 2 - 0.5, H / 2, 0, 0.5, H, D / 2, 0, 'wall');
    w.addBox(W / 2 + 0.5, H / 2, 0, 0.5, H, D / 2, 0, 'wall');
    w.addBox(0, H / 2, -D / 2 + 3, W / 2, H / 2, 0.05, 0, 'net');
    this.landmarks.push({ id: 'board', name: 'スコアボード', pos: new Vec3(0, H - 4, -D / 2) });
  }
}

export class LawnPark extends Stage {
  id = 'lawn'; name = '屋外の芝生広場';
  constructor() { super(); this.size = 700; this.terrainRes = 90; this.ambience = 'park'; this.env = ENV.park(); this.spawn.set(0, 0.6, 20); }
  heightAt(x: number, z: number) {
    const d = Math.hypot(x, z);
    const hills = fbm2(x * 0.006 + 3, z * 0.006 + 7, 3) * 26 - 8;
    return d < 110 ? 0 : Math.max(0, hills) * Math.min(1, (d - 110) / 120);
  }
  terrainColor(x: number, z: number, h: number, slope: number): [number, number, number] {
    const stripe = Math.floor((x + 400) / 8) % 2 === 0 && Math.hypot(x, z) < 100;
    const g = stripe ? '#7cc86a' : '#6fbd5e';
    if (slope > 0.6) return mixColor('#8a9a5b', '#7a7a6a', 0.5);
    return mixColor(g, '#4f9a4a', Math.min(1, h / 20) * 0.5 + fbm2(x * 0.05, z * 0.05, 2) * 0.15);
  }
  protected buildScene() {
    const rng = new RNG(77);
    const w = this.world;
    w.boundsRadius = 300; w.ceiling = 150;
    // 操縦者エリア
    const b = this.at(0, 0);
    b.color('#d9c9a3').push().translate(0, 0.02, 30).box(14, 0.04, 6).pop();
    P.helipad(b.push().translate(0, 0, 20), 3); b.pop();
    P.helipad(b.push().translate(-25, 0, -15), 3); b.pop();
    P.helipad(b.push().translate(25, 0, -15), 3); b.pop();
    // 練習エリアの白線
    b.color('#ffffff');
    for (const [x, z, sx, sz] of [[0, -40, 80, 0.2], [0, 40, 80, 0.2], [-40, 0, 0.2, 80], [40, 0, 0.2, 80]]) b.push().translate(x, 0.03, z).box(sx, 0.01, sz).pop();
    // 柵とテント
    for (let i = -3; i <= 3; i++) { b.push().translate(i * 6, 0, 34); P.fence(b, 6); b.pop(); }
    this.place(-12, 0, 38, 0, (bb) => P.tent(bb, '#ff6f61'));
    this.place(12, 0, 38, 0, (bb) => P.tent(bb, '#3fa9f5'));
    this.place(0, 0, 40, 0, (bb) => P.marketStall(bb, '#ffd23f', '#ffffff'));
    for (let i = 0; i < 4; i++) this.place(-30 + i * 20, 0, 34, Math.PI, (bb) => P.bench(bb));
    // 吹き流し（風向き表示）
    this.place(45, 0, 30, 0, (bb) => { bb.color('#cfd8dc').cylinder(0.1, 0.1, 6, 5); bb.color('#ff6d00').push().translate(0, 5.6, 0).rotateZ(-Math.PI / 2).cylinder(0.4, 0.15, 2.4, 8, false).pop(); });
    // 周囲の木
    for (let i = 0; i < 160; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(115, 290);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const s = rng.range(0.8, 1.4);
      if (rng.chance(0.6)) this.placeOnGround(x, z, rng.range(0, 6), (bb) => P.roundTree(bb, 9 * s, rng), 1, 0.3, true);
      else this.placeOnGround(x, z, rng.range(0, 6), (bb) => P.pineTree(bb, 12 * s, rng), 1, 0.3, true);
      w.addCyl(x, this.heightAt(x, z), z, 0.6 * s, 6 * s, 'tree');
      w.addSphere(x, this.heightAt(x, z) + 6 * s, z, 3 * s, 'tree');
    }
    for (let i = 0; i < 60; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(60, 110);
      this.placeOnGround(Math.cos(a) * r, Math.sin(a) * r, 0, (bb) => P.bush(bb, rng.range(0.8, 1.5), rng), 1, 0.2);
    }
    for (let i = 0; i < 200; i++) {
      const x = rng.range(-200, 200), z = rng.range(-200, 200);
      if (Math.hypot(x, z) < 45) continue;
      this.placeOnGround(x, z, 0, (bb) => P.grassTuft(bb, rng), rng.range(0.8, 1.6), 0.05);
    }
    // 遠景の家並み
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2, r = 310;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      this.placeOnGround(x, z, -a + Math.PI / 2, (bb) => P.house(bb, 8, 7, 5, rng.pick(['#fff3e0', '#e3f2fd', '#fce4ec', '#f1f8e9']), rng.pick(['#e57373', '#5c6bc0', '#8d6e63', '#26a69a'])), 1.2);
    }
    this.landmarks.push({ id: 'windsock', name: '吹き流し', pos: new Vec3(45, 5, 30) });
  }
}

export class ObstacleField extends Stage {
  id = 'obstacle'; name = '本格障害物コース';
  constructor() { super(); this.size = 600; this.terrainRes = 70; this.ambience = 'park'; this.env = ENV.sunset(); this.env.water = undefined; this.spawn.set(0, 0.6, 60); }
  heightAt(x: number, z: number) {
    const d = Math.max(Math.abs(x) - 90, Math.abs(z) - 90, 0);
    return d > 0 ? Math.min(30, d * 0.25 + fbm2(x * 0.02, z * 0.02, 2) * d * 0.15) : 0;
  }
  terrainColor(x: number, z: number, h: number): [number, number, number] {
    if (Math.abs(x) < 85 && Math.abs(z) < 85) return mixColor('#b9c7a0', '#a7b98a', fbm2(x * 0.08, z * 0.08, 2));
    return mixColor('#8fb36a', '#6e8f55', Math.min(1, h / 25));
  }
  protected buildScene() {
    const rng = new RNG(9);
    const w = this.world;
    w.boundsRadius = 220; w.ceiling = 120;
    const b = this.at(0, 0);
    // フェンスで囲う
    for (let i = -8; i <= 8; i++) for (const [x, z, r] of [[i * 10, -88, 0], [i * 10, 88, 0], [-88, i * 10, Math.PI / 2], [88, i * 10, Math.PI / 2]] as [number, number, number][]) { b.push().translate(x, 0, z).rotateY(r); P.fence(b, 10, '#ffcc80'); b.pop(); }
    // 管制タワー
    this.place(-70, 0, 70, 0.6, (bb) => {
      bb.color('#eceff1').boxBase(5, 10, 5);
      bb.color('#90caf9', 0.3).push().translate(0, 10, 0).boxBase(6.5, 3, 6.5).pop();
      bb.color('#37474f').push().translate(0, 13, 0).boxBase(7, 0.5, 7).pop();
      bb.color('#ff3b30', 1).push().translate(0, 13.5, 0).cylinder(0.15, 0.15, 4, 4).pop();
    });
    w.addBox(-70, 6.5, 70, 3.5, 7, 3.5, 0.6, 'tower');
    P.helipad(b.push().translate(0, 0, 60), 3.5, true); b.pop();
    P.helipad(b.push().translate(0, 0, -60), 3.5, true); b.pop();
    // 観客席
    this.place(0, 0, 84, Math.PI, (bb) => P.grandstand(bb, 40, 5, rng, '#ff8f00'));
    // 外周の木
    for (let i = 0; i < 90; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(110, 200);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      this.placeOnGround(x, z, 0, (bb) => P.pineTree(bb, rng.range(9, 15), rng), 1, 0.3, true);
    }
    // 常設障害物（練習カリキュラムで使用）
    // スラローム用ポール列
    for (let i = 0; i < 6; i++) {
      const x = -50, z = 30 - i * 14;
      this.place(x, 0, z, 0, (bb) => { bb.color(i % 2 ? '#ff5252' : '#ffffff').cylinder(0.5, 0.5, 9, 10); bb.color('#ffd23f', 0.8).push().translate(0, 9, 0).sphere(0.8, 8, 6).pop(); });
      w.addCyl(x, 0, z, 0.6, 9.8, 'pole');
    }
    // トンネル（狭い通路）
    const tx = 40;
    for (let i = 0; i < 6; i++) {
      const z = 20 - i * 6;
      this.place(tx, 0, z, 0, (bb) => { bb.color(i % 2 ? '#26a69a' : '#4db6ac'); bb.push().translate(-3.2, 2.5, 0).box(0.6, 5, 5.6).pop(); bb.push().translate(3.2, 2.5, 0).box(0.6, 5, 5.6).pop(); bb.push().translate(0, 5.3, 0).box(7, 0.6, 5.6).pop(); });
    }
    w.addBox(tx - 3.2, 2.5, 5, 0.3, 2.5, 18, 0, 'tunnel');
    w.addBox(tx + 3.2, 2.5, 5, 0.3, 2.5, 18, 0, 'tunnel');
    w.addBox(tx, 5.3, 5, 3.5, 0.3, 18, 0, 'tunnel');
    // 吊り下げネットの壁（上をくぐる/下をくぐる）
    for (const [z, y] of [[-30, 3], [-45, 9]] as [number, number][]) {
      this.place(0, 0, z, 0, (bb) => {
        bb.color('#5d4037'); bb.push().translate(-14, 0, 0).cylinder(0.3, 0.3, 14, 6).pop(); bb.push().translate(14, 0, 0).cylinder(0.3, 0.3, 14, 6).pop();
        bb.color('#263238');
        const top = y > 5 ? 14 : y + 0.01, bot = y > 5 ? y : 0;
        for (let xx = -14; xx <= 14; xx += 1) bb.push().translate(xx, bot, 0).boxBase(0.05, top - bot, 0.05).pop();
        for (let yy = bot; yy <= top; yy += 1) bb.push().translate(0, yy, 0).box(28, 0.05, 0.05).pop();
      });
      if (y > 5) w.addBox(0, (y + 14) / 2, z, 14, (14 - y) / 2, 0.2, 0, 'net'); else w.addBox(0, y / 2, z, 14, y / 2, 0.2, 0, 'net');
    }
    // 大型ゲート（常設）
    for (const [x, z, yaw] of [[-20, -70, 0], [20, -70, 0]] as [number, number, number][]) {
      this.place(x, 0, z, yaw, (bb) => { bb.color('#ff7043').push().translate(0, 5, 0).frame(8, 6, 0.8, 0.8).pop(); bb.color('#ffffff').push().translate(-4.4, 0, 0).cylinder(0.3, 0.3, 2, 6).pop(); bb.push().translate(4.4, 0, 0).cylinder(0.3, 0.3, 2, 6).pop(); });
      w.addBox(x - 4.4, 5, z, 0.4, 3.8, 0.4, yaw, 'frame'); w.addBox(x + 4.4, 5, z, 0.4, 3.8, 0.4, yaw, 'frame');
      w.addBox(x, 8.4, z, 4.8, 0.4, 0.4, yaw, 'frame'); w.addBox(x, 1.6, z, 4.8, 0.4, 0.4, yaw, 'frame');
    }
    // 吹き流し
    this.place(60, 0, 60, 0, (bb) => { bb.color('#cfd8dc').cylinder(0.1, 0.1, 6, 5); bb.color('#ff6d00').push().translate(0, 5.6, 0).rotateZ(-Math.PI / 2).cylinder(0.4, 0.15, 2.4, 8, false).pop(); });
  }
}
