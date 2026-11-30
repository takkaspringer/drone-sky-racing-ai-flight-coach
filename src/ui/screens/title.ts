import { BUILD_CONFIG, creatorCredit } from '../../config/build';
// =============================================================
//  title.ts — タイトル画面・メインメニュー・初回設定
// =============================================================
import type { Game } from '../../game/Game';
import { h, svg, clear } from '../dom';
import { ICON } from '../icons';
import { btn, infoToggle } from '../UI';
import { seg } from './options';
import { stickDiagram } from './controls';
import { xpForLevel } from '../../game/Progress';
import { optionsScreen, autoDetectPreset } from './options';
import { controlsScreen } from './controls';
import { AI_COACH } from '../../ai/aiConfig';
import { aiMenu, statusLabel, getLang, setLang } from '../../ai/coachUI';
import { uiLang, setUiLang } from '../../ai/i18nEn';
import { FLIGHT_STYLES, getFlightStyle, applyFlightStyle, type FlightStyle } from '../../save/settings';

const ART = {
  race: `<svg viewBox="0 0 100 100"><ellipse cx="50" cy="52" rx="34" ry="38" fill="none" stroke="#fff" stroke-width="9"/><ellipse cx="50" cy="52" rx="34" ry="38" fill="none" stroke="#ffd23f" stroke-width="3" stroke-dasharray="8 8"/><g transform="translate(50 56)"><rect x="-9" y="-5" width="18" height="10" rx="4" fill="#10274d"/><g fill="#10274d"><rect x="-26" y="-3" width="52" height="4" rx="2"/></g><ellipse cx="-24" cy="-6" rx="10" ry="3" fill="#fff" opacity=".9"/><ellipse cx="24" cy="-6" rx="10" ry="3" fill="#fff" opacity=".9"/></g></svg>`,
  explore: `<svg viewBox="0 0 100 100"><ellipse cx="50" cy="78" rx="42" ry="12" fill="#2fd3cf"/><path d="M14 78 Q30 52 50 60 Q66 44 86 78 Z" fill="#69c063"/><path d="M60 52 q2-14 4-22" stroke="#a77b4f" stroke-width="3" fill="none"/><path d="M64 30 q-12 -2 -16 6 M64 30 q10 -6 16 2 M64 30 q-6 -10 -14 -8" stroke="#3fa34d" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M34 22 a12 12 0 1 1 0.1 0 Z M34 22 L34 46" fill="#ff6f61"/><path d="M34 10 a12 12 0 0 1 12 12 c0 9 -12 22 -12 22 s-12 -13 -12 -22 a12 12 0 0 1 12 -12z" fill="#ff6f61" stroke="#fff" stroke-width="3"/><circle cx="34" cy="22" r="4.5" fill="#fff"/></svg>`,
  practice: `<svg viewBox="0 0 100 100"><path d="M30 88 L42 40 h10 L64 88 Z" fill="#ff8c42" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M36 66 h22 M39 54 h16" stroke="#fff" stroke-width="5"/><rect x="22" y="86" width="50" height="6" rx="3" fill="#10274d"/><g transform="translate(70 26)"><rect x="-7" y="-4" width="14" height="8" rx="3" fill="#fff"/><rect x="-20" y="-2" width="40" height="3" rx="1.5" fill="#fff"/><ellipse cx="-19" cy="-5" rx="8" ry="2.4" fill="#ffd23f"/><ellipse cx="19" cy="-5" rx="8" ry="2.4" fill="#ffd23f"/></g></svg>`,
  quiz: `<svg viewBox="0 0 100 100"><path d="M14 18 h60 a8 8 0 0 1 8 8 v34 a8 8 0 0 1 -8 8 h-30 l-16 14 v-14 h-14 a8 8 0 0 1 -8 -8 v-34 a8 8 0 0 1 8 -8z" fill="#fff"/><text x="44" y="57" text-anchor="middle" font-size="40" font-weight="900" fill="#8a5cff" font-family="sans-serif">?</text><path d="M80 66 l4 9 10 1 -7.5 7 2 10 -8.5 -5 -8.5 5 2 -10 -7.5 -7 10 -1z" fill="#ffd23f" stroke="#fff" stroke-width="2"/></svg>`,
};


/** オリジナルのタイトルロゴ（SVG）：機体シルエット＋スピード感のある文字 */
export function logoSvg(cls = '') {
  return `<svg class="logo-svg ${cls}" viewBox="0 0 520 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="DRONE SKY RACING">
  <defs>
    <linearGradient id="lgSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7ee8ff"/><stop offset="1" stop-color="#1f8fff"/></linearGradient>
    <linearGradient id="lgRace" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd23f"/><stop offset=".55" stop-color="#ff8a2a"/><stop offset="1" stop-color="#ff3d5a"/></linearGradient>
    <linearGradient id="lgBand" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#10274d" stop-opacity="0"/><stop offset=".15" stop-color="#10274d" stop-opacity=".85"/><stop offset=".85" stop-color="#10274d" stop-opacity=".85"/><stop offset="1" stop-color="#10274d" stop-opacity="0"/></linearGradient>
  </defs>
  <g class="lg-drone" transform="translate(452 40)">
    <path d="M-30 -10 L30 10 M-30 10 L30 -10" stroke="#10274d" stroke-width="9" stroke-linecap="round"/>
    <path d="M-30 -10 L30 10 M-30 10 L30 -10" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="0" cy="0" rx="13" ry="9" fill="#ffd23f" stroke="#10274d" stroke-width="3.5"/>
    <g class="lg-rot" fill="rgba(255,255,255,.75)" stroke="#10274d" stroke-width="3">
      <ellipse cx="-30" cy="-10" rx="16" ry="5"/><ellipse cx="30" cy="10" rx="16" ry="5"/><ellipse cx="-30" cy="10" rx="16" ry="5"/><ellipse cx="30" cy="-10" rx="16" ry="5"/>
    </g>
  </g>
  <path d="M8 172 Q 210 120 512 30" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 14" opacity=".8"/>
  <g font-family="'Arial Black','Hiragino Kaku Gothic StdN','BIZ UDPGothic',sans-serif" font-weight="900" font-style="italic">
    <text x="14" y="70" font-size="62" fill="#fff" stroke="#10274d" stroke-width="12" paint-order="stroke" letter-spacing="2">DRONE</text>
    <text x="266" y="70" font-size="62" fill="url(#lgSky)" stroke="#10274d" stroke-width="12" paint-order="stroke" letter-spacing="2">SKY</text>
    <text x="8" y="150" font-size="88" fill="url(#lgRace)" stroke="#10274d" stroke-width="14" paint-order="stroke" letter-spacing="3">RACING</text>
  </g>
  <g stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"><path d="M-10 102 h40"/><path d="M-10 118 h26"/><path d="M-10 134 h34"/></g>
  <rect x="0" y="166" width="440" height="34" rx="17" fill="url(#lgBand)"/>
  <text x="220" y="190" text-anchor="middle" font-size="19" font-weight="900" fill="#fff" letter-spacing="7" font-family="'Hiragino Maru Gothic ProN','BIZ UDPGothic',sans-serif">ドローン・スカイレーシング</text>
</svg>`;
}
let splashShown = false;

export function titleMenu(game: Game) {
  const d = game.save.data;
  const tile = (key: keyof typeof ART, num: string, name: string, desc: string, c: string, c2: string, go: () => void) =>
    h('button', { class: 'mode-tile', style: `--c:${c};--c2:${c2}`, onclick: go },
      h('span', { class: 'num' }, num), h('div', { class: 'name' }, name), h('div', { class: 'desc' }, desc), h('span', { class: 'art', html: ART[key] }));
  const pill = h('div', { class: 'title-player' });
  const renderPill = () => {
    clear(pill);
    const need = xpForLevel(d.level);
    pill.append(
      h('div', { class: 'pill' }, svg(ICON.user), h('span', null, d.playerName), h('span', { class: 'lv' }, `Lv.${d.level}`), h('div', { class: 'xpbar' }, h('i', { style: `width:${Math.round((d.xp / need) * 100)}%` }))),
      h('div', { class: 'pill' }, svg(ICON.coin), String(d.coins)),
      ...(game.fullscreenSupported() ? [btn(null, () => game.toggleFullscreen(), { icon: 'fullscreen', cls: 'ghost small', title: '全画面' })] : []));
  };
  renderPill();
  const el = h('div', { class: 'screen title-screen', style: 'padding:0' },
    h('div', { class: 'title-logo' },
      h('div', { html: logoSvg() }),
      BUILD_CONFIG.isDemo ? h('div', { class: 'title-demo' }, h('span', null, BUILD_CONFIG.demoLabel)) : null,
      h('div', { class: 'outline-thin', style: 'margin-top:8px;font-size:13px;font-weight:800;opacity:.95' }, `「${d.selectedTitle}」 ／ 操作 モード${d.settings.stickMode}`)),
    pill,
    h('div', { class: 'mode-grid' },
      tile('race', '1', 'レース', '7機のCPUと空中レース！', '#ff6f61', '#d94a3d', () => game.go('raceSelect')),
      tile('explore', '2', '散策', '広い世界を飛んで、宝探し・空撮・ミッション', '#43c59e', '#2a9d7a', () => game.go('exploreSelect')),
      tile('practice', '3', '練習', 'はじめてでも安心。基本操作をステップで習得', '#3fa9f5', '#1e88e5', () => game.go('practiceSelect')),
      tile('quiz', '4', 'クイズ', 'ドローンの知識を4択クイズで楽しく学ぶ', '#8a5cff', '#6a3fe0', () => game.go('quiz'))),
    AI_COACH ? h('div', { class: 'ai-title-box', 'data-no-tr': '1' },
      h('button', { class: 'ai-title-btn', onclick: () => aiMenu(game) }, h('b', null, '🤖 AI Flight Coach'), h('span', null, statusLabel(getLang(game)).text)),
      h('button', { class: 'ai-lang-btn', onclick: () => { const v = uiLang() === 'en' ? 'ja' : 'en'; setUiLang(v); setLang(v); location.reload(); } }, uiLang() === 'en' ? '日本語' : 'English')) : null,
    h('div', { class: 'title-sub' },
      btn('ガレージ', () => game.go('garage'), { icon: 'garage', cls: 'yellow small' }),
      btn('実績', () => game.go('records', 'achievements'), { icon: 'trophy', cls: 'white small', title: '実績・コレクション' }),
      btn('プレイ記録', () => game.go('records', 'stats'), { icon: 'chart', cls: 'white small' }),
      btn('操作', () => game.ui.pushScreen(controlsScreen(game, () => game.ui.popScreen())), { icon: 'pad', cls: 'white small' }),
      btn('オプション', () => game.ui.pushScreen(optionsScreen(game, () => { game.ui.popScreen(); titleMenu(game); })), { icon: 'gear', cls: 'white small' }),
      btn('クレジット', () => credits(game), { icon: 'heart', cls: 'white small' })));
  if (BUILD_CONFIG.isDemo) el.appendChild(h('button', { class: 'title-notice', onclick: () => showNotice(game) }, h('b', null, BUILD_CONFIG.notice.title), h('span', null, BUILD_CONFIG.notice.lead), h('i', null, 'お知らせ ›')));
  if (BUILD_CONFIG.showCreatorCredit) el.appendChild(h('div', { class: 'title-credit' }, creatorCredit()));
  // 起動直後だけ「タップしてスタート」の画面を見せる
  if (!splashShown && d.firstRunDone) {
    splashShown = true;
    el.classList.add('splash');
    const start = () => {
      if (!el.classList.contains('splash')) return;
      el.classList.remove('splash'); el.classList.add('revealed');
      showDaily(game);
      game.audio.unlock?.(); game.audio.sfx('select');
      window.removeEventListener('keydown', key);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') start(); };
    el.appendChild(h('button', { class: 'press-start outline', onclick: start }, 'タップしてスタート'));
    el.addEventListener('pointerdown', (e) => { if (el.classList.contains('splash')) { e.stopPropagation(); start(); } }, { capture: true });
    window.addEventListener('keydown', key);
  } else splashShown = true;
  game.ui.setScreen({ el });
  if (!d.firstRunDone) setTimeout(() => firstRun(game), 400);
  else if (game.save.recovered) { game.save.recovered = false; game.ui.alert('セーブデータの一部が壊れていたため、自動バックアップから復旧しました。', 'セーブデータの復旧'); }
  else if (!el.classList.contains('splash')) showDaily(game);
}

let dailyShown = false;
function showDaily(game: Game) {
  if (dailyShown) return;
  dailyShown = true;
  const list = game.progress.daily();
  if (list.every((x) => x.done)) return;
  // 長文を出さない：1 件目だけ表示し、残りは件数で（全部は「実績・コレクション」で見られる）
  const rest = list.filter((x) => !x.done);
  setTimeout(() => game.ui.toast(`デイリー：${rest[0].text}${rest.length > 1 ? `（ほか${rest.length - 1}件）` : ''}`, 'gift'), 1200);
}

/** 初回起動時の設定 */
export function firstRun(game: Game) {
  const d = game.save.data;
  const name = h('input', { class: 'text', value: d.playerName === 'パイロット' ? '' : d.playerName, maxlength: '12', placeholder: 'なまえ（12文字まで）' }) as HTMLInputElement;
  const diag = h('div');
  const styleDesc = h('div', { class: 'fr-desc' }, FLIGHT_STYLES.find((x) => x.id === getFlightStyle(d.settings))!.desc);
  const upd = () => { clear(diag); diag.appendChild(stickDiagram(d.settings.stickMode, undefined, true)); };
  upd();
  const panel = h('div', { class: 'panel dialog first-run', style: 'max-width:760px' },
    h('h3', null, 'ようこそ、パイロット！'),
    h('div', { class: 'scroll fr-body' },
      h('div', { class: 'fr-col' },
        h('div', { class: 'fr-k' }, 'プレイヤーネーム'), name,
        h('div', { class: 'fr-k' }, '操作モード（スティック配置）'),
        seg(d.settings.stickMode, [[1, 'モード1'], [2, 'モード2']], (v) => { d.settings.stickMode = v; game.applySettings(); upd(); }),
        infoToggle('どちらを選ぶ？', '日本ではモード1・モード2の両方が使われています。国家資格の講習などで使う予定のモードがあれば、そちらを選びましょう。迷ったら、海外でも主流のモード2がおすすめです。あとからオプションでいつでも変更できます。')),
      h('div', { class: 'fr-col' },
        h('div', { class: 'fr-diag' }, diag),
        h('div', { class: 'fr-k' }, '飛行スタイル'),
        seg(getFlightStyle(d.settings), FLIGHT_STYLES.map((x) => [x.id, x.short] as [FlightStyle, string]), (v) => { applyFlightStyle(d.settings, v); game.applySettings(); styleDesc.textContent = FLIGHT_STYLES.find((x) => x.id === v)!.desc; }),
        styleDesc)),
    h('div', { class: 'btns fr-btns' },
      btn('はじめる！', () => {
        d.playerName = name.value.trim().slice(0, 12) || 'パイロット';
        d.firstRunDone = true;
        const pre = autoDetectPreset(game);
        game.save.save();
        void pre; // 画質は端末に合わせて自動設定（オプションで変更可）。お知らせは 1 つだけにして画面を埋めない
        close();
        titleMenu(game);
        if (BUILD_CONFIG.isDemo) showNotice(game);
        game.ui.toast('まずは「練習」で基本操作を覚えよう！', 'practice');
      }, { cls: 'mint', icon: 'check' })));
  const close = game.ui.modal(panel);
}

/** 体験版の案内（Unity版開発中・URLや仕様が変わる可能性） */
export function noticeBox() {
  const n = BUILD_CONFIG.notice;
  // ホーム画面への追加は任意の案内だけ（強制しない）。iPhone/iPad の Safari で、まだホーム画面から開いていないときに表示
  const nav = navigator as Navigator & { standalone?: boolean };
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = nav.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const tip = ios && !standalone ? h('p', { class: 'nb-tip' }, '💡 Safari の共有ボタン →「ホーム画面に追加」から開くと、アドレスバーのない広い画面で遊べます（追加しなくても遊べます）。') : null;
  return h('div', { class: 'notice-box' }, h('div', { class: 'nb-title' }, h('span', { class: 'demo-chip' }, BUILD_CONFIG.demoLabel), n.title), ...n.lines.map((l) => h('p', null, l)), tip);
}
export function showNotice(game: Game) {
  const close = game.ui.modal(h('div', { class: 'panel dialog', style: 'max-width:520px' }, noticeBox(), h('div', { class: 'btns', style: 'margin-top:10px' }, btn('OK', () => close(), { cls: 'mint', autofocus: true }))));
}

function credits(game: Game) {
  const close = game.ui.modal(h('div', { class: 'panel dialog', style: 'max-width:600px' },
    h('h3', null, 'クレジット'),
    h('div', { class: 'scroll', style: 'max-height:60vh;line-height:1.8' },
      h('p', null, h('b', null, 'DRONE SKY RACING（ドローン・スカイレーシング）'), BUILD_CONFIG.isDemo ? h('span', { class: 'demo-chip' }, BUILD_CONFIG.demoLabel) : null),
      BUILD_CONFIG.showCreatorCredit ? h('p', { class: 'credit-line' }, creatorCredit()) : null,
      BUILD_CONFIG.isDemo ? noticeBox() : null,
      h('p', null, 'クイズの法令・資格に関する問題は、国土交通省の公開資料を参照して作成した学習問題です（各問題に参照元を記載）。'),
      h('p', { class: 'disclaimer' }, 'このゲームの練習成績・クイズ結果はゲーム内の評価です。実際の無人航空機操縦者技能証明（国家資格）の取得や実地試験の合格を保証するものではありません。実際にドローンを飛ばすときは、航空法などの法令とルールを守り、安全に飛行してください。')),
    h('div', { class: 'btns', style: 'margin-top:12px' }, btn('閉じる', () => close(), { cls: 'white' }))));
}
