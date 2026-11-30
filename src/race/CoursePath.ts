// =============================================================
//  CoursePath.ts — コースの中心線（閉じた Catmull-Rom スプライン）
//  ・一定間隔のサンプル列、累積距離、接線
//  ・最近傍探索（2D グリッド）、進行度トラッキング
// =============================================================
import { Vec3, catmull } from '../engine/math';

export interface PathSample { p: Vec3; t: Vec3; s: number; }

export class CoursePath {
  samples: PathSample[] = [];
  length = 0;
  closed: boolean;
  private grid = new Map<number, number[]>();
  private cell = 20;

  constructor(points: [number, number, number][], closed = true, spacing = 2) {
    this.closed = closed;
    const pts = points.map((p) => new Vec3(p[0], p[1], p[2]));
    const n = pts.length;
    const segs = closed ? n : n - 1;
    const tmp = new Vec3();
    const raw: Vec3[] = [];
    for (let i = 0; i < segs; i++) {
      const p0 = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[closed ? (i + 2) % n : Math.min(n - 1, i + 2)];
      const segLen = p1.dist(p2);
      const steps = Math.max(4, Math.ceil(segLen / (spacing * 0.5)));
      for (let k = 0; k < steps; k++) raw.push(catmull(p0, p1, p2, p3, k / steps, tmp).clone());
    }
    if (!closed) raw.push(pts[n - 1].clone());
    // 等間隔に再サンプリング
    let acc = 0;
    this.samples.push({ p: raw[0].clone(), t: new Vec3(), s: 0 });
    let last = raw[0];
    for (let i = 1; i < raw.length + (closed ? 1 : 0); i++) {
      const cur = raw[i % raw.length];
      const d = last.dist(cur);
      acc += d;
      if (acc >= spacing) {
        const s = this.samples[this.samples.length - 1].s + acc;
        this.samples.push({ p: cur.clone(), t: new Vec3(), s });
        acc = 0;
      }
      last = cur;
    }
    if (closed) {
      const lastS = this.samples[this.samples.length - 1];
      this.length = lastS.s + lastS.p.dist(this.samples[0].p);
    } else this.length = this.samples[this.samples.length - 1].s;
    const N = this.samples.length;
    for (let i = 0; i < N; i++) {
      const a = this.samples[closed ? (i - 1 + N) % N : Math.max(0, i - 1)].p, b = this.samples[closed ? (i + 1) % N : Math.min(N - 1, i + 1)].p;
      this.samples[i].t.copy(b).sub(a).normalize();
    }
    for (let i = 0; i < N; i++) {
      const p = this.samples[i].p;
      const k = this.key(Math.floor(p.x / this.cell), Math.floor(p.z / this.cell));
      let arr = this.grid.get(k); if (!arr) { arr = []; this.grid.set(k, arr); } arr.push(i);
    }
  }
  private key(x: number, z: number) { return ((x + 2048) << 12) | (z + 2048); }

  /** s（距離）位置のサンプル（補間なし、近いもの） */
  at(s: number): PathSample {
    const L = this.length;
    if (this.closed) s = ((s % L) + L) % L; else s = Math.max(0, Math.min(L, s));
    const N = this.samples.length;
    let i = Math.floor((s / L) * N);
    i = Math.max(0, Math.min(N - 1, i));
    while (i < N - 1 && this.samples[i + 1].s <= s) i++;
    while (i > 0 && this.samples[i].s > s) i--;
    return this.samples[i];
  }
  /** s 位置の補間座標 */
  pointAt(s: number, out = new Vec3()) {
    const L = this.length;
    if (this.closed) s = ((s % L) + L) % L;
    const a = this.at(s);
    const i = this.samples.indexOf(a);
    const b = this.samples[(i + 1) % this.samples.length];
    const segLen = (i + 1 < this.samples.length ? b.s : L) - a.s || 1;
    const t = Math.max(0, Math.min(1, (s - a.s) / segLen));
    return out.copy(a.p).lerpTo(b.p, t);
  }

  /** XZ 平面で最も近いサンプル（地形の削り込み等に使用） */
  nearest2D(x: number, z: number, maxR = 60): { i: number; d: number } {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    const rr = Math.ceil(maxR / this.cell);
    let best = -1, bd = Infinity;
    for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
      const arr = this.grid.get(this.key(cx + dx, cz + dz));
      if (!arr) continue;
      for (const i of arr) {
        const p = this.samples[i].p;
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    }
    return { i: best, d: Math.sqrt(bd) };
  }
  /** 3D で最も近いサンプル（前回のインデックス付近を優先探索） */
  track(p: Vec3, hint: number, window = 40): number {
    const N = this.samples.length;
    let best = hint, bd = Infinity;
    window = Math.min(window, Math.floor(N / 2));
    for (let k = -window; k <= window; k++) {
      let i = hint + k;
      if (this.closed) i = ((i % N) + N) % N; else if (i < 0 || i >= N) continue;
      const q = this.samples[i].p;
      const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 * 0.5 + (q.z - p.z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    // 大きく外れた場合は全探索
    if (bd > 60 * 60) {
      for (let i = 0; i < N; i++) {
        const q = this.samples[i].p;
        const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 * 0.5 + (q.z - p.z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
  }
  /** 区間の曲率（先の方向変化量 rad / m） */
  curvatureAhead(s: number, dist: number) {
    const a = this.at(s).t, b = this.at(s + dist).t;
    const ang = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)));
    return ang / Math.max(1, dist);
  }
  /** s を [0,L) に */
  wrap(s: number) { const L = this.length; return this.closed ? ((s % L) + L) % L : s; }
  /** a→b の前向き距離 */
  ahead(a: number, b: number) { const d = b - a; return this.closed ? ((d % this.length) + this.length) % this.length : d; }
}
