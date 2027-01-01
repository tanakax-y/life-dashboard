// キャリア：ほかのシートの記入欄の下に「経歴より」の材料を出す。押すと、その欄の文章に1行足す
import { html, useState } from '../lib.js'
import { normName } from '../career.js'

export function CareerRef({ items = [], value, onAdd, label = '経歴より' }) {
  const [all, setAll] = useState(false)
  const has = normName(value), rest = [...new Set(items)].filter(x => !has.includes(normName(x)))
  if (!rest.length) return null
  return html`<div class="cr-ref"><small class="muted">${label}（押すと足す）</small>
    ${(all ? rest : rest.slice(0, 4)).map(x => html`<button class="chip" title=${x} onClick=${() => onAdd(value ? `${value}\n${x}` : x)}>＋ ${x}</button>`)}
    ${!all && rest.length > 4 && html`<button class="link small" onClick=${() => setAll(true)}>ほか${rest.length - 4}件</button>`}</div>`
}
