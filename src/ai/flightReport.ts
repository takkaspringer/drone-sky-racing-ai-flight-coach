// =============================================================
//  flightReport.ts — AI に渡す飛行データ（ゲームが実際に記録・計算した値だけを使う）
//  ・個人情報（プレイヤーネーム等）は含めない
//  ・端末内で集計し、必要最小限の数値だけを送る
// =============================================================
export interface PracticeReport {
  kind: 'practice';
  lessonId: string; lessonNo: number; lessonTitle: string; lessonTitleEn: string; skills: string[];
  /** 0–100 の評価項目（ゲームの採点ロジックそのまま） */
  parts: { key: string; ja: string; en: string; value: number }[];
  score: number; grade: string;
  timeSec: number; parSec: number; crashes: number;
  /** 逆方向に倒した回数（軸ごと） */
  wrongInputs: Record<string, number>;
  landingErrorM: number | null; landingSpeed: number | null;
  stickMode: number; assist: string; camera: string;
  prevBestScore: number; clearsBefore: number;
  cleared: true;
}
export interface PracticeFailReport {
  kind: 'practice-fail';
  lessonId: string; lessonNo: number; lessonTitle: string; lessonTitleEn: string; skills: string[];
  reason: string; stepIndex: number; stepCount: number; timeSec: number; crashes: number; wrongInputs: Record<string, number>;
  stickMode: number; assist: string;
}
export interface RaceReport {
  kind: 'race';
  course: string; format: string; difficulty: string;
  rank: number | null; racers: number; totalSec: number; lapSec: number[]; bestLapSec: number | null;
  prevBestLapSec: number | null; targetLapSec: number[]; crashes: number; noMiss: boolean;
  stickMode: number; assist: string; camera: string;
}
export type FlightReport = PracticeReport | PracticeFailReport | RaceReport;

/** 直近のプレイ結果（AI フライトコーチ画面で使う。保存はしない） */
let last: FlightReport | null = null;
export function setLastReport(r: FlightReport) { last = r; }
export function getLastReport() { return last; }

export const PART_EN: Record<string, string> = {
  '操縦の正確性': 'Control accuracy', '高度の安定性': 'Altitude stability', 'クリア時間': 'Clear time', '衝突回数': 'Collision score',
  'スムーズさ': 'Smoothness', '着陸精度': 'Landing accuracy', '理解度': 'Understanding',
};
export const AXIS_EN: Record<string, string> = { throttle: 'throttle (up/down)', pitch: 'pitch (forward/back)', roll: 'roll (left/right)', yaw: 'yaw (turn)' };
export const AXIS_JA2: Record<string, string> = { throttle: '上昇・下降（スロットル）', pitch: '前進・後進（ピッチ）', roll: '左右移動（ロール）', yaw: '旋回（ヨー）' };
