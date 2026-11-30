// =============================================================
//  exploreSelect.ts — 散策マップ選択・ミッション一覧・アルバム
// =============================================================
import type { Game } from '../../game/Game';
import { h, clear, svg } from '../dom';
import { ICON, IconName } from '../icons';
import { btn, stars } from '../UI';
import { EXPLORE_MAPS, ExploreScene } from '../../explore/ExploreScene';
import { MISSIONS, TYPE_INFO } from '../../explore/Missions';

const MAP_ART: Record<string, string> = {
  island: 'linear-gradient(180deg,#7fd3ff 0 45%,#2fd3cf 45% 70%,#f3dfa8 70%)',
  town: 'linear-gradient(180deg,#9ed4ff 0 40%,#b0bec5 40% 75%,#79c96a 75%)',
  mountain: 'linear-gradient(180deg,#a9c8ee 0 35%,#eef3f7 35% 45%,#7fae5a 45% 80%,#4f87b8 80%)',
};

export function exploreSelectScreen(game: Game) {
  const d = game.save.data;
  const st = (window as unknown as { __expSel?: { map: string } }).__expSel ||= { map: 'island' };
  const body = h('div', { class: 'panel-body scroll' });
  const render = () => {
    clear(body);
    const grid = h('div', { class: 'course-grid' });
    for (const m of EXPLORE_MAPS) {
      const ms = MISSIONS.filter((x) => x.map === m.id);
      const done = ms.filter((x) => d.missions[x.id]?.done).length;
      const ex = d.explored[m.id] ? Math.round((d.explored[m.id].split('').filter((c) => c === '1').length / d.explored[m.id].length) * 100) : 0;
      grid.appendChild(h('div', { class: `card course-card ${st.map === m.id ? 'sel' : ''}`, 'data-click': '1', tabindex: '0', onclick: () => { st.map = m.id; render(); } },
        h('div', { class: 'thumb', style: `background:${MAP_ART[m.id]}` }, h('span', { class: 'tag diff', style: `background:${m.color};color:#fff` }, `${done}/${ms.length} クリア`)),
        h('div', { class: 'nm' }, m.name), h('div', { class: 'info' }, m.desc),
        h('div', { class: 'row', style: 'justify-content:space-between;font-size:13px;font-weight:800' }, h('span', null, `🧭 探索率 ${ex}%`), h('span', null, `⭐ ${ms.reduce((s, x) => s + (d.missions[x.id]?.stars || 0), 0)}/${ms.length * 3}`))));
    }
    const curMap = EXPLORE_MAPS.find((x) => x.id === st.map)!;
    body.appendChild(h('div', { class: 'sel-sec' }, h('h3', null, 'マップ'), grid));
    foot.querySelector('.fi-v')!.textContent = curMap.name;
    const ms = MISSIONS.filter((x) => x.map === st.map);
    const list = h('div', { class: 'sel-sec' }, h('h3', null, 'ミッション（選んでスタート）'));
    const lg = h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:8px' });
    for (const m of ms) {
      const rec = d.missions[m.id];
      const locked = m.secret && !rec?.done && !d.hiddenFound.includes(String(m.params.zone));
      lg.appendChild(h('div', { class: `list-item ${rec?.done ? 'done' : ''}`, tabindex: '0', onclick: () => game.setScene(() => new ExploreScene(game, st.map, m.id)) },
        h('div', { class: 'ic', style: `background:${rec?.done ? 'var(--mint)' : 'var(--sky)'}` }, svg(ICON[TYPE_INFO[m.type].icon as IconName])),
        h('div', { style: 'flex:1;min-width:0' }, h('div', { class: 'tt' }, locked ? '？？？（隠しミッション）' : m.title), h('div', { class: 'ds' }, `${TYPE_INFO[m.type].name}・${m.skill}`)),
        stars(rec?.stars || 0)));
    }
    list.appendChild(lg);
    body.appendChild(list);
  };
  const foot = h('div', { class: 'panel-foot' }, h('div', { class: 'foot-info' }, h('div', { class: 'fi-k' }, '選んでいるマップ'), h('div', { class: 'fi-v' }, '')),
    btn('自由に探索する', () => game.setScene(() => new ExploreScene(game, st.map)), { icon: 'explore', cls: 'mint start-btn', autofocus: true }), h('div', { class: 'foot-side' }));
  render();
  const el = h('div', { class: 'screen' },
    h('div', { class: 'topbar' }, btn(null, () => game.go('title'), { icon: 'back', cls: 'white' }), h('div', { class: 'title outline' }, '散策モード'), h('div', { class: 'spacer' }),
      btn('アルバム', () => albumModal(game), { icon: 'album', cls: 'white small' }),
      h('div', { class: 'pill' }, svg(ICON.gift), `${d.treasures.length}/24`)),
    h('div', { class: 'panel sel-panel' }, body, foot));
  return { el, onBack: () => game.go('title') };
}

/** 空撮写真アルバム */
export function albumModal(game: Game) {
  const d = game.save.data;
  const grid = h('div', { class: 'gallery' });
  const render = () => {
    clear(grid);
    if (!d.photos.length) grid.appendChild(h('div', { class: 'muted' }, 'まだ写真がありません。散策モードでカメラボタン（Vキー）を押して撮影しよう！'));
    for (const p of d.photos.slice().reverse()) {
      grid.appendChild(h('div', { class: 'ph', onclick: () => openPhoto(p.id, p.subject || '', p.score) },
        h('img', { src: p.thumb, alt: '' }),
        p.award ? h('div', { class: `award ${p.award}` }, p.award) : null,
        h('div', { class: 'cap' }, h('span', null, p.subject || EXPLORE_MAPS.find((m) => m.id === p.map)?.name || ''), h('span', null, `${p.score}点`))));
    }
  };
  // 名所図鑑：マップごとに、発見した名所とベスト写真。未発見は「？？？」
  const dex = h('div');
  const renderDex = () => {
    clear(dex);
    for (const m of EXPLORE_MAPS) {
      const found = Object.entries(d.landmarks).filter(([k]) => k.startsWith(m.id + ':'));
      const total = d.poiTotals[m.id] || found.length;
      dex.appendChild(h('h3', { style: 'margin:10px 0 6px' }, `${m.name}　${found.length} / ${total || '？'}`));
      const g2 = h('div', { class: 'gallery dex' });
      for (const [, L] of found) {
        const ph = L.photoId ? d.photos.find((x) => x.id === L.photoId) : undefined;
        g2.appendChild(h('div', { class: 'ph', onclick: () => { if (ph) openPhoto(ph.id, ph.subject || L.name, ph.score); } },
          ph ? h('img', { src: ph.thumb, alt: '' }) : h('div', { class: 'nophoto' }, '写真なし'),
          h('div', { class: 'cap' }, h('span', null, L.name), h('span', null, L.best ? `ベスト ${L.best}点` : '未撮影'))));
      }
      for (let i = found.length; i < total; i++) g2.appendChild(h('div', { class: 'ph unknown' }, h('div', { class: 'nophoto' }, '？？？'), h('div', { class: 'cap' }, h('span', null, '未発見'), h('span', null, ''))));
      dex.appendChild(g2);
    }
  };
  const openPhoto = async (id: string, subject: string, score: number) => {
    const url = await game.save.getPhoto(id) || d.photos.find((x) => x.id === id)?.thumb || '';
    const img = h('img', { src: url, style: 'max-width:80vw;max-height:62vh;border-radius:12px;display:block' });
    const rec = d.photos.find((x) => x.id === id);
    const c2 = game.ui.modal(h('div', { class: 'panel dialog', style: 'max-width:none;width:auto;align-items:center' },
      img, h('div', { style: 'font-weight:800;margin:8px 0 2px' }, `${subject}　評価 ${score}点${rec?.award ? `（${rec.award}）` : ''}`),
      rec ? h('div', { class: 'muted', style: 'font-size:13px;margin-bottom:6px' }, [new Date(rec.time).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' }), rec.tod ? `時間帯 ${rec.tod}` : '', rec.where || '', rec.alt !== undefined ? `高度 約${rec.alt}m` : ''].filter(Boolean).join('　')) : null,
      h('div', { class: 'btns' },
        btn('閉じる', () => c2(), { cls: 'white' }),
        btn('画像を保存', () => {
          const a = h('a', { href: url, download: `drone-sky-photo-${id}.jpg` }); a.click();
        }, { icon: 'download', cls: 'mint' }),
        btn('削除', async () => { if (await game.ui.confirm('この写真を削除しますか？')) { await game.save.deletePhoto(id); c2(); render(); } }, { cls: 'coral small' }))));
  };
  render(); renderDex();
  const sc = h('div', { class: 'scroll', style: 'max-height:60vh' }, grid);
  const tabs = h('div', { class: 'tabs', style: 'margin-bottom:8px' });
  const tab = (k: 'album' | 'dex') => { clear(tabs); tabs.append(h('button', { class: k === 'album' ? 'on' : '', onclick: () => tab('album') }, `アルバム（${d.photos.length}）`), h('button', { class: k === 'dex' ? 'on' : '', onclick: () => tab('dex') }, '名所図鑑')); sc.replaceChildren(k === 'album' ? grid : dex); };
  tab('album');
  const close = game.ui.modal(h('div', { class: 'panel dialog', style: 'max-width:900px;width:92vw' },
    h('h3', null, '空撮アルバム'), tabs, sc,
    h('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' }, '評価はゲーム内のフォトコンテスト（グランプリ90点〜／金賞75〜／銀賞60〜／銅賞40〜／入選）。'),
    h('div', { class: 'btns', style: 'margin-top:10px' }, btn('閉じる', () => close(), { cls: 'white', autofocus: true }))));
}
