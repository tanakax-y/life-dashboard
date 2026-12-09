// 年表：振り返りと未来年表を1つのボードに（docs/redesign-2026-12.md 3章）。世の中の予定はまとめず、別のボードのまま
// 年表（過去と未来を1本に）・振り返り（過去の出来事の一覧）・人生曲線・カウントダウン・一生（人生の残り時間）
import { html, useState } from '../lib.js'
import { useStore } from '../store.js'
import { Tabs, PageHead, useLocal, go } from '../ui.js'
import { Icon } from '../icons.js'
import { EventModal, PeopleIssues } from './common.js'
import { TripModal } from './travel.js'
import { Timeline, Countdowns, Weeks } from './future.js'
import { History, Curve } from './past.js'

export const TL_TABS = [['table', '年表'], ['history', '振り返り'], ['curve', '人生曲線'], ['countdown', 'カウントダウン'], ['weeks', '一生']]
const PAST_TABS = new Set(['history', 'curve'])

export function Years({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('years.tab', 'table')
  const t = TL_TABS.some(x => x[0] === sub) ? sub : TL_TABS.some(x => x[0] === tab) ? tab : 'table'
  const [edit, setEdit] = useState(null)
  const [trip, setTrip] = useState(null)
  const past = PAST_TABS.has(t)
  const y = new Date().getFullYear()
  return html`<div class="page">
    <${PageHead} title="年表" sub="過去と未来を1本に。自分と家族の年齢・出来事・旅・お金を並べ、点と点をつなぐ"
      right=${html`<button class="btn" onClick=${() => setEdit({ date: `${past ? y - 1 : y + 1}-01-01`, ...(t === 'curve' ? { score: 0 } : {}) })}><${Icon} name="plus" size="16" /> ${past ? '過去の出来事' : '出来事'}</button>`} />
    <div class="toolbar"><${Tabs} tabs=${TL_TABS} value=${t} onChange=${k => { setTab(k); if (sub) go('years') }} />
      <span style="flex:1"></span>
      <button class="link" onClick=${() => go('travel')}>旅と場所 →</button>
      <button class="link" onClick=${() => go('world')}>世の中の予定 →</button></div>
    ${!past && html`<${PeopleIssues} s=${s} />`}
    ${!s.profile.birthday && html`<div class="card setup"><div><b>誕生日が未登録です</b><p class="sub">設定で自分と家族の誕生日を入れると、年齢・学年・節目が自動で並びます。</p></div><button class="btn" onClick=${() => go('settings')}>設定へ</button></div>`}
    ${t === 'table' && html`<${Timeline} s=${s} onEdit=${setEdit} onTrip=${setTrip} />`}
    ${t === 'history' && html`<${History} s=${s} onEdit=${setEdit} onTrip=${setTrip} />`}
    ${t === 'curve' && html`<${Curve} s=${s} onEdit=${setEdit} />`}
    ${t === 'countdown' && html`<${Countdowns} s=${s} onEdit=${setEdit} onTrip=${setTrip} />`}
    ${t === 'weeks' && html`<${Weeks} s=${s} />`}
    ${edit && html`<${EventModal} value=${edit} future=${!past} onClose=${() => setEdit(null)} />`}
    ${trip && html`<${TripModal} value=${trip} onClose=${() => setTrip(null)} />`}
  </div>`
}
