// ビルドスクリプト（esbuild）
//   node scripts/build.mjs            → dist/ に本番ビルド
//   node scripts/build.mjs --watch --serve  → 開発用（変更監視＋ローカルサーバー）
//   node scripts/build.mjs --tests    → テスト用バンドル (build-tmp/)
//   node scripts/build.mjs --glb      → GLB書き出しツールのバンドル
//   node scripts/build.mjs --production [--out=フォルダ] → 公開用（開発者向け機能・テスト用URLパラメーターを除外、
//        CSS・HTML のコメントを除去して圧縮、ソースマップなし、benchmark.html なし）。既定の出力先は build-public/
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const PROD = args.has('--production');
const outArg = process.argv.find((a) => a.startsWith('--out='));
// --ai-coach：ハッカソン版「DRONE SKY RACING – AI Flight Coach」（体験版とは別の出力先・別のセーブキー）
const AI = args.has('--ai-coach');
const dist = outArg ? path.resolve(outArg.slice(6)) : path.join(root, AI ? (PROD ? 'build-ai-coach' : 'dist-ai-coach') : PROD ? 'build-public' : 'dist');
function readEnv(f) {
  const env = {};
  if (!fs.existsSync(f)) return env;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return env;
}
function aiCfg() {
  const env = { ...readEnv(path.join(root, 'hackathon', '.env')), ...process.env };
  let firebase = null;
  if (env.FIREBASE_API_KEY && env.FIREBASE_PROJECT_ID && env.FIREBASE_APP_ID) firebase = {
    apiKey: env.FIREBASE_API_KEY, authDomain: env.FIREBASE_AUTH_DOMAIN || `${env.FIREBASE_PROJECT_ID}.firebaseapp.com`, projectId: env.FIREBASE_PROJECT_ID,
    storageBucket: env.FIREBASE_STORAGE_BUCKET || undefined, messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID || undefined, appId: env.FIREBASE_APP_ID };
  const debug = !PROD && env.APPCHECK_DEBUG === 'true'; // 公開用ビルドでは常に無効
  const code = env.ACCESS_CODE || '';
  return {
    firebase, recaptchaSiteKey: env.RECAPTCHA_V3_SITE_KEY || '', appCheckDebug: debug,
    accessCodeSha256: code ? createHash('sha256').update(code.trim()).digest('hex') : (env.ACCESS_CODE_SHA256 || ''),
    sdkVersion: env.FIREBASE_SDK_VERSION || '13.4.0', cloudModel: env.GEMINI_CLOUD_MODEL || '',
  };
}
const DEFINE = { __DEV__: PROD ? 'false' : 'true', __AI_COACH__: AI ? 'true' : 'false', __AI_CFG__: AI ? JSON.stringify({ ...aiCfg(), buildStamp: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' JST' }) : 'null' };
if (AI) { const c = aiCfg(); console.log(`[build] AI Flight Coach: firebase=${c.firebase ? c.firebase.projectId : 'none'} appCheck=${c.recaptchaSiteKey ? 'reCAPTCHA v3' : c.appCheckDebug ? 'debug(localhost)' : 'none'} accessCode=${c.accessCodeSha256 ? 'set' : 'none'}`); }
// フォントを同梱しているか（public/fonts/dsr-rounded-500.woff2）。同梱していれば外部のフォント配信へは接続しない
const BUNDLED_FONT = fs.existsSync(path.join(root, 'public', 'fonts', 'dsr-rounded-500.woff2'));

function copyDir(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}
function listFiles(dir, base = dir) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(listFiles(p, base)); else out.push(path.relative(base, p).replace(/\\/g, '/'));
  }
  return out;
}
function postBuild() {
  copyDir(path.join(root, 'public'), dist);
  // index.html：同梱フォントがあれば外部フォントの読み込み行を外す。公開用はコメントも除去
  const ip = path.join(dist, 'index.html');
  let html = fs.readFileSync(ip, 'utf8');
  if (BUNDLED_FONT) html = html.replace(/<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">.*\n/, '');
  if (PROD) html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\n\s*\n/g, '\n');
  if (AI) {
    html = html.replace('<html lang="ja">', '<html lang="en">')
      .replace(/<title>[^<]*<\/title>/, '<title>DRONE SKY RACING – AI Flight Coach</title>\n<meta name="robots" content="noindex,nofollow,noarchive">')
      .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="DRONE SKY RACING – AI Flight Coach: hybrid on-device / cloud AI flight coaching with Firebase AI Logic (adults 18+ only).">')
      .replace('<div style="opacity:.8;margin-top:6px">ドローン・スカイレーシング</div>', '<div style="opacity:.8;margin-top:6px">AI Flight Coach ／ AIフライトコーチ</div>');
    fs.writeFileSync(path.join(dist, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
    fs.writeFileSync(path.join(dist, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n');
    const mp = path.join(dist, 'manifest.webmanifest');
    if (fs.existsSync(mp)) { const m = JSON.parse(fs.readFileSync(mp, 'utf8')); m.name = 'DRONE SKY RACING – AI Flight Coach'; m.short_name = 'DSR AI Coach'; m.id = './?app=ai-coach'; fs.writeFileSync(mp, JSON.stringify(m, null, 1)); }
  }
  fs.writeFileSync(ip, html);
  if (PROD) for (const f of ['benchmark.html']) fs.rmSync(path.join(dist, f), { force: true });
  // Service Worker のキャッシュ一覧とバージョンを生成
  const files = listFiles(dist).filter((f) => f !== 'sw.js' && !f.endsWith('.map'));
  const hash = createHash('sha1');
  for (const f of files) hash.update(fs.readFileSync(path.join(dist, f)));
  const ver = hash.digest('hex').slice(0, 10);
  const swSrc = fs.readFileSync(path.join(root, 'scripts', 'sw.template.js'), 'utf8')
    .replace('__VERSION__', ver).replace('__FILES__', JSON.stringify(['./', ...files]));
  fs.writeFileSync(path.join(dist, 'sw.js'), swSrc);
  console.log(`[build] dist ready (${files.length} files, cache ${ver})`);
}

if (args.has('--tests')) {
  await esbuild.build({ entryPoints: [path.join(root, 'tests', 'tests.ts')], bundle: true, platform: 'node', format: 'esm', outfile: path.join(root, 'build-tmp', 'tests.mjs'), logLevel: 'warning', define: DEFINE });
  process.exit(0);
}
if (args.has('--unity')) {
  await esbuild.build({ entryPoints: [path.join(root, 'scripts', 'export-unity.ts')], bundle: true, platform: 'node', format: 'esm', outfile: path.join(root, 'build-tmp', 'export-unity.mjs'), logLevel: 'warning', loader: { '.css': 'text' }, define: DEFINE });
}
if (args.has('--glb')) {
  await esbuild.build({ entryPoints: [path.join(root, 'scripts', 'export-glb.ts')], bundle: true, platform: 'node', format: 'esm', outfile: path.join(root, 'build-tmp', 'export-glb.mjs'), logLevel: 'warning', define: DEFINE });
  process.exit(0);
}

const opts = {
  entryPoints: [path.join(root, 'src', 'main.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2020', 'safari15', 'chrome90'],
  outfile: path.join(dist, 'game.js'),
  minify: !args.has('--watch') && !process.env.DEBUG,
  sourcemap: args.has('--watch') ? 'inline' : false,
  legalComments: 'none',
  logLevel: 'info',
  define: DEFINE,
  loader: { '.json': 'json', '.css': 'text' },
  plugins: [
    // 画面用の CSS は文字列として取り込む。開発版以外はコメントを除いて圧縮
    { name: 'css-min', setup(b) { b.onLoad({ filter: /\.css$/ }, async (a) => {
      const src = fs.readFileSync(a.path, 'utf8');
      if (args.has('--watch')) return { contents: src, loader: 'text' };
      const r = await esbuild.transform(src, { loader: 'css', minify: true, legalComments: 'none' });
      return { contents: r.code, loader: 'text' };
    }); } },
    { name: 'post', setup(b) { b.onEnd((r) => { if (!r.errors.length) postBuild(); }); } }],
};
fs.mkdirSync(dist, { recursive: true });
if (args.has('--watch')) {
  const ctx = await esbuild.context(opts);
  await ctx.watch();
  if (args.has('--serve')) await import('./serve.mjs');
} else {
  await esbuild.build(opts);
}
