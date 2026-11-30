// =============================================================
//  QuizScene.ts — クイズモード（4択・学習進捗・お助け機能・クイズ王）
// =============================================================
import { stickDiagram } from '../ui/screens/controls';
import type { Game, Scene } from '../game/Game';
import quizData from '../../data/quiz.json';
import { h, clear, svg } from '../ui/dom';
import { ICON } from '../ui/icons';
import { btn, infoToggle } from '../ui/UI';
import { RNG } from '../engine/math';
import type { ActionButton } from '../input/types';

export interface QuizQ { id: string; question: string; choices: string[]; answer: number; explanation: string; difficulty: string; level: number; category: string; reference: string; referenceUrl: string; checkedDate: string; lawSensitive: boolean; }
export const QUESTIONS: QuizQ[] = quizData.questions as QuizQ[];
type QuizMode = 'normal' | 'review' | 'weak' | 'beginner' | 'advanced' | 'exam' | 'random' | 'allclear';
const MODE_NAME: Record<QuizMode, string> = {
  normal: 'チャレンジ（未習得の問題）', review: '復習（まちがえた問題だけ）', weak: '苦手克服（習得率の低い分野）', beginner: 'はじめて（初級の問題だけ）',
  advanced: '上級（上級の問題だけ）', exam: '資格対策（法令・上級）', random: '全問ランダム', allclear: '全問クリア（100問に連続挑戦）',
};
const LADDER = ['ルーキー', 'ビギナー', 'ブロンズ', 'シルバー', 'ゴールド', 'プラチナ', 'エース', 'エキスパート', 'マスター', 'グランドマスター', 'スカイ博士', 'スカイ名人', 'レジェンド', 'スーパーレジェンド', 'ドローンの達人'];

export class QuizScene implements Scene {
  name = 'quiz';
  paused = false;
  private root!: HTMLElement;
  private ui!: HTMLElement;
  private rng = new RNG(Date.now() & 0xffff);
  private set: QuizQ[] = [];
  private idx = 0;
  private order: number[] = [];
  private correct = 0;
  private streak = 0;
  private answered = false;
  private timerT = 0;
  private timeLimit = 40;
  private timerEl: HTMLElement | null = null;
  private life = { fifty: true, hint: true, skip: true };
  private newly: string[] = [];
  private mode: QuizMode = 'normal';
  private results: { q: QuizQ; ok: boolean | null }[] = [];
  private choiceEls: HTMLButtonElement[] = [];
  private paused2 = false;

  constructor(private game: Game) {}
  enter() {
    this.game.audio.playSong('quiz');
    this.root = h('div', { class: 'screen', style: 'padding:0' }, h('div', { class: 'quiz-stage lv1' }, h('div', { class: 'dots' }), h('div', { class: 'led' }), h('div', { class: 'beam b1' }), h('div', { class: 'beam b2' }), h('div', { class: 'beam b3' }), h('div', { class: 'beam b4' }), h('div', { class: 'floor' }), h('div', { class: 'audience' }), h('div', { class: 'stamp' })));
    this.ui = h('div', { class: 'quiz-ui' });
    this.root.appendChild(this.ui);
    this.game.ui.setScreen({ el: this.root, onBack: () => this.back() });
    window.addEventListener('keydown', this.keyH);
    this.menu();
  }
  private keyH = (e: KeyboardEvent) => {
    const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (m && this.set.length && !this.answered && !this.game.ui.hasModal()) { const k = +m[1] - 1; if (!this.choiceEls[k]?.classList.contains('out')) this.answer(k); }
  };
  exit() { this.game.audio.musicIntensity = 1; window.removeEventListener('keydown', this.keyH); }
  private back() {
    if (this.set.length && this.idx < this.set.length) {
      this.game.ui.confirm('クイズを中断してメニューに戻りますか？\n（ここまでの正解は記録されています）').then((ok) => { if (ok) { this.set = []; this.menu(); } });
    } else this.game.go('title');
  }

  // ---------------- メニュー ----------------
  private menu() {
    const g = this.game, d = g.save.data;
    this.set = [];
    g.audio.playSong('quiz');
    g.audio.musicIntensity = 0.6;
    const mastered = d.quizCorrect.length;
    const wrongN = Object.keys(d.quizWrong).filter((id) => !d.quizCorrect.includes(id)).length;
    const st = d.quizStats;
    const rate = st.answered ? Math.round((st.correct / st.answered) * 100) : 0;
    clear(this.ui);
    let count = 10;
    let mode: QuizMode = mastered >= QUESTIONS.length ? 'random' : 'normal';
    const cnt = h('div', { class: 'seg' });
    const renderCnt = () => { clear(cnt); for (const n of [10, 15, 30]) cnt.appendChild(h('button', { class: n === count ? 'on' : '', onclick: () => { count = n; renderCnt(); } }, `${n}問`)); };
    renderCnt();
    const modes = h('div', { class: 'q-modes' });
    const renderModes = () => {
      clear(modes);
      (Object.keys(MODE_NAME) as QuizMode[]).forEach((m) => {
        const dis = (m === 'review' && wrongN === 0) || (m === 'normal' && mastered >= QUESTIONS.length);
        const b = h('button', { class: `q-choice ${m === mode ? 'sel' : ''}`, style: dis ? 'opacity:.4' : '', onclick: () => { if (dis) return; mode = m; renderModes(); } }, h('span', { class: 'k' }, '●'), MODE_NAME[m] + (m === 'review' ? `（${wrongN}問）` : ''));
        modes.appendChild(b);
      });
    };
    renderModes();
    // 1 画面で完結：上に習得状況（コンパクト）、中にモード（2 列）、下に問題数と「クイズスタート！」を固定
    this.ui.append(
      h('div', { class: 'q-head' }, btn(null, () => g.go('title'), { icon: 'back', cls: 'white small' }), h('div', { class: 'q-title' }, 'スカイ・クイズ・チャレンジ'), h('div', { style: 'flex:1' }),
        btn('学習の記録', () => this.progressScreen(), { icon: 'chart', cls: 'white small' })),
      h('div', { class: 'q-menu2' },
        h('div', { class: 'q-box q-prog' },
          h('div', { class: 'qp-top' }, h('span', null, `習得 ${mastered} / ${QUESTIONS.length}問`), h('span', { class: 'q-rank' }, h('span', { class: 'lbl' }, 'ランク'), h('b', null, quizRank(mastered)))),
          h('div', { class: 'qp-bar' }, h('i', { style: `width:${(mastered / QUESTIONS.length) * 100}%` })),
          h('div', { class: 'qp-sub' }, `正答率 ${rate}%　最高連続 ${st.bestStreak}　${mastered >= QUESTIONS.length ? '🏆 ドローンクイズ王！' : '100問で「ドローンクイズ王」'}`),
          h('div', { class: 'q-rank' }, h('div', { class: 'trophies' }, ...TROPHIES.map((t) => h('div', { class: `tr ${mastered >= t.n ? 'on' : ''} ${t.cls}`, title: `${t.name}（${t.n}問習得）`, html: ICON.trophy }, h('small', null, `${t.n}`)))))),
        h('div', { class: 'scroll q-modes-wrap' }, modes)),
      h('div', { class: 'q-foot' },
        infoToggle('このクイズについて', 'このクイズは学習の補助です。資格の取得や試験の合格を保証するものではありません。法令・資格に関する問題は国土交通省等の公式資料を参照して作成した独自の学習問題です（確認日：' + quizData.sourcesCheckedDate + '）。法令は改正されることがあるため、最新情報は必ず公式サイトで確認してください。'),
        h('div', { style: 'flex:1' }),
        h('span', { class: 'qf-k' }, '問題数'), cnt,
        btn('クイズスタート！', () => this.start(mode, count), { icon: 'play', cls: 'yellow', autofocus: true })));
  }

  // ---------------- 出題 ----------------
  private start(mode: QuizMode, count: number) {
    const g = this.game, d = g.save.data;
    this.mode = mode;
    let pool: QuizQ[];
    if (mode === 'normal') pool = QUESTIONS.filter((q) => !d.quizCorrect.includes(q.id));
    else if (mode === 'review') pool = QUESTIONS.filter((q) => d.quizWrong[q.id] && !d.quizCorrect.includes(q.id));
    else if (mode === 'exam') pool = QUESTIONS.filter((q) => q.lawSensitive || q.level === 3);
    else if (mode === 'beginner') pool = QUESTIONS.filter((q) => q.difficulty === '初級');
    else if (mode === 'advanced') pool = QUESTIONS.filter((q) => q.difficulty === '上級');
    else if (mode === 'weak') {
      // 分野ごとの習得率を出し、低い 3 分野の未習得問題（なければ全問）から出題
      const cats = [...new Set(QUESTIONS.map((q) => q.category))].map((c) => { const qs = QUESTIONS.filter((q) => q.category === c); return { c, r: qs.filter((q) => d.quizCorrect.includes(q.id)).length / qs.length }; }).sort((a, b) => a.r - b.r).slice(0, 3).map((x) => x.c);
      pool = QUESTIONS.filter((q) => cats.includes(q.category) && !d.quizCorrect.includes(q.id));
      if (!pool.length) pool = QUESTIONS.filter((q) => cats.includes(q.category));
    } else pool = QUESTIONS.slice();
    if (mode === 'allclear') count = pool.length;
    if (!pool.length) { g.ui.alert(mode === 'review' ? '復習する問題はありません。' : '出題できる問題がありません。'); return; }
    // シャッフル → 難易度順（段階的に上昇）
    const shuffled = pool.slice().sort(() => this.rng.next() - 0.5).slice(0, count);
    shuffled.sort((a, b) => a.level - b.level);
    this.set = shuffled;
    this.idx = 0; this.correct = 0; this.streak = 0; this.newly = []; this.results = [];
    this.life = { fifty: true, hint: true, skip: true };
    d.quizStats.plays++;
    g.progress.unlock('quiz_first');
    g.save.saveSoon();
    this.show();
  }
  private show() {
    const g = this.game;
    const q = this.set[this.idx];
    if (!q) { this.finish(); return; }
    this.answered = false;
    const isFinal = this.idx === this.set.length - 1;
    g.audio.playSong(isFinal ? 'quizFinal' : 'quiz');
    g.audio.musicIntensity = 0.5 + (this.idx / this.set.length) * 0.5;
    this.timeLimit = q.level === 1 ? 45 : q.level === 2 ? 40 : 50;
    this.timerT = this.timeLimit;
    this.order = [0, 1, 2, 3].sort(() => this.rng.next() - 0.5);
    clear(this.ui);
    const stage = this.root.querySelector('.quiz-stage') as HTMLElement;
    stage.className = `quiz-stage lv${q.level}${isFinal ? ' final' : ''}`;
    const ladder = h('div', { class: 'q-side' }, ...this.set.map((_, i) => h('div', { class: i === this.idx ? 'cur' : i < this.idx ? 'done' : '' }, `${i + 1}　${LADDER[Math.min(LADDER.length - 1, Math.floor((i / Math.max(1, this.set.length - 1)) * (LADDER.length - 1)))]}`)));
    this.timerEl = h('div', { class: 'q-timer', style: '--p:100%' }, h('span', null, String(this.timeLimit)));
    const keys = ['A', 'B', 'C', 'D'];
    // 1 回目のタップで選ぶ → 「これで決定」（または同じ選択肢をもう一度）で回答。小さな画面での押し間違いを防ぐ
    this.picked = -1;
    this.choiceEls = this.order.map((ci, k) => h('button', { class: 'q-choice enter', style: `animation-delay:${0.55 + k * 0.16}s`, onclick: () => this.pick(k) }, h('span', { class: 'k' }, keys[k]), q.choices[ci]) as HTMLButtonElement);
    this.confirmBtn = btn('これで決定', () => { if (this.picked >= 0) this.answer(this.picked); }, { icon: 'check', cls: 'mint small q-confirm', disabled: true });
    const lifeBtn = (name: string, icon: keyof typeof ICON | null, has: boolean, fn: () => void) => btn(name, fn, { icon: icon || undefined, cls: 'small', disabled: !has });
    this.ui.append(
      h('div', { class: 'q-head' },
        btn(null, () => this.back(), { icon: 'pause', cls: 'white small' }),
        h('span', { class: 'q-num' }, isFinal ? `ファイナル！ 第${this.idx + 1}問` : `第${this.idx + 1}問`),
        h('span', { style: 'font-weight:800;opacity:.85' }, `残り ${this.set.length - this.idx - 1}問　${q.difficulty}`),
        h('div', { style: 'flex:1' }),
        this.streak >= 2 ? h('span', { class: 'q-num', style: 'background:linear-gradient(#ff9ec7,#ff5a8a);color:#fff' }, `${this.streak}連続正解中！`) : null,
        this.timerEl),
      ladder,
      h('div', { class: 'q-box enter' }, h('span', { class: 'cat' }, q.category), h('span', { class: 'lvb' }, ['', '初級', '中級', '上級'][q.level] || ''), q.question),
      h('div', { class: 'q-choices' }, ...this.choiceEls),
      h('div', { class: 'row', style: 'justify-content:center;margin-top:12px' },
        h('div', { class: 'q-life' },
          lifeBtn('50:50', null, this.life.fifty, () => this.useFifty()),
          lifeBtn('ヒント', 'hint', this.life.hint, () => this.useHint()),
          lifeBtn('スキップ', 'skip', this.life.skip, () => this.useSkip())), this.confirmBtn),
      h('div', { class: 'qhint' }));
    if (isFinal) { g.audio.sfx('drumroll'); this.root.querySelector('.quiz-stage')!.animate([{ filter: 'brightness(.4)' }, { filter: 'brightness(1.3)' }, { filter: 'brightness(1)' }], { duration: 1600 }); }
    else g.audio.sfx('reveal');
  }
  private picked = -1;
  private confirmBtn: HTMLElement | null = null;
  private pick(k: number) {
    if (this.answered || this.choiceEls[k].classList.contains('out')) return;
    if (this.picked === k) { this.answer(k); return; }
    this.picked = k;
    this.choiceEls.forEach((e, i) => e.classList.toggle('picked', i === k));
    this.confirmBtn?.removeAttribute('disabled');
    this.confirmBtn?.classList.add('ready');
    this.game.audio.sfx('select');
  }
  private useFifty() {
    if (!this.life.fifty || this.answered) return;
    this.life.fifty = false;
    const wrong = this.order.map((ci, k) => ({ ci, k })).filter((x) => x.ci !== this.set[this.idx].answer).sort(() => this.rng.next() - 0.5).slice(0, 2);
    for (const w of wrong) this.choiceEls[w.k].classList.add('out');
    this.game.audio.sfx('whoosh');
    (this.ui.querySelectorAll('.q-life .btn')[0] as HTMLButtonElement).setAttribute('disabled', '');
  }
  private useHint() {
    if (!this.life.hint || this.answered) return;
    this.life.hint = false;
    const q = this.set[this.idx];
    let hint = q.explanation.split('。')[0];
    const ans = q.choices[q.answer];
    for (const part of ans.split(/[（）、・\s]/).filter((s) => s.length >= 2)) hint = hint.split(part).join('〇〇');
    const el = this.ui.querySelector('.qhint') as HTMLElement;
    el.className = 'qhint q-hint-bar';
    el.innerHTML = '';
    el.append(h('b', null, '💡 ヒント：'), `${hint}。`);
    this.game.audio.sfx('select');
    (this.ui.querySelectorAll('.q-life .btn')[1] as HTMLButtonElement).setAttribute('disabled', '');
  }
  private useSkip() {
    if (!this.life.skip || this.answered) return;
    this.life.skip = false;
    this.answered = true;
    this.results.push({ q: this.set[this.idx], ok: null });
    this.game.audio.sfx('whoosh');
    this.idx++;
    this.show();
  }
  private answer(k: number) {
    if (this.answered) return;
    this.answered = true;
    const g = this.game, d = g.save.data;
    const q = this.set[this.idx];
    const ci = k >= 0 ? this.order[k] : -1;
    const ok = ci === q.answer;
    this.choiceEls.forEach((e) => { e.classList.remove('enter'); e.style.animationDelay = ''; });
    if (k >= 0) this.choiceEls[k].classList.add('sel');
    this.choiceEls.forEach((e) => e.classList.remove('picked'));
    this.confirmBtn?.setAttribute('disabled', '');
    g.audio.sfx('drumroll');
    const stage = this.root.querySelector('.quiz-stage') as HTMLElement;
    stage.classList.add('locking');
    this.ui.classList.add('locking');
    if (k >= 0) this.ui.appendChild(h('div', { class: 'q-lock outline' }, 'ファイナルアンサー！'));
    const reveal = () => {
      stage.classList.remove('locking'); this.ui.classList.remove('locking');
      this.ui.querySelector('.q-lock')?.remove();
      const stamp = stage.querySelector('.stamp') as HTMLElement;
      stamp.className = `stamp ${ok ? 'ok' : 'ng'}`; stamp.textContent = ok ? '◯' : '✕';
      void stamp.offsetWidth; stamp.classList.add('show');
      stage.classList.add(ok ? 'cheer' : 'boo');
      setTimeout(() => { stamp.classList.remove('show'); stage.classList.remove('cheer', 'boo'); }, 1400);
      const correctK = this.order.indexOf(q.answer);
      this.choiceEls[correctK].classList.add('correct');
      if (!ok && k >= 0) { this.choiceEls[k].classList.remove('sel'); this.choiceEls[k].classList.add('wrong'); }
      d.quizStats.answered++;
      if (ok) {
        this.correct++; this.streak++;
        d.quizStats.correct++;
        d.quizStats.bestStreak = Math.max(d.quizStats.bestStreak, this.streak);
        if (!d.quizCorrect.includes(q.id)) { d.quizCorrect.push(q.id); this.newly.push(q.id); }
        g.audio.sfx('correct');
        if (this.streak >= 3) { g.audio.sfx('coin'); g.progress.addCoins(5 * this.streak); }
        this.confetti(30);
      } else {
        this.streak = 0;
        d.quizWrong[q.id] = (d.quizWrong[q.id] || 0) + 1;
        g.audio.sfx('wrong');
        g.vibrate(80);
        this.root.querySelector('.quiz-stage')!.animate([{ filter: 'hue-rotate(0deg)' }, { filter: 'hue-rotate(140deg) brightness(.7)' }, { filter: 'none' }], { duration: 600 });
      }
      this.results.push({ q, ok });
      g.save.saveSoon();
      // 解説：まず「正解／不正解・正しい答え・ひとこと解説・次へ」だけ。詳しい解説・図・出典は「もっと詳しく」
      //（ボタンは常に画面内。読んでいる間はタイマーは止まっている）
      const hintEl = this.ui.querySelector('.qhint') as HTMLElement | null; if (hintEl) clear(hintEl);
      const first = q.explanation.split('。')[0] + '。';
      const rest = q.explanation.slice(first.length).trim();
      const last = this.idx >= this.set.length - 1;
      const close = g.ui.modal(h('div', { class: `panel dialog q-sheet ${ok ? 'ok' : 'ng'}` },
        h('div', { class: 'qs-verdict' }, ok ? '⭕ 正解！' : k < 0 ? '⏰ 時間切れ' : '❌ ざんねん'),
        h('div', { class: 'qs-answer' }, h('span', { class: 'lc-k' }, '正解'), q.choices[q.answer]),
        h('div', { class: 'qs-short' }, first),
        infoToggle('もっと詳しく',
          rest ? h('div', { style: 'margin-bottom:6px' }, rest) : null,
          q.category === 'モード1・モード2' || q.category === 'プロポ操作'
            ? h('div', { class: 'q-diagrams' }, h('div', null, h('b', null, 'モード1'), stickDiagram(1, undefined, true)), h('div', null, h('b', null, 'モード2'), stickDiagram(2, undefined, true)))
            : null,
          h('div', { class: 'src' }, `参考：${q.reference}`, q.referenceUrl ? h('span', null, '　', h('a', { href: q.referenceUrl, target: '_blank', rel: 'noopener' }, '資料を開く')) : null, (q as { sourceType?: string }).sourceType === 'official' ? `　（公式資料で確認：${q.checkedDate}）` : '', q.lawSensitive ? h('span', { style: 'color:#c62828' }, '　※法改正で変わることがあります') : null)),
        h('div', { class: 'btns' }, btn(last ? '結果を見る' : '次の問題へ', () => { close(); this.idx++; this.show(); }, { icon: 'next', cls: 'mint', autofocus: true }))));
    };
    setTimeout(reveal, this.idx === this.set.length - 1 ? 2400 : 1700);
  }
  private confetti(n: number) {
    const c = h('div', { class: 'confetti' });
    const cols = ['#ffd23f', '#ff6f61', '#3fa9f5', '#43c59e', '#ff9ec7', '#ffffff'];
    for (let i = 0; i < n; i++) c.appendChild(h('i', { style: `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-duration:${1.5 + Math.random() * 1.5}s;animation-delay:${Math.random() * 0.4}s` }));
    this.root.appendChild(c);
    setTimeout(() => c.remove(), 3500);
  }

  // ---------------- 結果 ----------------
  private finish() {
    const g = this.game, d = g.save.data;
    const total = this.set.length;
    const coins = this.correct * 10 + (this.correct === total ? 50 : 0);
    g.progress.addCoins(coins);
    g.progress.addXP(this.correct * 12);
    if (this.correct >= 5) g.progress.dailyProgress('quiz_5');
    if (this.correct === total && total >= 10) g.progress.unlock('quiz_perfect');
    if (d.quizCorrect.length >= 50) g.progress.unlock('quiz_50');
    g.progress.checkUnlocks();
    const king = d.quizCorrect.length >= QUESTIONS.length;
    const firstKing = king && !g.progress.has('quiz_king');
    g.save.save();
    g.audio.playSong('result');
    clear(this.ui);
    // 結果：上に成績、まん中に答え合わせ（ここだけスクロール）、下にボタンを固定
    this.ui.append(
      h('div', { class: 'q-result' },
        h('div', { class: 'qr-head' },
          h('div', { class: 'qr-score' }, `${total}問中 ${this.correct}問 正解！`),
          h('div', { class: 'qr-sub' }, `新しく習得 ${this.newly.length}問　習得済み ${d.quizCorrect.length}/${QUESTIONS.length}`, h('span', { class: 'pill' }, svg(ICON.coin), `+${coins}`))),
        h('div', { class: 'scroll qr-list' },
          h('div', { class: 'q-explain', style: 'text-align:left;margin:0 auto' },
            ...this.results.map((r) => h('div', { style: 'padding:4px 0;border-bottom:1px dashed #d5deeb' }, h('b', { style: `color:${r.ok ? '#139656' : r.ok === null ? '#9a6a00' : '#c62828'}` }, r.ok ? '⭕' : r.ok === null ? '⏭' : '❌'), ` ${r.q.question}`, r.ok ? null : h('div', { style: 'font-size:13px;color:#5e6b82' }, `正解：${r.q.choices[r.q.answer]}`))))),
        h('div', { class: 'qr-foot' },
          btn('もう一度', () => this.start(this.mode, total), { icon: 'retry', cls: 'yellow', autofocus: true }),
          btn('クイズメニュー', () => this.menu(), { icon: 'quiz', cls: 'white' }),
          btn('タイトルへ', () => g.go('title'), { icon: 'home', cls: 'white' }))));
    this.confetti(this.correct * 6);
    if (firstKing) setTimeout(() => this.kingCeremony(), 900);
  }
  /** 100問達成の記念演出 */
  private kingCeremony() {
    const g = this.game, d = g.save.data;
    g.progress.unlock('quiz_king');
    d.selectedTitle = 'ドローンクイズ王';
    g.save.save();
    g.audio.sfx('fanfare');
    setTimeout(() => g.audio.sfx('achieve'), 1600);
    for (let i = 0; i < 6; i++) setTimeout(() => this.confetti(90), i * 700);
    const date = new Date().toLocaleDateString('ja-JP');
    // 特別エンディング：学んだ分野が流れるクレジット風の演出
    const cats = Array.from(new Set(QUESTIONS.map((q) => q.category)));
    const roll = h('div', { class: 'q-ending-roll' }, h('div', { class: 'inner' },
      h('div', { class: 'big' }, 'CONGRATULATIONS!'),
      h('div', null, `${QUESTIONS.length}問 すべて正解`),
      h('div', { class: 'sp' }),
      h('div', { class: 'h' }, 'あなたが学んだこと'),
      ...cats.map((c) => h('div', null, c)),
      h('div', { class: 'sp' }),
      h('div', { class: 'h' }, 'これからも'),
      h('div', null, '安全第一で、ルールを守って'),
      h('div', null, '空の旅を楽しもう！'),
      h('div', { class: 'sp' }),
      h('div', { class: 'big' }, 'DRONE SKY RACING')));
    const close = g.ui.modal(h('div', { class: 'panel dialog q-ending', style: 'max-width:600px;text-align:center' },
      h('div', { class: 'trophy-big', style: 'margin:0 auto', html: ICON.trophy }),
      h('div', { style: 'font-size:30px;font-weight:800;color:#a87400;margin-top:8px' }, 'ドローンクイズ王'),
      h('div', { style: 'font-size:18px;font-weight:800;margin:6px 0' }, `${d.playerName} さん`),
      roll,
      h('div', { class: 'muted', style: 'margin-top:8px' }, `達成日：${date}`),
      h('div', { class: 'disclaimer', style: 'margin-top:10px;text-align:left' }, 'この称号はゲーム内のものです。実際の資格試験の合格を保証するものではありません。最新の法令は国土交通省の公式サイトで確認しましょう。'),
      h('div', { class: 'btns', style: 'margin-top:12px' }, btn('やったね！', () => close(), { cls: 'yellow', autofocus: true }))));
  }

  // ---------------- 学習の記録 ----------------
  private progressScreen() {
    const g = this.game, d = g.save.data;
    const cats = Array.from(new Set(QUESTIONS.map((q) => q.category)));
    const rows = cats.map((c) => {
      const qs = QUESTIONS.filter((q) => q.category === c);
      const m = qs.filter((q) => d.quizCorrect.includes(q.id)).length;
      return { c, m, n: qs.length, r: m / qs.length };
    }).sort((a, b) => a.r - b.r);
    const wrong = QUESTIONS.filter((q) => d.quizWrong[q.id] && !d.quizCorrect.includes(q.id));
    const st = d.quizStats;
    const close = g.ui.modal(h('div', { class: 'panel dialog', style: 'max-width:820px;width:94vw' },
      h('h3', null, '学習の記録'),
      h('div', { class: 'scroll', style: 'max-height:66vh' },
        h('div', { class: 'row', style: 'gap:16px;flex-wrap:wrap;font-weight:800' }, h('span', null, `習得 ${d.quizCorrect.length}/${QUESTIONS.length}`), h('span', null, `正答率 ${st.answered ? Math.round((st.correct / st.answered) * 100) : 0}%（${st.correct}/${st.answered}）`), h('span', null, `プレイ ${st.plays}回`)),
        h('h3', { style: 'margin-top:12px' }, 'カテゴリー別の習得率（苦手な順）'),
        ...rows.map((r) => h('div', { class: 'statbar' }, h('span', { class: 'lb', style: 'width:180px' }, r.c), h('div', { class: 'bars' }, ...Array.from({ length: 10 }, (_, i) => h('i', { class: i < Math.round(r.r * 10) ? 'on' : '' }))), h('span', { class: 'val' }, `${r.m}/${r.n}`))),
        h('h3', { style: 'margin-top:12px' }, `まちがえた問題（${wrong.length}問）`),
        wrong.length ? h('div', null, ...wrong.map((q) => h('div', { class: 'card', style: 'margin-bottom:6px' }, h('div', { style: 'font-weight:800' }, q.question), h('div', { style: 'color:#139656;font-weight:800' }, `正解：${q.choices[q.answer]}`), h('div', { class: 'muted', style: 'font-size:13px' }, q.explanation)))) : h('div', { class: 'muted' }, 'まちがえた問題はありません。')),
      h('div', { class: 'btns', style: 'margin-top:10px' },
        btn('学習記録をリセット', async () => {
          if (await g.ui.confirm('クイズの学習記録（習得済み・不正解の記録）をすべて消去しますか？', '消去する', 'やめる')) {
            d.quizCorrect = []; d.quizWrong = {}; d.quizStats = { answered: 0, correct: 0, plays: 0, bestStreak: 0 }; g.save.save(); close(); this.menu();
          }
        }, { cls: 'coral small' }),
        btn('閉じる', () => close(), { cls: 'white', autofocus: true }))));
  }

  update(dt: number) {
    if (!this.set.length || this.answered || this.idx >= this.set.length || this.game.ui.hasModal() || this.paused2) return;
    this.timerT -= dt;
    if (this.timerEl) {
      this.timerEl.style.setProperty('--p', `${Math.max(0, (this.timerT / this.timeLimit) * 100)}%`);
      const s = Math.ceil(Math.max(0, this.timerT));
      const sp = this.timerEl.querySelector('span')!;
      if (sp.textContent !== String(s)) { sp.textContent = String(s); if (s <= 5 && s > 0) this.game.audio.sfx('tick'); }
    }
    // 時間切れ：選んでいる答えがあればそれで回答、なければ時間切れ
    if (this.timerT <= 0) this.answer(this.picked >= 0 ? this.picked : -1);
  }
  render() {
    const gl = this.game.renderer.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0.04, 0.03, 0.15, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  onAction(a: ActionButton) {
    if (a === 'pause') this.back();
  }
  pause() { /* タイマーはモーダル表示中は止まる */ }
}

/** 習得数に応じたランク */
export function quizRank(n: number) {
  if (n >= 100) return 'ドローンクイズ王';
  if (n >= 90) return 'プラチナ博士';
  if (n >= 75) return 'ゴールド博士';
  if (n >= 50) return 'シルバー研究員';
  if (n >= 25) return 'ブロンズ研究員';
  if (n >= 10) return 'ドローン見習い';
  return 'ルーキー';
}
const TROPHIES = [
  { n: 25, name: 'ブロンズトロフィー', cls: 'bronze' },
  { n: 50, name: 'シルバートロフィー', cls: 'silver' },
  { n: 75, name: 'ゴールドトロフィー', cls: 'gold' },
  { n: 100, name: 'クイズ王トロフィー', cls: 'king' },
];
