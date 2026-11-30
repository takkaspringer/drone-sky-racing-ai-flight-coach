// =============================================================
//  shaders.ts — GLSL ES 3.00 シェーダ
// =============================================================

export const MAIN_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec4 aCol;
#ifdef INSTANCED
layout(location=3) in vec4 aI0;
layout(location=4) in vec4 aI1;
layout(location=5) in vec4 aI2;
layout(location=6) in vec4 aI3;
#endif
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat4 uShadowMat;
uniform float uTime;
uniform float uSway;
out vec3 vWPos;
out vec3 vNor;
out vec4 vCol;
out vec4 vShadow;
void main(){
  mat4 M = uModel;
#ifdef INSTANCED
  M = M * mat4(aI0, aI1, aI2, aI3);
#endif
  vec4 wp = M * vec4(aPos, 1.0);
  if (uSway > 0.0) {
    float h = max(aPos.y, 0.0);
    float ph = M[3].x * 0.13 + M[3].z * 0.17;
    wp.x += sin(uTime * 1.3 + ph) * h * h * 0.004 * uSway;
    wp.z += cos(uTime * 1.1 + ph) * h * h * 0.003 * uSway;
  }
  vWPos = wp.xyz;
  vNor = mat3(M) * aNor;
  vCol = aCol;
  vShadow = uShadowMat * wp;
  gl_Position = uViewProj * wp;
}`;

export const MAIN_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWPos;
in vec3 vNor;
in vec4 vCol;
in vec4 vShadow;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform vec3 uShadeTint; // 影側の色味（青紫寄りにするとトゥーンらしくなる）
uniform vec3 uCamPos;
uniform vec3 uFog;      // x: 密度, y: 高さ減衰, z: 霧開始距離
uniform vec4 uTint;
uniform float uEmis;    // 発光倍率
uniform float uShadowOn;
uniform float uFlash;   // ヒット時の白フラッシュ
uniform float uDetail;  // 面の細かな色ムラ（品質中以上）
uniform sampler2DShadow uShadowMap;
out vec4 outColor;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

float getShadow(vec3 n){
  if (uShadowOn < 0.5) return 1.0;
  vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float bias = 0.0012 + 0.002 * (1.0 - max(dot(n, uSunDir), 0.0));
  p.z -= bias;
  vec2 ts = 1.0 / vec2(textureSize(uShadowMap, 0));
  float s = 0.0;
  s += texture(uShadowMap, p + vec3(-0.5, -0.5, 0.0) * vec3(ts, 1.0));
  s += texture(uShadowMap, p + vec3( 0.5, -0.5, 0.0) * vec3(ts, 1.0));
  s += texture(uShadowMap, p + vec3(-0.5,  0.5, 0.0) * vec3(ts, 1.0));
  s += texture(uShadowMap, p + vec3( 0.5,  0.5, 0.0) * vec3(ts, 1.0));
  vec2 e = smoothstep(0.0, 0.06, p.xy) * smoothstep(1.0, 0.94, p.xy);
  return mix(1.0, s * 0.25, e.x * e.y);
}

void main(){
  vec3 n = normalize(vNor);
  if (!gl_FrontFacing) n = -n;
  vec3 base = vCol.rgb * uTint.rgb;
  float e = vCol.a * uEmis;
  // 鮮やかすぎる緑（芝・草）は少しだけ彩度を落として目にやさしく（スマホの小さな画面で特にぎらつく）
  {
    float mxC = max(base.r, max(base.g, base.b)), mnC = min(base.r, min(base.g, base.b));
    float greenish = step(base.r, base.g) * step(base.b, base.g) * smoothstep(0.25, 0.55, (mxC - mnC) / max(mxC, 1e-3));
    float lum = dot(base, vec3(0.299, 0.587, 0.114));
    base = mix(base, mix(vec3(lum), base, 0.78) * vec3(1.02, 0.97, 0.98), greenish * (1.0 - step(0.05, e)));
  }
  // 上向きの面に、ごく弱い2段階の色ムラ（芝・屋根・地面の質感）
  if (uDetail > 0.0 && e < 0.05) {
    float up = smoothstep(0.55, 0.9, n.y);
    float dn = vnoise(vWPos.xz * 0.21) * 0.6 + vnoise(vWPos.xz * 1.3) * 0.4;
    base *= 1.0 + (dn - 0.5) * 0.22 * up * uDetail;
  }
  float ndl = dot(n, uSunDir);
  float sh = getShadow(n);
  // セル調：境界をやや締めた2階調＋柔らかい回り込み
  // トゥーン：日なたと影の境目をくっきり（2 階調）＋日を正面に受ける面にもう 1 段の明るさ
  // 上向きの広い面（地面・屋根）は境目を少しやわらかく：起伏でまだらな影の島ができないように
  float upF = smoothstep(0.45, 0.95, n.y);
  float lit = smoothstep(-0.04 * upF, 0.06 + 0.22 * upF, ndl) * sh;
  float band = smoothstep(0.42 - 0.1 * upF, 0.48 + 0.1 * upF, ndl) * sh;
  float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
  vec3 hemi = mix(uGroundCol, uSkyCol, n.y * 0.5 + 0.5);
  // 影側：上向きの面は空の光をより受ける（影が重く沈まない）
  vec3 shade = hemi * mix(uShadeTint, vec3(1.0), 0.18 * upF);
  vec3 V = normalize(uCamPos - vWPos);
  vec3 H = normalize(V + uSunDir);
  float spec = smoothstep(0.55, 0.75, pow(max(dot(n, H), 0.0), 48.0)) * 0.22 * lit;
  float fr = 1.0 - max(dot(n, V), 0.0);
  // 輪郭光は立っている面だけ（上向きの地面に掛かると、低い視点で地面全体が水色に白っぽくなる）
  float rim = smoothstep(0.62, 0.92, fr) * (0.25 + 0.35 * wrap) * (1.0 - smoothstep(0.55, 0.9, n.y));
  vec3 col = base * (shade + uSunCol * (lit * 0.8 + band * 0.14 + wrap * 0.06)) + uSunCol * spec + (uSkyCol + 0.15) * rim * 0.45;
  col = mix(col, base * (1.2 + e * 0.8), clamp(e, 0.0, 1.0));
  col = mix(col, vec3(1.0), uFlash);
  // 空気遠近法：遠くほど空色へ。太陽方向は暖かく霞む
  float d = length(vWPos - uCamPos);
  float f = 1.0 - exp(-max(d - uFog.z, 0.0) * uFog.x);
  f *= exp(-max(vWPos.y, 0.0) * uFog.y) * 0.85 + 0.15;
  float sunAmt = pow(max(dot(-V, uSunDir), 0.0), 6.0);
  vec3 fogC = mix(uFogCol, uFogCol * 0.6 + uSunCol * 0.5, sunAmt * 0.5);
  col = mix(col, fogC, clamp(f, 0.0, 1.0) * (1.0 - clamp(e, 0.0, 1.0) * 0.6));
  // 明るすぎる日なたの色が 1.0 で切れて白っぽく（水色・パステル調に）ならないよう、色相を保ったまま肩を付ける
  float mx = max(col.r, max(col.g, col.b));
  if (mx > 0.78) col *= (0.78 + 0.22 * (1.0 - exp(-(mx - 0.78) / 0.22))) / mx;
  outColor = vec4(col, uTint.a);
}`;

export const DEPTH_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
#ifdef INSTANCED
layout(location=3) in vec4 aI0;
layout(location=4) in vec4 aI1;
layout(location=5) in vec4 aI2;
layout(location=6) in vec4 aI3;
#endif
uniform mat4 uViewProj;
uniform mat4 uModel;
void main(){
  mat4 M = uModel;
#ifdef INSTANCED
  M = M * mat4(aI0, aI1, aI2, aI3);
#endif
  gl_Position = uViewProj * M * vec4(aPos, 1.0);
}`;

export const DEPTH_FS = /* glsl */ `#version 300 es
precision mediump float;
out vec4 o;
void main(){ o = vec4(1.0); }`;

export const FULLSCREEN_VS = /* glsl */ `#version 300 es
precision highp float;
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}`;

export const SKY_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform mat4 uInvViewProj;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
uniform float uTime;
uniform float uClouds;
uniform float uNight;
uniform float uCloudQ;
uniform vec4 uRidge;     // rgb: 遠景の色, a: 0=なし 1=山並み 2=ビル群 3=島影
uniform float uRidgeH;   // 遠景の高さ
out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash1(float p){ return fract(sin(p * 91.3458) * 47453.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float noise1(float x){ float i = floor(x), f = fract(x); return mix(hash1(i), hash1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { if (float(i) >= uCloudQ) break; s += noise(p) * a; p *= 2.02; a *= 0.5; }
  return s;
}
float ridge(float az, float scale, float seed){
  float h = 0.0, a = 0.55, f = scale;
  for (int i = 0; i < 4; i++) { h += (1.0 - abs(noise1(az * f + seed) * 2.0 - 1.0)) * a; f *= 2.1; a *= 0.45; }
  return h;
}
void main(){
  vec4 a = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(a.xyz / a.w);
  float y = dir.y;
  vec3 col = y > 0.0 ? mix(uHorizon, uTop, pow(clamp(y, 0.0, 1.0), 0.5)) : mix(uHorizon, uBottom, pow(clamp(-y, 0.0, 1.0), 0.4));
  float sd = max(dot(dir, uSunDir), 0.0);
  // 太陽：くっきりした円盤＋柔らかい光輪
  col += uSunCol * (smoothstep(0.9993, 0.9996, sd) * 2.2 + pow(sd, 14.0) * 0.28 + pow(sd, 3.0) * 0.09) * (1.0 - uNight * 0.7);
  if (uNight > 0.0 && y > 0.0) {
    vec2 sp = dir.xz / (y + 0.3) * 160.0;
    float st = step(0.995, hash(floor(sp))) * smoothstep(0.0, 0.3, y);
    col += vec3(st) * uNight * (0.6 + 0.4 * sin(uTime * 3.0 + hash(floor(sp)) * 20.0));
  }
  if (uClouds > 0.0 && y > 0.01) {
    vec2 cp = dir.xz / (y + 0.1) * 1.25 + vec2(uTime * 0.010, uTime * 0.004);
    float c = fbm(cp);
    float dens = smoothstep(0.58 - uClouds * 0.24, 0.78, c) * smoothstep(0.0, 0.18, y);
    // 太陽側を明るく、下側を青く：もこもこした立体感
    float c2 = fbm(cp + uSunDir.xz * 0.12);
    float light = clamp(0.55 + (c - c2) * 3.0, 0.0, 1.0);
    vec3 lit = vec3(1.0) + uSunCol * pow(sd, 5.0) * 0.35;
    vec3 shadowC = mix(uHorizon, uTop, 0.35) * 0.85 + 0.08;
    vec3 cc = mix(shadowC, lit, light);
    cc = mix(cc, uTop * 0.5 + 0.18, uNight);
    col = mix(col, cc, dens * 0.95);
  }
  // 遠景（地形の外側に見える山並み・ビル群）
  if (uRidge.a > 0.5 && y < uRidgeH + 0.02 && y > -0.05) {
    float az = atan(dir.z, dir.x);
    vec3 rc = uRidge.rgb;
    if (uRidge.a < 1.5 || uRidge.a > 2.5) {
      float h1 = uRidgeH * (0.35 + 0.65 * ridge(az, 2.2, 3.0));
      float h2 = uRidgeH * 0.55 * (0.3 + 0.7 * ridge(az, 4.5, 17.0));
      if (uRidge.a > 2.5) { h1 *= smoothstep(0.2, 0.6, noise1(az * 1.3 + 5.0)); h2 *= smoothstep(0.3, 0.7, noise1(az * 2.1 + 9.0)); }
      // 奥の山：空色寄り。手前の山：少し濃い。上部に雪/光
      if (y < h1) { float t = y / max(h1, 0.001); col = mix(mix(rc, uHorizon, 0.62), uHorizon, 0.15 * t); col += uSunCol * 0.08 * smoothstep(0.75, 1.0, t); }
      if (y < h2) { col = mix(rc, uHorizon, 0.38); }
    } else {
      float cell = floor(az * 60.0);
      float hb = uRidgeH * (0.25 + 0.75 * hash1(cell)) * (0.6 + 0.4 * noise1(az * 3.0));
      float hb2 = uRidgeH * 0.6 * (0.3 + 0.7 * hash1(cell * 1.7 + floor(az * 140.0)));
      if (y < hb) {
        col = mix(rc, uHorizon, 0.5);
        vec2 wv = vec2(fract(az * 600.0), fract(y * 400.0));
        float win = step(0.55, hash(vec2(floor(az * 600.0), floor(y * 400.0)))) * step(0.3, wv.x) * step(0.3, wv.y);
        col += vec3(1.0, 0.8, 0.5) * win * 0.35 * uNight;
      }
      if (y < hb2) col = mix(rc, uHorizon, 0.25) + vec3(0.9, 0.4, 1.0) * 0.12 * uNight * step(0.5, fract(az * 300.0));
    }
  }
  o = vec4(col, 1.0);
}`;

export const WATER_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
uniform vec3 uOffset;
uniform float uTime;
uniform float uWave;
out vec3 vWPos;
float wave(vec2 p){
  return (sin(p.x * 0.11 + uTime * 1.1) * 0.5 + sin(p.y * 0.13 + uTime * 0.9) * 0.4
        + sin((p.x + p.y) * 0.31 + uTime * 1.9) * 0.18) * uWave;
}
void main(){
  vec3 p = aPos + uOffset;
  p.y += wave(p.xz);
  vWPos = p;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const WATER_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vWPos;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform vec3 uFog;
uniform float uTime;
uniform float uWave;
uniform highp sampler2D uHeight;
uniform vec3 uHeightMap; // x: size, y: n, z: 有効
uniform float uWaterLevel;
out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float terrainH(vec2 xz){
  float n = uHeightMap.y;
  vec2 g = (xz / uHeightMap.x + 0.5) * n;
  vec2 i = floor(g), f = g - i;
  ivec2 a = ivec2(clamp(i, vec2(0.0), vec2(n)));
  ivec2 b = ivec2(clamp(i + 1.0, vec2(0.0), vec2(n)));
  float h00 = texelFetch(uHeight, ivec2(a.x, a.y), 0).r, h10 = texelFetch(uHeight, ivec2(b.x, a.y), 0).r;
  float h01 = texelFetch(uHeight, ivec2(a.x, b.y), 0).r, h11 = texelFetch(uHeight, ivec2(b.x, b.y), 0).r;
  return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
}
void main(){
  vec2 p = vWPos.xz;
  float depth = uHeightMap.z > 0.5 ? uWaterLevel - terrainH(p) : 50.0;
  float e = 0.6;
  float h0 = noise(p * 0.35 + uTime * 0.25) + noise(p * 0.9 - uTime * 0.4) * 0.5;
  float hx = noise((p + vec2(e, 0.0)) * 0.35 + uTime * 0.25) + noise((p + vec2(e, 0.0)) * 0.9 - uTime * 0.4) * 0.5;
  float hz = noise((p + vec2(0.0, e)) * 0.35 + uTime * 0.25) + noise((p + vec2(0.0, e)) * 0.9 - uTime * 0.4) * 0.5;
  vec3 n = normalize(vec3((h0 - hx) * 0.9 * uWave, 1.0, (h0 - hz) * 0.9 * uWave));
  vec3 V = normalize(uCamPos - vWPos);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
  vec3 col = mix(uShallow, uDeep, clamp(0.35 + fres * 0.4 + h0 * 0.15, 0.0, 1.0));
  // 浅いほど明るいエメラルド色、砂浜の近くは透けて見える
  float shallowK = 1.0 - smoothstep(0.0, 6.0, depth);
  col = mix(col, uShallow * 1.25 + vec3(0.05, 0.08, 0.04), shallowK * 0.7);
  // 波打ち際の白い泡（時間で寄せては返す）
  float edge = 1.0 - smoothstep(0.0, 1.1 + sin(uTime * 1.3 + p.x * 0.05) * 0.35, depth);
  float foamN = noise(p * 0.9 + vec2(uTime * 0.3, -uTime * 0.2));
  float foam = edge * smoothstep(0.35, 0.7, foamN + edge * 0.4);
  col = mix(col, uSkyCol, fres * 0.6);
  vec3 H = normalize(V + uSunDir);
  col += uSunCol * pow(max(dot(n, H), 0.0), 120.0) * 1.4;
  // きらめき
  col += vec3(1.0) * step(0.985, noise(p * 2.0 + uTime * 0.6)) * 0.25;
  col = mix(col, vec3(0.97, 0.99, 1.0), foam * 0.85);
  float d = length(vWPos - uCamPos);
  float f = 1.0 - exp(-max(d - uFog.z, 0.0) * uFog.x);
  col = mix(col, uFogCol, clamp(f, 0.0, 1.0));
  o = vec4(col, mix(0.78, 0.95, fres) * mix(1.0, 0.75, shallowK) + foam * 0.2);
}`;

export const PARTICLE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aPosSize;
layout(location=2) in vec4 aColor;
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
out vec4 vCol;
out vec2 vUv;
void main(){
  vec3 p = aPosSize.xyz + (uCamRight * aCorner.x + uCamUp * aCorner.y) * aPosSize.w;
  vCol = aColor;
  vUv = aCorner;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const PARTICLE_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec4 vCol;
in vec2 vUv;
out vec4 o;
void main(){
  float d = length(vUv);
  float a = smoothstep(1.0, 0.2, d);
  o = vec4(vCol.rgb * a * vCol.a, a * vCol.a);
}`;

export const SIGN_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec2 vUv;
out vec3 vWPos;
void main(){
  vec4 wp = uModel * vec4(aPos, 1.0);
  vUv = aUv; vWPos = wp.xyz;
  gl_Position = uViewProj * wp;
}`;

export const SIGN_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
in vec3 vWPos;
uniform sampler2D uTex;
uniform vec2 uOffset;
uniform float uBright;
uniform vec3 uCamPos;
uniform vec3 uFogCol;
uniform vec3 uFog;
out vec4 o;
void main(){
  vec4 c = texture(uTex, fract(vUv + uOffset));
  float d = length(vWPos - uCamPos);
  float f = 1.0 - exp(-max(d - uFog.z, 0.0) * uFog.x);
  vec3 col = mix(c.rgb * uBright, uFogCol, clamp(f, 0.0, 1.0) * 0.5);
  o = vec4(col, c.a);
}`;

export const BRIGHT_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uThreshold;
out vec4 o;
void main(){
  vec3 c = texture(uTex, vUv).rgb;
  float l = max(max(c.r, c.g), c.b);
  o = vec4(c * smoothstep(uThreshold, uThreshold + 0.25, l), 1.0);
}`;

export const BLUR_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 o;
void main(){
  vec3 c = texture(uTex, vUv).rgb * 0.227;
  c += texture(uTex, vUv + uDir * 1.385).rgb * 0.316;
  c += texture(uTex, vUv - uDir * 1.385).rgb * 0.316;
  c += texture(uTex, vUv + uDir * 3.23).rgb * 0.07;
  c += texture(uTex, vUv - uDir * 3.23).rgb * 0.07;
  o = vec4(c, 1.0);
}`;

export const POST_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uHistory;
uniform float uBloomOn;
uniform float uBlur;      // モーションブラー量
uniform float uRadial;    // 加速時の放射ブラー
uniform vec4 uOverlay;    // 画面全体の色かぶり（rgb, a）
uniform float uVignette;
uniform float uSat;
uniform sampler2D uDepth;   // シーンの深度（輪郭線用）
uniform vec2 uNearFar;
uniform vec2 uTexel;
uniform float uOutline;
uniform float uFxaa;
out vec4 o;
// 軽いアンチエイリアス（輝度の傾きの方向に沿って 4 点を混ぜる）
vec3 fxaa(vec2 uv){
  vec2 t = uTexel;
  vec3 M = texture(uScene, uv).rgb;
  vec3 L = vec3(0.299, 0.587, 0.114);
  float nw = dot(texture(uScene, uv + vec2(-t.x, -t.y)).rgb, L), ne = dot(texture(uScene, uv + vec2(t.x, -t.y)).rgb, L);
  float sw = dot(texture(uScene, uv + vec2(-t.x, t.y)).rgb, L), se = dot(texture(uScene, uv + vec2(t.x, t.y)).rgb, L);
  float m = dot(M, L);
  float lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(0.04, hi * 0.12)) return M;
  vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  float red = max((nw + ne + sw + se) * 0.03125, 1.0 / 128.0);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), vec2(-6.0), vec2(6.0)) * t;
  vec3 a = 0.5 * (texture(uScene, uv - dir * 0.1667).rgb + texture(uScene, uv + dir * 0.1667).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture(uScene, uv - dir * 0.5).rgb + texture(uScene, uv + dir * 0.5).rgb);
  float lb = dot(b, L);
  return (lb < lo || lb > hi) ? a : b;
}
float linDepth(vec2 p){ float d = texture(uDepth, p).r; return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); }
void main(){
  vec2 uv = vUv;
  vec3 c;
  if (uRadial > 0.001) {
    vec2 d = (uv - 0.5) * uRadial * 0.06;
    c = vec3(0.0);
    for (int i = 0; i < 6; i++) c += texture(uScene, uv - d * float(i)).rgb;
    c /= 6.0;
  } else c = uFxaa > 0.5 ? fxaa(uv) : texture(uScene, uv).rgb;
  // トゥーン調の輪郭線：手前の物の縁（奥との深度差が大きい所）を濃い紺で縁取る。遠くは薄く
  if (uOutline > 0.001) {
    float dc = linDepth(uv);
    // 2 つの半径で調べて平均：線の太さに段階ができ、ギザギザが目立ちにくい。遠くほど細く・薄く
    float far = smoothstep(40.0, 220.0, dc);
    vec2 t1 = uTexel * mix(1.0, 0.6, far), t2 = uTexel * mix(2.0, 1.0, far);
    float d1 = max(max(linDepth(uv + vec2(t1.x, 0.0)), linDepth(uv - vec2(t1.x, 0.0))), max(linDepth(uv + vec2(0.0, t1.y)), linDepth(uv - vec2(0.0, t1.y))));
    float d2 = max(max(linDepth(uv + vec2(t2.x, t2.y * 0.5)), linDepth(uv - vec2(t2.x, t2.y * 0.5))), max(linDepth(uv + vec2(-t2.x * 0.5, t2.y)), linDepth(uv - vec2(-t2.x * 0.5, t2.y))));
    float e = (smoothstep(0.05, 0.15, (d1 - dc) / dc) * 0.6 + smoothstep(0.07, 0.18, (d2 - dc) / dc) * 0.4) * (1.0 - smoothstep(90.0, 320.0, dc) * 0.85);
    c = mix(c, c * vec3(0.22, 0.26, 0.42), clamp(e * uOutline, 0.0, 0.9));
  }
  if (uBloomOn > 0.5) c += texture(uBloom, uv).rgb * 0.45;
  if (uBlur > 0.001) c = mix(c, texture(uHistory, uv).rgb, uBlur);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, uSat);
  // 色相を保つトーンマップ（明るい色が白っぽく褪せないように最大チャンネル基準で圧縮）
  float mx = max(max(c.r, c.g), c.b);
  float mapped = mx < 0.75 ? mx : 0.75 + (1.0 - 0.75) * (1.0 - exp(-(mx - 0.75) / (1.0 - 0.75)));
  c *= mapped / max(mx, 1e-4);
  // 軽いS字コントラスト
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
  vec2 q = uv - 0.5;
  c *= 1.0 - dot(q, q) * uVignette;
  c = mix(c, uOverlay.rgb, uOverlay.a);
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export const COPY_FS = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 o;
void main(){ o = texture(uTex, vUv); }`;
