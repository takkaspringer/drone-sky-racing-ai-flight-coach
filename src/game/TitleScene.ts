// =============================================================
//  TitleScene.ts — タイトル画面（背景で CPU ドローンがコースを飛ぶ）
// =============================================================
import type { Game, Scene } from './Game';
import { DRONES } from './Game';
import { DroneEntity } from './DroneEntity';
import { TropicalStage } from '../stages/tropical';
import { GateSet } from '../race/Gates';
import { AIPilot, AI_NAMES } from '../race/AIPilot';
import { Vec3, damp } from '../engine/math';
import { titleMenu } from '../ui/screens/title';

export class TitleScene implements Scene {
  name = 'title';
  paused = false;
  stage!: TropicalStage;
  gates!: GateSet;
  drones: { d: DroneEntity; ai: AIPilot; gate: number }[] = [];
  private t = 0;
  private shot = 0;
  private shotT = 0;
  private camPos = new Vec3();
  private camLook = new Vec3();
  private gateS: number[] = [];
  constructor(private game: Game) {}

  enter() {
    const g = this.game;
    this.stage = new TropicalStage();
    this.stage.build(g.renderer);
    this.gates = new GateSet(g.renderer);
    const c = this.stage.course;
    for (const gd of c.gates) {
      const sp = this.stage.path.at(this.stage.controlS[gd.i]);
      const pos = new Vec3(...(c.path[gd.i] as [number, number, number]));
      this.gates.add({ pos, yaw: Math.atan2(-sp.t.x, -sp.t.z), w: gd.w, h: gd.h, shape: gd.shape as 'ring' | 'frame', start: (gd as { start?: boolean }).start }, this.stage.world.floorHeight(pos.x, pos.z), this.stage.world);
      this.gateS.push(this.stage.controlS[gd.i]);
    }
    const colors = ['#ff6f61', '#3fa9f5', '#43c59e', '#8a5cff', '#ffd23f', '#ff9ec7'];
    for (let i = 0; i < 6; i++) {
      const def = DRONES[i % DRONES.length];
      const d = new DroneEntity(def, { shape: def.shape, color: colors[i], accent: def.accent, glow: def.glow, decal: 'd_stripe' });
      d.attach(g.renderer);
      d.model.assist = 'standard';
      const s = this.stage.path.length * (0.1 + i * 0.012);
      const p = this.stage.path.pointAt(s);
      const tg = this.stage.path.at(s).t;
      d.state.reset(p, Math.atan2(-tg.x, -tg.z), false);
      const ai = new AIPilot(AI_NAMES[i], 50 + i);
      ai.speedMul = 0.8 + i * 0.015;
      ai.trackIdx = this.stage.path.track(p, 0, 9999);
      const gi = this.gateS.findIndex((gs) => gs > s);
      this.drones.push({ d, ai, gate: gi < 0 ? 0 : gi });
    }
    g.audio.playSong('title');
    g.audio.setAmbience('beach');
    titleMenu(g);
  }
  exit() {
    for (const x of this.drones) x.d.dispose();
    this.gates.dispose();
    this.stage.dispose();
    this.game.audio.setAmbience('none');
  }
  update(dt: number) {
    const g = this.game;
    this.t += dt;
    const step = 1 / 60;
    let acc = dt;
    while (acc > 0) {
      const h = Math.min(step, acc); acc -= h;
      for (const x of this.drones) {
        const gate = this.gates.gates[x.gate];
        x.ai.drive(x.d, this.stage.path, gate.def.pos, this.gateS[x.gate], null, this.drones.map((y) => y.d), this.stage.world, h, this.t);
        x.d.step(h, this.stage.world);
        if (gate.crossed(x.d.prevPos, x.d.state.pos, 2)) x.gate = (x.gate + 1) % this.gates.gates.length;
        if (x.d.state.hp < 30) x.d.state.hp = 100;
      }
    }
    // カメラ：数秒ごとに機体や構図を切り替える
    this.shotT -= dt;
    if (this.shotT <= 0) { this.shot = (this.shot + 1) % 4; this.shotT = 7; this.camPos.set(0, 0, 0); }
    const lead = this.drones[this.shot % this.drones.length].d.state;
    const cam = g.rig.cam;
    let want: Vec3, look: Vec3;
    if (this.shot === 0) { // 追従
      const f = lead.headingForward(new Vec3());
      want = lead.pos.clone().addScaled(f, -9).add(new Vec3(0, 3, 0));
      look = lead.pos.clone().addScaled(f, 6);
    } else if (this.shot === 1) { // 横から並走
      const r = lead.headingRight(new Vec3());
      want = lead.pos.clone().addScaled(r, 10).add(new Vec3(0, 1.5, 0));
      look = lead.pos.clone();
    } else if (this.shot === 2) { // 俯瞰
      want = lead.pos.clone().add(new Vec3(30, 40, 30));
      look = lead.pos.clone();
    } else { // 前方から
      const f = lead.headingForward(new Vec3());
      want = lead.pos.clone().addScaled(f, 14).add(new Vec3(0, 2, 0));
      look = lead.pos.clone();
    }
    if (this.camPos.lenSq() === 0) { this.camPos.copy(want); this.camLook.copy(look); }
    this.camPos.lerpTo(want, damp(this.shot === 2 ? 1.5 : 4, dt));
    this.camLook.lerpTo(look, damp(8, dt));
    const gy = this.stage.world.floorHeight(this.camPos.x, this.camPos.z) + 1.5;
    if (this.camPos.y < gy) this.camPos.y = gy;
    cam.pos.copy(this.camPos);
    cam.lookAt(this.camLook);
    cam.fov = 60;
  }
  render(dt: number) {
    const g = this.game, r = g.renderer;
    this.stage.update(dt);
    this.stage.render(r);
    this.gates.render(-1, -1, this.t);
    for (const x of this.drones) x.d.render(r, dt, g.particles, undefined, false);
    g.particles.submit(r);
    r.shadowFocus.copy(this.camLook);
    r.render(g.rig.cam, this.stage.env);
  }
}
