// =============================================================
//  Progress.ts — レベル・経験値・コイン・実績・アンロック・達成率
// =============================================================
import { AI_COACH } from '../ai/aiConfig';
import achievementsData from '../../data/achievements.json';
import dronesData from '../../data/drones.json';
import type { SaveManager } from '../save/SaveManager';
import type { UI } from '../ui/UI';
import type { AudioSystem } from '../audio/AudioSystem';
import type { IconName } from '../ui/icons';

export interface Achievement { id: string; name: string; desc: string; icon: string; xp: number; title: string | null; }
export const ACHIEVEMENTS: Achievement[] = achievementsData.achievements as Achievement[];

export const xpForLevel = (lv: number) => Math.round(200 + (lv - 1) * 140 + Math.pow(lv - 1, 2) * 18);

export class Progress {
  constructor(private save: SaveManager, private ui: UI, private audio: AudioSystem) {}
  get d() { return this.save.data; }

  addXP(n: number) {
    const d = this.d;
    d.xp += Math.round(n);
    let leveled = false;
    while (d.xp >= xpForLevel(d.level)) {
      d.xp -= xpForLevel(d.level);
      d.level++;
      leveled = true;
    }
    if (leveled) {
      this.audio.sfx('levelup');
      this.ui.toast(`レベルアップ！ Lv.${d.level}`, 'star', 'ach');
      if (d.level >= 5) this.unlock('level_5');
      if (d.level >= 10) this.unlock('level_10');
      this.checkUnlocks();
    }
    this.save.saveSoon();
  }
  addCoins(n: number) {
    this.d.coins += Math.round(n);
    this.d.totalCoinsEarned += Math.max(0, Math.round(n));
    this.save.saveSoon();
  }
  has(id: string) { return !!this.d.achievements[id]; }
  unlock(id: string) {
    if (this.has(id)) return false;
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return false;
    this.d.achievements[id] = Date.now();
    if (a.title && !this.d.titles.includes(a.title)) this.d.titles.push(a.title);
    this.audio.sfx('achieve');
    this.ui.toast(`実績解除：${a.name}`, a.icon as IconName, 'ach');
    if (a.xp) this.addXP(a.xp);
    this.checkUnlocks();
    this.checkComplete();
    this.save.saveSoon();
    return true;
  }
  /** 機体・カラーの解放条件チェック */
  checkUnlocks() {
    const d = this.d;
    for (const dr of dronesData.drones) {
      if (d.unlockedDrones.includes(dr.id)) continue;
      const u = dr.unlock as { type: string; value?: number | string };
      let ok = false;
      if (u.type === 'default') ok = true;
      else if (u.type === 'level') ok = d.level >= (u.value as number);
      else if (u.type === 'achievement') ok = this.has(u.value as string);
      else if (u.type === 'explore') ok = this.exploreDoneCount() >= (u.value as number) * 0.6 || this.explorePercent() >= (u.value as number);
      // coins は購入で解放
      if (ok) {
        d.unlockedDrones.push(dr.id);
        this.ui.toast(`新しいドローン「${dr.name}」が使えるようになった！`, 'drone', 'ach');
      }
    }
    if (d.unlockedDrones.length >= 5) this.unlock('collector');
  }
  isColorUnlocked(rule: string) {
    const d = this.d;
    if (rule === 'default') return true;
    const [k, v] = rule.split(':');
    switch (k) {
      case 'level': return d.level >= +v;
      case 'treasure': return d.treasures.length >= +v;
      case 'race': return v === 'podium' ? Object.values(d.races).some((r) => (r.bestRank ?? 9) <= 3) : d.stats.wins >= +(v.replace('win', '') || 1);
      case 'quiz': return d.quizCorrect.length >= +v;
      case 'explore': return this.exploreDoneCount() >= +v;
      case 'practice': return Object.values(d.practice).filter((p) => p.clears > 0).length >= +v;
    }
    return false;
  }
  colorRuleText(rule: string) {
    const [k, v] = rule.split(':');
    switch (k) {
      case 'level': return `Lv.${v}で解放`;
      case 'treasure': return `宝箱を${v}個見つける`;
      case 'race': return v === 'podium' ? 'レースで3位以内' : `レースで${(v.replace('win', '') || 1)}回優勝`;
      case 'quiz': return `クイズを${v}問習得`;
      case 'explore': return `散策ミッションを${v}個クリア`;
      case 'practice': return `練習を${v}個クリア`;
    }
    return '';
  }
  exploreDoneCount() { return Object.values(this.d.missions).filter((m) => m.done).length; }
  explorePercent() {
    const maps = Object.values(this.d.explored);
    if (!maps.length) return 0;
    let sum = 0;
    for (const s of maps) { let n = 0; for (const c of s) if (c === '1') n++; sum += n / Math.max(1, s.length); }
    return Math.round((sum / 3) * 100);
  }

  /** 総合達成率（各モード 25%） */
  completion(totalMissions: number, totalLessons: number, totalQuiz: number, totalTreasures: number) {
    const d = this.d;
    const raceKeys = ['tropical', 'neon', 'mountain'];
    const race = raceKeys.reduce((s, k) => s + Math.min(3, Math.max(0, ...Object.entries(d.races).filter(([key]) => key.startsWith(k + ':')).map(([, r]) => r.stars || 0), 0)), 0) / 9;
    const explore = (this.exploreDoneCount() / Math.max(1, totalMissions)) * 0.8 + (d.treasures.length / Math.max(1, totalTreasures)) * 0.2;
    const practice = Object.values(d.practice).filter((p) => p.clears > 0).length / Math.max(1, totalLessons);
    const quiz = d.quizCorrect.length / Math.max(1, totalQuiz);
    const parts = { race, explore, practice, quiz };
    const total = (race + explore + practice + quiz) / 4;
    return { total: Math.min(1, total), parts };
  }
  private completeFn: (() => number) | null = null;
  setCompletionFn(fn: () => number) { this.completeFn = fn; }
  checkComplete() { if (this.completeFn && this.completeFn() >= 0.999) this.unlock('sky_complete'); }

  /** デイリーチャレンジ（日付から決定的に3つ選ぶ） */
  daily() {
    const today = new Date();
    const key = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
    if (this.d.daily.date !== key) { this.d.daily = { date: key, done: [] }; }
    const pool = [
      { id: 'race_any', text: 'レースを1回完走する', reward: 100 },
      { id: 'race_top3', text: 'レースで3位以内に入る', reward: 150 },
      { id: 'quiz_5', text: 'クイズで5問正解する', reward: 100 },
      { id: 'photo_1', text: '空撮写真を1枚撮る', reward: 80 },
      { id: 'mission_1', text: '散策ミッションを1つクリアする', reward: 120 },
      { id: 'practice_1', text: '練習を1つクリアする', reward: 100 },
      { id: 'coins_20', text: '散策でコインを20枚集める', reward: 80 },
      { id: 'nomiss_lap', text: 'レースでノーミスの周回をする', reward: 150 },
    ];
    let seed = 0; for (const c of key) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
    const picks: typeof pool = [];
    const arr = pool.slice();
    for (let i = 0; i < 3; i++) { seed = (seed * 1103515245 + 12345) >>> 0; picks.push(arr.splice(seed % arr.length, 1)[0]); }
    return picks.map((p) => ({ ...p, done: this.d.daily.done.includes(p.id) }));
  }
  dailyProgress(id: string) {
    const list = this.daily();
    const it = list.find((x) => x.id === id);
    if (!it || it.done) return;
    this.d.daily.done.push(id);
    this.addCoins(it.reward);
    this.addXP(it.reward);
    this.ui.toast(`デイリー達成：${it.text}（+${it.reward}コイン）`, 'gift', 'ach');
    let total = 1;
    try { total = Number(localStorage.getItem(AI_COACH ? 'dsrai.dailyCount' : 'dsr.dailyCount') || '0') + 1; localStorage.setItem(AI_COACH ? 'dsrai.dailyCount' : 'dsr.dailyCount', String(total)); } catch { /* 保存できない環境 */ }
    if (total >= 3) this.unlock('daily_3');
    this.save.saveSoon();
  }
}
