// GitHub 公開用フォルダ（repo-export/）を作る：AI Flight Coach に必要なファイルだけをコピー
//   node hackathon/make-repo.mjs
// ・内部資料（開発メモ・動画・Unity データ・テスト結果・.env・資格情報）は含めない
// ・作成後に秘密情報らしき文字列がないか検査する
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'repo-export');
if (fs.existsSync(out)) { console.error('repo-export/ が既にあります。中身を確認してから別名に移動してください（上書きしません）'); process.exit(1); }
const copy = (rel, to = rel) => { const s = path.join(root, rel), d = path.join(out, to); if (!fs.existsSync(s)) return; fs.mkdirSync(path.dirname(d), { recursive: true }); fs.cpSync(s, d, { recursive: true }); };
for (const r of ['src', 'data', 'public', 'tsconfig.json', 'package.json']) copy(r);
for (const r of ['scripts/build.mjs', 'scripts/serve.mjs', 'scripts/qr.mjs', 'scripts/sw.template.js', 'scripts/node-shim.d.ts']) copy(r);
for (const r of ['hackathon/.env.example', 'hackathon/ai-test', 'hackathon/make-publish.mjs', 'hackathon/gate-loader.html', 'hackathon/make-repo.mjs']) copy(r);
copy('hackathon/README.md', 'README.md'); copy('hackathon/LICENSE', 'LICENSE'); copy('hackathon/THIRD_PARTY_LICENSES.md', 'THIRD_PARTY_LICENSES.md');
copy('hackathon/SUBMISSION.md', 'docs/SUBMISSION.md');
fs.rmSync(path.join(out, 'public', 'benchmark.html'), { force: true });
fs.writeFileSync(path.join(out, '.gitignore'), 'node_modules/\ndist/\ndist-ai-coach/\nbuild-public/\nbuild-ai-coach/\nhackathon/.env\n*.log\n');
// 検査
const bad = [/AIza[0-9A-Za-z_-]{30,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /FIREBASE_APPCHECK_DEBUG_TOKEN\s*=\s*['"][0-9a-f-]{20,}/i, /ghp_[0-9A-Za-z]{30,}/];
let ng = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(ts|js|mjs|json|md|html|txt|example|css)$/.test(e.name)) { const t = fs.readFileSync(p, 'utf8'); for (const b of bad) if (b.test(t)) { console.error('秘密情報の可能性:', path.relative(out, p), b); ng++; } } } };
walk(out);
if (fs.existsSync(path.join(out, 'hackathon', '.env'))) { console.error('.env が含まれています'); ng++; }
console.log(ng ? `NG：${ng} 件` : `OK：${out}`);
process.exit(ng ? 1 : 0);
