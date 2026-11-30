// =============================================================
//  MenuScene.ts — メニュー画面（背景にショールーム：台座の上で機体が回る）
//  ガレージ・各モードの選択画面・記録画面で共通利用
// =============================================================
import type { Game, Scene } from './Game';
import { DroneEntity } from './DroneEntity';
import { MeshBuilder } from '../engine/geometry';
import type { GPUMesh, Environment } from '../engine/renderer';
import { Vec3, mat4, Quat, RNG } from '../engine/math';
import { ENV } from '../stages/env';
import * as P from '../world/props';
import type { ScreenHandle } from '../ui/UI';
import type { SongId } from '../audio/AudioSystem';

export class MenuScene implements Scene {
  name: string;
  paused = false;
  drone: DroneEntity | null = null;
  private room!: GPUMesh;
  private env: Environment;
  private t = 0;
  /** 機体の回転（ドラッグで操作） */
  yaw = 0.6;
  yawVel = 0.35;
  camDist = 5.6;
  camHeight = 1.0;
  /** 画面右寄せ（UIを左に出す時） */
  offsetX = -1.2;
  private dragging = false;
  private lastX = 0;
  private onDown = (e: PointerEvent) => { if ((e.target as HTMLElement).id === 'game' || (e.target as HTMLElement).classList.contains('screen')) { this.dragging = true; this.lastX = e.clientX; } };
  private onMove = (e: PointerEvent) => { if (this.dragging) { this.yawVel = 0; this.yaw += (e.clientX - this.lastX) * 0.01; this.lastX = e.clientX; } };
  private onUp = () => { if (this.dragging) { this.dragging = false; this.yawVel = 0.35; } };

  constructor(private game: Game, name: string, private build: (scene: MenuScene) => ScreenHandle, private song: SongId = 'garage') {
    this.name = name;
    this.env = ENV.sunset();
    this.env.water = undefined;
    this.env.fogDensity = 0.004;
    this.env.fogStart = 30;
  }
  enter() {
    const g = this.game;
    const b = new MeshBuilder();
    const rng = new RNG(5);
    // 台座
    b.color('#2b2d42').cylinder(2.2, 2.4, 0.5, 32);
    b.color('#ffd23f', 1).push().translate(0, 0.5, 0).rotateX(Math.PI / 2).torus(2.15, 0.06, 40, 3).pop();
    b.color('#3d405b').push().translate(0, 0.5, 0).cylinder(2.0, 2.0, 0.04, 32).pop();
    // 床（タイル）
    for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
      const d = Math.hypot(i, j); if (d > 10.5) continue;
      b.color((i + j) % 2 ? '#e8edf5' : '#dbe3ef').push().translate(i * 3, -0.02, j * 3).box(3, 0.04, 3).pop();
    }
    // 背景の小物
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2, r = 26 + rng.range(0, 8);
      b.push().translate(Math.cos(a) * r, 0, Math.sin(a) * r);
      if (i % 3 === 0) P.roundTree(b, 7, rng, '#7cc86a'); else if (i % 3 === 1) P.pineTree(b, 9, rng); else P.flag(b, rng.pick(['#ff6f61', '#3fa9f5', '#ffd23f']), 7);
      b.pop();
    }
    b.push().translate(-12, 0, -16); P.helipad(b, 4, true); b.pop();
    this.room = g.renderer.createMesh(b.build());
    this.setDrone(g.save.data.selectedDrone);
    const screen = this.build(this);
    g.ui.setScreen(screen);
    g.audio.playSong(this.song);
    window.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
  }
  setDrone(id: string, look = this.game.playerLook(id)) {
    const g = this.game;
    this.drone?.dispose();
    this.drone = new DroneEntity(g.droneDef(id), look);
    this.drone.attach(g.renderer);
    this.drone.state.reset(new Vec3(0, 1.6, 0), 0, false);
  }
  exit() {
    window.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.drone?.dispose();
    this.game.renderer.disposeMesh(this.room);
  }
  update(dt: number) {
    this.t += dt;
    this.yaw += this.yawVel * dt;
    if (this.drone) {
      const s = this.drone.state;
      s.pos.set(0, 1.6 + Math.sin(this.t * 1.6) * 0.08, 0);
      s.quat.setYawPitchRoll(this.yaw, Math.sin(this.t * 0.9) * 0.05, Math.sin(this.t * 1.2) * 0.05);
      s.motor = 0.4;
    }
    const cam = this.game.rig.cam;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const ox = aspect > 1.2 ? this.offsetX : 0;
    cam.pos.set(ox + 0.2, this.camHeight + 1.1, this.camDist);
    cam.lookAt(new Vec3(ox, 1.4, 0));
    cam.fov = aspect > 1.2 ? 45 : 60;
  }
  render(dt: number) {
    const g = this.game, r = g.renderer;
    r.draw(this.room, mat4.compose(mat4.create(), new Vec3(), new Quat()));
    this.drone?.render(r, dt);
    g.particles.submit(r);
    r.shadowFocus.set(0, 0, 0);
    r.shadowRange = 30;
    r.render(g.rig.cam, this.env);
    r.shadowRange = 90;
  }
}
