// =============================================================
//  i18n.ts — UI テキストの外部化（data/i18n/*.json）
//  英語対応時は en.json を追加し setLanguage('en') を呼ぶ
// =============================================================
import ja from '../../data/i18n/ja.json';

type Dict = Record<string, string>;
const dicts: Record<string, Dict> = { ja: ja as Dict };
let cur: Dict = dicts.ja;

export function setLanguage(lang: string) { cur = dicts[lang] || dicts.ja; }
export function registerLanguage(lang: string, d: Dict) { dicts[lang] = d; }
/** t('key', {n: 3}) → 文字列中の {n} を置換 */
export function t(key: string, p?: Record<string, string | number>): string {
  let s = cur[key] ?? dicts.ja[key] ?? key;
  if (p) for (const k in p) s = s.split(`{${k}}`).join(String(p[k]));
  return s;
}
