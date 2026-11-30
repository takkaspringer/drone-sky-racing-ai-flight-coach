// =============================================================
//  particles.ts — CPU パーティクル（オブジェクトプール）
// =============================================================
import type { Renderer } from './renderer';

interface P {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number;
  s0: number; s1: number;
  r: number; g: number; b: number; a: number;
  grav: number; drag: number;
}

export class Particles {
  private pool: P[] = [];
  private alive: P[] = [];
  max = 2500;

  private get(): P | null {
    if (this.alive.length >= this.max) return null;
    const p = this.pool.pop() || ({} as P);
    this.alive.push(p);
    return p;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size0: number, size1: number, color: [number, number, number], alpha = 1, grav = 0, drag = 0.5) {
    const p = this.get(); if (!p) return;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = life; p.max = life; p.s0 = size0; p.s1 = size1;
    p.r = color[0]; p.g = color[1]; p.b = color[2]; p.a = alpha; p.grav = grav; p.drag = drag;
  }
  /** 放射状バースト */
  burst(x: number, y: number, z: number, n: number, speed: number, life: number, size: number, color: [number, number, number], grav = 0) {
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const sp = speed * (0.4 + Math.random() * 0.6);
      this.emit(x, y, z, Math.cos(th) * s * sp, u * sp, Math.sin(th) * s * sp, life * (0.6 + Math.random() * 0.4), size, size * 0.2, color, 1, grav, 1.2);
    }
  }
  sparks(x: number, y: number, z: number, n = 14) {
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 8;
      this.emit(x, y, z, Math.cos(th) * sp, 2 + Math.random() * 6, Math.sin(th) * sp, 0.35 + Math.random() * 0.3, 0.12, 0.02, [1, 0.75 + Math.random() * 0.2, 0.3], 1, -18, 0.8);
    }
  }
  confetti(x: number, y: number, z: number, n = 60) {
    const cols: [number, number, number][] = [[1, 0.3, 0.4], [1, 0.85, 0.2], [0.3, 0.8, 1], [0.5, 1, 0.5], [0.9, 0.5, 1]];
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 7;
      this.emit(x, y, z, Math.cos(th) * sp, 5 + Math.random() * 8, Math.sin(th) * sp, 2 + Math.random() * 1.5, 0.18, 0.15, cols[i % cols.length], 1, -6, 1.6);
    }
  }
  update(dt: number) {
    const arr = this.alive;
    for (let i = arr.length - 1; i >= 0; i--) {
      const p = arr[i];
      p.life -= dt;
      if (p.life <= 0) { arr[i] = arr[arr.length - 1]; arr.pop(); this.pool.push(p); continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k + p.grav * dt; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
  }
  submit(r: Renderer) {
    for (const p of this.alive) {
      const t = p.life / p.max;
      r.addParticle(p.x, p.y, p.z, p.s1 + (p.s0 - p.s1) * t, p.r, p.g, p.b, p.a * Math.min(1, t * 2.5));
    }
  }
  clear() { for (const p of this.alive) this.pool.push(p); this.alive.length = 0; }
}
