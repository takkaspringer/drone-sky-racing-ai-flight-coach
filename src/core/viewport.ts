// =============================================================
//  viewport.ts — スマホの「実際に見えている範囲」に UI を合わせる
//  iPhone の Safari などは、アドレスバー・タブバー・ノッチ・ホームバーで表示できる範囲が
//  画面より狭く、しかもスクロールや回転で変わる。Visual Viewport API で実寸を取り、
//  CSS 変数 --vvw / --vvh / --vvt / --vvl に入れて、UI 全体（#ui）をその範囲に収める。
// =============================================================
type Listener = (w: number, h: number) => void;
const listeners: Listener[] = [];
let last = '';

function measure() {
  const vv = window.visualViewport;
  const w = Math.round(vv ? vv.width : window.innerWidth);
  const h = Math.round(vv ? vv.height : window.innerHeight);
  const t = Math.round(vv ? Math.max(0, vv.offsetTop) : 0);
  const l = Math.round(vv ? Math.max(0, vv.offsetLeft) : 0);
  const key = `${w}x${h}+${l}+${t}`;
  if (key === last) return;
  last = key;
  const r = document.documentElement.style;
  r.setProperty('--vvw', w + 'px'); r.setProperty('--vvh', h + 'px');
  r.setProperty('--vvt', t + 'px'); r.setProperty('--vvl', l + 'px');
  document.documentElement.classList.toggle('portrait', h > w);
  // 背の低さの段階（CSS のメディアクエリと同じ考え方を、Safari のバーを含めた実寸で）
  document.documentElement.dataset.vh = h < 270 ? 'xs' : h < 330 ? 's' : h < 400 ? 'm' : 'l';
  for (const f of listeners) f(w, h);
}

let started = false;
export function startViewportTracking() {
  if (started) return;
  started = true;
  measure();
  const again = () => { measure(); requestAnimationFrame(measure); setTimeout(measure, 250); setTimeout(measure, 700); };
  window.visualViewport?.addEventListener('resize', again);
  window.visualViewport?.addEventListener('scroll', measure);
  window.addEventListener('resize', again);
  window.addEventListener('orientationchange', again);
  // ページが上下にずれたままになるのを防ぐ（iOS でキーボードを閉じた後など）
  window.addEventListener('scroll', () => { if (window.scrollY) window.scrollTo(0, 0); }, { passive: true });
}
export function onViewportChange(f: Listener) { listeners.push(f); }
export function viewportSize() { const vv = window.visualViewport; return { w: vv ? vv.width : innerWidth, h: vv ? vv.height : innerHeight }; }
