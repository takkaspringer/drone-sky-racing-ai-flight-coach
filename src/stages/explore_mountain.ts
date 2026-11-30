// =============================================================
//  explore_mountain.ts — 散策ステージ3「ミスティック・マウンテン」
//   山岳地帯・森林・湖・渓谷・山小屋・雪山・雲海・風力発電所・古い神殿・洞窟・秘密の研究施設
// =============================================================
import { ExploreStage, deerMesh, birdMesh } from '../explore/ExploreStage';
import { ENV } from './env';
import { Vec3, Quat, fbm2, RNG, smoothstep, mat4 } from '../engine/math';
import { MeshBuilder, mixColor } from '../engine/geometry';
import * as P from '../world/props';

export class MysticMountain extends ExploreStage {
  id = 'mountain'; name = 'ミスティック・マウンテン';
  description = '雄大な山々と湖。捜索・救助シミュレーションや難しい飛行に挑戦しよう。';
  constructor() {
    super();
    this.size = 1600; this.terrainRes = 200; this.meadowClusters = 1000; this.ambience = 'forest';
    this.env = ENV.mountain();
    this.env.water = { level: 30, deep: [0.08, 0.3, 0.45], shallow: [0.25, 0.55, 0.62], wave: 0.15 };
    this.world.waterLevel = 30;
  }
  heightAt(x: number, z: number) {
    const n = fbm2(x * 0.003 + 3, z * 0.003 + 8, 5);
    const ridge = 1 - Math.abs(fbm2(x * 0.005 + 1, z * 0.005, 3) * 2 - 1);
    let h = 40 + n * 120 + ridge * 50;
    // 中央の湖
    const dl = Math.hypot(x / 1.3, z);
    h = h * smoothstep(110, 260, dl) + (1 - smoothstep(110, 260, dl)) * (22 + fbm2(x * 0.02, z * 0.02, 2) * 4);
    // 湖の中島
    h = Math.max(h, 36 * (1 - smoothstep(8, 22, Math.hypot(x + 40, z - 20))));
    // 北の雪山
    h += 230 * Math.exp(-((x) ** 2 / (2 * 150 ** 2) + (z + 520) ** 2 / (2 * 120 ** 2)));
    // 東の渓谷（深く削る）
    const cz = Math.sin(x * 0.01) * 20;
    if (x > 200 && x < 560) h = Math.min(h, 35 + Math.abs(z - cz) * 1.6 + 10);
    // 南の森（なだらか）
    if (z > 260) h = h * 0.6 + 25;
    // 平らにする場所: 山小屋・神殿・研究所
    for (const [px, pz, r, ph] of [[-220, 220, 40, 60], [220, -320, 45, 120], [470, 360, 35, 62], [-420, -120, 70, 110]]) {
      const d = Math.hypot(x - px, z - pz);
      if (d < r * 1.6) h = h + (ph - h) * (1 - smoothstep(r, r * 1.6, d));
    }
    return h;
  }
  terrainColor(x: number, z: number, h: number, slope: number): [number, number, number] {
    const n = fbm2(x * 0.03, z * 0.03, 2);
    if (h < 31) return mixColor('#c9b98f', '#a89a74', n);
    if (h > 190) return mixColor('#f4f8fb', '#e3eaf1', n);
    if (slope > 1.0) return mixColor('#8b7f74', '#6f655c', n);
    if (h > 150) return mixColor('#9aa38a', '#eef3f7', smoothstep(150, 190, h));
    if (slope > 0.75) return mixColor('#8d8a73', '#6f8f4e', n);
    return mixColor('#79a95a', '#5b8a43', n * 0.8 + smoothstep(40, 140, h) * 0.3);
  }

  protected buildScene() {
    const rng = new RNG(2468);
    const w = this.world;
    w.boundsRadius = 760; w.ceiling = 420; // 山頂（約350m）より上まで飛べるように
    w.gustStrength = 1.2;
    // ---- 湖畔（スタート） ----
    const shore = this.g(0, 136);
    this.poi('lakeside', '湖畔のキャンプ場', shore.clone(), '⛺');
    this.charger(shore.x, shore.y + 0.1, shore.z);
    this.spawn.set(shore.x, shore.y + 0.8, shore.z); this.spawnYaw = 0;
    for (let i = 0; i < 4; i++) this.place(shore.x - 20 + i * 12, this.heightAt(shore.x - 20 + i * 12, shore.z + 14), shore.z + 14, 0, (b) => P.tent(b, rng.pick(['#ff7043', '#42a5f5', '#66bb6a', '#ffca28'])));
    this.place(shore.x + 12, shore.y, shore.z - 22, 0, (b) => P.pier(b, 26, 3));
    // 湖と中島
    this.poi('lake', '鏡の湖', new Vec3(0, 36, -20), '💧');
    const isle = this.g(-40, 20);
    this.place(isle.x, isle.y - 0.3, isle.z, 0, (b) => { P.pineTree(b, 12, rng); b.push().translate(4, 0, 3); P.rock(b, 2, rng); b.pop(); });
    w.addCyl(isle.x, isle.y, isle.z, 0.8, 12, 'tree');
    this.poi('isle', '湖の小島', isle.clone().add(new Vec3(0, 3, 0)), '🏝', false);
    // ---- 山小屋 ----
    const hut = this.g(-220, 220);
    this.place(hut.x, hut.y - 0.2, hut.z, 0.5, (b) => P.cabin(b, 9, 7, 3.6));
    w.addBox(hut.x, hut.y + 3, hut.z, 5, 4.5, 4.2, 0.5, 'hut');
    this.poi('hut', '森の山小屋', hut.clone().add(new Vec3(0, 6, 0)), '🛖');
    this.charger(hut.x + 14, hut.y + 0.1, hut.z - 8);
    this.hutDrop = this.g(hut.x - 10, hut.z + 10, 0.3);
    // 崖の上の避難小屋（配達先）
    const cliffHut = this.g(-420, -120);
    this.place(cliffHut.x, cliffHut.y - 0.2, cliffHut.z, 0, (b) => P.cabin(b, 6, 5, 3));
    w.addBox(cliffHut.x, cliffHut.y + 2.5, cliffHut.z, 3.5, 3.5, 3, 0, 'hut');
    this.poi('cliffhut', '崖の上の避難小屋', cliffHut.clone().add(new Vec3(0, 5, 0)), '🏚');
    this.cliffDrop = this.g(cliffHut.x + 8, cliffHut.z + 6, 0.3);
    // 風力発電所（西の稜線）
    const turbines: Vec3[] = [];
    for (let i = 0; i < 5; i++) {
      const x = -420 + (i - 2) * 50, z = -120 + Math.sin(i) * 40 - 110;
      const h = this.heightAt(x, z);
      this.place(x, h - 1, z, 0, (b) => P.turbineTower(b, 44));
      w.addCyl(x, h - 1, z, 1.6, 44, 'turbine');
      const rb = new MeshBuilder(); P.turbineRotor(rb, 18);
      const hub = new Vec3(x, h + 43, z - 3.2);
      const sp = 0.5 + i * 0.05;
      this.addDynamic(rb, (t, _dt, m) => mat4.compose(m, hub, new Quat().setAxisAngle(0, 0, 1, t * sp + i)));
      turbines.push(new Vec3(x, h + 30, z));
    }
    this.turbines = turbines;
    this.poi('windfarm', '風の丘の発電所', turbines[2].clone(), '🌬');
    // ---- 古い神殿 ----
    const tem = this.g(220, -320);
    this.place(tem.x, tem.y - 0.3, tem.z, Math.PI, (b) => P.temple(b, 18, 12, rng));
    w.addBox(tem.x, tem.y + 6, tem.z, 10, 6.5, 7, 0, 'temple');
    this.poi('temple', '天空の神殿', new Vec3(tem.x, tem.y + 7, tem.z), '⛩');
    this.charger(tem.x - 26, tem.y + 0.1, tem.z + 16);
    // ---- 雪山の山頂 ----
    const peak = this.g(0, -520);
    this.place(peak.x, peak.y - 0.5, peak.z, 0, (b) => { b.color('#8d6e63').boxBase(10, 0.6, 10); P.flag(b, '#e53935', 6); b.push().translate(3, 0.6, 3); b.color('#fafafa').boxBase(1.6, 1.2, 1.6); b.pop(); });
    w.addBox(peak.x, peak.y, peak.z, 5, 0.4, 5, 0, 'summit');
    this.poi('summit', '白銀の山頂', new Vec3(peak.x, peak.y + 0.6, peak.z), '🏔');
    w.winds.push({ c: new Vec3(peak.x, peak.y - 40, peak.z), r: 90, h: 120, v: new Vec3(5, 0, 2), gust: true });
    // ---- 渓谷 ----
    const can = this.g(380, Math.sin(3.8) * 20);
    this.poi('canyon', '大渓谷', new Vec3(can.x, can.y + 20, can.z), '🏞');
    const bb = new MeshBuilder();
    bb.push().translate(380, this.heightAt(380, 80) + 2, Math.sin(3.8) * 20).rotateY(0);
    P.suspensionBridge(bb, 120, 3, 5);
    bb.pop();
    this.at(380, 0).merge(bb);
    const bridgeY = this.heightAt(380, 80) + 2;
    w.addBox(380, bridgeY - 3, Math.sin(3.8) * 20, 1.8, 2, 60, 0, 'bridge');
    this.bridgeUnder = new Vec3(380, Math.min(80, bridgeY - 25), Math.sin(3.8) * 20);
    this.poi('bridge', '谷の吊り橋', new Vec3(380, bridgeY, Math.sin(3.8) * 20), '🌉', false);
    // 遭難者（渓谷の底）
    this.addPerson('climber', this.g(470, Math.sin(4.7) * 20 + 6), '#ff5722');
    // ---- 洞窟 ----
    const cave = this.g(-300, -300);
    const cb = this.at(cave.x, cave.z);
    cb.push().translate(cave.x, cave.y - 1, cave.z);
    for (let i = 0; i < 12; i++) { const a = (i / 11) * Math.PI; cb.color(mixColor('#6f655c', '#4e463f', rng.next())).push().translate(Math.cos(a) * 9, Math.sin(a) * 8, 0).scale(4, 3.6, 30).sphere(1, 7, 4).pop(); }
    cb.color('#a4f4ff', 1); for (let i = 0; i < 6; i++) cb.push().translate(rng.range(-6, 6), rng.range(5, 7), rng.range(-20, 20)).scale(0.4, 1.2, 0.4).cylinder(1, 0, 1, 5).pop();
    cb.pop();
    w.addBox(cave.x, cave.y + 8, cave.z, 10, 1.6, 30, 0, 'cave');
    w.addBox(cave.x - 10.5, cave.y + 3, cave.z, 1.6, 7, 30, 0, 'cave');
    w.addBox(cave.x + 10.5, cave.y + 3, cave.z, 1.6, 7, 30, 0, 'cave');
    this.caveA = new Vec3(cave.x, cave.y + 3, cave.z + 34);
    this.caveB = new Vec3(cave.x, cave.y + 3, cave.z - 34);
    this.poi('cave', '水晶の洞窟', this.caveA.clone(), '🕳');
    // ---- 秘密の研究施設（隠し） ----
    const lab = this.g(470, 360);
    this.place(lab.x, lab.y - 0.2, lab.z, 0, (b) => {
      b.color('#cfd8dc').boxBase(22, 8, 16);
      b.color('#90a4ae').push().translate(0, 8, 0).cylinder(7, 7, 4, 16).pop();
      b.color('#b3e5fc', 0.5).push().translate(0, 12, 0).sphere(7, 12, 6).pop();
      b.color('#76ff03', 1).push().translate(0, 4, 8.02).box(6, 0.4, 0.05).pop();
      b.color('#455a64').push().translate(14, 0, 0).boxBase(4, 18, 4).pop();
      b.color('#ff1744', 1).push().translate(14, 18.3, 0).sphere(0.5, 6, 4).pop();
    });
    w.addBox(lab.x, lab.y + 4, lab.z, 11, 4, 8, 0, 'lab');
    w.addSphere(lab.x, lab.y + 12, lab.z, 7, 'lab');
    w.addBox(lab.x + 14, lab.y + 9, lab.z, 2, 9, 2, 0, 'lab');
    this.hiddenZone('secret_lab', '秘密の研究施設', new Vec3(lab.x, lab.y + 15, lab.z), 45);
    this.poi('lab', '秘密の研究施設', new Vec3(lab.x, lab.y + 10, lab.z), '❓', false);
    // ---- 古い祠（地図ナビ） ----
    const shrine = this.g(-120, 420);
    this.place(shrine.x, shrine.y - 0.2, shrine.z, 0, (b) => { b.color('#8d6e63').boxBase(2.4, 2, 2); b.color('#d84315').push().translate(0, 2, 0).cylinder(2, 0.01, 1.2, 4).pop(); b.color('#d84315').push().translate(0, 0, 4).boxBase(0.2, 3, 0.2).pop().push().translate(2.2, 0, 4).boxBase(0.2, 3, 0.2).pop().push().translate(1.1, 3, 4).box(3, 0.25, 0.3).pop(); });
    this.poi('shrine', '森の古い祠', shrine.clone().add(new Vec3(0, 2, 0)), '⛩', false);
    // ---- 雲海 ----
    const cloud = new MeshBuilder();
    for (let i = 0; i < 140; i++) {
      const x = rng.range(-500, 500), z = rng.range(-700, -260), y = rng.range(150, 168);
      if (this.heightAt(x, z) > y + 6) continue;
      cloud.color('#ffffff', 0.6).push().translate(x, y, z).scale(rng.range(18, 36), rng.range(3, 7), rng.range(18, 36)).sphere(1, 8, 5).pop();
    }
    this.addDynamic(cloud, (t, _dt, m) => mat4.compose(m, new Vec3(Math.sin(t * 0.04) * 8, 0, 0), new Quat()), { translucent: true, tint: [1, 1, 1, 0.55], emis: 0.7 });
    this.poi('clouds', '雲海', new Vec3(0, 165, -420), '☁');
    // ---- 動物 ----
    this.addMover('deer', deerMesh(), this.g(80, 320, 0), 40, 25, 0.12, 0);
    const deer = this.movers.deer; void deer;
    this.addMover('eagle', birdMesh('#5d4037'), new Vec3(150, 120, -120), 110, 80, 0.12, 8);
    // ---- 森・岩 ----
    this.scatter(rng, 900, [-760, 760, -760, 760], (x, z, h) => {
      if (h < 32 || h > 175) return false;
      const e = 0.6; const sl = Math.abs(this.heightAt(x + e, z) - h) / e;
      if (sl > 0.9) return false;
      for (const p of [hut, tem, lab, cliffHut, shore, cave]) if (Math.hypot(x - p.x, z - p.z) < 22) return false;
      const s = rng.range(0.8, 1.5);
      this.place(x, h - 0.4, z, rng.range(0, 6), (b) => P.pineTree(b, 11 * s, rng, h > 140), 1, true);
      w.addCyl(x, h - 1, z, 1.4 * s, 10 * s, 'tree');
    });
    this.scatter(rng, 200, [-700, 700, -700, 700], (x, z, h) => { if (h < 31) return false; this.place(x, h - 0.5, z, 0, (b) => P.rock(b, rng.range(1, 3), rng, '#8a8478')); });
    // ---- コイン ----
    this.coinRing(new Vec3(0, 40, -20), 90, 16);
    this.coinLine(new Vec3(260, 70, 0), new Vec3(520, 60, 20), 10);
    this.coinLine(this.caveA.clone(), this.caveB.clone(), 8);
    this.coinRing(new Vec3(peak.x, peak.y + 15, peak.z), 20, 10);
    for (const t of turbines) this.coins.push(t.clone().add(new Vec3(0, 18, 6)));
    this.coinRing(new Vec3(tem.x, tem.y + 18, tem.z), 24, 8);
    this.coinLine(new Vec3(-200, 80, 150), new Vec3(-20, 50, 230), 8);
    // ---- 渓谷の滝（崖の斜面を流れ落ちる） ----
    {
      const fx = 470, cz0 = Math.sin(fx * 0.01) * 20;
      const top = this.heightAt(fx, cz0 + 34), bottom = 45;
      this.poi('mfall', '渓谷のしぶき滝', new Vec3(fx, (top + bottom) / 2, cz0 + 18), '💦');
      const b = this.at(fx, cz0 + 20);
      // 斜面に沿った水の帯（上から下へ 2m ごと）。白い筋を混ぜる
      for (let z = cz0 + 34; z > cz0 + 3; z -= 2) {
        const y1 = this.heightAt(fx, z) + 0.5, y2 = this.heightAt(fx, z - 2) + 0.5;
        for (let k = -3; k < 3; k++) {
          // 縦の白い筋（列ごとに色を変え、下ほど白く泡立つ）
          const foam = Math.max(0, 1 - (z - cz0 - 3) / 12);
          b.color(mixColor([0, 3, 5].includes(k + 3) ? '#e9f7ff' : k % 2 ? '#9bd8f5' : '#7cc8ef', '#ffffff', foam * 0.8), 0.15);
          const xa = fx + k * 2, xb = xa + 2;
          b.tri(xa, y1, z, xb, y1, z, xb, y2, z - 2); b.tri(xa, y1, z, xb, y2, z - 2, xa, y2, z - 2);
          b.tri(xa, y1, z, xb, y2, z - 2, xb, y1, z); b.tri(xa, y1, z, xa, y2, z - 2, xb, y2, z - 2);
        }
      }
      // 上の流れ込みと滝つぼの岩
      b.color('#8fd3f4', 0.1).push().translate(fx, top + 0.4, cz0 + 50).box(10, 0.3, 32).pop();
      const rr = new RNG(77);
      for (let i = 0; i < 8; i++) { b.push().translate(fx + rr.range(-12, 12), bottom, cz0 + rr.range(-4, 8)); P.rock(b, rr.range(2, 4), rr, '#7d7468'); b.pop(); }
      this.fxPoints.push({ pos: new Vec3(fx, bottom + 1, cz0 + 4), kind: 'mist' });
    }
    // ---- 登山鉄道（湖の東から神殿の下まで。坂に沿ってレールと橋脚、小さな赤い列車が往復） ----
    {
      const A = new Vec3(175, 0, 70), B = new Vec3(212, 0, -268);
      const n = 60, pts: Vec3[] = [];
      const ha = this.heightAt(A.x, A.z) + 1.2, hb = this.heightAt(B.x, B.z) + 1.2;
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
        // なめらかな勾配（地形より低くならない）
        pts.push(new Vec3(x, Math.max(this.heightAt(x, z) + 1.2, ha + (hb - ha) * t), z));
      }
      for (let i = 1; i < pts.length - 1; i++) pts[i].y = Math.max(pts[i].y, (pts[i - 1].y + pts[i + 1].y) / 2);
      this.poi('railway', 'やまびこ登山鉄道', pts[Math.floor(n / 2)].clone().add(new Vec3(0, 4, 0)), '🚞');
      for (let i = 0; i < n; i++) {
        const a = pts[i], c = pts[i + 1], len = a.dist(c), yaw = Math.atan2(-(c.z - a.z), c.x - a.x), pitch = Math.atan2(c.y - a.y, Math.hypot(c.x - a.x, c.z - a.z));
        this.place((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, yaw, (b) => {
          b.rotateZ(pitch);
          b.color('#6d4c41').box(len + 0.1, 0.25, 2.6);
          b.color('#9e9e9e').push().translate(0, 0.2, 0.7).box(len + 0.1, 0.12, 0.12).pop().push().translate(0, 0.2, -0.7).box(len + 0.1, 0.12, 0.12).pop();
        });
        const gh = this.heightAt(a.x, a.z);
        if (a.y - gh > 2.5 && i % 2 === 0) { this.place(a.x, gh - 0.3, a.z, yaw, (b) => b.color('#8d6e63').boxBase(0.8, a.y - gh, 2.2)); this.world.addBox(a.x, (gh + a.y) / 2, a.z, 0.4, (a.y - gh) / 2, 1.1, yaw, 'rail'); }
      }
      // 両端の駅
      for (const e of [pts[0], pts[n]]) this.place(e.x, e.y - 1.2, e.z, 0, (b) => { b.color('#fff3e0').boxBase(8, 0.6, 6); b.color('#c62828').push().translate(0, 4, 0).cylinder(5.5, 0.2, 2.2, 4).pop(); for (const sx of [-3, 3]) for (const sz of [-2.5, 2.5]) b.color('#6d4c41').push().translate(sx, 0, sz).boxBase(0.4, 4, 0.4).pop(); });
      const tb = new MeshBuilder();
      tb.color('#e53935').push().translate(0, 1.5, 0).box(7, 2.4, 2.4).pop();
      tb.color('#ffe082').push().translate(0, 2.9, 0).box(7.2, 0.3, 2.5).pop();
      tb.color('#b3e5fc', 0.25).push().translate(0, 1.9, 1.22).box(5.6, 0.9, 0.05).pop().push().translate(0, 1.9, -1.22).box(5.6, 0.9, 0.05).pop();
      tb.color('#263238').push().translate(0, 0.3, 0).box(6, 0.4, 2).pop();
      const tcol = this.world.addDynamic({ kind: 'box', c: new Vec3(), h: new Vec3(3.6, 1.5, 1.3), q: new Quat(), tag: 'rail' });
      const tmv = { id: 'mtrain', pos: new Vec3(), vel: new Vec3() };
      this.movers.mtrain = tmv;
      const segL = pts.map((p2, i) => (i ? p2.dist(pts[i - 1]) : 0)); const total = segL.reduce((x, y) => x + y, 0);
      const q1 = new Quat(), q2 = new Quat(), pos = new Vec3();
      this.addDynamic(tb, (t, _dt, m) => {
        const sp = 6, ph = (t * sp) % (2 * total + 20);
        let d = ph < total + 10 ? Math.min(total, ph) : Math.max(0, total - (ph - total - 10));
        let i = 1; while (i < pts.length - 1 && d > segL[i]) { d -= segL[i]; i++; }
        const a = pts[i - 1], c = pts[i], k = Math.min(1, d / segL[i]);
        pos.copy(a).lerpTo(c, k);
        const yaw = Math.atan2(-(c.z - a.z), c.x - a.x), pitch = Math.atan2(c.y - a.y, Math.hypot(c.x - a.x, c.z - a.z));
        q1.setYawPitchRoll(yaw, 0, 0); q2.setAxisAngle(0, 0, 1, pitch); q1.multiply(q2);
        mat4.compose(m, pos, q1);
        tmv.pos.copy(pos); tcol.c.set(pos.x, pos.y + 1.5, pos.z); tcol.q!.copy(q1); tcol.qi!.copy(q1).invert();
      });
    }
    // ---- 宝箱 ----
    this.chest('m_isle', this.g(-37, 24, 0.2), '湖の小島');
    this.chest('m_cave', this.g(cave.x, cave.z, 0.3), '水晶の洞窟のまんなか');
    this.chest('m_summit', new Vec3(peak.x - 3, peak.y + 0.6, peak.z - 3), '雪山の山頂');
    this.chest('m_temple', new Vec3(tem.x, tem.y + 13.4, tem.z), '神殿の屋根の上');
    this.chest('m_canyon', this.g(300, Math.sin(3) * 20, 0.2), '渓谷の底');
    this.chest('m_lab', this.g(lab.x - 16, lab.z + 12, 0.2), '秘密の研究施設のうら');
    this.chest('m_shrine', shrine.clone().add(new Vec3(3, 0.2, 0)), '森の古い祠のとなり');
    this.chest('m_turbine', new Vec3(turbines[4].x, turbines[4].y - 30 + this.heightAt(turbines[4].x, turbines[4].z) * 0 + 0.3, turbines[4].z + 4), '風力発電所のいちばん西の足もと');
    // ミニマップ
    this.mapShapes.push({ type: 'circle', x: 0, z: -10, r: 200, color: '#4f87b8' });
    this.mapShapes.push({ type: 'circle', x: 0, z: -520, r: 140, color: '#eef3f7' });
  }
  turbines: Vec3[] = [];
  caveA = new Vec3();
  caveB = new Vec3();
  bridgeUnder = new Vec3();
  hutDrop = new Vec3();
  cliffDrop = new Vec3();
}
