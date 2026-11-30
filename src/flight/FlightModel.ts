// =============================================================
//  FlightModel.ts — ドローン飛行物理（固定タイムステップで呼ぶ）
//
//  ■ アシストレベル
//   初心者 (beginner) : GPSポジションホールド相当。スティック=目標速度、
//                       Throttle=上昇/下降速度（離すと高度維持）。速度上限あり。
//   標準   (standard) : 姿勢安定化(Angle)+高度維持。スティック=目標傾き角。
//                       慣性あり（離しても惰性で進み、空気抵抗で減速）。
//   上級   (expert)   : 高度維持なし。Throttle=モーター推力を直接制御。
//       ├ Angle : スティック=目標傾き角、離すと自動で水平に戻る
//       └ Acro  : スティック=回転速度（deg/s）。離しても姿勢を保持（自動水平復帰なし）
//
//  ■ 座標系: 右手系 Y-up、機体前方はローカル -Z、右はローカル +X
// =============================================================
import { Vec3, Quat, DEG, clamp, wrapAngle } from '../engine/math';
import type { FlightInput } from '../input/types';
import type { AssistLevel, ExpertFlightMode } from '../save/settings';

export const GRAVITY = 9.81;

export interface DroneSpec {
  id: string;
  name: string;
  maxSpeed: number;
  accel: number;
  yawRate: number;
  climbRate: number;
  tiltMax: number;
  stability: number;
  durability: number;
  batteryEff: number;
  twr: number;
  radius: number;
  mass: number;
  windResist?: number;
  photoBonus?: number;
  [k: string]: unknown;
}

export class FlightState {
  pos = new Vec3();
  vel = new Vec3();
  quat = new Quat();
  /** Angle系モードで使う姿勢角（rad）: yaw はワールド、pitch/roll は機首方位基準 */
  yaw = 0;
  pitch = 0;
  roll = 0;
  pitchRate = 0;
  rollRate = 0;
  /** 機体ローカル角速度（Acro用, rad/s） */
  rates = new Vec3();
  /** モーター出力 0..1（音・プロペラ回転に使用） */
  motor = 0.3;
  /** 推力加速度 (m/s^2) */
  thrust = GRAVITY;
  landed = true;
  hp = 100;
  maxHp = 100;
  battery = 100;
  /** 直近の衝突強度（演出用） */
  lastImpact = 0;
  impactTimer = 0;
  /** 状態異常・アイテム効果（秒） */
  boost = 0;
  boostPower = 0;
  shield = 0;
  ghost = 0;
  stabilizer = 0;
  jammed = 0;
  /** 外部から与える一時的な加速度（ウィンドブースト等） */
  impulse = new Vec3();
  /** 運搬中の荷物の重さ（kg相当、配達ミッション） */
  payload = 0;

  forward(out = new Vec3()) { return out.set(0, 0, -1).applyQuat(this.quat); }
  up(out = new Vec3()) { return out.set(0, 1, 0).applyQuat(this.quat); }
  right(out = new Vec3()) { return out.set(1, 0, 0).applyQuat(this.quat); }
  headingForward(out = new Vec3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  headingRight(out = new Vec3()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  speed() { return this.vel.len(); }
  /** 姿勢角をクォータニオンから再計算（Acro→Angle切替時など） */
  syncAnglesFromQuat() {
    const f = this.forward(new Vec3());
    const u = this.up(new Vec3());
    if (Math.abs(f.y) < 0.98) this.yaw = Math.atan2(-f.x, -f.z);
    else this.yaw = Math.atan2(u.x * Math.sign(f.y), u.z * Math.sign(f.y));
    this.pitch = Math.asin(clamp(f.y, -1, 1));
    const hr = this.headingRight(new Vec3());
    this.roll = -Math.asin(clamp(u.dot(hr), -1, 1));
    this.pitchRate = this.rollRate = 0;
  }
  reset(pos: Vec3, yaw: number, landed = true) {
    this.pos.copy(pos); this.vel.set(0, 0, 0);
    this.yaw = yaw; this.pitch = this.roll = 0; this.pitchRate = this.rollRate = 0;
    this.rates.set(0, 0, 0);
    this.quat.setYawPitchRoll(yaw, 0, 0);
    this.landed = landed;
    this.impulse.set(0, 0, 0);
    this.boost = this.shield = this.ghost = this.stabilizer = this.jammed = 0;
    this.motor = landed ? 0.15 : 0.45;
  }
}

export interface FlightEnv {
  wind: Vec3;
  /** 地面高さ（離着陸判定用） */
  groundY: number;
}

const tmp = new Vec3(), tmp2 = new Vec3(), thrustDir = new Vec3(), fwd = new Vec3(), rgt = new Vec3();

export class FlightModel {
  assist: AssistLevel = 'beginner';
  expertMode: ExpertFlightMode = 'angle';
  /** 初心者モードの速度上限係数 */
  beginnerSpeedFactor = 0.62;
  /** 速度倍率（難易度・アイテム） */
  speedMul = 1;
  /** AI 用: 入力のブレ（手ぶれ） */

  step(s: FlightState, inp: FlightInput, spec: DroneSpec, env: FlightEnv, dt: number) {
    const assistMode = this.assist;
    const stabilizer = s.stabilizer > 0;
    const effAssist = stabilizer && assistMode === 'expert' && this.expertMode === 'acro' ? 'expertAngle' : assistMode;
    const jamMul = s.jammed > 0 ? 0.55 : 1;
    const vmax = spec.maxSpeed * this.speedMul * jamMul * (s.boost > 0 ? 1 + 0.45 * s.boostPower : 1);
    const tiltMax = spec.tiltMax * DEG;
    const yawRate = spec.yawRate * DEG;
    const stab = clamp(spec.stability + (stabilizer ? 0.4 : 0), 0, 1.4);
    const payloadMul = 1 + s.payload * 0.25;

    // ---- 着陸中 ----
    if (s.landed) {
      s.vel.set(0, 0, 0);
      s.pitch = s.roll = 0; s.rates.set(0, 0, 0);
      s.quat.setYawPitchRoll(s.yaw, 0, 0);
      const takeoff = assistMode === 'expert' ? inp.throttle > -0.1 : inp.throttle > 0.25;
      s.motor += ((assistMode === 'expert' ? (inp.throttle + 1) / 2 * 0.6 : 0.12) - s.motor) * Math.min(1, dt * 8);
      if (takeoff) { s.landed = false; s.vel.y = 1.5; }
      else { s.yaw += -inp.yaw * yawRate * 0.3 * dt * (inp.throttle > -0.5 ? 1 : 0); return; }
    }

    let thrustAcc = GRAVITY;
    const g = GRAVITY * payloadMul;

    if (effAssist === 'beginner' || effAssist === 'standard' || effAssist === 'expertAngle' || (assistMode === 'expert' && this.expertMode === 'angle')) {
      // ---------- Angle 系（姿勢角を制御） ----------
      const yr = assistMode === 'beginner' ? yawRate * 0.75 : yawRate;
      s.yaw = wrapAngle(s.yaw - inp.yaw * yr * dt);
      let pitchT: number, rollT: number;
      s.headingForward(fwd); s.headingRight(rgt);
      if (assistMode === 'beginner') {
        // 目標速度 → 必要加速度 → 傾き角
        const vlim = vmax * this.beginnerSpeedFactor;
        const vf = inp.pitch * vlim, vr = inp.roll * vlim * 0.8;
        tmp.set(fwd.x * vf + rgt.x * vr, 0, fwd.z * vf + rgt.z * vr);
        // 風に対しても位置を保持（GPS相当）
        tmp2.set(s.vel.x, 0, s.vel.z);
        const kv = 2.2 * spec.accel;
        let ax = (tmp.x - tmp2.x) * kv, az = (tmp.z - tmp2.z) * kv;
        // 指を離したときはブレーキを強めに（初心者でもピタッと止まる）
        const released = Math.abs(inp.pitch) < 0.08 && Math.abs(inp.roll) < 0.08;
        const amax = GRAVITY * Math.tan(tiltMax) * (released ? 1.55 : 1.12);
        const al = Math.hypot(ax, az);
        if (al > amax) { ax *= amax / al; az *= amax / al; }
        // 抗力分を補償
        const drag = this.dragCoef(spec, vmax * this.beginnerSpeedFactor, tiltMax);
        const vrx = s.vel.x - env.wind.x, vrz = s.vel.z - env.wind.z;
        const sp = Math.hypot(vrx, vrz);
        ax += vrx * sp * drag * 0.9; az += vrz * sp * drag * 0.9;
        const aF = ax * fwd.x + az * fwd.z, aR = ax * rgt.x + az * rgt.z;
        pitchT = -Math.atan(clamp(aF / GRAVITY, -2, 2));
        rollT = -Math.atan(clamp(aR / GRAVITY, -2, 2));
        pitchT = clamp(pitchT, -tiltMax * (released ? 1.5 : 1.12), tiltMax * (released ? 1.5 : 1.12));
        rollT = clamp(rollT, -tiltMax * (released ? 1.5 : 1.12), tiltMax * (released ? 1.5 : 1.12));
      } else {
        const tm = assistMode === 'expert' ? Math.min(tiltMax * 1.3, 60 * DEG) : tiltMax;
        pitchT = -inp.pitch * tm;
        rollT = -inp.roll * tm;
        // 標準：スティックを離すと軽く逆方向に傾けて惰性を弱める（ブレーキアシスト）。上級はなし
        if (assistMode === 'standard') {
          s.headingForward(fwd); s.headingRight(rgt);
          const vF = s.vel.x * fwd.x + s.vel.z * fwd.z, vR = s.vel.x * rgt.x + s.vel.z * rgt.z;
          if (Math.abs(inp.pitch) < 0.08) pitchT += clamp(vF * 0.035, -tm * 0.45, tm * 0.45);
          if (Math.abs(inp.roll) < 0.08) rollT += clamp(vR * 0.035, -tm * 0.45, tm * 0.45);
        }
      }
      // 2次応答（安定性が高いほど素直に、低いほどキビキビ・オーバーシュート気味）
      const wn = (assistMode === 'beginner' ? 8.5 : assistMode === 'standard' ? 11 : 13) * (0.8 + spec.accel * 0.25);
      const zeta = 0.65 + stab * 0.35;
      s.pitchRate += ((pitchT - s.pitch) * wn * wn - 2 * zeta * wn * s.pitchRate) * dt;
      s.rollRate += ((rollT - s.roll) * wn * wn - 2 * zeta * wn * s.rollRate) * dt;
      s.pitch += s.pitchRate * dt;
      s.roll += s.rollRate * dt;
      s.quat.setYawPitchRoll(s.yaw, s.pitch, s.roll);
      s.up(thrustDir);
      const cosT = Math.max(0.35, thrustDir.y);
      if (assistMode === 'expert') {
        thrustAcc = this.throttleCurve(inp.throttle, spec) * GRAVITY * spec.twr;
      } else {
        // 高度維持：Throttle = 目標上昇速度
        const climb = spec.climbRate * (assistMode === 'beginner' ? 0.85 : 1);
        const vzT = inp.throttle * climb;
        const az = g + (vzT - s.vel.y) * 4.5;
        thrustAcc = clamp(az / cosT, 0, GRAVITY * spec.twr * 1.2);
      }
    } else {
      // ---------- Acro（角速度を制御、自動水平復帰なし） ----------
      const rate = (x: number, max: number) => x * (max * 0.35 + max * 0.65 * x * x);
      const maxRate = 560 * DEG * (0.8 + spec.accel * 0.2);
      const tx = -rate(inp.pitch, maxRate), ty = -rate(inp.yaw, maxRate * 0.7), tz = -rate(inp.roll, maxRate);
      const k = Math.min(1, dt * 22);
      s.rates.x += (tx - s.rates.x) * k;
      s.rates.y += (ty - s.rates.y) * k;
      s.rates.z += (tz - s.rates.z) * k;
      s.quat.integrateBodyRates(s.rates.x, s.rates.y, s.rates.z, dt);
      s.up(thrustDir);
      thrustAcc = this.throttleCurve(inp.throttle, spec) * GRAVITY * spec.twr;
      // Angle 系状態を追従させる（切替に備える）
      const f = s.forward(tmp);
      if (Math.abs(f.y) < 0.95) s.yaw = Math.atan2(-f.x, -f.z);
    }

    // ---- 並進 ----
    const acc = tmp.copy(thrustDir).scale(thrustAcc);
    acc.y -= g;
    // 空気抵抗（相対風）
    const drag = this.dragCoef(spec, vmax, tiltMax);
    const windK = 1 - (spec.windResist ?? 0) - (stabilizer ? 0.6 : 0);
    const wx = env.wind.x * Math.max(0, windK), wy = env.wind.y * Math.max(0, windK), wz = env.wind.z * Math.max(0, windK);
    const rx = s.vel.x - wx, ry = s.vel.y - wy, rz = s.vel.z - wz;
    const rs = Math.hypot(rx, ry, rz);
    acc.x -= rx * rs * drag + rx * 0.12;
    acc.y -= ry * rs * drag * 1.6 + ry * 0.2;
    acc.z -= rz * rs * drag + rz * 0.12;
    // ブースト：前方への追加推力
    if (s.boost > 0) {
      s.forward(fwd);
      fwd.y = Math.max(-0.3, Math.min(0.3, fwd.y));
      fwd.normalize();
      // 後ろへ傾けて（ブレーキ操作）いる間は追加推力を弱める：ブースト中でもゲート前で減速できる
      const brake = inp.pitch < 0 ? 1 + inp.pitch * 0.8 : 1;
      acc.addScaled(fwd, 14 * s.boostPower * brake);
    }
    acc.add(s.impulse);
    s.impulse.scale(Math.exp(-dt * 3));
    s.vel.addScaled(acc, dt);
    // 初心者モードの速度制限
    if (assistMode === 'beginner') {
      const hs = Math.hypot(s.vel.x, s.vel.z), lim = vmax * this.beginnerSpeedFactor * (s.boost > 0 ? 1.4 : 1);
      if (hs > lim) { s.vel.x *= lim / hs; s.vel.z *= lim / hs; }
    }
    s.pos.addScaled(s.vel, dt);
    s.thrust = thrustAcc;
    // モーター出力（音・演出）
    const target = clamp(thrustAcc / (GRAVITY * spec.twr), 0.08, 1) * 0.85 + Math.min(0.15, s.vel.len() / 200);
    s.motor += (target - s.motor) * Math.min(1, dt * 10);
    // バッテリー消費（散策モードで使用）
    s.battery = Math.max(0, s.battery - (0.05 + s.motor * 0.28) * dt / spec.batteryEff);

    // ---- 地面（着地判定） ----
    const floor = env.groundY + spec.radius * 0.6;
    if (s.pos.y < floor) {
      s.pos.y = floor;
      const vy = s.vel.y;
      if (vy < 0) {
        if (vy < -7 && !s.shield) this.applyImpact(s, -vy, spec);
        s.vel.y = -vy * 0.15;
        s.vel.x *= 0.7; s.vel.z *= 0.7;
      }
      const slowEnough = Math.hypot(s.vel.x, s.vel.z) < 2.5;
      const lowThrottle = assistMode === 'expert' ? inp.throttle < -0.6 : inp.throttle < -0.3;
      if (slowEnough && lowThrottle) {
        s.landed = true;
        s.syncAnglesFromQuat();
        s.pitch = s.roll = 0;
      }
    }
    if (s.impactTimer > 0) s.impactTimer -= dt;
  }

  /** スロットル曲線: スティック中央付近がホバリングになるよう調整（-1..1 → 推力比 0..1） */
  throttleCurve(th: number, spec: DroneSpec) {
    const t01 = clamp((th + 1) / 2, 0, 1);
    const hover = 1 / spec.twr;
    return t01 < 0.5 ? (t01 / 0.5) * hover : hover + ((t01 - 0.5) / 0.5) * (1 - hover);
  }
  /** 最大傾斜時に最高速度で釣り合う抗力係数 */
  dragCoef(spec: DroneSpec, vmax: number, tiltMax: number) {
    return (GRAVITY * Math.tan(tiltMax) * 0.92) / (vmax * vmax);
  }
  applyImpact(s: FlightState, speed: number, spec: DroneSpec) {
    if (s.impactTimer > 0) return 0;
    const dmg = Math.max(0, speed - 2.5) * 5.5 * (100 / spec.durability) * (s.shield > 0 ? 0.1 : 1);
    s.hp = Math.max(0, s.hp - dmg);
    s.lastImpact = speed;
    s.impactTimer = 0.25;
    // 姿勢を乱す
    const k = Math.min(1, speed / 12) * (1.2 - spec.stability * 0.6);
    s.pitchRate += (Math.random() - 0.5) * 14 * k;
    s.rollRate += (Math.random() - 0.5) * 14 * k;
    s.rates.x += (Math.random() - 0.5) * 10 * k;
    s.rates.z += (Math.random() - 0.5) * 10 * k;
    return dmg;
  }
}
