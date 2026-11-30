// 振り返り・棚卸：振り返り年表・旅の記録・人生曲線（職歴とスキルの棚卸は「キャリア」へ移した）
import { html, useState, useEffect, useMemo, ageAt, keyToDate, todayKey, fmtDate, fmtYM, ymDiff, round, groupBy, avg, cls, dayKey } from '../lib.js'
import { useStore, api, useLifelog } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, InlineText, useLocal, go, Stars } from '../ui.js'
import { Icon } from '../icons.js'
import { LineChart, Meter } from '../charts.js'
import { autoMilestones, EVENT_CATS } from '../sim.js'
import { DIMS, dimOf } from '../analysis.js'
import { useLogSummary, tripEvents } from '../derived.js'
import { EventModal } from './common.js'
import { Travel, TripModal, tripPeriod } from './travel.js'

export function Past({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('past.tab', 'timeline')
  const [edit, setEdit] = useState(null)
  const [trip, setTrip] = useState(null)
  // キャリア棚卸とスキルは「キャリア」のボードへ移した（古いリンクは移し先へ、前回開いていたタブは振り返り年表に）
  const moved = sub === 'career' || sub === 'skills'
  useEffect(() => { if (moved) go('career', sub === 'career' ? 'history' : 'skills') }, [sub])
  if (moved) return null
  const t = sub || (tab === 'career' || tab === 'skills' ? 'timeline' : tab)
  return html`<div class="page">
    <${PageHead} title="振り返り・棚卸" sub="これまでの人生とキャリアと旅を並べて、点と点をつなぐ"
      right=${t === 'travel'
        ? html`<button class="btn" onClick=${() => setTrip({ status: 'done' })}><${Icon} name="plus" size="16" /> 旅を追加</button>`
        : html`<button class="btn" onClick=${() => setEdit({ date: `${new Date().getFullYear() - 1}-01-01` })}><${Icon} name="plus" size="16" /> 過去の出来事</button>`} />
    <div class="toolbar"><${Tabs} tabs=${[['timeline', '振り返り年表'], ['travel', '旅の記録'], ['curve', '人生曲線']]} value=${t} onChange=${k => { setTab(k); if (sub) go('past') }} />
      <button class="link" onClick=${() => go('career', 'history')}>職歴・スキルの棚卸は「キャリア」へ →</button></div>
    ${t === 'timeline' && html`<${History} s=${s} onEdit=${setEdit} onTrip=${setTrip} />`}
    ${t === 'travel' && html`<${Travel} s=${s} onTrip=${setTrip} />`}
    ${t === 'curve' && html`<${Curve} s=${s} onEdit=${setEdit} />`}
    ${edit && html`<${EventModal} value=${edit} onClose=${() => setEdit(null)} />`}
    ${trip && html`<${TripModal} value=${trip} onClose=${() => setTrip(null)} />`}
  </div>`
}

function History({ s, onEdit, onTrip }) {
  useLifelog()
  const sum = useLogSummary(s)
  const [cat, setCat] = useLocal('past.cat', 'all')
  const [order, setOrder] = useLocal('past.order', 'desc')
  const today = todayKey()
  const by = s.profile.birthday ? keyToDate(s.profile.birthday).getFullYear() : null
  const items = useMemo(() => {
    const out = []
    for (const e of s.ld_events) if (e.date < today) out.push({ ...e, type: 'event' })
    // 誕生日は自動で入れる（同じ日に自分で登録した出来事があればそちらだけ）
    for (const a of autoMilestones(s.profile, s.ld_people)) if (a.date < today && /誕生$/.test(a.title) && !s.ld_events.some(e => e.date === a.date)) out.push({ ...a, type: 'auto' })
    for (const c of s.ld_career) {
      out.push({ id: 'c' + c.id, date: c.start_date, title: `${c.org}${c.role ? '・' + c.role : ''}`, category: 'career', note: c.summary, type: 'career', career: c })
    }
    // 行った旅（旅の記録から）
    for (const e of tripEvents(s.ld_trips)) if (e.trip.status === 'done' && e.date < today) out.push({ ...e, type: 'trip', title: `✈ ${e.title}` })
    // LifeLog の月ごとのまとめ
    if (sum) {
      const months = {}
      for (const [k, d] of Object.entries(sum.byDay)) {
        const m = k.slice(0, 7); const M = (months[m] ||= { dims: {}, days: 0 }); M.days++
        for (const [id, min] of Object.entries(d)) { const dim = dimOf(sum.actions[id], s.profile.settings?.actionMap || {}); M.dims[dim] = (M.dims[dim] || 0) + min }
      }
      for (const [m, M] of Object.entries(months)) {
        const top = ['growth', 'family', 'health', 'work'].filter(k => M.dims[k]).map(k => `${DIMS[k].label} ${round(M.dims[k] / 60)}h`).join('・')
        const memos = sum.memos.filter(x => x.created_at.slice(0, 7) === m).length
        out.push({ id: 'll' + m, date: `${m}-28`, title: `LifeLog の記録（${M.days}日分）`, note: `${top}${memos ? `・メモ ${memos}件` : ''}`, category: 'lifelog', type: 'lifelog' })
      }
    }
    return out
  }, [s.ld_events, s.ld_career, s.ld_trips, s.profile, s.ld_people, sum])
  const shown = items.filter(i => cat === 'all' || i.category === cat || (cat === 'career' && i.type === 'career')).sort((a, b) => (a.date > b.date ? 1 : -1) * (order === 'desc' ? -1 : 1))
  const groups = []
  for (const i of shown) { const y = keyToDate(i.date).getFullYear(); let g = groups[groups.length - 1]; if (!g || g.y !== y) groups.push(g = { y, items: [] }); g.items.push(i) }
  const cats = [['all', 'すべて'], ...Object.entries(EVENT_CATS).map(([k, c]) => [k, c.label]), ['lifelog', 'LifeLog']]
  return html`
    <div class="toolbar"><div class="chips">${cats.map(([k, l]) => html`<button class=${cls('chip', cat === k && 'on')} onClick=${() => setCat(k)}>${l}</button>`)}</div>
      <span style="flex:1"></span><${Tabs} small tabs=${[['desc', '新しい順'], ['asc', '古い順']]} value=${order} onChange=${setOrder} /></div>
    ${!shown.length ? html`<${Empty} icon="📜" title="これまでの出来事を書き出してみましょう" text="入学・就職・結婚・転機・挫折・うれしかったこと。気持ちの点数をつけると「人生曲線」になります。" action=${html`<button class="btn" onClick=${() => onEdit({ date: `${new Date().getFullYear() - 1}-01-01` })}>出来事を追加</button>`} />` : html`
    <div class="history">
      ${groups.map(g => html`<div class="h-year"><div class="h-y"><b>${g.y}</b>${by && html`<small>${g.y - by}歳</small>`}</div>
        <ul>${g.items.map(i => html`<li class=${cls('h-i', 't-' + i.type)} style=${{ '--c': i.type === 'lifelog' ? 'var(--muted2)' : EVENT_CATS[i.category]?.color }}>
          <span class="h-dot"></span>
          <div class="h-b" onClick=${() => (i.type === 'event' ? onEdit(i) : i.type === 'trip' ? onTrip(i.trip) : i.type === 'career' ? go('career', 'history') : i.type === 'lifelog' ? go('log') : null)}>
            <div class="h-t"><b>${i.title}</b>${i.score != null && html`<span class=${cls('score', i.score > 0 ? 'pos' : i.score < 0 ? 'neg' : '')}>${i.score > 0 ? '+' : ''}${i.score}</span>`}</div>
            <small class="muted">${i.type === 'lifelog' ? fmtYM(i.date) : i.type === 'trip' ? tripPeriod(i.trip) : fmtDate(i.date)}${i.type === 'career' && i.career.end_date ? ` 〜 ${fmtDate(i.career.end_date)}` : i.type === 'career' ? ' 〜 現在' : ''}</small>
            ${i.note && html`<p>${i.note}</p>`}
          </div></li>`)}</ul></div>`)}
    </div>`}`
}

function Curve({ s, onEdit }) {
  const b = s.profile.birthday
  const pts = s.ld_events.filter(e => e.score != null && e.date < todayKey()).sort((a, c) => (a.date > c.date ? 1 : -1))
  if (!b) return html`<${Empty} text="誕生日を設定すると、年齢を横軸に人生曲線を描きます。" action=${html`<button class="btn soft" onClick=${() => go('settings')}>設定へ</button>`} />`
  if (pts.length < 2) return html`<${Empty} icon="〰️" title="人生曲線（モチベーショングラフ）" text="過去の出来事に「そのときの気持ち（−5〜+5）」をつけると、山と谷の曲線になります。2つ以上で表示されます。" action=${html`<button class="btn" onClick=${() => onEdit({ date: `${new Date().getFullYear() - 5}-01-01`, score: 0 })}>出来事を追加</button>`} />`
  const bd = keyToDate(b)
  const ageF = d => round((keyToDate(d) - bd) / (365.25 * 864e5), 2)
  const data = pts.map(e => ({ x: ageF(e.date), y: e.score, e }))
  const highs = [...pts].sort((a, c) => c.score - a.score).slice(0, 3), lows = [...pts].sort((a, c) => a.score - c.score).slice(0, 3)
  return html`<div class="grid g-2-1">
    <${Card} title="人生曲線" sub="横軸＝年齢、縦軸＝そのときの気持ち（−5〜+5）。点をクリックで編集">
      <${LineChart} height=${300} series=${[{ name: '', color: 'var(--s1)', points: data, dots: true }]} xFmt=${v => `${Math.round(v)}歳`} yFmt=${v => (v > 0 ? '+' : '') + v} yTicks=${[-5, 0, 5]}
        tipFmt=${x => { const d = data.find(q => q.x === x); return html`<b>${d.e.title}</b><div>${Math.floor(d.x)}歳・${fmtDate(d.e.date)}</div><div>気持ち ${d.y > 0 ? '+' : ''}${d.y}</div>${d.e.note && html`<div class="muted">${d.e.note}</div>`}` }}
        onPoint=${x => { const d = data.find(q => q.x === x); d && onEdit(d.e) }} />
    <//>
    <div class="stack">
      <${Card} title="山（よかったとき）">${highs.map(e => html`<div class="peak"><span class="score pos">+${e.score}</span><div><b>${e.title}</b><small class="muted">${Math.floor(ageF(e.date))}歳</small>${e.note && html`<p class="small">${e.note}</p>`}</div></div>`)}<//>
      <${Card} title="谷（つらかったとき）" sub="谷のあとに何が起きたか・何を学んだかが、自分の強みのヒントになる">${lows.filter(e => e.score < 0).map(e => html`<div class="peak"><span class="score neg">${e.score}</span><div><b>${e.title}</b><small class="muted">${Math.floor(ageF(e.date))}歳</small>${e.note && html`<p class="small">${e.note}</p>`}</div></div>`)}<//>
    </div>
  </div>`
}
