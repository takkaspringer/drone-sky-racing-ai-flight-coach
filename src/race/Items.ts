// =============================================================
//  Items.ts — レースアイテム（キューブ配置・抽選・効果）
// =============================================================
import { Vec3, mat4, Quat, RNG } from '../engine/math';
import { MeshBuilder } from '../engine/geometry';
import type { Renderer, GPUMesh } from '../engine/renderer';
import coursesData from '../../data/courses.json';
import type { DroneEntity } from '../game/DroneEntity';

export type ItemId = 'turbo' | 'shield' | 'ghost' | 'wind' | 'stabilizer' | 'jam' | 'recovery';
export interface ItemInfo { id: ItemId; name: string; icon: string; kind: 'real' | 'fiction'; desc: string; note: string; }
export const ITEMS: ItemInfo[] = coursesData.items as ItemInfo[];
export const itemInfo = (id: ItemId) => ITEMS.find((i) => i.id === id)!;

/** 順位に応じた抽選テーブル（重み） */
const TABLE: Record<'top' | 'mid' | 'back', [ItemId, number][]> = {
  top: [['shield', 30], ['stabilizer', 22], ['recovery', 18], ['wind', 18], ['ghost', 12]],
  mid: [['turbo', 24], ['wind', 20], ['shield', 14], ['jam', 16], ['ghost', 10], ['stabilizer', 10], ['recovery', 6]],
  back: [['turbo', 38], ['wind', 22], ['jam', 20], ['ghost', 10], ['recovery', 10]],
};
export function rollItem(rank: number, total: number, rng: RNG): ItemId {
  const f = total <= 1 ? 0.5 : (rank - 1) / (total - 1);
  const tbl = f < 0.2 ? TABLE.top : f < 0.65 ? TABLE.mid : TABLE.back;
  const sum = tbl.reduce((s, x) => s + x[1], 0);
  let r = rng.next() * sum;
  for (const [id, w] of tbl) { r -= w; if (r <= 0) return id; }
  return tbl[0][0];
}

export interface ItemBox { pos: Vec3; respawn: number; }

export class ItemBoxes {
  boxes: ItemBox[] = [];
  private mesh: GPUMesh;
  private inner: GPUMesh;
  private m = mat4.create();
  private q = new Quat();
  constructor(private r: Renderer) {
    const b = new MeshBuilder();
    b.color('#8fe9ff', 0.9);
    // 辺だけの立方体
    const s = 0.9, t = 0.12;
    for (const [x, y, z, w, h, d] of [[0, s, s, 2 * s, t, t], [0, -s, s, 2 * s, t, t], [0, s, -s, 2 * s, t, t], [0, -s, -s, 2 * s, t, t], [s, 0, s, t, 2 * s, t], [-s, 0, s, t, 2 * s, t], [s, 0, -s, t, 2 * s, t], [-s, 0, -s, t, 2 * s, t], [s, s, 0, t, t, 2 * s], [-s, s, 0, t, t, 2 * s], [s, -s, 0, t, t, 2 * s], [-s, -s, 0, t, t, 2 * s]])
      b.push().translate(x, y, z).box(w, h, d).pop();
    this.mesh = r.createMesh(b.build());
    const c = new MeshBuilder();
    c.color('#ffffff', 1);
    // 「？」マーク風の形
    c.push().translate(0, 0.35, 0).scale(1, 1, 0.4).torus(0.32, 0.1, 10, 4).pop();
    c.push().translate(0.0, -0.1, 0).box(0.18, 0.35, 0.18).pop();
    c.push().translate(0, -0.5, 0).box(0.2, 0.2, 0.2).pop();
    this.inner = r.createMesh(c.build());
    this.mesh.castShadow = false;
  }
  add(p: Vec3) { this.boxes.push({ pos: p.clone(), respawn: 0 }); }
  update(dt: number) { for (const b of this.boxes) if (b.respawn > 0) b.respawn -= dt; }
  /** 取得判定 */
  check(d: DroneEntity): boolean {
    const p = d.state.pos;
    for (const b of this.boxes) {
      if (b.respawn > 0) continue;
      if (Math.abs(b.pos.x - p.x) < 2.6 && Math.abs(b.pos.y - p.y) < 2.6 && Math.abs(b.pos.z - p.z) < 2.6) { b.respawn = 4; return true; }
    }
    return false;
  }
  render(t: number, cam: Vec3) {
    for (const b of this.boxes) {
      if (b.respawn > 0) continue;
      if (b.pos.dist(cam) > 260) continue;
      this.q.setYawPitchRoll(t * 1.4, 0.5, t * 0.7);
      const s = 1 + Math.sin(t * 4 + b.pos.x) * 0.06;
      mat4.compose(this.m, b.pos, this.q, s, s, s);
      this.r.drawAdditive(this.mesh, this.m, [0.6, 0.95, 1, 0.9], 1);
      this.q.setAxisAngle(0, 1, 0, t * 2);
      mat4.compose(this.m, b.pos, this.q, 1.1, 1.1, 1.1);
      this.r.draw(this.inner, this.m, [1, 0.85, 0.3, 1], 1.2);
    }
  }
  dispose() { this.r.disposeMesh(this.mesh); this.r.disposeMesh(this.inner); }
}
