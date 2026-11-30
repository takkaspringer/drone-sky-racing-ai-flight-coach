// =============================================================
//  Gates.ts — 飛行ゲート（見た目・当たり判定・通過判定）
//  通過判定: 前フレーム→現フレームの線分がゲート面を「正しい向き」に横切り、
//            交点が開口部内にあるとき通過。
// =============================================================
import { Vec3, Quat, mat4, Mat4 } from '../engine/math';
import { MeshBuilder } from '../engine/geometry';
import type { Renderer, GPUMesh } from '../engine/renderer';
import type { World } from '../world/World';

export interface GateDef { pos: Vec3; yaw: number; pitch?: number; w: number; h: number; shape: 'ring' | 'frame'; start?: boolean; narrow?: boolean; s?: number; color?: string }

export class Gate {
  def: GateDef;
  normal = new Vec3();
  right = new Vec3();
  up = new Vec3();
  q = new Quat();
  matrix: Mat4 = mat4.create();
  index = 0;
  constructor(def: GateDef) {
    this.def = def;
    this.q.setYawPitchRoll(def.yaw, def.pitch || 0, 0);
    // 通過方向（ゲートの前方 = -Z）
    this.normal.set(0, 0, -1).applyQuat(this.q);
    this.right.set(1, 0, 0).applyQuat(this.q);
    this.up.set(0, 1, 0).applyQuat(this.q);
    mat4.compose(this.matrix, def.pos, this.q);
  }
  /** a→b の移動でゲートを通過したか */
  crossed(a: Vec3, b: Vec3, margin = 0): boolean {
    const p = this.def.pos, n = this.normal;
    const da = (a.x - p.x) * n.x + (a.y - p.y) * n.y + (a.z - p.z) * n.z;
    const db = (b.x - p.x) * n.x + (b.y - p.y) * n.y + (b.z - p.z) * n.z;
    if (!(da <= 0 && db > 0)) return false;
    const t = da / (da - db);
    const ix = a.x + (b.x - a.x) * t - p.x, iy = a.y + (b.y - a.y) * t - p.y, iz = a.z + (b.z - a.z) * t - p.z;
    const lx = ix * this.right.x + iy * this.right.y + iz * this.right.z;
    const ly = ix * this.up.x + iy * this.up.y + iz * this.up.z;
    return Math.abs(lx) <= this.def.w / 2 + margin && Math.abs(ly) <= this.def.h / 2 + margin;
  }
  /** ゲート面からの符号付き距離 */
  side(p: Vec3) { const c = this.def.pos; return (p.x - c.x) * this.normal.x + (p.y - c.y) * this.normal.y + (p.z - c.z) * this.normal.z; }
  addColliders(world: World) {
    const { w, h, pos } = this.def, t = this.def.shape === 'ring' ? 0.7 : 0.8;
    const yaw = this.def.yaw;
    const add = (lx: number, ly: number, hx: number, hy: number) => {
      const c = new Vec3(lx, ly, 0).applyQuat(this.q).add(pos);
      world.add({ kind: 'box', c, h: new Vec3(hx, hy, 0.4), q: this.q.clone(), tag: 'gate', bounce: 0.4 });
    };
    if (this.def.shape === 'frame') {
      add(-w / 2 - t / 2, 0, t / 2, h / 2 + t);
      add(w / 2 + t / 2, 0, t / 2, h / 2 + t);
      add(0, h / 2 + t / 2, w / 2 + t, t / 2);
      add(0, -h / 2 - t / 2, w / 2 + t, t / 2);
    } else {
      // リングは8つの箱で近似（楕円）
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const rx = w / 2 + t / 2, ry = h / 2 + t / 2;
        const c = new Vec3(Math.cos(a) * rx, Math.sin(a) * ry, 0).applyQuat(this.q).add(pos);
        const segLen = (Math.PI * (rx + ry)) / n;
        const q = this.q.clone().multiply(new Quat().setAxisAngle(0, 0, 1, a + Math.PI / 2));
        world.add({ kind: 'box', c, h: new Vec3(segLen / 2 + 0.2, t / 2, 0.4), q, tag: 'gate', bounce: 0.4 });
      }
    }
    // 支柱（地面まで）— 当たり判定のみ簡易
    void yaw;
  }
}

/** ゲートのメッシュ（枠） */
export function buildGateMesh(def: GateDef, groundY: number): { frame: MeshBuilder; glow: MeshBuilder; arrow: MeshBuilder } {
  const { w, h } = def;
  const frame = new MeshBuilder();
  const base = def.start ? '#ffffff' : def.narrow ? '#ff5a36' : def.color || '#ff6f61';
  const t = def.shape === 'ring' ? 0.7 : 0.8;
  if (def.shape === 'frame') {
    frame.color(base).frame(w, h, t, 1.0);
    // 白黒チェッカーの帯（スタート）
    if (def.start) {
      for (let i = 0; i < 14; i++) frame.color(i % 2 ? '#111111' : '#ffffff').push().translate(-w / 2 + (i + 0.5) * (w / 14), h / 2 + t / 2, 0.52).box(w / 14, t * 0.9, 0.05).pop();
    }
    // 角のライト
    frame.color('#ffd23f', 1);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) frame.push().translate(sx * (w / 2 + t / 2), sy * (h / 2 + t / 2), -0.55).box(0.5, 0.5, 0.1).pop();
  } else {
    frame.color(base).push().scale(1, h / w, 1).torus(w / 2 + t / 2, t / 2, 28, 6).pop();
    frame.color('#ffffff');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      frame.push().translate(Math.cos(a) * (w / 2 + t / 2), Math.sin(a) * (h / 2 + t / 2), 0).box(0.35, 0.35, t + 0.25).pop();
    }
  }
  // 支柱（地面まで）
  const bottom = -h / 2 - t;
  const poleLen = def.pos.y + bottom - groundY;
  if (poleLen > 0.5 && poleLen < 60) {
    frame.color('#e8edf2');
    for (const sx of def.shape === 'frame' ? [-1, 1] : [0]) {
      frame.push().translate(sx * (w / 2 + t / 2), bottom - poleLen, 0).cylinder(0.22, 0.18, poleLen, 6).pop();
    }
    frame.color('#2b2d42').push().translate(0, bottom - poleLen, 0).box(def.shape === 'frame' ? w + 3 : 3, 0.4, 2.4).pop();
  }
  // 内側の光る膜（加算描画）
  const glow = new MeshBuilder();
  glow.color('#ffffff', 1);
  if (def.shape === 'frame') {
    glow.push().translate(0, 0, 0).frame(w - 0.2, h - 0.2, 0.25, 0.3).pop();
  } else {
    glow.push().scale(1, h / w, 1).torus(w / 2 - 0.1, 0.15, 28, 4).pop();
  }
  // 進行方向を示すシェブロン（ゲート上部）
  const arrow = new MeshBuilder();
  arrow.color('#ffffff', 1);
  for (let k = 0; k < 3; k++) {
    arrow.push().translate(0, 0, -k * 0.9);
    arrow.tri(-0.9, 0, 0.4, 0, 0, -0.5, 0, 0.15, 0); arrow.tri(0, 0.15, 0, 0, 0, -0.5, 0.9, 0, 0.4);
    arrow.tri(-0.9, 0, 0.4, 0, 0.15, 0, -0.6, 0.12, 0.55); arrow.tri(0.6, 0.12, 0.55, 0, 0.15, 0, 0.9, 0, 0.4);
    arrow.pop();
  }
  return { frame, glow, arrow };
}

export class GateSet {
  gates: Gate[] = [];
  private frames: GPUMesh[] = [];
  private glows: GPUMesh[] = [];
  private arrow: GPUMesh | null = null;
  private m = mat4.create();
  private tq = new Quat();
  private tv = new Vec3();
  constructor(private r: Renderer) {}
  add(def: GateDef, groundY: number, world: World) {
    const g = new Gate(def);
    g.index = this.gates.length;
    this.gates.push(g);
    const { frame, glow, arrow } = buildGateMesh(def, groundY);
    this.frames.push(this.r.createMesh(frame.build()));
    this.glows.push(this.r.createMesh(glow.build()));
    if (!this.arrow) this.arrow = this.r.createMesh(arrow.build());
    g.addColliders(world);
    return g;
  }
  /** next: 次に通過すべきゲート番号, after: その次 */
  render(next: number, after: number, t: number, color: [number, number, number] = [0.3, 0.9, 1]) {
    const r = this.r;
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      r.draw(this.frames[i], g.matrix);
      const isNext = i === next, isAfter = i === after;
      const pulse = 0.6 + Math.sin(t * 6) * 0.4;
      const tint = isNext ? [color[0], color[1], color[2], 0.55 + pulse * 0.45] : isAfter ? [1, 0.85, 0.3, 0.45] : [0.7, 0.8, 1, 0.12];
      r.drawAdditive(this.glows[i], g.matrix, tint, 1);
      if ((isNext || isAfter) && this.arrow) {
        // ゲート上の矢印（進行方向へ流れるアニメーション）
        for (let k = 0; k < (isNext ? 2 : 1); k++) {
          const off = ((t * 1.5 + k * 0.5) % 1) * 3;
          this.tv.copy(g.normal).scale(off - 1).addScaled(g.up, g.def.h / 2 + 2.2).add(g.def.pos);
          mat4.compose(this.m, this.tv, g.q, 1.6, 1.6, 1.6);
          r.drawAdditive(this.arrow, this.m, isNext ? [1, 0.95, 0.4, 0.9 - off * 0.25] : [1, 1, 1, 0.35], 1);
        }
      }
    }
    void this.tq;
  }
  dispose() {
    for (const m of [...this.frames, ...this.glows]) this.r.disposeMesh(m);
    if (this.arrow) this.r.disposeMesh(this.arrow);
    this.frames = []; this.glows = []; this.gates = []; this.arrow = null;
  }
}
