// =============================================================
//  FreeFlightScene.ts — 自由飛行（練習ステージで目的なしに飛ぶ）
// =============================================================
import { FlightScene } from './FlightScene';
import type { Game } from './Game';
import type { Stage } from '../world/Stage';
import { h } from '../ui/dom';

export class FreeFlightScene extends FlightScene {
  name = 'free';
  constructor(game: Game, private make: () => Stage, private label: string) { super(game); this.allowPilotCam = true; }
  createStage() { return this.make(); }
  protected setup() {
    this.game.audio.playSong('practice');
    this.game.rig.pilotPos.copy(this.stage.spawn).add({ x: 0, y: 1.1, z: 10 } as never);
  }
  protected hudContent() {
    return [h('div', { class: 'tl' }, h('div', { class: 'chip outline-thin' }, `自由飛行：${this.label}`))];
  }
  protected restart() { this.player.state.reset(this.stage.spawn, this.stage.spawnYaw, true); this.game.rig.snap(); }
  protected quitToSelect() { this.game.go('practiceSelect'); }
}
