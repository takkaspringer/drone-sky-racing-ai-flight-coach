// =============================================================
//  SaveManager.ts — セーブデータ（LocalStorage）
//  ・バージョン管理とマイグレーション
//  ・チェックサムによる破損検出と自動バックアップからの復旧
//  ・JSON エクスポート / インポート
// =============================================================
import { Settings, defaultSettings } from './settings';

export const SAVE_VERSION = 4;
import { AI_COACH } from '../ai/aiConfig';
// AI Flight Coach（ハッカソン版）は体験版とセーブデータを混在させないよう別のキーを使う
const KEY = AI_COACH ? 'dsrai.save' : 'dsr.save';
const BACKUP_KEY = AI_COACH ? 'dsrai.save.backup' : 'dsr.save.backup';

export interface RaceRecord { bestTotal?: number; bestLap?: number; bestRank?: number; stars?: number; wins?: number; plays?: number; ghost?: string; medal?: 'gold' | 'silver' | 'bronze' | null }
export interface PracticeRecord { score: number; grade: string; stars: number; clears: number; best?: Record<string, number> }

export interface SaveData {
  version: number;
  createdAt: number;
  updatedAt: number;
  playerName: string;
  firstRunDone: boolean;
  settings: Settings;
  level: number;
  xp: number;
  coins: number;
  totalCoinsEarned: number;
  selectedDrone: string;
  unlockedDrones: string[];
  /** 機体ごとの見た目設定 */
  looks: Record<string, { color?: string; glow?: string; decal?: string; prop?: string }>;
  unlockedColors: string[];
  races: Record<string, RaceRecord>;            // key: course:format:difficulty
  grandPrix: Record<string, number>;           // difficulty → 最高順位(1..)
  achievements: Record<string, number>;        // id → 達成時刻
  titles: string[];
  selectedTitle: string;
  missions: Record<string, { done: boolean; best?: number; stars?: number }>;
  treasures: string[];
  explored: Record<string, string>;            // map → 探索セルのビット列(base64)
  hiddenFound: string[];
  photos: { id: string; map: string; time: number; score: number; subject?: string; thumb: string; tod?: string; where?: string; alt?: number; award?: string }[];
  /** 名所図鑑（key = map:poiId）。発見した名所の名前と、いちばんよく撮れた写真 */
  landmarks: Record<string, { name: string; found: number; best?: number; photoId?: string }>;
  /** マップごとの名所の総数（図鑑の「？？？」表示用） */
  poiTotals: Record<string, number>;
  practice: Record<string, PracticeRecord>;
  weakSkills: Record<string, number>;
  quizCorrect: string[];
  quizWrong: Record<string, number>;
  quizStats: { answered: number; correct: number; plays: number; bestStreak: number };
  stats: { flightTime: number; distance: number; crashes: number; races: number; wins: number; photos: number; takeoffs: number; mode1Time: number; mode2Time: number; fpvTime: number; hoverBest: number };
  daily: { date: string; done: string[] };
  /** 散策で名前を発見した場所（map:id） */
  discovered: string[];
  /** 地図に出ない隠しアイテム「スカイクリスタル」（map:index） */
  crystals: string[];
}

export function newSave(): SaveData {
  const now = Date.now();
  return {
    version: SAVE_VERSION, createdAt: now, updatedAt: now,
    playerName: 'パイロット', firstRunDone: false,
    settings: defaultSettings(),
    level: 1, xp: 0, coins: 0, totalCoinsEarned: 0,
    selectedDrone: 'sora', unlockedDrones: ['sora', 'pico'], looks: {}, unlockedColors: [],
    races: {}, grandPrix: {}, achievements: {}, titles: ['ルーキーパイロット'], selectedTitle: 'ルーキーパイロット',
    missions: {}, treasures: [], explored: {}, hiddenFound: [], photos: [], landmarks: {}, poiTotals: {},
    practice: {}, weakSkills: {},
    quizCorrect: [], quizWrong: {}, quizStats: { answered: 0, correct: 0, plays: 0, bestStreak: 0 },
    stats: { flightTime: 0, distance: 0, crashes: 0, races: 0, wins: 0, photos: 0, takeoffs: 0, mode1Time: 0, mode2Time: 0, fpvTime: 0, hoverBest: 0 },
    daily: { date: '', done: [] },
    discovered: [],
    crystals: [],
  };
}

function checksum(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

/** 古いバージョンのデータを最新形式へ */
export function migrate(d: Partial<SaveData> & { version?: number }): SaveData {
  const base = newSave();
  const v = d.version ?? 1;
  // v1 → v2: 写真アルバム・デイリー追加 / v2 → v3: 機体ごとの見た目設定
  const merged: SaveData = { ...base, ...d, version: SAVE_VERSION } as SaveData;
  merged.settings = { ...base.settings, ...(d.settings || {}) };
  merged.settings.gamepad = { ...base.settings.gamepad, ...(d.settings?.gamepad || {}) };
  merged.stats = { ...base.stats, ...(d.stats || {}) };
  merged.quizStats = { ...base.quizStats, ...(d.quizStats || {}) };
  if (v < 2) { merged.photos = merged.photos || []; merged.daily = base.daily; }
  if (v < 3) { merged.looks = merged.looks || {}; }
  if (v < 4) { merged.discovered = merged.discovered || []; merged.crystals = merged.crystals || []; }
  for (const k of Object.keys(base) as (keyof SaveData)[]) {
    if (merged[k] === undefined || merged[k] === null) (merged as unknown as Record<string, unknown>)[k] = base[k];
  }
  return merged;
}

export class SaveManager {
  data: SaveData;
  storageOk = true;
  recovered = false;
  private timer = 0;
  private photoStore = new Map<string, string>();

  constructor() {
    this.data = this.load();
  }
  private readKey(k: string): SaveData | null {
    try {
      const raw = localStorage.getItem(k);
      if (!raw) return null;
      const wrap = JSON.parse(raw) as { sum: string; body: string };
      if (!wrap.body || checksum(wrap.body) !== wrap.sum) throw new Error('checksum');
      return migrate(JSON.parse(wrap.body));
    } catch (e) {
      console.warn('[save] 読み込み失敗', k, e);
      return null;
    }
  }
  load(): SaveData {
    try { localStorage.setItem('dsr.test', '1'); localStorage.removeItem('dsr.test'); }
    catch { this.storageOk = false; return newSave(); }
    const main = this.readKey(KEY);
    if (main) return main;
    // 本体が壊れている場合はバックアップから復旧
    if (localStorage.getItem(KEY)) {
      const bk = this.readKey(BACKUP_KEY);
      if (bk) { this.recovered = true; return bk; }
    }
    return newSave();
  }
  /** 即時保存 */
  save(): boolean {
    if (!this.storageOk) return false;
    this.data.updatedAt = Date.now();
    const body = JSON.stringify(this.data);
    const wrap = JSON.stringify({ sum: checksum(body), body });
    try {
      const prev = localStorage.getItem(KEY);
      if (prev) localStorage.setItem(BACKUP_KEY, prev);
      localStorage.setItem(KEY, wrap);
      return true;
    } catch (e) {
      console.warn('[save] 保存失敗（容量不足の可能性）', e);
      // 写真のサムネイルを減らして再試行
      if (this.data.photos.length > 12) { this.data.photos = this.data.photos.slice(-12); return this.save(); }
      return false;
    }
  }
  /** 短時間の連続保存をまとめる */
  saveSoon() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.save(), 400);
  }
  exportJSON(): string {
    return JSON.stringify({ app: 'drone-sky-racing', exportedAt: new Date().toISOString(), data: this.data }, null, 1);
  }
  importJSON(text: string): { ok: boolean; error?: string } {
    try {
      const obj = JSON.parse(text);
      const d = obj.data ?? obj;
      if (typeof d !== 'object' || !d.settings) return { ok: false, error: 'このファイルはセーブデータではありません' };
      this.data = migrate(d);
      this.save();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: 'ファイルを読み込めませんでした' };
    }
  }
  reset() {
    const keepSettings = this.data.settings;
    this.data = newSave();
    this.data.settings = keepSettings;
    this.save();
  }
  /** 写真本体（大きな画像）は IndexedDB に保存 */
  async putPhoto(id: string, dataUrl: string) {
    this.photoStore.set(id, dataUrl);
    try {
      const db = await openDB();
      await new Promise<void>((res, rej) => {
        const tx = db.transaction('photos', 'readwrite');
        tx.objectStore('photos').put(dataUrl, id);
        tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
      });
    } catch (e) { console.warn('[save] 写真保存失敗', e); }
  }
  async getPhoto(id: string): Promise<string | null> {
    if (this.photoStore.has(id)) return this.photoStore.get(id)!;
    try {
      const db = await openDB();
      return await new Promise((res) => {
        const tx = db.transaction('photos', 'readonly');
        const rq = tx.objectStore('photos').get(id);
        rq.onsuccess = () => res((rq.result as string) || null); rq.onerror = () => res(null);
      });
    } catch { return null; }
  }
  async deletePhoto(id: string) {
    this.photoStore.delete(id);
    this.data.photos = this.data.photos.filter((p) => p.id !== id);
    this.save();
    try {
      const db = await openDB();
      db.transaction('photos', 'readwrite').objectStore('photos').delete(id);
    } catch { /* noop */ }
  }
}

let dbp: Promise<IDBDatabase> | null = null;
function openDB(): Promise<IDBDatabase> {
  if (!dbp) dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) { rej(new Error('no idb')); return; }
    const rq = indexedDB.open(AI_COACH ? 'dsrai-photos' : 'dsr-photos', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('photos');
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  return dbp;
}
