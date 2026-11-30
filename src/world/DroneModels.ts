// =============================================================
//  DroneModels.ts — 機体の3Dモデル（手続き生成・glTF書き出し対応）
//  機首はローカル -Z。前側の LED は白、後側は赤（向きが分かるように）
// =============================================================
import { MeshBuilder, MeshData } from '../engine/geometry';
import { Vec3 } from '../engine/math';

export interface DroneVisual {
  body: MeshData;
  props: Vec3[];
  propRadius: number;
  /** プロペラの回転方向（1 or -1） */
  propDir: number[];
  scale: number;
}

export interface DroneLook {
  shape: string;
  color: string;
  accent: string;
  glow: string;
  decal?: string;
  /** プロペラの色（未指定は白） */
  prop?: string;
}

function decal(b: MeshBuilder, kind: string | undefined, w: number, z: number, y: number, color: string) {
  if (!kind || kind === 'd_none') return;
  b.color(color);
  b.push().translate(0, y + 0.003, z);
  if (kind === 'd_stripe') { b.push().translate(-w * 0.18, 0, 0).box(w * 0.1, 0.01, w * 0.9).pop(); b.push().translate(w * 0.18, 0, 0).box(w * 0.1, 0.01, w * 0.9).pop(); }
  else if (kind === 'd_star') {
    const R = w * 0.3, r = w * 0.12;
    for (let i = 0; i < 5; i++) {
      const a0 = (i / 5) * Math.PI * 2 - Math.PI / 2, a1 = a0 + Math.PI / 5, a2 = a0 - Math.PI / 5;
      b.tri(0, 0, 0, Math.cos(a2) * r, 0, Math.sin(a2) * r, Math.cos(a0) * R, 0, Math.sin(a0) * R);
      b.tri(0, 0, 0, Math.cos(a0) * R, 0, Math.sin(a0) * R, Math.cos(a1) * r, 0, Math.sin(a1) * r);
    }
  } else if (kind === 'd_number') {
    b.color('#ffffff').box(w * 0.5, 0.008, w * 0.5);
    b.color(color).translate(0, 0.006, 0).box(w * 0.08, 0.01, w * 0.36).translate(-w * 0.06, 0, -w * 0.12).box(w * 0.12, 0.01, w * 0.07);
  } else if (kind === 'd_flame') {
    for (let i = -1; i <= 1; i++) b.tri(i * w * 0.15 - w * 0.08, 0, w * 0.3, i * w * 0.15 + w * 0.08, 0, w * 0.3, i * w * 0.15, 0, -w * 0.25 + Math.abs(i) * w * 0.12);
  } else if (kind === 'd_check') {
    const s = w * 0.12;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if ((i + j) % 2 === 0) b.push().translate(i * s, 0, j * s).box(s, 0.01, s).pop();
  }
  b.pop();
}

function motor(b: MeshBuilder, x: number, z: number, r: number, h: number, top: string) {
  b.push().translate(x, 0, z);
  b.color('#3a3f4a').cylinder(r, r * 0.95, h, 10);
  b.color(top).push().translate(0, h, 0).cylinder(r * 0.6, r * 0.4, h * 0.25, 8).pop();
  b.pop();
}

function led(b: MeshBuilder, x: number, y: number, z: number, color: string, s = 0.05) {
  b.color(color, 1).push().translate(x, y, z).box(s, s, s).pop();
}

export function buildDrone(look: DroneLook): DroneVisual {
  const b = new MeshBuilder();
  b.shade = 0.25;
  const { color, accent, glow } = look;
  const props: Vec3[] = [];
  const propDir: number[] = [];
  let propRadius = 0.22;
  const quad = (arm: number, y: number) => {
    const pts: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    pts.forEach(([sx, sz], i) => { props.push(new Vec3(sx * arm, y, sz * arm)); propDir.push(i % 2 ? 1 : -1); });
  };

  switch (look.shape) {
    case 'guarded': { // 初心者向け：プロペラガード付きの丸いボディ
      const arm = 0.36;
      b.color(color).push().translate(0, 0.02, 0).scale(1, 0.55, 1.1).sphere(0.2, 12, 8).pop();
      b.color(accent).push().translate(0, 0.1, 0.02).scale(1, 0.4, 1).sphere(0.13, 10, 6).pop();
      decal(b, look.decal, 0.28, 0.02, 0.12, accent);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        b.color(sz < 0 ? accent : color).push().translate(sx * arm / 2, 0, sz * arm / 2).rotateY(Math.atan2(sx, sz)).box(0.05, 0.04, arm * 1.45).pop();
        motor(b, sx * arm, sz * arm, 0.045, 0.06, accent);
        // ガード（水平リング）
        b.color(color).push().translate(sx * arm, 0.06, sz * arm).rotateX(Math.PI / 2).torus(0.25, 0.022, 20, 4).pop();
      }
      // カメラ
      b.color('#20242c').push().translate(0, -0.03, -0.2).box(0.1, 0.08, 0.06).pop();
      b.color(glow, 0.8).push().translate(0, -0.03, -0.235).box(0.05, 0.05, 0.01).pop();
      // 脚
      b.color('#e8edf2');
      for (const sx of [-1, 1]) b.push().translate(sx * 0.12, -0.14, 0).box(0.03, 0.03, 0.3).pop();
      quad(arm, 0.075);
      propRadius = 0.22;
      led(b, -0.1, 0.0, -0.21, '#ffffff'); led(b, 0.1, 0.0, -0.21, '#ffffff');
      led(b, -0.1, 0.0, 0.21, '#ff3344'); led(b, 0.1, 0.0, 0.21, '#ff3344');
      break;
    }
    case 'micro': { // 小型：ダクト一体型
      const arm = 0.22;
      b.color(color).push().scale(1, 0.6, 1).sphere(0.13, 10, 6).pop();
      b.color(accent).push().translate(0, 0.05, 0).box(0.1, 0.05, 0.16).pop();
      decal(b, look.decal, 0.14, 0, 0.09, accent);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        b.color(color).push().translate(sx * arm / 2, 0, sz * arm / 2).rotateY(Math.atan2(sx, sz)).box(0.06, 0.05, arm * 1.4).pop();
        b.color(sz < 0 ? accent : color).push().translate(sx * arm, -0.03, sz * arm).cylinder(0.17, 0.17, 0.09, 14, false).pop();
        b.color(sz < 0 ? accent : color).push().translate(sx * arm, 0.06, sz * arm).rotateX(Math.PI).cylinder(0.17, 0.17, 0.09, 14, false).pop();
        motor(b, sx * arm, sz * arm, 0.03, 0.04, accent);
      }
      b.color('#1b1e24').push().translate(0, 0.02, -0.14).box(0.07, 0.06, 0.05).pop();
      b.color(glow, 0.9).push().translate(0, 0.02, -0.168).box(0.04, 0.04, 0.008).pop();
      quad(arm, 0.05);
      propRadius = 0.15;
      led(b, 0, -0.06, -0.08, '#ffffff', 0.04); led(b, 0, -0.06, 0.08, '#ff3344', 0.04);
      break;
    }
    case 'racer':
    case 'racer2': { // FPVレーサー：Xフレーム、カーボン、TPUマウント
      const arm = 0.34;
      b.color('#202228').push().translate(0, 0, 0).box(0.16, 0.03, 0.42).pop();
      b.color(color).push().translate(0, 0.07, 0.02).box(0.13, 0.1, 0.24).pop();
      b.color(accent).push().translate(0, 0.125, 0.02).box(0.11, 0.015, 0.2).pop();
      decal(b, look.decal, 0.12, 0.02, 0.133, color);
      // FPVカメラ（上向きアップチルト）
      b.color(color).push().translate(0, 0.07, -0.16).rotateX(0.35).box(0.09, 0.08, 0.07).pop();
      b.color('#0b0c10').push().translate(0, 0.08, -0.2).rotateX(0.35).cylinderZ(0.03, 0.04, 10).pop();
      b.color(glow, 1).push().translate(0, 0.08, -0.222).rotateX(0.35).box(0.035, 0.035, 0.005).pop();
      // アンテナ
      b.color(color).push().translate(0, 0.08, 0.16).rotateX(-0.7).cylinder(0.008, 0.008, 0.18, 4).pop();
      b.color(accent).push().translate(0, 0.2, 0.26).box(0.035, 0.035, 0.035).pop();
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        b.color(sz < 0 ? color : '#26292f').push().translate(sx * arm / 2, 0, sz * arm / 2).rotateY(Math.atan2(sx, sz)).box(0.045, 0.025, arm * 1.45).pop();
        motor(b, sx * arm, sz * arm, 0.045, 0.06, look.shape === 'racer2' ? glow : accent);
      }
      // バッテリー（ストラップ）
      b.color('#383c45').push().translate(0, -0.05, 0).box(0.11, 0.06, 0.2).pop();
      b.color(color).push().translate(0, -0.05, 0).box(0.12, 0.065, 0.03).pop();
      quad(arm, 0.075);
      propRadius = 0.2;
      // ネオンアンダーグロー
      b.color(glow, 1).push().translate(0, -0.015, 0).box(0.03, 0.01, 0.38).pop();
      led(b, -0.07, 0.02, -0.21, '#ffffff', 0.035); led(b, 0.07, 0.02, -0.21, '#ffffff', 0.035);
      led(b, -0.07, 0.02, 0.21, '#ff3344', 0.035); led(b, 0.07, 0.02, 0.21, '#ff3344', 0.035);
      break;
    }
    case 'camera': { // 空撮機：折りたたみアーム＋ジンバル
      const arm = 0.4;
      b.color(color).push().translate(0, 0.02, 0).scale(1, 0.62, 1.4).sphere(0.17, 12, 8).pop();
      b.color(accent).push().translate(0, 0.1, 0.03).box(0.14, 0.03, 0.22).pop();
      decal(b, look.decal, 0.2, 0.03, 0.118, accent);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        b.color(color).push().translate(sx * arm / 2, 0.02, sz * arm / 2).rotateY(Math.atan2(sx, sz)).box(0.05, 0.035, arm * 1.42).pop();
        motor(b, sx * arm, sz * arm, 0.05, 0.065, accent);
        // 着陸脚
        b.color(accent).push().translate(sx * arm, -0.12, sz * arm).cylinder(0.015, 0.02, 0.12, 5).pop();
      }
      // ジンバル
      b.color('#2d3138').push().translate(0, -0.08, -0.18).box(0.05, 0.08, 0.04).pop();
      b.color('#2d3138').push().translate(0, -0.15, -0.2).sphere(0.065, 10, 8).pop();
      b.color('#0b0c10').push().translate(0, -0.15, -0.26).cylinderZ(0.035, 0.03, 12).pop();
      b.color(glow, 0.9).push().translate(0, -0.15, -0.277).box(0.03, 0.03, 0.004).pop();
      quad(arm, 0.085);
      propRadius = 0.25;
      led(b, -0.1, -0.01, -0.22, '#ffffff'); led(b, 0.1, -0.01, -0.22, '#ffffff');
      led(b, -0.1, -0.01, 0.22, '#ff3344'); led(b, 0.1, -0.01, 0.22, '#ff3344');
      break;
    }
    case 'speed': { // 高速機：流線形キャノピー
      const arm = 0.34;
      b.color(color).push().translate(0, 0.03, 0.02).scale(0.7, 0.55, 1.6).sphere(0.16, 12, 8).pop();
      b.color(accent).push().translate(0, 0.08, -0.06).scale(0.55, 0.4, 0.9).sphere(0.14, 10, 6).pop();
      b.color(glow, 0.7).push().translate(0, 0.1, -0.1).scale(0.4, 0.25, 0.6).sphere(0.12, 8, 5).pop();
      decal(b, look.decal, 0.12, 0.12, 0.11, accent);
      // 尾翼
      b.color(accent).push().translate(0, 0.12, 0.26).box(0.02, 0.12, 0.1).pop();
      b.color(color).push().translate(0, 0.02, 0.27).box(0.26, 0.015, 0.07).pop();
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        b.color(accent).push().translate(sx * arm / 2, 0, sz * arm / 2).rotateY(Math.atan2(sx, sz)).box(0.05, 0.025, arm * 1.45).pop();
        motor(b, sx * arm, sz * arm, 0.045, 0.06, color);
      }
      b.color('#101216').push().translate(0, 0.02, -0.25).cylinderZ(0.03, 0.05, 10).pop();
      b.color(glow, 1).push().translate(0, -0.03, 0).box(0.2, 0.01, 0.05).pop();
      quad(arm, 0.075);
      propRadius = 0.2;
      led(b, -0.08, 0.0, -0.22, '#ffffff', 0.04); led(b, 0.08, 0.0, -0.22, '#ffffff', 0.04);
      led(b, -0.11, 0.02, 0.29, '#ff3344', 0.04); led(b, 0.11, 0.02, 0.29, '#ff3344', 0.04);
      break;
    }
    case 'hexa': { // ヘキサコプター
      const arm = 0.42;
      b.color(color).push().translate(0, 0.02, 0).cylinder(0.2, 0.17, 0.1, 6).pop();
      b.color(accent).push().translate(0, 0.12, 0).scale(1, 0.45, 1).sphere(0.15, 10, 6).pop();
      decal(b, look.decal, 0.22, 0, 0.125, color);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const x = Math.sin(a) * arm, z = -Math.cos(a) * arm;
        const front = z < -0.1;
        b.color(front ? accent : color).push().translate(x / 2, 0.06, z / 2).rotateY(-a).box(0.05, 0.04, arm).pop();
        b.push().translate(0, 0.06, 0); motor(b, x, z, 0.05, 0.06, accent); b.pop();
        props.push(new Vec3(x, 0.14, z)); propDir.push(i % 2 ? 1 : -1);
      }
      b.color('#2d3138').push().translate(0, -0.06, -0.15).sphere(0.07, 8, 6).pop();
      b.color(glow, 0.9).push().translate(0, -0.06, -0.215).box(0.035, 0.035, 0.005).pop();
      b.color(accent);
      for (const sx of [-1, 1]) {
        b.push().translate(sx * 0.15, -0.12, 0).box(0.025, 0.12, 0.025).pop();
        b.push().translate(sx * 0.15, -0.18, 0).box(0.03, 0.025, 0.38).pop();
      }
      propRadius = 0.21;
      led(b, -0.12, 0.05, -0.17, '#ffffff'); led(b, 0.12, 0.05, -0.17, '#ffffff');
      led(b, -0.12, 0.05, 0.17, '#ff3344'); led(b, 0.12, 0.05, 0.17, '#ff3344');
      break;
    }
    case 'explorer':
    default: { // 探索機：大型ボディ＋サーチライト
      const arm = 0.4;
      b.color(color).push().translate(0, 0.02, 0).box(0.26, 0.12, 0.34).pop();
      b.color(accent).push().translate(0, 0.1, 0).box(0.22, 0.05, 0.26).pop();
      decal(b, look.decal, 0.2, 0, 0.128, color);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        b.color(sz < 0 ? accent : color).push().translate(sx * arm / 2, 0.03, sz * arm / 2).rotateY(Math.atan2(sx, sz)).box(0.06, 0.04, arm * 1.42).pop();
        motor(b, sx * arm, sz * arm, 0.055, 0.07, accent);
        b.color(color).push().translate(sx * arm, 0.09, sz * arm).rotateX(Math.PI / 2).torus(0.26, 0.018, 18, 4).pop();
      }
      // ライト
      b.color('#dfe6ee').push().translate(0, -0.06, -0.18).box(0.18, 0.05, 0.05).pop();
      b.color('#fff6c8', 1).push().translate(-0.05, -0.06, -0.207).box(0.05, 0.03, 0.005).pop();
      b.color('#fff6c8', 1).push().translate(0.05, -0.06, -0.207).box(0.05, 0.03, 0.005).pop();
      b.color(accent);
      for (const sx of [-1, 1]) b.push().translate(sx * 0.14, -0.12, 0).box(0.03, 0.03, 0.36).pop();
      quad(arm, 0.095);
      propRadius = 0.24;
      led(b, -0.12, 0.03, -0.18, '#ffffff'); led(b, 0.12, 0.03, -0.18, '#ffffff');
      led(b, -0.12, 0.03, 0.18, '#ff3344'); led(b, 0.12, 0.03, 0.18, '#ff3344');
      break;
    }
  }
  return { body: b.build(), props, propRadius, propDir, scale: 1.9 };
}

/** 2枚羽のプロペラ（半径1で作り、描画時にスケール） */
export function buildPropeller(color = '#f4f6f8'): MeshData {
  const b = new MeshBuilder();
  b.color(color);
  for (const s of [1, -1]) {
    b.push().rotateY(s > 0 ? 0 : Math.PI).translate(0.5, 0, 0).rotateX(0.25).box(0.95, 0.03, 0.16).pop();
  }
  b.color('#2a2d33').cylinder(0.08, 0.06, 0.06, 6);
  return b.build();
}
/** 高速回転時の残像ディスク */
export function buildPropDisc(): MeshData {
  const b = new MeshBuilder();
  b.color('#ffffff');
  const seg = 18;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    b.tri(0, 0, 0, Math.cos(a1), 0, Math.sin(a1), Math.cos(a0), 0, Math.sin(a0));
  }
  return b.build();
}
