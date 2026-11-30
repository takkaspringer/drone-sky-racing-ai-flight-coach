// =============================================================
//  CameraRig.ts — 視点制御
//   chase  : 三人称追従（後方やや上）
//   rear   : 機体後方（近距離・低い位置）
//   fpv    : FPV（機体カメラ。初心者/標準はジンバル安定、上級はアップチルト付き固定）
//   fpvWide: 広角FPV
//   pilot  : 操縦者視点（目視）— 地上の操縦者位置から機体を見る（練習モード用）
// =============================================================
import { Camera } from '../engine/renderer';
import { Vec3, Quat, DEG, damp, lerp, clamp } from '../engine/math';
import type { DroneEntity } from './DroneEntity';
import type { World } from '../world/World';
import type { CameraMode, Settings } from '../save/settings';

const tv = new Vec3(), tv2 = new Vec3(), tq = new Quat(), tq2 = new Quat();

export class CameraRig {
  cam = new Camera();
  mode: CameraMode = 'chase';
  pilotPos = new Vec3(0, 1.6, 8);
  private chasePos = new Vec3();
  private lookPos = new Vec3();
  private shake = 0;
  private shakeT = 0;
  private initialized = false;
  /** 写真モード用の追加回転 */
  photoPitch = 0;
  photoZoom = 1;
  photoMode = false;
  /** 演出用：外部から設定する FOV 加算 */
  fovKick = 0;

  addShake(v: number) { this.shake = Math.min(1.5, this.shake + v); }
  snap() { this.initialized = false; }

  update(d: DroneEntity, s: Settings, world: World | null, dt: number) {
    const st = d.state;
    const cam = this.cam;
    let fov = s.fov;
    const speed = st.vel.len();
    const mode = this.photoMode ? 'fpv' : this.mode;
    st.headingForward(tv);
    if (mode === 'chase' || mode === 'rear') {
      const dist = mode === 'chase' ? 7.0 + speed * 0.07 : 3.6 + speed * 0.04;
      const height = mode === 'chase' ? 2.6 : 1.1;
      // 進行方向と機首方向をブレンド
      const hv = Math.hypot(st.vel.x, st.vel.z);
      const dir = tv2.set(tv.x, 0, tv.z);
      if (hv > 4 && st.vel.dot(tv) > -2) { dir.x = lerp(dir.x, st.vel.x / hv, 0.35); dir.z = lerp(dir.z, st.vel.z / hv, 0.35); dir.normalize(); }
      const want = new Vec3(st.pos.x - dir.x * dist, st.pos.y + height + Math.max(-1.5, -st.vel.y * 0.08), st.pos.z - dir.z * dist);
      // 壁めり込み防止
      if (world) {
        const to = Vec3.sub(want, st.pos); const L = to.len(); to.scale(1 / L);
        const hit = world.raycast(st.pos, to, L, 'gate');
        if (hit < L && hit >= 4.2) {
          // 後ろに物があっても 4m 以上空いていれば、高さはそのままで少し近づくだけ（真上から見下ろす画面にしない）
          want.copy(st.pos).addScaled(to, hit - 0.6);
        } else if (hit < L) {
          // すぐ後ろが壁・斜面なら、少しずつ上へ逃がす（機体がアップになりすぎない）
          let done = false, bestHit = hit, bestDir = to;
          for (const k of [0.3, 0.7, 1.5]) {
            const up = new Vec3(want.x, want.y + L * k, want.z);
            const to2 = Vec3.sub(up, st.pos); const L2 = to2.len(); to2.scale(1 / L2);
            const hit2 = world.raycast(st.pos, to2, L2, 'gate');
            if (hit2 >= L2) { want.copy(up); done = true; break; }
            if (hit2 > bestHit) { bestHit = hit2; bestDir = to2.clone(); }
          }
          if (!done) want.copy(st.pos).addScaled(bestDir, Math.max(3.2, bestHit - 0.6));
        }
        const gy = world.floorHeight(want.x, want.z) + 0.6;
        if (want.y < gy) want.y = gy;
      }
      if (!this.initialized) { this.chasePos.copy(want); this.lookPos.copy(st.pos); this.initialized = true; }
      const k = damp(mode === 'chase' ? 7 : 11, dt);
      this.chasePos.lerpTo(want, k);
      const lookAhead = tv2.copy(st.pos).addScaled(tv, 3).addScaled(st.vel, 0.08);
      lookAhead.y += 0.6;
      this.lookPos.lerpTo(lookAhead, damp(14, dt));
      cam.pos.copy(this.chasePos);
      // なめらかに追いかけた結果、カメラが地面・崖・建物の中に入ってしまわないよう最後にもう一度確かめる
      if (world) {
        const fy = world.floorHeight(cam.pos.x, cam.pos.z) + 0.45;
        if (cam.pos.y < fy) cam.pos.y = fy;
        const to = Vec3.sub(cam.pos, st.pos); const L = to.len();
        if (L > 0.5) {
          to.scale(1 / L);
          const hit = world.raycast(st.pos, to, L, 'gate');
          if (hit < L - 0.2) { cam.pos.copy(st.pos).addScaled(to, Math.max(1.6, hit - 0.5)); this.chasePos.copy(cam.pos); }
        }
      }
      cam.lookAt(this.lookPos);
      // 旋回時にわずかにバンク
      const bank = clamp(-d.input.yaw * 0.04 - st.roll * 0.15, -0.12, 0.12) * (1 - s.horizonLock);
      tq.setAxisAngle(0, 0, 1, bank);
      cam.quat.multiply(tq);
      cam.updateFromQuat();
      fov += Math.min(18, speed * 0.33);
    } else if (mode === 'fpv' || mode === 'fpvWide') {
      const expert = d.model.assist === 'expert';
      if (expert && !this.photoMode) {
        // 機体に固定（アップチルト付き）
        tq.copy(st.quat);
        tq2.setAxisAngle(1, 0, 0, s.fpvUptilt * DEG);
        tq.multiply(tq2);
        if (s.horizonLock > 0) {
          // ロールのみを弱める
          tq2.setYawPitchRoll(st.yaw, Math.asin(clamp(st.forward(tv2).y, -1, 1)) + s.fpvUptilt * DEG, 0);
          tq.slerp(tq2, s.horizonLock * 0.7);
        }
      } else {
        // ジンバル：機首方位に追従、傾きは安定化
        const pitch = this.photoMode ? this.photoPitch : -4 * DEG + clamp(st.vel.y * 0.01, -0.1, 0.1);
        tq.setYawPitchRoll(st.yaw, pitch, -st.roll * 0.15 * (1 - s.horizonLock));
      }
      cam.quat.copy(tq);
      tv2.set(0, 0.25, -0.5).applyQuat(st.quat);
      cam.pos.copy(st.pos).add(tv2);
      cam.updateFromQuat();
      fov = mode === 'fpvWide' ? Math.max(s.fov, 108) : s.fov + 6;
      if (!this.photoMode) fov += Math.min(10, speed * 0.2);
      this.initialized = false;
    } else if (mode === 'pilot') {
      cam.pos.copy(this.pilotPos);
      tv2.copy(st.pos);
      this.lookPos.lerpTo(tv2, this.initialized ? damp(10, dt) : 1);
      this.initialized = true;
      cam.lookAt(this.lookPos);
      const dist = cam.pos.dist(st.pos);
      // 遠いほどズーム（肉眼で見ている感覚）
      fov = clamp(s.fov * (14 / Math.max(14, dist)) * 1.2, 22, s.fov);
    }
    if (this.photoMode) fov = clamp(fov / this.photoZoom, 8, 110);
    // 画面揺れ
    if (this.shake > 0 && s.cameraShake > 0) {
      this.shakeT += dt * 40;
      const a = this.shake * s.cameraShake * 0.06;
      tq.setYawPitchRoll(Math.sin(this.shakeT * 1.3) * a, Math.sin(this.shakeT * 1.7 + 1) * a, Math.sin(this.shakeT) * a * 0.5);
      cam.quat.multiply(tq);
      cam.updateFromQuat();
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    // 高速時の微振動（FPV）
    if ((mode === 'fpv' || mode === 'fpvWide') && speed > 15 && s.cameraShake > 0 && !this.photoMode) {
      const a = (speed - 15) * 0.0004 * s.cameraShake;
      tq.setYawPitchRoll((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, 0);
      cam.quat.multiply(tq); cam.updateFromQuat();
    }
    this.fovKick *= Math.exp(-dt * 3);
    cam.fov = lerp(cam.fov || fov, fov + this.fovKick, damp(6, dt));
    cam.near = mode === 'fpv' || mode === 'fpvWide' ? 0.15 : 0.3;
  }

  /** タイトル等の演出用カメラ */
  cinematic(target: Vec3, t: number, radius = 14, height = 4, speed = 0.12) {
    const a = t * speed;
    this.cam.pos.set(target.x + Math.cos(a) * radius, target.y + height + Math.sin(t * 0.3) * 1.5, target.z + Math.sin(a) * radius);
    this.cam.lookAt(target);
    this.cam.fov = 55;
  }
}
