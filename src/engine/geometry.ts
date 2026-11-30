// =============================================================
//  geometry.ts — 手続き的メッシュビルダー（ローポリ・頂点カラー）
//  頂点: position(3f) normal(3f) color(RGBA8: A=発光強度)
//  ※ glTF/GLB 書き出し(scripts/export-glb)でも同じデータを使う
// =============================================================
import { mat4, Mat4, hexToRgb } from './math';

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  indices: Uint32Array;
  /** 包含球（ローカル） */
  center: [number, number, number];
  radius: number;
}

type RGB = [number, number, number];

export class MeshBuilder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  private stack: Mat4[] = [];
  m: Mat4 = mat4.create();
  private c: RGB = [1, 1, 1];
  private e = 0;
  /** 下部を暗くする擬似AO量 */
  shade = 0.18;
  /**
   * 自動スムーズ：同じ位置の頂点で、面のなす角が 65° 未満のものは法線を平均する。
   * 球・円柱・斜面のカクカクを減らし、箱の角（90°）はくっきり残す。0 で無効（フラットシェード）。
   */
  autoSmooth = Math.cos((65 * Math.PI) / 180);
  /**
   * 曲面の分割数の倍率（画質設定で変える：省電力 1 〜 最高 1.75）。円柱・球・回転体・トーラスの分割数に掛ける。
   * 5 以下の分割（三角柱・四角柱・五角柱など、角を見せる意図の形）はそのまま。
   */
  static detail = 1;
  private segs(n: number) { return n <= 5 ? n : Math.max(n, Math.round(n * MeshBuilder.detail)); }
  /**
   * start 以降に追加した頂点の法線を、中心 (cx,cy,cz)（ローカル座標）から外向きの向きに寄せる。
   * 木の葉・茂み・岩などを「ふんわり丸い」陰影にする（スタイライズドな樹木の定番の手法）。blend=1 で完全に放射状
   */
  roundNormals(start: number, cx: number, cy: number, cz: number, blend = 0.75, up = 0.25) {
    const C = this.tp(cx, cy, cz).slice();
    for (let i = start; i < this.vertexCount; i++) {
      let rx = this.pos[i * 3] - C[0], ry = this.pos[i * 3 + 1] - C[1], rz = this.pos[i * 3 + 2] - C[2];
      const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
      ry += up;
      let nx = this.nor[i * 3] * (1 - blend) + rx * blend, ny = this.nor[i * 3 + 1] * (1 - blend) + ry * blend, nz = this.nor[i * 3 + 2] * (1 - blend) + rz * blend;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      this.nor[i * 3] = nx; this.nor[i * 3 + 1] = ny; this.nor[i * 3 + 2] = nz;
    }
    return this;
  }
  private tmp = mat4.create();
  private t3 = [0, 0, 0];

  get vertexCount() { return this.pos.length / 3; }

  color(c: string | number | RGB, emissive = 0) {
    this.c = Array.isArray(c) ? c : hexToRgb(c);
    this.e = emissive;
    return this;
  }
  emissive(e: number) { this.e = e; return this; }
  push() { this.stack.push(new Float32Array(this.m)); return this; }
  pop() { const m = this.stack.pop(); if (m) this.m = m; return this; }
  private applyLocal(t: Mat4) { mat4.multiply(this.m, this.m, t); return this; }
  translate(x: number, y: number, z: number) {
    mat4.identity(this.tmp); this.tmp[12] = x; this.tmp[13] = y; this.tmp[14] = z; return this.applyLocal(this.tmp);
  }
  scale(x: number, y = x, z = x) {
    mat4.identity(this.tmp); this.tmp[0] = x; this.tmp[5] = y; this.tmp[10] = z; return this.applyLocal(this.tmp);
  }
  rotateY(a: number) {
    const c = Math.cos(a), s = Math.sin(a); mat4.identity(this.tmp);
    this.tmp[0] = c; this.tmp[2] = -s; this.tmp[8] = s; this.tmp[10] = c; return this.applyLocal(this.tmp);
  }
  rotateX(a: number) {
    const c = Math.cos(a), s = Math.sin(a); mat4.identity(this.tmp);
    this.tmp[5] = c; this.tmp[6] = s; this.tmp[9] = -s; this.tmp[10] = c; return this.applyLocal(this.tmp);
  }
  rotateZ(a: number) {
    const c = Math.cos(a), s = Math.sin(a); mat4.identity(this.tmp);
    this.tmp[0] = c; this.tmp[1] = s; this.tmp[4] = -s; this.tmp[5] = c; return this.applyLocal(this.tmp);
  }

  private tp(x: number, y: number, z: number) {
    const m = this.m, o = this.t3;
    o[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
    o[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    o[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    return o;
  }
  /** 生の頂点を追加（変換済み座標・法線） */
  rawVertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number, e: number) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz);
    this.col.push(Math.round(Math.min(1, r) * 255), Math.round(Math.min(1, g) * 255), Math.round(Math.min(1, b) * 255), Math.round(Math.min(1, e) * 255));
    return this.pos.length / 3 - 1;
  }
  /** フラットシェードの三角形（ローカル座標）。shadeY: 擬似AO用の明るさ係数(0..1)を各頂点に */
  tri(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, la = 1, lb = 1, lc = 1) {
    const A = this.tp(ax, ay, az).slice(), B = this.tp(bx, by, bz).slice(), C = this.tp(cx, cy, cz).slice();
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const [r, g, b] = this.c, e = this.e;
    const i0 = this.rawVertex(A[0], A[1], A[2], nx, ny, nz, r * la, g * la, b * la, e);
    const i1 = this.rawVertex(B[0], B[1], B[2], nx, ny, nz, r * lb, g * lb, b * lb, e);
    const i2 = this.rawVertex(C[0], C[1], C[2], nx, ny, nz, r * lc, g * lc, b * lc, e);
    this.idx.push(i0, i1, i2);
    return this;
  }
  quad(a: number[], b: number[], c: number[], d: number[], la = 1, lb = 1, lc = 1, ld = 1) {
    this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], la, lb, lc);
    this.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], la, lc, ld);
    return this;
  }

  /** 中心原点の直方体 */
  box(w: number, h: number, d: number, topColor?: string | number) {
    const x = w / 2, y = h / 2, z = d / 2;
    const lo = 1 - this.shade, hi = 1;
    // 側面 (+Z, -Z, +X, -X)
    this.quad([-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], lo, lo, hi, hi);
    this.quad([x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z], lo, lo, hi, hi);
    this.quad([x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z], lo, lo, hi, hi);
    this.quad([-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z], lo, lo, hi, hi);
    // 下面
    this.quad([-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], lo, lo, lo, lo);
    // 上面
    if (topColor !== undefined) { const save = this.c; this.color(topColor, this.e); this.quad([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]); this.c = save; }
    else this.quad([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]);
    return this;
  }
  /** 底面 y=0 の直方体 */
  boxBase(w: number, h: number, d: number, topColor?: string | number) {
    this.push().translate(0, h / 2, 0).box(w, h, d, topColor).pop(); return this;
  }
  /** 底面中心 y=0 から上に伸びる円柱（rTop=0 で円錐） */
  cylinder(rBot: number, rTop: number, h: number, seg = 8, caps = true) {
    seg = this.segs(seg);
    const lo = 1 - this.shade;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      if (rTop > 0) this.quad([c0 * rBot, 0, s0 * rBot], [c0 * rTop, h, s0 * rTop], [c1 * rTop, h, s1 * rTop], [c1 * rBot, 0, s1 * rBot], lo, 1, 1, lo);
      else this.tri(c0 * rBot, 0, s0 * rBot, 0, h, 0, c1 * rBot, 0, s1 * rBot, lo, 1, lo);
      if (caps) {
        this.tri(c1 * rBot, 0, s1 * rBot, 0, 0, 0, c0 * rBot, 0, s0 * rBot, lo, lo, lo);
        if (rTop > 0) this.tri(c0 * rTop, h, s0 * rTop, 0, h, 0, c1 * rTop, h, s1 * rTop);
      }
    }
    return this;
  }
  /** Z 軸方向の円柱（中心原点、長さ len） */
  cylinderZ(r: number, len: number, seg = 8) {
    this.push().rotateX(Math.PI / 2).translate(0, -len / 2, 0).cylinder(r, r, len, seg).pop(); return this;
  }
  cylinderX(r: number, len: number, seg = 8) {
    this.push().rotateZ(-Math.PI / 2).translate(0, -len / 2, 0).cylinder(r, r, len, seg).pop(); return this;
  }
  /** ローポリ球（緯度経度） */
  sphere(r: number, wSeg = 8, hSeg = 6, flatShade = true) {
    wSeg = this.segs(wSeg); hSeg = hSeg <= 3 ? hSeg : Math.max(hSeg, Math.round(hSeg * MeshBuilder.detail));
    const pts: number[][][] = [];
    for (let j = 0; j <= hSeg; j++) {
      const row: number[][] = [];
      const v = j / hSeg, ph = v * Math.PI;
      for (let i = 0; i <= wSeg; i++) {
        const th = (i / wSeg) * Math.PI * 2;
        row.push([-r * Math.cos(th) * Math.sin(ph), r * Math.cos(ph), r * Math.sin(th) * Math.sin(ph)]);
      }
      pts.push(row);
    }
    const lo = 1 - this.shade;
    const L = (y: number) => lo + (1 - lo) * (y / r * 0.5 + 0.5);
    for (let j = 0; j < hSeg; j++) for (let i = 0; i < wSeg; i++) {
      const a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i + 1], d = pts[j + 1][i];
      if (flatShade) {
        if (j !== 0) this.tri(a[0], a[1], a[2], d[0], d[1], d[2], b[0], b[1], b[2], L(a[1]), L(d[1]), L(b[1]));
        if (j !== hSeg - 1) this.tri(b[0], b[1], b[2], d[0], d[1], d[2], c[0], c[1], c[2], L(b[1]), L(d[1]), L(c[1]));
      }
    }
    return this;
  }
  /** XY 平面のトーラス（Z 方向を向くリング）— 円形ゲート用 */
  torus(R: number, r: number, seg = 24, tubeSeg = 6) {
    seg = this.segs(seg); tubeSeg = this.segs(tubeSeg);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      for (let j = 0; j < tubeSeg; j++) {
        const b0 = (j / tubeSeg) * Math.PI * 2, b1 = ((j + 1) / tubeSeg) * Math.PI * 2;
        const P = (a: number, b: number) => [Math.cos(a) * (R + r * Math.cos(b)), Math.sin(a) * (R + r * Math.cos(b)), r * Math.sin(b)];
        this.quad(P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1));
      }
    }
    return this;
  }
  /** 回転体（profile: [半径, 高さ][]） */
  lathe(profile: [number, number][], seg = 10) {
    seg = this.segs(seg);
    const lo = 1 - this.shade;
    const hMax = Math.max(...profile.map((p) => p[1])) || 1;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      for (let j = 0; j < profile.length - 1; j++) {
        const [r0, y0] = profile[j], [r1, y1] = profile[j + 1];
        const l0 = lo + (1 - lo) * (y0 / hMax), l1 = lo + (1 - lo) * (y1 / hMax);
        const A = [Math.cos(a0) * r0, y0, Math.sin(a0) * r0], B = [Math.cos(a0) * r1, y1, Math.sin(a0) * r1];
        const C = [Math.cos(a1) * r1, y1, Math.sin(a1) * r1], D = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0];
        if (r0 < 1e-5) this.tri(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], l0, l1, l1);
        else if (r1 < 1e-5) this.tri(A[0], A[1], A[2], B[0], B[1], B[2], D[0], D[1], D[2], l0, l1, l0);
        else this.quad(A, B, C, D, l0, l1, l1, l0);
      }
    }
    return this;
  }
  /** 角を落とした多角柱（建物・岩など） n角形 */
  prism(r: number, h: number, sides = 6, topScale = 1) {
    return this.cylinder(r, r * topScale, h, sides, true);
  }
  /** Z 方向を向く矩形フレーム（中心原点、内寸 w×h、太さ t、奥行 d） */
  frame(w: number, h: number, t: number, d: number) {
    this.push().translate(0, h / 2 + t / 2, 0).box(w + t * 2, t, d).pop();
    this.push().translate(0, -h / 2 - t / 2, 0).box(w + t * 2, t, d).pop();
    this.push().translate(-w / 2 - t / 2, 0, 0).box(t, h, d).pop();
    this.push().translate(w / 2 + t / 2, 0, 0).box(t, h, d).pop();
    return this;
  }
  /** 水平な平面（上向き） */
  plane(w: number, d: number) {
    const x = w / 2, z = d / 2;
    return this.quad([-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z]);
  }
  /** 他のビルダーを現在の変換で取り込む */
  merge(o: MeshBuilder) {
    const base = this.vertexCount, m = this.m;
    for (let i = 0; i < o.pos.length; i += 3) {
      const x = o.pos[i], y = o.pos[i + 1], z = o.pos[i + 2];
      this.pos.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
      const nx = o.nor[i], ny = o.nor[i + 1], nz = o.nor[i + 2];
      let ax = m[0] * nx + m[4] * ny + m[8] * nz, ay = m[1] * nx + m[5] * ny + m[9] * nz, az = m[2] * nx + m[6] * ny + m[10] * nz;
      const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
      this.nor.push(ax, ay, az);
    }
    for (const c of o.col) this.col.push(c);
    for (const i of o.idx) this.idx.push(i + base);
    return this;
  }
  /** 既存頂点の色を一括で調整（関数で変換） */
  build(): MeshData {
    const positions = new Float32Array(this.pos);
    let minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      if (x < minx) minx = x; if (y < miny) miny = y; if (z < minz) minz = z;
      if (x > maxx) maxx = x; if (y > maxy) maxy = y; if (z > maxz) maxz = z;
    }
    if (!positions.length) { minx = miny = minz = maxx = maxy = maxz = 0; }
    const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2, cz = (minz + maxz) / 2;
    let r = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const d = Math.hypot(positions[i] - cx, positions[i + 1] - cy, positions[i + 2] - cz);
      if (d > r) r = d;
    }
    const normals = new Float32Array(this.nor);
    if (this.autoSmooth > 0) smoothNormals(positions, normals, this.autoSmooth);
    return {
      positions, normals, colors: new Uint8Array(this.col),
      indices: new Uint32Array(this.idx), center: [cx, cy, cz], radius: r,
    };
  }
  clear() { this.pos = []; this.nor = []; this.col = []; this.idx = []; mat4.identity(this.m); this.stack = []; return this; }
}

/** 色を明るさ係数でずらすユーティリティ */
export function shadeColor(hex: string | number, k: number): RGB {
  const [r, g, b] = hexToRgb(hex);
  return [Math.min(1, r * k), Math.min(1, g * k), Math.min(1, b * k)];
}
export function mixColor(a: string | number, b: string | number, t: number): RGB {
  const A = hexToRgb(a), B = hexToRgb(b);
  return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
}

/** 位置が同じ頂点の法線を、角度のしきい値の範囲でまとめて平均する（ポリゴン感を減らす） */
export function smoothNormals(pos: Float32Array, nor: Float32Array, cosLimit: number) {
  const n = pos.length / 3;
  if (n < 3) return;
  const q = 1000; // 1mm 単位で同じ位置とみなす
  const map = new Map<number, number[]>();
  const qp = new Int32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = Math.round(pos[i * 3] * q), y = Math.round(pos[i * 3 + 1] * q), z = Math.round(pos[i * 3 + 2] * q);
    qp[i * 3] = x; qp[i * 3 + 1] = y; qp[i * 3 + 2] = z;
    const k = ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) | 0;
    let a = map.get(k); if (!a) { a = []; map.set(k, a); } a.push(i);
  }
  const out = new Float32Array(nor.length);
  for (const group of map.values()) {
    for (const i of group) {
      const ix = nor[i * 3], iy = nor[i * 3 + 1], iz = nor[i * 3 + 2];
      let sx = 0, sy = 0, sz = 0;
      for (const j of group) {
        if (qp[i * 3] !== qp[j * 3] || qp[i * 3 + 1] !== qp[j * 3 + 1] || qp[i * 3 + 2] !== qp[j * 3 + 2]) continue;
        const jx = nor[j * 3], jy = nor[j * 3 + 1], jz = nor[j * 3 + 2];
        if (ix * jx + iy * jy + iz * jz >= cosLimit) { sx += jx; sy += jy; sz += jz; }
      }
      const l = Math.hypot(sx, sy, sz) || 1;
      out[i * 3] = sx / l; out[i * 3 + 1] = sy / l; out[i * 3 + 2] = sz / l;
    }
  }
  nor.set(out);
}
