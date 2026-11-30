// =============================================================
//  save/settings.ts — 設定データの型と既定値
// =============================================================
import type { StickMode } from '../input/types';
import type { Quality } from '../engine/renderer';

export type AssistLevel = 'beginner' | 'standard' | 'expert';
export type ExpertFlightMode = 'angle' | 'acro';
export type CameraMode = 'chase' | 'rear' | 'fpv' | 'fpvWide' | 'pilot';

export interface GamepadAxisMap {
  /** 'sticks': ゲームパッド（左右スティックの位置として扱い、モード変換を適用）
   *  'channels': RCプロポ（各軸を Throttle/Pitch/Yaw/Roll に直接割り当て） */
  type: 'sticks' | 'channels';
  /** sticks: [lx, ly, rx, ry] / channels: [throttle, pitch, yaw, roll] の軸番号 */
  axes: [number, number, number, number];
  invert: [boolean, boolean, boolean, boolean];
  /** キャリブレーション [min, center, max] */
  calib: [number, number, number][];
}

export interface Settings {
  stickMode: StickMode;
  assist: AssistLevel;
  expertMode: ExpertFlightMode;
  /** 上級: スロットル軸を非自動復帰（指を離しても位置を保持） */
  throttleHold: boolean;
  sensitivity: number;
  deadzone: number;
  expo: number;
  stickSize: number;      // 0.7 .. 1.4
  stickOpacity: number;   // 0.2 .. 1
  stickOffsetX: number;   // 画面端からの距離係数
  stickOffsetY: number;
  stickLabels: boolean;
  floatingSticks: boolean;
  camera: CameraMode;
  fov: number;
  fpvUptilt: number;      // 度
  cameraShake: number;    // 0..1
  motionBlur: number;     // 0..1
  horizonLock: number;    // 0..1 カメラ傾きを抑える
  quality: Quality;
  fpsCap: 30 | 60 | 0;
  dynamicRes: boolean;
  showFps: boolean;
  volMaster: number;
  volBgm: number;
  volSe: number;
  volMotor: number;
  volAmbient: number;
  vibration: boolean;
  language: 'ja' | 'en';
  gamepad: GamepadAxisMap;
  hudScale: number;
}

export const defaultSettings = (): Settings => ({
  stickMode: 2,
  assist: 'beginner',
  expertMode: 'angle',
  throttleHold: false,
  sensitivity: 1,
  deadzone: 0.06,
  expo: 0.25,
  stickSize: 1,
  stickOpacity: 0.75,
  stickOffsetX: 1,
  stickOffsetY: 1,
  stickLabels: true,
  floatingSticks: false,
  camera: 'chase',
  fov: 72,
  fpvUptilt: 15,
  cameraShake: 0.5,
  motionBlur: 0,
  horizonLock: 0.3,
  quality: 'high',
  fpsCap: 60,
  dynamicRes: true,
  showFps: false,
  volMaster: 0.8,
  volBgm: 0.6,
  volSe: 0.8,
  volMotor: 0.6,
  volAmbient: 0.6,
  vibration: true,
  language: 'ja',
  gamepad: {
    type: 'sticks',
    axes: [0, 1, 2, 3],
    invert: [false, true, false, true],
    calib: [[-1, 0, 1], [-1, 0, 1], [-1, 0, 1], [-1, 0, 1]],
  },
  hudScale: 1,
});

/** 飛行スタイル（操縦レベル＋上級者の飛行モードを 1 つにまとめた表示用の区分） */
export type FlightStyle = 'beginner' | 'standard' | 'angle' | 'acro';
export const FLIGHT_STYLES: { id: FlightStyle; name: string; short: string; desc: string }[] = [
  { id: 'beginner', name: '初心者（位置・高度保持）', short: '初心者', desc: 'スティックを離すとその場で止まり、高度も保つ（GPS ポジションホールド相当）。速度に上限あり' },
  { id: 'standard', name: '標準（姿勢安定）', short: '標準', desc: 'スティック＝傾き。離すと水平に戻るが、惰性で進む。高度は自動で保つ' },
  { id: 'angle', name: 'FPV Angle', short: 'FPV Angle', desc: 'スロットル＝推力を直接操作（高度維持なし）。スティック＝傾き、離すと水平に戻る' },
  { id: 'acro', name: 'FPV Acro', short: 'FPV Acro', desc: 'スロットル＝推力、スティック＝回転速度。離しても姿勢を保つ（自動水平復帰なし）' },
];
export function getFlightStyle(s: { assist: AssistLevel; expertMode: ExpertFlightMode }): FlightStyle {
  return s.assist === 'expert' ? s.expertMode : s.assist;
}
export function applyFlightStyle(s: { assist: AssistLevel; expertMode: ExpertFlightMode }, st: FlightStyle) {
  if (st === 'angle' || st === 'acro') { s.assist = 'expert'; s.expertMode = st; } else s.assist = st;
}
export const flightStyleName = (s: { assist: AssistLevel; expertMode: ExpertFlightMode }) => FLIGHT_STYLES.find((x) => x.id === getFlightStyle(s))!.short;
