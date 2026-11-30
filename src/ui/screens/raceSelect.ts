// =============================================================
//  raceSelect.ts — レースモードの形式・コース・難易度選択
// =============================================================
import type { Game } from '../../game/Game';
import type { MenuScene } from '../../game/MenuScene';
import { h, clear, svg, fmtTime } from '../dom';
import { ICON } from '../icons';
import { btn, stars } from '../UI';
import { seg } from './options';
import { COURSES, CourseDef } from '../../race/RaceStage';
import { RaceScene, RaceFormat, Difficulty, FORMAT_NAME, DIFF_NAME } from '../../race/RaceScene';
import { flightStyleName } from '../../save/settings';
import { medalRank, MEDAL_NAME } from '../../race/RaceStyle';

const THEME: Record<string, [string, string, string]> = {
  tropical: ['#2fd3cf', '#69c063', '#f3dfa8'],
  neon: ['#1a1040', '#ff2bd6', '#00e5ff'],
  mountain: ['#9ec5e8', '#7fae5a', '#f2f6fa'],
};
export function courseThumb(c: CourseDef, w = 320, hh = 150) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = hh;
  const g = cv.getContext('2d')!;
  const [bg, land, line] = THEME[c.id];
  g.fillStyle = bg; g.fillRect(0, 0, w, hh);
  const xs = c.path.map((p) => p[0]), zs = c.path.map((p) => p[2]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const k = Math.min((w - 40) / (maxX - minX), (hh - 30) / (maxZ - minZ));
  const tx = (x: number) => w / 2 + (x - (minX + maxX) / 2) * k, tz = (z: number) => hh / 2 + (z - (minZ + maxZ) / 2) * k;
  g.fillStyle = land; g.globalAlpha = 0.6;
  g.beginPath(); g.ellipse(w / 2, hh / 2, w * 0.38, hh * 0.4, 0, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 1;
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (const [lw, col] of [[10, 'rgba(16,39,77,.8)'], [5, line]] as [number, string][]) {
    g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
    c.path.forEach((p, i) => (i ? g.lineTo(tx(p[0]), tz(p[2])) : g.moveTo(tx(p[0]), tz(p[2]))));
    g.closePath(); g.stroke();
  }
  const s = c.path[0];
  g.fillStyle = '#ffd23f'; g.strokeStyle = '#10274d'; g.lineWidth = 3;
  g.beginPath(); g.arc(tx(s[0]), tz(s[2]), 7, 0, Math.PI * 2); g.fill(); g.stroke();
  return cv;
}

export function raceSelectScreen(game: Game, _scene: MenuScene) {
  const d = game.save.data;
  const st = (window as unknown as { __raceSel?: { format: RaceFormat; course: string; diff: Difficulty } }).__raceSel ||= { format: 'single', course: 'tropical', diff: 'easy' };
  // パネル＝上：設定（スクロール）、下：機体と「スタート！」（常に見える）
  const body = h('div', { class: 'panel-body scroll' });
  const foot = h('div', { class: 'panel-foot' });
  const render = () => {
    const keep = body.scrollTop;
    clear(body); clear(foot);
    const p = body;
    // 形式（説明は選んでいる形式の分だけ、1行）
    p.append(h('div', { class: 'sel-sec sel-format' }, h('h3', null, 'レース形式'),
      seg(st.format, (['grandprix', 'single', 'timeattack', 'pure'] as RaceFormat[]).map((f) => [f, FORMAT_NAME[f]] as [RaceFormat, string]), (v) => { st.format = v; render(); }),
      h('div', { class: 'sel-note' }, {
        grandprix: '3コースを連続で走り、順位ポイントの合計で総合優勝を目指す。',
        single: '好きなコースで7機のCPUと1レース。アイテムあり。',
        timeattack: 'ひとりで走り、ベストタイムに挑戦。自己ベストのゴーストと競える。',
        pure: 'アイテムなしで、純粋な操縦テクニックだけを競うレース。',
      }[st.format])));
    // コース
    if (st.format !== 'grandprix') {
      const grid = h('div', { class: 'course-grid' });
      for (const c of COURSES) {
        const recKey = `${c.id}:${st.format}:${st.diff}`;
        const rec = d.races[recKey];
        const tag = { easy: ['easy', '初心者向け'], normal: ['mid', '中級者向け'], hard: ['hard', '上級者向け'] }[c.difficulty as 'easy' | 'normal' | 'hard'];
        // コースメダル（形式・難易度を問わず、そのコースで取った一番よいメダル）
        const medal = Object.entries(d.races).filter(([k]) => k.startsWith(c.id + ':')).map(([, r]) => r.medal).sort((a, b) => medalRank(b) - medalRank(a))[0];
        const thumb = h('div', { class: 'thumb' }, courseThumb(c), h('span', { class: `tag ${tag[0]} diff` }, tag[1]),
          medal ? h('div', { class: `medal mini ${medal}`, title: `${MEDAL_NAME[medal]}メダル`, style: 'position:absolute;right:6px;top:6px' }, h('span', null, MEDAL_NAME[medal][0])) : null);
        (thumb.firstChild as HTMLCanvasElement).style.cssText = 'width:100%;height:100%;display:block;object-fit:cover';
        grid.appendChild(h('div', { class: `card course-card ${st.course === c.id ? 'sel' : ''}`, 'data-click': '1', tabindex: '0', role: 'button', 'aria-pressed': String(st.course === c.id), onclick: () => { st.course = c.id; render(); } },
          thumb, h('div', { class: 'nm' }, c.name),
          h('div', { class: 'info' }, `${c.laps}周 ／ ${c.skills.slice(0, 2).join('・')}`),
          h('div', { class: 'cc-rec' }, stars(rec?.stars || 0), h('span', { class: 'num' }, rec?.bestLap ? `BEST ${fmtTime(rec.bestLap)}` : '未走行'))));
      }
      const cur = COURSES.find((c) => c.id === st.course)!;
      p.append(h('div', { class: 'sel-sec sel-course' }, h('h3', null, 'コース'), grid, h('div', { class: 'sel-note' }, h('b', null, cur.name), '：', cur.description)));
    } else {
      p.append(h('div', { class: 'sel-sec sel-course' }, h('h3', null, 'コース'), h('div', { class: 'card' }, h('b', null, 'グランプリ：3コース連戦'), h('div', { class: 'muted', style: 'font-size:13px' }, COURSES.map((c, i) => `第${i + 1}戦 ${c.name}`).join(' → ')),
        h('div', { class: 'muted', style: 'font-size:13px' }, `最高成績：${d.grandPrix[st.diff] ? d.grandPrix[st.diff] + '位' : 'なし'}`))));
    }
    // 難易度
    if (st.format !== 'timeattack') {
      p.append(h('div', { class: 'sel-sec sel-diff' }, h('h3', null, 'CPUの強さ'),
        seg(st.diff, (['easy', 'normal', 'hard'] as Difficulty[]).map((x) => [x, DIFF_NAME[x]] as [Difficulty, string]), (v) => { st.diff = v; render(); })));
    }
    // 下段：機体と操縦・スタート
    const def = game.droneDef(d.selectedDrone);
    foot.append(
      h('div', { class: 'foot-info' }, h('div', { class: 'fi-k' }, '使用ドローン'), h('div', { class: 'fi-v' }, def.name), h('div', { class: 'fi-s' }, `モード${d.settings.stickMode}・${flightStyleName(d.settings)}`)),
      btn('スタート！', start, { icon: 'play', cls: 'coral start-btn', autofocus: true }),
      h('div', { class: 'foot-side' }, btn('機体変更', () => game.go('garage', 'raceSelect'), { icon: 'garage', cls: 'white small' })));
    body.scrollTop = keep;
  };
  const start = () => {
    const cfg = st.format === 'grandprix'
      ? { format: st.format, course: COURSES[0].id, difficulty: st.diff, gp: { index: 0, points: {}, courses: COURSES.map((c) => c.id) } }
      : { format: st.format, course: st.course, difficulty: st.format === 'timeattack' ? 'normal' as Difficulty : st.diff };
    game.setScene(() => new RaceScene(game, cfg));
  };
  render();
  const el = h('div', { class: 'screen' },
    h('div', { class: 'topbar' }, btn(null, () => game.go('title'), { icon: 'back', cls: 'white' }), h('div', { class: 'title outline' }, 'レースモード'), h('div', { class: 'spacer' }),
      h('div', { class: 'pill' }, svg(ICON.coin), String(d.coins))),
    h('div', { class: 'panel sel-panel race-sel' }, body, foot));
  return { el, onBack: () => game.go('title') };
}
