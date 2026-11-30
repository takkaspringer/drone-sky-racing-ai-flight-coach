// =============================================================
//  AIPilot.ts — CPU ドローンの操縦
//  人間と同じスティック入力（Throttle/Pitch/Yaw/Roll）を生成し、同じ飛行物理で飛ぶ。
//  ・先読み点へ機首を向ける（Yaw）
//  ・カーブの手前で減速（Pitch）
//  ・横滑りを打ち消す（Roll）
//  ・高度を合わせる（Throttle）
//  ・個性：ライン取り、攻撃性、精度、ミスの頻度
// =============================================================
import { Vec3, clamp, wrapAngle, RNG } from '../engine/math';
import type { CoursePath } from './CoursePath';
import type { DroneEntity } from '../game/DroneEntity';
import type { World } from '../world/World';
import type { Gate } from './Gates';

export interface AIPersonality {
  name: string;
  skill: number;        // 0..1 精度
  aggression: number;   // 0..1 速度志向
  lineOffset: number;   // 好むライン（-1..1）
  mistakeRate: number;  // 1 秒あたりのミス確率
  itemSmart: number;    // アイテム使用のうまさ
}

const tv = new Vec3(), tv2 = new Vec3(), tv3 = new Vec3();

export class AIPilot {
  p: AIPersonality;
  trackIdx = 0;
  private rng: RNG;
  private wobblePhase: number;
  private mistakeT = 0;
  private mistakeDir = 0;
  speedMul = 1;
  /** 近道を使うか（各周回で再抽選） */
  useShortcut = false;
  /** 使う分岐ルートの番号 */
  branchIdx = 0;
  /** ゲートをくぐり直している最中 */
  recovering = false;
  /** 基準の速度倍率（追い上げ・手加減の調整前） */
  baseMul = 1;
  private avoidT = 0;
  private wallT = 0;
  private wallL = Infinity;
  private wallR = Infinity;
  private avoidDir = 0;
  /** 前方レイで見つけた障害物（デバッグ用） */
  lastObstacle = '';
  /** ゲート通過位置の予測ずれ（1 超で枠に当たる見込み。デバッグ用） */
  gateErr = 0;

  constructor(p: AIPersonality, seed: number) {
    this.p = p;
    this.rng = new RNG(seed);
    this.wobblePhase = this.rng.range(0, 10);
  }

  /** gateS: 次のゲートのコース上の距離, gatePos: 次のゲート中心（通過を最優先） */
  drive(d: DroneEntity, path: CoursePath, gatePos: Vec3, gateS: number, shortcut: CoursePath | null, others: DroneEntity[], world: World, dt: number, t: number, gate?: Gate) {
    const s = d.state;
    const gateNormal = gate?.normal;
    // ゲート面までの距離（正＝ゲートの手前）
    const along = gate ? -gate.side(s.pos) : Infinity;
    const approachZone = gate !== undefined && along > -0.5 && along < 45;
    const inp = d.input;
    this.trackIdx = path.track(s.pos, this.trackIdx, 30);
    const cur = path.samples[this.trackIdx];
    const speed = s.vel.len();
    const look = 7 + speed * 0.75;
    // 次のゲートを越えて先読みしない（ゲートを確実に通る）
    const distToGate = path.ahead(cur.s, gateS);
    let targetS = cur.s + Math.min(look, distToGate + 6);
    const target = path.pointAt(targetS, new Vec3());
    // ゲート直前はゲート中心へ寄せる
    if (distToGate < look + 4) target.lerpTo(gatePos, distToGate < 12 ? 1 : clamp(1 - distToGate / (look + 4), 0, 1) * 0.9);
    // 近道
    // 分岐は「分岐の出口のゲートを目指している」とき（＝入口のゲートを通過済み）だけ使う
    if (shortcut && this.useShortcut && !(approachZone && along < 30) && shortcut.samples[shortcut.samples.length - 1].p.dist(gatePos) < 8) {
      const ns = shortcut.nearest2D(s.pos.x, s.pos.z, 30);
      const st = shortcut.samples[0].p;
      if (ns.i >= 0 && ns.d < 25 && ns.i < shortcut.samples.length - 4) target.copy(shortcut.pointAt(shortcut.samples[ns.i].s + look * 0.8));
      else if (s.pos.dist(st) < look * 1.4) target.lerpTo(st, 0.5);
    }
    // 個性のライン取り（ゲート付近では中央へ）
    // ゲートをくぐり損ねたら、入口側へ回り込んでやり直す（人間と同じルール）
    const passed = path.ahead(gateS, cur.s);
    const wasRecovering = this.recovering;
    let recovering = false;
    this.recovering = false;
    if (gateNormal) {
      const side = (s.pos.x - gatePos.x) * gateNormal.x + (s.pos.y - gatePos.y) * gateNormal.y + (s.pos.z - gatePos.z) * gateNormal.z;
      const near = s.pos.dist(gatePos) < 60;
      // ゲート面の向こう側に出たのに通過判定がない ＝ くぐり損ね。入口側へ十分（8m）戻るまで回り込みを続ける
      // ゲート面のすぐ手前で開口部の外（枠の横）にいる場合も、いったん手前へ下がってやり直す
      let besideFrame = false;
      if (gate && side > -3 && side <= 0.5) {
        tv3.copy(s.pos).sub(gatePos);
        besideFrame = Math.abs(tv3.dot(gate.right)) > gate.def.w / 2 + 0.2 || Math.abs(tv3.dot(gate.up)) > gate.def.h / 2 + 0.2;
      }
      const missed = near && ((side > 0.5 && passed > -5 && passed < 150) || besideFrame || (wasRecovering && side > -8));
      if (missed) {
        if (side > -3) target.copy(gatePos).addScaled(gateNormal, -14);
        else target.copy(gatePos).addScaled(gateNormal, -10);
        recovering = true;
        this.recovering = true;
      }
    }
    // ---- ゲート進入：ゲートの軸（法線）上の少し先を追いかけ、正面から真っすぐ通す ----
    // 斜めに進入すると開口部が実質的に狭くなり、枠に当たりやすい（特に曲がり角・上り坂のゲート）。
    let gateErr = 0;
    let latCap = Infinity;
    this.gateErr = 0;
    if (gate && approachZone && !recovering) {
      const c = gate.def.pos, n = gate.normal;
      tv3.copy(s.pos).sub(c);
      const lx = tv3.dot(gate.right), ly = tv3.dot(gate.up);
      // 斜めの度合い（ゲート中心方向と法線のなす角）。大きく斜めのときは無理に軸へ寄せず、中心狙いを主にする
      const skew = Math.atan2(Math.hypot(lx, ly), Math.max(0.1, along)) * 57.3;
      const lead = clamp(Math.min(along * 0.55, 4 + speed * 0.4), 3, 18);
      const aimD = Math.max(-8, along - lead);
      tv3.copy(c).addScaled(n, -aimD);
      const wAxis = clamp((45 - along) / 18, 0, 1) * clamp(1 - (skew - 12) / 30, 0.25, 1);
      target.lerpTo(tv3, wAxis);
      // このまま進んだときのゲート面での通過位置（開口部の大きさで正規化。1 を超えると枠に当たる）
      const hw = Math.max(0.6, gate.def.w / 2 - d.collisionRadius - 0.35), hh = Math.max(0.6, gate.def.h / 2 - d.collisionRadius - 0.35);
      const vn = s.vel.dot(n);
      if (vn > 0.8) {
        const tc = along / vn;
        if (tc < 1.6) {
          const px = (lx + s.vel.dot(gate.right) * tc) / hw, py = (ly + s.vel.dot(gate.up) * tc) / hh;
          gateErr = gate.def.shape === 'ring' ? Math.hypot(px, py) : Math.max(Math.abs(px), Math.abs(py));
          // ずれる側と反対へ目標を少し寄せて修正を早める
          if (gateErr > 0.6) target.addScaled(gate.right, -clamp(px, -2, 2) * hw * 0.35).addScaled(gate.up, -clamp(py, -2, 2) * hh * 0.35);
        }
      } else if (along < 12) gateErr = 1.3;
      this.gateErr = gateErr;
      // 横方向の勢いを打ち消すのに必要な時間 → ゲートまでにその時間を確保できる前進速度に制限
      const vlat = s.vel.dot(gate.right);
      const vDesL = -Math.sign(lx) * Math.min(Math.abs(lx) / Math.max(along / Math.max(vn, 1), 0.4), Math.sqrt(2 * 4 * Math.abs(lx)));
      const tNeed = Math.abs(vlat - vDesL) / 6 + 0.3;
      latCap = Math.max(6, along / tNeed + 4);
    }
    const lineK = recovering || approachZone ? 0 : clamp(distToGate / 30, 0, 1) * this.p.lineOffset * 3;
    tv.set(cur.t.z, 0, -cur.t.x).normalize(); // 右方向（接線の右）
    // 狭い場所（洞窟・トンネル）では好みのラインをやめ、左右の壁から離れる
    this.wallT -= dt;
    if (this.wallT <= 0) {
      this.wallT = 0.05;
      this.wallR = world.raycast(s.pos, tv, 8, 'gate');
      tv2.copy(tv).scale(-1);
      this.wallL = world.raycast(s.pos, tv2, 8, 'gate');
    }
    const narrow = Math.min(this.wallL, this.wallR) < 8;
    if (narrow) target.addScaled(tv, clamp(((this.wallR === Infinity ? 8 : this.wallR) - (this.wallL === Infinity ? 8 : this.wallL)) * 0.35, -2.5, 2.5));
    else target.addScaled(tv, -lineK);
    // 他機の回避
    if (this.avoidT > 0) { this.avoidT -= dt; target.addScaled(tv, this.avoidDir * 2.5); }
    else if (distToGate > 15 && !recovering) for (const o of others) {
      if (o === d) continue;
      tv2.copy(o.state.pos).sub(s.pos);
      const dd = tv2.len();
      if (dd < 4.5 && tv2.dot(s.vel) > 0) { this.avoidT = 0.6; this.avoidDir = tv2.dot(tv) > 0 ? -1 : 1; break; }
    }
    // ミス（ふらつき）
    this.mistakeT -= dt;
    if (this.mistakeT <= 0 && this.rng.next() < this.p.mistakeRate * dt) { this.mistakeT = this.rng.range(0.6, 1.4); this.mistakeDir = this.rng.chance(0.5) ? 1 : -1; }
    const mistake = this.mistakeT > 0 ? this.mistakeDir : 0;

    // ---- 目標速度（カーブで減速） ----
    const kappa = Math.max(path.curvatureAhead(cur.s + 4, 30), path.curvatureAhead(cur.s + 14, 34) * 0.85);
    const vmax = d.spec.maxSpeed * this.speedMul * (0.86 + this.p.aggression * 0.14);
    const latAcc = 9.81 * Math.tan((d.spec.tiltMax * Math.PI) / 180) * (0.75 + this.p.skill * 0.25);
    let vT = Math.min(vmax, Math.sqrt(latAcc / Math.max(kappa, 1e-4)) * 0.95);
    if (distToGate < 12) vT = Math.min(vT, vmax * (0.8 + this.p.skill * 0.2));
    if (mistake) vT *= 0.85;
    // ゲートの通過位置がずれそうなら、ずれの大きさに応じて減速して修正の時間を作る
    // （ブレーキ距離を考えた上限：ゲートまでに安全な速度まで落とせる速さ）
    // 斜め進入：残りの距離で向きを法線方向へ曲げきれる速度まで落とす（旋回半径 R ≒ 距離 / sinθ）
    if (gate && approachZone && !recovering && speed > 6) {
      const sinT = Math.sqrt(Math.max(0, 1 - (s.vel.dot(gate.normal) / speed) ** 2));
      if (sinT > 0.17) vT = Math.min(vT, Math.sqrt(latAcc * Math.max(along, 3) / sinT) * 1.15);
    }
    vT = Math.min(vT, latCap);
    if (gateErr > 0.75) { const vSafe = 5 + 9 / gateErr; vT = Math.min(vT, Math.sqrt(vSafe * vSafe + 2 * 5 * Math.max(0, along - 3))); }
    // 狭い場所（洞窟など）は少し慎重に
    if (Math.min(this.wallL, this.wallR) < 6) vT *= 0.85;

    // ---- 機首方向 ----
    tv2.copy(target).sub(s.pos);
    const desiredYaw = Math.atan2(-tv2.x, -tv2.z);
    const yawErr = wrapAngle(desiredYaw - s.yaw);
    const wob = Math.sin(t * 1.7 + this.wobblePhase) * (1 - this.p.skill) * 0.25;
    inp.yaw = clamp(-(yawErr * 2.6) + wob * 0.3 + mistake * 0.25, -1, 1);
    // ---- 前後 ----
    const fwd = s.headingForward(tv);
    const vF = s.vel.x * fwd.x + s.vel.z * fwd.z;
    const align = Math.max(0, Math.cos(yawErr));
    inp.pitch = clamp((vT * align - vF) * 0.22 + (align > 0.6 ? 0.25 : 0), -1, 1);
    if (Math.abs(yawErr) > 1.2) inp.pitch = clamp(inp.pitch, -0.6, 0.15);
    // 横滑りを含めた実際の速さが目標を超えていれば、確実にブレーキ（機首方向の速度だけ見ると斜め進入で減速が遅れる）
    if (speed > vT + 1.5) inp.pitch = Math.min(inp.pitch, clamp((vT - speed) * 0.25, -1, 0));
    // ---- 横滑り補正 ----
    const rgt = s.headingRight(tv);
    const vR = s.vel.x * rgt.x + s.vel.z * rgt.z;
    const latErr = tv2.x * rgt.x + tv2.z * rgt.z;
    // ゲート直前は横ずれの補正を強めて、確実に中心を通す
    const latK = distToGate < 22 || recovering ? 0.1 : 0.04;
    inp.roll = clamp(-vR * 0.16 + latErr * latK + wob * 0.2 * (distToGate < 22 ? 0.3 : 1), -1, 1);
    let gateVy = NaN;
    // ---- ゲート直前（約22m）：ゲート面での横ずれがゼロになる横速度を作る ----
    // 斜め進入では機首を向けても横方向の勢いが残り、反対側の枠へ行き過ぎやすい。ゲート座標で横速度を直接制御する。
    if (gate && approachZone && !recovering && along < 22) {
      tv3.copy(s.pos).sub(gate.def.pos);
      const lx = tv3.dot(gate.right);
      const vn = Math.max(1, s.vel.dot(gate.normal));
      const tc = clamp(along / vn, 0.25, 2);
      const vDes = clamp(-lx / tc, -9, 9);
      const err = vDes - s.vel.dot(gate.right);
      const gr = gate.right.x * rgt.x + gate.right.z * rgt.z, gf = gate.right.x * fwd.x + gate.right.z * fwd.z;
      inp.roll = clamp(inp.roll * 0.4 + err * gr * 0.2, -1, 1);
      inp.pitch = clamp(inp.pitch + err * gf * 0.12, -1, 1);
      gateVy = clamp(-tv3.dot(gate.up) / tc, -7, 7) - (s.vel.dot(gate.up) - s.vel.y);
    }
    // ---- 高度 ----
    // 横風の打ち消し（風の分だけ機体を風上へ傾ける）
    world.windAt(s.pos, tv2);
    const wF = tv2.x * fwd.x + tv2.z * fwd.z, wR = tv2.x * rgt.x + tv2.z * rgt.z;
    inp.roll = clamp(inp.roll - wR * 0.07 * (0.6 + this.p.skill * 0.4), -1, 1);
    inp.pitch = clamp(inp.pitch - wF * 0.05, -1, 1);
    const yErr = target.y - s.pos.y;
    // 目標の上昇・降下速度を決めて追従（ゲート手前では強め）
    // ゲート直前はゲート面で縦ずれがゼロになる上昇速度（gateVy）を使う
    const vyDes = Number.isNaN(gateVy) ? clamp(yErr * (approachZone ? 1.4 : 1.0), -7, 7) : gateVy;
    inp.throttle = clamp((vyDes - s.vel.y) * 0.3 + yErr * 0.1, -1, 1);
    // 前方障害物（レイキャスト）→ 上昇して回避
    if (speed > 4) {
      tv2.copy(s.vel).normalize();
      let hit = world.raycast(s.pos, tv2, 8 + speed * 0.5, 'gate');
      // ゲートへ正しく進入中なら、ゲートの向こう側の障害物は無視（上昇してゲート上枠に当たるのを防ぐ）
      if (hit < Infinity && approachZone && gateErr < 0.9 && hit > along / Math.max(0.3, Math.abs(tv2.dot(gate!.normal))) + 1.5) hit = Infinity;
      this.lastObstacle = hit < Infinity ? world.lastRayHit : '';
      if (hit < Infinity) { inp.throttle = Math.max(inp.throttle, 0.8); inp.pitch = Math.min(inp.pitch, 0.1); }
    }
    // 地面・水面に近すぎる
    const floor = world.floorHeight(s.pos.x, s.pos.z);
    if (s.pos.y - floor < 2.2) inp.throttle = Math.max(inp.throttle, 0.6);
    void targetS;
  }
}

export const AI_NAMES: AIPersonality[] = [
  { name: 'ハヤテ', skill: 0.9, aggression: 0.9, lineOffset: 0.3, mistakeRate: 0.02, itemSmart: 0.9 },
  { name: 'ミライ', skill: 0.85, aggression: 0.7, lineOffset: -0.4, mistakeRate: 0.03, itemSmart: 0.8 },
  { name: 'ツバサ', skill: 0.78, aggression: 0.8, lineOffset: 0.6, mistakeRate: 0.05, itemSmart: 0.6 },
  { name: 'コハク', skill: 0.72, aggression: 0.55, lineOffset: -0.7, mistakeRate: 0.05, itemSmart: 0.7 },
  { name: 'ライト', skill: 0.66, aggression: 0.95, lineOffset: 0.1, mistakeRate: 0.08, itemSmart: 0.4 },
  { name: 'シズク', skill: 0.75, aggression: 0.45, lineOffset: -0.2, mistakeRate: 0.03, itemSmart: 0.85 },
  { name: 'ゲンキ', skill: 0.6, aggression: 0.85, lineOffset: 0.8, mistakeRate: 0.1, itemSmart: 0.3 },
  { name: 'ソラネ', skill: 0.7, aggression: 0.6, lineOffset: -0.9, mistakeRate: 0.06, itemSmart: 0.6 },
];
