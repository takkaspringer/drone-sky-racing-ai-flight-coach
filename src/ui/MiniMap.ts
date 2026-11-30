// =============================================================
//  MiniMap.ts — ミニマップ（2D Canvas）
// =============================================================
import type { Vec3 } from '../engine/math';
import type { MinimapShape } from '../world/Stage';

export interface MapDot { x: number; z: number; color: string; r?: number; ring?: boolean; label?: string; icon?: string; /** プレイヤーとの高度差（+上 −下） */ dy?: number; }

export class MiniMap {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  minX = -100; maxX = 100; minZ = -100; maxZ = 100;
  path: { x: number; z: number; y?: number }[] = [];
  /** 分岐ルート（点線で表示） */
  branches: { x: number; z: number }[][] = [];
  closed = true;
  shapes: MinimapShape[] = [];
  /** 追従表示（大きなマップ用）: 表示半径 m */
  followRadius = 0;
  private bg: HTMLCanvasElement | null = null;
  fog: { cells: Uint8Array; n: number; size: number } | null = null;

  constructor(size = 300) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d')!;
  }
  setBounds(pts: { x: number; z: number }[], pad = 30) {
    this.minX = Math.min(...pts.map((p) => p.x)) - pad; this.maxX = Math.max(...pts.map((p) => p.x)) + pad;
    this.minZ = Math.min(...pts.map((p) => p.z)) - pad; this.maxZ = Math.max(...pts.map((p) => p.z)) + pad;
    const w = this.maxX - this.minX, h = this.maxZ - this.minZ, m = Math.max(w, h);
    const cx = (this.minX + this.maxX) / 2, cz = (this.minZ + this.maxZ) / 2;
    this.minX = cx - m / 2; this.maxX = cx + m / 2; this.minZ = cz - m / 2; this.maxZ = cz + m / 2;
    this.bg = null;
  }
  private tx(x: number) { return ((x - this.minX) / (this.maxX - this.minX)) * this.canvas.width; }
  private tz(z: number) { return ((z - this.minZ) / (this.maxZ - this.minZ)) * this.canvas.height; }
  private buildBg() {
    const c = document.createElement('canvas');
    c.width = c.height = this.canvas.width;
    const g = c.getContext('2d')!;
    for (const s of this.shapes) {
      g.fillStyle = s.color;
      g.save();
      g.translate(this.tx(s.x), this.tz(s.z));
      if (s.yaw) g.rotate(-s.yaw);
      const k = c.width / (this.maxX - this.minX);
      if (s.type === 'circle') { g.beginPath(); g.arc(0, 0, (s.r || 1) * k, 0, Math.PI * 2); g.fill(); }
      else if (s.type === 'rect') g.fillRect((-(s.w || 1) / 2) * k, (-(s.d || 1) / 2) * k, (s.w || 1) * k, (s.d || 1) * k);
      else if (s.type === 'poly' && s.pts) { g.beginPath(); s.pts.forEach(([x, z], i) => (i ? g.lineTo((x - s.x) * k, (z - s.z) * k) : g.moveTo((x - s.x) * k, (z - s.z) * k))); g.closePath(); g.fill(); }
      g.restore();
    }
    if (this.path.length) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      // 分岐ルート（オレンジの点線）
      for (const br of this.branches) {
        g.setLineDash([]); g.strokeStyle = 'rgba(16,39,77,.85)'; g.lineWidth = c.width * 0.04;
        g.beginPath(); br.forEach((p, i) => (i ? g.lineTo(this.tx(p.x), this.tz(p.z)) : g.moveTo(this.tx(p.x), this.tz(p.z)))); g.stroke();
        g.setLineDash([c.width * 0.025, c.width * 0.02]); g.strokeStyle = '#ffb020'; g.lineWidth = c.width * 0.022;
        g.beginPath(); br.forEach((p, i) => (i ? g.lineTo(this.tx(p.x), this.tz(p.z)) : g.moveTo(this.tx(p.x), this.tz(p.z)))); g.stroke();
        g.setLineDash([]);
      }
      g.strokeStyle = 'rgba(16,39,77,.85)'; g.lineWidth = c.width * 0.055; g.beginPath();
      this.path.forEach((p, i) => (i ? g.lineTo(this.tx(p.x), this.tz(p.z)) : g.moveTo(this.tx(p.x), this.tz(p.z))));
      if (this.closed) g.closePath();
      g.stroke();
      // 高度で色分け（低い=水色 → 高い=オレンジ）。立体交差は高い方を後から描く
      const ys = this.path.map((p) => p.y ?? 0);
      const y0 = Math.min(...ys), y1 = Math.max(...ys), span = Math.max(1, y1 - y0);
      const segs = this.path.map((p, i) => ({ i, y: ((p.y ?? 0) + (this.path[(i + 1) % this.path.length].y ?? 0)) / 2 }));
      if (!this.closed) segs.pop();
      segs.sort((a, b) => a.y - b.y);
      g.lineWidth = c.width * 0.03;
      for (const sg of segs) {
        const a = this.path[sg.i], b = this.path[(sg.i + 1) % this.path.length];
        const t = span > 4 ? (sg.y - y0) / span : 0.3;
        g.strokeStyle = `hsl(${190 - t * 160},95%,${68 - t * 8}%)`;
        g.beginPath(); g.moveTo(this.tx(a.x), this.tz(a.z)); g.lineTo(this.tx(b.x), this.tz(b.z)); g.stroke();
      }
    }
    this.bg = c;
  }
  draw(dots: MapDot[], player: Vec3, yaw: number, extra?: (g: CanvasRenderingContext2D, tx: (x: number) => number, tz: (z: number) => number) => void) {
    const g = this.ctx, W = this.canvas.width;
    if (!this.bg) this.buildBg();
    g.clearRect(0, 0, W, W);
    g.save();
    if (this.followRadius > 0) {
      // プレイヤー中心で拡大表示
      const k = (this.maxX - this.minX) / (this.followRadius * 2);
      g.translate(W / 2, W / 2);
      g.scale(k, k);
      g.translate(-this.tx(player.x), -this.tz(player.z));
    }
    g.drawImage(this.bg!, 0, 0);
    if (this.fog) {
      const { cells, n } = this.fog;
      g.fillStyle = 'rgba(10,26,54,.55)';
      const cw = W / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!cells[j * n + i]) g.fillRect(i * cw - 0.5, j * cw - 0.5, cw + 1.5, cw + 1.5);
    }
    extra?.(g, (x) => this.tx(x), (z) => this.tz(z));
    for (const d of dots) {
      const x = this.tx(d.x), y = this.tz(d.z);
      const r = (d.r || 4) * (W / 150) / (this.followRadius > 0 ? (this.maxX - this.minX) / (this.followRadius * 2) : 1);
      if (d.ring) { g.strokeStyle = d.color; g.lineWidth = r * 0.5; g.beginPath(); g.arc(x, y, r * 1.6, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = d.color; g.strokeStyle = '#10274d'; g.lineWidth = r * 0.4;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
      if (d.dy !== undefined && Math.abs(d.dy) > 4) {
        // 自分より高い/低い：小さな三角
        g.fillStyle = '#fff'; g.beginPath();
        const up = d.dy > 0, k2 = r * 0.9;
        g.moveTo(x + r * 1.2, y + (up ? -k2 : k2)); g.lineTo(x + r * 1.2 + k2, y + (up ? k2 * 0.3 : -k2 * 0.3)); g.lineTo(x + r * 1.2 - k2, y + (up ? k2 * 0.3 : -k2 * 0.3)); g.closePath(); g.fill();
      }
      if (d.icon) { g.fillStyle = '#fff'; g.font = `900 ${r * 1.4}px "DSR Rounded","M PLUS Rounded 1c","Hiragino Maru Gothic ProN","BIZ UDPGothic",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d.icon, x, y + r * 0.05); }
    }
    // プレイヤー（向き付き矢印）
    const px = this.tx(player.x), py = this.tz(player.z);
    const s = (W / 150) * 7 / (this.followRadius > 0 ? (this.maxX - this.minX) / (this.followRadius * 2) : 1);
    g.translate(px, py);
    g.rotate(-yaw);
    g.fillStyle = '#ffd23f'; g.strokeStyle = '#10274d'; g.lineWidth = s * 0.3;
    g.beginPath(); g.moveTo(0, -s * 1.3); g.lineTo(s * 0.9, s); g.lineTo(0, s * 0.45); g.lineTo(-s * 0.9, s); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
  invalidate() { this.bg = null; }
}
