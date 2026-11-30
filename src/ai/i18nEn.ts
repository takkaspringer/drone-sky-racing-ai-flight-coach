// =============================================================
//  i18nEn.ts — AI Flight Coach（ハッカソン版）の英語表示
//  ・大会要件「アプリは英語に対応」に合わせ、主要な流れ（タイトル → 練習 → 結果 → AI コーチ、レース）を英語化
//  ・画面の文字（DOM）を辞書と規則で置き換える方式（ゲームのロジックは変更しない）
//  ・3D 空間内の看板など Canvas に描く文字は対象外（日本語のまま）
// =============================================================
import lessonsEn from '../../data/lessons_en.json';

export type UILang = 'ja' | 'en';
const KEY = 'dsrai.uiLang';
export function uiLang(): UILang { try { const v = localStorage.getItem(KEY); if (v === 'ja' || v === 'en') return v; } catch { /* noop */ } return 'en'; }
export function setUiLang(l: UILang) { try { localStorage.setItem(KEY, l); } catch { /* noop */ } }

// ---------- レッスン本文 ----------
type Lesson = { id: string; title: string; intro: string; steps: { text: string }[] };
const orig = new Map<string, { title: string; intro: string; steps: string[] }>();
const TITLE_EN: Record<string, string> = {
  L01: 'Controller basics', L02: 'Takeoff', L03: 'Climb and descend', L04: 'Hovering', L05: 'Forward and backward', L06: 'Sideways movement',
  L07: 'Turning left and right', L08: 'Square flight', L09: 'Circle flight', L10: 'Figure-eight flight', L11: 'Nose-in flight', L12: 'Holding altitude',
  L13: 'Moving to a target point', L14: 'Flying through gates', L15: 'Slalom', L16: 'Obstacle avoidance', L17: 'Flying in tight spaces', L18: 'Precision landing',
  L19: 'Flying with the FPV camera', L20: 'Total flight challenge',
};
export function applyLessonLang(lessons: Lesson[], lang: UILang) {
  const en = lessonsEn as Record<string, { intro: string; steps: string[] }>;
  for (const l of lessons) {
    if (!orig.has(l.id)) orig.set(l.id, { title: l.title, intro: l.intro, steps: l.steps.map((s) => s.text) });
    const o = orig.get(l.id)!;
    const e = en[l.id];
    if (lang === 'en' && e) { l.title = TITLE_EN[l.id] || l.title; l.intro = e.intro; l.steps.forEach((s, i) => { s.text = e.steps[i] ?? o.steps[i]; }); }
    else { l.title = o.title; l.intro = o.intro; l.steps.forEach((s, i) => { s.text = o.steps[i]; }); }
  }
}
export const jaLessonTitle = (id: string, fallback: string) => orig.get(id)?.title || fallback;

// ---------- 画面の文字 ----------
const D: Record<string, string> = {
  // タイトル・メニュー
  'レース': 'Race', '散策': 'Explore', '練習': 'Practice', 'クイズ': 'Quiz', '7機のCPUと空中レース！': 'Air race against 7 CPU drones!',
  '広い世界を飛んで、宝探し・空撮・ミッション': 'Fly a big world: treasure, aerial photos, missions', 'はじめてでも安心。基本操作をステップで習得': 'Learn the basic controls step by step — beginner friendly',
  'ドローンの知識を4択クイズで楽しく学ぶ': 'Learn drone knowledge with a 4-choice quiz (Japanese only)', 'ガレージ': 'Garage', '実績': 'Awards', 'プレイ記録': 'Stats', '操作': 'Controls',
  'オプション': 'Options', 'クレジット': 'Credits', 'タップしてスタート': 'Tap to start', '全画面': 'Fullscreen', '実績・コレクション': 'Awards & collection',
  'お知らせ ›': 'Notice ›', 'お試し体験版': 'Trial version', 'Unity版で正式リリース予定': 'Full release planned (Unity)', '体験版': '体験版 Trial', '製作者　美味しい果糖': '製作者　美味しい果糖 ／ Created by Kato',
  'ようこそ、パイロット！': 'Welcome, pilot!', 'プレイヤーネーム': 'Player name', 'なまえ（12文字まで）': 'Name (max 12 chars)', '操作モード（スティック配置）': 'Stick mode (stick layout)',
  'モード1': 'Mode 1', 'モード2': 'Mode 2', 'どちらを選ぶ？': 'Which one?', '飛行スタイル': 'Flight style', 'はじめる！': "Let's go!", '閉じる': 'Close', 'パイロット': 'Pilot',
  'まずは「練習」で基本操作を覚えよう！': 'Start with "Practice" to learn the basic controls!',
  '初心者': 'Beginner', '標準': 'Standard', '初心者（位置・高度保持）': 'Beginner (position & altitude hold)', '標準（姿勢安定）': 'Standard (self-leveling)',
  'スティックを離すとその場で止まり、高度も保つ（GPS ポジションホールド相当）。速度に上限あり': 'Release the sticks and the drone stops and holds altitude (like GPS position hold). Speed is limited.',
  'スティック＝傾き。離すと水平に戻るが、惰性で進む。高度は自動で保つ': 'Stick = tilt. Releasing levels the drone but it keeps drifting. Altitude is held automatically.',
  'スロットル＝推力を直接操作（高度維持なし）。スティック＝傾き、離すと水平に戻る': 'Throttle = direct thrust (no altitude hold). Stick = tilt; releasing levels the drone.',
  'スロットル＝推力、スティック＝回転速度。離しても姿勢を保つ（自動水平復帰なし）': 'Throttle = thrust, stick = rotation rate. Attitude is kept when released (no self-leveling).',
  // 練習選択
  '練習モード': 'Practice mode', 'おすすめ': 'Recommended', 'このモードについて': 'About this mode', 'レッスン': 'Lessons', '屋内': 'Indoor', '屋内練習場': 'Indoor arena',
  '芝生広場': 'Lawn park', '障害物': 'Obstacles', '障害物コース': 'Obstacle course', '自由飛行（目的なしで練習）': 'Free flight (no goal)', '苦手かも：': 'Maybe weak at: ',
  '※ 成績はゲーム内の評価です（資格の取得を保証するものではありません）': '* Scores are in-game evaluations and do not guarantee any license.',
  // レッスン中
  'つぎへ': 'Next', 'はじめる': 'Start', 'くわしく見る': 'More details', 'ポイント': 'Key point', 'レッスンクリア！': 'Lesson clear!', 'レッスン失敗': 'Lesson failed',
  '覚えた操作': 'Skills learned', 'アドバイス': 'Advice', '一覧へ': 'Lessons', 'もう一度': 'Retry', '次のレッスンへ': 'Next lesson', '練習一覧': 'Lessons', '練習一覧へ': 'Lessons',
  'AIコーチ': 'AI Coach', 'スタート地点に戻りました': 'Returned to the start point', '機首の向きは変えずに！': "Don't change the nose direction!",
  '機首をこちら（操縦者）に向けたまま！': 'Keep the nose pointing at you (the pilot)!', 'ぶつかりすぎてしまった': 'Too many collisions', '機体が壊れてしまった': 'The drone was destroyed',
  'パッドの外に着陸した…もう一度離陸してやり直そう': 'Landed outside the pad… take off and try again',
  '※ ゲーム内の評価です（資格の合格を保証するものではありません）': '* In-game evaluation (does not guarantee passing any license exam).',
  '※ 成績はゲーム内の評価です（実際の操縦資格・実地試験の合格を保証するものではありません）': '* Scores are in-game evaluations (they do not guarantee a real pilot license or exam).',
  '操縦の正確性': 'Control accuracy', '高度の安定性': 'Altitude stability', 'クリア時間': 'Clear time', '衝突回数': 'Collisions', 'スムーズさ': 'Smoothness', '着陸精度': 'Landing accuracy', '理解度': 'Understanding',
  'その調子！次のレッスンにも挑戦しよう。': 'Nice! Try the next lesson too.',
  '目標に近づいたらスピードを落とし、小さくスティックを当てて微調整しましょう。行き過ぎたら反対方向に少しだけ。': 'Slow down near the target and make small stick corrections. If you overshoot, push slightly the other way.',
  '前後左右に動くときも、スロットルを中央付近でそっと保ちましょう。高度計の数字をこまめに確認するのがコツ。': 'Keep the throttle gently near center even while moving. Check the altimeter often.',
  '迷わず動けるよう、次の目標の方向を先に確認してから動き出しましょう。': 'Check the direction of the next target before you start moving.',
  '障害物の近くでは速度を落とし、「機体後方」視点で周囲をよく見ましょう。': 'Slow down near obstacles and use the "Behind drone" camera to look around.',
  'スティックを急にはじかず、ゆっくり倒してゆっくり戻すと機体の動きがなめらかになります。Expo設定を上げるのも効果的。': "Don't flick the sticks — move them slowly in and out for smoother flight. Raising Expo also helps.",
  '着陸の前にパッドの真上でいったん静止し、真下にゆっくり降ろしましょう。': 'Stop directly above the pad first, then descend slowly straight down.',
  '左': 'left', '右': 'right', '左スティック': 'left stick', '右スティック': 'right stick',
  // スキル名
  '基本': 'Basics', 'スロットル': 'Throttle', '高度': 'Altitude', 'ホバリング': 'Hovering', 'ピッチ': 'Pitch', 'ロール': 'Roll', 'ヨー': 'Yaw', '協調操作': 'Coordination',
  '対面': 'Nose-in', '向き': 'Orientation', '精密移動': 'Precision', 'ゲート': 'Gates', '障害物回避': 'Obstacle avoidance', '狭所': 'Tight spaces', '着陸': 'Landing', '総合': 'All-round',
  // 飛行中・ポーズ
  'ポーズ': 'Pause', '一時停止': 'Pause', '再開': 'Resume', 'やり直す': 'Restart', 'やり直し': 'Restart', '選択画面へ': 'Back to select', 'タイトルへ': 'Title', 'リセット': 'Reset',
  '操作方法': 'Controls', '視点切替': 'Camera', '視点切り替え': 'Camera', '三人称追従': 'Chase', '機体後方': 'Behind drone', '広角FPV': 'Wide FPV', '操縦者視点（目視）': 'Pilot view (line of sight)',
  'バッテリー': 'Battery', '耐久': 'Durability', '高度 m': 'Alt m', 'はい': 'Yes', 'いいえ': 'No', '戻る': 'Back', '次へ': 'Next', 'スタート': 'Start', '設定': 'Settings',
  '最初からやり直しますか？\n現在の進行状況は失われます。': 'Restart from the beginning?\nCurrent progress will be lost.',
  'ステージ選択に戻りますか？\n現在の進行状況は失われます。': 'Return to stage select?\nCurrent progress will be lost.',
  'タイトルに戻りますか？\n現在の進行状況は失われます。': 'Return to the title?\nCurrent progress will be lost.',
  'スマートフォンを横向きにしてください': 'Please rotate your phone to landscape', 'このゲームは横画面で遊ぶように作られています': 'This game is designed for landscape play',
  // レース
  'レースモード': 'Race mode', 'レース形式': 'Race type', 'コース': 'Course', 'CPUの強さ': 'CPU level', '使用ドローン': 'Drone', '機体変更': 'Change drone', 'スタート！': 'Start!',
  '初心者向け': 'Beginner', '中級者向け': 'Intermediate', '上級者向け': 'Advanced', '未走行': 'Not raced', 'なし': 'None', 'グランプリ：3コース連戦': 'Grand Prix: 3 races',
  '好きなコースで7機のCPUと1レース。アイテムあり。': 'One race against 7 CPUs on any course. Items on.', 'ひとりで走り、ベストタイムに挑戦。自己ベストのゴーストと競える。': 'Race alone for the best time against your ghost.',
  'アイテムなしで、純粋な操縦テクニックだけを競うレース。': 'No items — pure piloting skill.', '3コースを連続で走り、順位ポイントの合計で総合優勝を目指す。': 'Race 3 courses in a row and win on total points.',
  'レース結果': 'Race result', 'タイムアタック結果': 'Time attack result', '自己ベスト更新！': 'New personal best!', 'スタイル': 'Style', 'メダルなし': 'No medal', 'ノーミス！': 'No miss!',
  '次のレースへ': 'Next race', '大接戦！': 'Photo finish!',
};
const AX: Record<string, string> = { '上昇': 'Up', '下降': 'Down', '前進': 'Fwd', '後進': 'Back', '左旋回': 'Turn L', '右旋回': 'Turn R', '左移動': 'Left', '右移動': 'Right' };
const R: [RegExp, (...m: string[]) => string][] = [
  [/^([▲◀])(\S+) ([▼▶])(\S+)$/, (_, a, b, c, d) => `${a}${AX[b] || b} ${c}${AX[d] || d}`],
  [/^(上下|左右)：(\S+)／(\S+)$/, (_, k, a, b) => `${k === '上下' ? 'Up/Down' : 'Left/Right'}: ${AX[a] || a}/${AX[b] || b}`],
  [/^レッスン ?(\d+)$/, (_, n) => `Lesson ${n}`],
  [/^レッスン(\d+)：(.+)$/, (_, n, t) => `Lesson ${n}: ${t}`],
  [/^レッスン(\d+)をはじめる$/, (_, n) => `Start lesson ${n}`],
  [/^ステップ (\d+) \/ (\d+)$/, (_, a, b) => `Step ${a} / ${b}`],
  [/^(\d+)\/(\d+) クリア$/, (_, a, b) => `${a}/${b} cleared`],
  [/^操作モード(\d)で練習中$/, (_, m) => `Practicing in Mode ${m}`],
  [/^(\d+)点$/, (_, n) => `${n} pts`],
  [/^いまの高さ ([\d.]+)m → 目標 ([\d.]+)m$/, (_, a, b) => `Height ${a} m → target ${b} m`],
  [/^目標まで ([\d.]+)m$/, (_, a) => `${a} m to target`],
  [/^パッド中心まで 水平 ([\d.]+)m$/, (_, a) => `${a} m (horizontal) to pad center`],
  [/^ゲート (\d+) \/ (\d+)$/, (_, a, b) => `Gate ${a} / ${b}`],
  [/^ポイント (\d+) \/ (\d+)　（([\d.]+)m）$/, (_, a, b, c) => `Point ${a} / ${b} (${c} m)`],
  [/^高さ ([\d.]+)m（([\d.]+)〜([\d.]+)mを保とう）$/, (_, a, b, c) => `Height ${a} m (keep ${b}–${c} m)`],
  [/^向きのずれ (-?\d+)°(　位置は動かさずに)?$/, (_, a, b) => `Heading error ${a}°${b ? ' — don\'t move position' : ''}`],
  [/^逆方向です！ (.+)は、光っている矢印の向きに倒しましょう$/, (_, a) => `Wrong direction! Push ${axisEn(a)} toward the glowing arrow`],
  [/^操作モード(\d)・光っている方向に動かすスティックです$/, (_, m) => `Mode ${m} · move the stick toward the glowing direction`],
  [/^よくできました！ モード(\d)のスティックはこうなっています。$/, (_, m) => `Well done! This is the stick layout for Mode ${m}.`],
  [/^レッスン(\d+)「(.+)」　タイム (.+)　衝突 (\d+)回$/, (_, n, t, tm, c) => `Lesson ${n} "${t}"  Time ${tm}  Collisions ${c}`],
  [/^おすすめ：レッスン(\d+)「(.+)」$/, (_, n, t) => `Recommended: Lesson ${n} "${t}"`],
  [/^(.+)\n落ち着いて、もう一度やってみよう。スピードを落とすと成功しやすくなります。$/, (_, r) => `${D[r] || r}\nStay calm and try again. Flying slower makes it easier.`],
  [/^視点：(.+)$/, (_, a) => `Camera: ${D[a] || a}`],
  [/^(\d+)位$/, (_, n) => `${ordinal(Number(n))}`],
  [/^ベストラップ (.+) ／ 自己ベスト (.+)$/, (_, a, b) => `Best lap ${a} / Personal best ${b}`],
  [/^(\d+)周 ／ (.+)$/, (_, n, s) => `${n} laps / ${s}`],
  [/^モード(\d)・(.+)$/, (_, m, s) => `Mode ${m} · ${s}`],
  [/^「(.+)」 ／ 操作 モード(\d)$/, (_, t, m) => `"${t}" / Stick Mode ${m}`],
  [/^デイリー：(.+)$/, (_, a) => `Daily: ${a}`],
  [/^(.+)を逆に倒すことが(\d+)回ありました。モード(\d)では(左|右)スティックです。スティックの矢印と見本の動きを見てから、ゆっくり倒してみましょう。$/,
    (_, a, n, m, s) => `You pushed ${axisEn(a)} the wrong way ${n} times. In Mode ${m} it is the ${s === '左' ? 'left' : 'right'} stick. Watch the stick arrow and the demo, then push slowly.`],
];
function axisEn(a: string) { return ({ '上昇・下降（スロットル）': 'climb/descend (throttle)', '前進・後進（ピッチ）': 'forward/back (pitch)', '旋回（ヨー）': 'turn (yaw)', '左右移動（ロール）': 'sideways (roll)' } as Record<string, string>)[a] || a; }
function ordinal(n: number) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

const JP = /[ぁ-んァ-ヶ一-龥]/;
function tr(s: string): string | null {
  if (!JP.test(s)) return null;
  const t = s.trim();
  if (D[t] !== undefined) return s.replace(t, D[t]);
  for (const [re, f] of R) { const m = t.match(re); if (m) return s.replace(t, f(...m)); }
  // 「・」区切りのスキル一覧など
  if (/^[^・]+(・[^・]+)+$/.test(t) && t.split('・').every((x) => D[x])) return s.replace(t, t.split('・').map((x) => D[x]).join(' · '));
  return null;
}
function walk(n: Node) {
  if (n.nodeType === 3) { const v = tr(n.nodeValue || ''); if (v !== null && v !== n.nodeValue) n.nodeValue = v; return; }
  if (n.nodeType !== 1) return;
  const el = n as Element;
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.closest('.ai-coach,.ai-gate,[data-no-tr]')) return;
  for (const a of ['title', 'aria-label', 'placeholder']) { const v = el.getAttribute(a); if (v) { const t = tr(v); if (t !== null) el.setAttribute(a, t); } }
  for (const c of Array.from(el.childNodes)) walk(c);
}
let obs: MutationObserver | null = null;
export function startTranslator(root: HTMLElement) {
  if (obs) return;
  walk(root);
  obs = new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') walk(m.target); else m.addedNodes.forEach(walk); } });
  obs.observe(root, { subtree: true, childList: true, characterData: true });
}
export function stopTranslator() { obs?.disconnect(); obs = null; }
