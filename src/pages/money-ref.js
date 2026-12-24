// ほかのタブで決めた値を使うときの書き方をそろえる：「〇〇から」＋「変えるときは 〇〇 →」のリンク
import { html } from '../lib.js'

const TABS = {
  risk: ['リスク・保険', '#/risk/ins'], income: ['収入と税', '#/money/income'], salary: ['年収シート', '#/money/salary'],
  payout: ['老後の受け取り', '#/money/payout'], plan: ['前提', '#/money/plan'], book: ['資産の区分', '#/money/assets'],
  loan: ['住宅ローン', '#/money/loan'], benefits: ['子育ての給付', '#/money/benefits'], future: ['将来の見通し', '#/money/future'],
  kakei: ['家計', '#/money/kakei'], import: ['取り込み', '#/money/import'], espp: ['持株会', '#/money/espp'], dc: ['DC', '#/money/dc'],
  bs: ['バランスシート', '#/money/bs'], settings: ['設定', '#/settings'],
}
// 文中のタブ名（リンク）
export const Ref = (k, label) => { const [l, h] = TABS[k] || [k, '#/money']; return html`<a class="ref" href=${h}>${label || l}</a>` }
// 「変えるときは 〇〇 →」
export const ChangeAt = (k, label) => { const [l, h] = TABS[k] || [k, '#/money']; return html`<a class="ref-go" href=${h}>変えるときは ${label || l} →</a>` }
