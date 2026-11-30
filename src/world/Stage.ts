// =============================================================
//  Stage.ts — ステージ（3D描画 + 当たり判定 + 環境）の基底クラス
//  ・静的ジオメトリはチャンク単位で結合（ドローコール削減・視錐台カリング）
//  ・地形はハイトフィールド関数から生成
//  ・ステージ破棄時に GPU リソースを解放
// =============================================================
import { MeshBuilder } from '../engine/geometry';
import { Renderer, GPUMesh, Environment, SignMesh } from '../engine/renderer';
import { Vec3, Quat, mat4, Mat4, RNG } from '../engine/math';
import { World } from './World';
import * as P from './props';

export interface Landmark {
  id: string;
  name: string;
  pos: Vec3;
  /** 写真評価の推奨距離範囲 */
  dist?: [number, number];
  /** 撮影推奨方向（被写体→カメラの方位, rad）と許容幅 */
  facing?: number;
  facingTol?: number;
  radius?: number;
}

export interface DynamicObj {
  mesh: GPUMesh;
  matrix: Mat4;
  update?: (t: number, dt: number, m: Mat4) => void;
  additive?: boolean;
  translucent?: boolean;
  tint?: number[];
  emis?: number;
  visible?: boolean;
}

export interface SignObj { mesh: SignMesh; matrix: Mat4; offset: [number, number]; speed: [number, number]; bright: number; }

export interface MinimapShape { type: 'rect' | 'circle' | 'poly'; x: number; z: number; w?: number; d?: number; r?: number; yaw?: number; color: string; pts?: [number, number][] }

export abstract class Stage {
  abstract id: string;
  abstract name: string;
  env!: Environment;
  world = new World();
  size = 1200;
  terrainRes = 200;
  protected renderer!: Renderer;
  protected chunks = new Map<string, MeshBuilder>();
  private chunkMeshes: GPUMesh[] = [];
  private swayChunks = new Map<string, MeshBuilder>();
  dynamics: DynamicObj[] = [];
  signs: SignObj[] = [];
  landmarks: Landmark[] = [];
  /** ミニマップ用の図形（建物・道など） */
  mapShapes: MinimapShape[] = [];
  spawn = new Vec3(0, 2, 0);
  spawnYaw = 0;
  /** 環境音の種類 */
  ambience: 'beach' | 'city' | 'mountain' | 'indoor' | 'park' | 'forest' = 'park';
  rng = new RNG(12345);
  chunkSize = 160;
  /** 描画用の追加メッシュ（ゲート等は各モードが管理） */
  time = 0;

  abstract heightAt(x: number, z: number): number;
  /** 草むら・野の花の群生の数（0 で無し）。各ステージのコンストラクタで設定 */
  meadowClusters = 0;
  /** 地形の色 */
  abstract terrainColor(x: number, z: number, h: number, slope: number): [number, number, number];
  protected abstract buildScene(): void;
  /** buildScene の後に呼ばれる（派生クラスの共通処理用） */
  protected afterScene() {}

  build(r: Renderer) {
    this.renderer = r;
    // コンストラクタで決めた水面の高さは clear() で消えないように保持する
    const wl = this.world.waterLevel;
    this.world.clear();
    this.world.waterLevel = wl;
    this.world.setTerrain((x, z) => this.heightAt(x, z), this.size, this.terrainRes);
    this.buildTerrain();
    this.buildScene();
    if (this.meadowClusters > 0) {
      this.meadow(this.meadowClusters, 4242, { per: 16, radius: 9 });
      // スタート地点のまわりは密に（最初に目に入る景色。発着パッドの上は避ける）
      const sx = this.spawn.x, sz = this.spawn.z;
      this.meadow(70, 777, { per: 18, radius: 8, cx: sx, cz: sz, area: 150, avoid: (x, z) => Math.hypot(x - sx, z - sz) < 9 });
    }
    this.afterScene();
    this.flush();
  }

  /** 指定座標のチャンクのビルダーを取得 */
  at(x: number, z: number, sway = false) {
    const k = `${Math.floor(x / this.chunkSize)},${Math.floor(z / this.chunkSize)}`;
    const map = sway ? this.swayChunks : this.chunks;
    let b = map.get(k);
    if (!b) { b = new MeshBuilder(); map.set(k, b); }
    return b;
  }
  /** ビルダーに位置・回転を設定して描画関数を実行 */
  place(x: number, y: number, z: number, yaw: number, fn: (b: MeshBuilder) => void, scale = 1, sway = false) {
    const b = this.at(x, z, sway);
    b.push().translate(x, y, z).rotateY(yaw);
    if (scale !== 1) b.scale(scale);
    fn(b);
    b.pop();
    return b;
  }
  /** 地面に置く */
  /**
   * 草むら・野の花を群生させて地面の単調さをなくす（風で揺れるチャンクに入れる）。
   * 緑色でゆるやかな地面だけに置く（道・砂浜・岩肌・水中には置かない）。
   */
  protected meadow(clusters: number, seed: number, opts: { radius?: number; per?: number; flowers?: string[]; area?: number; cx?: number; cz?: number; avoid?: (x: number, z: number) => boolean } = {}) {
    const rng = new RNG(seed);
    const area = opts.area ?? this.size * 0.92, R = opts.radius ?? 7, per = opts.per ?? 12;
    const flowers = opts.flowers ?? ['#ffffff', '#ffd23f', '#ff8fb8', '#b48cff', '#ff7a5c'];
    const wl = this.world.waterLevel ?? -1e9;
    const ok = (x: number, z: number) => {
      const h = this.heightAt(x, z);
      if (h < wl + 0.6) return -1e9;
      const dx = (this.heightAt(x + 2, z) - this.heightAt(x - 2, z)) / 4, dz = (this.heightAt(x, z + 2) - this.heightAt(x, z - 2)) / 4;
      const slope = (Math.abs(dx) + Math.abs(dz)) * 0.5;
      if (slope > 0.45) return -1e9;
      const c = this.terrainColor(x, z, h, slope);
      if (!(c[1] > c[0] * 1.12 && c[1] > c[2] * 1.15)) return -1e9; // 緑の地面だけ
      if (opts.avoid?.(x, z)) return -1e9;
      return h;
    };
    for (let k = 0; k < clusters; k++) {
      const cx = (opts.cx ?? 0) + rng.range(-area / 2, area / 2), cz = (opts.cz ?? 0) + rng.range(-area / 2, area / 2);
      if (ok(cx, cz) < -1e8) continue;
      const fc = flowers[rng.int(0, flowers.length - 1)];
      const flowerRate = rng.chance(0.55) ? rng.range(0.25, 0.6) : 0.05;
      for (let i = 0; i < per; i++) {
        const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * R;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        const h = ok(x, z);
        if (h < -1e8) continue;
        const isFlower = rng.chance(flowerRate);
        this.place(x, h - 0.05, z, rng.next() * 6.28, (b) => (isFlower ? P.flower(b, rng, fc) : P.grassTuft(b, rng, rng.chance(0.5) ? '#4f9e46' : '#79b84e')), isFlower ? rng.range(1, 1.6) : rng.range(1.3, 2.3), true);
      }
    }
  }

  placeOnGround(x: number, z: number, yaw: number, fn: (b: MeshBuilder) => void, scale = 1, sink = 0.3, sway = false) {
    return this.place(x, this.heightAt(x, z) - sink, z, yaw, fn, scale, sway);
  }

  private buildTerrain() {
    // なめらかな地形：頂点ごとの法線と色（地面の起伏が自然なグラデーションになる）
    const n = this.terrainRes, size = this.size, half = size / 2, step = size / n;
    const N1 = n + 1;
    const hs = new Float32Array(N1 * N1);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) hs[j * N1 + i] = this.heightAt(-half + i * step, -half + j * step);
    // 水面の浅瀬・泡の表現用に高さマップを渡す
    if (this.env.water) this.renderer.setHeightMap(hs, n, size); else this.renderer.setHeightMap(null, 0, 0);
    const H = (i: number, j: number) => hs[Math.min(n, Math.max(0, j)) * N1 + Math.min(n, Math.max(0, i))];
    const nor = new Float32Array(N1 * N1 * 3);
    const col = new Float32Array(N1 * N1 * 3);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      // 法線は 2 つの幅の差分を平均（細かな凹凸で陰影がまだらにならず、大きな地形の形に沿った陰影になる）
      const dx = 0.5 * (H(i + 1, j) - H(i - 1, j)) / (2 * step) + 0.5 * (H(i + 3, j) - H(i - 3, j)) / (6 * step);
      const dz = 0.5 * (H(i, j + 1) - H(i, j - 1)) / (2 * step) + 0.5 * (H(i, j + 3) - H(i, j - 3)) / (6 * step);
      const l = Math.hypot(dx, 1, dz);
      const k = (j * N1 + i) * 3;
      nor[k] = -dx / l; nor[k + 1] = 1 / l; nor[k + 2] = -dz / l;
      const c = this.terrainColor(-half + i * step, -half + j * step, H(i, j), (Math.abs(dx) + Math.abs(dz)) * 0.5);
      // 谷（周囲より低い所）を少し暗く：擬似アンビエントオクルージョン
      const avg = (H(i + 2, j) + H(i - 2, j) + H(i, j + 2) + H(i, j - 2)) / 4;
      const ao = Math.max(0.78, Math.min(1.06, 1 + (H(i, j) - avg) * 0.025));
      col[k] = c[0] * ao; col[k + 1] = c[1] * ao; col[k + 2] = c[2] * ao;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = H(i, j), b = H(i + 1, j), c = H(i, j + 1), d = H(i + 1, j + 1);
      if (Math.max(a, b, c, d) < this.world.waterLevel - 6) continue;
      const x0 = -half + i * step, z0 = -half + j * step;
      const bld = this.at(x0 + step / 2, z0 + step / 2);
      const v = (ii: number, jj: number, h: number) => {
        const k = (jj * N1 + ii) * 3;
        return bld.rawVertex(-half + ii * step, h, -half + jj * step, nor[k], nor[k + 1], nor[k + 2], col[k], col[k + 1], col[k + 2], 0);
      };
      const ia = v(i, j, a), ib = v(i + 1, j, b), ic = v(i, j + 1, c), id = v(i + 1, j + 1, d);
      bld.idx.push(ia, ic, ib, ib, ic, id);
    }
  }

  /** 全ビルダーを GPU メッシュに変換 */
  flush() {
    for (const [, b] of this.chunks) {
      if (!b.vertexCount) continue;
      const m = this.renderer.createMesh(b.build());
      this.chunkMeshes.push(m);
    }
    for (const [, b] of this.swayChunks) {
      if (!b.vertexCount) continue;
      const m = this.renderer.createMesh(b.build());
      m.sway = 1;
      this.chunkMeshes.push(m);
    }
    this.chunks.clear();
    this.swayChunks.clear();
  }
  addDynamic(b: MeshBuilder, update?: DynamicObj['update'], opts: Partial<DynamicObj> = {}) {
    const mesh = this.renderer.createMesh(b.build());
    const d: DynamicObj = { mesh, matrix: mat4.create(), update, visible: true, ...opts };
    this.dynamics.push(d);
    return d;
  }
  addSign(canvas: HTMLCanvasElement, w: number, h: number, pos: Vec3, yaw: number, speed: [number, number] = [0, 0], repeat = 1, bright = 1.4) {
    const mesh = this.renderer.createSign(w, h, canvas, repeat);
    const m = mat4.create();
    mat4.compose(m, pos, new Quat().setAxisAngle(0, 1, 0, yaw));
    const s: SignObj = { mesh, matrix: m, offset: [0, 0], speed, bright };
    this.signs.push(s);
    return s;
  }

  update(dt: number) {
    this.time += dt;
    this.world.time = this.time;
    for (const d of this.dynamics) if (d.update) d.update(this.time, dt, d.matrix);
    for (const s of this.signs) { s.offset[0] = (s.offset[0] + s.speed[0] * dt) % 1; s.offset[1] = (s.offset[1] + s.speed[1] * dt) % 1; }
  }

  render(r: Renderer) {
    for (const m of this.chunkMeshes) r.draw(m);
    for (const d of this.dynamics) {
      if (d.visible === false) continue;
      if (d.additive) r.drawAdditive(d.mesh, d.matrix, d.tint, d.emis ?? 1);
      else if (d.translucent) r.drawTranslucent(d.mesh, d.matrix, d.tint, d.emis ?? 1);
      else r.draw(d.mesh, d.matrix, d.tint, d.emis ?? 1);
    }
    for (const s of this.signs) r.drawSign(s.mesh, s.matrix, s.offset, s.bright);
  }

  dispose() {
    for (const m of this.chunkMeshes) this.renderer.disposeMesh(m);
    for (const d of this.dynamics) this.renderer.disposeMesh(d.mesh);
    for (const s of this.signs) this.renderer.disposeSign(s.mesh);
    this.chunkMeshes = []; this.dynamics = []; this.signs = [];
    this.world.clear();
  }
}

/** 看板用のテキストテクスチャ生成 */
export function makeSignCanvas(lines: string[], bg: string, fg: string, w = 512, h = 128, opts: { font?: string; glow?: string; border?: string } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (opts.border) { g.strokeStyle = opts.border; g.lineWidth = h * 0.06; g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1); }
  g.fillStyle = fg;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lh = h / lines.length;
  lines.forEach((l, i) => {
    g.font = opts.font || `900 ${Math.floor(lh * 0.62)}px "DSR Rounded","M PLUS Rounded 1c","Hiragino Maru Gothic ProN","BIZ UDPGothic","Meiryo",sans-serif`;
    if (opts.glow) { g.shadowColor = opts.glow; g.shadowBlur = lh * 0.25; }
    g.fillText(l, w / 2, lh * (i + 0.5));
  });
  return c;
}
