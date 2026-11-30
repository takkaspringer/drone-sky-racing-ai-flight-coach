// =============================================================
//  aiConfig.ts — AI Flight Coach（ハッカソン版）のビルド時設定
//  値は scripts/build.mjs が hackathon/.env から埋め込む（.env は Git に含めない）
//  ※ 小学生向け体験版（通常ビルド）では __AI_COACH__ = false となり、AI 機能は一切読み込まれない
// =============================================================
declare const __AI_COACH__: boolean;
declare const __AI_CFG__: {
  firebase: Record<string, string> | null;
  recaptchaSiteKey: string;
  /** localhost 開発時だけ true（公開ビルドでは必ず false） */
  appCheckDebug: boolean;
  /** 審査員・成人テスター用アクセスコードの SHA-256（16進） */
  accessCodeSha256: string;
  sdkVersion: string;
  cloudModel: string;
  buildStamp?: string;
};

export const AI_COACH: boolean = typeof __AI_COACH__ !== 'undefined' && __AI_COACH__;
export const AI_CFG = (typeof __AI_CFG__ !== 'undefined' ? __AI_CFG__ : null) || {
  firebase: null, recaptchaSiteKey: '', appCheckDebug: false, accessCodeSha256: '', sdkVersion: '13.4.0', cloudModel: '',
};

/** 利用制限（無料枠を守るためのクライアント側の上限） */
export const AI_LIMITS = {
  /** 1 回の分析のあと、次に押せるまでの秒数 */
  cooldownSec: 20,
  /** 1 日にクラウドへ送れる回数（端末内 AI は数えない） */
  cloudPerDay: 25,
  /** クラウドの出力上限トークン */
  maxOutputTokens: 700,
  /** 応答待ちの上限（ミリ秒） */
  timeoutMs: 60000,
};

/** localhost の開発ビルドだけ：ビルドに Firebase 設定が無いとき、AI メニューで貼り付けた設定を使う（公開ビルドでは無効） */
declare const __DEV__: boolean;
const DEV_CFG_KEY = 'dsrai.devFirebaseConfig';
export const isLocalDev = () => __DEV__ && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export function firebaseConfig(): Record<string, string> | null {
  if (AI_CFG.firebase) return AI_CFG.firebase;
  if (!isLocalDev()) return null;
  try { const c = JSON.parse(localStorage.getItem(DEV_CFG_KEY) || 'null'); if (c) return c; } catch { /* noop */ }
  // 同じ localhost のテスト画面（hackathon/ai-test）で保存した設定があれば、それを使う（再入力不要）
  try { const t = localStorage.getItem('dsrAiCoachTest.firebaseConfig'); if (t) return parseConfigText(t); } catch { /* noop */ }
  return null;
}
function parseConfigText(text: string): Record<string, string> | null {
  const body = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  const json = body.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,\s*}/g, '}');
  const c = JSON.parse(json) as Record<string, string>;
  return c.apiKey && c.projectId && c.appId ? c : null;
}
export function setDevFirebaseConfig(text: string): boolean {
  const body = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  const json = body.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,\s*}/g, '}');
  const c = JSON.parse(json) as Record<string, string>;
  if (!c.apiKey || !c.projectId || !c.appId) return false;
  localStorage.setItem(DEV_CFG_KEY, JSON.stringify(c));
  return true;
}
