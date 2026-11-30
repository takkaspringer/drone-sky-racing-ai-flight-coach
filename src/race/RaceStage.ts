// =============================================================
//  RaceStage.ts — レースコース用ステージの基底
//  ・コース中心線から「通路」を確保（地形を削る／障害物を置かない）
// =============================================================
import { Stage, makeSignCanvas } from '../world/Stage';
import { MeshBuilder } from '../engine/geometry';
import * as P from '../world/props';
import { CoursePath } from './CoursePath';
import coursesData from '../../data/courses.json';
import { smoothstep, Vec3, Quat, mat4, RNG } from '../engine/math';

export type CourseDef = (typeof coursesData.courses)[number] & { cave?: number[]; arch?: number; waterfall?: number; tunnel?: number[]; highway?: number; train?: number; bridge?: number; windmills?: number; branches?: { name: string; kind: string; pts: number[][] }[]; boosts?: { s?: number; branch?: number; t?: number }[]; winds?: { c: number[]; r: number; h: number; v: number[]; gust?: boolean }[] };
export const COURSES: CourseDef[] = coursesData.courses as CourseDef[];

export abstract class RaceStage extends Stage {
  course: CourseDef;
  path: CoursePath;
  /** 分岐ルート（上級者向けなど）。shortcut は互換のため先頭の分岐 */
  branches: { name: string; kind: string; path: CoursePath }[] = [];
  shortcut: CoursePath | null = null;
  /** ブーストリング（中心・進行方向・半径） */
  boostRings: { pos: Vec3; dir: Vec3; r: number; onBranch: number }[] = [];
  /** 大型モニター（RaceScene が順位表を描き込む） */
  screen: { canvas: HTMLCanvasElement; sign: ReturnType<Stage['addSign']> } | null = null;
  /** スタートシグナルの灯火（RaceScene が色を切り替える） */
  startLamps: ReturnType<Stage['addDynamic']>[] = [];
  /** 制御点ごとの距離 s */
  controlS: number[] = [];
  corridorR = 14;

  constructor(courseId: string) {
    super();
    this.course = COURSES.find((c) => c.id === courseId)!;
    this.path = new CoursePath(this.course.path as [number, number, number][]);
    for (const b of this.course.branches || []) this.branches.push({ name: b.name, kind: b.kind, path: new CoursePath(b.pts as [number, number, number][], false) });
    this.shortcut = this.branches[0]?.path || null;
    for (const bz of this.course.boosts || []) {
      if (bz.branch !== undefined) {
        const bp = this.branches[bz.branch]?.path; if (!bp) continue;
        const sm = bp.samples[Math.floor((bp.samples.length - 1) * (bz.t ?? 0.5))];
        this.boostRings.push({ pos: sm.p.clone(), dir: sm.t.clone(), r: 3.4, onBranch: bz.branch });
      } else {
        const sm = this.path.samples[Math.floor((this.path.samples.length - 1) * (bz.s ?? 0))];
        this.boostRings.push({ pos: sm.p.clone(), dir: sm.t.clone(), r: 4.2, onBranch: -1 });
      }
    }
    this.controlS = this.course.path.map((p) => {
      let best = 0, bd = Infinity;
      for (const s of this.path.samples) { const d = (s.p.x - p[0]) ** 2 + (s.p.y - p[1]) ** 2 + (s.p.z - p[2]) ** 2; if (d < bd) { bd = d; best = s.s; } }
      return best;
    });
  }
  /** 通路からの水平距離と、その地点のコース高度 */
  corridor(x: number, z: number) {
    const n = this.path.nearest2D(x, z, 80);
    let d = n.d, y = n.i >= 0 ? this.path.samples[n.i].p.y : 0;
    for (const b of this.branches) {
      // 分岐は狭い通路（上級者向け・半径 8m）：本線より障害物を近くまで置く
      const m = b.path.nearest2D(x, z, 40);
      const de = m.d + (this.corridorR - 8);
      if (m.i >= 0 && de < d) { d = de; y = b.path.samples[m.i].p.y; }
    }
    return { d, y };
  }
  /** 障害物を置いてよいか（通路から十分離れているか） */
  clear(x: number, z: number, r = 0, margin = this.corridorR) {
    return this.corridor(x, z).d > margin + r;
  }
  /** 地形をコース高度より下に削る */
  carve(x: number, z: number, h: number, clearance = 5, inner = this.corridorR, outer = this.corridorR * 2.4) {
    const c = this.corridor(x, z);
    if (c.d > outer) return h;
    const maxH = c.y - clearance;
    if (h <= maxH) return h;
    const k = smoothstep(inner, outer, c.d);
    return maxH + (h - maxH) * k;
  }

  // ---------------- レース会場の共通演出 ----------------
  protected afterScene() {
    const rng = new RNG(4242 + this.course.id.length);
    this.buildBoostRings();
    this.buildVenue(rng);
    this.buildBranchSigns();
  }

  private buildBoostRings() {
    for (const br of this.boostRings) {
      const b = new MeshBuilder();
      P.boostRing(b, br.r, br.onBranch >= 0 ? '#ff9f1c' : '#3ef0ff');
      const yaw = Math.atan2(br.dir.x, br.dir.z);
      const pitch = -Math.asin(Math.max(-1, Math.min(1, br.dir.y)));
      const q = new Quat().setAxisAngle(0, 1, 0, yaw).multiply(new Quat().setAxisAngle(1, 0, 0, pitch));
      const pos = br.pos;
      this.addDynamic(b, (t, _dt, m) => {
        const pulse = 1 + Math.sin(t * 6) * 0.04;
        mat4.compose(m, pos, q.clone().multiply(new Quat().setAxisAngle(0, 0, 1, t * 1.2)), pulse, pulse, pulse);
      }, { additive: true, emis: 1.4 });
    }
  }

  /** スタート付近：スポンサー看板（架空ブランド）・大型モニター・観客・旗・スタートシグナル */
  private buildVenue(rng: RNG) {
    const path = this.path;
    const st = path.samples[0];
    const t0 = st.t.clone(); t0.y = 0; t0.normalize();
    const right = new Vec3(t0.z, 0, -t0.x);
    const brands = [
      ['PROPPO SODA', '#ff4f6d', '#ffffff'], ['HOVER BURGER', '#ffd23f', '#d62828'], ['KUMO TEA', '#2ec4b6', '#ffffff'],
      ['ZIPWING', '#3a86ff', '#ffffff'], ['SORA BANK', '#1d3557', '#ffd23f'], ['AERO NOODLE', '#ff9f1c', '#1d3557'],
      ['TOBU TOBU', '#8338ec', '#ffffff'], ['FUWA FUWA PAN', '#ffffff', '#ff4f6d'],
    ];
    const signs: { pos: Vec3; yaw: number }[] = [];
    const sideDist = this.corridorR + 3;
    for (let k = 0; k < 9; k++) {
      const along = -20 + k * 15;
      const sm = path.pointAt(((along % path.length) + path.length) % path.length, new Vec3());
      for (const side of [-1, 1]) {
        const x = sm.x + right.x * side * sideDist, z = sm.z + right.z * side * sideDist;
        const gh = this.heightAt(x, z);
        if (gh < this.world.waterLevel + 0.3) continue;
        if (!this.clear(x, z, 0, this.corridorR - 1)) continue;
        const yaw = Math.atan2(-right.x * side, -right.z * side);
        const br = brands[(k * 2 + (side > 0 ? 1 : 0)) % brands.length];
        // 看板の脚
        this.place(x, gh, z, yaw, (b) => {
          b.color('#2b2d42');
          for (const sx of [-2.6, 2.6]) b.push().translate(sx, 0, -0.1).boxBase(0.18, 2.6, 0.18).pop();
          b.color('#edf2f4').push().translate(0, 0.5, -0.12).boxBase(6.0, 2.0, 0.12).pop();
        });
        signs.push({ pos: new Vec3(x, gh + 1.5, z), yaw });
        this.addSign(makeSignCanvas([br[0]], br[1], br[2], 512, 160, { border: br[2] }), 5.6, 1.75, new Vec3(x + Math.sin(yaw) * 0.02, gh + 1.5, z + Math.cos(yaw) * 0.02), yaw, [0, 0], 1, 1.15);
        // 看板の後ろに観客（3グループで時間差に跳ねる）
        for (let n = 0; n < 6; n++) {
          const bx = x - Math.sin(yaw) * (2.2 + rng.range(0, 3)) + Math.cos(yaw) * rng.range(-3, 3);
          const bz = z - Math.cos(yaw) * (2.2 + rng.range(0, 3)) - Math.sin(yaw) * rng.range(-3, 3);
          const by = this.heightAt(bx, bz);
          if (by < this.world.waterLevel + 0.3) continue;
          this.crowd(n % 3).push().translate(bx, by, bz).rotateY(yaw + rng.range(-0.4, 0.4));
          P.spectator(this.crowd(n % 3), rng);
          this.crowd(n % 3).pop();
        }
      }
    }
    // 旗の連なり（看板の上を結ぶ）
    for (let i = 0; i + 2 < signs.length; i += 2) {
      const a = signs[i], b2 = signs[i + 2];
      if (a.pos.dist(b2.pos) > 25) continue;
      const bb = this.at(a.pos.x, a.pos.z);
      bb.color('#cfd8dc').push().translate(a.pos.x, a.pos.y - 1.5, a.pos.z).cylinder(0.07, 0.07, 5, 4).pop();
      P.bunting(bb, a.pos.x, a.pos.y + 3.4, a.pos.z, b2.pos.x, b2.pos.y + 3.4, b2.pos.z, rng);
    }
    for (let g = 0; g < 3; g++) {
      const cb = this.crowdB[g]; if (!cb || !cb.vertexCount) continue;
      const ph = g * 2.1;
      this.addDynamic(cb, (t, _dt, m) => { mat4.identity(m); m[13] = Math.max(0, Math.sin(t * 7 + ph)) * 0.22; });
    }
    // 大型モニター（コース右側、スタートの少し先）
    {
      const sm = path.pointAt(45, new Vec3());
      let side = 1, x = 0, z = 0;
      for (const sd of [1, -1]) { x = sm.x + right.x * sd * (this.corridorR + 14); z = sm.z + right.z * sd * (this.corridorR + 14); if (this.clear(x, z, 6)) { side = sd; break; } }
      const gh = Math.max(this.heightAt(x, z), this.world.waterLevel);
      const yaw = Math.atan2(-right.x * side, -right.z * side) - 0.5 * side;
      const top = Math.max(gh + 10, sm.y + 4);
      this.place(x, gh, z, yaw, (b) => {
        b.color('#2b2d42');
        for (const sx of [-5, 5]) b.push().translate(sx, 0, -0.6).boxBase(0.7, top - gh, 0.7).pop();
        b.color('#14213d').push().translate(0, top - gh - 0.2, -0.45).boxBase(17.4, 10.2, 0.6).pop();
        b.color('#ffd23f', 0.6).push().translate(0, top - gh + 10.0, -0.45).boxBase(17.6, 0.35, 0.7).pop();
      });
      const cnv = document.createElement('canvas'); cnv.width = 512; cnv.height = 288;
      const sign = this.addSign(cnv, 16.4, 9.2, new Vec3(x + Math.sin(yaw) * 0.0, top + 4.9, z + Math.cos(yaw) * 0.0), yaw, [0, 0], 1, 1.35);
      this.screen = { canvas: cnv, sign };
      this.world.addBox(x, gh + (top - gh + 10) / 2, z, 9, (top - gh + 10) / 2, 1.2, yaw, 'screen');
    }
    // スタートシグナル（ゲート0の上に5灯）
    {
      const gp = this.course.gates.find((g) => g.i === 0)!;
      const p0 = path.pointAt(this.controlS[0], new Vec3());
      const yaw = Math.atan2(t0.x, t0.z);
      const baseY = p0.y + gp.h / 2 + 1.8;
      this.place(p0.x, baseY, p0.z, yaw, (b) => { b.color('#1b1b2f').box(gp.w * 0.62, 1.3, 0.6); });
      for (let i = 0; i < 5; i++) {
        const lb = new MeshBuilder();
        lb.color('#ffffff', 1).sphere(0.42, 8, 6);
        const off = (i - 2) * (gp.w * 0.11);
        const lp = new Vec3(p0.x + right.x * off - t0.x * 0.35, baseY, p0.z + right.z * off - t0.z * 0.35);
        const d = this.addDynamic(lb, (_t, _dt, m) => mat4.compose(m, lp, new Quat()), { tint: [0.25, 0.05, 0.05, 1], emis: 0.2 });
        this.startLamps.push(d);
      }
    }
  }
  private crowdB: MeshBuilder[] = [];
  private crowd(i: number) { if (!this.crowdB[i]) this.crowdB[i] = new MeshBuilder(); return this.crowdB[i]; }

  /** 分岐の入口に「EXPERT／SAFE」の案内板 */
  private buildBranchSigns() {
    for (const br of this.branches) {
      const s0 = br.path.samples[Math.min(6, br.path.samples.length - 1)];
      const tg = s0.t.clone(); tg.y = 0; tg.normalize();
      const yaw = Math.atan2(-tg.x, -tg.z);
      const label = br.kind === 'expert' ? ['EXPERT ROUTE ▶', br.name] : ['SAFE ROUTE ▶', br.name];
      const cnv = makeSignCanvas(label, br.kind === 'expert' ? '#d62828' : '#2a9d8f', '#ffffff', 512, 200, { border: '#ffffff' });
      const p = s0.p.clone().addScaled(new Vec3(tg.z, 0, -tg.x), 7.5); p.y += 5.5;
      this.addSign(cnv, 7, 2.7, p, yaw, [0, 0], 1, 1.4);
      const gh = this.heightAt(p.x, p.z);
      if (p.y - gh < 30 && gh > this.world.waterLevel) this.place(p.x, gh, p.z, yaw, (b) => { b.color('#2b2d42').push().translate(0, 0, 0.2).boxBase(0.25, p.y - gh - 1.3, 0.25).pop(); });
    }
  }
}
