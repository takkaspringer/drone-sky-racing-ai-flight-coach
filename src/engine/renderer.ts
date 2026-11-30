// =============================================================
//  renderer.ts — WebGL2 レンダラー
//  パス: シャドウ → 不透明 → 空 → 水面 → 看板 → 加算(ゲート光/パーティクル) → ポスト
// =============================================================
import { Mat4, mat4, Vec3, Quat, Frustum } from './math';
import { MeshData } from './geometry';
import * as S from './shaders';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface QualitySettings {
  shadowSize: number;
  msaa: number;
  bloom: boolean;
  cloudOctaves: number;
  renderScale: number;
  drawDistance: number;
  particles: number;
  maxDpr: number;
}
export const QUALITY_PRESETS: Record<Quality, QualitySettings> = {
  low: { shadowSize: 0, msaa: 0, bloom: false, cloudOctaves: 2, renderScale: 0.75, drawDistance: 420, particles: 300, maxDpr: 1 },
  medium: { shadowSize: 1024, msaa: 0, bloom: true, cloudOctaves: 3, renderScale: 0.9, drawDistance: 650, particles: 800, maxDpr: 1.5 },
  high: { shadowSize: 2048, msaa: 4, bloom: true, cloudOctaves: 4, renderScale: 1, drawDistance: 900, particles: 1500, maxDpr: 2 },
  ultra: { shadowSize: 4096, msaa: 4, bloom: true, cloudOctaves: 5, renderScale: 1, drawDistance: 1400, particles: 2500, maxDpr: 3 },
};

export interface Environment {
  sunDir: Vec3;
  sunColor: [number, number, number];
  skyTop: [number, number, number];
  skyHorizon: [number, number, number];
  skyBottom: [number, number, number];
  ambientSky: [number, number, number];
  ambientGround: [number, number, number];
  fogColor: [number, number, number];
  fogDensity: number;
  fogHeight: number;
  fogStart: number;
  clouds: number;
  night: number;
  water?: { level: number; deep: [number, number, number]; shallow: [number, number, number]; wave: number };
  /** 影側の色味（既定は少し青紫） */
  shadeTint?: [number, number, number];
  /** 遠景：mode 1=山並み 2=ビル群 3=島影、color、高さ（視線の仰角、0.03〜0.12程度） */
  ridge?: { mode: number; color: [number, number, number]; height: number };
}

export class GPUMesh {
  vao!: WebGLVertexArrayObject;
  count = 0;
  center: [number, number, number] = [0, 0, 0];
  radius = 1;
  instanced = false;
  instanceCount = 0;
  buffers: WebGLBuffer[] = [];
  castShadow = true;
  sway = 0;
  disposed = false;
}

export interface SignMesh {
  vao: WebGLVertexArrayObject;
  tex: WebGLTexture;
  buffers: WebGLBuffer[];
  count: number;
}

export class Camera {
  pos = new Vec3(0, 5, 10);
  quat = new Quat();
  fov = 70;
  near = 0.1;
  far = 1500;
  aspect = 1;
  view = mat4.create();
  proj = mat4.create();
  viewProj = mat4.create();
  invViewProj = mat4.create();
  frustum = new Frustum();
  right = new Vec3(1, 0, 0);
  up = new Vec3(0, 1, 0);
  forward = new Vec3(0, 0, -1);
  private m = mat4.create();
  lookAt(target: Vec3, up = new Vec3(0, 1, 0)) {
    mat4.lookAt(this.view, this.pos, target, up);
    // view 行列から quat を再構成
    const m = this.view;
    const r00 = m[0], r01 = m[4], r02 = m[8], r10 = m[1], r11 = m[5], r12 = m[9], r20 = m[2], r21 = m[6], r22 = m[10];
    // camera world rotation = transpose(view rot)
    const a00 = r00, a01 = r10, a02 = r20, a10 = r01, a11 = r11, a12 = r21, a20 = r02, a21 = r12, a22 = r22;
    const tr = a00 + a11 + a22;
    const q = this.quat;
    if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q.set((a21 - a12) * s, (a02 - a20) * s, (a10 - a01) * s, 0.25 / s); }
    else if (a00 > a11 && a00 > a22) { const s = 2 * Math.sqrt(1 + a00 - a11 - a22); q.set(0.25 * s, (a01 + a10) / s, (a02 + a20) / s, (a21 - a12) / s); }
    else if (a11 > a22) { const s = 2 * Math.sqrt(1 + a11 - a00 - a22); q.set((a01 + a10) / s, 0.25 * s, (a12 + a21) / s, (a02 - a20) / s); }
    else { const s = 2 * Math.sqrt(1 + a22 - a00 - a11); q.set((a02 + a20) / s, (a12 + a21) / s, 0.25 * s, (a10 - a01) / s); }
    q.normalize();
    this.updateFromQuat(false);
  }
  updateFromQuat(rebuildView = true) {
    if (rebuildView) {
      mat4.compose(this.m, this.pos, this.quat);
      mat4.invert(this.view, this.m);
    }
    this.right.set(1, 0, 0).applyQuat(this.quat);
    this.up.set(0, 1, 0).applyQuat(this.quat);
    this.forward.set(0, 0, -1).applyQuat(this.quat);
  }
  updateMatrices() {
    mat4.perspective(this.proj, (this.fov * Math.PI) / 180, this.aspect, this.near, this.far);
    mat4.multiply(this.viewProj, this.proj, this.view);
    mat4.invert(this.invViewProj, this.viewProj);
    this.frustum.setFromMatrix(this.viewProj);
  }
  /** ワールド座標 → スクリーン(0..1)。背面なら null */
  project(p: Vec3, out: { x: number; y: number; z: number }) {
    const m = this.viewProj;
    const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12];
    const y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13];
    const w = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15];
    out.x = (x / w) * 0.5 + 0.5; out.y = 1 - ((y / w) * 0.5 + 0.5); out.z = w;
    return w > 0.01;
  }
}

interface DrawItem {
  mesh: GPUMesh;
  model: Mat4;
  tint: [number, number, number, number];
  emis: number;
  flash: number;
  shadow: boolean;
}

interface Program { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null>; }

export class Renderer {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  quality: QualitySettings = QUALITY_PRESETS.high;
  qualityName: Quality = 'high';
  dynamicScale = 1;
  width = 1;
  height = 1;
  time = 0;
  motionBlur = 0;
  radialBlur = 0;
  overlay: [number, number, number, number] = [0, 0, 0, 0];
  saturation = 1.07;
  vignette = 0.6;
  drawCalls = 0;
  /** 直前のフレームで描画対象に登録された物体数 */
  lastObjects = 0;
  triangles = 0;

  private progMain!: Program;
  private progMainInst!: Program;
  private progDepth!: Program;
  private progDepthInst!: Program;
  private progSky!: Program;
  private progWater!: Program;
  private progParticle!: Program;
  private progSign!: Program;
  private progBright!: Program;
  private progBlur!: Program;
  private progPost!: Program;
  private progCopy!: Program;
  private emptyVao!: WebGLVertexArrayObject;

  private opaque: DrawItem[] = [];
  private additive: DrawItem[] = [];
  private translucent: DrawItem[] = [];
  private signs: { mesh: SignMesh; model: Mat4; offset: [number, number]; bright: number }[] = [];
  private itemPool: DrawItem[] = [];
  private poolIdx = 0;
  private matPool: Mat4[] = [];
  private matIdx = 0;
  private identity = mat4.create();

  // シャドウ
  private shadowFbo: WebGLFramebuffer | null = null;
  private shadowTex: WebGLTexture | null = null;
  private shadowSizeCur = 0;
  private shadowMat = mat4.create();
  private lightView = mat4.create();
  private lightProj = mat4.create();
  private lightVP = mat4.create();
  shadowFocus = new Vec3();
  shadowRange = 90;
  private biasMat = mat4.create();

  // ポスト
  private sceneFbo: WebGLFramebuffer | null = null;
  private sceneTex: WebGLTexture | null = null;
  /** シーンの深度（輪郭線のためにテクスチャで持つ） */
  private sceneDepth: WebGLTexture | null = null;
  private camNear = 0.1;
  private camFar = 1500;
  /** トゥーン調の輪郭線の強さ（0 で無効） */
  outline = 1.25;
  private msaaFbo: WebGLFramebuffer | null = null;
  private msaaColor: WebGLRenderbuffer | null = null;
  private msaaDepth: WebGLRenderbuffer | null = null;
  private bloomFbo: (WebGLFramebuffer | null)[] = [null, null];
  private bloomTex: (WebGLTexture | null)[] = [null, null];
  private histFbo: (WebGLFramebuffer | null)[] = [null, null];
  private histTex: (WebGLTexture | null)[] = [null, null];
  private histIdx = 0;
  private fbW = 0;
  private fbH = 0;
  private fbMsaa = -1;

  // 水面
  private waterMesh: GPUMesh | null = null;

  // パーティクル
  private particleVao!: WebGLVertexArrayObject;
  private particleBuf!: WebGLBuffer;
  particleData = new Float32Array(4000 * 8);
  particleCount = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 がサポートされていません');
    this.gl = gl;
    this.initPrograms();
    this.emptyVao = gl.createVertexArray()!;
    this.initWater();
    this.initParticles();
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    // biasMat: NDC(-1..1) → テクスチャ(0..1) はシェーダ側で実施
  }

  // ---------------- シェーダ ----------------
  private compile(vs: string, fs: string, defines: string[] = []): Program {
    const gl = this.gl;
    const inject = (src: string) => src.replace('#version 300 es', '#version 300 es\n' + defines.map((d) => `#define ${d}`).join('\n'));
    const mk = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, inject(src));
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s) + '\n' + src.slice(0, 200));
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
    const u: Record<string, WebGLUniformLocation | null> = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i)!;
      u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }
  private initPrograms() {
    this.progMain = this.compile(S.MAIN_VS, S.MAIN_FS);
    this.progMainInst = this.compile(S.MAIN_VS, S.MAIN_FS, ['INSTANCED']);
    this.progDepth = this.compile(S.DEPTH_VS, S.DEPTH_FS);
    this.progDepthInst = this.compile(S.DEPTH_VS, S.DEPTH_FS, ['INSTANCED']);
    this.progSky = this.compile(S.FULLSCREEN_VS, S.SKY_FS);
    this.progWater = this.compile(S.WATER_VS, S.WATER_FS);
    this.progParticle = this.compile(S.PARTICLE_VS, S.PARTICLE_FS);
    this.progSign = this.compile(S.SIGN_VS, S.SIGN_FS);
    this.progBright = this.compile(S.FULLSCREEN_VS, S.BRIGHT_FS);
    this.progBlur = this.compile(S.FULLSCREEN_VS, S.BLUR_FS);
    this.progPost = this.compile(S.FULLSCREEN_VS, S.POST_FS);
    this.progCopy = this.compile(S.FULLSCREEN_VS, S.COPY_FS);
  }

  // ---------------- メッシュ ----------------
  createMesh(data: MeshData, instances?: Float32Array): GPUMesh {
    const gl = this.gl;
    const m = new GPUMesh();
    m.vao = gl.createVertexArray()!;
    gl.bindVertexArray(m.vao);
    const buf = (target: number, arr: ArrayBufferView) => {
      const b = gl.createBuffer()!; gl.bindBuffer(target, b); gl.bufferData(target, arr, gl.STATIC_DRAW); m.buffers.push(b); return b;
    };
    buf(gl.ARRAY_BUFFER, data.positions);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    buf(gl.ARRAY_BUFFER, data.normals);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    buf(gl.ARRAY_BUFFER, data.colors);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    if (instances) {
      buf(gl.ARRAY_BUFFER, instances);
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(3 + i);
        gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, 64, i * 16);
        gl.vertexAttribDivisor(3 + i, 1);
      }
      m.instanced = true;
      m.instanceCount = instances.length / 16;
      // インスタンス全体の包含球
      let minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
      for (let i = 0; i < instances.length; i += 16) {
        const x = instances[i + 12], y = instances[i + 13], z = instances[i + 14];
        minx = Math.min(minx, x); miny = Math.min(miny, y); minz = Math.min(minz, z);
        maxx = Math.max(maxx, x); maxy = Math.max(maxy, y); maxz = Math.max(maxz, z);
      }
      m.center = [(minx + maxx) / 2, (miny + maxy) / 2, (minz + maxz) / 2];
      m.radius = Math.hypot(maxx - minx, maxy - miny, maxz - minz) / 2 + data.radius * 3;
    } else {
      m.center = data.center; m.radius = data.radius;
    }
    buf(gl.ELEMENT_ARRAY_BUFFER, data.indices);
    m.count = data.indices.length;
    gl.bindVertexArray(null);
    return m;
  }
  disposeMesh(m: GPUMesh) {
    if (m.disposed) return;
    const gl = this.gl;
    for (const b of m.buffers) gl.deleteBuffer(b);
    gl.deleteVertexArray(m.vao);
    m.disposed = true;
  }
  /** テクスチャ付き看板（w×h、Z方向を向く） */
  createSign(w: number, h: number, source: HTMLCanvasElement, uRepeat = 1): SignMesh {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const x = w / 2, y = h / 2;
    const pos = new Float32Array([-x, -y, 0, x, -y, 0, x, y, 0, -x, y, 0]);
    const uv = new Float32Array([0, 1, uRepeat, 1, uRepeat, 0, 0, 0]);
    const b1 = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b1); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const b2 = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b2); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    const b3 = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b3); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    return { vao, tex, buffers: [b1, b2, b3], count: 6 };
  }
  private heightTex: WebGLTexture | null = null;
  private dummyHT: WebGLTexture | null = null;
  /** [size(m), 解像度n] */
  private heightInfo: [number, number] = [1, 1];
  /** 地形の高さマップ（(n+1)^2・-size/2 から等間隔）を水面の表現に使う */
  setHeightMap(h: Float32Array | null, n: number, size: number) {
    const gl = this.gl;
    if (this.heightTex) { gl.deleteTexture(this.heightTex); this.heightTex = null; }
    if (!h) return;
    this.heightTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, n + 1, n + 1, 0, gl.RED, gl.FLOAT, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.heightInfo = [size, n];
  }
  private dummyHeightTex() {
    if (this.dummyHT) return this.dummyHT;
    const gl = this.gl;
    this.dummyHT = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.dummyHT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 1, 1, 0, gl.RED, gl.FLOAT, new Float32Array([-1000]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return this.dummyHT;
  }
  /** 看板テクスチャの差し替え（大型モニターなど） */
  updateSign(s: SignMesh, source: HTMLCanvasElement) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, s.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  disposeSign(s: SignMesh) {
    const gl = this.gl;
    s.buffers.forEach((b) => gl.deleteBuffer(b));
    gl.deleteVertexArray(s.vao);
    gl.deleteTexture(s.tex);
  }

  // ---------------- 描画キュー ----------------
  private mat(src?: Mat4) {
    let m = this.matPool[this.matIdx];
    if (!m) { m = mat4.create(); this.matPool.push(m); }
    this.matIdx++;
    if (src) m.set(src); else mat4.identity(m);
    return m;
  }
  private item(mesh: GPUMesh, model: Mat4 | undefined, tint?: number[], emis = 1, flash = 0, shadow = true): DrawItem {
    let it = this.itemPool[this.poolIdx];
    if (!it) { it = { mesh, model: this.identity, tint: [1, 1, 1, 1], emis: 1, flash: 0, shadow: true }; this.itemPool.push(it); }
    this.poolIdx++;
    it.mesh = mesh;
    it.model = model ? this.mat(model) : this.identity;
    if (tint) { it.tint[0] = tint[0]; it.tint[1] = tint[1]; it.tint[2] = tint[2]; it.tint[3] = tint[3] ?? 1; }
    else { it.tint[0] = it.tint[1] = it.tint[2] = it.tint[3] = 1; }
    it.emis = emis; it.flash = flash; it.shadow = shadow && mesh.castShadow;
    return it;
  }
  draw(mesh: GPUMesh, model?: Mat4, tint?: number[], emis = 1, flash = 0, shadow = true) {
    if (mesh.disposed) return;
    this.opaque.push(this.item(mesh, model, tint, emis, flash, shadow));
  }
  drawAdditive(mesh: GPUMesh, model?: Mat4, tint?: number[], emis = 1) {
    if (mesh.disposed) return;
    this.additive.push(this.item(mesh, model, tint, emis, 0, false));
  }
  drawTranslucent(mesh: GPUMesh, model?: Mat4, tint?: number[], emis = 1) {
    if (mesh.disposed) return;
    this.translucent.push(this.item(mesh, model, tint, emis, 0, false));
  }
  drawSign(mesh: SignMesh, model: Mat4, offset: [number, number] = [0, 0], bright = 1.3) {
    this.signs.push({ mesh, model: this.mat(model), offset, bright });
  }
  addParticle(x: number, y: number, z: number, size: number, r: number, g: number, b: number, a: number) {
    if (this.particleCount >= Math.min(4000, this.quality.particles)) return;
    const o = this.particleCount * 8, d = this.particleData;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a;
    this.particleCount++;
  }

  // ---------------- 解像度・品質 ----------------
  setQuality(q: Quality) { this.qualityName = q; this.quality = QUALITY_PRESETS[q]; this.dynamicScale = 1; }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.maxDpr);
    const scale = dpr * this.quality.renderScale * this.dynamicScale;
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * scale));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * scale));
    if (w !== this.canvas.width || h !== this.canvas.height) { this.canvas.width = w; this.canvas.height = h; }
    this.width = w; this.height = h;
  }
  private makeTex(w: number, h: number, linear = true) {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  private fboFor(tex: WebGLTexture, depth?: WebGLRenderbuffer | null) {
    const gl = this.gl;
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    return f;
  }
  private ensureTargets() {
    const gl = this.gl;
    const msaa = Math.min(this.quality.msaa, gl.getParameter(gl.MAX_SAMPLES) as number);
    if (this.fbW === this.width && this.fbH === this.height && this.fbMsaa === msaa) return;
    // 解放
    [this.sceneFbo, this.msaaFbo, ...this.bloomFbo, ...this.histFbo].forEach((f) => f && gl.deleteFramebuffer(f));
    [this.sceneTex, ...this.bloomTex, ...this.histTex].forEach((t) => t && gl.deleteTexture(t));
    if (this.sceneDepth) gl.deleteTexture(this.sceneDepth);
    [this.msaaColor, this.msaaDepth].forEach((r) => r && gl.deleteRenderbuffer(r));
    const w = this.width, h = this.height;
    this.sceneTex = this.makeTex(w, h);
    this.sceneDepth = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.sceneDepth);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.sceneFbo = this.fboFor(this.sceneTex, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sceneDepth, 0);
    if (msaa > 1) {
      this.msaaFbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFbo);
      this.msaaColor = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaColor);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaa, gl.RGBA8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msaaColor);
      this.msaaDepth = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaDepth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaa, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.msaaDepth);
    } else { this.msaaFbo = null; this.msaaColor = null; this.msaaDepth = null; }
    const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2);
    for (let i = 0; i < 2; i++) {
      this.bloomTex[i] = this.makeTex(bw, bh);
      this.bloomFbo[i] = this.fboFor(this.bloomTex[i]!);
      this.histTex[i] = this.makeTex(w, h);
      this.histFbo[i] = this.fboFor(this.histTex[i]!);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fbW = w; this.fbH = h; this.fbMsaa = msaa;
  }
  private ensureShadow() {
    const gl = this.gl;
    const size = this.quality.shadowSize;
    if (size === this.shadowSizeCur) return;
    if (this.shadowFbo) gl.deleteFramebuffer(this.shadowFbo);
    if (this.shadowTex) gl.deleteTexture(this.shadowTex);
    this.shadowFbo = null; this.shadowTex = null;
    this.shadowSizeCur = size;
    if (!size) return;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.shadowFbo = f; this.shadowTex = t;
  }

  private initWater() {
    const N = 96, size = 2400;
    const pos: number[] = [], idx: number[] = [];
    // 中心ほど細かいグリッド
    const coord = (i: number) => { const t = i / N * 2 - 1; return Math.sign(t) * Math.pow(Math.abs(t), 1.8) * size / 2; };
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pos.push(coord(i), 0, coord(j));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const gl = this.gl;
    const m = new GPUMesh();
    m.vao = gl.createVertexArray()!;
    gl.bindVertexArray(m.vao);
    const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    m.count = idx.length;
    this.waterMesh = m;
  }
  private initParticles() {
    const gl = this.gl;
    this.particleVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.particleVao);
    const cb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.particleBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
  }

  // ---------------- フレーム描画 ----------------
  render(cam: Camera, env: Environment) {
    const gl = this.gl;
    this.resize();
    this.ensureTargets();
    this.ensureShadow();
    cam.aspect = this.width / this.height;
    cam.far = Math.max(this.quality.drawDistance * 1.6, 600);
    this.camNear = cam.near; this.camFar = cam.far;
    cam.updateMatrices();
    this.drawCalls = 0; this.triangles = 0;

    // ---- Shadow pass ----
    const shadowOn = !!this.shadowFbo;
    if (shadowOn) {
      const r = this.shadowRange;
      const f = this.shadowFocus;
      // テクセル単位でスナップしてチラつきを抑える
      const texel = (r * 2) / this.shadowSizeCur;
      const sd = env.sunDir;
      const eye = new Vec3(f.x + sd.x * 300, f.y + sd.y * 300, f.z + sd.z * 300);
      mat4.lookAt(this.lightView, eye, f, Math.abs(sd.y) > 0.99 ? new Vec3(0, 0, 1) : new Vec3(0, 1, 0));
      // スナップ
      const lx = this.lightView[12], ly = this.lightView[13];
      this.lightView[12] = Math.round(lx / texel) * texel;
      this.lightView[13] = Math.round(ly / texel) * texel;
      mat4.ortho(this.lightProj, -r, r, -r, r, 50, 600);
      mat4.multiply(this.lightVP, this.lightProj, this.lightView);
      this.shadowMat.set(this.lightVP);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, this.shadowSizeCur, this.shadowSizeCur);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.colorMask(false, false, false, false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3);
      gl.disable(gl.CULL_FACE);
      for (const it of this.opaque) {
        if (!it.shadow) continue;
        const m = it.mesh;
        const c = this.worldCenter(it);
        if (Math.abs(c[0] - f.x) > r + c[3] * 1.5 + 40 || Math.abs(c[2] - f.z) > r + c[3] * 1.5 + 40) continue;
        const prog = m.instanced ? this.progDepthInst : this.progDepth;
        gl.useProgram(prog.p);
        gl.uniformMatrix4fv(prog.u.uViewProj, false, this.lightVP);
        gl.uniformMatrix4fv(prog.u.uModel, false, it.model);
        gl.bindVertexArray(m.vao);
        if (m.instanced) gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0, m.instanceCount);
        else gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
        this.drawCalls++;
      }
      gl.enable(gl.CULL_FACE);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
    }

    // ---- Main pass ----
    const target = this.msaaFbo || this.sceneFbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(env.fogColor[0], env.fogColor[1], env.fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const fogV = [env.fogDensity, env.fogHeight, env.fogStart];
    const setCommon = (prog: Program) => {
      const u = prog.u;
      gl.uniformMatrix4fv(u.uViewProj, false, cam.viewProj);
      gl.uniformMatrix4fv(u.uShadowMat, false, this.shadowMat);
      gl.uniform3f(u.uSunDir, env.sunDir.x, env.sunDir.y, env.sunDir.z);
      gl.uniform3fv(u.uSunCol, env.sunColor);
      gl.uniform3fv(u.uSkyCol, env.ambientSky);
      gl.uniform3fv(u.uGroundCol, env.ambientGround);
      gl.uniform3fv(u.uFogCol, env.fogColor);
      gl.uniform3fv(u.uFog, fogV);
      gl.uniform3f(u.uCamPos, cam.pos.x, cam.pos.y, cam.pos.z);
      gl.uniform1f(u.uShadowOn, shadowOn ? 1 : 0);
      gl.uniform1f(u.uTime, this.time);
      gl.uniform1i(u.uShadowMap, 0);
      gl.uniform3fv(u.uShadeTint, env.shadeTint || [0.92, 0.95, 1.12]);
      gl.uniform1f(u.uDetail, this.qualityName === 'low' ? 0 : 1);
    };
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    // 空いているテクスチャユニットでもシャドウサンプラが不正にならないよう、影なしでもダミー
    if (!shadowOn) this.bindDummyShadow();
    for (const prog of [this.progMain, this.progMainInst]) { gl.useProgram(prog.p); setCommon(prog); }
    const dd = this.quality.drawDistance;
    let lastProg: Program | null = null;
    const drawList = (list: DrawItem[]) => {
      for (const it of list) {
        const m = it.mesh;
        const c = this.worldCenter(it);
        if (!cam.frustum.intersectsSphere(c[0], c[1], c[2], c[3])) continue;
        const dist = Math.hypot(c[0] - cam.pos.x, c[1] - cam.pos.y, c[2] - cam.pos.z) - c[3];
        if (dist > dd) continue;
        const prog = m.instanced ? this.progMainInst : this.progMain;
        if (prog !== lastProg) { gl.useProgram(prog.p); lastProg = prog; }
        gl.uniformMatrix4fv(prog.u.uModel, false, it.model);
        gl.uniform4fv(prog.u.uTint, it.tint);
        gl.uniform1f(prog.u.uEmis, it.emis);
        gl.uniform1f(prog.u.uFlash, it.flash);
        gl.uniform1f(prog.u.uSway, m.sway);
        gl.bindVertexArray(m.vao);
        if (m.instanced) gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0, m.instanceCount);
        else gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
        this.drawCalls++;
        this.triangles += (m.count / 3) * (m.instanced ? m.instanceCount : 1);
      }
    };
    drawList(this.opaque);

    // ---- Sky ----
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    {
      const p = this.progSky; gl.useProgram(p.p);
      // 空は深度1.0に描くため、far を無限遠扱いにした逆行列を使う
      gl.uniformMatrix4fv(p.u.uInvViewProj, false, cam.invViewProj);
      gl.uniform3f(p.u.uSunDir, env.sunDir.x, env.sunDir.y, env.sunDir.z);
      gl.uniform3fv(p.u.uSunCol, env.sunColor);
      gl.uniform3fv(p.u.uTop, env.skyTop);
      gl.uniform3fv(p.u.uHorizon, env.skyHorizon);
      gl.uniform3fv(p.u.uBottom, env.skyBottom);
      gl.uniform1f(p.u.uTime, this.time);
      gl.uniform1f(p.u.uClouds, env.clouds);
      gl.uniform1f(p.u.uNight, env.night);
      gl.uniform1f(p.u.uCloudQ, this.quality.cloudOctaves);
      const rg = env.ridge;
      gl.uniform4f(p.u.uRidge, rg ? rg.color[0] : 0, rg ? rg.color[1] : 0, rg ? rg.color[2] : 0, rg ? rg.mode : 0);
      gl.uniform1f(p.u.uRidgeH, rg ? rg.height : 0);
      gl.bindVertexArray(this.emptyVao);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.CULL_FACE);
      this.drawCalls++;
    }
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);

    gl.enable(gl.BLEND);
    // ---- Water ----
    if (env.water && this.waterMesh) {
      const p = this.progWater; gl.useProgram(p.p);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(p.u.uViewProj, false, cam.viewProj);
      const snap = 20;
      gl.uniform3f(p.u.uOffset, Math.round(cam.pos.x / snap) * snap, env.water.level, Math.round(cam.pos.z / snap) * snap);
      gl.uniform1f(p.u.uTime, this.time);
      gl.uniform1f(p.u.uWave, env.water.wave);
      gl.uniform3f(p.u.uCamPos, cam.pos.x, cam.pos.y, cam.pos.z);
      gl.uniform3f(p.u.uSunDir, env.sunDir.x, env.sunDir.y, env.sunDir.z);
      gl.uniform3fv(p.u.uSunCol, env.sunColor);
      gl.uniform3fv(p.u.uDeep, env.water.deep);
      gl.uniform3fv(p.u.uShallow, env.water.shallow);
      gl.uniform3fv(p.u.uSkyCol, env.skyHorizon);
      gl.uniform3fv(p.u.uFogCol, env.fogColor);
      gl.uniform3fv(p.u.uFog, fogV);
      // 地形の高さ（浅瀬の色・波打ち際の泡）
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.heightTex || this.dummyHeightTex());
      gl.uniform1i(p.u.uHeight, 2);
      gl.uniform3f(p.u.uHeightMap, this.heightInfo[0], this.heightInfo[1], this.heightTex ? 1 : 0);
      gl.uniform1f(p.u.uWaterLevel, env.water.level);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindVertexArray(this.waterMesh.vao);
      gl.drawElements(gl.TRIANGLES, this.waterMesh.count, gl.UNSIGNED_INT, 0);
      this.drawCalls++;
    }
    // ---- 半透明 ----
    if (this.translucent.length) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      lastProg = null;
      drawList(this.translucent);
      gl.depthMask(true);
    }
    // ---- 看板 ----
    if (this.signs.length) {
      const p = this.progSign; gl.useProgram(p.p);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(p.u.uViewProj, false, cam.viewProj);
      gl.uniform3f(p.u.uCamPos, cam.pos.x, cam.pos.y, cam.pos.z);
      gl.uniform3fv(p.u.uFogCol, env.fogColor);
      gl.uniform3fv(p.u.uFog, fogV);
      gl.uniform1i(p.u.uTex, 1);
      gl.activeTexture(gl.TEXTURE1);
      gl.disable(gl.CULL_FACE);
      for (const s of this.signs) {
        const mm = s.model;
        if (!cam.frustum.intersectsSphere(mm[12], mm[13], mm[14], 30)) continue;
        gl.bindTexture(gl.TEXTURE_2D, s.mesh.tex);
        gl.uniformMatrix4fv(p.u.uModel, false, s.model);
        gl.uniform2fv(p.u.uOffset, s.offset);
        gl.uniform1f(p.u.uBright, s.bright);
        gl.bindVertexArray(s.mesh.vao);
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
        this.drawCalls++;
      }
      gl.enable(gl.CULL_FACE);
      gl.activeTexture(gl.TEXTURE0);
    }
    // ---- 加算 ----
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    if (this.additive.length) {
      lastProg = null;
      gl.disable(gl.CULL_FACE);
      drawList(this.additive);
      gl.enable(gl.CULL_FACE);
    }
    if (this.particleCount > 0) {
      const p = this.progParticle; gl.useProgram(p.p);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // 事前乗算
      gl.uniformMatrix4fv(p.u.uViewProj, false, cam.viewProj);
      gl.uniform3f(p.u.uCamRight, cam.right.x, cam.right.y, cam.right.z);
      gl.uniform3f(p.u.uCamUp, cam.up.x, cam.up.y, cam.up.z);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleData, 0, this.particleCount * 8);
      gl.bindVertexArray(this.particleVao);
      gl.disable(gl.CULL_FACE);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.particleCount);
      gl.enable(gl.CULL_FACE);
      this.drawCalls++;
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);

    // ---- Resolve MSAA ----
    if (this.msaaFbo) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaaFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sceneFbo);
      gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }
    this.postProcess();
    // リセット
    this.lastObjects = this.opaque.length + this.additive.length + this.translucent.length + this.signs.length;
    this.opaque.length = 0; this.additive.length = 0; this.translucent.length = 0; this.signs.length = 0;
    this.poolIdx = 0; this.matIdx = 0; this.particleCount = 0;
  }

  private dummyShadow: WebGLTexture | null = null;
  private bindDummyShadow() {
    const gl = this.gl;
    if (!this.dummyShadow) {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 1, 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      this.dummyShadow = t;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.dummyShadow);
  }

  private wc: [number, number, number, number] = [0, 0, 0, 0];
  private worldCenter(it: DrawItem) {
    const m = it.model, c = it.mesh.center;
    const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
    this.wc[0] = m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12];
    this.wc[1] = m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13];
    this.wc[2] = m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14];
    this.wc[3] = it.mesh.radius * Math.max(sx, sy, sz);
    return this.wc;
  }

  private fullscreen(prog: Program) {
    const gl = this.gl;
    gl.useProgram(prog.p);
    gl.bindVertexArray(this.emptyVao);
    return prog.u;
  }
  private postProcess() {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    const bloomOn = this.quality.bloom;
    const bw = Math.max(1, this.width >> 2), bh = Math.max(1, this.height >> 2);
    if (bloomOn) {
      gl.viewport(0, 0, bw, bh);
      let u = this.fullscreen(this.progBright);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFbo[0]);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.uniform1i(u.uTex, 0); gl.uniform1f(u.uThreshold, 0.93);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      u = this.fullscreen(this.progBlur);
      for (let i = 0; i < 2; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFbo[1]);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomTex[0]);
        gl.uniform2f(u.uDir, 1 / bw, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFbo[0]);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomTex[1]);
        gl.uniform2f(u.uDir, 0, 1 / bh); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    const useHist = this.motionBlur > 0.001;
    const outFbo = useHist ? this.histFbo[this.histIdx] : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
    gl.viewport(0, 0, this.width, this.height);
    const u = this.fullscreen(this.progPost);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bloomTex[0]);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.histTex[1 - this.histIdx]);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.sceneDepth);
    gl.uniform1i(u.uScene, 0); gl.uniform1i(u.uBloom, 1); gl.uniform1i(u.uHistory, 2); gl.uniform1i(u.uDepth, 3);
    gl.uniform2f(u.uNearFar, this.camNear, this.camFar);
    gl.uniform2f(u.uTexel, 1 / this.width, 1 / this.height);
    gl.uniform1f(u.uOutline, this.outline);
    // MSAA の無い画質（省電力・標準）は、ポスト処理で軽いアンチエイリアス（FXAA）
    gl.uniform1f(u.uFxaa, this.quality.msaa ? 0 : 1);
    gl.uniform1f(u.uBloomOn, bloomOn ? 1 : 0);
    gl.uniform1f(u.uBlur, useHist ? this.motionBlur : 0);
    gl.uniform1f(u.uRadial, this.radialBlur);
    gl.uniform4fv(u.uOverlay, this.overlay);
    gl.uniform1f(u.uVignette, this.vignette);
    gl.uniform1f(u.uSat, this.saturation);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (useHist) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const c = this.fullscreen(this.progCopy);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.histTex[this.histIdx]);
      gl.uniform1i(c.uTex, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.histIdx = 1 - this.histIdx;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }

  /** 現在の画面を画像として取得（空撮機能） */
  capture(type = 'image/jpeg', quality = 0.9): string {
    return this.canvas.toDataURL(type, quality);
  }
}
