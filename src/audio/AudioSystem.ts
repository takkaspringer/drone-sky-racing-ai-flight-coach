// =============================================================
//  AudioSystem.ts — Web Audio API によるオリジナル音響（すべて実行時合成）
//  ・BGM: 手続き型シーケンサー（曲データは本ファイル内、著作権フリーのオリジナル）
//  ・SE : シンセサイズ効果音
//  ・機体音: Throttle/モーター出力に連動するモーター音
//  ・環境音: ステージごとのノイズベース環境音
//  ブラウザの自動再生制限に対応するため、最初のユーザー操作で unlock() する
// =============================================================
import { RNG } from '../engine/math';

export type SongId = 'title' | 'race' | 'race2' | 'race3' | 'explore' | 'practice' | 'quiz' | 'quizFinal' | 'result' | 'garage' | 'none' | 'exploreTown' | 'exploreMountain';
export type AmbienceId = 'beach' | 'city' | 'mountain' | 'indoor' | 'park' | 'forest' | 'rain' | 'none';

interface Song {
  bpm: number;
  root: number;           // MIDI ノート
  scale: number[];        // 音階（半音）
  chords: number[];       // 各小節の和音（音階の度数 0-6）
  kick: string; snare: string; hat: string;
  bass: string;           // 16分: 'x'=ルート, 'o'=オクターブ, '5'=5度, '-'=休
  arp?: string;           // 16分: 'x' で和音構成音を順に
  lead?: number;          // メロディの密度 0..1
  pad?: boolean;
  seed: number;
  leadWave?: OscillatorType;
  swing?: number;
  gain?: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];

const SONGS: Record<Exclude<SongId, 'none'>, Song> = {
  title: { bpm: 118, root: 60, scale: MAJOR, chords: [0, 4, 5, 3, 0, 4, 3, 4], kick: 'x---x---x---x---', snare: '----x-------x---', hat: '--x---x---x---x-', bass: 'x--x--o-x--x--5-', arp: 'x-x-x-x-x-x-x-x-', lead: 0.55, pad: true, seed: 11, leadWave: 'triangle' },
  race: { bpm: 152, root: 57, scale: MINOR, chords: [0, 5, 2, 6, 0, 5, 3, 4], kick: 'x---x---x---x---', snare: '----x-------x--x', hat: 'xxxxxxxxxxxxxxxx', bass: 'x-xox-xox-xox-x5', arp: 'x-xxx-xxx-xxx-xx', lead: 0.7, pad: false, seed: 23, leadWave: 'square', gain: 0.9 },
  race2: { bpm: 160, root: 54, scale: DORIAN, chords: [0, 0, 6, 6, 5, 5, 4, 3], kick: 'x--xx---x--xx---', snare: '----x-------x---', hat: 'x-xxx-xxx-xxx-xx', bass: 'xx-oxx-oxx-oxx5o', arp: 'xxxxxxxxxxxxxxxx', lead: 0.6, pad: true, seed: 31, leadWave: 'sawtooth', gain: 0.85 },
  race3: { bpm: 144, root: 55, scale: MINOR, chords: [0, 3, 4, 0, 5, 3, 4, 4], kick: 'x---x--xx---x---', snare: '----x-------x-x-', hat: '--x---x---x---xx', bass: 'x-x-o-x-x-x-o-5-', arp: 'x--x--x--x--x-x-', lead: 0.75, pad: true, seed: 47, leadWave: 'triangle', gain: 0.9 },
  explore: { bpm: 88, root: 62, scale: MAJOR, chords: [0, 3, 5, 4, 0, 3, 1, 4], kick: 'x-------x-------', snare: '----------------', hat: '----x-------x---', bass: 'x-------5-------', arp: 'x---x---x---x---', lead: 0.35, pad: true, seed: 5, leadWave: 'sine', gain: 0.8 },
  // スカイタウン：街歩きの軽いシャッフル（ドリア）
  exploreTown: { bpm: 104, root: 60, scale: DORIAN, chords: [0, 3, 1, 4, 0, 3, 5, 4], kick: 'x-----x---x-----', snare: '----x-------x---', hat: 'x-xxx-xxx-xxx-xx', bass: 'x--o-x--x--o-5--', arp: '--x---x---x-x---', lead: 0.45, pad: true, seed: 41, leadWave: 'square', swing: 0.18, gain: 0.72 },
  // ミスティック・マウンテン：ゆったり 3 拍子風の素朴な旋律（短調・パッド多め）
  exploreMountain: { bpm: 76, root: 57, scale: MINOR, chords: [0, 5, 3, 4, 0, 5, 6, 4], kick: 'x-----------x---', snare: '----------------', hat: '------x-------x-', bass: 'x-------x---5---', arp: 'x--x--x--x--x--x', lead: 0.3, pad: true, seed: 53, leadWave: 'triangle', gain: 0.78 },
  practice: { bpm: 100, root: 64, scale: MAJOR, chords: [0, 5, 3, 4], kick: 'x-------x-------', snare: '----x-------x---', hat: '--x---x---x---x-', bass: 'x---x---5---x---', arp: 'x-x---x-x-x---x-', lead: 0.2, pad: true, seed: 8, leadWave: 'triangle', gain: 0.75 },
  quiz: { bpm: 96, root: 57, scale: MINOR, chords: [0, 0, 5, 4], kick: 'x-------x-------', snare: '----------------', hat: 'x-x-x-x-x-x-x-x-', bass: 'x-x-x-x-x-x-x-x-', arp: '----x-------x---', lead: 0.1, pad: true, seed: 3, leadWave: 'sine', gain: 0.8 },
  quizFinal: { bpm: 112, root: 56, scale: MINOR, chords: [0, 0, 6, 5], kick: 'x---x---x---x---', snare: '----------------', hat: 'xxxxxxxxxxxxxxxx', bass: 'xxxxxxxxxxxxxxxx', arp: 'x---x---x---x---', lead: 0.15, pad: true, seed: 4, leadWave: 'sine', gain: 0.85 },
  result: { bpm: 126, root: 62, scale: MAJOR, chords: [0, 3, 4, 0, 5, 3, 4, 4], kick: 'x---x---x---x---', snare: '----x-------x---', hat: '--x---x---x---x-', bass: 'x-xox-x-x-xox-x-', arp: 'x-x-x-x-x-x-x-x-', lead: 0.8, pad: true, seed: 17, leadWave: 'square' },
  garage: { bpm: 104, root: 58, scale: DORIAN, chords: [0, 3, 0, 4], kick: 'x-----x-x-------', snare: '----x-------x---', hat: 'x-x-x-x-x-x-x-x-', bass: 'x--x--x-x--x--5-', arp: '--x---x---x---x-', lead: 0.3, pad: true, seed: 29, leadWave: 'triangle', gain: 0.8 },
};

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioSystem {
  ctx: AudioContext | null = null;
  master!: GainNode;
  bgm!: GainNode;
  se!: GainNode;
  motorBus!: GainNode;
  ambBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private song: Song | null = null;
  private songId: SongId = 'none';
  private nextTime = 0;
  private step = 0;
  private bar = 0;
  private timer = 0;
  private melody: (number | null)[] = [];
  private motorNodes: { o1: OscillatorNode; o2: OscillatorNode; filt: BiquadFilterNode; g: GainNode; ng: GainNode; nf: BiquadFilterNode; o3?: OscillatorNode; chop?: OscillatorNode } | null = null;
  private crowd: { o: OscillatorNode; g: GainNode; pan: StereoPannerNode } | null = null;
  private amb: { nodes: AudioNode[]; g: GainNode; id: AmbienceId; timer?: number } | null = null;
  volumes = { master: 0.8, bgm: 0.6, se: 0.8, motor: 0.6, ambient: 0.6 };
  unlocked = false;
  private pendingSong: SongId = 'none';
  private pendingAmb: AmbienceId = 'none';
  musicIntensity = 1;

  unlock() {
    if (this.unlocked) { if (this.ctx?.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch { return; }
    const c = this.ctx;
    this.master = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    this.bgm = c.createGain(); this.bgm.connect(this.master);
    this.se = c.createGain(); this.se.connect(this.master);
    this.motorBus = c.createGain(); this.motorBus.connect(this.master);
    this.ambBus = c.createGain(); this.ambBus.connect(this.master);
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.unlocked = true;
    this.applyVolumes();
    if (this.pendingSong !== 'none') this.playSong(this.pendingSong);
    if (this.pendingAmb !== 'none') this.setAmbience(this.pendingAmb);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }
  setVolumes(v: Partial<AudioSystem['volumes']>) { Object.assign(this.volumes, v); this.applyVolumes(); }
  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volumes.master, t, 0.05);
    this.bgm.gain.setTargetAtTime(this.volumes.bgm * 0.5 * (this.song?.gain ?? 1), t, 0.05);
    this.se.gain.setTargetAtTime(this.volumes.se * 0.8, t, 0.05);
    this.motorBus.gain.setTargetAtTime(this.volumes.motor * 0.5, t, 0.05);
    this.ambBus.gain.setTargetAtTime(this.volumes.ambient * 0.5, t, 0.05);
  }
  suspend() { this.ctx?.suspend(); }
  resume() { this.ctx?.resume(); }

  // ---------------- BGM ----------------
  playSong(id: SongId) {
    this.pendingSong = id;
    if (!this.ctx) return;
    if (id === this.songId) return;
    this.songId = id;
    // フェードアウト → 切替
    const t = this.ctx.currentTime;
    this.bgm.gain.cancelScheduledValues(t);
    this.bgm.gain.setValueAtTime(this.bgm.gain.value, t);
    this.bgm.gain.linearRampToValueAtTime(0, t + 0.25);
    setTimeout(() => {
      if (this.songId !== id) return;
      this.song = id === 'none' ? null : SONGS[id];
      this.step = 0; this.bar = 0;
      this.nextTime = this.ctx!.currentTime + 0.05;
      if (this.song) this.genMelody(this.song);
      this.applyVolumes();
    }, 280);
  }
  get currentSong() { return this.songId; }
  private genMelody(s: Song) {
    const rng = new RNG(s.seed);
    // 2小節のモチーフを作り、変化させながら8小節分を構成
    const motif: (number | null)[] = [];
    for (let i = 0; i < 32; i++) {
      const strong = i % 4 === 0;
      if (rng.next() < (strong ? 0.85 : 0.45) * (s.lead ?? 0.5) * 1.4) motif.push(rng.int(0, 9));
      else motif.push(null);
    }
    this.melody = [];
    for (let rep = 0; rep < 4; rep++) {
      for (let i = 0; i < 32; i++) {
        const n = motif[i];
        this.melody.push(n === null ? null : rep === 3 && i >= 16 ? (n + (i % 3)) % 10 : rep === 1 ? (n + 2) % 10 : n);
      }
    }
  }
  private schedule() {
    if (!this.ctx || !this.song) return;
    const s = this.song;
    // 最終ラップ・ラストスパートではテンポを少し上げて盛り上げる
    const spb = 60 / (s.bpm * (this.musicIntensity > 1.1 ? 1 + Math.min(0.12, (this.musicIntensity - 1) * 0.3) : 1)) / 4; // 16分音符
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      const t = this.nextTime;
      const st = this.step % 16;
      const chordDeg = s.chords[this.bar % s.chords.length];
      const chord = [0, 2, 4].map((k) => s.root + s.scale[(chordDeg + k) % 7] + 12 * Math.floor((chordDeg + k) / 7));
      if (s.kick[st] === 'x') this.kick(t);
      if (s.snare[st] === 'x') this.snare(t);
      if (s.hat[st] === 'x' && this.musicIntensity > 0.3) this.hat(t, st % 4 === 2 ? 0.5 : 0.3);
      const bs = s.bass[st];
      if (bs !== '-') {
        const root = chord[0] - 24;
        this.bassNote(t, mtof(bs === 'o' ? root + 12 : bs === '5' ? root + 7 : root), spb * 1.8);
      }
      if (s.arp && s.arp[st] === 'x' && this.musicIntensity > 0.5) {
        const n = chord[(this.step >> 0) % 3] + 12 + (st >= 8 ? 12 : 0);
        this.pluck(t, mtof(n), spb * 1.5, 0.07);
      }
      if (s.pad && st === 0) this.padChord(t, chord, spb * 16);
      if (s.lead && this.melody.length) {
        const m = this.melody[(this.bar % 4) * 16 + st + (this.bar % 8 >= 4 ? 0 : 0)];
        if (m !== null && m !== undefined && this.musicIntensity > 0.6) {
          const deg = chordDeg + m;
          const note = s.root + 12 + s.scale[deg % 7] + 12 * Math.floor(deg / 7);
          this.leadNote(t, mtof(note), spb * 1.6, s.leadWave || 'triangle');
        }
      }
      this.nextTime += spb * (s.swing && st % 2 === 0 ? 1 + s.swing : s.swing && st % 2 === 1 ? 1 - s.swing : 1);
      this.step++;
      if (this.step % 16 === 0) this.bar++;
    }
  }
  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  private kick(t: number) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    this.env(g, t, 0.002, 0.9, 0.22);
    o.connect(g).connect(this.bgm); o.start(t); o.stop(t + 0.3);
  }
  private noise(t: number, dur: number, type: BiquadFilterType, freq: number, peak: number, dest: AudioNode, q = 1) {
    const c = this.ctx!, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    this.env(g, t, 0.002, peak, dur);
    n.connect(f).connect(g).connect(dest);
    n.start(t, Math.random()); n.stop(t + dur + 0.05);
    return { f, g };
  }
  private snare(t: number) {
    this.noise(t, 0.16, 'highpass', 1500, 0.45, this.bgm);
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    this.env(g, t, 0.002, 0.25, 0.1); o.connect(g).connect(this.bgm); o.start(t); o.stop(t + 0.15);
  }
  private hat(t: number, v: number) { this.noise(t, 0.04, 'highpass', 7500, v * 0.35, this.bgm); }
  private bassNote(t: number, f: number, d: number) {
    const c = this.ctx!, o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = f;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(900, t); fl.frequency.exponentialRampToValueAtTime(180, t + d);
    this.env(g, t, 0.005, 0.32, d);
    o.connect(fl).connect(g).connect(this.bgm); o.start(t); o.stop(t + d + 0.05);
  }
  private pluck(t: number, f: number, d: number, v: number) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.value = f;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(3200, t); fl.frequency.exponentialRampToValueAtTime(600, t + d);
    this.env(g, t, 0.003, v, d);
    o.connect(fl).connect(g).connect(this.bgm); o.start(t); o.stop(t + d + 0.05);
  }
  private leadNote(t: number, f: number, d: number, wave: OscillatorType) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    o.type = wave; o.frequency.value = f;
    lfo.frequency.value = 5.5; lg.gain.value = f * 0.006; lfo.connect(lg).connect(o.frequency);
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = wave === 'sine' ? 6000 : 2600;
    this.env(g, t, 0.01, wave === 'square' || wave === 'sawtooth' ? 0.07 : 0.14, d);
    o.connect(fl).connect(g).connect(this.bgm); o.start(t); o.stop(t + d + 0.05); lfo.start(t); lfo.stop(t + d + 0.05);
  }
  private padChord(t: number, chord: number[], d: number) {
    const c = this.ctx!;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.045, t + d * 0.25);
    g.gain.linearRampToValueAtTime(0.0001, t + d);
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1400;
    fl.connect(g).connect(this.bgm);
    for (const n of chord) for (const det of [-6, 6]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = det;
      o.connect(fl); o.start(t); o.stop(t + d + 0.05);
    }
  }

  // ---------------- 効果音 ----------------
  private tone(f0: number, f1: number, dur: number, type: OscillatorType = 'sine', vol = 0.3, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, 0.004, vol, dur);
    o.connect(g).connect(this.se); o.start(t); o.stop(t + dur + 0.05);
  }
  sfx(name: string, opt: { vol?: number; pitch?: number } = {}) {
    if (!this.ctx) return;
    const v = opt.vol ?? 1, p = opt.pitch ?? 1, now = this.ctx.currentTime;
    switch (name) {
      case 'click': this.tone(900 * p, 1200 * p, 0.05, 'triangle', 0.18 * v); break;
      case 'hover': this.tone(1400 * p, 1500 * p, 0.03, 'sine', 0.06 * v); break;
      case 'select': this.tone(660 * p, 660 * p, 0.07, 'triangle', 0.2 * v); this.tone(990 * p, 990 * p, 0.1, 'triangle', 0.2 * v, 0.06); break;
      case 'back': this.tone(700 * p, 420 * p, 0.1, 'triangle', 0.18 * v); break;
      case 'error': this.tone(220, 180, 0.18, 'square', 0.12 * v); break;
      case 'count': this.tone(660, 660, 0.18, 'square', 0.2 * v); break;
      case 'go': this.tone(1320, 1320, 0.45, 'square', 0.22 * v); this.tone(1980, 1980, 0.4, 'triangle', 0.12 * v); break;
      case 'gate': this.noise(now, 0.18, 'bandpass', 2400, 0.08 * v, this.se, 1.5); [0, 4, 7, 12].forEach((s, i) => this.tone(880 * Math.pow(2, s / 12) * p, 880 * Math.pow(2, s / 12) * p, 0.12, 'triangle', 0.14 * v, i * 0.035)); break;
      case 'lap': [0, 7, 12, 16].forEach((s, i) => this.tone(660 * Math.pow(2, s / 12), 660 * Math.pow(2, s / 12), 0.18, 'square', 0.12 * v, i * 0.07)); break;
      case 'finalLap': [0, 3, 7, 12, 15, 19].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 523 * Math.pow(2, s / 12), 0.16, 'square', 0.12 * v, i * 0.06)); break;
      case 'itemBox': this.tone(500, 1500, 0.25, 'triangle', 0.18 * v); this.noise(now, 0.2, 'highpass', 6000, 0.15 * v, this.se); break;
      case 'roulette': this.tone(1200 + Math.random() * 400, 1200, 0.03, 'square', 0.06 * v); break;
      case 'itemGet': [0, 5, 9].forEach((s, i) => this.tone(1046 * Math.pow(2, s / 12), 1046 * Math.pow(2, s / 12), 0.12, 'triangle', 0.15 * v, i * 0.05)); break;
      case 'boost': { const n = this.noise(now, 0.7, 'bandpass', 600, 0.35 * v, this.se, 2); n.f.frequency.exponentialRampToValueAtTime(4000, now + 0.6); this.tone(200, 900, 0.5, 'sawtooth', 0.08 * v); break; }
      case 'shield': this.tone(400, 1200, 0.4, 'sine', 0.2 * v); this.tone(600, 1800, 0.4, 'sine', 0.12 * v, 0.05); break;
      case 'ghost': this.tone(900, 300, 0.6, 'sine', 0.15 * v); this.tone(905, 302, 0.6, 'sine', 0.15 * v); break;
      case 'jam': { this.tone(120, 60, 0.5, 'sawtooth', 0.2 * v); const n = this.noise(now, 0.5, 'bandpass', 300, 0.3 * v, this.se, 4); n.f.frequency.exponentialRampToValueAtTime(2000, now + 0.4); break; }
      case 'jammed': this.tone(300, 150, 0.4, 'square', 0.12 * v); break;
      case 'heal': [0, 4, 7, 11, 14].forEach((s, i) => this.tone(784 * Math.pow(2, s / 12), 784 * Math.pow(2, s / 12), 0.15, 'sine', 0.13 * v, i * 0.05)); break;
      case 'stabilize': this.tone(300, 600, 0.3, 'triangle', 0.15 * v); this.tone(450, 900, 0.3, 'triangle', 0.1 * v, 0.1); break;
      case 'wind': { const n = this.noise(now, 0.9, 'bandpass', 400, 0.4 * v, this.se, 1.5); n.f.frequency.exponentialRampToValueAtTime(2400, now + 0.5); break; }
      case 'hit': this.tone(160, 60, 0.18, 'sine', 0.5 * v); this.noise(now, 0.12, 'lowpass', 1800, 0.35 * v, this.se); break;
      case 'scrape': this.noise(now, 0.15, 'bandpass', 2500, 0.15 * v, this.se, 3); break;
      case 'splash': this.noise(now, 0.5, 'lowpass', 2500, 0.45 * v, this.se); this.tone(300, 80, 0.3, 'sine', 0.2 * v); break;
      case 'crash': this.noise(now, 0.6, 'lowpass', 1200, 0.6 * v, this.se); this.tone(120, 40, 0.5, 'sawtooth', 0.25 * v); break;
      case 'coin': this.tone(1318, 1318, 0.07, 'square', 0.12 * v); this.tone(1760, 1760, 0.18, 'square', 0.12 * v, 0.07); break;
      case 'treasure': [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 523 * Math.pow(2, s / 12), 0.22, 'triangle', 0.15 * v, i * 0.07)); break;
      case 'shutter': this.noise(now, 0.05, 'highpass', 3000, 0.4 * v, this.se); this.noise(now + 0.07, 0.06, 'highpass', 2000, 0.3 * v, this.se); this.tone(2000, 2000, 0.02, 'square', 0.1 * v); break;
      case 'mission': [0, 4, 7, 12].forEach((s, i) => this.tone(659 * Math.pow(2, s / 12), 659 * Math.pow(2, s / 12), 0.25, 'square', 0.12 * v, i * 0.1)); this.tone(1318, 1318, 0.6, 'triangle', 0.15 * v, 0.4); break;
      case 'fail': [0, -3, -6].forEach((s, i) => this.tone(440 * Math.pow(2, s / 12), 440 * Math.pow(2, s / 12), 0.25, 'triangle', 0.15 * v, i * 0.15)); break;
      case 'correct': this.tone(880, 880, 0.15, 'sine', 0.25 * v); this.tone(1318, 1318, 0.4, 'sine', 0.25 * v, 0.12); this.tone(1760, 1760, 0.5, 'triangle', 0.1 * v, 0.12); break;
      case 'wrong': this.tone(180, 170, 0.5, 'sawtooth', 0.18 * v); this.tone(190, 175, 0.5, 'square', 0.1 * v); break;
      case 'drumroll': for (let i = 0; i < 24; i++) this.noise(now + i * 0.06, 0.05, 'bandpass', 1200, 0.12 + i * 0.008, this.se, 1); break;
      case 'reveal': this.tone(523, 523, 0.1, 'square', 0.15 * v); this.tone(784, 784, 0.4, 'square', 0.15 * v, 0.1); break;
      case 'goal': [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 523 * Math.pow(2, s / 12), i === 8 ? 0.8 : 0.16, 'square', 0.13 * v, i * 0.09)); break;
      case 'fanfare': [[0, 0.18], [0, 0.09], [0, 0.09], [4, 0.36], [2, 0.18], [4, 0.18], [7, 0.8]].reduce((tt, [s, d]) => { this.tone(523 * Math.pow(2, s / 12), 523 * Math.pow(2, s / 12), d * 1.2, 'square', 0.14 * v, tt); this.tone(261 * Math.pow(2, s / 12), 261 * Math.pow(2, s / 12), d * 1.2, 'triangle', 0.14 * v, tt); return tt + d; }, 0); break;
      case 'achieve': [0, 7, 12, 19].forEach((s, i) => this.tone(1046 * Math.pow(2, s / 12), 1046 * Math.pow(2, s / 12), 0.3, 'sine', 0.13 * v, i * 0.06)); break;
      case 'warn': this.tone(880, 880, 0.12, 'square', 0.12 * v); this.tone(880, 880, 0.12, 'square', 0.12 * v, 0.2); break;
      case 'beep': this.tone(1000, 1000, 0.08, 'sine', 0.15 * v); break;
      case 'land': this.tone(200, 120, 0.15, 'sine', 0.25 * v); break;
      case 'checkpoint': this.tone(1046, 1046, 0.08, 'triangle', 0.15 * v); this.tone(1568, 1568, 0.15, 'triangle', 0.15 * v, 0.06); break;
      case 'pickup': this.tone(600, 900, 0.15, 'triangle', 0.2 * v); break;
      case 'deliver': [0, 4, 7].forEach((s, i) => this.tone(784 * Math.pow(2, s / 12), 784 * Math.pow(2, s / 12), 0.15, 'triangle', 0.15 * v, i * 0.06)); break;
      case 'whoosh': { const n = this.noise(now, 0.4, 'bandpass', 800, 0.25 * v, this.se, 1); n.f.frequency.exponentialRampToValueAtTime(2500, now + 0.3); break; }
      case 'tick': this.tone(1800, 1800, 0.03, 'square', 0.08 * v); break;
      case 'overtake': { // 追い抜き：上昇する明るい2音＋風切り
        [0, 7].forEach((st, i) => this.tone(880 * Math.pow(2, st / 12), 880 * Math.pow(2, st / 12), 0.12, 'square', 0.12 * v, i * 0.07));
        const n = this.noise(now, 0.25, 'bandpass', 1200, 0.12 * v, this.se, 2); n.f.frequency.exponentialRampToValueAtTime(3200, now + 0.2); break;
      }
      case 'overtaken': [0, -5].forEach((st, i) => this.tone(520 * Math.pow(2, st / 12), 520 * Math.pow(2, st / 12), 0.12, 'triangle', 0.1 * v, i * 0.08)); break;
      case 'spurt': [0, 3, 7, 10, 12].forEach((st, i) => this.tone(587 * Math.pow(2, st / 12), 587 * Math.pow(2, st / 12), 0.1, 'sawtooth', 0.09 * v, i * 0.05)); break;
      case 'discover': [0, 4, 7, 11, 14].forEach((st, i) => this.tone(523 * Math.pow(2, st / 12), 523 * Math.pow(2, st / 12), 0.5 - i * 0.05, 'sine', 0.13 * v, i * 0.11)); break;
      case 'crystal': [0, 7, 12, 19, 24].forEach((st, i) => this.tone(1046 * Math.pow(2, st / 12), 1046 * Math.pow(2, st / 12) * 1.01, 0.35, 'sine', 0.1 * v, i * 0.045)); break;
      case 'levelup': [0, 4, 7, 12, 16].forEach((s, i) => this.tone(659 * Math.pow(2, s / 12), 659 * Math.pow(2, s / 12), 0.2, 'triangle', 0.16 * v, i * 0.08)); break;
    }
  }

  // ---------------- 機体音 ----------------
  startMotor() {
    if (!this.ctx || this.motorNodes) return;
    const c = this.ctx;
    const o1 = c.createOscillator(), o2 = c.createOscillator(), filt = c.createBiquadFilter(), g = c.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; o2.detune.value = 14;
    filt.type = 'lowpass'; filt.frequency.value = 900; filt.Q.value = 2;
    g.gain.value = 0;
    o1.connect(filt); o2.connect(filt); filt.connect(g).connect(this.motorBus);
    const n = c.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1200; nf.Q.value = 0.8;
    const ng = c.createGain(); ng.gain.value = 0;
    n.connect(nf).connect(ng).connect(this.motorBus);
    // プロペラが空気を切る「ブーン」といううなり（回転数に比例したゆらぎ）
    const chop = c.createOscillator(), chopG = c.createGain(), am = c.createGain();
    chop.type = 'sine'; chop.frequency.value = 40; chopG.gain.value = 0.35; am.gain.value = 0.65;
    chop.connect(chopG).connect(am.gain);
    filt.disconnect(); filt.connect(am).connect(g);
    const o3 = c.createOscillator(); o3.type = 'triangle'; o3.detune.value = -9;
    const g3 = c.createGain(); g3.gain.value = 0.5; o3.connect(g3).connect(filt);
    o1.start(); o2.start(); o3.start(); chop.start(); n.start();
    this.motorNodes = { o1, o2, filt, g, ng, nf, o3, chop };
    // ライバルの羽音
    const co = c.createOscillator(), cg = c.createGain(), pan = c.createStereoPanner();
    co.type = 'sawtooth'; co.frequency.value = 180; cg.gain.value = 0;
    const cf = c.createBiquadFilter(); cf.type = 'lowpass'; cf.frequency.value = 700;
    co.connect(cf).connect(cg).connect(pan).connect(this.motorBus); co.start();
    this.crowd = { o: co, g: cg, pan };
  }
  /** motor: 0..1 / speed: m/s */
  updateMotor(motor: number, speed: number, boost: boolean) {
    if (!this.motorNodes || !this.ctx) return;
    const t = this.ctx.currentTime, m = this.motorNodes;
    const f = 95 + motor * 260 + (boost ? 60 : 0);
    m.o1.frequency.setTargetAtTime(f, t, 0.05);
    m.o2.frequency.setTargetAtTime(f * 2.01, t, 0.05);
    if (m.o3) m.o3.frequency.setTargetAtTime(f * 1.5, t, 0.05);
    if (m.chop) m.chop.frequency.setTargetAtTime(18 + motor * 48, t, 0.08);
    m.filt.frequency.setTargetAtTime(500 + motor * 2200, t, 0.05);
    m.g.gain.setTargetAtTime(0.05 + motor * 0.18, t, 0.05);
    m.ng.gain.setTargetAtTime(Math.min(0.25, 0.03 + speed * 0.006), t, 0.1);
    m.nf.frequency.setTargetAtTime(800 + speed * 40, t, 0.1);
  }
  /** 最も近いライバル機の距離と左右位置 */
  updateRivals(dist: number, pan: number) {
    if (!this.crowd || !this.ctx) return;
    const t = this.ctx.currentTime;
    const v = dist < 40 ? (1 - dist / 40) * 0.12 : 0;
    this.crowd.g.gain.setTargetAtTime(v, t, 0.1);
    this.crowd.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.1);
    this.crowd.o.frequency.setTargetAtTime(170 + Math.random() * 30, t, 0.2);
  }
  stopMotor() {
    if (!this.motorNodes || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.motorNodes.g.gain.setTargetAtTime(0, t, 0.05);
    this.motorNodes.ng.gain.setTargetAtTime(0, t, 0.05);
    const nodes = this.motorNodes, crowd = this.crowd;
    if (crowd) crowd.g.gain.setTargetAtTime(0, t, 0.05);
    setTimeout(() => {
      try { nodes.o1.stop(); nodes.o2.stop(); nodes.o3?.stop(); nodes.chop?.stop(); crowd?.o.stop(); } catch { /* noop */ }
    }, 300);
    this.motorNodes = null; this.crowd = null;
  }

  // ---------------- 環境音 ----------------
  setAmbience(id: AmbienceId) {
    this.pendingAmb = id;
    if (!this.ctx) return;
    if (this.amb?.id === id) return;
    if (this.amb) {
      const old = this.amb;
      old.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
      clearInterval(old.timer);
      setTimeout(() => old.nodes.forEach((n) => { try { (n as AudioScheduledSourceNode).stop?.(); } catch { /* noop */ } }), 1500);
      this.amb = null;
    }
    if (id === 'none') return;
    const c = this.ctx, g = c.createGain();
    g.gain.value = 0; g.connect(this.ambBus);
    g.gain.setTargetAtTime(1, c.currentTime, 0.8);
    const nodes: AudioNode[] = [];
    const noiseLoop = (type: BiquadFilterType, freq: number, vol: number, lfoRate = 0, lfoDepth = 0) => {
      const n = c.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const ng = c.createGain(); ng.gain.value = vol;
      n.connect(f).connect(ng).connect(g); n.start();
      nodes.push(n);
      if (lfoRate) {
        const l = c.createOscillator(), lg = c.createGain();
        l.frequency.value = lfoRate; lg.gain.value = lfoDepth;
        l.connect(lg).connect(ng.gain); l.start(); nodes.push(l);
      }
    };
    let timer: number | undefined;
    const chirp = () => {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const base = 2500 + Math.random() * 2000;
      for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
        const o = c.createOscillator(), og = c.createGain();
        o.frequency.setValueAtTime(base, t + i * 0.12);
        o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), t + i * 0.12 + 0.08);
        og.gain.setValueAtTime(0.0001, t + i * 0.12);
        og.gain.exponentialRampToValueAtTime(0.05, t + i * 0.12 + 0.01);
        og.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.1);
        o.connect(og).connect(g); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.12);
      }
    };
    switch (id) {
      case 'beach': noiseLoop('lowpass', 600, 0.5, 0.12, 0.35); noiseLoop('highpass', 3000, 0.04, 0.2, 0.03); timer = window.setInterval(() => Math.random() < 0.3 && chirp(), 2500); break;
      case 'city': noiseLoop('lowpass', 220, 0.6); noiseLoop('bandpass', 1200, 0.05, 0.05, 0.03); break;
      case 'mountain': noiseLoop('bandpass', 500, 0.35, 0.08, 0.3); noiseLoop('bandpass', 1500, 0.08, 0.13, 0.06); break;
      case 'indoor': noiseLoop('lowpass', 150, 0.15); break;
      case 'park': noiseLoop('lowpass', 400, 0.12, 0.1, 0.05); timer = window.setInterval(() => Math.random() < 0.6 && chirp(), 1600); break;
      case 'forest': noiseLoop('bandpass', 700, 0.15, 0.07, 0.1); timer = window.setInterval(() => Math.random() < 0.7 && chirp(), 1200); break;
      case 'rain': noiseLoop('highpass', 1800, 0.22, 0.3, 0.05); noiseLoop('lowpass', 500, 0.25, 0.1, 0.08); break;
    }
    this.amb = { nodes, g, id, timer };
  }
}
