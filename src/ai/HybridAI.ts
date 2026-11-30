// =============================================================
//  HybridAI.ts — Firebase AI Logic のハイブリッド推論（端末内 Gemini Nano ＋ クラウド Gemini）
//
//  ・SDK は使うときにだけ gstatic の公式配布（ES Module）から読み込む → AI を使わなければゲームは通信しない
//  ・getAI / getGenerativeModel / GoogleAIBackend / InferenceMode / App Check を実際に使用
//  ・推論経路は SDK の response.inferenceSource（ON_DEVICE / IN_CLOUD）だけを根拠に表示する
//  ・ボタン操作でのみ呼び出す（毎フレーム・自動の繰り返し呼び出しはしない）
//  ・連続送信防止（処理中ロック）・クールダウン・1日の上限・無料枠超過時は AI だけを停止
// =============================================================
import { AI_CFG, AI_LIMITS, firebaseConfig, isLocalDev } from './aiConfig';

export type AIMode = 'auto' | 'device' | 'cloud';
export type AIStatus = 'unconfigured' | 'idle' | 'checking' | 'device-ready' | 'device-downloadable' | 'downloading' | 'device-unavailable' | 'busy' | 'offline' | 'quota' | 'error';
export type InferencePath = 'ON_DEVICE' | 'IN_CLOUD' | 'UNKNOWN';

export interface AIResult { text: string; path: InferencePath; ms: number; mode: AIMode }

type FB = { app: any; ai: any; aiMod: any };
/** Gemini Developer API の請求不要モデル（Firebase AI Logic のハイブリッド推論の既定値と同じ） */
export const DEFAULT_CLOUD_MODEL = 'gemini-3.5-flash-lite';

const STORE = 'dsrai.usage';
interface Usage { date: string; cloud: number; device: number; quotaUntil: number; lastAt: number }
function today() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function loadUsage(): Usage {
  try { const u = JSON.parse(localStorage.getItem(STORE) || 'null') as Usage | null; if (u && u.date === today()) return u; if (u) return { date: today(), cloud: 0, device: 0, quotaUntil: u.quotaUntil || 0, lastAt: u.lastAt || 0 }; } catch { /* noop */ }
  return { date: today(), cloud: 0, device: 0, quotaUntil: 0, lastAt: 0 };
}
function saveUsage(u: Usage) { try { localStorage.setItem(STORE, JSON.stringify(u)); } catch { /* noop */ } }

export class AIError extends Error {
  constructor(public kind: 'unconfigured' | 'offline' | 'cooldown' | 'busy' | 'daily-limit' | 'quota' | 'appcheck' | 'device-unavailable' | 'timeout' | 'blocked' | 'network' | 'unknown', msg: string) { super(msg); }
}

class HybridAIService {
  status: AIStatus = 'idle';
  /** 端末内 AI（Chrome Prompt API）の状態：available / downloadable / downloading / unavailable / none */
  deviceAvail = 'unknown';
  downloadProgress = 0;
  lastPath: InferencePath | null = null;
  lastError = '';
  appCheck: 'none' | 'debug' | 'recaptcha-v3' = 'none';
  private fb: FB | null = null;
  private loading: Promise<FB> | null = null;
  private inFlight = false;
  private listeners = new Set<() => void>();
  usage = loadUsage();

  onChange(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { this.listeners.forEach((f) => { try { f(); } catch { /* noop */ } }); }
  private set(s: AIStatus) { this.status = s; this.emit(); }

  get configured() { return !!firebaseConfig(); }
  get busy() { return this.inFlight; }
  cooldownLeft() { return Math.max(0, Math.ceil((this.usage.lastAt + AI_LIMITS.cooldownSec * 1000 - Date.now()) / 1000)); }
  cloudLeft() { return Math.max(0, AI_LIMITS.cloudPerDay - this.usage.cloud); }
  quotaBlocked() { return this.usage.quotaUntil > Date.now(); }

  /** Firebase / App Check / AI Logic を初期化（初回の AI 操作時だけ） */
  private async init(): Promise<FB> {
    if (this.fb) return this.fb;
    const cfg = firebaseConfig();
    if (!cfg) throw new AIError('unconfigured', 'Firebase is not configured');
    if (!this.loading) this.loading = (async () => {
      const base = `https://www.gstatic.com/firebasejs/${AI_CFG.sdkVersion}`;
      const imp = (u: string) => import(/* @vite-ignore */ u);
      const appMod = await imp(`${base}/firebase-app.js`);
      const aiMod = await imp(`${base}/firebase-ai.js`);
      const app = appMod.initializeApp(cfg, 'ai-flight-coach');
      // App Check：公開 URL では reCAPTCHA v3、localhost の開発時だけデバッグプロバイダー
      const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
      if ((AI_CFG.appCheckDebug || isLocalDev()) && local) (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
      if (AI_CFG.recaptchaSiteKey || ((AI_CFG.appCheckDebug || isLocalDev()) && local)) {
        const ac = await imp(`${base}/firebase-app-check.js`);
        // 本番：Fraud Defense（旧 reCAPTCHA Enterprise）。reCAPTCHA Classic(v3) は Firebase で新規登録できなくなったため
        const Provider = AI_CFG.recaptchaSiteKey && !local ? ac.ReCaptchaEnterpriseProvider : ac.ReCaptchaV3Provider;
        ac.initializeAppCheck(app, { provider: new Provider(AI_CFG.recaptchaSiteKey || 'debug-mode'), isTokenAutoRefreshEnabled: true });
        this.appCheck = AI_CFG.recaptchaSiteKey && !local ? 'recaptcha-v3' : 'debug';
      }
      const ai = aiMod.getAI(app, { backend: new aiMod.GoogleAIBackend() });
      this.fb = { app, ai, aiMod };
      return this.fb;
    })().catch((e) => { this.loading = null; throw e; });
    return this.loading;
  }

  /** JSON 出力時のスキーマ（端末内 AI の responseConstraint に使う） */
  schema: Record<string, unknown> | null = null;

  private model(mode: AIMode, lang: 'ja' | 'en', json: boolean) {
    const { ai, aiMod } = this.fb!;
    const IM = aiMod.InferenceMode;
    const m = mode === 'device' ? IM.ONLY_ON_DEVICE : mode === 'cloud' ? IM.ONLY_IN_CLOUD : IM.PREFER_ON_DEVICE;
    const generationConfig: Record<string, unknown> = { maxOutputTokens: AI_LIMITS.maxOutputTokens, temperature: 0.4 };
    if (json) generationConfig.responseMimeType = 'application/json';
    return aiMod.getGenerativeModel(ai, {
      mode: m,
      onDeviceParams: {
        createOptions: { expectedInputs: [{ type: 'text', languages: [lang] }], expectedOutputs: [{ type: 'text', languages: [lang] }] },
        // 端末内 AI（Prompt API）の構造化出力：JSON スキーマで形式を固定
        ...(json && this.schema ? { promptOptions: { responseConstraint: this.schema } } : {}),
      },
      // inCloudParams を渡すと SDK の既定モデルは使われないため、モデル名を必ず明示する
      inCloudParams: { model: AI_CFG.cloudModel || DEFAULT_CLOUD_MODEL, generationConfig },
    });
  }

  /** 端末内 AI の利用可否（Chrome の Prompt API）。通信はしない */
  async checkDevice(lang: 'ja' | 'en' = 'ja'): Promise<string> {
    const LM = (self as unknown as { LanguageModel?: { availability: (o?: unknown) => Promise<string> } }).LanguageModel;
    if (!LM) { this.deviceAvail = 'none'; this.emit(); return 'none'; }
    try {
      this.deviceAvail = await LM.availability({ expectedInputs: [{ type: 'text', languages: [lang] }], expectedOutputs: [{ type: 'text', languages: [lang] }] });
    } catch { this.deviceAvail = 'unavailable'; }
    this.emit();
    return this.deviceAvail;
  }

  /** 端末内モデルの準備（ユーザー操作から呼ぶ。初回は数分かかることがある） */
  async prepareDevice(lang: 'ja' | 'en'): Promise<void> {
    if (!navigator.onLine) throw new AIError('offline', 'offline');
    await this.init();
    this.set('downloading');
    try {
      const m = this.model('device', lang, false);
      await m.initializeDeviceModel?.((p: unknown) => { if (typeof p === 'number') this.downloadProgress = p; else if (p && typeof (p as { loaded?: number }).loaded === 'number') this.downloadProgress = (p as { loaded: number }).loaded; this.emit(); });
    } finally {
      await this.checkDevice(lang);
      this.set(this.deviceAvail === 'available' ? 'device-ready' : 'idle');
    }
  }

  /** テキスト生成（ボタン押下時のみ）。失敗しても例外を投げるだけで、ゲームには影響しない */
  async generate(prompt: string, opt: { mode: AIMode; lang: 'ja' | 'en'; json?: boolean }): Promise<AIResult> {
    if (this.inFlight) throw new AIError('busy', 'busy');
    if (this.cooldownLeft() > 0) throw new AIError('cooldown', String(this.cooldownLeft()));
    if (!this.configured) throw new AIError('unconfigured', 'unconfigured');
    const cloudPossible = opt.mode !== 'device';
    if (cloudPossible && !navigator.onLine && opt.mode === 'cloud') { this.set('offline'); throw new AIError('offline', 'offline'); }
    if (opt.mode === 'cloud' && this.quotaBlocked()) throw new AIError('quota', 'quota');
    if (opt.mode === 'cloud' && this.cloudLeft() <= 0) throw new AIError('daily-limit', 'daily');
    this.inFlight = true;
    this.set('busy');
    const t0 = performance.now();
    try {
      await this.init();
      let mode = opt.mode;
      // AUTO でもクラウドが使えない状態（上限・オフライン）なら端末内のみで試す
      if (mode === 'auto' && (this.quotaBlocked() || this.cloudLeft() <= 0 || !navigator.onLine)) mode = 'device';
      const model = this.model(mode, opt.lang, !!opt.json);
      const res = await Promise.race([
        model.generateContent(prompt),
        new Promise((_, rej) => setTimeout(() => rej(new AIError('timeout', 'timeout')), AI_LIMITS.timeoutMs)),
      ]) as { response: { text(): string; inferenceSource?: string } };
      const r = res.response;
      const src = String(r.inferenceSource ?? '').toUpperCase();
      const path: InferencePath = src.includes('DEVICE') ? 'ON_DEVICE' : src.includes('CLOUD') ? 'IN_CLOUD' : 'UNKNOWN';
      const text = r.text();
      this.lastPath = path;
      this.usage = loadUsage();
      if (path === 'ON_DEVICE') this.usage.device++; else this.usage.cloud++;
      this.usage.lastAt = Date.now();
      saveUsage(this.usage);
      this.lastError = '';
      this.set('idle');
      return { text, path, ms: Math.round(performance.now() - t0), mode };
    } catch (e) {
      const err = this.classify(e);
      this.lastError = err.kind;
      this.usage = loadUsage();
      this.usage.lastAt = Date.now() - (AI_LIMITS.cooldownSec - 5) * 1000; // 失敗時は 5 秒後に再試行可
      if (err.kind === 'quota') this.usage.quotaUntil = Date.now() + 60 * 60 * 1000; // 1 時間はクラウドを止める
      saveUsage(this.usage);
      this.set(err.kind === 'quota' ? 'quota' : err.kind === 'offline' ? 'offline' : 'error');
      throw err;
    } finally {
      this.inFlight = false;
    }
  }

  private classify(e: unknown): AIError {
    if (e instanceof AIError) return e;
    const msg = String((e as { message?: string })?.message || e);
    if (!navigator.onLine) return new AIError('offline', msg);
    if (/429|quota|RESOURCE_EXHAUSTED|rate.?limit/i.test(msg)) return new AIError('quota', msg);
    if (/app.?check|attestation|unauthenticated|401|403/i.test(msg)) return new AIError('appcheck', msg);
    if (/on.?device|LanguageModel|only_on_device|not available/i.test(msg)) return new AIError('device-unavailable', msg);
    if (/SAFETY|blocked|finishReason/i.test(msg)) return new AIError('blocked', msg);
    if (/fetch|network|Failed to load|import/i.test(msg)) return new AIError('network', msg);
    return new AIError('unknown', msg);
  }
}

export const hybridAI = new HybridAIService();
