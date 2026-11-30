import { startBench } from './ui/screens/options';
// =============================================================
//  DRONE SKY RACING — エントリーポイント
// =============================================================
import { Game } from './game/Game';
import { FreeFlightScene } from './game/FreeFlightScene';
import { LawnPark, IndoorArena, ObstacleField } from './stages/practice';
import { TitleScene } from './game/TitleScene';
import { MenuScene } from './game/MenuScene';
import { raceSelectScreen } from './ui/screens/raceSelect';
import { RaceScene, RaceConfig } from './race/RaceScene';
import { ExploreScene } from './explore/ExploreScene';
import { exploreSelectScreen } from './ui/screens/exploreSelect';
import { PracticeScene } from './practice/PracticeScene';
import { practiceSelectScreen } from './ui/screens/practiceSelect';
import { QuizScene } from './quiz/QuizScene';
import { garageScreen } from './ui/screens/garage';
import { recordsScreen, completion } from './ui/screens/records';

import { startViewportTracking } from './core/viewport';
import { AI_COACH } from './ai/aiConfig';
import { runGate } from './ai/gate';
import { uiLang, applyLessonLang, startTranslator } from './ai/i18nEn';
import { registerLanguage, setLanguage } from './core/i18n';
import { LESSONS } from './practice/PracticeScene';

function boot() {
  startViewportTracking();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui')!;
  if (AI_COACH) { applyLessonLang(LESSONS, uiLang()); if (uiLang() === 'en') { startTranslator(uiRoot); registerLanguage('en', { 'stick.up': 'Up', 'stick.down': 'Down', 'stick.fwd': 'Fwd', 'stick.back': 'Back', 'stick.yawL': 'Turn L', 'stick.yawR': 'Turn R', 'stick.left': 'Left', 'stick.right': 'Right', 'mode.race': 'Race', 'mode.explore': 'Explore', 'mode.practice': 'Practice', 'mode.quiz': 'Quiz', 'common.ok': 'OK', 'common.cancel': 'Cancel', 'common.back': 'Back' }); setLanguage('en'); } document.documentElement.lang = uiLang(); }
  let game: Game;
  try {
    game = new Game(canvas, uiRoot);
  } catch (e) {
    console.error(e);
    const ng = document.getElementById('nogl'); if (ng) ng.style.display = 'block';
    return;
  }
  if (AI_COACH && game.settings.language !== uiLang()) { game.settings.language = uiLang(); game.applySettings(); }
  if (__DEV__) (window as unknown as { game: Game }).game = game;
  if (__DEV__ && AI_COACH) import('./ai/flightReport').then((m) => import('./ai/coachUI').then((c) => { (window as unknown as Record<string, unknown>).__ai = { ...m, ...c }; }));
  game.scenes.title = () => new TitleScene(game);
  game.scenes.raceSelect = () => new MenuScene(game, 'raceSelect', (s) => raceSelectScreen(game, s), 'garage');
  game.scenes.race = (arg) => new RaceScene(game, arg as RaceConfig);
  game.scenes.exploreSelect = () => new MenuScene(game, 'exploreSelect', () => exploreSelectScreen(game), 'explore');
  game.scenes.explore = (arg) => new ExploreScene(game, String(arg || 'island'), __DEV__ ? new URLSearchParams(location.search).get('m') : null);
  game.scenes.practiceSelect = () => new MenuScene(game, 'practiceSelect', () => practiceSelectScreen(game), 'practice');
  game.scenes.practice = (arg) => new PracticeScene(game, String(arg || 'L01'));
  game.scenes.free = (arg) => new FreeFlightScene(game, () => arg === 'indoor' ? new IndoorArena() : arg === 'obstacle' ? new ObstacleField() : new LawnPark(), arg === 'indoor' ? '屋内練習場' : arg === 'obstacle' ? '障害物コース' : '芝生広場');
  game.scenes.quiz = () => new QuizScene(game);
  game.scenes.garage = (arg) => new MenuScene(game, 'garage', (s) => garageScreen(game, s, String(arg || 'title')), 'garage');
  game.scenes.records = (arg) => new MenuScene(game, 'records', () => recordsScreen(game, arg === 'stats' ? 'stats' : 'achievements'), 'garage');
  game.progress.setCompletionFn(() => completion(game).total);
  if (__DEV__) {
    // 開発版のみ：テスト・撮影用の URL パラメーター（公開用ビルドでは無効）
    const params = new URLSearchParams(location.search);
    if (params.get('nofirst')) game.save.data.firstRunDone = true;
    const sc = params.get('scene') || 'title';
    let arg: unknown = params.get('arg') || undefined;
    if (sc === 'race') arg = { format: params.get('format') || 'single', course: params.get('arg') || 'tropical', difficulty: 'normal' };
    game.go(sc, arg);
    game.start();
    // ?bench=15 で起動直後にベンチマーク（各画質15秒）。?diag=1 で診断オーバーレイ
    if (params.get('bench')) setTimeout(() => startBench(game, Number(params.get('bench')) || 15), 1500);
    if (params.get('diag')) game.diag.toggle(true);
  } else {
    game.go('title');
    game.start();
  }
  document.getElementById('boot')?.remove();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
// 同梱の丸ゴシック（M PLUS Rounded 1c・OFL、fonts/OFL.txt）。http(s) で開いたときだけ使う
// （index.html を直接開いた場合はブラウザがフォントファイルの読み込みを禁止するため、端末の丸ゴシックで表示）
if (location.protocol.startsWith('http')) {
  const st = document.createElement('style');
  st.textContent = [['500', '400 600'], ['700', '700'], ['800', '800 900']].map(([f, w]) => `@font-face{font-family:"DSR Rounded";src:url("fonts/dsr-rounded-${f}.woff2") format("woff2");font-weight:${w};font-style:normal;font-display:swap}`).join('');
  document.head.appendChild(st);
}
// 看板・ミニマップの文字にも使うため 3 つの太さを先に読み込む。最大 1.2 秒だけ待つ
const fontSet = (document as Document & { fonts?: FontFaceSet }).fonts;
const fontsReady = fontSet && location.protocol.startsWith('http')
  ? Promise.all(['500', '700', '800'].map((w) => fontSet.load(`${w} 20px "DSR Rounded"`).catch(() => null)))
  : null;
// AI Flight Coach（ハッカソン版）は成人限定のアクセス確認を通過してから起動
const start = () => (AI_COACH ? runGate(boot) : boot());
if (fontsReady) Promise.race([fontsReady, new Promise((r) => setTimeout(r, 1200))]).then(start, start);
else start();
