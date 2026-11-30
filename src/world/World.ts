// =============================================================
//  World.ts — 当たり判定ワールド（地形ハイトフィールド＋コライダー＋風）
//  ・静的コライダーは空間ハッシュで管理
//  ・動くコライダー（風車の羽など）は dynamic に登録し毎フレーム更新
// =============================================================
import { Vec3, Quat, clamp } from '../engine/math';

export type ColliderKind = 'box' | 'sphere' | 'cyl';
const tmpP = new Vec3(), tmpL = new Vec3(), tmpU = new Vec3();

export interface Collider {
  kind: ColliderKind;
  /** box: 中心 / sphere: 中心 / cyl: 底面中心 */
  c: Vec3;
  /** box: 半径(half extents) / sphere: x=半径 / cyl: x=半径, y=高さ */
  h: Vec3;
  /** box の回転（なければ軸並行） */
  q?: Quat;
  qi?: Quat;
  /** 識別用タグ（'gate', 'building', 'tree'...） */
  tag?: string;
  /** 反発係数 */
  bounce?: number;
  /** 衝突時ダメージ倍率 */
  damage?: number;
  /** 通り抜け可能（ゴースト中など）なら判定しない */
  disabled?: boolean;
  id?: number;
}

export interface WindZone {
  /** 円柱形の風域 */
  c: Vec3; r: number; h: number;
  v: Vec3;
  gust?: number | boolean;
  tag?: string;
}

export interface HitResult {
  normal: Vec3;
  depth: number;
  collider: Collider | null;
  terrain: boolean;
  water: boolean;
}

const _p = new Vec3(), _l = new Vec3();

export class World {
  colliders: Collider[] = [];
  dynamic: Collider[] = [];
  winds: WindZone[] = [];
  globalWind = new Vec3();
  gustStrength = 0;
  waterLevel = -1000;
  /** 飛行可能範囲（境界: 中心からの水平半径 / 最高高度） */
  boundsRadius = 900;
  boundsCenter = new Vec3();
  ceiling = 220;
  time = 0;

  private cell = 24;
  private grid = new Map<number, Collider[]>();
  // ハイトフィールド
  private hf: Float32Array | null = null;
  private hfN = 0;
  private hfSize = 0;
  private hfMin = 0;
  heightFn: ((x: number, z: number) => number) | null = null;
  private nextId = 1;

  /** 地形関数をグリッド化（高速参照） */
  setTerrain(fn: (x: number, z: number) => number, size: number, n = 256) {
    this.heightFn = fn;
    this.hfN = n; this.hfSize = size; this.hfMin = -size / 2;
    this.hf = new Float32Array((n + 1) * (n + 1));
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      this.hf[j * (n + 1) + i] = fn(this.hfMin + (i / n) * size, this.hfMin + (j / n) * size);
    }
  }
  groundHeight(x: number, z: number): number {
    if (!this.hf) return 0;
    const n = this.hfN;
    const fx = ((x - this.hfMin) / this.hfSize) * n, fz = ((z - this.hfMin) / this.hfSize) * n;
    if (fx < 0 || fz < 0 || fx >= n || fz >= n) return this.heightFn ? this.heightFn(x, z) : 0;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const w = n + 1, h = this.hf;
    const a = h[j * w + i], b = h[j * w + i + 1], c = h[(j + 1) * w + i], d = h[(j + 1) * w + i + 1];
    // 三角形分割に合わせた補間
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  /** 地面または水面の高さ */
  floorHeight(x: number, z: number) { return Math.max(this.groundHeight(x, z), this.waterLevel); }
  /**
   * 機体の真下で着地できる面の高さ：地面・水面に加えて、建物の屋上・展望台・台の上（箱と円柱の上面）。
   * 機体の高さ y より上の面（すぐ上の天井など）は含めない。動く物・ゲートは対象外。
   */
  private supCand: Collider[] = [];
  supportHeight(x: number, y: number, z: number, r = 0.3) {
    let best = this.floorHeight(x, z);
    tmpP.set(x, y, z);
    this.query(tmpP, r + 0.5, this.supCand);
    for (const c of this.supCand) {
      if (c.tag === 'gate') continue;
      let top = -Infinity;
      if (c.kind === 'box') {
        // 上面がほぼ水平な箱だけ（ヨー回転は可、傾いた箱は対象外）
        tmpL.set(x - c.c.x, 0, z - c.c.z);
        if (c.qi) { tmpL.applyQuat(c.qi); const up = tmpU.set(0, 1, 0).applyQuat(c.q!); if (up.y < 0.97) continue; }
        if (Math.abs(tmpL.x) <= c.h.x + r * 0.5 && Math.abs(tmpL.z) <= c.h.z + r * 0.5) top = c.c.y + c.h.y;
      } else if (c.kind === 'cyl') {
        if (Math.hypot(x - c.c.x, z - c.c.z) <= c.h.x + r * 0.5) top = c.c.y + c.h.y;
      }
      if (top > best && top <= y + 0.05) best = top;
    }
    return best;
  }

  add(c: Collider) {
    c.id = this.nextId++;
    if (c.q) c.qi = c.q.clone().invert();
    this.colliders.push(c);
    const r = this.boundRadius(c);
    const cx = c.kind === 'cyl' ? c.c.x : c.c.x, cz = c.c.z;
    const x0 = Math.floor((cx - r) / this.cell), x1 = Math.floor((cx + r) / this.cell);
    const z0 = Math.floor((cz - r) / this.cell), z1 = Math.floor((cz + r) / this.cell);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const k = this.key(x, z);
      let arr = this.grid.get(k);
      if (!arr) { arr = []; this.grid.set(k, arr); }
      arr.push(c);
    }
    return c;
  }
  addBox(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw = 0, tag?: string) {
    const q = yaw ? new Quat().setAxisAngle(0, 1, 0, yaw) : undefined;
    return this.add({ kind: 'box', c: new Vec3(cx, cy, cz), h: new Vec3(hx, hy, hz), q, tag });
  }
  addCyl(cx: number, cy: number, cz: number, r: number, h: number, tag?: string) {
    return this.add({ kind: 'cyl', c: new Vec3(cx, cy, cz), h: new Vec3(r, h, 0), tag });
  }
  addSphere(cx: number, cy: number, cz: number, r: number, tag?: string) {
    return this.add({ kind: 'sphere', c: new Vec3(cx, cy, cz), h: new Vec3(r, 0, 0), tag });
  }
  addDynamic(c: Collider) { if (c.q) c.qi = c.q.clone().invert(); this.dynamic.push(c); return c; }
  setDynamicRotation(c: Collider, q: Quat) { c.q = q; c.qi = (c.qi || new Quat()).copy(q).invert(); }

  private key(x: number, z: number) { return ((x + 4096) << 13) | (z + 4096); }
  private boundRadius(c: Collider) {
    if (c.kind === 'sphere') return c.h.x;
    if (c.kind === 'cyl') return c.h.x;
    return Math.hypot(c.h.x, c.h.z) + (c.q ? c.h.y : 0);
  }

  /** 球の周囲にあるコライダー候補 */
  query(p: Vec3, r: number, out: Collider[] = []) {
    out.length = 0;
    const x0 = Math.floor((p.x - r) / this.cell), x1 = Math.floor((p.x + r) / this.cell);
    const z0 = Math.floor((p.z - r) / this.cell), z1 = Math.floor((p.z + r) / this.cell);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const arr = this.grid.get(this.key(x, z));
      if (arr) for (const c of arr) if (!out.includes(c)) out.push(c);
    }
    for (const c of this.dynamic) out.push(c);
    return out;
  }

  /** 球とコライダーの判定。押し出し法線と深さを返す */
  sphereVs(c: Collider, p: Vec3, r: number, out: HitResult): boolean {
    if (c.disabled) return false;
    if (c.kind === 'sphere') {
      _l.copy(p).sub(c.c);
      const d = _l.len(), rr = r + c.h.x;
      if (d >= rr) return false;
      out.normal.copy(d > 1e-6 ? _l.scale(1 / d) : _l.set(0, 1, 0)); out.depth = rr - d; return true;
    }
    if (c.kind === 'cyl') {
      const top = c.c.y + c.h.y;
      if (p.y > top + r || p.y < c.c.y - r) return false;
      const dx = p.x - c.c.x, dz = p.z - c.c.z, d = Math.hypot(dx, dz);
      const rr = c.h.x + r;
      if (d >= rr) return false;
      const side = rr - d;
      const up = top + r - p.y;
      if (up < side && p.y > top - 0.2) { out.normal.set(0, 1, 0); out.depth = up; }
      else { out.normal.set(d > 1e-6 ? dx / d : 1, 0, d > 1e-6 ? dz / d : 0); out.depth = side; }
      return true;
    }
    // box (OBB)
    _l.copy(p).sub(c.c);
    if (c.qi) _l.applyQuat(c.qi);
    const hx = c.h.x, hy = c.h.y, hz = c.h.z;
    const qx = clamp(_l.x, -hx, hx), qy = clamp(_l.y, -hy, hy), qz = clamp(_l.z, -hz, hz);
    let nx = _l.x - qx, ny = _l.y - qy, nz = _l.z - qz;
    const d2 = nx * nx + ny * ny + nz * nz;
    if (d2 > r * r) return false;
    if (d2 > 1e-10) {
      const d = Math.sqrt(d2); nx /= d; ny /= d; nz /= d; out.depth = r - d;
    } else {
      // 中心が箱の内部：最も浅い面から押し出す
      const dx = hx - Math.abs(_l.x), dy = hy - Math.abs(_l.y), dz = hz - Math.abs(_l.z);
      if (dx < dy && dx < dz) { nx = Math.sign(_l.x) || 1; ny = nz = 0; out.depth = dx + r; }
      else if (dy < dz) { ny = Math.sign(_l.y) || 1; nx = nz = 0; out.depth = dy + r; }
      else { nz = Math.sign(_l.z) || 1; nx = ny = 0; out.depth = dz + r; }
    }
    out.normal.set(nx, ny, nz);
    if (c.q) out.normal.applyQuat(c.q);
    return true;
  }

  private cand: Collider[] = [];
  /**
   * 球を押し出して衝突を解決。衝突があれば最も強いヒットを返す。
   * ghostTags に含まれるタグは無視（ゴーストモジュール等）
   */
  /** groundR：地面（地形）との接触だけに使う半径。機体は横に広い（プロペラガード）ので、地面には胴体の高さで接する */
  resolveSphere(p: Vec3, vel: Vec3, r: number, ignoreTag?: string, groundR = r): { impact: number; hit: HitResult | null } {
    let maxImpact = 0;
    let best: HitResult | null = null;
    const hit: HitResult = { normal: new Vec3(), depth: 0, collider: null, terrain: false, water: false };
    for (let iter = 0; iter < 3; iter++) {
      let any = false;
      this.query(p, r + 1, this.cand);
      for (const c of this.cand) {
        if (ignoreTag && c.tag === ignoreTag) continue;
        if (this.sphereVs(c, p, r, hit)) {
          any = true;
          p.addScaled(hit.normal, hit.depth + 0.001);
          const vn = vel.dot(hit.normal);
          if (vn < 0) {
            const b = c.bounce ?? 0.35;
            vel.addScaled(hit.normal, -vn * (1 + b));
            // 接線方向の摩擦
            const tvx = vel.x, tvy = vel.y, tvz = vel.z;
            vel.set(tvx * 0.9, tvy * 0.9, tvz * 0.9);
            if (-vn > maxImpact) {
              maxImpact = -vn * (c.damage ?? 1);
              best = { normal: hit.normal.clone(), depth: hit.depth, collider: c, terrain: false, water: false };
            }
          }
        }
      }
      if (!any) break;
    }
    // 地形
    if (this.hf || this.heightFn) {
      const gh = this.groundHeight(p.x, p.z);
      if (p.y - groundR < gh) {
        // 斜面法線
        const e = 0.6;
        const nx = this.groundHeight(p.x - e, p.z) - this.groundHeight(p.x + e, p.z);
        const nz = this.groundHeight(p.x, p.z - e) - this.groundHeight(p.x, p.z + e);
        const n = _p.set(nx, 2 * e, nz).normalize();
        p.y = gh + groundR;
        const vn = vel.dot(n);
        if (vn < 0) {
          vel.addScaled(n, -vn * 1.25);
          vel.scale(0.85);
          // 斜面（急な崖）への衝突はダメージ判定
          if (-vn > maxImpact && n.y < 0.85) { maxImpact = -vn; best = { normal: n.clone(), depth: 0, collider: null, terrain: true, water: false }; }
        }
      }
    }
    // 水面
    if (p.y - r * 0.5 < this.waterLevel) {
      const vn = -vel.y;
      p.y = this.waterLevel + r * 0.5;
      if (vel.y < 0) vel.y = -vel.y * 0.2;
      vel.x *= 0.8; vel.z *= 0.8;
      best = { normal: new Vec3(0, 1, 0), depth: 0, collider: null, terrain: false, water: true };
      maxImpact = Math.max(maxImpact, vn);
    }
    // 飛行範囲（見えない壁）
    const dx = p.x - this.boundsCenter.x, dz = p.z - this.boundsCenter.z, d = Math.hypot(dx, dz);
    if (d > this.boundsRadius) {
      p.x = this.boundsCenter.x + (dx / d) * this.boundsRadius;
      p.z = this.boundsCenter.z + (dz / d) * this.boundsRadius;
      const vn = (vel.x * dx + vel.z * dz) / d;
      if (vn > 0) { vel.x -= (dx / d) * vn * 1.2; vel.z -= (dz / d) * vn * 1.2; }
    }
    if (p.y > this.ceiling) { p.y = this.ceiling; if (vel.y > 0) vel.y = 0; }
    return { impact: maxImpact, hit: best };
  }

  /** レイキャスト（AI・写真の遮蔽判定）。当たった距離、なければ Infinity */
  /** 直近の raycast で当たったもの（'terrain' / 'water' / コライダーのタグ。AI・デバッグ用） */
  lastRayHit = '';
  raycast(o: Vec3, dir: Vec3, maxDist: number, ignoreTag?: string): number {
    let best = maxDist;
    this.lastRayHit = '';
    // ブロードフェーズ: レイに沿ってセルを列挙（簡易：区間ごとに球クエリ）
    const steps = Math.ceil(maxDist / this.cell) + 1;
    const seen = new Set<Collider>();
    for (let i = 0; i < steps; i++) {
      const t = Math.min(maxDist, i * this.cell);
      _p.copy(o).addScaled(dir, t);
      this.query(_p, this.cell, this.cand);
      for (const c of this.cand) {
        if (seen.has(c) || c.disabled || (ignoreTag && c.tag === ignoreTag)) continue;
        seen.add(c);
        const d = this.rayVs(c, o, dir);
        if (d >= 0 && d < best) { best = d; this.lastRayHit = c.tag || c.kind; }
      }
      if (best < t) break;
    }
    // 地形
    if (this.hf) {
      const step = 2;
      let prevAbove = true;
      for (let t = 0; t < best; t += step) {
        const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
        const above = y > this.groundHeight(x, z);
        if (!above && prevAbove) { const nb = Math.max(0, t - step * 0.5); if (nb < best) { best = nb; this.lastRayHit = 'terrain'; } break; }
        prevAbove = above;
      }
    }
    if (dir.y < 0 && o.y > this.waterLevel) {
      const t = (this.waterLevel - o.y) / dir.y;
      if (t < best) { best = t; this.lastRayHit = 'water'; }
    }
    return best >= maxDist ? Infinity : best;
  }
  private rayVs(c: Collider, o: Vec3, d: Vec3): number {
    if (c.kind === 'sphere') {
      _l.copy(o).sub(c.c);
      const b = _l.dot(d), cc = _l.lenSq() - c.h.x * c.h.x;
      const disc = b * b - cc;
      if (disc < 0) return -1;
      const t = -b - Math.sqrt(disc);
      return t >= 0 ? t : (cc < 0 ? 0 : -1);
    }
    let lo: Vec3, ld: Vec3, hx: number, hy: number, hz: number;
    if (c.kind === 'cyl') {
      lo = _l.copy(o).sub(c.c); lo.y -= c.h.y / 2;
      ld = _p.copy(d); hx = hz = c.h.x; hy = c.h.y / 2;
    } else {
      lo = _l.copy(o).sub(c.c); ld = _p.copy(d);
      if (c.qi) { lo.applyQuat(c.qi); ld.applyQuat(c.qi); }
      hx = c.h.x; hy = c.h.y; hz = c.h.z;
    }
    let tmin = -Infinity, tmax = Infinity;
    const slab = (oo: number, dd: number, h: number) => {
      if (Math.abs(dd) < 1e-9) return oo >= -h && oo <= h;
      let t1 = (-h - oo) / dd, t2 = (h - oo) / dd;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      return tmin <= tmax;
    };
    if (!slab(lo.x, ld.x, hx) || !slab(lo.y, ld.y, hy) || !slab(lo.z, ld.z, hz)) return -1;
    if (tmax < 0) return -1;
    return tmin >= 0 ? tmin : 0;
  }

  /** 位置の風ベクトル（全体の風 + 風域 + 突風） */
  windAt(p: Vec3, out: Vec3) {
    out.copy(this.globalWind);
    if (this.gustStrength > 0) {
      const g = Math.sin(this.time * 0.7) * Math.sin(this.time * 1.9 + 1) * this.gustStrength;
      out.x += g; out.z += g * 0.5;
    }
    for (const w of this.winds) {
      const dx = p.x - w.c.x, dz = p.z - w.c.z;
      if (p.y < w.c.y || p.y > w.c.y + w.h) continue;
      const d = Math.hypot(dx, dz);
      if (d > w.r) continue;
      const k = 1 - (d / w.r) * 0.5;
      const gust = w.gust ? 0.6 + 0.4 * Math.sin(this.time * 2.3 + w.c.x) : 1;
      out.addScaled(w.v, k * gust);
    }
    return out;
  }
  clear() {
    this.colliders = []; this.dynamic = []; this.winds = []; this.grid.clear(); this.hf = null; this.heightFn = null;
    this.globalWind.set(0, 0, 0); this.gustStrength = 0; this.waterLevel = -1000;
  }
}
