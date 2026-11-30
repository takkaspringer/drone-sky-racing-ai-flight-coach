// =============================================================
//  garage.ts — ガレージ（ドローン選択・性能比較・カスタマイズ）
// =============================================================
import type { Game } from '../../game/Game';
import { DRONES } from '../../game/Game';
import type { MenuScene } from '../../game/MenuScene';
import { h, clear, svg } from '../dom';
import { ICON } from '../icons';
import { btn } from '../UI';
import dronesData from '../../../data/drones.json';

const STAT_KEYS: [string, (d: (typeof DRONES)[number]) => number][] = [
  ['最高速度', (d) => (d.maxSpeed - 15) / 2],
  ['加速性能', (d) => (d.accel - 0.6) * 11],
  ['旋回性能', (d) => (d.yawRate - 100) / 19],
  ['上昇性能', (d) => (d.climbRate - 5) * 2],
  ['安定性', (d) => d.stability * 10],
  ['耐久性', (d) => d.durability / 18],
  ['バッテリー効率', (d) => d.batteryEff * 6.2],
];

export function garageScreen(game: Game, scene: MenuScene, backTo = 'title') {
  const d = game.save.data;
  let viewing = d.selectedDrone;
  scene.camDist = 5.6;
  const body = h('div', { class: 'scroll', style: 'max-width:min(560px,58vw)' });
  const unlockText = (u: { type: string; value?: number | string }) => u.type === 'level' ? `プレイヤーLv.${u.value}で解放` : u.type === 'coins' ? `${u.value}コインで購入` : u.type === 'achievement' ? '実績「パーフェクトグランプリ」で解放' : u.type === 'explore' ? '散策ミッションを30個クリアで解放' : '';
  const render = () => {
    clear(body);
    const def = DRONES.find((x) => x.id === viewing)!;
    const owned = d.unlockedDrones.includes(def.id);
    const sel = DRONES.find((x) => x.id === d.selectedDrone)!;
    // 機体リスト
    const list = h('div', { class: 'row garage-list', style: 'flex-wrap:wrap;gap:8px;margin-bottom:10px' });
    for (const x of DRONES) {
      const own = d.unlockedDrones.includes(x.id);
      list.appendChild(h('div', { class: `card ${x.id === viewing ? 'sel' : ''} ${own ? '' : 'locked'}`, 'data-click': '1', tabindex: '0', style: 'padding:6px 10px;cursor:pointer;min-width:120px', onclick: () => { viewing = x.id; scene.setDrone(x.id, own ? game.playerLook(x.id) : { shape: x.shape, color: x.color, accent: x.accent, glow: x.glow }); render(); } },
        h('div', { style: 'font-weight:800;font-size:14px' }, x.name), h('div', { class: 'muted', style: 'font-size:11px' }, own ? x.category : '🔒 ' + unlockText(x.unlock))));
    }
    body.appendChild(list);
    const p = h('div', { class: 'panel' });
    p.append(h('div', { class: 'row', style: 'justify-content:space-between' }, h('h3', { style: 'margin:0' }, def.name), h('span', { class: 'tag' }, def.category)),
      h('div', { class: 'muted', style: 'margin:4px 0 8px;line-height:1.5' }, def.description));
    for (const [n, f] of STAT_KEYS) {
      const v = Math.max(1, Math.min(10, Math.round(f(def)))), c = Math.max(1, Math.min(10, Math.round(f(sel))));
      p.appendChild(h('div', { class: 'statbar' }, h('span', { class: 'lb' }, n), h('div', { class: 'bars' }, ...Array.from({ length: 10 }, (_, i) => h('i', { class: i < v ? 'on' : i < c && def.id !== sel.id ? 'cmp' : '' })))));
    }
    if (def.id !== sel.id) {
      const better = STAT_KEYS.filter(([, f]) => f(def) > f(sel) + 0.5).map(([n]) => n), worse = STAT_KEYS.filter(([, f]) => f(def) < f(sel) - 0.5).map(([n]) => n);
      p.appendChild(h('div', { class: 'cmp-note' },
        h('div', { class: 'muted', style: 'font-size:12px' }, `比較：いま使っている「${sel.name}」（黄色）`),
        better.length ? h('div', { class: 'up' }, '▲ ' + better.join('・')) : null,
        worse.length ? h('div', { class: 'down' }, '▼ ' + worse.join('・')) : null));
    }
    if (owned) {
      const look = d.looks[def.id] || (d.looks[def.id] = {});
      const sw = (items: { id: string; name: string; color?: string; unlock: string }[], key: 'color' | 'glow' | 'decal' | 'prop') => {
        const row = h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' });
        for (const it of items) {
          const ok = game.progress.isColorUnlocked(it.unlock);
          const cur = key === 'decal' ? (look.decal || 'd_none') === it.id : (look[key] || (key === 'color' ? def.color : key === 'glow' ? def.glow : '#f4f6f8')) === it.color;
          const el = key === 'decal'
            ? h('button', { class: `btn small ${cur ? 'mint' : 'white'}`, title: ok ? it.name : game.progress.colorRuleText(it.unlock), onclick: () => { if (!ok) { game.ui.toast(`${it.name}：${game.progress.colorRuleText(it.unlock)}`, 'lock'); return; } look.decal = it.id; apply(); } }, ok ? it.name : '🔒')
            : h('div', { class: `swatch ${cur ? 'on' : ''} ${ok ? '' : 'locked'}`, title: ok ? it.name : game.progress.colorRuleText(it.unlock), style: `background:${it.color}`, onclick: () => { if (!ok) { game.ui.toast(`${it.name}：${game.progress.colorRuleText(it.unlock)}`, 'lock'); return; } look[key] = it.color; apply(); } });
          row.appendChild(el);
        }
        return row;
      };
      const apply = () => { game.save.saveSoon(); scene.setDrone(def.id, game.playerLook(def.id)); render(); };
      p.append(h('h3', { style: 'margin-top:12px' }, 'ボディカラー'), sw(dronesData.colors, 'color'),
        h('h3', { style: 'margin-top:10px' }, '発光カラー'), sw(dronesData.glows, 'glow'),
        h('h3', { style: 'margin-top:10px' }, 'プロペラカラー'), sw(dronesData.props, 'prop'),
        h('h3', { style: 'margin-top:10px' }, 'デカール'), sw(dronesData.decals, 'decal'));
    }
    body.appendChild(p);
    // アクション
    const act = h('div', { class: 'row', style: 'margin-top:10px;gap:10px;flex-wrap:wrap' });
    if (owned) act.appendChild(def.id === d.selectedDrone ? h('span', { class: 'tag real', style: 'font-size:15px;padding:8px 14px' }, '✓ 使用中') : btn('この機体を使う', () => { d.selectedDrone = def.id; game.save.save(); game.audio.sfx('select'); render(); }, { icon: 'check', cls: 'mint' }));
    else if (def.unlock.type === 'coins') act.appendChild(btn(`${def.unlock.value}コインで購入`, async () => {
      const price = def.unlock.value as number;
      if (d.coins < price) { game.ui.toast(`コインが足りません（あと${price - d.coins}）`, 'coin'); game.audio.sfx('error'); return; }
      if (await game.ui.confirm(`${def.name} を ${price} コインで購入しますか？`, '購入する', 'やめる')) {
        d.coins -= price; d.unlockedDrones.push(def.id); game.save.save(); game.audio.sfx('levelup'); game.progress.checkUnlocks(); render();
      }
    }, { icon: 'coin', cls: 'yellow' }));
    else act.appendChild(h('span', { class: 'tag' }, '🔒 ' + unlockText(def.unlock)));
    body.appendChild(act);
  };
  render();
  const el = h('div', { class: 'screen' },
    h('div', { class: 'topbar' }, btn(null, () => game.go(backTo), { icon: 'back', cls: 'white' }), h('div', { class: 'title outline' }, 'ガレージ'), h('div', { class: 'spacer' }), h('div', { class: 'pill' }, svg(ICON.coin), String(d.coins))),
    body,
    h('div', { class: 'garage-zoom' },
      btn(null, () => zoom(-0.8), { icon: 'plus', cls: 'white small' }),
      btn(null, () => zoom(0.8), { icon: 'minus', cls: 'white small' })),
    h('div', { class: 'outline-thin', style: 'position:absolute;right:20px;bottom:calc(14px + var(--sab));font-size:13px;font-weight:800' }, 'ドラッグで回転・ホイール／ボタンで拡大'));
  const zoom = (dz: number) => { scene.camDist = Math.max(2.6, Math.min(8, scene.camDist + dz)); };
  el.addEventListener('wheel', (e) => { if ((e.target as HTMLElement).closest('.scroll')) return; e.preventDefault(); zoom(Math.sign(e.deltaY) * 0.4); }, { passive: false });
  scene.offsetX = -1.3;
  return { el, onBack: () => game.go(backTo) };
}
