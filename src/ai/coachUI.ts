// =============================================================
//  coachUI.ts — AI Flight Coach（ハッカソン版のみ）
//   ・AI メニュー（状態・推論モード・端末内モデル準備・利用状況・プライバシー説明）
//   ・飛行分析（ゲームが記録した数値 → AI の講評。実測値と AI 生成文を明確に分けて表示）
//   ・おすすめレッスン（L01–L20 に存在する ID だけを採用し「このレッスンを始める」ボタン）
// =============================================================
import type { Game } from '../game/Game';
import { h, clear } from '../ui/dom';
import { btn, infoToggle } from '../ui/UI';
import { hybridAI, AIError, DEFAULT_CLOUD_MODEL, type AIMode, type InferencePath } from './HybridAI';
import { AI_CFG, AI_LIMITS, isLocalDev, setDevFirebaseConfig } from './aiConfig';
import { getLastReport, AXIS_EN, AXIS_JA2, type FlightReport } from './flightReport';
import lessonsData from '../../data/lessons.json';
import { PracticeScene, recommend } from '../practice/PracticeScene';
import { uiLang, setUiLang, jaLessonTitle } from './i18nEn';

type Lang = 'ja' | 'en';
const LESSONS = lessonsData.lessons as { id: string; no: number; title: string; skills: string[] }[];

export const LESSON_EN: Record<string, string> = {
  L01: 'Controller basics', L02: 'Takeoff', L03: 'Climb and descend', L04: 'Hovering', L05: 'Forward and backward',
  L06: 'Sideways movement', L07: 'Turning left and right', L08: 'Square flight', L09: 'Circle flight', L10: 'Figure-eight flight',
  L11: 'Nose-in flight', L12: 'Holding altitude', L13: 'Moving to a target point', L14: 'Flying through gates', L15: 'Slalom',
  L16: 'Obstacle avoidance', L17: 'Flying in tight spaces', L18: 'Precision landing', L19: 'Flying with the FPV camera', L20: 'Total flight challenge',
};
const SKILL_EN: Record<string, string> = {
  '基本': 'basics', 'スロットル': 'throttle', '高度': 'altitude', 'ホバリング': 'hovering', 'ピッチ': 'pitch', 'ロール': 'roll', 'ヨー': 'yaw',
  '協調操作': 'coordinated control', '対面': 'nose-in', '向き': 'orientation', '精密移動': 'precise movement', 'ゲート': 'gates',
  '障害物回避': 'obstacle avoidance', '狭所': 'tight spaces', '着陸': 'landing', 'FPV': 'FPV', '総合': 'all-round',
};
export const lessonTitleEn = (id: string) => LESSON_EN[id] || id;
const lessonName = (id: string, lang: Lang) => { const l = LESSONS.find((x) => x.id === id); return l ? (lang === 'en' ? `Lesson ${l.no} "${lessonTitleEn(id)}"` : `レッスン${l.no}「${jaLessonTitle(id, l.title)}」`) : id; };

// ---------------- 文言（日本語 / English） ----------------
const T = {
  ja: {
    title: 'AIフライトコーチ', menuTitle: 'AI メニュー', measured: 'ゲームが記録した数値（実測）', aiPart: 'AI が生成したコメント',
    analyze: '飛行を AI で分析', retry: 'もう一度試す', close: '閉じる', wait: (s: number) => `あと ${s} 秒`, thinking: 'AI が分析中…（ゲームは止まりません）',
    noReport: 'まだ分析できる飛行がありません。練習モードのレッスンかレースを 1 回プレイすると、ここで AI が講評します。',
    summary: 'まとめ', good: '良かった点', improve: '改善点', advice: 'アドバイス', rec: 'おすすめレッスン', goal: '次の目標', startRec: 'このレッスンを始める',
    recRule: '（AI の提案が無効だったため、ゲームの苦手分析によるおすすめを表示）', recAI: '（AI の提案）',
    mode: '推論モード', modes: { auto: 'AUTO', device: '端末内', cloud: 'クラウド' } as Record<AIMode, string>,
    modeDesc: { auto: '端末内 AI を優先し、使えないときはクラウド AI', device: 'Chrome の端末内 AI（Gemini Nano）だけを使用', cloud: 'クラウド AI（Gemini）だけを使用' } as Record<AIMode, string>,
    lang: '出力言語', path: { ON_DEVICE: '端末内 AI で生成', IN_CLOUD: 'クラウド AI で生成', UNKNOWN: '生成経路：SDK から取得できず' } as Record<InferencePath, string>,
    privacy: '送信するデータ', privacyText: 'AI に渡すのは、このプレイの数値（レッスン名・点数・時間・衝突回数・操作の向きの間違い回数・操作モードなど）だけです。プレイヤーネームなどの個人情報は送りません。端末内 AI のときは PC の外に送信されません。クラウド AI のときは Google の Gemini API（Firebase AI Logic 経由）に送信されます。AI は分析ボタンを押したときだけ動きます。',
    disclaimer: 'AI のコメントは誤りを含むことがあります。ゲーム内の評価であり、資格や技能を保証するものではありません。実機を飛ばすときは、お住まいの地域の法律・ルールに従ってください。',
    usage: (c: number, l: number, d: number) => `今日のクラウド利用 ${c}/${l} 回 ・ 端末内 ${d} 回`,
    status: '状態', checkDevice: '端末内 AI を確認', prepDevice: '端末内モデルを準備', test: '接続テスト', lastAnalysis: '前回の飛行を分析',
    deviceHelp: '端末内 AI を使うには：PC 版 Chrome 139 以降で chrome://flags/#prompt-api-for-gemini-nano-multimodal-input を Enabled にして再起動してください。',
    errors: {
      unconfigured: 'AI が設定されていません（Firebase 未設定のビルド）。ゲームはそのまま遊べます。', offline: 'オフラインです。端末内 AI が使えればモードを「端末内」にしてください。',
      cooldown: '連続送信を防ぐため、少し待ってからもう一度押してください。', busy: '処理中です。', 'daily-limit': '今日のクラウド AI の回数上限に達しました（無料枠を守るため）。端末内 AI は引き続き使えます。',
      quota: 'クラウド AI の無料枠の上限に達しました。しばらくクラウド AI を止めます（ゲームはそのまま遊べます）。', appcheck: 'App Check の確認に失敗しました（接続エラー）。',
      'device-unavailable': 'この端末・ブラウザでは端末内 AI が使えません。モードを AUTO かクラウドにしてください。', timeout: '応答に時間がかかりすぎたため中止しました。',
      blocked: 'AI が回答を返しませんでした。', network: '接続エラーです。通信環境を確認してください。', unknown: 'エラーが発生しました。',
    } as Record<string, string>,
  },
  en: {
    title: 'AI Flight Coach', menuTitle: 'AI Menu', measured: 'Measured by the game (real data)', aiPart: 'AI-generated feedback',
    analyze: 'Analyze my flight with AI', retry: 'Try again', close: 'Close', wait: (s: number) => `${s}s`, thinking: 'AI is analyzing… (the game keeps running)',
    noReport: 'No flight to analyze yet. Play one practice lesson or race, then the AI coach will review it here.',
    summary: 'Summary', good: 'What went well', improve: 'What to improve', advice: 'Advice', rec: 'Recommended lesson', goal: 'Next goal', startRec: 'Start this lesson',
    recRule: '(the AI suggestion was invalid, so the game\'s own weak-skill analysis is shown)', recAI: '(suggested by AI)',
    mode: 'Inference mode', modes: { auto: 'AUTO', device: 'ON-DEVICE', cloud: 'CLOUD' } as Record<AIMode, string>,
    modeDesc: { auto: 'Prefer on-device AI, fall back to cloud AI', device: 'Only Chrome\'s on-device AI (Gemini Nano)', cloud: 'Only cloud AI (Gemini)' } as Record<AIMode, string>,
    lang: 'Output language', path: { ON_DEVICE: 'Generated by On-device AI', IN_CLOUD: 'Generated by Cloud AI', UNKNOWN: 'Inference path not reported by SDK' } as Record<InferencePath, string>,
    privacy: 'What is sent', privacyText: 'Only the numbers from this flight (lesson, score, time, collisions, wrong-direction stick inputs, stick mode, etc.) are given to the AI. No player name or other personal data is sent. With on-device AI nothing leaves your PC. With cloud AI the data is sent to Google\'s Gemini API via Firebase AI Logic. The AI only runs when you press the analyze button.',
    disclaimer: 'AI feedback can be wrong. Scores are in-game evaluations and do not certify any license or skill. When flying a real drone, follow the laws and rules where you live.',
    usage: (c: number, l: number, d: number) => `Cloud AI today ${c}/${l} · on-device ${d}`,
    status: 'Status', checkDevice: 'Check on-device AI', prepDevice: 'Prepare on-device model', test: 'Connection test', lastAnalysis: 'Analyze last flight',
    deviceHelp: 'To use on-device AI: desktop Chrome 139+, enable chrome://flags/#prompt-api-for-gemini-nano-multimodal-input and restart Chrome.',
    errors: {
      unconfigured: 'AI is not configured in this build. The game is still fully playable.', offline: 'You are offline. If on-device AI is available, switch the mode to ON-DEVICE.',
      cooldown: 'Please wait a moment before trying again (spam protection).', busy: 'Already processing.', 'daily-limit': 'Daily cloud AI limit reached (to stay within the free tier). On-device AI still works.',
      quota: 'Cloud AI free-tier quota reached. Cloud AI is paused for a while; the game keeps working.', appcheck: 'App Check verification failed (connection error).',
      'device-unavailable': 'On-device AI is not available on this device/browser. Switch to AUTO or CLOUD.', timeout: 'The AI took too long and was stopped.',
      blocked: 'The AI returned no answer.', network: 'Connection error. Check your network.', unknown: 'Something went wrong.',
    } as Record<string, string>,
  },
};

// ---------------- 状態表示 ----------------
export function statusLabel(lang: Lang): { text: string; cls: string } {
  const en = lang === 'en';
  const s = hybridAI.status;
  if (!hybridAI.configured) return { text: en ? 'AI unavailable' : 'AI 利用不可', cls: 'ng' };
  if (!navigator.onLine && hybridAI.deviceAvail !== 'available') return { text: en ? 'Offline' : 'オフライン', cls: 'ng' };
  if (s === 'downloading' || hybridAI.deviceAvail === 'downloading') return { text: en ? 'Model downloading' : 'モデルをダウンロード中', cls: 'wait' };
  if (s === 'busy') return { text: en ? 'AI working…' : 'AI 処理中…', cls: 'wait' };
  if (s === 'error') return { text: en ? 'Connection error' : '接続エラー', cls: 'ng' };
  if (s === 'quota') return { text: en ? 'Cloud quota reached' : 'クラウド上限', cls: 'ng' };
  if (hybridAI.lastPath === 'ON_DEVICE') return { text: en ? 'On-device AI' : '端末内 AI', cls: 'ok' };
  if (hybridAI.lastPath === 'IN_CLOUD') return { text: en ? 'Cloud AI' : 'クラウド AI', cls: 'ok' };
  if (hybridAI.deviceAvail === 'available') return { text: en ? 'On-device AI ready' : '端末内 AI 準備OK', cls: 'ok' };
  if (!navigator.onLine) return { text: en ? 'Offline' : 'オフライン', cls: 'ng' };
  return { text: en ? 'Cloud AI ready' : 'クラウド AI 待機中', cls: 'ok' };
}

const MODE_KEY = 'dsrai.mode', LANG_KEY = 'dsrai.lang';
export function getMode(): AIMode { try { const m = localStorage.getItem(MODE_KEY); if (m === 'auto' || m === 'device' || m === 'cloud') return m; } catch { /* noop */ } return 'auto'; }
function setMode(m: AIMode) { try { localStorage.setItem(MODE_KEY, m); } catch { /* noop */ } }
export function getLang(game?: Game): Lang { try { const l = localStorage.getItem(LANG_KEY); if (l === 'ja' || l === 'en') return l; } catch { /* noop */ } return uiLang(); }
export function setLang(l: Lang) { try { localStorage.setItem(LANG_KEY, l); } catch { /* noop */ } }

function segCtl<V extends string>(cur: V, items: [V, string][], on: (v: V) => void) {
  const wrap = h('div', { class: 'seg ai-seg' });
  const draw = (v: V) => { clear(wrap); for (const [k, lab] of items) wrap.appendChild(h('button', { class: k === v ? 'on' : '', onclick: () => { draw(k); on(k); } }, lab)); };
  draw(cur);
  return wrap;
}

// ---------------- プロンプト ----------------
function reportLines(r: FlightReport, lang: Lang): [string, string][] {
  const en = lang === 'en';
  const axes = (w: Record<string, number>) => Object.entries(w).filter(([, n]) => n > 0).map(([a, n]) => `${en ? AXIS_EN[a] || a : AXIS_JA2[a] || a} ×${n}`).join(', ') || (en ? 'none' : 'なし');
  if (r.kind === 'practice') return [
    [en ? 'Lesson' : 'レッスン', lessonName(r.lessonId, lang)],
    [en ? 'Score / grade' : '点数 / 評価', `${r.score} / ${r.grade}`],
    ...r.parts.map((p) => [en ? `${p.en} (0-100)` : `${p.ja === '衝突回数' ? '衝突の評価' : p.ja}（100点満点）`, String(p.value)] as [string, string]),
    [en ? 'Time (target)' : 'タイム（目安）', `${r.timeSec}s (${r.parSec}s)`],
    [en ? 'Collisions' : '衝突回数', String(r.crashes)],
    [en ? 'Wrong-direction inputs' : '逆方向の操作', axes(r.wrongInputs)],
    ...(r.landingErrorM !== null ? [[en ? 'Landing error' : '着陸のずれ', `${r.landingErrorM} m`] as [string, string]] : []),
    [en ? 'Stick mode / assist' : '操作モード / アシスト', `Mode ${r.stickMode} / ${r.assist}`],
    [en ? 'Previous best' : 'これまでの最高点', r.clearsBefore ? String(r.prevBestScore) : (en ? 'first clear' : '初クリア')],
  ];
  if (r.kind === 'practice-fail') return [
    [en ? 'Lesson' : 'レッスン', lessonName(r.lessonId, lang)],
    [en ? 'Result' : '結果', en ? `Failed at step ${r.stepIndex + 1}/${r.stepCount}` : `ステップ ${r.stepIndex + 1}/${r.stepCount} で失敗`],
    [en ? 'Reason (game)' : '理由（ゲーム判定）', r.reason],
    [en ? 'Time' : 'タイム', `${r.timeSec}s`], [en ? 'Collisions' : '衝突回数', String(r.crashes)],
    [en ? 'Wrong-direction inputs' : '逆方向の操作', axes(r.wrongInputs)], [en ? 'Stick mode / assist' : '操作モード / アシスト', `Mode ${r.stickMode} / ${r.assist}`],
  ];
  return [
    [en ? 'Course' : 'コース', `${r.course} (${r.format}, ${r.difficulty})`],
    ...(r.rank !== null ? [[en ? 'Rank' : '順位', `${r.rank} / ${r.racers}`] as [string, string]] : []),
    [en ? 'Total time' : '合計タイム', `${r.totalSec}s`],
    [en ? 'Lap times' : 'ラップ', r.lapSec.map((t) => `${t}s`).join(' / ')],
    [en ? 'Best lap (previous)' : 'ベストラップ（前回まで）', `${r.bestLapSec ?? '-'}s (${r.prevBestLapSec ?? '-'}s)`],
    [en ? 'Medal targets bronze/silver/gold' : 'メダル目標 銅/銀/金', r.targetLapSec.map((t) => `${t}s`).join(' / ')],
    [en ? 'Crashes' : '墜落回数', String(r.crashes)],
    [en ? 'Stick mode / assist' : '操作モード / アシスト', `Mode ${r.stickMode} / ${r.assist}`],
  ];
}

function buildPrompt(r: FlightReport, lang: Lang) {
  const en = lang === 'en';
  const catalog = LESSONS.map((l) => `${l.id}: ${en ? lessonTitleEn(l.id) : jaLessonTitle(l.id, l.title)} [${l.skills.map((s) => (en ? SKILL_EN[s] || s : s)).join(', ')}]`).join('\n');
  const data = reportLines(r, lang).map(([k, v]) => `- ${k}: ${v}`).join('\n');
  const intro = en
    ? 'You are a friendly drone flight instructor inside a drone flight training game for adult beginners. Review ONE flight using ONLY the measured data below. Do not invent numbers that are not in the data. Scores are 0-100 (higher is better).'
    : 'あなたは大人の初心者向けドローン操縦練習ゲームの、やさしい飛行インストラクターです。下の実測データ「だけ」を使って 1 回の飛行を講評してください。データにない数値を作らないでください。点数は 0〜100（高いほど良い）です。';
  const out = en
    ? 'Reply in English with ONLY a JSON object, no markdown:\n{"summary":"1 sentence","good":["1-2 short points"],"improve":["1-2 short points"],"advice":"1-2 sentences of concrete stick technique","recommendedLessonId":"exactly one ID such as L05 from the lesson list","reason":"why that lesson, 1 sentence","nextGoal":"one measurable goal for next time"}'
    : '日本語で、次の JSON オブジェクト「だけ」を返してください（マークダウン不要）：\n{"summary":"1文のまとめ","good":["良かった点を1〜2個"],"improve":["改善点を1〜2個"],"advice":"具体的なスティック操作のコツを1〜2文","recommendedLessonId":"レッスン一覧のIDを1つ（例：L05）","reason":"そのレッスンを選んだ理由を1文","nextGoal":"次回の数値目標を1つ"}';
  return `${intro}\n\n[${en ? 'Measured flight data' : '実測データ'}]\n${data}\n\n[${en ? 'Lesson list' : 'レッスン一覧'}]\n${catalog}\n\n${out}`;
}

interface Coach { summary: string; good: string[]; improve: string[]; advice: string; recommendedLessonId: string; reason: string; nextGoal: string }
export const COACH_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' }, good: { type: 'array', items: { type: 'string' } }, improve: { type: 'array', items: { type: 'string' } },
    advice: { type: 'string' }, recommendedLessonId: { type: 'string', enum: Array.from({ length: 20 }, (_, i) => `L${String(i + 1).padStart(2, '0')}`) },
    reason: { type: 'string' }, nextGoal: { type: 'string' },
  },
  required: ['summary', 'good', 'improve', 'advice', 'recommendedLessonId', 'reason', 'nextGoal'],
};
hybridAI.schema = COACH_SCHEMA;
const KEYS = ['summary', 'good', 'improve', 'advice', 'recommendedLessonId', 'reason', 'nextGoal'];
/** 小さなモデルが返す「ほぼ JSON」（引用符の未エスケープなど）も、キーごとに取り出して読む */
function lenientParse(t: string): Record<string, unknown> | null {
  const o: Record<string, unknown> = {};
  const next = `(?=\\s*,\\s*"(?:${KEYS.join('|')})"\\s*:|\\s*\\}\\s*$)`;
  for (const k of KEYS) {
    const arr = t.match(new RegExp(`"${k}"\\s*:\\s*\\[([\\s\\S]*?)\\]${next}`));
    if (arr) { o[k] = arr[1].split(/"\s*,\s*"/).map((x) => x.replace(/^\s*"|"\s*$/g, '').trim()).filter(Boolean); continue; }
    const str = t.match(new RegExp(`"${k}"\\s*:\\s*"([\\s\\S]*?)"${next}`));
    if (str) o[k] = str[1].replace(/\\"/g, '"').replace(/\\n/g, ' ');
  }
  return Object.keys(o).length >= 3 ? o : null;
}
function parseCoach(text: string): Coach | null {
  const t = text.replace(/```(json)?/gi, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    let o: Record<string, unknown> | null;
    try { o = JSON.parse(t.slice(a, b + 1)) as Record<string, unknown>; } catch { o = lenientParse(t.slice(a, b + 1)); }
    if (!o) return null;
    const str = (v: unknown, n = 280) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
    const arr = (v: unknown) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map((x) => str(x, 200)).filter(Boolean).slice(0, 3);
    const c: Coach = { summary: str(o.summary), good: arr(o.good), improve: arr(o.improve), advice: str(o.advice, 400), recommendedLessonId: normId(str(o.recommendedLessonId, 12)), reason: str(o.reason), nextGoal: str(o.nextGoal) };
    if (!c.summary && !c.advice && !c.good.length) return null;
    return c;
  } catch { return null; }
}
function normId(v: string) { const m = v.toUpperCase().match(/L?\s*(\d{1,2})/); return m ? `L${m[1].padStart(2, '0')}` : v; }
/** L01〜L20 の実在するレッスン ID だけを採用 */
export function validLessonId(id: string) { return /^L(0[1-9]|1\d|20)$/.test(id) && LESSONS.some((l) => l.id === id); }

// ---------------- 飛行分析画面 ----------------
export function openCoach(game: Game) {
  let lang = getLang(game);
  let mode = getMode();
  const report = getLastReport();
  const body = h('div', { class: 'ai-coach' });
  const chip = h('span', { class: 'ai-chip' });
  const resultBox = h('div', { class: 'ai-result' });
  const actBtn = h('button', { class: 'btn yellow ai-go' }) as HTMLButtonElement;
  let timer = 0;
  const L = () => T[lang];
  const refreshChip = () => { const s = statusLabel(lang); chip.textContent = s.text; chip.className = `ai-chip ${s.cls}`; };
  const refreshBtn = () => {
    const cd = hybridAI.cooldownLeft();
    actBtn.disabled = hybridAI.busy || cd > 0 || !report || !hybridAI.configured;
    actBtn.textContent = hybridAI.busy ? L().thinking : cd > 0 ? `${L().analyze}（${L().wait(cd)}）` : L().analyze;
    if (actBtn.disabled) actBtn.setAttribute('disabled', ''); else actBtn.removeAttribute('disabled');
  };
  const off = hybridAI.onChange(() => { refreshChip(); refreshBtn(); });
  timer = window.setInterval(refreshBtn, 1000);

  const render = () => {
    clear(body);
    refreshChip();
    body.append(
      h('div', { class: 'ai-head' }, h('h3', null, L().title), chip),
      h('div', { class: 'ai-ctl' },
        h('span', { class: 'ai-k' }, L().mode), segCtl<AIMode>(mode, [['auto', L().modes.auto], ['device', L().modes.device], ['cloud', L().modes.cloud]], (v) => { mode = v; setMode(v); }),
        h('span', { class: 'ai-k' }, L().lang), segCtl<Lang>(lang, [['ja', '日本語'], ['en', 'English']], (v) => { lang = v; setLang(v); render(); })),
      report ? h('div', { class: 'ai-measured' }, h('div', { class: 'ai-sec' }, '📏 ' + L().measured),
        h('div', { class: 'ai-kv' }, ...reportLines(report, lang).map(([k, v]) => h('div', null, h('span', null, k), h('b', null, v)))))
        : h('div', { class: 'ai-empty' }, L().noReport),
      resultBox,
      infoToggle(L().privacy, h('div', { class: 'ai-small' }, L().privacyText), h('div', { class: 'ai-small' }, L().disclaimer), h('div', { class: 'ai-small' }, L().usage(hybridAI.usage.cloud, AI_LIMITS.cloudPerDay, hybridAI.usage.device))),
    );
    refreshBtn();
  };
  const showError = (e: unknown) => {
    clear(resultBox);
    const kind = e instanceof AIError ? e.kind : 'unknown';
    resultBox.append(h('div', null, h('div', { class: 'ai-err' }, L().errors[kind] || L().errors.unknown), kind === 'device-unavailable' ? h('div', { class: 'ai-small' }, L().deviceHelp) : null));
  };
  const showCoach = (c: Coach | null, raw: string, path: InferencePath, ms: number) => {
    clear(resultBox);
    const head = h('div', { class: 'ai-sec ai-gen' }, '🤖 ' + L().aiPart, h('span', { class: `ai-path ${path}` }, `${L().path[path]} · ${(ms / 1000).toFixed(1)}s`));
    if (!c) { resultBox.append(head, h('div', { class: 'ai-raw' }, raw.slice(0, 1200))); return; }
    let recId = c.recommendedLessonId, fromAI = true;
    if (!validLessonId(recId)) { recId = recommend(game)?.id || (report && 'lessonId' in report ? report.lessonId : 'L04'); fromAI = false; }
    const list = (items: string[]) => h('ul', null, ...items.map((x) => h('li', null, x)));
    resultBox.append(head, h('div', null,
      c.summary ? h('p', { class: 'ai-sum' }, c.summary) : null,
      c.good.length ? h('div', null, h('b', null, '👍 ' + L().good), list(c.good)) : null,
      c.improve.length ? h('div', null, h('b', null, '🔧 ' + L().improve), list(c.improve)) : null,
      c.advice ? h('div', null, h('b', null, '💡 ' + L().advice), h('p', null, c.advice)) : null,
      c.nextGoal ? h('div', null, h('b', null, '🎯 ' + L().goal), h('p', null, c.nextGoal)) : null,
      h('div', { class: 'ai-rec' }, h('b', null, '📘 ' + L().rec), h('div', null, lessonName(recId, lang), h('span', { class: 'ai-small' }, ' ' + (fromAI ? L().recAI : L().recRule))),
        fromAI && c.reason ? h('div', { class: 'ai-small' }, c.reason) : null,
        btn(L().startRec, () => { close(); game.setScene(() => new PracticeScene(game, recId)); }, { icon: 'next', cls: 'mint small ai-start-rec' })),
      h('div', { class: 'ai-small ai-disc' }, L().disclaimer)));
  };
  actBtn.onclick = async () => {
    if (actBtn.hasAttribute('disabled') || !report) return;
    clear(resultBox);
    resultBox.append(h('div', { class: 'ai-loading' }, h('i'), L().thinking));
    resultBox.scrollIntoView({ block: 'nearest' });
    refreshBtn();
    try {
      const r = await hybridAI.generate(buildPrompt(report, lang), { mode, lang, json: true });
      showCoach(parseCoach(r.text), r.text, r.path, r.ms);
    } catch (e) { showError(e); }
    resultBox.scrollIntoView({ block: 'nearest' });
    refreshBtn(); refreshChip();
  };
  render();
  hybridAI.checkDevice(lang).catch(() => { /* noop */ });
  const close = game.ui.modal(h('div', { class: 'panel dialog ai-dialog' }, body,
    h('div', { class: 'btns' }, h('button', { class: 'btn white', onclick: () => close() }, T[lang].close), actBtn)),
  () => { off(); clearInterval(timer); });
}

/** localhost 開発時だけ：firebaseConfig を貼り付ける欄（公開ビルドには出ない） */
function devConfigBox(done: () => void) {
  const ta = h('textarea', { class: 'text', style: 'width:100%;height:80px;font:12px monospace', placeholder: '{ apiKey: "...", projectId: "...", appId: "..." }' }) as HTMLTextAreaElement;
  const msg = h('div', { class: 'ai-err' });
  return h('div', { class: 'ai-empty' }, h('b', null, '開発用（localhost のみ）：firebaseConfig を貼り付け'), ta, msg,
    btn('保存', () => { try { if (setDevFirebaseConfig(ta.value)) done(); else msg.textContent = 'apiKey / projectId / appId が見つかりません'; } catch { msg.textContent = '読み取れませんでした'; } }, { cls: 'mint small' }));
}

// ---------------- タイトルの AI メニュー ----------------
export function aiMenu(game: Game) {
  let lang = getLang(game);
  let mode = getMode();
  const body = h('div', { class: 'ai-coach' });
  const out = h('div', { class: 'ai-result' });
  const off = hybridAI.onChange(() => render());
  const L = () => T[lang];
  const render = () => {
    clear(body);
    const s = statusLabel(lang);
    const dev = hybridAI.deviceAvail;
    const devText = lang === 'en'
      ? ({ available: 'available', downloadable: 'model not downloaded yet', downloading: `downloading ${Math.round(hybridAI.downloadProgress * 100)}%`, unavailable: 'not available on this device', none: 'not supported by this browser', unknown: 'not checked' } as Record<string, string>)[dev] || dev
      : ({ available: '使用可能', downloadable: 'モデル未ダウンロード', downloading: `ダウンロード中 ${Math.round(hybridAI.downloadProgress * 100)}%`, unavailable: 'この端末では使用不可', none: 'このブラウザは未対応', unknown: '未確認' } as Record<string, string>)[dev] || dev;
    body.append(
      h('div', { class: 'ai-head' }, h('h3', null, `${L().menuTitle} – Firebase AI Logic`), h('span', { class: `ai-chip ${s.cls}` }, s.text)),
      h('div', { class: 'ai-ctl' },
        h('span', { class: 'ai-k' }, L().mode), segCtl<AIMode>(mode, [['auto', L().modes.auto], ['device', L().modes.device], ['cloud', L().modes.cloud]], (v) => { mode = v; setMode(v); render(); }),
        h('span', { class: 'ai-k' }, L().lang), segCtl<Lang>(lang, [['ja', '日本語'], ['en', 'English']], (v) => { lang = v; setLang(v); render(); })),
      h('div', { class: 'ai-ctl' }, h('span', { class: 'ai-k' }, lang === 'en' ? 'Game UI language' : 'ゲーム画面の言語'),
        segCtl<Lang>(uiLang(), [['ja', '日本語'], ['en', 'English']], (v) => { if (v !== uiLang()) { setUiLang(v); setLang(v); location.reload(); } })),
      h('div', { class: 'ai-small' }, L().modeDesc[mode]),
      h('div', { class: 'ai-kv' },
        h('div', null, h('span', null, lang === 'en' ? 'On-device AI (Gemini Nano)' : '端末内 AI（Gemini Nano）'), h('b', null, devText)),
        h('div', null, h('span', null, lang === 'en' ? 'Cloud AI (Gemini Developer API, free tier)' : 'クラウド AI（Gemini Developer API・無料枠）'), h('b', null, hybridAI.configured ? (hybridAI.quotaBlocked() ? (lang === 'en' ? 'paused (quota)' : '一時停止（上限）') : (lang === 'en' ? 'configured' : '設定済み')) : (lang === 'en' ? 'not configured' : '未設定'))),
        h('div', null, h('span', null, lang === 'en' ? 'Usage' : '利用状況'), h('b', null, L().usage(hybridAI.usage.cloud, AI_LIMITS.cloudPerDay, hybridAI.usage.device))),
        h('div', null, h('span', null, 'SDK'), h('b', null, `Firebase JS SDK ${AI_CFG.sdkVersion}`)),
        h('div', null, h('span', null, lang === 'en' ? 'Build' : 'ビルド'), h('b', null, AI_CFG.buildStamp || '-')),
        h('div', null, h('span', null, lang === 'en' ? 'Cloud model' : 'クラウドのモデル'), h('b', null, AI_CFG.cloudModel || DEFAULT_CLOUD_MODEL)),
        h('div', null, h('span', null, 'App Check'), h('b', null, hybridAI.appCheck === 'none' ? (lang === 'en' ? 'starts on first AI use' : '初回の AI 利用時に開始') : hybridAI.appCheck === 'debug' ? (lang === 'en' ? 'debug provider (localhost)' : 'デバッグ（localhost）') : 'reCAPTCHA Enterprise (Fraud Defense)'))),
      ...(!hybridAI.configured && isLocalDev() ? [devConfigBox(render)] : []),
      h('div', { class: 'ai-row' },
        btn(L().checkDevice, () => { hybridAI.checkDevice(lang).then(render); }, { cls: 'white small' }),
        btn(L().prepDevice, async () => { clear(out); try { await hybridAI.prepareDevice(lang); } catch (e) { out.append(h('div', { class: 'ai-err' }, (e instanceof AIError ? L().errors[e.kind] : '') || String((e as Error).message || e))); } render(); }, { cls: 'white small', disabled: !hybridAI.configured }),
        btn(L().test, async () => {
          clear(out); out.append(h('div', { class: 'ai-loading' }, h('i'), L().thinking));
          try {
            const r = await hybridAI.generate(lang === 'en' ? 'Reply with one short friendly sentence that a drone flight coach would say to a beginner. No markdown.' : 'ドローン操縦の初心者にコーチがかける、短く前向きなひとことを日本語で1文だけ返してください。', { mode, lang });
            clear(out); out.append(h('div', { class: 'ai-sec ai-gen' }, '🤖 ' + L().aiPart, h('span', { class: `ai-path ${r.path}` }, `${L().path[r.path]} · ${(r.ms / 1000).toFixed(1)}s`)), h('p', null, r.text.slice(0, 400)));
          } catch (e) { clear(out); out.append(h('div', { class: 'ai-err' }, (e instanceof AIError ? L().errors[e.kind] : '') || L().errors.unknown)); }
          render();
        }, { cls: 'yellow small', disabled: !hybridAI.configured }),
        btn(L().lastAnalysis, () => openCoach(game), { cls: 'mint small' })),
      out,
      h('div', { class: 'ai-small' }, L().deviceHelp),
      infoToggle(L().privacy, h('div', { class: 'ai-small' }, L().privacyText), h('div', { class: 'ai-small' }, L().disclaimer)));
  };
  render();
  hybridAI.checkDevice(lang).catch(() => { /* noop */ });
  const close = game.ui.modal(h('div', { class: 'panel dialog ai-dialog' }, body, h('div', { class: 'btns' }, h('button', { class: 'btn white', onclick: () => close() }, lang === 'en' ? 'Close' : '閉じる'))), () => off());
}
