// 言葉：心得（自分のルール・教訓）と名言集（docs/redesign-2026-12.md 3章。本は「学び → 本棚」へ分けた）
import { html } from '../lib.js'
import { useStore } from '../store.js'
import { Tabs, PageHead, useLocal, go } from '../ui.js'
import { Principles, Quotes } from './library.js'

const TABS = [['principle', '心得'], ['quote', '名言集']]

export function Words({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('words.tab', 'principle')
  const t = TABS.some(x => x[0] === sub) ? sub : TABS.some(x => x[0] === tab) ? tab : 'principle'
  return html`<div class="page">
    <${PageHead} title="言葉" sub="大切にしている自分のルールと、心に残った言葉" />
    <div class="toolbar"><${Tabs} tabs=${TABS} value=${t} onChange=${k => { setTab(k); if (sub) go('words') }} />
      <span style="flex:1"></span><button class="link" onClick=${() => go('learn', 'books')}>本棚 →</button></div>
    ${t === 'principle' && html`<${Principles} s=${s} />`}
    ${t === 'quote' && html`<${Quotes} s=${s} />`}
  </div>`
}
