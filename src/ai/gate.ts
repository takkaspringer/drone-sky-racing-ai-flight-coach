// =============================================================
//  gate.ts — 成人限定アクセス（ハッカソン版のみ）
//  Gemini API 利用規約（18 歳以上・18 歳未満が利用する可能性のあるサービスでの使用禁止）に対応するため、
//  表示だけに頼らず「18 歳以上の確認」＋「審査員・成人テスター用アクセスコード」の両方を求める。
//  ※ 公開ページは noindex・子ども向け体験版からはリンクしない（運用面の対策と組み合わせる）
// =============================================================
import { AI_CFG } from './aiConfig';

const KEY = 'dsrai.gate';
// ゲーム本体の CSS はゲート通過後に読み込まれるため、ゲートのスタイルはここに持つ
const CSS = `.ai-gate{position:fixed;inset:0;z-index:2147483000;pointer-events:auto;display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto;background:radial-gradient(circle at 50% 30%,#2f7fd8,#0d2a55);color:#fff;font-family:"DSR Rounded","M PLUS Rounded 1c","Meiryo",sans-serif}
.ai-gate-card{max-width:620px;width:100%;background:rgba(9,25,55,.88);border:2px solid rgba(255,255,255,.25);border-radius:18px;padding:18px 20px;line-height:1.55;font-size:14px;max-height:calc(var(--vvh,100vh) - 32px);overflow:auto}
.ai-gate-card h1{font-size:22px;margin:0}.ai-gate-card .sub{margin:0 0 8px;opacity:.85}
.ai-gate-card .ja{opacity:.92}.ai-gate-card .chk{display:flex;gap:8px;align-items:flex-start;margin:10px 0;font-weight:800}
.ai-gate-card .chk input{width:22px;height:22px;flex:none}
.ai-gate-card .code{display:block;font-weight:800;margin:8px 0}.ai-gate-card .code input{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:10px;border-radius:10px;border:0;font-size:16px}
.ai-gate-card .err{color:#ffb3b3;min-height:1.4em;font-weight:800}.ai-gate-card .note,.ai-gate-card .dev{font-size:12px;opacity:.8}
.ai-gate-card #gok{width:100%;margin-top:4px}
.ai-gate .btn{display:block;font:800 17px inherit;padding:12px;border-radius:14px;border:3px solid #fff;background:#ffd23f;color:#10274d;cursor:pointer}`;

async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.trim()));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function gatePassed(): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as { h: string; t: number } | null;
    if (!v) return false;
    if (AI_CFG.accessCodeSha256 && v.h !== AI_CFG.accessCodeSha256) return false;
    return Date.now() - v.t < 30 * 24 * 3600 * 1000; // 30 日で再確認
  } catch { return false; }
}

/** 通過するまでゲームを起動しない全画面ゲート */
export function runGate(onPass: () => void) {
  // 公開版：暗号化されたゲーム本体を index.html のローダーが復号済み（＝成人確認とアクセスコード確認を通過済み）
  if ((window as unknown as { __DSR_GATE_OK?: boolean }).__DSR_GATE_OK || gatePassed()) { onPass(); return; }
  const needCode = !!AI_CFG.accessCodeSha256;
  const el = document.createElement('div');
  el.className = 'ai-gate';
  el.innerHTML = `<style>${CSS}</style>
  <div class="ai-gate-card" role="dialog" aria-labelledby="gt">
    <h1 id="gt">DRONE SKY RACING – AI Flight Coach</h1>
    <p class="sub">ドローンスカイレーシング AIフライトコーチ</p>
    <p><b>Adults only (18+).</b> This hackathon build uses Google's Gemini API, which may only be used by people aged 18 or older.
    Access is limited to judges, developers and adult testers.</p>
    <p class="ja"><b>18歳以上の方専用です。</b>このハッカソン版は Google の Gemini API を使用しており、利用規約により 18 歳以上の方のみが利用できます。審査員・開発者・成人テスターに限定しています。</p>
    <label class="chk"><input type="checkbox" id="g18"> I confirm I am 18 years of age or older. ／ 18歳以上であることを確認しました。</label>
    ${needCode ? '<label class="code">Access code ／ アクセスコード<input id="gcode" type="password" autocomplete="off" spellcheck="false"></label>' : '<p class="dev">(local development build: access code not set)</p>'}
    <div class="err" id="gerr" aria-live="polite"></div>
    <button id="gok" class="btn yellow">Enter ／ はじめる</button>
    <p class="note">Under 18? Please close this page. ／ 18歳未満の方はこのページを閉じてください。</p>
  </div>`;
  document.body.appendChild(el);
  const boot = document.getElementById('boot'); if (boot) boot.style.display = 'none';
  const err = el.querySelector('#gerr') as HTMLElement;
  const ok = el.querySelector('#gok') as HTMLButtonElement;
  let tries = 0;
  ok.onclick = async () => {
    if (!(el.querySelector('#g18') as HTMLInputElement).checked) { err.textContent = 'Please confirm you are 18 or older. ／ 18歳以上の確認にチェックしてください。'; return; }
    let hsh = '';
    if (needCode) {
      if (tries >= 8) { err.textContent = 'Too many attempts. Reload later. ／ 試行回数が多すぎます。'; return; }
      tries++;
      hsh = await sha256((el.querySelector('#gcode') as HTMLInputElement).value);
      if (hsh !== AI_CFG.accessCodeSha256) { err.textContent = 'Wrong access code. ／ アクセスコードが違います。'; return; }
    }
    try { localStorage.setItem(KEY, JSON.stringify({ h: hsh, t: Date.now() })); } catch { /* noop */ }
    el.remove();
    if (boot) boot.style.display = '';
    onPass();
  };
}
