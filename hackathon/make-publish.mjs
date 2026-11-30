// 公開用（新しい Cloudflare Pages プロジェクト用）の一式を publish-ai-coach/ に作り、検査する
//   node hackathon/make-publish.mjs   （先に hackathon/.env を用意）
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [path.join(root, 'scripts/build.mjs'), '--ai-coach', '--production'], { stdio: 'inherit', cwd: root });
const src = path.join(root, 'build-ai-coach'), out = path.join(root, 'publish-ai-coach');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });
fs.rmSync(path.join(out, 'benchmark.html'), { force: true });
// ---- アクセス制限：ゲーム本体（game.js）をアクセスコードから作った鍵で暗号化（AES-256-GCM / PBKDF2-SHA256 30万回）----
// コード自体はどこにも埋め込まない。コードを知らない人は、ゲームも Firebase 設定も読み込めない。
import crypto from 'node:crypto';
const envText = fs.readFileSync(path.join(root, 'hackathon/.env'), 'utf8');
const CODE = (envText.match(/^ACCESS_CODE=(.+)$/m) || [])[1]?.trim();
if (!CODE) { console.error('ACCESS_CODE がありません'); process.exit(1); }
{
  const plain = fs.readFileSync(path.join(out, 'game.js'));
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), ITER = 300000;
  const key = crypto.pbkdf2Sync(CODE.toUpperCase(), salt, ITER, 32, 'sha256');
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
  fs.writeFileSync(path.join(out, 'game.bin'), enc);
  fs.rmSync(path.join(out, 'game.js'));
  const meta = { salt: salt.toString('base64'), iv: iv.toString('base64'), iter: ITER };
  const loader = fs.readFileSync(path.join(root, 'hackathon/gate-loader.html'), 'utf8').replace('__META__', JSON.stringify(meta));
  const ip = path.join(out, 'index.html');
  fs.writeFileSync(ip, fs.readFileSync(ip, 'utf8').replace('<script src="game.js"></script>', loader));
  const swp = path.join(out, 'sw.js');
  fs.writeFileSync(swp, fs.readFileSync(swp, 'utf8').replace('"./game.js"', '"./game.bin"'));
}
const ng = [];
const files = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } }; walk(out);
for (const f of files) {
  const rel = path.relative(out, f);
  if (/\.(map|ts|env|md)$/i.test(rel) && rel !== 'fonts/OFL.txt') ng.push('不要なファイル: ' + rel);
  if (/\.(js|html)$/.test(rel)) {
    const t = fs.readFileSync(f, 'utf8');
    if (/appCheckDebug:!0|appCheckDebug":true/.test(t)) ng.push('App Check デバッグが有効: ' + rel);
    if (/FIREBASE_APPCHECK_DEBUG_TOKEN\s*=\s*["'][0-9a-f-]{20,}/i.test(t)) ng.push('デバッグトークンの値: ' + rel);
    if (/Claudeによる制作/.test(t)) ng.push('内部表記: ' + rel);
  }
}
const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
if (!/noindex/.test(html)) ng.push('noindex がない');
if (!fs.existsSync(path.join(out, 'robots.txt'))) ng.push('robots.txt がない');
const js = fs.readFileSync(path.join(src, 'game.js'), 'utf8');
if (fs.existsSync(path.join(out, 'game.js'))) ng.push('暗号化されていない game.js が残っている');
if (fs.readFileSync(path.join(out, 'index.html'), 'utf8').includes(CODE) || fs.readFileSync(path.join(out, 'game.bin')).includes(Buffer.from(CODE))) ng.push('アクセスコードが平文で含まれている');
if (!/recaptchaSiteKey:"[^"]{10,}"/.test(js)) ng.push('reCAPTCHA サイトキー未設定（公開 URL で App Check が働かない）');
if (!/firebase:\{apiKey/.test(js)) ng.push('Firebase 設定なし');
if (!/dsrai\.save/.test(js)) ng.push('セーブキーが体験版と分離されていない');
console.log(ng.length ? 'NG:\n - ' + ng.join('\n - ') : `OK: ${out}（${files.length} ファイル）`);
process.exit(ng.length ? 1 : 0);
