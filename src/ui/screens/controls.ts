// =============================================================
//  controls.ts — 操作方法の説明画面＆スティック図解
// =============================================================
import type { Game } from '../../game/Game';
import { h } from '../dom';
import { btn } from '../UI';
import { stickLabels, StickMode } from '../../input/types';

export type Axis = 'throttle' | 'pitch' | 'yaw' | 'roll';
const AXIS_TEXT: Record<Axis, [string, string, string]> = {
  throttle: ['上昇', '下降', 'スロットル（Throttle）'],
  pitch: ['前進', '後進', 'ピッチ（Pitch）'],
  yaw: ['左旋回', '右旋回', 'ヨー（Yaw）'],
  roll: ['左移動', '右移動', 'ロール（Roll）'],
};

/** 左右スティックの図解。anim で動かす方向を指定（例: {axis:'throttle', dir:1}） */
export function stickDiagram(mode: StickMode, anim?: { axis: Axis; dir: 1 | -1 }[], compact = false) {
  const lab = stickLabels(mode);
  const mk = (side: 'left' | 'right') => {
    const m = lab[side];
    const y = m.y as Axis, x = m.x as Axis;
    const box = h('div', { class: 'box' }, h('div', { class: 'kn' }),
      h('span', { class: 'ar u' }, '▲'), h('span', { class: 'ar d' }, '▼'), h('span', { class: 'ar l' }, '◀'), h('span', { class: 'ar r' }, '▶'));
    for (const a of anim || []) {
      if (a.axis === y) box.classList.add(a.dir > 0 ? 'anim-u' : 'anim-d');
      if (a.axis === x) box.classList.add(a.dir > 0 ? 'anim-r' : 'anim-l');
    }
    return h('div', { class: 'sd' }, h('div', { style: 'margin-bottom:4px' }, side === 'left' ? '左スティック' : '右スティック'), box,
      // コンパクト表示でも、上下・左右に何が割り当てられているかは必ず書く
      compact ? h('div', { class: 'sd-mini' }, h('span', null, `上下：${AXIS_TEXT[y][0]}／${AXIS_TEXT[y][1]}`), h('span', null, `左右：${AXIS_TEXT[x][0]}／${AXIS_TEXT[x][1]}`)) : h('div', null, `▲${AXIS_TEXT[y][0]} ▼${AXIS_TEXT[y][1]}`),
      compact ? null : h('div', null, `◀${AXIS_TEXT[x][0]} ▶${AXIS_TEXT[x][1]}`));
  };
  return h('div', { class: 'stick-diagram' }, mk('left'), mk('right'));
}

export function axisName(a: Axis) { return AXIS_TEXT[a][2]; }

export function controlsScreen(game: Game, onClose: () => void, viewMode?: StickMode) {
  const mode = viewMode ?? game.settings.stickMode;
  const isCur = mode === game.settings.stickMode;
  const sec = (title: string, ...c: (HTMLElement | string | null)[]) => h('div', { class: 'panel', style: 'margin-bottom:14px' }, h('h3', null, title), ...c);
  const p = (t: string) => h('p', { style: 'margin:6px 0;line-height:1.7' }, t);
  const tbl = (rows: [string, string][]) => h('div', { style: 'display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:15px' }, ...rows.flatMap(([a, b]) => [h('b', null, a), h('span', null, b)]));
  const body = h('div', { class: 'scroll' },
    sec(`プロポの操作（モード${mode}${isCur ? '：現在の設定' : '：参考表示'}）`,
      stickDiagram(mode),
      p(mode === 1
        ? 'モード1：左スティックの上下で「前進・後進」、右スティックの上下で「上昇・下降」。'
        : 'モード2：左スティックの上下で「上昇・下降」、右スティックの上下で「前進・後進」。'),
      p('モード1とモード2の違いは、上下方向に割り当てられた「スロットル（上昇・下降）」と「ピッチ（前進・後進）」が左右で入れ替わることです。「ヨー（旋回）」は左スティックの左右、「ロール（左右移動）」は右スティックの左右で、どちらのモードも共通です。'),
      p('前後・左右の移動は「機体の向き」が基準です。機体がこちらを向いているとき（対面）は、前進すると手前に近づきます。'),
      h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap' },
        h('div', { class: 'card', style: 'flex:1;min-width:220px' }, h('b', null, 'モード1'), stickDiagram(1, undefined, true)),
        h('div', { class: 'card', style: 'flex:1;min-width:220px' }, h('b', null, 'モード2'), stickDiagram(2, undefined, true)))),
    sec('飛行スタイルの違い（ゲーム用に調整した近似モデル）',
      tbl([
        ['初心者', 'スティックを離すと自動でブレーキしてその場にホバリング。高度も自動で維持。速度に上限あり（GPS機の「ポジションモード」に近い動き）。'],
        ['標準', '機体の傾きで加速。スティックを離すと水平に戻るが、惰性で少し進み続ける（慣性）。高度は自動で維持。'],
        ['FPV Angle', 'スロットルはモーターの推力を直接操作（高度維持なし）。傾きは自動で水平に戻る。'],
        ['FPV Acro', 'スティックは「回転の速さ」を操作。離しても姿勢はそのまま（自動水平復帰なし）。FPVレーサーの本格的な操縦。'],
      ]),
      p('「高度維持」はスロットルを離すと高さを保つ補助機能です。上級のスロットル操作では、離すと推力がホバリング付近に戻るだけで、高さは保証されません（スロットル非自動復帰オンでは位置を保持）。')),
    sec('キーボード',
      tbl([
        ['W / S', '左スティック 上 / 下'], ['A / D', '左スティック 左 / 右'],
        ['↑ / ↓ （I / K）', '右スティック 上 / 下'], ['← / → （J / L）', '右スティック 左 / 右'],
        ['Shift', 'ゆっくり（微調整）'], ['Space', 'アイテム使用'], ['C', '視点切替'], ['R', 'リセット'],
        ['V', '写真モード（散策）'], ['F', 'シャッター'], ['Q / E', 'ズーム'], ['M', '地図'], ['Esc / P', 'ポーズ'],
      ]),
      p('キーボードでも「左スティック」「右スティック」として操作するので、モード1/2の練習になります。')),
    sec('ゲームパッド・USB RCプロポ',
      tbl([['左右スティック', 'プロポのスティックと同じ'], ['A', 'アイテム / 決定'], ['B', '戻る'], ['X', 'リセット'], ['Y', '視点切替'], ['START', 'ポーズ'], ['RT', 'シャッター'], ['LB / RB', 'ズーム']]),
      p('USB接続のRCプロポ（ゲームコントローラーとして認識されるもの）は「オプション → 操作機器」で軸の割り当て・反転・キャリブレーションができます。')),
    sec('タッチ操作（スマートフォン・タブレット）',
      p('画面の左半分・右半分に触れると、それぞれのバーチャルスティックを操作できます。2本の指で同時に操作できます。'),
      p('大きさ・透明度・位置・デッドゾーン・Expo・感度は「オプション → 操作」で調整できます。')),
    sec('視点',
      tbl([['三人称追従', '後ろ上から機体を見る（おすすめ）'], ['機体後方', '機体のすぐ後ろ'], ['FPV', '機体のカメラ映像'], ['広角FPV', '広い視野角のFPV'], ['操縦者視点', '練習モードのみ。地上から目視で操縦']])),
  );
  const el = h('div', { class: 'screen solid' },
    h('div', { class: 'topbar' }, btn(null, onClose, { icon: 'back', cls: 'white' }), h('div', { class: 'title outline' }, '操作方法'), h('div', { class: 'spacer' }),
      btn(`モード${mode === 1 ? 2 : 1}の説明を見る`, () => { const other: StickMode = mode === 1 ? 2 : 1; onClose(); game.ui.pushScreen(controlsScreen(game, () => game.ui.popScreen(), other)); }, { cls: 'small white' })),
    body);
  return { el, onBack: onClose };
}
