// =============================================================
//  practiceSelect.ts — 練習モードのカリキュラム一覧
// =============================================================
import type { Game } from '../../game/Game';
import { h, svg } from '../dom';
import { ICON } from '../icons';
import { infoToggle, btn, stars } from '../UI';
import { LESSONS, PracticeScene, recommend } from '../../practice/PracticeScene';
import { FreeFlightScene } from '../../game/FreeFlightScene';
import { IndoorArena, LawnPark, ObstacleField } from '../../stages/practice';

const STAGE_NAME: Record<string, string> = { indoor: '屋内練習場', lawn: '芝生広場', obstacle: '障害物コース' };

export function practiceSelectScreen(game: Game) {
  const d = game.save.data;
  const rec = recommend(game);
  const cleared = LESSONS.filter((l) => d.practice[l.id]?.clears > 0).length;
  const list = h('div', { class: 'grid lesson-grid', style: 'grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px' });
  for (const l of LESSONS) {
    const r = d.practice[l.id];
    list.appendChild(h('div', { class: `list-item ${r?.clears ? 'done' : ''}`, tabindex: '0', style: rec?.id === l.id ? 'border-color:var(--sun);box-shadow:0 0 0 3px rgba(255,210,63,.5)' : '', onclick: () => game.setScene(() => new PracticeScene(game, l.id)) },
      h('div', { class: 'ic', style: `background:${r?.clears ? 'var(--mint)' : 'var(--sky)'};font-weight:800` }, String(l.no)),
      h('div', { style: 'flex:1;min-width:0' }, h('div', { class: 'tt' }, l.title, rec?.id === l.id ? h('span', { class: 'tag', style: 'margin-left:6px;background:var(--sun)' }, 'おすすめ') : null), h('div', { class: 'ds' }, `${STAGE_NAME[l.stage]}・${l.skills.join('・')}`)),
      h('div', { style: 'text-align:right' }, r ? h('div', { style: `font-weight:800;font-size:20px;color:${r.grade === 'S' ? 'var(--sun2)' : 'var(--navy)'}` }, r.grade) : null, stars(r?.stars || 0))));
  }
  const weak = Object.entries(d.weakSkills).sort((a, b) => a[1] - b[1]).slice(0, 3);
  const el = h('div', { class: 'screen' },
    h('div', { class: 'topbar' }, btn(null, () => game.go('title'), { icon: 'back', cls: 'white' }), h('div', { class: 'title outline' }, '練習モード'), h('div', { class: 'spacer' }),
      h('div', { class: 'pill' }, svg(ICON.practice), `${cleared}/${LESSONS.length} クリア`)),
    h('div', { class: 'panel sel-panel' }, h('div', { class: 'panel-body scroll' },
      h('div', { class: 'sel-sec' },
        h('div', { class: 'row pr-top', style: 'flex-wrap:wrap;gap:10px;align-items:flex-start' },
          h('div', { class: 'pr-left', style: 'flex:1;min-width:240px' },
            h('h3', null, `操作モード${d.settings.stickMode}で練習中`),
            infoToggle('このモードについて', 'レッスン1から順番にクリアすると、離陸・ホバリング・前後左右・旋回・対面飛行・8の字・着陸などの基本操作が身につきます。説明やガイドは選んだ操作モードに合わせて変わります。', h('div', { class: 'disclaimer', style: 'margin-top:8px' }, '練習中の成績はゲーム内の評価です。実際の操縦資格（無人航空機操縦者技能証明）や実地試験の合格を保証するものではありません。')),
            weak.length ? h('div', { class: 'pr-weak', style: 'margin-top:6px;font-weight:800;font-size:14px' }, '苦手かも：' + weak.map(([k, v]) => `${k}(${v})`).join('　')) : null),
          h('div', { class: 'pr-free', style: 'display:flex;flex-direction:column;gap:8px' },
            h('div', { class: 'pr-free-k', style: 'font-weight:800;font-size:13px' }, '自由飛行（目的なしで練習）'),
            h('div', { class: 'row', style: 'flex-wrap:wrap' },
              btn('屋内', () => game.setScene(() => new FreeFlightScene(game, () => new IndoorArena(), '屋内練習場')), { cls: 'white small' }),
              btn('芝生広場', () => game.setScene(() => new FreeFlightScene(game, () => new LawnPark(), '芝生広場')), { cls: 'white small' }),
              btn('障害物', () => game.setScene(() => new FreeFlightScene(game, () => new ObstacleField(), '障害物コース')), { cls: 'white small' })))),
        h('div', { class: 'sel-note pr-note' }, '※ 成績はゲーム内の評価です（資格の取得を保証するものではありません）')),
      h('div', { class: 'sel-sec' }, h('h3', null, 'レッスン'), list)),
    rec ? h('div', { class: 'panel-foot' }, h('div', { class: 'foot-info' }, h('div', { class: 'fi-k' }, 'おすすめ'), h('div', { class: 'fi-v' }, `レッスン${rec.no}`), h('div', { class: 'fi-s' }, rec.title)),
      btn(`レッスン${rec.no}をはじめる`, () => game.setScene(() => new PracticeScene(game, rec.id)), { icon: 'play', cls: 'mint start-btn', autofocus: true }), h('div', { class: 'foot-side' })) : null));
  return { el, onBack: () => game.go('title') };
}
