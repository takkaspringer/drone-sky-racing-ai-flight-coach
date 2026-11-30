// =============================================================
//  input/types.ts — 入力の共通定義
//  すべての入力機器は最終的に Throttle / Pitch / Yaw / Roll（-1..1）に統一される
// =============================================================

/** 機体への操縦入力（正規化済み） */
export interface FlightInput {
  /** +1: 上昇 / 最大推力, -1: 下降 / 推力ゼロ */
  throttle: number;
  /** +1: 前進（機首下げ）, -1: 後進 */
  pitch: number;
  /** +1: 右旋回（時計回り）, -1: 左旋回 */
  yaw: number;
  /** +1: 右移動（右に傾ける）, -1: 左移動 */
  roll: number;
}

/** 物理スティックの生値（左右 2 本 × XY）。上 = +y, 右 = +x */
export interface StickPair { lx: number; ly: number; rx: number; ry: number; }

/** 操作モード: モード1 / モード2 */
export type StickMode = 1 | 2;

/** ゲーム内アクションボタン */
export type ActionButton =
  | 'item' | 'camera' | 'pause' | 'reset' | 'shutter' | 'photoMode' | 'confirm' | 'back' | 'map' | 'zoomIn' | 'zoomOut';

export const emptyInput = (): FlightInput => ({ throttle: 0, pitch: 0, yaw: 0, roll: 0 });

/**
 * スティックの生値を操作モードに従って FlightInput に変換する。
 *  モード1: 左=前後(Pitch)/旋回(Yaw)  右=上昇下降(Throttle)/左右移動(Roll)
 *  モード2: 左=上昇下降(Throttle)/旋回(Yaw)  右=前後(Pitch)/左右移動(Roll)
 *  Yaw と Roll の割り当ては両モード共通（左X=Yaw, 右X=Roll）
 */
export function mapSticks(s: StickPair, mode: StickMode, out: FlightInput = emptyInput()): FlightInput {
  out.yaw = s.lx;
  out.roll = s.rx;
  if (mode === 1) { out.pitch = s.ly; out.throttle = s.ry; }
  else { out.throttle = s.ly; out.pitch = s.ry; }
  return out;
}

/** 各スティックの縦軸がどの機能か（ラベル表示・練習ガイド用） */
export function stickLabels(mode: StickMode) {
  return mode === 1
    ? { left: { y: 'pitch', x: 'yaw' }, right: { y: 'throttle', x: 'roll' } } as const
    : { left: { y: 'throttle', x: 'yaw' }, right: { y: 'pitch', x: 'roll' } } as const;
}

/** デッドゾーン → Expo → 感度 の順で整形 */
export function shapeAxis(v: number, deadzone: number, expo: number, sens = 1): number {
  const a = Math.abs(v);
  if (a <= deadzone) return 0;
  let x = (a - deadzone) / (1 - deadzone);
  x = x * (1 - expo) + x * x * x * expo;
  return Math.sign(v) * Math.min(1, x * sens);
}
