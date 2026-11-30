// 依存なしの静的ファイルサーバー（PCとスマホを同じWi-Fiにつないで試遊するため）
//   node scripts/serve.mjs [dir] [port]
// ・PCのLAN内IPアドレスと接続URL、読み取り用のQRコードをターミナルに表示
// ・http://localhost:<port>/connect でQRコードと接続手順のページを表示
// ・外部（インターネット）への公開は行いません。同じネットワーク内からのみ接続できます
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { qrSvg, qrTerminal } from './qr.mjs';

const dir = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'dist');
const port = Number(process.argv[3]) || 5173;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.css': 'text/css', '.md': 'text/markdown; charset=utf-8' };

function lanAddresses() {
  const out = [];
  for (const [name, ifs] of Object.entries(os.networkInterfaces())) for (const i of ifs || []) {
    if (i.family !== 'IPv4' || i.internal) continue;
    // 仮想アダプタ（WSL・Docker・VPNなど）は後ろに回す
    const virt = /vEthernet|WSL|docker|VirtualBox|VMware|Hyper-V|tun|tap|utun|vpn/i.test(name);
    out.push({ name, address: i.address, virt });
  }
  return out.sort((a, b) => Number(a.virt) - Number(b.virt));
}

function connectPage() {
  const addrs = lanAddresses();
  const cards = addrs.map((a) => {
    const url = `http://${a.address}:${port}/`;
    return `<div class="card"><div class="qr">${qrSvg(url, 6)}</div><div><div class="url">${url}</div><div class="nm">${a.name}${a.virt ? '（仮想アダプタの可能性。つながらない場合は別のアドレスを試してください）' : ''}</div></div></div>`;
  }).join('') || '<p>LAN のアドレスが見つかりません。PCがWi-Fiまたは有線LANに接続されているか確認してください。</p>';
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>スマホで試遊 - DRONE SKY RACING</title>
<style>body{font-family:system-ui,"Hiragino Sans","Meiryo",sans-serif;background:#0f2a55;color:#fff;margin:0;padding:24px;line-height:1.7}main{max-width:860px;margin:auto}
h1{font-size:26px}h2{font-size:19px;margin-top:28px;color:#ffd23f}.card{display:flex;gap:18px;align-items:center;background:#fff;color:#10274d;border-radius:16px;padding:14px;margin:12px 0}
.url{font-size:22px;font-weight:800;word-break:break-all}.nm{font-size:13px;color:#5a6b85}.qr svg{display:block;width:180px;height:180px}ol,ul{padding-left:1.4em}code{background:rgba(255,255,255,.15);padding:1px 6px;border-radius:6px}
.note{background:rgba(255,255,255,.1);border-radius:12px;padding:10px 14px}</style></head><body><main>
<h1>📱 スマートフォンで DRONE SKY RACING を試遊する</h1>
<p>PCとスマートフォンを<b>同じWi-Fi</b>につないでから、スマートフォンのカメラで下のQRコードを読み取るか、URLをブラウザに入力してください。</p>
${cards}
<h2>接続の手順</h2>
<ol><li>PCでこのサーバーを起動したままにします（<code>start-server.bat</code> のウィンドウを閉じない）。</li>
<li>スマートフォンをPCと同じWi-Fiに接続します（モバイル通信のままでは接続できません）。</li>
<li>QRコードを読み取るか、上のURLを Safari／Chrome で開きます。</li>
<li>横向きにして、画面をタップすると音が出るようになります。全画面にするとより遊びやすくなります（iPhone は「ホーム画面に追加」から起動すると全画面になります）。</li></ol>
<h2>つながらないとき</h2>
<ul><li><b>Windows のファイアウォール</b>：初回起動時に「Node.js の通信を許可しますか？」と表示されたら「プライベート ネットワーク」を許可してください。あとから変更する場合は［Windows セキュリティ］→［ファイアウォールとネットワーク保護］→［ファイアウォールによるアプリケーションの許可］で Node.js のプライベートにチェックを入れます。</li>
<li>Wi-Fi の設定が「パブリック ネットワーク」になっていると遮断されやすくなります。自宅のWi-Fiなら「プライベート」にしてください。</li>
<li>ゲスト用Wi-Fiや一部のルーター（APアイソレーション／プライバシーセパレーター）は、端末同士の通信を禁止しています。その場合は通常のWi-Fiに接続してください。</li>
<li>アドレスが複数あるときは、Wi-Fi のアダプタ（例：<code>Wi-Fi</code>）のものを使ってください。</li></ul>
<h2>HTTP（LAN内）で使えない機能</h2>
<div class="note"><ul>
<li><b>オフライン動作・アプリとしてのインストール（PWA／Service Worker）</b>：ブラウザの安全上の決まりで、<code>https://</code> または <code>http://localhost</code> でしか動きません。LAN内の <code>http://192.168…</code> ではゲームは遊べますが、オフライン保存は働きません。</li>
<li>ゲーム本体・タッチ操作・音・セーブ（端末のブラウザ内に保存）・写真アルバムは HTTP でも動作します。</li>
<li>PWA を試す場合は、PCで <code>http://localhost:${port}/</code> を開くか、将来 HTTPS で公開する必要があります（外部への公開はこのサーバーでは行いません）。</li>
</ul></div>
<p style="opacity:.7;font-size:13px">このページはPCのローカルサーバーが表示しています。インターネットには公開されていません。</p>
</main></body></html>`;
}

http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/connect' || p === '/connect/') { res.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'no-cache' }); res.end(connectPage()); return; }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(dir, p);
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(f).pipe(res);
}).on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.log(`ポート ${port} は使用中です。別のポートを指定してください（例: node scripts/serve.mjs dist 5174）`);
  else console.log(e.message);
  process.exit(1);
}).listen(port, '0.0.0.0', () => {
  console.log('');
  console.log('  DRONE SKY RACING ローカルサーバー');
  console.log(`  PCで遊ぶ:           http://localhost:${port}/`);
  console.log(`  QRコードと手順:     http://localhost:${port}/connect`);
  const addrs = lanAddresses();
  if (!addrs.length) console.log('  ※ LAN のアドレスが見つかりません（Wi-Fi／有線LANの接続を確認）');
  for (const a of addrs) console.log(`  同じWi-Fiのスマホから: http://${a.address}:${port}/   (${a.name}${a.virt ? '・仮想' : ''})`);
  const first = addrs[0];
  if (first && !process.argv.includes('--no-qr')) {
    console.log('\n  スマホのカメラでこのQRコードを読み取ってください:\n');
    console.log(qrTerminal(`http://${first.address}:${port}/`).split('\n').map((l) => '    ' + l).join('\n'));
  }
  console.log('\n  ※ 同じネットワーク内からのみ接続できます（インターネットには公開されません）');
  console.log('  ※ 終了するにはこのウィンドウを閉じるか Ctrl+C');
});
