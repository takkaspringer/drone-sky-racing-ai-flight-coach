// =============================================================
//  props.ts — ステージ装飾オブジェクト（手続き生成・ローポリ）
//  すべて「地面 y=0 を基準、原点中心」で MeshBuilder に描き込む
// =============================================================
import { MeshBuilder, mixColor, shadeColor } from '../engine/geometry';
import { RNG } from '../engine/math';

type B = MeshBuilder;

export function palmTree(b: B, h: number, lean: number, rng: RNG) {
  const segs = 6;
  let x = 0, y = 0;
  const dir = rng.range(0, Math.PI * 2);
  b.push().rotateY(dir);
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const r = 0.32 - t * 0.12;
    const nx = lean * Math.pow((i + 1) / segs, 2) * h * 0.25;
    b.color(i % 2 ? '#a77b4f' : '#94693f');
    b.push().translate(x, y, 0).rotateZ(-Math.atan2(nx - x, h / segs)).cylinder(r, r - 0.02, h / segs + 0.05, 6, false).pop();
    x = nx; y += h / segs;
  }
  b.push().translate(x, y, 0);
  b.color('#6b4a2e').sphere(0.35, 6, 4);
  const leaf0 = b.vertexCount;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rng.range(-0.2, 0.2);
    b.color(i % 2 ? '#3fa34d' : '#52b75a');
    b.push().rotateY(a).rotateZ(-0.35 - rng.range(0, 0.3));
    // 葉（反り返る2枚のパネル）
    b.quad([0, 0, -0.25], [2.2, 0.35, -0.55], [2.2, 0.35, 0.55], [0, 0, 0.25]);
    b.quad([0, 0, 0.25], [2.2, 0.35, 0.55], [2.2, 0.35, -0.55], [0, 0, -0.25]);
    b.quad([2.2, 0.35, -0.55], [3.6, -0.6, -0.15], [3.6, -0.6, 0.15], [2.2, 0.35, 0.55]);
    b.quad([2.2, 0.35, 0.55], [3.6, -0.6, 0.15], [3.6, -0.6, -0.15], [2.2, 0.35, -0.55]);
    b.pop();
  }
  // 葉の陰影を「傘」の形に（裏表で黒くならず、ふんわり明るく）
  b.roundNormals(leaf0, 0, -1.2, 0, 0.85, 0.35);
  // ココナッツ
  b.color('#5a3d22');
  for (let i = 0; i < 3; i++) b.push().rotateY(i * 2.1).translate(0.35, -0.3, 0).sphere(0.17, 5, 4).pop();
  b.pop();
  b.pop();
}

export function roundTree(b: B, h: number, rng: RNG, leaf = '#5dbb63', trunk = '#8a5a35') {
  b.color(trunk).cylinder(0.35, 0.25, h * 0.45, 6);
  const n = 2 + Math.floor(rng.next() * 2);
  const crown0 = b.vertexCount;
  for (let i = 0; i < n; i++) {
    const c = mixColor(leaf, '#2f7d3a', rng.next() * 0.5);
    b.color(c);
    const r = h * (0.32 - i * 0.04) * rng.range(0.85, 1.1);
    b.push().translate(rng.range(-0.6, 0.6), h * (0.55 + i * 0.18), rng.range(-0.6, 0.6)).sphere(r, 8, 6).pop();
  }
  // 樹冠全体を1つの丸いかたまりとして陰影をつける（球どうしの境目のカクカクを消す）
  b.roundNormals(crown0, 0, h * 0.68, 0, 0.7, 0.15);
}

export function pineTree(b: B, h: number, rng: RNG, snow = false, leaf = '#2e7d4f') {
  b.color('#6e4a2c').cylinder(0.3, 0.2, h * 0.3, 5);
  const layers = 3;
  for (let i = 0; i < layers; i++) {
    const r = h * 0.3 * (1 - i * 0.24);
    b.color(mixColor(leaf, '#1b5e3a', rng.next() * 0.4));
    const c0 = b.vertexCount;
    b.push().translate(0, h * (0.22 + i * 0.22), 0).rotateY(rng.next()).cylinder(r, 0, h * 0.42, 8).pop();
    b.roundNormals(c0, 0, h * (0.22 + i * 0.22) + h * 0.08, 0, 0.45, 0.2);
    if (snow) b.color('#f4f8fb').push().translate(0, h * (0.22 + i * 0.22) + h * 0.3, 0).cylinder(r * 0.32, 0, h * 0.12, 7).pop();
  }
}

export function bush(b: B, s: number, rng: RNG, color = '#4caf50') {
  const v0 = b.vertexCount;
  for (let i = 0; i < 3; i++) {
    b.color(mixColor(color, '#2e7d32', rng.next() * 0.5));
    b.push().translate(rng.range(-0.5, 0.5) * s, s * 0.4, rng.range(-0.5, 0.5) * s).sphere(s * rng.range(0.45, 0.65), 7, 5).pop();
  }
  b.roundNormals(v0, 0, s * 0.15, 0, 0.75, 0.2);
  if (rng.chance(0.4)) {
    const fc = rng.pick(['#ff6f91', '#ffd23f', '#ffffff', '#ff9671']);
    b.color(fc);
    for (let i = 0; i < 4; i++) b.push().translate(rng.range(-0.6, 0.6) * s, s * rng.range(0.6, 0.9), rng.range(-0.6, 0.6) * s).box(0.18, 0.18, 0.18).pop();
  }
}

export function rock(b: B, s: number, rng: RNG, color = '#9a9a9a') {
  b.color(mixColor(color, '#6b6b6b', rng.next() * 0.4));
  const v0 = b.vertexCount;
  b.push().rotateY(rng.next() * 6).scale(s * rng.range(0.8, 1.3), s * rng.range(0.5, 0.9), s * rng.range(0.8, 1.2)).translate(0, 0.3, 0).sphere(1, 7, 5).pop();
  // 岩はかたちの面は残しつつ、陰影をなだらかに
  b.roundNormals(v0, 0, s * 0.2, 0, 0.45, 0.1);
}

export function grassTuft(b: B, rng: RNG, color = '#6cc46a') {
  b.color(color);
  const v0 = b.vertexCount;
  for (let i = 0; i < 3; i++) {
    const a = rng.next() * Math.PI;
    b.push().rotateY(a);
    b.tri(-0.15, 0, 0, 0.15, 0, 0, rng.range(-0.1, 0.1), rng.range(0.4, 0.8), 0);
    b.tri(0.15, 0, 0, -0.15, 0, 0, rng.range(-0.1, 0.1), rng.range(0.4, 0.8), 0);
    b.pop();
  }
  // 細い葉は縦向きの面なので陰になりやすく「黒いトゲ」に見えていた → 地面と同じく上向きの法線にして明るく
  b.roundNormals(v0, 0, -2, 0, 1, 2);
}

/** 小さな野の花（茎＋上向きの花びら 5 枚＋芯） */
export function flower(b: B, rng: RNG, color: string) {
  const h = rng.range(0.25, 0.55);
  b.color('#4f9a45');
  b.tri(-0.02, 0, 0, 0.02, 0, 0, 0, h, 0);
  b.tri(0, 0, -0.02, 0, 0, 0.02, 0, h, 0);
  b.color(color);
  const r = rng.range(0.09, 0.14);
  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * Math.PI * 2, a1 = a0 + 0.9;
    b.tri(0, h, 0, Math.cos(a1) * r, h + 0.03, Math.sin(a1) * r, Math.cos(a0) * r, h + 0.03, Math.sin(a0) * r);
  }
  b.color('#ffe066');
  b.tri(-0.03, h + 0.04, -0.02, 0.03, h + 0.04, -0.02, 0, h + 0.04, 0.035);
}

export function house(b: B, w: number, d: number, h: number, wall: string, roof: string, night = 0) {
  b.color(wall).boxBase(w, h, d);
  // 屋根（切妻）
  b.color(roof);
  const rh = h * 0.55, ow = w / 2 + 0.4, od = d / 2 + 0.4;
  b.quad([-ow, h, od], [ow, h, od], [ow, h + rh, 0], [-ow, h + rh, 0]);
  b.quad([ow, h, -od], [-ow, h, -od], [-ow, h + rh, 0], [ow, h + rh, 0]);
  b.color(shadeColor(wall, 0.9));
  b.tri(-w / 2, h, d / 2, -w / 2, h + rh, 0, -w / 2, h, -d / 2);
  b.tri(w / 2, h, -d / 2, w / 2, h + rh, 0, w / 2, h, d / 2);
  // 下側の屋根面（裏面）
  b.color(shadeColor(roof, 0.6));
  b.quad([-ow, h, -od], [ow, h, -od], [ow, h, od], [-ow, h, od]);
  // ドア・窓
  b.color('#7a4b2a').push().translate(0, 0.9, d / 2 + 0.02).box(0.9, 1.8, 0.06).pop();
  const win = night > 0.5 ? '#ffd98a' : '#9fd8f5';
  b.color(win, night > 0.5 ? 1 : 0.15);
  for (const sx of [-1, 1]) b.push().translate(sx * w * 0.28, h * 0.58, d / 2 + 0.02).box(0.8, 0.7, 0.06).pop();
  b.push().translate(w / 2 + 0.02, h * 0.58, 0).box(0.06, 0.7, 0.8).pop();
  // 煙突
  b.color('#a0522d').push().translate(w * 0.25, h + rh * 0.5, -d * 0.2).boxBase(0.5, rh * 0.8, 0.5).pop();
}

/** ビル：1階の店舗・窓枠付きの窓・柱・コーニス・屋上設備。night>0 で窓が発光 */
export function building(b: B, w: number, d: number, h: number, color: string, rng: RNG, night = 0, windowColor = '#ffe9a8') {
  const style = rng.int(0, 2); // 0=オフィス 1=マンション 2=ポップな店舗ビル
  const trim = style === 2 ? '#ffffff' : shadeColor(color, 1.18);
  const glassDay = style === 0 ? '#6fb7e6' : '#a9d8f2';
  const gf = Math.min(4.2, h * 0.25);
  // 本体
  b.color(color).boxBase(w, h, d);
  // 角の柱（少し飛び出した明るい色）
  b.color(trim);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.push().translate(sx * (w / 2 - 0.3), 0, sz * (d / 2 - 0.3)).boxBase(0.9, h, 0.9).pop();
  // 1階の帯
  b.color(shadeColor(color, 0.72)).push().translate(0, 0, 0).boxBase(w + 0.3, gf, d + 0.3).pop();
  b.color(trim).push().translate(0, gf, 0).boxBase(w + 0.6, 0.45, d + 0.6).pop();
  // 各面
  for (let side = 0; side < 4; side++) {
    const fw = side % 2 ? d : w, fd = side % 2 ? w : d;
    b.push().rotateY(side * Math.PI / 2);
    const z = fd / 2 + 0.17;
    // 1階：大きなガラス・入口（正面）
    b.color(night > 0.5 ? '#ffd27a' : '#8fd0f0', night > 0.5 ? 0.9 : 0.12);
    b.quad([-fw / 2 + 1.2, 0.4, z], [fw / 2 - 1.2, 0.4, z], [fw / 2 - 1.2, gf - 0.6, z], [-fw / 2 + 1.2, gf - 0.6, z]);
    if (side === 0) {
      // ひさし（ストライプ）
      const aw = Math.min(fw - 2, 10);
      for (let i = 0; i < 6; i++) {
        b.color(i % 2 ? '#ffffff' : rng.pick(['#ff6b6b', '#2ec4b6', '#ffb703', '#7b6cf6']));
        const x0 = -aw / 2 + (aw / 6) * i, x1 = x0 + aw / 6;
        b.quad([x0, gf - 0.3, z], [x1, gf - 0.3, z], [x1, gf - 1.3, z + 1.6], [x0, gf - 1.3, z + 1.6]);
        b.quad([x1, gf - 0.3, z], [x0, gf - 0.3, z], [x0, gf - 1.3, z + 1.6], [x1, gf - 1.3, z + 1.6]);
      }
    }
    // 上階の窓（枠＋ガラス）
    const cols = Math.max(2, Math.floor((fw - 1.6) / 3.1));
    const fh = 3.3;
    const floors = Math.floor((h - gf - 1.6) / fh);
    const cw = (fw - 1.6) / cols;
    for (let f = 0; f < floors; f++) {
      const y0 = gf + 0.9 + f * fh;
      for (let c = 0; c < cols; c++) {
        const x0 = -fw / 2 + 0.8 + c * cw + cw * 0.17, x1 = x0 + cw * 0.66;
        const top = y0 + (style === 0 ? 2.5 : 1.9);
        b.color(trim);
        b.quad([x0 - 0.15, y0 - 0.15, z - 0.07], [x1 + 0.15, y0 - 0.15, z - 0.07], [x1 + 0.15, top + 0.15, z - 0.07], [x0 - 0.15, top + 0.15, z - 0.07]);
        const lit = night > 0.5 && rng.chance(0.62);
        b.color(lit ? windowColor : glassDay, lit ? 0.9 : 0.08);
        b.quad([x0, y0, z], [x1, y0, z], [x1, top, z], [x0, top, z]);
        // マンションはベランダ
        if (style === 1 && c % 2 === 0) b.color(shadeColor(color, 1.25)).push().translate((x0 + x1) / 2 + cw * 0.5, y0 - 0.2, z + 0.45).box(cw * 1.6, 0.18, 0.9).pop();
      }
    }
    b.pop();
  }
  // コーニス（屋上の縁）
  b.color(trim).push().translate(0, h, 0).boxBase(w + 0.8, 0.7, d + 0.8).pop();
  b.color(shadeColor(color, 0.85)).push().translate(0, h + 0.7, 0).boxBase(w - 0.6, 0.15, d - 0.6).pop();
  // 屋上設備
  if (rng.chance(0.55)) { // 給水タンク
    const tx = rng.range(-w / 4, w / 4), tz = rng.range(-d / 4, d / 4);
    b.color('#7d8794');
    for (const lx of [-0.8, 0.8]) for (const lz of [-0.8, 0.8]) b.push().translate(tx + lx, h + 0.7, tz + lz).boxBase(0.15, 1.4, 0.15).pop();
    b.color(rng.pick(['#c9d3dd', '#e8d7b5', '#9fb5c9'])).push().translate(tx, h + 2.1, tz).cylinder(1.3, 1.3, 2.2, 10).pop();
    b.color('#7d8794').push().translate(tx, h + 4.3, tz).cylinder(1.35, 0.2, 0.7, 10).pop();
  }
  const ac = rng.int(1, 3);
  for (let i = 0; i < ac; i++) {
    const ax = rng.range(-w / 3, w / 3), az = rng.range(-d / 3, d / 3);
    b.color('#dfe5ea').push().translate(ax, h + 0.7, az).boxBase(1.6, 1.0, 1.2).pop();
    b.color('#5c6670').push().translate(ax, h + 1.2, az + 0.62).cylinderZ(0.38, 0.05, 8).pop();
  }
  if (h > 30 || rng.chance(0.35)) {
    b.color('#c0c8d0').push().translate(w * 0.3, h + 0.7, d * 0.3).cylinder(0.1, 0.06, 7, 5).pop();
    b.color('#ff3b3b', 1).push().translate(w * 0.3, h + 7.8, d * 0.3).sphere(0.28, 6, 4).pop();
  }
}

export function lighthouse(b: B) {
  for (let i = 0; i < 6; i++) {
    b.color(i % 2 ? '#e53935' : '#fafafa');
    b.push().translate(0, i * 3.2, 0).cylinder(2.4 - i * 0.22, 2.4 - (i + 1) * 0.22, 3.2, 12, false).pop();
  }
  b.color('#37474f').push().translate(0, 19.2, 0).cylinder(1.6, 1.6, 0.4, 12).pop();
  b.color('#fff59d', 1).push().translate(0, 19.6, 0).cylinder(1.0, 1.0, 1.8, 10).pop();
  b.color('#c62828').push().translate(0, 21.4, 0).cylinder(1.4, 0, 1.6, 12).pop();
  b.color('#455a64').push().translate(0, 19.4, 0).cylinder(1.9, 1.9, 0.25, 12).pop();
}

/** 風車の塔（ローターは windmillRotor で別メッシュ） */
export function windmillTower(b: B, h = 14, color = '#f5e6c8', roof = '#b5523b') {
  b.color(color).cylinder(3.2, 2.2, h, 8);
  b.color(roof).push().translate(0, h, 0).cylinder(2.6, 0, 3.5, 8).pop();
  b.color('#6d4c41').push().translate(0, 0.9, 2.9).box(1.1, 1.9, 0.5).pop();
  b.color('#90caf9', 0.1).push().translate(0, h * 0.6, 2.4).box(0.8, 0.8, 0.4).pop();
}
export function windmillRotor(b: B, r = 7, color = '#fff8e1') {
  b.color('#5d4037').cylinderZ(0.6, 1.2, 8);
  for (let i = 0; i < 4; i++) {
    b.push().rotateZ((i * Math.PI) / 2);
    b.color('#6d4c41').push().translate(0, r / 2, 0.4).box(0.25, r, 0.15).pop();
    b.color(color).push().translate(0.75, r * 0.58, 0.45).box(1.3, r * 0.75, 0.06).pop();
    b.pop();
  }
}
/** 風力発電タワー（ローターは turbineRotor） */
export function turbineTower(b: B, h = 40) {
  b.color('#eef2f5').cylinder(1.4, 0.8, h, 10);
  b.color('#dfe6ec').push().translate(0, h, -0.5).box(2, 2, 5).pop();
}
export function turbineRotor(b: B, r = 18) {
  b.color('#f4f7f9').push().sphere(1.1, 8, 6).pop();
  for (let i = 0; i < 3; i++) {
    b.push().rotateZ((i * Math.PI * 2) / 3);
    b.color('#f4f7f9').push().translate(0, r / 2 + 0.8, 0).box(1.4, r, 0.25).pop();
    b.color('#ff6b6b').push().translate(0, r + 0.4, 0).box(1.0, 1.4, 0.27).pop();
    b.pop();
  }
}

export function pier(b: B, len: number, w = 4) {
  b.color('#a1785a').push().translate(0, 1.2, -len / 2).box(w, 0.4, len).pop();
  b.color('#7b5a40');
  for (let z = 0; z <= len; z += 4) for (const sx of [-1, 1]) b.push().translate((sx * w) / 2, -3, -z).cylinder(0.25, 0.25, 5, 6).pop();
  b.color('#e0c9a6');
  for (let z = 0; z <= len; z += 4) for (const sx of [-1, 1]) b.push().translate((sx * w) / 2, 1.4, -z).cylinder(0.1, 0.1, 1.1, 4).pop();
  for (const sx of [-1, 1]) b.push().translate((sx * w) / 2, 2.4, -len / 2).box(0.12, 0.12, len).pop();
}

export function boat(b: B, color: string, len = 8) {
  b.color('#ffffff');
  b.push().scale(1, 1, len / 8);
  b.quad([-1.5, 1.2, 4], [1.5, 1.2, 4], [1, 0, 3], [-1, 0, 3]);
  b.quad([-1.5, 1.2, -4], [-1, 0, -3], [1, 0, -3], [1.5, 1.2, -4]);
  b.quad([1.5, 1.2, 4], [1.5, 1.2, -4], [1, 0, -3], [1, 0, 3]);
  b.quad([-1.5, 1.2, -4], [-1.5, 1.2, 4], [-1, 0, 3], [-1, 0, -3]);
  b.tri(-1.5, 1.2, -4, 0, 1.4, -5.5, 1.5, 1.2, -4);
  b.color(color).quad([-1.5, 1.2, 4], [-1.5, 1.2, -4], [1.5, 1.2, -4], [1.5, 1.2, 4]);
  b.pop();
  b.color('#fafafa').push().translate(0, 1.2, len * 0.1).boxBase(2, 1.6, len * 0.3).pop();
  b.color('#81d4fa', 0.2).push().translate(0, 2.2, len * 0.1 - len * 0.15 - 0.01).box(1.6, 0.6, 0.06).pop();
}

export function balloon(b: B, c1: string, c2: string) {
  const prof: [number, number][] = [[0.6, 0], [2.4, 1.2], [3.6, 3.2], [4.0, 5.2], [3.6, 7.0], [2.4, 8.4], [0.01, 9.0]];
  for (let i = 0; i < 12; i++) {
    b.color(i % 2 ? c1 : c2);
    b.push().rotateY((i / 12) * Math.PI * 2);
    // 1/12 の分割片
    const a1 = (Math.PI * 2) / 12;
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, y0] = prof[j], [r1, y1] = prof[j + 1];
      const A = [r0, y0, 0], B = [r1, y1, 0], C = [Math.cos(a1) * r1, y1, Math.sin(a1) * r1], D = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0];
      if (r1 < 0.05) b.tri(A[0], A[1], A[2], B[0], B[1], B[2], D[0], D[1], D[2]);
      else b.quad(A, B, C, D);
    }
    b.pop();
  }
  b.color('#8d6e63');
  for (let i = 0; i < 4; i++) b.push().rotateY((i * Math.PI) / 2 + 0.78).translate(0.6, -1.8, 0).rotateZ(0.15).cylinder(0.04, 0.04, 1.9, 3).pop();
  b.color('#a1887f').push().translate(0, -3.2, 0).boxBase(1.4, 1.2, 1.4).pop();
  b.color('#ff9800', 1).push().translate(0, -1.4, 0).sphere(0.25, 5, 4).pop();
}

/** 観客席（観客つき） */
export function grandstand(b: B, w: number, rows: number, rng: RNG, color = '#1e88e5', roof = '#ffffff') {
  const rowH = 0.9, rowD = 1.4;
  for (let r = 0; r < rows; r++) {
    b.color(r % 2 ? shadeColor(color, 0.85) : color).push().translate(0, r * rowH, -r * rowD).boxBase(w, rowH, rowD).pop();
    // 観客
    for (let x = -w / 2 + 0.7; x < w / 2 - 0.5; x += 0.9) {
      if (rng.chance(0.25)) continue;
      const shirt = rng.pick(['#ff7043', '#ffca28', '#66bb6a', '#42a5f5', '#ab47bc', '#ec407a', '#ffffff', '#26c6da']);
      const skin = rng.pick(['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac']);
      b.push().translate(x + rng.range(-0.1, 0.1), (r + 1) * rowH, -r * rowD - 0.3);
      b.color(shirt).boxBase(0.5, 0.75, 0.35);
      b.color(skin).push().translate(0, 0.98, 0).box(0.34, 0.34, 0.32).pop();
      if (rng.chance(0.3)) b.color(rng.pick(['#e53935', '#fdd835', '#1e88e5'])).push().translate(0.25, 1.3, 0).box(0.08, 0.7, 0.08).pop();
      b.pop();
    }
  }
  // 屋根
  b.color('#b0bec5');
  for (const sx of [-1, 1]) b.push().translate((sx * w) / 2, 0, -rows * rowD).cylinder(0.25, 0.25, rows * rowH + 4, 6).pop();
  b.color(roof).push().translate(0, rows * rowH + 4, -rows * rowD / 2).rotateX(0.12).box(w + 1, 0.3, rows * rowD + 2).pop();
  // 横断幕
  b.color('#ffffff').push().translate(0, 0.45, 0.72).box(w, 0.9, 0.05).pop();
}

export function flag(b: B, color: string, h = 6) {
  b.color('#cfd8dc').cylinder(0.08, 0.08, h, 5);
  b.color(color).push().translate(0.8, h - 0.6, 0).box(1.6, 1.0, 0.05).pop();
}

/** 岩のアーチ（内側を通過できる） */
export function rockArch(b: B, span: number, h: number, thick: number, rng: RNG, color = '#b08d6e') {
  const segs = 9;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    const x = Math.cos(a) * span / 2, y = Math.sin(a) * h;
    b.color(mixColor(color, '#8d6e53', rng.next() * 0.5));
    b.push().translate(x, y, 0).rotateZ(a + Math.PI / 2).scale(thick * rng.range(0.9, 1.2), thick * 1.2, thick * rng.range(1.0, 1.4)).sphere(1, 6, 4).pop();
  }
  for (const sx of [-1, 1]) {
    b.color(color).push().translate((sx * span) / 2, -2, 0).scale(thick * 1.5, 4, thick * 1.6).sphere(1, 6, 4).pop();
  }
}

export function ruinsPillar(b: B, h: number, rng: RNG, broken = false) {
  b.color('#d7ccc8').boxBase(1.6, 0.5, 1.6);
  const hh = broken ? h * rng.range(0.4, 0.8) : h;
  b.color('#e8e0d8').push().translate(0, 0.5, 0).cylinder(0.55, 0.5, hh, 8).pop();
  if (!broken) b.color('#d7ccc8').push().translate(0, hh + 0.5, 0).boxBase(1.5, 0.45, 1.5).pop();
}

export function temple(b: B, w: number, d: number, rng: RNG) {
  b.color('#cfc6b8').boxBase(w + 4, 1.2, d + 4);
  b.color('#d9d0c3').push().translate(0, 1.2, 0).boxBase(w + 2, 0.8, d + 2).pop();
  const cols = Math.floor(w / 3);
  for (let i = 0; i <= cols; i++) for (const sz of [-1, 1]) {
    b.push().translate(-w / 2 + (i * w) / cols, 2, (sz * d) / 2);
    ruinsPillar(b, 7, rng, rng.chance(0.15));
    b.pop();
  }
  b.color('#e3dbcf').push().translate(0, 9.5, 0).boxBase(w + 1.5, 1.2, d + 1.5).pop();
  b.color('#bcae9b');
  b.quad([-w / 2 - 0.8, 10.7, d / 2 + 0.8], [w / 2 + 0.8, 10.7, d / 2 + 0.8], [w / 2 + 0.8, 13, 0], [-w / 2 - 0.8, 13, 0]);
  b.quad([w / 2 + 0.8, 10.7, -d / 2 - 0.8], [-w / 2 - 0.8, 10.7, -d / 2 - 0.8], [-w / 2 - 0.8, 13, 0], [w / 2 + 0.8, 13, 0]);
  b.tri(-w / 2 - 0.8, 10.7, -d / 2 - 0.8, -w / 2 - 0.8, 10.7, d / 2 + 0.8, -w / 2 - 0.8, 13, 0);
  b.tri(w / 2 + 0.8, 10.7, d / 2 + 0.8, w / 2 + 0.8, 10.7, -d / 2 - 0.8, w / 2 + 0.8, 13, 0);
}

export function cabin(b: B, w = 6, d = 5, h = 3) {
  b.color('#8d5b3a').boxBase(w, h, d);
  b.color('#6b4228');
  for (let y = 0.3; y < h; y += 0.6) b.push().translate(0, y, d / 2 + 0.05).cylinderX(0.18, w + 0.4, 5).pop();
  b.color('#5d4037');
  const rh = 2.2, ow = w / 2 + 0.6, od = d / 2 + 0.6;
  b.quad([-ow, h, od], [ow, h, od], [ow, h + rh, 0], [-ow, h + rh, 0]);
  b.quad([ow, h, -od], [-ow, h, -od], [-ow, h + rh, 0], [ow, h + rh, 0]);
  b.color('#f5f5f5').quad([-ow, h + rh * 0.8, od * 0.2], [ow, h + rh * 0.8, od * 0.2], [ow, h + rh + 0.05, 0], [-ow, h + rh + 0.05, 0]);
  b.color('#a1745a');
  b.tri(-w / 2, h, d / 2, -w / 2, h + rh, 0, -w / 2, h, -d / 2);
  b.tri(w / 2, h, -d / 2, w / 2, h + rh, 0, w / 2, h, d / 2);
  b.color('#ffd98a', 0.4).push().translate(w * 0.25, h * 0.55, d / 2 + 0.06).box(1, 0.9, 0.05).pop();
  b.color('#4e342e').push().translate(-w * 0.2, 1, d / 2 + 0.06).box(1, 2, 0.05).pop();
}

export function streetLight(b: B, night = 0) {
  b.color('#546e7a').cylinder(0.12, 0.1, 6, 5);
  b.push().translate(0.8, 6, 0).box(1.8, 0.15, 0.15).pop();
  b.color(night > 0.5 ? '#fff3c4' : '#eceff1', night > 0.5 ? 1 : 0.2).push().translate(1.5, 5.85, 0).box(0.6, 0.2, 0.4).pop();
}

export function car(b: B, color: string) {
  b.color(color).push().translate(0, 0.55, 0).box(1.8, 0.7, 4).pop();
  b.color(shadeColor(color, 0.9)).push().translate(0, 1.15, -0.2).box(1.6, 0.6, 2.2).pop();
  b.color('#a7d8f0', 0.2).push().translate(0, 1.15, -1.31).box(1.45, 0.45, 0.02).pop();
  b.color('#212121');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.push().translate(sx * 0.9, 0.35, sz * 1.3).cylinderX(0.35, 0.3, 8).pop();
  b.color('#fff8e1', 0.9);
  for (const sx of [-1, 1]) b.push().translate(sx * 0.6, 0.6, -2.01).box(0.35, 0.2, 0.02).pop();
  b.color('#ff1744', 0.9);
  for (const sx of [-1, 1]) b.push().translate(sx * 0.6, 0.6, 2.01).box(0.35, 0.2, 0.02).pop();
}

export function helipad(b: B, r = 5, glow = false) {
  b.color('#455a64').cylinder(r, r, 0.3, 16);
  b.color('#fdd835', glow ? 0.6 : 0).push().translate(0, 0.31, 0).rotateX(Math.PI / 2).torus(r * 0.85, 0.12, 24, 3).pop();
  b.color('#ffffff', glow ? 0.5 : 0);
  b.push().translate(0, 0.32, 0);
  b.push().translate(-r * 0.3, 0, 0).box(0.35, 0.02, r * 0.9).pop();
  b.push().translate(r * 0.3, 0, 0).box(0.35, 0.02, r * 0.9).pop();
  b.box(r * 0.6, 0.02, 0.35);
  b.pop();
}

export function tent(b: B, color: string) {
  b.color(color).cylinder(2.2, 0.01, 2.4, 6);
  b.color('#ffffff').push().translate(0, 0, 0).cylinder(2.3, 2.2, 0.2, 6).pop();
}

export function marketStall(b: B, c1: string, c2: string) {
  b.color('#8d6e63').boxBase(3.2, 1, 1.6);
  b.color('#d7ccc8');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.push().translate(sx * 1.5, 0, sz * 0.7).cylinder(0.06, 0.06, 2.6, 4).pop();
  for (let i = 0; i < 6; i++) b.color(i % 2 ? c1 : c2).push().translate(-1.4 + i * 0.56, 2.65, 0).rotateX(0.15).box(0.56, 0.08, 2).pop();
  b.color('#ffcc80');
  for (let i = 0; i < 5; i++) b.push().translate(-1.2 + i * 0.6, 1.1, 0).sphere(0.18, 5, 4).pop();
}

export function fence(b: B, len: number, color = '#ffffff') {
  b.color(color);
  for (let x = -len / 2; x <= len / 2; x += 2) b.push().translate(x, 0, 0).boxBase(0.14, 1.1, 0.14).pop();
  b.push().translate(0, 0.8, 0).box(len, 0.1, 0.06).pop();
  b.push().translate(0, 0.45, 0).box(len, 0.1, 0.06).pop();
}

export function crane(b: B, h = 40) {
  b.color('#fbc02d');
  for (let y = 0; y < h; y += 4) {
    b.push().translate(0, y, 0);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.push().translate(sx * 1, 0, sz * 1).boxBase(0.2, 4, 0.2).pop();
    b.push().translate(0, 2, 1).rotateX(0.78).box(0.12, 2.8, 0.12).pop();
    b.push().translate(1, 2, 0).rotateZ(0.78).box(0.12, 2.8, 0.12).pop();
    b.pop();
  }
  b.push().translate(6, h, 0).box(30, 1, 1.4).pop();
  b.color('#424242').push().translate(-7, h - 1, 0).boxBase(3, 2.5, 2.4).pop();
  b.color('#90a4ae').push().translate(16, h - 12, 0).cylinder(0.05, 0.05, 12, 3).pop();
  b.color('#e53935').push().translate(16, h - 13.5, 0).box(2, 1.5, 2).pop();
}

export function stadium(b: B, rx: number, rz: number, rng: RNG, color = '#e53935') {
  const segs = 28;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const x = Math.cos(am) * rx, z = Math.sin(am) * rz;
    const segLen = Math.hypot(Math.cos(a1) * rx - Math.cos(a0) * rx, Math.sin(a1) * rz - Math.sin(a0) * rz);
    b.push().translate(x, 0, z).rotateY(-am - Math.PI / 2);
    grandstand(b, segLen + 0.4, 6, rng, color, '#eceff1');
    b.pop();
  }
  b.color('#66bb6a').push().translate(0, 0.05, 0).scale(rx * 0.9, 1, rz * 0.9).cylinder(1, 1, 0.1, 24).pop();
  b.color('#ffffff').push().translate(0, 0.16, 0).box(0.3, 0.02, rz * 1.4).pop();
}

/** 練習用パイロン */
export function pylon(b: B, color = '#ff6d00', h = 1.2) {
  b.color('#263238').boxBase(h * 0.6, 0.08, h * 0.6);
  b.color(color).push().translate(0, 0.08, 0).cylinder(h * 0.22, h * 0.05, h, 8).pop();
  b.color('#ffffff').push().translate(0, h * 0.45, 0).cylinder(h * 0.15, h * 0.12, h * 0.15, 8).pop();
}

/** 宝箱 */
export function chest(b: B, gold = true) {
  b.color('#8d5524').push().translate(0, 0.45, 0).box(1.4, 0.9, 0.9).pop();
  b.color('#a0662f').push().translate(0, 1.0, 0).scale(1, 0.45, 1).cylinderX(0.45, 1.4, 8).pop();
  b.color(gold ? '#ffd54f' : '#b0bec5', 0.3);
  for (const sx of [-0.5, 0.5]) b.push().translate(sx, 0.7, 0).box(0.12, 1.0, 0.95).pop();
  b.push().translate(0, 0.85, 0.47).box(0.25, 0.3, 0.06).pop();
}

export function antennaTower(b: B, h = 30) {
  b.color('#eceff1');
  for (let y = 0; y < h; y += 3) {
    const s = 1.6 * (1 - y / h) + 0.3;
    b.push().translate(0, y, 0);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.push().translate(sx * s, 0, sz * s).boxBase(0.15, 3.05, 0.15).pop();
    b.pop();
  }
  b.color('#e53935', 1).push().translate(0, h + 0.4, 0).box(0.4, 0.4, 0.4).pop();
}

export function bench(b: B) {
  b.color('#8d6e63').push().translate(0, 0.45, 0).box(1.8, 0.08, 0.5).pop();
  b.push().translate(0, 0.8, -0.22).box(1.8, 0.4, 0.06).pop();
  b.color('#455a64');
  for (const sx of [-0.8, 0.8]) b.push().translate(sx, 0, 0).boxBase(0.08, 0.45, 0.45).pop();
}

export function shipwreck(b: B) {
  b.push().rotateZ(0.35).rotateX(-0.1);
  b.color('#5d4037');
  b.quad([-3, 3, 9], [3, 3, 9], [2, 0, 7], [-2, 0, 7]);
  b.quad([3, 3, 9], [3, 3, -9], [2, 0, -7], [2, 0, 7]);
  b.quad([-3, 3, -9], [-3, 3, 9], [-2, 0, 7], [-2, 0, -7]);
  b.tri(-3, 3, -9, 0, 3.5, -12, 3, 3, -9);
  b.tri(3, 3, -9, 0, 3.5, -12, 2, 0, -7);
  b.tri(-3, 3, -9, -2, 0, -7, 0, 3.5, -12);
  b.color('#4e342e');
  for (let z = -6; z <= 6; z += 3) b.push().translate(0, 3, z).box(6.4, 0.3, 0.8).pop();
  b.color('#6d4c41').push().translate(0, 3, -2).rotateZ(0.5).cylinder(0.3, 0.25, 9, 6).pop();
  b.color('#d7ccc8').push().translate(1.6, 8, -2).rotateZ(0.4).box(3, 2.4, 0.05).pop();
  b.pop();
}

export function suspensionBridge(b: B, len: number, w = 3, sag = 3) {
  b.color('#8d6e63');
  const segs = Math.ceil(len / 1.5);
  for (let i = 0; i < segs; i++) {
    const t = (i + 0.5) / segs, z = -len / 2 + t * len;
    const y = -Math.sin(t * Math.PI) * sag;
    b.push().translate(0, y, z).box(w, 0.15, len / segs - 0.15).pop();
  }
  b.color('#5d4037');
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) b.push().translate((sx * w) / 2, -1, (sz * len) / 2).cylinder(0.2, 0.2, 4, 5).pop();
  b.color('#d7ccc8');
  for (const sx of [-1, 1]) for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const y0 = -Math.sin(t0 * Math.PI) * sag + 1.1, y1 = -Math.sin(t1 * Math.PI) * sag + 1.1;
    const z0 = -len / 2 + t0 * len, z1 = -len / 2 + t1 * len;
    const l = Math.hypot(z1 - z0, y1 - y0);
    b.push().translate((sx * w) / 2, (y0 + y1) / 2, (z0 + z1) / 2).rotateX(Math.atan2(y1 - y0, z1 - z0)).box(0.06, 0.06, l).pop();
  }
}

export function trafficCone(b: B) { pylon(b, '#ff6d00', 0.7); }

export function neonFrame(b: B, w: number, h: number, color: string) {
  b.color(color, 1);
  b.push().translate(0, h / 2, 0).box(w, 0.25, 0.25).pop();
  b.push().translate(0, -h / 2, 0).box(w, 0.25, 0.25).pop();
  b.push().translate(-w / 2, 0, 0).box(0.25, h, 0.25).pop();
  b.push().translate(w / 2, 0, 0).box(0.25, h, 0.25).pop();
}

/** 立ち見の観客（手を振る・旗を持つ）。y=0 が足元 */
export function spectator(b: B, rng: RNG) {
  const shirt = rng.pick(['#ff7043', '#ffca28', '#66bb6a', '#42a5f5', '#ab47bc', '#ec407a', '#ffffff', '#26c6da', '#ff8a80']);
  const skin = rng.pick(['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac']);
  const hair = rng.pick(['#3e2723', '#212121', '#795548', '#ffb300', '#5d4037']);
  b.color(rng.pick(['#37474f', '#455a64', '#1e3a5f', '#6d4c41'])).boxBase(0.42, 0.75, 0.3);
  b.color(shirt).push().translate(0, 0.75, 0).boxBase(0.52, 0.7, 0.34).pop();
  b.color(skin).push().translate(0, 1.66, 0).sphere(0.24, 7, 5).pop();
  b.color(hair).push().translate(0, 1.8, -0.03).sphere(0.22, 7, 4).pop();
  // 腕（片手または両手を上げる）
  const up = rng.int(0, 2);
  b.color(shirt);
  for (const sx of [-1, 1]) {
    const raised = up === 2 || (up === 1 && sx > 0);
    b.push().translate(sx * 0.33, 1.35, 0).rotateZ(raised ? sx * 2.6 : sx * 0.25).translate(0, -0.3, 0).box(0.14, 0.6, 0.14).pop();
  }
  if (rng.chance(0.3)) {
    b.color('#cfd8dc').push().translate(0.55, 1.6, 0).cylinder(0.03, 0.03, 1.3, 4).pop();
    b.color(rng.pick(['#e53935', '#fdd835', '#1e88e5', '#43a047'])).push().translate(0.85, 2.6, 0).box(0.6, 0.4, 0.03).pop();
  }
}

/** 三角旗の連なり（2点間に吊るす）。ローカル座標 a→b */
export function bunting(b: B, ax: number, ay: number, az: number, bx: number, by: number, bz: number, rng: RNG) {
  const n = Math.max(4, Math.floor(Math.hypot(bx - ax, bz - az) / 1.3));
  const cols = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ffffff'];
  const off = rng.int(0, 5);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 0.8) / n;
    const sag0 = Math.sin(t0 * Math.PI) * 1.2, sag1 = Math.sin(t1 * Math.PI) * 1.2;
    const x0 = ax + (bx - ax) * t0, y0 = ay + (by - ay) * t0 - sag0, z0 = az + (bz - az) * t0;
    const x1 = ax + (bx - ax) * t1, y1 = ay + (by - ay) * t1 - sag1, z1 = az + (bz - az) * t1;
    b.color(cols[(i + off) % cols.length]);
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, my = (y0 + y1) / 2 - 0.75;
    b.tri(x0, y0, z0, x1, y1, z1, mx, my, mz);
    b.tri(x1, y1, z1, x0, y0, z0, mx, my, mz);
  }
}

/** ブーストリング（原点中心・+Z が進行方向）。発光の帯と矢印 */
export function boostRing(b: B, r: number, color = '#3ef0ff', arrow = '#ffffff') {
  b.color(color, 1).torus(r, 0.32, 28, 6);
  b.color(arrow, 1);
  // 縁に「中心へ向かう」矢印を6つ（くぐる場所がひと目で分かる）
  const w = r * 0.16, t = r * 0.06;
  const arm = (x0: number, y0: number, x1: number, y1: number) => {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = (-dy / l) * t, ny = (dx / l) * t;
    b.quad([x0 - nx, y0 - ny, 0], [x1 - nx, y1 - ny, 0], [x1 + nx, y1 + ny, 0], [x0 + nx, y0 + ny, 0]);
    b.quad([x0 + nx, y0 + ny, 0], [x1 + nx, y1 + ny, 0], [x1 - nx, y1 - ny, 0], [x0 - nx, y0 - ny, 0]);
  };
  for (let k = 0; k < 6; k++) {
    b.push().rotateZ((k / 6) * Math.PI * 2).translate(0, r * 0.7, 0);
    arm(-w, w, 0, -w * 0.6); arm(w, w, 0, -w * 0.6);
    b.pop();
  }
}
