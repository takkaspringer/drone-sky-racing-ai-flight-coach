// =============================================================
//  RaceStyle.ts — レース中の「うまさ」の評価（スタイルポイント）
//   ・パーフェクトゲート：ゲートの中心付近（開口部の 40% 以内）を通過
//   ・ゲートコンボ：ぶつからずに続けてゲートを通過した数
//   ・ニアミス：高速で障害物のすぐ横（0.6〜2.4m）をかすめた
//   ・クリーンラップ：1周まったくぶつからなかった
//   ・近道成功：分岐ルート（上級者向けの近道）を通り抜けた
//   ・ライバル表示：すぐ前／すぐ後ろの相手との距離
//  ポイントは結果画面でボーナスコインに変換する（50pt = 1コイン）
// =============================================================
import { Vec3 } from '../engine/math';
import type { Game } from '../game/Game';
import type { World } from '../world/World';
import type { Gate } from './Gates';
import type { CoursePath } from './CoursePath';
import { h } from '../ui/dom';

const tv = new Vec3(), dirs: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0.7, 0, 0.7], [-0.7, 0, 0.7], [0.7, 0, -0.7], [-0.7, 0, -0.7], [0, 1, 0]];

export interface RivalInfo { name: string; color: string; dist: number; ahead: boolean }

export class RaceStyle {
  points = 0;
  perfects = 0;
  gatesPassed = 0;
  combo = 0;
  maxCombo = 0;
  nearMisses = 0;
  cleanLaps = 0;
  shortcuts = 0;
  private lapImpacts = 0;
  private nmCool = 0;
  private nmT = 0;
  private lastImpactAgo = 99;
  private onBranch = -1;
  private rivalT = 0;
  /** HUD（右側の評価メッセージ・左のスコア・ライバル） */
  readonly elPops = h('div', { class: 'style-pops' });
  readonly elScore = h('div', { class: 'style-score outline-thin' }, h('small', null, 'STYLE'), h('b', null, '0'));
  readonly elRival = h('div', { class: 'rival-chip', style: 'display:none' });

  constructor(private game: Game) {}

  private pop(text: string, cls = '', pts = 0) {
    if (pts) { this.points += pts; (this.elScore.querySelector('b') as HTMLElement).textContent = String(this.points); this.elScore.classList.remove('bump'); void this.elScore.offsetWidth; this.elScore.classList.add('bump'); }
    const el = h('div', { class: `style-pop ${cls}` }, text, pts ? h('span', null, ` +${pts}`) : null);
    this.elPops.prepend(el);
    while (this.elPops.childElementCount > 3) this.elPops.lastElementChild!.remove();
    setTimeout(() => el.remove(), 1600);
  }

  /** プレイヤーがゲートを通過したとき（スタートライン通過も含む） */
  onGate(gate: Gate, prev: Vec3, pos: Vec3) {
    const g = this.game;
    // ゲート面での通過位置を補間して、開口部の大きさで正規化
    const s0 = gate.side(prev), s1 = gate.side(pos);
    const t = Math.abs(s1 - s0) > 1e-4 ? s0 / (s0 - s1) : 1;
    tv.copy(prev).lerpTo(pos, Math.max(0, Math.min(1, t))).sub(gate.def.pos);
    const x = tv.dot(gate.right) / (gate.def.w / 2), y = tv.dot(gate.up) / (gate.def.h / 2);
    const r = gate.def.shape === 'ring' ? Math.hypot(x, y) : Math.max(Math.abs(x), Math.abs(y));
    this.gatesPassed++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const perfect = r < 0.4;
    if (perfect) {
      this.perfects++;
      this.pop('PERFECT!', 'gold', 100 + Math.min(this.combo, 10) * 10);
      const p = gate.def.pos;
      g.particles.burst(p.x, p.y, p.z, 40, 12, 0.7, 0.4, [1, 0.85, 0.2]);
      g.audio.sfx('checkpoint', { vol: 0.6 });
    } else this.pop('GOOD', '', 40 + Math.min(this.combo, 10) * 5);
    if (this.combo >= 3) this.pop(`${this.combo} COMBO`, this.combo >= 10 ? 'fire' : 'combo');
    if (this.onBranch >= 0) {
      this.shortcuts++;
      this.pop('近道成功！', 'shortcut', 250);
      const p = gate.def.pos;
      g.particles.confetti(p.x, p.y + 1, p.z, 50);
      g.audio.sfx('discover', { vol: 0.7 });
      this.onBranch = -1;
    }
    return { perfect };
  }

  /** プレイヤーが何かにぶつかった */
  onImpact() {
    this.lastImpactAgo = 0;
    this.lapImpacts++;
    if (this.combo >= 3) this.pop('コンボ終了', 'broken');
    this.combo = 0;
  }

  /** 1周したとき（スタートライン通過時） */
  onLap() {
    if (this.lapImpacts === 0) { this.cleanLaps++; this.pop('クリーンラップ！', 'clean', 300); }
    this.lapImpacts = 0;
  }

  update(dt: number, pos: Vec3, vel: Vec3, world: World, branches: { path: CoursePath }[], rivals: () => RivalInfo | null) {
    this.lastImpactAgo += dt;
    this.nmCool -= dt;
    this.nmT += dt;
    // ニアミス：0.1 秒ごとに周囲 7 方向へ短いレイを飛ばす（下方向は地面すれすれの飛行で出続けるので除外）
    const speed = vel.len();
    if (this.nmT > 0.1) {
      this.nmT = 0;
      if (speed > 13 && this.nmCool <= 0 && this.lastImpactAgo > 0.6) {
        // 機体の進行方向を基準に回す
        const yaw = Math.atan2(vel.x, vel.z), c = Math.cos(yaw), s = Math.sin(yaw);
        for (const d of dirs) {
          tv.set(d[0] * c + d[2] * s, d[1], -d[0] * s + d[2] * c);
          const hit = world.raycast(pos, tv, 2.4, 'gate');
          if (hit < Infinity && hit > 0.6) {
            this.nearMisses++;
            this.nmCool = 2.2;
            this.pop('ニアミス！', 'near', 80);
            this.game.audio.sfx('whoosh', { vol: 0.5 });
            break;
          }
        }
      }
      // 近道（分岐ルート）の中ほどを通ったら、次のゲート通過で「近道成功」
      branches.forEach((b, i) => {
        const smp = b.path.samples, mid = smp[Math.floor(smp.length / 2)];
        if (mid && mid.p.dist(pos) < 9) this.onBranch = i;
      });
    }
    // ライバル表示
    this.rivalT -= dt;
    if (this.rivalT <= 0) {
      this.rivalT = 0.25;
      const r = rivals();
      if (!r) this.elRival.style.display = 'none';
      else {
        this.elRival.style.display = '';
        this.elRival.className = `rival-chip ${r.ahead ? 'ahead' : 'behind'}${!r.ahead && r.dist < 8 ? ' danger' : ''}`;
        this.elRival.replaceChildren(h('i', { style: `background:${r.color}` }), h('span', null, r.ahead ? `▲ ${r.name}` : `▼ ${r.name}`), h('b', null, `${Math.round(r.dist)}m`));
      }
    }
  }

  /** 結果画面用の内訳 */
  summary() {
    return [
      ['パーフェクトゲート', `${this.perfects} / ${this.gatesPassed}`],
      ['最大コンボ', String(this.maxCombo)],
      ['ニアミス', String(this.nearMisses)],
      ['クリーンラップ', String(this.cleanLaps)],
      ['近道成功', String(this.shortcuts)],
    ] as [string, string][];
  }
  get bonusCoins() { return Math.floor(this.points / 50); }
}

/** コースメダル（ベストラップで判定。目標ラップは courses.json の targetLap） */
export type Medal = 'gold' | 'silver' | 'bronze' | null;
export function lapMedal(lap: number, target: number[]): Medal {
  if (!isFinite(lap)) return null;
  return lap <= target[2] ? 'gold' : lap <= target[1] ? 'silver' : lap <= target[0] ? 'bronze' : null;
}
export const MEDAL_NAME: Record<'gold' | 'silver' | 'bronze', string> = { gold: 'ゴールド', silver: 'シルバー', bronze: 'ブロンズ' };
export const medalRank = (m: Medal | undefined) => (m === 'gold' ? 3 : m === 'silver' ? 2 : m === 'bronze' ? 1 : 0);
