// 旅と場所：旅の記録（地図・一覧）と、日記の遠出から見つけた「旅の候補」（docs/redesign-2026-12.md 3章）
// 候補は日記の「自宅から30km超」の日のうち、旅の記録に入っていない日を、続いた日ごとにまとめたもの。確定（旅として追加）は自分で
import { html, useState, useMemo, keyToDate, fmtDate, daysBetween, cls, round } from '../lib.js'
import { useStore, useFin, api } from '../store.js'
import { Card, Tabs, PageHead, Empty, useLocal, go } from '../ui.js'
import { Icon } from '../icons.js'
import { useDiary, shortPlace, dayKind, tripsByDay } from '../diary.js'
import { Travel, TripModal } from './travel.js'
import { isDaily } from '../fin.js'

const TABS = [['trips', '旅の記録'], ['cand', '旅の候補'], ['cost', '旅の費用']]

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
    ${t === 'cost' && html`<${TripCosts} s=${s} onTrip=${setTrip} />`}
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
  // 「旅ではない」：前は設定の linkSkip に、今は ld_links（diary_day → trip を rejected）に残す
  const skip = useMemo(() => new Set([...(s.profile.settings?.linkSkip || []), ...s.ld_links.filter(l => l.a_type === 'diary_day' && l.b_type === 'trip' && l.status === 'rejected').map(l => 'trip:' + l.a_id)]), [s.profile.settings?.linkSkip, s.ld_links])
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
        <button class="link small" onClick=${() => api.add('ld_links', { a_type: 'diary_day', a_id: c.start, b_type: 'trip', b_id: '', rule: 'far30', status: 'rejected' })}>旅ではない</button>
      </div></li>`)}</ul>
    ${list.length > 20 && html`<div style="margin-top:10px"><button class="link" onClick=${() => setAll(!all)}>${all ? '閉じる' : `ほかの${list.length - 20}件も見る`}</button></div>`}
  <//>`
}

/* ---------- 旅の費用（つなぎ 17）：旅の期間の明細を候補に出し、「旅の費用」か「違う」を ld_links に残す。確定した額を旅の費用（万円）に入れられる ---------- */
// 旅の期間（日付まで分かる、行った旅）の日々の支出（fin.js の isDaily：品目のある行か、日々の分類の行。取り込みの月まとめは外れる）。ほかの旅に確定した明細も外す
export function tripTxCandidates(trips, tx, links, cats) {
  const catMap = Object.fromEntries(cats.map(c => [c.id, c]))
  const byTx = new Map(links.filter(l => l.a_type === 'trip' && l.b_type === 'tx').map(l => [l.b_id + ':' + l.a_id, l]))
  const taken = new Map(links.filter(l => l.a_type === 'trip' && l.b_type === 'tx' && l.status === 'confirmed').map(l => [l.b_id, l.a_id]))
  const out = []
  for (const t of trips) {
    if (t.status !== 'done' || (t.date_precision || 'day') !== 'day' || !t.start_date) continue
    const end = t.end_date || t.start_date
    const rows = tx.filter(x => x.date >= t.start_date && x.date <= end && isDaily(x, catMap) && (!taken.has(x.id) || taken.get(x.id) === t.id))
      .map(x => ({ x, link: byTx.get(x.id + ':' + t.id) || null }))
    if (rows.length) out.push({ t, rows, sum: rows.filter(r => r.link?.status === 'confirmed').reduce((a, r) => a - Number(r.x.amount), 0), open: rows.filter(r => !r.link).length })
  }
  return out.sort((a, b) => (a.t.start_date < b.t.start_date ? 1 : -1))
}

function TripCosts({ s, onTrip }) {
  const ok = useFin()
  const list = useMemo(() => (ok ? tripTxCandidates(s.ld_trips, s.ld_fin_transactions, s.ld_links, s.ld_fin_categories || []) : []), [ok, s.ld_trips, s.ld_fin_transactions, s.ld_links, s.ld_fin_categories])
  const cats = useMemo(() => Object.fromEntries((s.ld_fin_categories || []).map(c => [c.id, c])), [s.ld_fin_categories])
  if (!ok) return html`<div class="loading">お金の明細を読み込み中…</div>`
  if (!list.length) return html`<${Empty} icon="🧾" title="旅の期間の明細はありません" text="日付まで分かる「行った旅」の期間に、お金の明細の支出があると、ここに出ます。" />`
  const mark = (t, x, status) => api.add('ld_links', { a_type: 'trip', a_id: t.id, b_type: 'tx', b_id: x.id, rule: 'period', status })
  const undo = l => api.remove('ld_links', l.id)
  const markAll = (g, status) => api.addMany('ld_links', g.rows.filter(r => !r.link).map(r => ({ a_type: 'trip', a_id: g.t.id, b_type: 'tx', b_id: r.x.id, rule: 'period', status })))
  return html`<div class="stack">
    <p class="hint">旅の期間（出発日〜帰った日）のお金の明細です。旅で使ったものは「旅の費用」、ふだんの買い物などは「違う」を選んでください。確定した額は、旅の費用（万円）に入れられます。</p>
    ${list.map(g => { const man = round(g.sum / 10000, 1); return html`<${Card} title=${g.t.title || g.t.places?.[0]?.name || '旅'}
      sub=${`${fmtDate(g.t.start_date)}${g.t.end_date && g.t.end_date !== g.t.start_date ? `〜${fmtDate(g.t.end_date, false)}` : ''}・明細 ${g.rows.length}件${g.open ? `（未確定 ${g.open}件）` : ''}・旅の費用 ${g.sum.toLocaleString()}円${g.t.cost != null ? `（今の記録 ${g.t.cost}万円）` : ''}`}
      right=${html`<button class="link small" onClick=${() => onTrip(g.t)}>旅を開く</button>`}>
      <table class="tbl tc-tbl"><tbody>${g.rows.map(({ x, link }) => html`<tr class=${cls(link?.status === 'confirmed' && 'tc-yes', link?.status === 'rejected' && 'tc-no')}>
        <td class="muted small">${fmtDate(x.date, false)}</td>
        <td>${x.merchant || x.item || x.memo || '（店名なし）'}<small class="muted">${cats[x.category_id] ? ` ${cats[x.category_id].name}` : ''}</small></td>
        <td class="num">${(-Number(x.amount)).toLocaleString()}円</td>
        <td class="tc-a">${link ? html`<span class="small">${link.status === 'confirmed' ? '旅の費用' : '違う'}</span> <button class="link small" onClick=${() => undo(link)}>戻す</button>`
          : html`<button class="btn small soft" onClick=${() => mark(g.t, x, 'confirmed')}>旅の費用</button> <button class="link small" onClick=${() => mark(g.t, x, 'rejected')}>違う</button>`}</td>
      </tr>`)}</tbody></table>
      <div class="tc-foot">
        ${g.open > 0 && html`<button class="link small" onClick=${() => markAll(g, 'confirmed')}>残り${g.open}件を全部「旅の費用」に</button>`}
        <span style="flex:1"></span>
        ${g.sum > 0 && g.t.cost !== man && html`<button class="btn small" onClick=${() => api.update('ld_trips', g.t.id, { cost: man })}>旅の費用を ${man}万円 にする</button>`}
      </div>
    <//>` })}
  </div>`
}
