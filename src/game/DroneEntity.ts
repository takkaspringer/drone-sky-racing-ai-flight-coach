// =============================================================
//  DroneEntity.ts — 機体（飛行状態＋見た目＋演出）
// =============================================================
import { FlightModel, FlightState, DroneSpec } from '../flight/FlightModel';
import { FlightInput, emptyInput } from '../input/types';
import { Renderer, GPUMesh } from '../engine/renderer';
import { Vec3, Quat, mat4, hexToRgb } from '../engine/math';
import { buildDrone, buildPropeller, buildPropDisc, DroneLook, DroneVisual } from '../world/DroneModels';
import { MeshBuilder } from '../engine/geometry';
import type { World } from '../world/World';
import type { Particles } from '../engine/particles';

let sharedProp: GPUMesh | null = null, sharedDisc: GPUMesh | null = null, sharedShield: GPUMesh | null = null, sharedShadow: GPUMesh | null = null;
let sharedOwner: Renderer | null = null;
function shared(r: Renderer) {
  if (sharedOwner !== r) {
    sharedProp = r.createMesh(buildPropeller());
    sharedDisc = r.createMesh(buildPropDisc());
    const sb = new MeshBuilder(); sb.color('#7fe7ff', 0.6).sphere(1, 14, 10); sharedShield = r.createMesh(sb.build());
    const db = new MeshBuilder(); db.color('#000000');
    for (let i = 0; i < 16; i++) { const a0 = (i / 16) * Math.PI * 2, a1 = ((i + 1) / 16) * Math.PI * 2; db.tri(0, 0, 0, Math.cos(a1), 0, Math.sin(a1), Math.cos(a0), 0, Math.sin(a0)); }
    sharedShadow = r.createMesh(db.build()); sharedShadow.castShadow = false;
    sharedOwner = r;
  }
  return { prop: sharedProp!, disc: sharedDisc!, shield: sharedShield!, shadow: sharedShadow! };
}

const tmpM = mat4.create(), tmpM2 = mat4.create();
const tv = new Vec3(), tq = new Quat(), tq2 = new Quat();

export class DroneEntity {
  spec: DroneSpec;
  look: DroneLook;
  state = new FlightState();
  model = new FlightModel();
  input: FlightInput = emptyInput();
  visual: DroneVisual;
  body!: GPUMesh;
  propAngle = 0;
  /** プロペラの色（乗算。未指定は元の白） */
  propTint: number[] | undefined;
  name = 'PLAYER';
  isPlayer = false;
  visible = true;
  collisionRadius: number;
  /** 衝突イベント */
  onImpact: ((speed: number, water: boolean, terrain: boolean) => void) | null = null;
  private renderer: Renderer | null = null;
  private blink = 0;
  glowRGB: [number, number, number];
  colorRGB: [number, number, number];
  /** 最後に安全だった位置（復帰用） */
  safePos = new Vec3();
  safeYaw = 0;
  /** 直前の位置（ゲート通過判定） */
  prevPos = new Vec3();
  /** 外部から指定するアクセントの点滅（被弾など） */
  flash = 0;

  constructor(spec: DroneSpec, look: DroneLook) {
    this.spec = spec;
    this.look = look;
    this.visual = buildDrone(look);
    this.collisionRadius = spec.radius * 1.5;
    this.state.maxHp = 100;
    this.state.hp = 100;
    this.glowRGB = hexToRgb(look.glow);
    this.colorRGB = hexToRgb(look.color);
    if (look.prop) { const c = hexToRgb(look.prop); this.propTint = [c[0], c[1], c[2], 1]; }
  }
  attach(r: Renderer) {
    this.renderer = r;
    this.body = r.createMesh(this.visual.body);
    shared(r);
  }
  dispose() { if (this.renderer && this.body) this.renderer.disposeMesh(this.body); }

  /** 物理ステップ（固定タイムステップ） */
  /** 直近の衝突相手（統計・デバッグ用） */
  lastHitKind = '';
  step(dt: number, world: World, ghostTag?: string) {
    const s = this.state;
    this.prevPos.copy(s.pos);
    const wind = world.windAt(s.pos, tv);
    // 着地できる面：地面・水面と、真下の建物の屋上や台の上（機体の底より下にあるもの）
    const fl = world.floorHeight(s.pos.x, s.pos.z);
    const sup = world.supportHeight(s.pos.x, s.pos.y - this.collisionRadius - 0.05, s.pos.z, this.collisionRadius);
    // 建物の上では当たり判定の球が上面に乗る高さで接地する（地面と同じ着地判定が働くように）
    const groundY = sup > fl ? sup + this.collisionRadius - this.spec.radius * 0.6 + 0.01 : fl;
    this.model.step(s, this.input, this.spec, { wind, groundY }, dt);
    // アイテム効果のタイマー
    if (s.boost > 0) s.boost = Math.max(0, s.boost - dt);
    if (s.shield > 0) s.shield = Math.max(0, s.shield - dt);
    if (s.ghost > 0) s.ghost = Math.max(0, s.ghost - dt);
    if (s.stabilizer > 0) { s.stabilizer = Math.max(0, s.stabilizer - dt); if (s.stabilizer === 0) s.syncAnglesFromQuat(); }
    if (s.jammed > 0) s.jammed = Math.max(0, s.jammed - dt);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 4);
    if (!s.landed) {
      // 地面との接触は胴体の高さ（飛行モデルの接地の高さと同じ）。横の障害物には機体全体の球で当たる
      const res = world.resolveSphere(s.pos, s.vel, this.collisionRadius, ghostTag, Math.min(this.collisionRadius, this.spec.radius * 0.6));
      if (res.hit && res.impact > 1.5) {
        let dmg = 0;
        if (res.hit.water) { dmg = res.impact > 0.5 ? this.model.applyImpact(s, Math.max(res.impact, 6) + 4, this.spec) : 0; }
        else dmg = this.model.applyImpact(s, res.impact, this.spec);
        if (dmg > 0 || res.hit.water) this.flash = 1;
        this.lastHitKind = res.hit.water ? 'water' : res.hit.terrain ? 'terrain' : (res.hit.collider?.tag ?? res.hit.collider?.kind ?? 'object');
        if (this.onImpact) this.onImpact(res.impact, res.hit.water, res.hit.terrain);
      }
    }
  }

  /** 見た目の更新・描画 */
  render(r: Renderer, dt: number, particles?: Particles, shadowY?: number, blobShadow = true) {
    if (!this.visible) return;
    const s = this.state;
    const sc = this.visual.scale;
    this.propAngle += (8 + s.motor * 90) * dt;
    mat4.compose(tmpM, s.pos, s.quat, sc, sc, sc);
    const ghost = s.ghost > 0;
    const tint = ghost ? [0.8, 0.9, 1, 0.45] : undefined;
    if (ghost) r.drawTranslucent(this.body, tmpM, tint, 1.4);
    else r.draw(this.body, tmpM, tint, 1, this.flash * 0.6);
    const { prop, disc, shield, shadow } = shared(r);
    const fast = s.motor > 0.25 && !s.landed;
    for (let i = 0; i < this.visual.props.length; i++) {
      const p = this.visual.props[i];
      tq.setAxisAngle(0, 1, 0, this.propAngle * this.visual.propDir[i] + i);
      tv.set(p.x, p.y, p.z);
      mat4.compose(tmpM2, tv, tq, this.visual.propRadius, this.visual.propRadius, this.visual.propRadius);
      mat4.multiply(tmpM2, tmpM, tmpM2);
      if (fast) r.drawAdditive(disc, tmpM2, [0.9, 0.95, 1, 0.16], 1);
      if (!fast || (this.isPlayer && s.motor < 0.5)) r.draw(prop, tmpM2, this.propTint, 1, 0, false);
    }
    if (s.shield > 0) {
      tq2.identity();
      mat4.compose(tmpM2, s.pos, tq2, 1.6, 1.4, 1.6);
      const pulse = 0.25 + Math.sin(performance.now() / 120) * 0.08;
      r.drawAdditive(shield, tmpM2, [0.5, 0.9, 1, pulse], 1);
    }
    // 落ち影（シャドウマップが届かない遠距離用の簡易影）
    if (blobShadow && shadowY !== undefined && s.pos.y - shadowY < 40) {
      const h = s.pos.y - shadowY;
      const k = Math.max(0.2, 1 - h / 40);
      tv.set(s.pos.x, shadowY + 0.06, s.pos.z);
      tq2.identity();
      mat4.compose(tmpM2, tv, tq2, 0.9 * k + 0.3, 1, 0.9 * k + 0.3);
      r.drawTranslucent(shadow, tmpM2, [0, 0, 0, 0.35 * k], 0);
    }
    if (particles) {
      // ブースト時の噴射・スピードライン
      if (s.boost > 0) {
        s.forward(tv);
        for (let i = 0; i < 3; i++) {
          particles.emit(s.pos.x - tv.x * 0.8 + (Math.random() - 0.5) * 0.4, s.pos.y - tv.y * 0.8 + (Math.random() - 0.5) * 0.3, s.pos.z - tv.z * 0.8 + (Math.random() - 0.5) * 0.4,
            -tv.x * 6 + s.vel.x * 0.5, -tv.y * 6 + s.vel.y * 0.5, -tv.z * 6 + s.vel.z * 0.5, 0.35, 0.45, 0.05, this.glowRGB, 1, 0, 2);
        }
      }
      // 低耐久の煙
      if (s.hp < 35 && Math.random() < 0.35) particles.emit(s.pos.x, s.pos.y + 0.2, s.pos.z, (Math.random() - 0.5) * 0.5, 1.5, (Math.random() - 0.5) * 0.5, 1.2, 0.3, 0.9, [0.35, 0.35, 0.38], 0.5, 0.5, 0.6);
      // 地面近くの砂埃・水しぶき
      if (shadowY !== undefined && !s.landed && s.pos.y - shadowY < 2.2 && s.motor > 0.3 && Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2;
        particles.emit(s.pos.x + Math.cos(a) * 0.6, shadowY + 0.15, s.pos.z + Math.sin(a) * 0.6, Math.cos(a) * 4, 0.6, Math.sin(a) * 4, 0.6, 0.25, 0.8, [0.9, 0.88, 0.8], 0.35, 0, 2.5);
      }
      // ナビゲーションライト点滅
      this.blink += dt;
    }
  }
}
