// =============================================================
//  ExploreScene.ts — 散策モード本体
//   自由飛行・ミッション・宝箱・コイン・空撮（写真モード）・地図・探索率・隠しエリア・充電
// =============================================================
import { FlightScene } from '../game/FlightScene';
import type { Game } from '../game/Game';
import { ExploreStage } from './ExploreStage';
import { WonderIsland } from '../stages/explore_island';
import { SkyTown } from '../stages/explore_town';
import { MysticMountain } from '../stages/explore_mountain';
import { MISSIONS, MissionDef, MissionRunner, TYPE_INFO, scorePhoto, Marker, photoAward } from './Missions';
import { Vec3, Quat, mat4, clamp, RNG } from '../engine/math';
import { MeshBuilder } from '../engine/geometry';
import type { GPUMesh } from '../engine/renderer';
import { h, svg, clear, fmtTime } from '../ui/dom';
import { ICON, IconName } from '../ui/icons';
import { btn, stars } from '../ui/UI';
import { MiniMap } from '../ui/MiniMap';
import * as P from '../world/props';
import { ENV, lerpEnv } from '../stages/env';
import type { Environment } from '../engine/renderer';
import type { ActionButton } from '../input/types';

export const EXPLORE_MAPS: { id: string; name: string; make: () => ExploreStage; desc: string; color: string }[] = [
  { id: 'island', name: 'ワンダーアイランド', make: () => new WonderIsland(), desc: '南国の島々で宝探し・観光・空撮', color: '#43c59e' },
  { id: 'town', name: 'スカイタウン', make: () => new SkyTown(), desc: '街の観察・空撮・配達・点検', color: '#3fa9f5' },
  { id: 'mountain', name: 'ミスティック・マウンテン', make: () => new MysticMountain(), desc: '自然探索・捜索・救助・難しい飛行', color: '#8a5cff' },
];
const FOG_N = 32;

export class ExploreScene extends FlightScene {
  name = 'explore';
  es!: ExploreStage;
  mapId: string;
  mission: MissionRunner | null = null;
  private startMission: string | null;
  private coinMesh!: GPUMesh;
  private chestMesh!: GPUMesh;
  private chestOpenMesh!: GPUMesh;
  private beacon!: GPUMesh;
  private ring!: GPUMesh;
  private pkgMesh!: GPUMesh;
  private coinsTaken = new Set<number>();
  private m = mat4.create();
  private mm = new MiniMap(300);
  private fog = new Uint8Array(FOG_N * FOG_N);
  private elMission!: HTMLElement;
  private elInfo!: HTMLElement;
  private elPhoto: HTMLElement | null = null;
  private elActions!: HTMLElement;
  private elMarkers!: HTMLElement;
  private sessionCoins = 0;
  private photoReq = false;
  private lastCrash = 0;
  private batteryOutT = 0;
  private charging = false;
  private elapsed = 0;
  private chestAnim: Record<string, number> = {};
  private chestLid!: GPUMesh;
  private chestBody!: GPUMesh;
  private crystalMesh!: GPUMesh;
  private crystals: Vec3[] = [];
  private baseEnv!: Environment;
  /** 1日の時刻（0..1、0.25=朝 0.5=昼 0.75=夕方 0.9=夜） */
  private dayT = 0.42;
  private weather: { kind: 'none' | 'rain' | 'snow'; t: number; start: number; dur: number; k: number } = { kind: 'none', t: 0, start: 0, dur: 0, k: 0 };
  private envT = 0;
  private elBanner!: HTMLElement;

  constructor(game: Game, mapId: string, startMission: string | null = null) {
    super(game);
    this.mapId = mapId;
    this.startMission = startMission;
    this.gaugeMode = 'battery';
    this.cameraModes = ['chase', 'rear', 'fpv', 'fpvWide'];
  }
  createStage() { this.es = EXPLORE_MAPS.find((m) => m.id === this.mapId)!.make(); return this.es; }
  get missions() { return MISSIONS.filter((m) => m.map === this.mapId); }

  protected setup() {
    const g = this.game, r = g.renderer;
    const cb = new MeshBuilder();
    cb.color('#ffd23f', 0.6).push().rotateX(Math.PI / 2).cylinder(0.7, 0.7, 0.18, 14).pop();
    cb.color('#ffe98a', 0.8).push().translate(0, 0, 0.1).box(0.25, 0.7, 0.05).pop();
    this.coinMesh = r.createMesh(cb.build());
    const ch = new MeshBuilder(); P.chest(ch, true); this.chestMesh = r.createMesh(ch.build());
    const co = new MeshBuilder(); co.color('#8d5524').push().translate(0, 0.45, 0).box(1.4, 0.9, 0.9).pop(); co.color('#ffd54f', 1).push().translate(0, 0.9, 0).box(1.2, 0.3, 0.7).pop(); this.chestOpenMesh = r.createMesh(co.build());
    // 開く演出用：本体とふた（ふたは後ろの辺を軸に回す）
    const cbd = new MeshBuilder(); cbd.color('#8d5524').push().translate(0, 0.45, 0).box(1.4, 0.9, 0.9).pop(); cbd.color('#ffd54f', 1).push().translate(0, 0.86, 0).box(1.2, 0.22, 0.7).pop(); this.chestBody = r.createMesh(cbd.build());
    const cl = new MeshBuilder(); cl.color('#a0662f').push().translate(0, 0.1, 0.45).scale(1, 0.45, 1).cylinderX(0.45, 1.4, 8).pop(); cl.color('#ffd54f', 0.3); for (const sx of [-0.5, 0.5]) cl.push().translate(sx, 0.1, 0.45).box(0.12, 0.45, 0.95).pop(); this.chestLid = r.createMesh(cl.build());
    const cr = new MeshBuilder(); cr.color('#7ff6ff', 1).sphere(0.9, 4, 2); cr.color('#ffffff', 1).push().scale(0.45).sphere(0.9, 4, 2).pop(); this.crystalMesh = r.createMesh(cr.build());
    this.setupCrystals();
    this.baseEnv = this.stage.env;
    this.dayT = 0.36 + Math.random() * 0.2;
    // 天候：島と街は雨、山は雪がときどき降る
    if (Math.random() < 0.45) this.weather = { kind: this.mapId === 'mountain' ? 'snow' : 'rain', t: 0, start: 60 + Math.random() * 120, dur: 70 + Math.random() * 50, k: 0 };
    const bb = new MeshBuilder(); bb.color('#ffffff', 1).cylinder(1, 1, 1, 16, false); this.beacon = r.createMesh(bb.build()); this.beacon.castShadow = false;
    const rb = new MeshBuilder(); rb.color('#ffffff', 1).torus(1, 0.08, 32, 4); this.ring = r.createMesh(rb.build());
    const pk = new MeshBuilder(); pk.color('#c68642').box(0.6, 0.45, 0.6); pk.color('#ffd23f').box(0.62, 0.1, 0.62); this.pkgMesh = r.createMesh(pk.build());
    // 探索率の読み込み
    g.save.data.poiTotals[this.mapId] = Object.keys(this.es.pois).length;
    // 以前に発見済みの名所も図鑑に名前を登録
    for (const [id, poi] of Object.entries(this.es.pois)) { const key = `${this.mapId}:${id}`; if (g.save.data.discovered.includes(key) && !g.save.data.landmarks[key]) g.save.data.landmarks[key] = { name: poi.name, found: Date.now() }; }
    const saved = g.save.data.explored[this.mapId];
    if (saved && saved.length === FOG_N * FOG_N) for (let i = 0; i < saved.length; i++) this.fog[i] = saved[i] === '1' ? 1 : 0;
    // ミニマップ
    const half = this.es.size / 2 * 0.95;
    this.mm.setBounds([{ x: -half, z: -half }, { x: half, z: half }], 0);
    this.mm.shapes = this.es.mapShapes;
    this.mm.closed = false;
    this.mm.followRadius = 180;
    this.mm.fog = { cells: this.fog, n: FOG_N, size: this.es.size };
    g.audio.playSong(this.mapId === 'town' ? 'exploreTown' : this.mapId === 'mountain' ? 'exploreMountain' : 'explore');
    this.player.model.beginnerSpeedFactor = 0.75;
    if (this.startMission) {
      const def = MISSIONS.find((m) => m.id === this.startMission);
      if (def) this.beginMission(def);
    } else {
      setTimeout(() => this.game.ui.toast(`${this.es.name}へようこそ！ ミッションボタンで挑戦を選ぼう`, 'explore'), 600);
    }
  }

  // ---------------- HUD ----------------
  protected hudContent() {
    this.elMission = h('div', { class: 'mission-panel', style: 'display:none' });
    this.elInfo = h('div', { class: 'chip outline-thin' });
    this.elMarkers = h('div', { class: 'names' });
    this.elActions = h('div', { class: 'actions' },
      btn(null, () => this.togglePhoto(), { icon: 'camera', cls: 'yellow', title: '写真モード' }),
      btn(null, () => this.openMap(), { icon: 'map', cls: 'ghost', title: '地図' }),
      btn(null, () => this.openBoard(), { icon: 'flag', cls: 'ghost', title: 'ミッション' }));
    this.elActions.querySelectorAll('.btn').forEach((b) => b.classList.add('tap'));
    const mm = h('div', { class: 'minimap' }, this.mm.canvas);
    this.elBanner = h('div', { class: 'place-banner' });
    return [h('div', { class: 'tl' }, h('div', { class: 'chip outline-thin' }, svg(ICON.explore), this.es.name), this.elInfo), this.elMission, mm, this.elActions, this.elMarkers, this.elBanner];
  }

  // ---------------- 散策の世界：隠しアイテム・名所の発見・時間と天気 ----------------
  private setupCrystals() {
    // 名所の近くの少し高い所や、ふつうは行かない場所に10個（地図には表示しない）
    const rng = new RNG(this.mapId.length * 991 + 7);
    const st = this.stage;
    const pts: Vec3[] = [];
    const pois = Object.values(this.es.pois);
    for (let i = 0; i < 40 && pts.length < 10; i++) {
      const base = i < pois.length * 2 ? pois[i % pois.length].pos : new Vec3(rng.range(-st.size * 0.38, st.size * 0.38), 0, rng.range(-st.size * 0.38, st.size * 0.38));
      const a = rng.range(0, Math.PI * 2), r = rng.range(14, 32);
      const x = base.x + Math.cos(a) * r, z = base.z + Math.sin(a) * r;
      const fl = st.world.floorHeight(x, z);
      const y = Math.max(fl, st.world.waterLevel) + rng.range(4, 22);
      const p = new Vec3(x, y, z);
      // 物に埋まっていないか（球の当たり判定で押し出されないか）
      const test = p.clone();
      st.world.resolveSphere(test, new Vec3(), 1.2);
      if (test.dist(p) > 0.05 || pts.some((q) => q.dist(p) < 25)) continue;
      pts.push(p);
    }
    this.crystals = pts;
  }
  private checkDiscoveries() {
    const g = this.game, d = g.save.data, s = this.player.state;
    for (const poi of Object.values(this.es.pois)) {
      const key = `${this.mapId}:${poi.id}`;
      if (d.discovered.includes(key)) continue;
      if (Math.hypot(poi.pos.x - s.pos.x, poi.pos.z - s.pos.z) > 38) continue;
      d.discovered.push(key);
      d.landmarks[key] = { ...(d.landmarks[key] || {}), name: poi.name, found: Date.now() };
      g.audio.sfx('discover');
      g.progress.addXP(30);
      if (d.discovered.length >= 15) g.progress.unlock('explorer_names');
      clear(this.elBanner);
      this.elBanner.append(h('small', null, '― 新しい場所を発見 ―'), h('b', null, poi.name));
      this.elBanner.classList.remove('show'); void this.elBanner.offsetWidth; this.elBanner.classList.add('show');
      g.save.saveSoon();
      break;
    }
  }
  /** 1日の時間の流れ（約8分で朝→昼→夕方→夜）と天気 */
  private updateWorldTime(dt: number) {
    this.dayT = (this.dayT + dt / 480) % 1;
    const w = this.weather;
    if (w.kind !== 'none') {
      w.t += dt;
      const target = w.t > w.start && w.t < w.start + w.dur ? 1 : 0;
      const before = w.k;
      w.k += (target - w.k) * Math.min(1, dt * 0.25);
      if (before < 0.5 && w.k >= 0.5) { this.game.ui.toast(w.kind === 'rain' ? '雨が降ってきた。視界と風に注意！' : '雪が降ってきた。', 'info'); this.game.audio.setAmbience('rain'); }
      if (before >= 0.5 && w.k < 0.5) this.game.audio.setAmbience(this.stage.ambience);
    }
    this.envT -= dt;
    if (this.envT > 0) return;
    this.envT = 0.25;
    const day = this.baseEnv, t = this.dayT;
    const keys: [number, Environment][] = [[0, ENV.night()], [0.2, ENV.morning()], [0.3, day], [0.62, day], [0.72, ENV.sunset()], [0.84, ENV.night()], [1, ENV.night()]];
    let env = day;
    for (let i = 0; i < keys.length - 1; i++) {
      const [t0, e0] = keys[i], [t1, e1] = keys[i + 1];
      if (t >= t0 && t <= t1) { env = lerpEnv(e0, e1, (t - t0) / Math.max(1e-6, t1 - t0)); break; }
    }
    // 元のマップの水面高さ・遠景の種類は保つ
    if (day.water) env.water = { ...(env.water || day.water), level: day.water.level };
    else env.water = undefined;
    if (day.ridge && env.ridge) env.ridge = { ...env.ridge, mode: day.ridge.mode, height: day.ridge.height };
    if (w.k > 0.01) {
      const gray: [number, number, number] = w.kind === 'rain' ? [0.55, 0.6, 0.68] : [0.85, 0.88, 0.95];
      const m3 = (a: [number, number, number], k: number): [number, number, number] => [a[0] + (gray[0] - a[0]) * k, a[1] + (gray[1] - a[1]) * k, a[2] + (gray[2] - a[2]) * k];
      env.skyTop = m3(env.skyTop, w.k * 0.6); env.skyHorizon = m3(env.skyHorizon, w.k * 0.6); env.fogColor = m3(env.fogColor, w.k * 0.6);
      env.sunColor = [env.sunColor[0] * (1 - w.k * 0.4), env.sunColor[1] * (1 - w.k * 0.4), env.sunColor[2] * (1 - w.k * 0.35)];
      env.fogDensity *= 1 + w.k * 1.6; env.clouds = Math.min(1, env.clouds + w.k * 0.4);
    }
    this.stage.env = env;
  }
  /** 現在の時間帯の名前（地図に表示） */
  timeName() { const t = this.dayT; return t < 0.2 || t >= 0.84 ? '夜' : t < 0.3 ? '朝' : t < 0.62 ? '昼' : '夕方'; }

  // ---------------- ミッション ----------------
  beginMission(def: MissionDef) {
    const g = this.game;
    this.mission = new MissionRunner(def, this.es, this.player);
    this.mission.cueFn = (n) => g.audio.sfx(n);
    this.elMission.style.display = '';
    g.audio.sfx('select');
    g.ui.toast(`ミッション開始：${def.title}`, TYPE_INFO[def.type].icon as IconName);
    if (def.type === 'battery') g.ui.toast(`バッテリー ${Math.round(this.player.state.battery)}% からスタート`, 'battery');
    this.lastCrash = this.crashes;
  }
  private endMission() {
    if (this.mission) this.player.state.payload = 0;
    this.mission = null;
    this.elMission.style.display = 'none';
  }
  private missionComplete(m: MissionRunner) {
    const g = this.game, d = g.save.data;
    const rec = d.missions[m.def.id] || { done: false };
    const first = !rec.done;
    rec.done = true;
    rec.stars = Math.max(rec.stars || 0, m.stars);
    rec.best = rec.best ? Math.min(rec.best, m.time) : m.time;
    d.missions[m.def.id] = rec;
    const coins = Math.round(m.def.reward * (first ? 1 : 0.3) * (0.7 + m.stars * 0.1));
    g.progress.addCoins(coins);
    g.progress.addXP(Math.round(m.def.reward * (first ? 0.8 : 0.25)));
    g.audio.sfx('mission');
    g.progress.dailyProgress('mission_1');
    const done = g.progress.exploreDoneCount();
    if (done >= 30) g.progress.unlock('explorer_30');
    if (done >= MISSIONS.length) g.progress.unlock('explorer_all');
    if (m.def.type === 'photo' && m.stars === 3) {
      const n = MISSIONS.filter((x) => (x.type === 'photo' || x.type === 'landmarks') && (d.missions[x.id]?.stars || 0) >= 3).length;
      if (n >= 5) g.progress.unlock('photo_master');
    }
    g.progress.checkUnlocks();
    g.save.save();
    const p = this.player.state.pos;
    g.particles.confetti(p.x, p.y + 2, p.z, 60);
    this.endMission();
    const next = this.missions.find((x) => !d.missions[x.id]?.done && (!x.secret || d.hiddenFound.includes(String(x.params.zone))));
    const close = g.ui.modal(h('div', { class: 'panel dialog' },
      h('div', { class: 'ribbon', style: 'margin-top:-30px' }, 'ミッション達成！'),
      h('h3', { style: 'margin-top:10px' }, m.def.title),
      h('div', { class: 'row', style: 'justify-content:space-between' }, stars(m.stars), h('b', null, `タイム ${fmtTime(m.time)}`)),
      m.photoScore ? h('div', { style: 'font-weight:800;margin-top:6px' }, `写真の評価：${m.photoScore}点`) : null,
      h('div', { class: 'reward', style: 'margin:10px 0' }, h('span', { class: 'pill' }, svg(ICON.coin), `+${coins}`), first ? h('span', { class: 'pill' }, '初回クリア！') : null),
      h('div', { class: 'muted', style: 'font-size:13px' }, `身についた技術：${m.def.skill}`),
      h('div', { class: 'btns', style: 'margin-top:12px' },
        btn('自由に飛ぶ', () => close(), { cls: 'white' }),
        btn('もう一度', () => { close(); this.player.state.battery = 100; this.beginMission(m.def); }, { icon: 'retry' }),
        next ? btn('次のミッション', () => { close(); this.beginMission(next); }, { icon: 'next', cls: 'mint', autofocus: true }) : null)));
  }
  private missionFailed(m: MissionRunner) {
    const g = this.game;
    g.audio.sfx('fail');
    this.endMission();
    const close = g.ui.modal(h('div', { class: 'panel dialog' }, h('h3', null, 'ミッション失敗…'), h('div', { class: 'msg' }, `${m.failReason}\n\nアドバイス：${this.advice(m.def)}`),
      h('div', { class: 'btns' }, btn('やめる', () => close(), { cls: 'white' }), btn('再挑戦', () => { close(); this.player.state.battery = 100; this.beginMission(m.def); }, { icon: 'retry', cls: 'mint', autofocus: true }))));
  }
  private advice(d: MissionDef) {
    switch (d.type) {
      case 'narrow': return 'スピードを落として、壁との距離を一定に保とう。視点を「機体後方」にすると狭い場所が見やすい。';
      case 'rings': case 'altitude': return '高度計（画面下の「高度」）を見ながら、スロットルを小さく動かして高さを保とう。';
      case 'battery': return '急上昇や高速飛行はバッテリーを多く使う。必要以上に高く上がらず、まっすぐ向かおう。';
      case 'delivery': case 'speed': return '目的地の方向に機首を向けてから前進すると、無駄なく飛べる。';
      default: return '落ち着いて、もう一度挑戦してみよう。';
    }
  }

  // ---------------- 写真 ----------------
  togglePhoto() {
    const g = this.game;
    g.rig.photoMode = !g.rig.photoMode;
    g.rig.photoZoom = 1; g.rig.photoPitch = -0.1;
    this.hud.classList.toggle('photo-on', g.rig.photoMode);
    if (g.rig.photoMode) {
      g.audio.sfx('select');
      const tilt = (d: number) => () => { g.rig.photoPitch = clamp(g.rig.photoPitch + d, -1.5, 0.5); };
      const zoom = (d: number) => () => { g.rig.photoZoom = clamp(g.rig.photoZoom * d, 1, 8); };
      const mk = (label: string | null, fn: () => void, icon: IconName, cls = 'ghost small') => { const b = btn(label, fn, { icon, cls }); b.classList.add('tap'); return b; };
      // 長押しで連続操作
      const hold = (b: HTMLElement, fn: () => void) => { let t = 0; const st = () => { fn(); t = window.setInterval(fn, 60); }; const en = () => clearInterval(t); b.addEventListener('pointerdown', st); b.addEventListener('pointerup', en); b.addEventListener('pointerleave', en); b.addEventListener('pointercancel', en); b.onclick = null; return b; };
      const up = hold(mk(null, () => {}, 'next'), tilt(0.04)); up.style.transform = 'rotate(-90deg)';
      const down = hold(mk(null, () => {}, 'next'), tilt(-0.04)); down.style.transform = 'rotate(90deg)';
      const zi = hold(mk(null, () => {}, 'zoomIn'), zoom(1.04));
      const zo = hold(mk(null, () => {}, 'zoomOut'), zoom(1 / 1.04));
      const shutter = mk(null, () => (this.photoReq = true), 'camera', 'coral');
      shutter.style.cssText = 'width:76px;height:76px;border-radius:50%';
      const info = h('div', { class: 'info outline-thin' }, '');
      this.elPhoto = h('div', { class: 'photo-frame' }, h('i', { class: 'cor c1' }), h('i', { class: 'cor c2' }), h('i', { class: 'cor c3' }), h('i', { class: 'cor c4' }), h('i', { class: 'cross' }), info,
        h('div', { style: 'position:absolute;right:calc(14px + var(--sar));top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:auto' }, up, down, zi, zo, shutter),
        h('div', { style: 'position:absolute;left:calc(14px + var(--sal));top:calc(120px + var(--sat));pointer-events:auto;display:flex;flex-direction:column;gap:8px;align-items:flex-start' }, mk('写真モード終了', () => this.togglePhoto(), 'close', 'white small'),
          mk('UIを隠す', () => this.hideUi(true), 'eye', 'white small')));
      // スティックの操作エリアより手前に置く（HUD の中だとスティックにタッチを取られてボタンが押せない）
      this.elPhoto.classList.add('over-sticks');
      g.ui.hudLayer.parentElement!.appendChild(this.elPhoto);
      this.elActions.style.display = 'none';
    } else {
      this.elPhoto?.remove(); this.elPhoto = null;
      this.elActions.style.display = '';
    }
  }
  /** 写真モードで UI を隠して景色だけを見る（画面のどこかをタップで戻る。体験版表示は小さく残る） */
  private hideUi(on: boolean) {
    const g = this.game;
    this.hud.style.visibility = on ? 'hidden' : '';
    if (this.elPhoto) this.elPhoto.style.visibility = on ? 'hidden' : '';
    g.input.setSticksVisible(!on);
    if (on) {
      const back = h('div', { class: 'ui-hidden-tap' }, h('span', null, 'タップでUIを表示'));
      back.addEventListener('pointerdown', (e) => { e.stopPropagation(); back.remove(); this.hideUi(false); });
      g.ui.hudLayer.appendChild(back);
      setTimeout(() => back.classList.add('fade'), 1500);
    }
  }
  protected afterRender() {
    if (!this.photoReq) return;
    this.photoReq = false;
    const g = this.game;
    const url = g.renderer.capture('image/jpeg', 0.88);
    g.audio.sfx('shutter');
    g.vibrate(30);
    const fx = h('div', { class: 'flashfx' }); g.ui.hudLayer.appendChild(fx); setTimeout(() => fx.remove(), 450);
    // サムネイル作成
    const img = new Image();
    const id = `p${Date.now().toString(36)}`;
    const shot = { cam: g.rig.cam, zoom: g.rig.photoZoom, pitch: g.rig.photoPitch };
    const bonus = this.player.spec.photoBonus || 1;
    let result: { score: number; reason: string } | null = null;
    if (this.mission) result = this.mission.onPhoto(shot, bonus);
    let subject = '';
    if (!result) {
      // ミッション外：一番よく撮れている名所を評価
      let best = { score: 0, reason: '' };
      for (const poi of Object.values(this.es.pois)) {
        const r = scorePhoto(this.es, poi.pos, shot, [10, 200], undefined, undefined, false, bonus);
        if (r.score > best.score) { best = r; subject = poi.name; }
      }
      result = best.score > 0 ? { score: best.score, reason: `${subject}：${best.reason}` } : { score: 0, reason: '名所が写っていないみたい' };
    }
    const award = photoAward(result.score);
    g.ui.toast(`フォトコンテスト【${award.name}】${result.score}点　${result.reason}`, 'camera');
    // 撮影した時間帯・場所・高度を記録
    const ps = this.player.state;
    let near = '', nd = Infinity;
    for (const poi of Object.values(this.es.pois)) { const dd = Math.hypot(poi.pos.x - ps.pos.x, poi.pos.z - ps.pos.z); if (dd < nd) { nd = dd; near = poi.name; } }
    const where = `${EXPLORE_MAPS.find((m) => m.id === this.mapId)?.name || this.mapId}・${near}${nd < 60 ? '付近' : 'の方角'}`;
    const tod = this.timeName() + (this.weather.k > 0.5 ? (this.weather.kind === 'rain' ? '・雨' : '・雪') : '');
    const alt = Math.round(ps.pos.y - this.es.world.floorHeight(ps.pos.x, ps.pos.z));
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 320; c.height = 180;
      const cx = c.getContext('2d')!;
      const ar = img.width / img.height, tw = ar > 16 / 9 ? img.height * 16 / 9 : img.width, th = ar > 16 / 9 ? img.height : img.width * 9 / 16;
      cx.drawImage(img, (img.width - tw) / 2, (img.height - th) / 2, tw, th, 0, 0, 320, 180);
      const thumb = c.toDataURL('image/jpeg', 0.7);
      const d = g.save.data;
      d.photos.push({ id, map: this.mapId, time: Date.now(), score: result!.score, subject, thumb, tod, where, alt, award: award.name });
      // 名所図鑑：その名所のベスト写真を更新
      const lk = Object.entries(this.es.pois).find(([, p]) => p.name === subject);
      if (lk && result!.score > 0) {
        const key = `${this.mapId}:${lk[0]}`;
        const L = d.landmarks[key] || (d.landmarks[key] = { name: subject, found: Date.now() });
        if (!d.discovered.includes(key)) d.discovered.push(key);
        if (!L.best || result!.score > L.best) { L.best = result!.score; L.photoId = id; }
      }
      if (d.photos.length > 60) { const old = d.photos.shift(); if (old) g.save.deletePhoto(old.id); }
      d.stats.photos++;
      if (d.stats.photos >= 10) g.progress.unlock('photographer');
      g.progress.dailyProgress('photo_1');
      g.save.saveSoon();
      g.save.putPhoto(id, url);
    };
    img.src = url;
  }

  // ---------------- 地図・ミッション一覧 ----------------
  openMap() {
    const g = this.game;
    const big = new MiniMap(640);
    const half = this.es.size / 2 * 0.95;
    big.setBounds([{ x: -half, z: -half }, { x: half, z: half }], 0);
    big.shapes = this.es.mapShapes; big.closed = false;
    big.fog = { cells: this.fog, n: FOG_N, size: this.es.size };
    const dots = this.mapDots(true);
    big.draw(dots, this.player.state.pos, this.player.state.yaw, (cx, tx, tz) => {
      cx.font = '900 15px "DSR Rounded","M PLUS Rounded 1c","Hiragino Maru Gothic ProN","BIZ UDPGothic",sans-serif'; cx.textAlign = 'center';
      for (const p of Object.values(this.es.pois)) {
        if (!p.showOnMap) continue;
        const i = Math.floor(((p.pos.x + this.es.size / 2) / this.es.size) * FOG_N), j = Math.floor(((p.pos.z + this.es.size / 2) / this.es.size) * FOG_N);
        const seen = this.fog[j * FOG_N + i];
        cx.fillStyle = '#10274d'; cx.strokeStyle = '#ffffff'; cx.lineWidth = 4;
        const label = seen ? `${p.icon || ''}${p.name}` : '？？？';
        cx.strokeText(label, tx(p.pos.x), tz(p.pos.z) - 10); cx.fillText(label, tx(p.pos.x), tz(p.pos.z) - 10);
      }
      if (this.mission) for (const mk of this.mission.markers) {
        if (mk.kind === 'area') { cx.strokeStyle = 'rgba(255,111,97,.9)'; cx.lineWidth = 3; cx.setLineDash([8, 6]); cx.beginPath(); cx.arc(tx(mk.pos.x), tz(mk.pos.z), (mk.r / this.es.size) * 640 / 0.95, 0, Math.PI * 2); cx.stroke(); cx.setLineDash([]); }
      }
    });
    big.canvas.style.cssText = 'width:min(70vh,80vw);height:min(70vh,80vw);border-radius:16px;background:#4f87b8';
    const d = g.save.data;
    const found = this.es.chests.filter((c) => d.treasures.includes(c.id)).length;
    const close = g.ui.modal(h('div', { class: 'panel dialog', style: 'max-width:none;width:auto;align-items:center' },
      h('h3', null, `${this.es.name} の地図`), big.canvas,
      h('div', { class: 'row', style: 'gap:14px;margin-top:8px;font-weight:800;flex-wrap:wrap;justify-content:center' },
        h('span', null, `探索率 ${this.explorePct()}%`), h('span', null, `宝箱 ${found}/${this.es.chests.length}`), h('span', null, `クリスタル ${d.crystals.filter((x) => x.startsWith(this.mapId + ':')).length}/${this.crystals.length}`), h('span', null, `名所 ${d.discovered.filter((x) => x.startsWith(this.mapId + ':')).length}/${Object.keys(this.es.pois).length}`), h('span', null, `時間帯 ${this.timeName()}${this.weather.k > 0.5 ? (this.weather.kind === 'rain' ? '・雨' : '・雪') : ''}`), h('span', null, `コイン +${this.sessionCoins}`)),
      h('div', { class: 'btns', style: 'margin-top:10px' }, btn('閉じる', () => close(), { cls: 'white', autofocus: true }))));
  }
  explorePct() { let n = 0; for (const c of this.fog) n += c; return Math.round((n / this.fog.length) * 100); }
  openBoard() {
    const g = this.game, d = g.save.data;
    const list = h('div', { class: 'scroll', style: 'max-height:60vh;display:flex;flex-direction:column;gap:8px' });
    for (const m of this.missions) {
      const rec = d.missions[m.id];
      const locked = m.secret && !d.hiddenFound.includes(String(m.params.zone)) && !rec?.done;
      list.appendChild(h('div', { class: `list-item ${rec?.done ? 'done' : ''} ${locked ? 'locked' : ''}`, tabindex: '0', onclick: () => { if (locked && m.type !== 'hidden') return; close(); this.beginMission(m); } },
        h('div', { class: 'ic', style: `background:${rec?.done ? 'var(--mint)' : 'var(--sky)'}` }, svg(ICON[TYPE_INFO[m.type].icon as IconName])),
        h('div', { style: 'flex:1' }, h('div', { class: 'tt' }, locked ? '？？？（隠しミッション）' : m.title), h('div', { class: 'ds' }, locked ? '手がかり：' + m.desc : m.desc)),
        h('div', { style: 'text-align:right' }, h('span', { class: 'tag' }, TYPE_INFO[m.type].name), h('div', null, stars(rec?.stars || 0)))));
    }
    const close = g.ui.modal(h('div', { class: 'panel dialog', style: 'max-width:720px' },
      h('h3', null, `ミッション（${this.missions.filter((m) => d.missions[m.id]?.done).length}/${this.missions.length} クリア）`), list,
      h('div', { class: 'btns', style: 'margin-top:10px' }, this.mission ? btn('ミッションをやめる', () => { close(); this.endMission(); }, { cls: 'coral small' }) : null, btn('閉じる', () => close(), { cls: 'white', autofocus: true }))));
  }
  private mapDots(all = false) {
    const d = this.game.save.data;
    const dots: { x: number; z: number; color: string; r?: number; ring?: boolean; icon?: string }[] = [];
    for (const c of this.es.chargers) dots.push({ x: c.x, z: c.z, color: '#43c59e', r: 4, icon: '⚡' });
    for (const ch of this.es.chests) if (d.treasures.includes(ch.id)) dots.push({ x: ch.pos.x, z: ch.pos.z, color: '#ffd23f', r: 3 });
    if (this.mission) for (const mk of this.mission.markers) {
      if (mk.kind === 'area' || mk.done) continue;
      dots.push({ x: mk.pos.x, z: mk.pos.z, color: mk.kind === 'photo' ? '#8a5cff' : mk.kind === 'pickup' ? '#ff8c42' : '#ff6f61', r: 5, ring: true });
    }
    if (all) for (const p of Object.values(this.es.pois)) if (p.showOnMap) dots.push({ x: p.pos.x, z: p.pos.z, color: '#ffffff', r: 3 });
    return dots;
  }

  // ---------------- 更新 ----------------
  protected fixedUpdate(dt: number) {
    const s = this.player.state;
    // 充電ポート
    this.charging = false;
    for (const c of this.es.chargers) {
      if (Math.hypot(s.pos.x - c.x, s.pos.z - c.z) < 4 && s.pos.y - c.y < 1.6) {
        if (s.landed || s.vel.len() < 1) { s.battery = Math.min(100, s.battery + dt * 12); this.charging = true; }
      }
    }
    // バッテリー切れ
    if (s.battery <= 0 && !this.charging) {
      this.batteryOutT += dt;
      s.vel.y = Math.min(s.vel.y, -2);
      if (this.batteryOutT > 2.5) this.batteryRescue();
    } else this.batteryOutT = 0;
  }
  private batteryRescue() {
    const g = this.game;
    this.batteryOutT = 0;
    const s = this.player.state;
    let best = this.es.chargers[0], bd = Infinity;
    for (const c of this.es.chargers) { const d = c.dist(s.pos); if (d < bd) { bd = d; best = c; } }
    g.ui.fade(() => {
      s.reset(best.clone().add(new Vec3(0, 0.6, 0)), s.yaw, true);
      s.battery = 30;
      g.rig.snap();
    });
    g.audio.sfx('fail');
    g.ui.toast('バッテリー切れ！ 近くの充電ポートに回収されました', 'battery');
    if (this.mission) { this.mission.status = 'failed'; this.mission.failReason = 'バッテリーが切れてしまった'; }
  }

  protected frameUpdate(dt: number) {
    const g = this.game, d = g.save.data;
    const s = this.player.state;
    this.elapsed += dt;
    this.updateWorldTime(dt);
    this.checkDiscoveries();
    // 安全地点の記録
    if (!s.landed && s.pos.y - this.stage.world.floorHeight(s.pos.x, s.pos.z) > 1.5 && Math.floor(this.elapsed) !== Math.floor(this.elapsed - dt)) { this.player.safePos.copy(s.pos); this.player.safeYaw = s.yaw; }
    // 探索率
    const i = Math.floor(((s.pos.x + this.es.size / 2) / this.es.size) * FOG_N), j = Math.floor(((s.pos.z + this.es.size / 2) / this.es.size) * FOG_N);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= FOG_N || jj >= FOG_N) continue;
      if (!this.fog[jj * FOG_N + ii]) { this.fog[jj * FOG_N + ii] = 1; this.fogDirty = true; }
    }
    if (this.fogDirty && Math.floor(this.elapsed / 3) !== Math.floor((this.elapsed - dt) / 3)) {
      d.explored[this.mapId] = Array.from(this.fog).join('');
      this.fogDirty = false;
      g.save.saveSoon();
    }
    // コイン
    this.es.coins.forEach((c, k) => {
      if (this.coinsTaken.has(k)) return;
      if (c.dist(s.pos) < 2.2) {
        this.coinsTaken.add(k); this.sessionCoins++;
        g.progress.addCoins(1); g.audio.sfx('coin');
        g.particles.burst(c.x, c.y, c.z, 8, 4, 0.4, 0.25, [1, 0.85, 0.3]);
        if (this.sessionCoins === 20) g.progress.dailyProgress('coins_20');
      }
    });
    // 宝箱
    for (const ch of this.es.chests) {
      if (d.treasures.includes(ch.id)) continue;
      if (ch.pos.dist(s.pos) < 4.5) {
        d.treasures.push(ch.id);
        this.chestAnim[ch.id] = 0;
        g.audio.sfx('treasure');
        g.progress.addCoins(150); g.progress.addXP(80);
        g.particles.confetti(ch.pos.x, ch.pos.y + 1, ch.pos.z, 50);
        g.ui.toast(`宝箱を発見！ +150コイン（${d.treasures.length}個目）`, 'gift', 'ach');
        if (d.treasures.length >= 10) g.progress.unlock('treasure_hunter');
        const total = 24;
        if (d.treasures.length >= total) g.progress.unlock('treasure_all');
        g.progress.checkUnlocks();
        g.save.saveSoon();
      }
    }
    // スカイクリスタル
    this.crystals.forEach((c, k) => {
      const key = `${this.mapId}:${k}`;
      if (d.crystals.includes(key) || c.dist(s.pos) > 2.8) return;
      d.crystals.push(key);
      g.audio.sfx('crystal');
      g.particles.burst(c.x, c.y, c.z, 30, 8, 0.6, 0.3, [0.5, 1, 1]);
      const mine = d.crystals.filter((x) => x.startsWith(this.mapId + ':')).length;
      g.ui.toast(`スカイクリスタルを手に入れた！（このマップ ${mine}/${this.crystals.length}）`, 'star', 'ach');
      g.progress.addCoins(50); g.progress.addXP(40);
      if (d.crystals.length >= 15) g.progress.unlock('crystal_hunter');
      g.save.saveSoon();
    });
    // 隠しエリア
    for (const hz of this.es.hidden) {
      if (d.hiddenFound.includes(hz.id)) continue;
      if (hz.pos.dist(s.pos) < hz.r) {
        d.hiddenFound.push(hz.id);
        g.audio.sfx('achieve');
        g.ui.toast(`隠しエリア「${hz.name}」を発見！ 隠しミッションが解放された`, 'eye', 'ach');
        g.progress.unlock('hidden_area');
        g.progress.addXP(150);
        g.save.saveSoon();
      }
    }
    // ミッション
    if (this.mission) {
      const crashed = this.crashes > this.lastCrash; this.lastCrash = this.crashes;
      const agl = s.pos.y - this.stage.world.floorHeight(s.pos.x, s.pos.z);
      this.mission.update({ stage: this.es, drone: this.player, dt, time: this.elapsed, crashed, agl });
      const m = this.mission;
      clear(this.elMission);
      this.elMission.append(h('div', { class: 'mt' }, `${TYPE_INFO[m.def.type].name}ミッション${m.timeLimit ? `　⏱ ${Math.max(0, m.timeLimit - m.time).toFixed(0)}秒` : `　${fmtTime(m.time, false)}`}`), h('div', { style: 'font-weight:800' }, m.def.title), h('div', { style: 'font-size:13px' }, m.text), h('div', { class: 'pg' }, h('i', { style: `width:${Math.round(m.progress * 100)}%` })));
      if (m.status === 'done') this.missionComplete(m);
      else if (m.status === 'failed') this.missionFailed(m);
    }
    // 情報表示
    this.elInfo.textContent = `💰${d.coins}　🧭${this.explorePct()}%　🎁${this.es.chests.filter((c) => d.treasures.includes(c.id)).length}/${this.es.chests.length}${this.charging ? '　⚡充電中' : ''}`;
    if (s.battery < 15 && !this.charging && Math.floor(this.elapsed * 2) !== Math.floor((this.elapsed - dt) * 2) && Math.floor(this.elapsed) % 5 === 0) { g.audio.sfx('warn'); g.ui.toast('バッテリー残量が少ない！ ⚡充電ポートに着陸しよう', 'battery'); }
    // 写真モード情報
    if (this.elPhoto) (this.elPhoto.querySelector('.info') as HTMLElement).textContent = `ズーム ×${g.rig.photoZoom.toFixed(1)}　カメラ角度 ${Math.round((g.rig.photoPitch * 180) / Math.PI)}°`;
    // ミニマップ
    this.mm.draw(this.mapDots(), s.pos, s.yaw);
    // 画面上の目印ラベル
    clear(this.elMarkers);
    if (this.mission) {
      const cam = g.rig.cam, scr = { x: 0, y: 0, z: 0 };
      for (const mk of this.mission.markers) {
        if (mk.hideWorld || mk.done || !mk.label) continue;
        if (!cam.project(mk.pos, scr) || scr.x < 0 || scr.x > 1 || scr.y < 0 || scr.y > 1) continue;
        this.elMarkers.appendChild(h('div', { class: 'nm', style: `left:${scr.x * 100}%;top:${scr.y * 100}%;background:rgba(255,111,97,.85)` }, `${mk.label} ${Math.round(mk.pos.dist(s.pos))}m`));
      }
    }
  }
  private fogDirty = false;

  protected renderExtra(dt: number) {
    const g = this.game, r = g.renderer, d = g.save.data;
    const t = this.elapsed;
    const cp = g.rig.cam.pos;
    // コイン
    const q = new Quat().setAxisAngle(0, 1, 0, t * 3);
    this.es.coins.forEach((c, k) => {
      if (this.coinsTaken.has(k) || c.dist(cp) > 220) return;
      mat4.compose(this.m, c, q);
      r.draw(this.coinMesh, this.m, undefined, 1.2);
    });
    // 宝箱
    for (const ch of this.es.chests) {
      if (ch.pos.dist(cp) > 300) continue;
      const opened = d.treasures.includes(ch.id);
      const qy = new Quat().setAxisAngle(0, 1, 0, 0.4);
      if (opened && this.chestAnim[ch.id] !== undefined) {
        // ふたが開き、光の柱とコインが出る
        const at = (this.chestAnim[ch.id] += dt);
        mat4.compose(this.m, ch.pos, qy);
        r.draw(this.chestBody, this.m);
        const open = Math.min(1, at / 0.6);
        const lidQ = qy.clone().multiply(new Quat().setAxisAngle(1, 0, 0, -open * 1.9));
        const hinge = new Vec3(0, 0.9, -0.45).applyQuat(qy).add(ch.pos);
        mat4.compose(this.m, hinge, lidQ);
        r.draw(this.chestLid, this.m);
        if (at < 2.5) {
          mat4.compose(this.m, new Vec3(ch.pos.x, ch.pos.y + 0.9, ch.pos.z), new Quat(), 1.2 * Math.min(1, at * 2), 9 * Math.min(1, at), 1.2 * Math.min(1, at * 2));
          r.drawAdditive(this.beacon, this.m, [1, 0.85, 0.3, 0.35 * (1 - at / 2.5)], 1);
          if (Math.random() < 0.5) g.particles.emit(ch.pos.x, ch.pos.y + 1.1, ch.pos.z, (Math.random() - 0.5) * 3, 5 + Math.random() * 3, (Math.random() - 0.5) * 3, 1.2, 0.22, 0.05, [1, 0.85, 0.3], 1, -9, 0.6);
        }
      } else {
        mat4.compose(this.m, ch.pos, qy);
        r.draw(opened ? this.chestOpenMesh : this.chestMesh, this.m);
      }
      if (!opened && ch.pos.dist(this.player.state.pos) < 40 && Math.random() < 0.3) g.particles.emit(ch.pos.x + (Math.random() - 0.5), ch.pos.y + 1.2, ch.pos.z + (Math.random() - 0.5), 0, 1.5, 0, 0.8, 0.2, 0.05, [1, 0.9, 0.4], 1, 0, 0.5);
    }
    // スカイクリスタル（地図に出ない隠しアイテム）
    this.crystals.forEach((c, k) => {
      if (d.crystals.includes(`${this.mapId}:${k}`) || c.dist(cp) > 260) return;
      mat4.compose(this.m, new Vec3(c.x, c.y + Math.sin(t * 2 + k) * 0.4, c.z), new Quat().setAxisAngle(0, 1, 0, t * 1.5 + k), 1, 1.3, 1);
      r.draw(this.crystalMesh, this.m, undefined, 1.3);
      if (c.dist(this.player.state.pos) < 60 && Math.random() < 0.15) g.particles.emit(c.x + (Math.random() - 0.5) * 2, c.y + (Math.random() - 0.5) * 2, c.z + (Math.random() - 0.5) * 2, 0, 0.6, 0, 0.9, 0.18, 0.04, [0.5, 1, 1], 1, 0, 0.4);
    });
    // 天候：雨・雪（カメラの周りに降らせる）
    if (this.weather.k > 0.05) {
      const n = Math.floor(this.weather.k * (this.weather.kind === 'rain' ? 22 : 8));
      for (let i = 0; i < n; i++) {
        const x = cp.x + (Math.random() - 0.5) * 40, z = cp.z + (Math.random() - 0.5) * 40, y = cp.y + 8 + Math.random() * 10;
        if (this.weather.kind === 'rain') g.particles.emit(x, y, z, 0, -24, 0, 0.9, 0.1, 0.1, [0.8, 0.88, 1], 0.75, 0, 0.8);
        else g.particles.emit(x, y, z, (Math.random() - 0.5) * 1.5, -2.2, (Math.random() - 0.5) * 1.5, 5, 0.16, 0.16, [1, 1, 1], 0.9, 0, 0.7);
      }
    }
    // 充電ポートの光
    for (const c of this.es.chargers) {
      if (c.dist(cp) > 260) continue;
      mat4.compose(this.m, c, new Quat(), 3.6, 0.6 + Math.sin(t * 3) * 0.2, 3.6);
      r.drawAdditive(this.beacon, this.m, [0.3, 1, 0.6, 0.18], 1);
    }
    // ミッションの目印
    if (this.mission) this.renderMarkers(this.mission.markers, t);
    // 荷物
    if (this.player.state.payload > 0) {
      const p = this.player.state.pos.clone().add(new Vec3(0, -0.9, 0));
      mat4.compose(this.m, p, this.player.state.quat);
      r.draw(this.pkgMesh, this.m);
    }
    // ステージ演出
    for (const fx of this.es.fxPoints) {
      if (fx.pos.dist(cp) > 180) continue;
      if (fx.kind === 'mist') for (let i = 0; i < 2; i++) g.particles.emit(fx.pos.x + (Math.random() - 0.5) * 10, fx.pos.y, fx.pos.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, 1 + Math.random() * 2, 1.4, 1, 2.6, [0.9, 0.97, 1], 0.35, -1, 0.5);
      if (fx.kind === 'smoke' && Math.random() < 0.5) g.particles.emit(fx.pos.x + (Math.random() - 0.5) * 1.5, fx.pos.y, fx.pos.z + (Math.random() - 0.5) * 1.5, 0.8 + Math.random() * 0.6, 2.2 + Math.random(), (Math.random() - 0.5) * 0.6, 4.5, 1.6, 4.5, [0.93, 0.93, 0.95], 0.4, 0.2, 0.6);
      if (fx.kind === 'fountain') for (let i = 0; i < 3; i++) { const a = Math.random() * Math.PI * 2; g.particles.emit(fx.pos.x, fx.pos.y - 1, fx.pos.z, Math.cos(a) * 1.5, 6 + Math.random() * 2, Math.sin(a) * 1.5, 1.2, 0.25, 0.12, [0.8, 0.93, 1], 0.6, -9.8, 0.2); }
    }
    void dt;
  }
  private renderMarkers(ms: Marker[], t: number) {
    const r = this.game.renderer;
    for (const mk of ms) {
      if (mk.hideWorld || mk.done) continue;
      if (mk.kind === 'ring') {
        const yaw = Math.atan2(this.player.state.pos.x - mk.pos.x, this.player.state.pos.z - mk.pos.z);
        mat4.compose(this.m, mk.pos, new Quat().setAxisAngle(0, 1, 0, yaw), mk.r, mk.r, mk.r);
        r.drawAdditive(this.ring, this.m, [1, 0.85, 0.3, 0.9], 1);
      } else if (mk.kind === 'area') {
        if (mk.r > 3) continue;
        const gy = this.stage.world.floorHeight(mk.pos.x, mk.pos.z);
        mat4.compose(this.m, new Vec3(mk.pos.x, gy, mk.pos.z), new Quat(), 0.6, mk.pos.y - gy + 4, 0.6);
        r.draw(this.beacon, this.m, [1, 0.35, 0.3, 1], 0.6);
      } else {
        const col = mk.kind === 'photo' ? [0.7, 0.5, 1] : mk.kind === 'pickup' ? [1, 0.6, 0.2] : mk.kind === 'drop' ? [0.3, 1, 0.5] : [1, 0.45, 0.35];
        const gy = this.stage.world.floorHeight(mk.pos.x, mk.pos.z);
        mat4.compose(this.m, new Vec3(mk.pos.x, gy, mk.pos.z), new Quat(), Math.max(1.2, mk.r * 0.5), 140, Math.max(1.2, mk.r * 0.5));
        r.drawAdditive(this.beacon, this.m, [col[0], col[1], col[2], 0.16 + Math.sin(t * 4) * 0.04], 1);
        mat4.compose(this.m, mk.pos, new Quat().setAxisAngle(1, 0, 0, Math.PI / 2), mk.r, mk.r, mk.r);
        r.drawAdditive(this.ring, this.m, [col[0], col[1], col[2], 0.7], 1);
      }
    }
  }

  onAction(a: ActionButton) {
    if (this.paused) return;
    if (a === 'photoMode') { this.togglePhoto(); return; }
    if (a === 'shutter' && this.game.rig.photoMode) { this.photoReq = true; return; }
    if (a === 'shutter' && !this.game.rig.photoMode) { this.togglePhoto(); return; }
    if (a === 'zoomIn' && this.game.rig.photoMode) { this.game.rig.photoZoom = clamp(this.game.rig.photoZoom * 1.25, 1, 8); return; }
    if (a === 'zoomOut' && this.game.rig.photoMode) { this.game.rig.photoZoom = clamp(this.game.rig.photoZoom / 1.25, 1, 8); return; }
    if (a === 'map') { this.openMap(); return; }
    super.onAction(a);
  }
  protected pauseExtra() {
    return [btn('ミッション一覧', () => { this.resume(); this.openBoard(); }, { icon: 'flag', cls: 'grape' })];
  }
  protected restart() { this.game.setScene(() => new ExploreScene(this.game, this.mapId, this.mission?.def.id ?? null)); }
  protected quitToSelect() { this.game.go('exploreSelect'); }
  protected disposeExtra() {
    const r = this.game.renderer;
    [this.coinMesh, this.chestMesh, this.chestOpenMesh, this.chestBody, this.chestLid, this.crystalMesh, this.beacon, this.ring, this.pkgMesh].forEach((m) => m && r.disposeMesh(m));
    this.game.rig.photoMode = false;
    this.elPhoto?.remove(); this.elPhoto = null;
    document.querySelectorAll('.ui-hidden-tap').forEach((e) => e.remove());
    const d = this.game.save.data;
    d.explored[this.mapId] = Array.from(this.fog).join('');
  }
}
