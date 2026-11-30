// =============================================================
//  Diagnostics.ts — 開発者向け：診断オーバーレイとベンチマーク
//  ・診断オーバーレイ：FPS・フレーム時間・描画数・WebGL/GPU情報・入力・機体状態・CPU状態・メモリ
//  ・ベンチマーク：レースを自動操縦で飛び、画質ごとに FPS の平均・最低・1% Low・フレーム時間を計測
//  結果はテキスト／JSON でコピー・保存できる
// =============================================================
import type { Game } from './Game';
import type { Quality } from '../engine/renderer';

export interface GpuInfo { vendor: string; renderer: string; version: string; glsl: string; maxTex: number; msaa: number; dpr: number; screen: string; canvas: string; ua: string }

export function gpuInfo(game: Game): GpuInfo {
  const gl = game.renderer.gl;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    vendor: String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
    renderer: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
    version: String(gl.getParameter(gl.VERSION)), glsl: String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION)),
    maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, msaa: gl.getParameter(gl.MAX_SAMPLES) as number,
    dpr: window.devicePixelRatio, screen: `${screen.width}x${screen.height}`, canvas: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`, ua: navigator.userAgent,
  };
}

/** フレーム時間の統計 */
export function frameStats(ms: number[]) {
  if (!ms.length) return { frames: 0, avgFps: 0, minFps: 0, low1: 0, avgMs: 0, p50: 0, p95: 0, p99: 0, maxMs: 0 };
  const s = ms.slice().sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0);
  const pct = (p: number) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
  // 1% Low：遅い順に上位1%のフレームの平均を FPS に換算
  const worst = s.slice(Math.floor(s.length * 0.99));
  const worstAvg = worst.reduce((a, b) => a + b, 0) / Math.max(1, worst.length);
  const r = (v: number) => Math.round(v * 10) / 10;
  return { frames: s.length, avgFps: r(1000 / (sum / s.length)), minFps: r(1000 / s[s.length - 1]), low1: r(1000 / worstAvg), avgMs: r(sum / s.length), p50: r(pct(0.5)), p95: r(pct(0.95)), p99: r(pct(0.99)), maxMs: r(s[s.length - 1]) };
}

export class Diagnostics {
  overlay: HTMLDivElement | null = null;
  private frames: number[] = [];
  private t = 0;
  bench: BenchRun | null = null;
  constructor(private game: Game) {}

  /** 毎フレーム（実時間の dt ms）。ベンチマーク中はサンプルを集める */
  frame(ms: number) {
    this.frames.push(ms); if (this.frames.length > 300) this.frames.shift();
    if (this.bench) this.bench.frame(ms);
    if (!this.overlay) return;
    this.t += ms;
    if (this.t < 250) return;
    this.t = 0;
    this.overlay.textContent = this.text();
  }
  toggle(on: boolean) {
    if (on && !this.overlay) {
      const o = document.createElement('div');
      o.className = 'diag-overlay';
      document.body.appendChild(o); this.overlay = o;
    } else if (!on && this.overlay) { this.overlay.remove(); this.overlay = null; }
  }
  /** 現在の状態をまとめる（JSON 用） */
  snapshot() {
    const g = this.game, r = g.renderer;
    const st = frameStats(this.frames);
    const sc = g.scene as unknown as { name?: string; player?: { state: { pos: { x: number; y: number; z: number }; vel: { len(): number; x: number; y: number; z: number }; yaw: number; pitch: number; roll: number; battery: number; hp: number }; model?: { assist: string; expertMode: string } }; racers?: { name: string; rank: number; lap: number; nextGate: number; ai: { recovering?: boolean; useShortcut?: boolean; speedMul?: number } | null; stuckT: number; drone: { state: { vel: { len(): number } } } }[] };
    const p = sc?.player?.state;
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    const f = g.input.flight, sk = g.input.sticks;
    return {
      time: new Date().toISOString(), scene: sc?.name,
      fps: st, quality: g.settings.quality, renderScale: r.quality.renderScale * r.dynamicScale,
      draw: { calls: r.drawCalls, triangles: r.triangles, objects: r.lastObjects },
      gpu: gpuInfo(g),
      memory: mem ? { usedMB: Math.round(mem.usedJSHeapSize / 1048576), totalMB: Math.round(mem.totalJSHeapSize / 1048576), limitMB: Math.round(mem.jsHeapSizeLimit / 1048576) } : 'このブラウザでは取得不可',
      gpuMemory: 'WebGL からは取得できません（ブラウザの制限）',
      input: { mode: g.settings.stickMode, sticks: { lx: +sk.lx.toFixed(2), ly: +sk.ly.toFixed(2), rx: +sk.rx.toFixed(2), ry: +sk.ry.toFixed(2) }, throttle: +f.throttle.toFixed(2), pitch: +f.pitch.toFixed(2), yaw: +f.yaw.toFixed(2), roll: +f.roll.toFixed(2), source: g.input.lastSource },
      drone: p ? { pos: [+p.pos.x.toFixed(1), +p.pos.y.toFixed(1), +p.pos.z.toFixed(1)], speedKmh: Math.round(p.vel.len() * 3.6), vel: [+p.vel.x.toFixed(1), +p.vel.y.toFixed(1), +p.vel.z.toFixed(1)], yawDeg: Math.round(p.yaw * 57.3), pitchDeg: Math.round(p.pitch * 57.3), rollDeg: Math.round(p.roll * 57.3), battery: Math.round(p.battery), hp: Math.round(p.hp), assist: sc.player?.model?.assist, mode: sc.player?.model?.expertMode } : null,
      cpu: sc?.racers ? sc.racers.filter((x) => x.ai).map((x) => ({ name: x.name, rank: x.rank, lap: x.lap, gate: x.nextGate, kmh: Math.round(x.drone.state.vel.len() * 3.6), recovering: !!x.ai?.recovering, shortcut: !!x.ai?.useShortcut, stuckT: +x.stuckT.toFixed(1) })) : null,
    };
  }
  text() {
    const s = this.snapshot();
    const lines = [
      `FPS ${s.fps.avgFps}（最低 ${s.fps.minFps}・1%Low ${s.fps.low1}）  ${s.fps.avgMs}ms  p95 ${s.fps.p95}ms`,
      `描画 ${s.draw.calls}回  三角形 ${Math.round(s.draw.triangles / 1000)}k  物体 ${s.draw.objects}  画質 ${s.quality}  解像度×${s.renderScale.toFixed(2)}`,
      `GPU ${s.gpu.renderer}`,
      `画面 ${s.gpu.canvas}（DPR ${s.gpu.dpr}）  メモリ ${typeof s.memory === 'string' ? s.memory : s.memory.usedMB + 'MB'}`,
      `入力 モード${s.input.mode} L(${s.input.sticks.lx},${s.input.sticks.ly}) R(${s.input.sticks.rx},${s.input.sticks.ry})  T${s.input.throttle} P${s.input.pitch} Y${s.input.yaw} R${s.input.roll}`,
    ];
    if (s.drone) lines.push(`機体 (${s.drone.pos.join(',')}) ${s.drone.speedKmh}km/h  姿勢 Y${s.drone.yawDeg}° P${s.drone.pitchDeg}° R${s.drone.rollDeg}°  ${s.drone.assist}${s.drone.assist === 'expert' ? '/' + s.drone.mode : ''}`);
    if (s.cpu) lines.push('CPU ' + s.cpu.slice(0, 7).map((c) => `${c.rank}.${c.name}${c.recovering ? '↺' : ''}`).join(' '));
    return lines.join('\n');
  }

  // ---------------- ベンチマーク ----------------
  startBenchmark(qualities: Quality[], seconds: number, onDone: (res: BenchResult) => void) {
    const g = this.game;
    const saved = { quality: g.settings.quality, fpsCap: g.settings.fpsCap, dynamicRes: g.settings.dynamicRes };
    g.settings.fpsCap = 0; g.settings.dynamicRes = false;
    this.bench = new BenchRun(g, qualities, seconds, (res) => {
      this.bench = null;
      Object.assign(g.settings, saved); g.applySettings();
      onDone(res);
    });
    this.bench.next();
  }
}

export interface BenchResult { date: string; gpu: GpuInfo; seconds: number; scene: string; results: { quality: Quality; scene: string; stats: ReturnType<typeof frameStats>; workMs: number; workP95: number; estFps: number; drawCalls: number; triangles: number; heapMB: number | null }[] }

class BenchRun {
  private idx = -1;
  private samples: number[] = [];
  private works: number[] = [];
  private warm = 0;
  private dc = 0; private tri = 0; private n = 0;
  private res: BenchResult;
  private runs: { q: Quality; scene: 'race' | 'explore' }[] = [];
  constructor(private game: Game, qualities: Quality[], private seconds: number, private done: (r: BenchResult) => void) {
    for (const scene of ['race', 'explore'] as const) for (const q of qualities) this.runs.push({ q, scene });
    this.res = { date: new Date().toISOString(), gpu: gpuInfo(game), seconds, scene: 'レース：トロピカル（8機・自動操縦）／散策：スカイタウン（自動周回飛行）', results: [] };
  }
  next() {
    const g = this.game;
    this.idx++;
    if (this.idx >= this.runs.length) { this.done(this.res); return; }
    const r = this.runs[this.idx];
    g.settings.quality = r.q; g.applySettings();
    this.samples = []; this.works = []; this.warm = 1500; this.dc = 0; this.tri = 0; this.n = 0;
    if (r.scene === 'race') g.go('race', { format: 'single', course: 'tropical', difficulty: 'normal', benchmark: true });
    else g.go('explore', 'town');
  }
  work(ms: number) { if (this.warm <= 0 && this.ready()) this.works.push(ms); }
  private ready() {
    const sc = this.game.scene as unknown as { name: string; benchReady?: boolean; benchFly?: boolean };
    if (!sc || this.game.switching) return false;
    const r = this.runs[this.idx];
    if (r.scene === 'race') return sc.name === 'race' && !!sc.benchReady;
    if (sc.name === 'explore') { sc.benchFly = true; return true; }
    return false;
  }
  frame(ms: number) {
    const g = this.game;
    if (!this.ready()) return;
    if (this.warm > 0) { this.warm -= ms; return; }
    this.samples.push(ms);
    this.dc += g.renderer.drawCalls; this.tri += g.renderer.triangles; this.n++;
    if (this.samples.reduce((a, b) => a + b, 0) >= this.seconds * 1000) {
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      const w = frameStats(this.works);
      const r = this.runs[this.idx];
      this.res.results.push({ quality: r.q, scene: r.scene === 'race' ? 'レース' : '散策', stats: frameStats(this.samples), workMs: w.avgMs, workP95: w.p95, estFps: w.avgMs ? Math.round(1000 / w.avgMs) : 0, drawCalls: Math.round(this.dc / this.n), triangles: Math.round(this.tri / this.n), heapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null });
      this.next();
    }
  }
}

/** ベンチマーク結果をテキストに */
export function benchText(r: BenchResult) {
  const lines = [`DRONE SKY RACING ベンチマーク ${r.date}`, `GPU: ${r.gpu.renderer}（${r.gpu.vendor}）`, `画面: ${r.gpu.canvas} DPR ${r.gpu.dpr} / ${r.gpu.ua}`, `場面: ${r.scene}・各画質 ${r.seconds}秒`, ''];
  lines.push('場面  画質    平均FPS 最低FPS 1%Low  平均ms p99ms | 負荷ms 負荷p95 推定上限FPS | 描画回数 三角形');
  for (const x of r.results) lines.push(`${x.scene} ${x.quality.padEnd(7)} ${String(x.stats.avgFps).padStart(6)} ${String(x.stats.minFps).padStart(7)} ${String(x.stats.low1).padStart(6)} ${String(x.stats.avgMs).padStart(6)} ${String(x.stats.p99).padStart(5)} | ${String(x.workMs).padStart(5)} ${String(x.workP95).padStart(6)} ${String(x.estFps).padStart(10)} | ${String(x.drawCalls).padStart(7)} ${String(Math.round(x.triangles / 1000)).padStart(5)}k`);
  lines.push('', '※ 平均FPSは画面のリフレッシュレート（60/120Hz など）で頭打ちになります。負荷ms は1フレームの処理（CPU＋GPU、gl.finish まで）の実時間、推定上限FPS は 1000÷負荷ms。');
  return lines.join('\n');
}
