// =============================================================
//  options.ts — オプション画面
// =============================================================
import type { Game } from '../../game/Game';
import { h, clear } from '../dom';
import { btn } from '../UI';
import type { Settings } from '../../save/settings';
import { defaultSettings, FLIGHT_STYLES, getFlightStyle, applyFlightStyle, type FlightStyle } from '../../save/settings';
import { benchText } from '../../game/Diagnostics';

type Tab = 'control' | 'camera' | 'graphics' | 'sound' | 'device' | 'data' | 'dev';

export function seg<T extends string | number>(value: T, items: [T, string][], onChange: (v: T) => void) {
  const el = h('div', { class: 'seg' });
  const render = (cur: T) => {
    clear(el);
    for (const [v, label] of items) el.appendChild(h('button', { class: v === cur ? 'on' : '', onclick: () => { onChange(v); render(v); } }, label));
  };
  render(value);
  return el;
}
export function slider(value: number, min: number, max: number, step: number, onChange: (v: number) => void, fmt = (v: number) => String(v)) {
  const val = h('span', { class: 'val' }, fmt(value));
  const inp = h('input', { type: 'range', class: 'slider', min: String(min), max: String(max), step: String(step), value: String(value) }) as HTMLInputElement;
  inp.addEventListener('input', () => { const v = parseFloat(inp.value); val.textContent = fmt(v); onChange(v); });
  inp.addEventListener('pointerdown', (e) => e.stopPropagation());
  return h('div', { class: 'row' }, inp, val);
}
/** 設定の 1 行。説明は普段は隠し、その行に触れた（選んだ）とき・i ボタンを押したときだけ表示する */
const row = (label: string, sub: string | null, ctrl: HTMLElement) => {
  const el = h('div', { class: 'opt-row' + (sub ? ' has-help' : '') },
    h('div', { class: 'lbl' }, label, sub ? h('button', { class: 'help-i', 'aria-label': '説明', onclick: (e: Event) => { e.stopPropagation(); toggle(!el.classList.contains('open')); } }, 'i') : null),
    ctrl,
    sub ? h('div', { class: 'opt-help' }, sub) : null);
  const toggle = (on: boolean) => { el.parentElement?.querySelectorAll('.opt-row.open').forEach((x) => x !== el && x.classList.remove('open')); el.classList.toggle('open', on); };
  if (sub) el.addEventListener('pointerdown', () => toggle(true));
  return el;
};
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function optionsScreen(game: Game, onClose: () => void, inGame = false, startTab: Tab = 'control') {
  const s = game.settings;
  let tab: Tab = startTab;
  const body = h('div', { class: 'scroll' });
  const tabs = h('div', { class: 'tabs' });
  const changed = (needReset = false) => {
    if (needReset) game.input.reset();
    game.applySettings();
    game.save.saveSoon();
  };
  const set = <K extends keyof Settings>(k: K, v: Settings[K], reset = false) => { s[k] = v; changed(reset); };

  const render = () => {
    clear(tabs);
    // 開発者メニュー（診断・ベンチマーク）：開発版で URL に ?dev=1 を付けたときだけ。公開用ビルドには含めない
    const devOn = __DEV__ && /[?&](dev|bench|diag)=/.test(location.search);
    const names: [Tab, string][] = [['control', '操作'], ['camera', 'カメラ'], ['graphics', 'グラフィック'], ['sound', 'サウンド'], ['device', '操作機器'], ['data', 'データ'], ...(__DEV__ ? (devOn ? [['dev', '開発者']] as [Tab, string][] : []) : [])];
    for (const [k, n] of names) tabs.appendChild(h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; render(); } }, n));
    clear(body);
    const p = h('div', { class: 'panel' });
    body.appendChild(p);
    if (tab === 'control') {
      p.append(
        row('操作モード', 'モード1：左＝前後・旋回 / 右＝上昇下降・左右\nモード2：左＝上昇下降・旋回 / 右＝前後・左右', seg(s.stickMode, [[1, 'モード1'], [2, 'モード2']], (v) => { set('stickMode', v, true); game.ui.toast(`モード${v}に切り替えました（入力をリセット）`, 'pad'); })),
        row('飛行スタイル', FLIGHT_STYLES.map((x) => `${x.name}：${x.desc}`).join('\n') + '\n※飛行の挙動はゲーム用に調整した近似モデルです（実機の挙動を保証するものではありません）', seg(getFlightStyle(s), FLIGHT_STYLES.map((x) => [x.id, x.short] as [FlightStyle, string]), (v) => { applyFlightStyle(s, v); changed(true); game.ui.toast(`飛行スタイル：${FLIGHT_STYLES.find((x) => x.id === v)!.name}`, 'pad'); })),
        row('スロットルを自動復帰しない', 'FPV Angle / Acro のみ。実機の多くと同じく、指を離してもスロットル位置を保持', seg(s.throttleHold ? 1 : 0, [[0, 'オフ'], [1, 'オン']], (v) => set('throttleHold', v === 1, true))),
        row('スティック感度', null, slider(s.sensitivity, 0.5, 1.5, 0.05, (v) => set('sensitivity', v), pct)),
        row('デッドゾーン', '中央付近の小さな入力を無視する範囲', slider(s.deadzone, 0, 0.25, 0.01, (v) => set('deadzone', v), pct)),
        row('Expo', '中央付近をやわらかく（細かい操作がしやすくなる）', slider(s.expo, 0, 0.8, 0.05, (v) => set('expo', v), pct)),
        row('スティックの大きさ', null, slider(s.stickSize, 0.7, 1.4, 0.05, (v) => set('stickSize', v, true), pct)),
        row('スティックの透明度', null, slider(s.stickOpacity, 0.2, 1, 0.05, (v) => set('stickOpacity', v, true), pct)),
        row('スティック位置（横）', '画面端からの距離', slider(s.stickOffsetX, 0.5, 2, 0.05, (v) => set('stickOffsetX', v, true), pct)),
        row('スティック位置（縦）', '画面下からの距離', slider(s.stickOffsetY, 0.5, 2, 0.05, (v) => set('stickOffsetY', v, true), pct)),
        row('操作方向ラベル', 'スティックの周りに「上昇」「前進」などを表示', seg(s.stickLabels ? 1 : 0, [[1, '表示'], [0, '非表示']], (v) => set('stickLabels', v === 1, true))),
        row('スティックの出現位置', '固定：決まった位置 / フリー：触れた場所に出現', seg(s.floatingSticks ? 1 : 0, [[0, '固定'], [1, 'フリー']], (v) => set('floatingSticks', v === 1, true))),
        row('振動', '対応端末のみ（衝突時など）', seg(s.vibration ? 1 : 0, [[1, 'オン'], [0, 'オフ']], (v) => set('vibration', v === 1))),
        row('HUDの大きさ', null, slider(s.hudScale, 0.8, 1.2, 0.05, (v) => set('hudScale', v), pct)),
      );
    } else if (tab === 'camera') {
      p.append(
        row('標準の視点', 'ゲーム中は視点ボタン（Cキー）で切り替え', seg(s.camera === 'pilot' ? 'chase' : s.camera, [['chase', '三人称'], ['rear', '機体後方'], ['fpv', 'FPV'], ['fpvWide', '広角FPV']], (v) => set('camera', v))),
        row('視野角（FOV）', '小さいほど酔いにくい', slider(s.fov, 55, 100, 1, (v) => set('fov', v), (v) => `${v}°`)),
        row('FPVカメラ角度（アップチルト）', '上級者のFPV視点で、カメラを上向きにする角度', slider(s.fpvUptilt, 0, 45, 1, (v) => set('fpvUptilt', v), (v) => `${v}°`)),
        row('画面の揺れ', '衝突時などのカメラシェイク', slider(s.cameraShake, 0, 1, 0.05, (v) => set('cameraShake', v), pct)),
        row('モーションブラー', '残像効果（オフで酔いにくい）', slider(s.motionBlur, 0, 1, 0.05, (v) => set('motionBlur', v), pct)),
        row('カメラの傾き抑制', '機体が傾いてもカメラは水平を保つ（酔い対策）', slider(s.horizonLock, 0, 1, 0.05, (v) => set('horizonLock', v), pct)),
      );
    } else if (tab === 'graphics') {
      p.append(
        row('端末に合わせたおすすめ設定', '最高品質：PC・高性能GPU向け / 高品質：iPhone 17 Pro など最新の高性能スマホ / 標準：一般的なスマホ / 省電力：性能の低いAndroid・発熱やバッテリーが気になるとき', h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
          btn('最高品質', () => { applyDevicePreset(game, 'ultra'); render(); game.ui.toast('最高品質の設定にしました（PC・最新ハイエンド端末向け）', 'gear'); }, { cls: 'small' }),
          btn('高品質', () => { applyDevicePreset(game, 'high'); render(); game.ui.toast('高品質の設定にしました', 'gear'); }, { cls: 'small' }),
          btn('標準', () => { applyDevicePreset(game, 'standard'); render(); game.ui.toast('標準の設定にしました', 'gear'); }, { cls: 'small' }),
          btn('省電力', () => { applyDevicePreset(game, 'eco'); render(); game.ui.toast('省電力の設定にしました（30FPS・軽量）', 'gear'); }, { cls: 'small' }))),
        row('グラフィック品質', '省電力：影なし・軽量（発熱・電池を抑える）／最高品質：影と効果をすべて最大', seg(s.quality, [['low', '省電力'], ['medium', '標準'], ['high', '高品質'], ['ultra', '最高品質']], (v) => set('quality', v))),
        row('フレームレート上限', '30FPS はバッテリー節約・低性能端末向け', seg(s.fpsCap, [[30, '30'], [60, '60'], [0, '無制限']], (v) => set('fpsCap', v))),
        row('動的解像度', '重いときに自動で解像度を下げてなめらかさを保つ', seg(s.dynamicRes ? 1 : 0, [[1, 'オン'], [0, 'オフ']], (v) => set('dynamicRes', v === 1))),
        row('FPS表示', null, seg(s.showFps ? 1 : 0, [[0, 'オフ'], [1, 'オン']], (v) => set('showFps', v === 1))),
        row('全画面表示', game.fullscreenSupported() ? null : 'このブラウザでは利用できません（ホーム画面に追加して起動してください）', btn('切り替え', () => game.toggleFullscreen(), { icon: 'fullscreen', cls: 'small', disabled: !game.fullscreenSupported() })),
      );
    } else if (tab === 'sound') {
      p.append(
        row('全体音量', null, slider(s.volMaster, 0, 1, 0.05, (v) => set('volMaster', v), pct)),
        row('BGM', null, slider(s.volBgm, 0, 1, 0.05, (v) => set('volBgm', v), pct)),
        row('効果音（SE）', null, slider(s.volSe, 0, 1, 0.05, (v) => { set('volSe', v); game.audio.sfx('coin'); }, pct)),
        row('機体音', 'モーター・プロペラ音', slider(s.volMotor, 0, 1, 0.05, (v) => set('volMotor', v), pct)),
        row('環境音', '波・風・街の音', slider(s.volAmbient, 0, 1, 0.05, (v) => set('volAmbient', v), pct)),
        row('言語', '現在は日本語のみ（英語対応の準備としてテキストを data/i18n に分離済み）', h('span', { class: 'tag' }, '日本語')),
      );
    } else if (tab === 'device') {
      p.append(deviceTab(game, render));
    } else if (__DEV__ && tab === 'dev') {
      const copy = async (text: string) => {
        try { await navigator.clipboard.writeText(text); game.ui.toast('コピーしました', 'check'); }
        catch { const ta = h('textarea', { style: 'width:100%;height:220px;font:12px monospace' }) as HTMLTextAreaElement; ta.value = text; game.ui.alert(ta, '下の文字を選択してコピーしてください'); setTimeout(() => ta.select(), 50); }
      };
      const save = (text: string, name: string, type = 'application/json') => { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
      let secs = 15;
      const secSeg = seg(secs, [[10, '10秒'], [15, '15秒'], [30, '30秒']], (v) => { secs = v; });
      p.append(
        h('div', { class: 'disclaimer', style: 'margin-bottom:8px' }, '実機テスト用の項目です。通常のプレイには必要ありません。'),
        row('診断オーバーレイ', 'FPS・フレーム時間・描画回数・GPU・入力値・機体の状態・CPUの状態を画面左上に表示', seg(game.diag.overlay ? 1 : 0, [[0, 'オフ'], [1, 'オン']], (v) => game.diag.toggle(v === 1))),
        row('診断情報をコピー', '現在の状態をJSONでコピー／保存', h('div', { class: 'row', style: 'gap:8px' },
          btn('コピー', () => copy(JSON.stringify(game.diag.snapshot(), null, 1)), { cls: 'small' }),
          btn('保存', () => save(JSON.stringify(game.diag.snapshot(), null, 1), 'dsr-diagnostics.json'), { icon: 'download', cls: 'small' }))),
        row('ベンチマーク', 'レース（8機・自動操縦）と散策（自動周回）を 省電力→標準→高品質→最高品質 の順に計測します。計測中は操作不要です。', h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, secSeg,
          btn('開始', () => startBench(game, secs), { icon: 'play', cls: 'small yellow' }))),
      );

      const nameIn = h('input', { class: 'text', value: game.save.data.playerName, maxlength: '12' }) as HTMLInputElement;
      nameIn.addEventListener('change', () => { game.save.data.playerName = nameIn.value.trim().slice(0, 12) || 'パイロット'; game.save.saveSoon(); });
      const fileIn = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' }) as HTMLInputElement;
      fileIn.addEventListener('change', async () => {
        const f = fileIn.files?.[0]; if (!f) return;
        const res = game.save.importJSON(await f.text());
        if (res.ok) { game.applySettings(); game.ui.toast('セーブデータを読み込みました', 'check'); render(); }
        else game.ui.alert(res.error || '読み込みに失敗しました');
      });
      p.append(
        row('プレイヤーネーム', '12文字まで', h('div', { style: 'width:220px' }, nameIn)),
        row('セーブデータを書き出す', 'JSONファイルとして保存（バックアップ・機種変更用）', btn('書き出し', () => {
          const blob = new Blob([game.save.exportJSON()], { type: 'application/json' });
          const a = h('a', { href: URL.createObjectURL(blob), download: `drone-sky-racing-save-${new Date().toISOString().slice(0, 10)}.json` });
          a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }, { icon: 'download', cls: 'small' })),
        row('セーブデータを読み込む', '書き出したJSONファイルから復元', h('div', null, btn('読み込み', () => fileIn.click(), { icon: 'upload', cls: 'small' }), fileIn)),
        row('クイズの学習記録をリセット', '習得済み・不正解の記録を消去', btn('リセット', async () => {
          if (await game.ui.confirm('クイズの学習記録（習得済み問題・不正解履歴）をすべて消去します。よろしいですか？', '消去する', 'やめる')) {
            const d = game.save.data; d.quizCorrect = []; d.quizWrong = {}; d.quizStats = { answered: 0, correct: 0, plays: 0, bestStreak: 0 }; game.save.save(); game.ui.toast('クイズの記録を消去しました', 'check');
          }
        }, { cls: 'small coral' })),
        row('操作設定を初期値に戻す', null, btn('初期化', async () => {
          if (await game.ui.confirm('操作・カメラ・グラフィック・サウンドの設定を初期値に戻しますか？')) {
            const keepName = game.save.data.playerName;
            game.save.data.settings = defaultSettings(); game.save.data.playerName = keepName; game.applySettings(); game.save.save(); onClose();
          }
        }, { cls: 'small' })),
        row('すべてのデータを消去', 'レース記録・解放・実績などをすべて初期化（設定は残ります）', btn('全消去', async () => {
          if (await game.ui.confirm('すべての進行状況を消去します。\nこの操作は取り消せません。本当によろしいですか？', '消去する', 'やめる', '注意')) {
            if (await game.ui.confirm('最終確認：本当にすべてのデータを消去しますか？', '完全に消去', 'やめる')) { game.save.reset(); game.ui.toast('データを消去しました', 'check'); render(); }
          }
        }, { cls: 'small coral' })),
        h('div', { class: 'muted', style: 'font-size:12px;margin-top:10px' }, `セーブ形式 v${game.save.data.version} ／ ${game.save.storageOk ? 'ブラウザに自動保存されます' : 'このブラウザでは保存できません（プライベートモード等）'}`),
      );
    }
  };
  render();
  const el = h('div', { class: `screen ${inGame ? 'dim' : 'solid'}` },
    h('div', { class: 'topbar' }, btn(null, onClose, { icon: 'back', cls: 'white' }), h('div', { class: 'title outline' }, 'オプション'), h('div', { class: 'spacer' })),
    tabs, body);
  return { el, onBack: onClose };
}

/** 操作機器タブ（ゲームパッド・USB RCプロポ） */
function deviceTab(game: Game, rerender: () => void) {
  const s = game.settings;
  const gp = game.settings.gamepad;
  const status = h('div', { class: 'card', style: 'margin-bottom:10px' });
  const live = h('div', { style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-top:8px;font-size:13px' });
  const upd = () => {
    if (!status.isConnected) return;
    const info = game.input.gamepadInfo;
    clear(status);
    status.append(h('div', { style: 'font-weight:800' }, info ? `接続中：${info.id.slice(0, 60)}` : 'コントローラーは接続されていません'),
      h('div', { class: 'muted', style: 'font-size:12px' }, info ? `軸 ${info.axes.length} 本 ／ ボタン ${info.buttons.length} 個を認識` : 'USBまたはBluetoothで接続し、いずれかのボタンを押すと認識されます。Gamepad API で認識できる機器のみ対応しています（すべての機器の動作を保証するものではありません）。'));
    clear(live);
    if (info) info.axes.forEach((v, i) => live.appendChild(h('div', { class: 'statbar' }, h('span', { class: 'lb' }, `軸${i}`), h('div', { style: 'flex:1;height:10px;background:#dfe7f2;border-radius:5px;position:relative' }, h('i', { style: `position:absolute;left:${(v + 1) * 50}%;top:-3px;width:6px;height:16px;margin-left:-3px;background:var(--sky);border-radius:3px` })), h('span', { class: 'val' }, v.toFixed(2)))));
    status.appendChild(live);
    requestAnimationFrame(upd);
  };
  requestAnimationFrame(upd);
  const names = gp.type === 'sticks' ? ['左スティック 横', '左スティック 縦', '右スティック 横', '右スティック 縦'] : ['スロットル', 'ピッチ（前後）', 'ヨー（旋回）', 'ロール（左右）'];
  const axisRows = names.map((n, i) => row(n, null, h('div', { class: 'row' },
    seg(gp.axes[i], [0, 1, 2, 3, 4, 5, 6, 7].map((a) => [a, `軸${a}`] as [number, string]), (v) => { gp.axes[i] = v; game.save.saveSoon(); }),
    seg(gp.invert[i] ? 1 : 0, [[0, '正'], [1, '反転']], (v) => { gp.invert[i] = v === 1; game.save.saveSoon(); }))));
  const calib = btn('キャリブレーション', () => runCalibration(game), { icon: 'target', cls: 'small' });
  return h('div', null, status,
    row('入力の種類', 'ゲームパッド：スティック位置として扱い、モード1/2変換を適用 / RCプロポ：各チャンネルを直接割り当て', seg(gp.type, [['sticks', 'ゲームパッド'], ['channels', 'USB RCプロポ']], (v) => { gp.type = v; if (v === 'channels') { gp.axes = [2, 1, 3, 0]; gp.invert = [false, false, false, false]; } else { gp.axes = [0, 1, 2, 3]; gp.invert = [false, true, false, true]; } game.save.saveSoon(); rerender(); })),
    ...axisRows,
    row('キャリブレーション', 'スティックを最大まで回して中央に戻し、範囲を記録します', calib),
    row('キャリブレーションを初期化', null, btn('初期化', () => { gp.calib = [[-1, 0, 1], [-1, 0, 1], [-1, 0, 1], [-1, 0, 1]]; game.save.saveSoon(); game.ui.toast('初期化しました', 'check'); }, { cls: 'small white' })),
    h('div', { class: 'muted', style: 'font-size:12px;margin-top:10px;line-height:1.6' },
      'キーボード：左スティック＝W/A/S/D、右スティック＝矢印キー（またはI/J/K/L）。Shiftで微調整。',
      h('br'), 'ゲームパッド：Aボタン＝アイテム、Yボタン＝視点、Xボタン＝リセット、START＝ポーズ、RT＝シャッター。'),
    s.assist === 'expert' ? null : null);
}

function runCalibration(game: Game) {
  const gp = game.settings.gamepad;
  const mins = [1, 1, 1, 1], maxs = [-1, -1, -1, -1];
  const msg = h('div', { class: 'msg' }, 'すべてのスティックを上下左右の端までゆっくり回してください。終わったらスティックを中央に戻して「完了」を押してください。');
  const vals = h('div', { style: 'font-weight:800;font-variant-numeric:tabular-nums' });
  let alive = true;
  const loop = () => {
    if (!alive) return;
    const info = game.input.gamepadInfo;
    if (info) {
      gp.axes.forEach((ax, i) => { const v = info.axes[ax] ?? 0; mins[i] = Math.min(mins[i], v); maxs[i] = Math.max(maxs[i], v); });
      vals.textContent = gp.axes.map((ax, i) => `軸${ax}: ${mins[i].toFixed(2)}〜${maxs[i].toFixed(2)}`).join(' / ');
    } else vals.textContent = 'コントローラーが見つかりません';
    requestAnimationFrame(loop);
  };
  loop();
  const close = game.ui.modal(h('div', { class: 'panel dialog' }, h('h3', null, 'キャリブレーション'), msg, vals,
    h('div', { class: 'btns', style: 'margin-top:14px' },
      btn('やめる', () => { alive = false; close(); }, { cls: 'white' }),
      btn('完了', () => {
        alive = false;
        const info = game.input.gamepadInfo;
        if (info) {
          gp.axes.forEach((ax, i) => { const c = info.axes[ax] ?? 0; if (maxs[i] - mins[i] > 0.3) gp.calib[i] = [mins[i], c, maxs[i]]; });
          game.save.saveSoon(); game.ui.toast('キャリブレーションを保存しました', 'check');
        }
        close();
      }, { cls: 'mint' }))));
}

/** 端末向けのおすすめ設定（品質・フレームレート・動的解像度をまとめて変更） */
export function applyDevicePreset(game: Game, kind: 'ultra' | 'high' | 'standard' | 'eco') {
  const s = game.settings;
  if (kind === 'ultra') { s.quality = 'ultra'; s.fpsCap = 60; s.dynamicRes = true; s.motionBlur = Math.max(s.motionBlur, 0.3); }
  else if (kind === 'high') { s.quality = 'high'; s.fpsCap = 60; s.dynamicRes = true; s.motionBlur = Math.max(s.motionBlur, 0.3); }
  else if (kind === 'standard') { s.quality = 'medium'; s.fpsCap = 60; s.dynamicRes = true; }
  else { s.quality = 'low'; s.fpsCap = 30; s.dynamicRes = true; s.motionBlur = 0; }
  game.applySettings();
  game.save.saveSoon();
}

/** 初回起動時：端末の性能から自動でおすすめ設定を選ぶ（あとからオプションで変更可） */
export function autoDetectPreset(game: Game): 'ultra' | 'high' | 'standard' | 'eco' {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const touch = matchMedia('(pointer: coarse)').matches;
  const cores = nav.hardwareConcurrency || 4, mem = nav.deviceMemory || 4;
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let kind: 'ultra' | 'high' | 'standard' | 'eco' = 'high';
  if (touch) kind = iOS ? (cores >= 6 ? 'high' : 'standard') : (cores >= 8 && mem >= 6 ? 'standard' : 'eco');
  applyDevicePreset(game, kind);
  return kind;
}

/** ベンチマークを開始し、終わったら結果を表示（コピー・保存可） */
export function startBench(game: Game, secs: number) {
  game.ui.toast('ベンチマークを開始します（約' + Math.round(secs * 8 + 30) + '秒）', 'chart');
  game.diag.startBenchmark(['low', 'medium', 'high', 'ultra'], secs, (res) => {
    (window as unknown as { __bench: unknown }).__bench = res;
    const txt = benchText(res);
    game.go('title');
    setTimeout(() => {
      const pre = h('pre', { style: 'font:12px/1.5 monospace;white-space:pre-wrap;max-height:50vh;overflow:auto;background:#f1f4f9;padding:10px;border-radius:10px' }, txt);
      const close = game.ui.modal(h('div', { class: 'panel dialog', style: 'max-width:760px' },
        h('div', { class: 'ribbon', style: 'margin-top:-30px' }, 'ベンチマーク結果'), pre,
        h('div', { class: 'btns', style: 'margin-top:10px' },
          btn('テキストをコピー', async () => { try { await navigator.clipboard.writeText(txt); game.ui.toast('コピーしました', 'check'); } catch { game.ui.toast('コピーできませんでした。表示中の文字を選択してください', 'info'); } }, { cls: 'small' }),
          btn('JSONを保存', () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(res, null, 1)], { type: 'application/json' })), download: 'dsr-benchmark.json' }); a.click(); }, { icon: 'download', cls: 'small' }),
          btn('閉じる', () => close(), { cls: 'small mint', autofocus: true }))));
    }, 1200);
  });
}
