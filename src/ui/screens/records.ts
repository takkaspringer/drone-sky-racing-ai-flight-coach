// =============================================================
//  records.ts — 実績・コレクション・プレイ記録・総合達成率
// =============================================================
import type { Game } from '../../game/Game';
import { DRONES } from '../../game/Game';
import { h, clear, svg, fmtTime } from '../dom';
import { ICON, IconName } from '../icons';
import { btn, stars } from '../UI';
import { ACHIEVEMENTS } from '../../game/Progress';
import { COURSES } from '../../race/RaceStage';
import { MISSIONS } from '../../explore/Missions';
import { LESSONS } from '../../practice/PracticeScene';
import { QUESTIONS } from '../../quiz/QuizScene';
import { albumModal } from './exploreSelect';

export function completion(game: Game) {
  return game.progress.completion(MISSIONS.length, LESSONS.length, QUESTIONS.length, 24);
}

export function recordsScreen(game: Game, startTab: 'achievements' | 'stats' = 'achievements') {
  const d = game.save.data;
  let tab: 'achievements' | 'collection' | 'stats' = startTab;
  const tabs = h('div', { class: 'tabs' });
  const body = h('div', { class: 'scroll' });
  const render = () => {
    clear(tabs);
    for (const [k, n] of [['achievements', '実績・称号'], ['collection', 'コレクション'], ['stats', 'プレイ記録']] as const) tabs.appendChild(h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; render(); } }, n));
    clear(body);
    const comp = completion(game);
    const pct = Math.round(comp.total * 100);
    body.appendChild(h('div', { class: 'panel', style: 'margin-bottom:12px' },
      h('div', { class: 'row', style: 'justify-content:space-between;flex-wrap:wrap' }, h('h3', { style: 'margin:0' }, `総合達成率 ${pct}%`), h('span', { class: 'tag' }, `Lv.${d.level}　称号「${d.selectedTitle}」`)),
      h('div', { style: 'height:16px;border-radius:9px;background:#dfe7f2;overflow:hidden;margin:8px 0' }, h('i', { style: `display:block;height:100%;width:${pct}%;background:linear-gradient(90deg,#3fa9f5,#43c59e,#ffd23f)` })),
      h('div', { class: 'row', style: 'gap:16px;flex-wrap:wrap;font-weight:800;font-size:14px' },
        h('span', null, `🏁 レース ${Math.round(comp.parts.race * 100)}%`), h('span', null, `🧭 散策 ${Math.round(comp.parts.explore * 100)}%`), h('span', null, `🎓 練習 ${Math.round(comp.parts.practice * 100)}%`), h('span', null, `❓ クイズ ${Math.round(comp.parts.quiz * 100)}%`))));
    if (tab === 'achievements') {
      const got = ACHIEVEMENTS.filter((a) => d.achievements[a.id]).length;
      body.appendChild(h('div', { class: 'panel', style: 'margin-bottom:12px' }, h('h3', null, '称号（選ぶとタイトル画面に表示）'),
        h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }, ...d.titles.map((t) => h('button', { class: `btn small ${t === d.selectedTitle ? 'mint' : 'white'}`, onclick: () => { d.selectedTitle = t; game.save.saveSoon(); render(); } }, t)))));
      const grid = h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px' });
      for (const a of ACHIEVEMENTS) {
        const at = d.achievements[a.id];
        grid.appendChild(h('div', { class: `list-item ${at ? 'done' : 'locked'}` },
          h('div', { class: 'ic', style: `background:${at ? 'var(--sun)' : '#b8c4d6'};color:${at ? 'var(--navy)' : '#fff'}` }, svg(ICON[(a.icon as IconName)] || ICON.star)),
          h('div', { style: 'flex:1' }, h('div', { class: 'tt' }, a.name), h('div', { class: 'ds' }, a.desc), at ? h('div', { class: 'ds' }, new Date(at).toLocaleDateString('ja-JP') + (a.title ? `　称号「${a.title}」` : '')) : null)));
      }
      body.append(h('h3', { class: 'outline-thin' }, `実績 ${got} / ${ACHIEVEMENTS.length}`), grid);
    } else if (tab === 'collection') {
      const p = h('div', { class: 'panel' });
      p.append(h('h3', null, `ドローン ${d.unlockedDrones.length} / ${DRONES.length}`),
        h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }, ...DRONES.map((x) => h('span', { class: `tag ${d.unlockedDrones.includes(x.id) ? 'real' : ''}` }, d.unlockedDrones.includes(x.id) ? x.name : '？？？'))),
        h('h3', { style: 'margin-top:12px' }, `宝箱 ${d.treasures.length} / 24`),
        h('div', { class: 'muted' }, '散策モードの3つのマップに8個ずつ隠されています。'),
        h('h3', { style: 'margin-top:12px' }, `空撮写真 ${d.photos.length}枚`),
        btn('アルバムを見る', () => albumModal(game), { icon: 'album', cls: 'small' }),
        h('h3', { style: 'margin-top:12px' }, `隠しエリア ${d.hiddenFound.length} / 3`),
        h('h3', { style: 'margin-top:12px' }, 'デイリーチャレンジ（今日）'),
        ...game.progress.daily().map((x) => h('div', { style: 'font-weight:800' }, `${x.done ? '✅' : '⬜'} ${x.text}（${x.reward}コイン）`)));
      body.appendChild(p);
    } else {
      const s = d.stats;
      const p = h('div', { class: 'panel' });
      const row = (a: string, b: string) => h('div', { class: 'opt-row' }, h('div', { class: 'lbl' }, a), h('b', null, b));
      p.append(h('h3', null, 'プレイ記録'),
        row('総飛行時間', fmtTime(s.flightTime, false)), row('総飛行距離', `${(s.distance / 1000).toFixed(2)} km`),
        row('モード1での飛行時間', fmtTime(s.mode1Time, false)), row('モード2での飛行時間', fmtTime(s.mode2Time, false)), row('FPV視点での飛行時間', fmtTime(s.fpvTime, false)),
        row('離陸回数（練習）', String(s.takeoffs)), row('衝突回数', String(s.crashes)),
        row('レース出走 / 優勝', `${s.races} / ${s.wins}`), row('撮影した写真', `${s.photos}枚`),
        row('散策ミッション', `${game.progress.exploreDoneCount()} / ${MISSIONS.length}`),
        row('練習クリア', `${Object.values(d.practice).filter((x) => x.clears > 0).length} / ${LESSONS.length}`),
        row('クイズ習得', `${d.quizCorrect.length} / ${QUESTIONS.length}`), row('所持コイン（累計）', `${d.coins}（${d.totalCoinsEarned}）`));
      const rp = h('div', { class: 'panel', style: 'margin-top:12px' }, h('h3', null, 'コース別記録'));
      for (const c of COURSES) {
        const recs = Object.entries(d.races).filter(([k]) => k.startsWith(c.id + ':'));
        const bestLap = Math.min(...recs.map(([, r]) => r.bestLap ?? Infinity));
        const bestRank = Math.min(...recs.map(([, r]) => r.bestRank ?? 99));
        const st = Math.max(0, ...recs.map(([, r]) => r.stars ?? 0));
        rp.appendChild(h('div', { class: 'opt-row' }, h('div', { class: 'lbl' }, c.name, h('small', null, `プレイ ${recs.reduce((a, [, r]) => a + (r.plays || 0), 0)}回`)), stars(st), h('b', { style: 'min-width:150px;text-align:right' }, `${bestRank < 99 ? bestRank + '位' : '-'}　${fmtTime(bestLap)}`)));
      }
      rp.appendChild(h('div', { class: 'opt-row' }, h('div', { class: 'lbl' }, 'グランプリ最高成績'), h('b', null, ['easy', 'normal', 'hard'].map((k, i) => `${['初心者', '中級者', '上級者'][i]}:${d.grandPrix[k] ? d.grandPrix[k] + '位' : '-'}`).join('　'))));
      body.append(p, rp);
    }
  };
  render();
  const el = h('div', { class: 'screen solid' },
    h('div', { class: 'topbar' }, btn(null, () => game.go('title'), { icon: 'back', cls: 'white' }), h('div', { class: 'title outline' }, '実績・コレクション・記録'), h('div', { class: 'spacer' })),
    tabs, body);
  return { el, onBack: () => game.go('title') };
}
