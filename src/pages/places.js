// 旅と場所：旅の記録（地図・一覧）と、日記の遠出から見つけた「旅の候補」（docs/redesign-2026-12.md 3章）
// 候補は日記の「自宅から30km超」の日のうち、旅の記録に入っていない日を、続いた日ごとにまとめたもの。確定（旅として追加）は自分で
import { html, useState, useMemo, keyToDate, fmtDate, daysBetween } from '../lib.js'
import { useStore, api } from '../store.js'
import { Card, Tabs, PageHead, Empty, useLocal, go } from '../ui.js'
import { Icon } from '../icons.js'
import { useDiary, shortPlace, dayKind, tripsByDay } from '../diary.js'
import { Travel, TripModal } from './travel.js'

const TABS = [['trips', '旅の記録'], ['cand', '旅の候補']]

export function Places({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('places.tab', 'trips')
  const t = TABS.some(x => x[0] === sub) ? sub : TABS.some(x => x[0] === tab) ? tab : 'trips'
  const [trip, setTrip] = useState(null)
  return html`<div class="page">
    <${PageHead} title="旅と場所" sub="行った旅・行く予定の旅・いつか行きたい場所を地図と一覧で。日記の遠出から、まだ記録していない旅も見つける"
      right=${html`<button class="btn" onClick=${() => setTrip({ status: 'done' })}><${Icon} name="plus" size="16" /> 旅を追加</button>`} />
    <div class="toolbar"><${Tabs} tabs=${TABS} value=${t} onChange=${k => { setTab(k); if (sub) go('travel') }} />
      <span style="flex:1"></span><button class="link" onClick=${() => go('diary')}>日記マトリックス →</button></div>
    ${t === 'trips' && html`<${Travel} s=${s} onTrip=${setTrip} />`}
    ${t === 'cand' && html`<${TripCandidates} s=${s} onTrip=${setTrip} />`}
    ${trip && html`<${TripModal} value=${trip} onClose=${() => setTrip(null)} />`}
  </div>`
}

// 遠出の日（30km超・海外）を、1日あいだが空いてもつなげてまとめる
export function findCandidates(days, trips, skip) {
  if (!days) return []
  const covered = tripsByDay(trips)
  // 月・年までの旅（日付があいまい）は、その月・年の遠出を覆っているとみなす
  const loose = trips.filter(t => t.status === 'done' && t.start_date && t.date_precision && t.date_precision !== 'day').map(t => t.date_precision === 'month' ? t.start_date.slice(0, 7) : t.start_date.slice(0, 4))
  const far = [...days.entries()].filter(([k, r]) => { const kd = dayKind(r, covered.get(k)); return (kd === 'far' || kd === 'abroad') && !covered.has(k) && !loose.some(p => k.startsWith(p)) }).map(([k, r]) => ({ k, r })).sort((a, b) => (a.k < b.k ? -1 : 1))
  const runs = []
  for (const x of far) {
    const last = runs[runs.length - 1]
    if (last && daysBetween(keyToDate(last.end), keyToDate(x.k)) <= 2) { last.end = x.k; last.days.push(x) } else runs.push({ start: x.k, end: x.k, days: [x] })
  }
  return runs.filter(c => !skip.has('trip:' + c.start)).map(c => {
    const names = [...new Set(c.days.map(x => shortPlace(x.r.far_place || x.r.place)).filter(Boolean))]
    const km = Math.max(...c.days.map(x => Number(x.r.far_km) || 0))
    const abroad = c.days.some(x => dayKind(x.r) === 'abroad')
    return { ...c, names, km, abroad, photos: c.days.reduce((a, x) => a + (Number(x.r.photos) || 0), 0), n: daysBetween(keyToDate(c.start), keyToDate(c.end)) + 1 }
  }).reverse()
}

function TripCandidates({ s, onTrip }) {
  const d = useDiary()
  const [all, setAll] = useState(false)
  const skip = useMemo(() => new Set(s.profile.settings?.linkSkip || []), [s.profile.settings?.linkSkip])
  const list = useMemo(() => findCandidates(d.days, s.ld_trips, skip), [d.days, s.ld_trips, skip])
  if (d.error) return html`<div class="card errbox"><b>日記を読み込めませんでした</b><p>${d.error}</p></div>`
  if (!d.days) return html`<div class="loading">日記の場所を読み込み中…</div>`
  if (!list.length) return html`<${Empty} icon="🧭" title="旅の候補はありません" text="日記の「自宅から30km超」の日は、どれも旅の記録に入っています。場所を取り込むと、まだ記録していない遠出がここに出ます。" />`
  const shown = all ? list : list.slice(0, 20)
  const add = c => onTrip({ status: 'done', start_date: c.start, end_date: c.end, date_precision: 'day', title: c.names.slice(0, 3).join('・'), note: `日記の遠出から（最遠 ${Math.round(c.km).toLocaleString()}km）` })
  return html`<${Card} title=${`旅の候補（${list.length}件）`} sub="日記で自宅から30km以上離れた日のうち、旅の記録に入っていない日です。1日あいても続けて1つにまとめます。旅として追加するか、「旅ではない」を選んでください">
    <ul class="sp-bks">${shown.map(c => html`<li class="sp-bk"><div class="sp-bk-b">
        <b>${c.names.slice(0, 4).join('・') || '場所の名前なし'}${c.abroad ? ' 🌏' : ''}</b>
        <small class="muted">${fmtDate(c.start)}${c.end !== c.start ? `〜${fmtDate(c.end, false)}` : ''}（${c.n}日）・最遠 ${Math.round(c.km).toLocaleString()}km${c.photos ? `・写真 ${c.photos}枚` : ''}</small></div>
      <div class="sp-bk-a">
        <button class="btn small soft" onClick=${() => add(c)}>旅として追加</button>
        <button class="link small" onClick=${() => go('diary', c.start)}>日記で見る</button>
        <button class="link small" onClick=${() => api.setting('linkSkip', [...skip, 'trip:' + c.start])}>旅ではない</button>
      </div></li>`)}</ul>
    ${list.length > 20 && html`<div style="margin-top:10px"><button class="link" onClick=${() => setAll(!all)}>${all ? '閉じる' : `ほかの${list.length - 20}件も見る`}</button></div>`}
  <//>`
}
