// 学び → Studyplus：年別・月別（テーマ別に積み上げ）・教材別の推移と、直近の記録。教材はテーマに対応づけてロードマップの実績に合算する
import { html, useState, useMemo, cls, fmtDate, round, todayKey, dayKey, addDays, keyToDate } from '../lib.js'
import { api } from '../store.js'
import { Card, Empty, Stat, Tabs, useLocal } from '../ui.js'
import { StackedColumns, Spark } from '../charts.js'
import { mapKey, guessSubject, spKey, spSubject } from '../learn.js'
import { SP_TYPES } from '../studyplus.js'

const h1 = m => (m >= 600 ? Math.round(m / 60) : round(m / 60, 1))
const fmtH = m => `${h1(m).toLocaleString()}h`
const mh = m => (m >= 60 ? `${round(m / 60, 1)}h` : `${Math.round(m)}分`)
const SORTS = [['m7', '直近7日が多い順'], ['m30', '直近30日が多い順'], ['m90', '直近90日が多い順'], ['last', '最後に学習した順'], ['mins', '合計が多い順'], ['days', '日数が多い順']]
const ago = d => { if (!d) return ''; const n = Math.round((keyToDate(todayKey()) - keyToDate(d)) / 864e5); return n <= 0 ? '今日' : n === 1 ? '昨日' : n < 30 ? `${n}日前` : n < 365 ? `${Math.round(n / 30)}か月前` : `${round(n / 365, 1)}年前` }
const fmtHM = sec => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分` }

export function StudyplusTab({ s, subjects, map, sp, setImp }) {
  const [span, setSpan] = useLocal('learn.spSpan', 24)
  const [stackBy, setStackBy] = useLocal('learn.spStack', 'subject')
  const [q, setQ] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [dspan, setDspan] = useLocal('learn.spDays', 30)
  const [msort, setMsort] = useLocal('learn.spMatSort', 'm30')
  const daily = sp.daily || []
  const today = todayKey(), y = today.slice(0, 4)
  const subjName = id => subjects.find(x => x.id === id)?.name
  const agg = useMemo(() => {
    const byYear = {}, byMonth = {}, byDay = {}, mats = new Map(), days = new Set()
    let total = 0
    const d7 = dayKey(addDays(new Date(), -6)), d30 = dayKey(addDays(new Date(), -29)), d90 = dayKey(addDays(new Date(), -89))
    for (const r of daily) {
      const m = r.duration_sec / 60
      total += m; days.add(r.date)
      byYear[r.date.slice(0, 4)] = (byYear[r.date.slice(0, 4)] || 0) + m
      const k = spKey(r)
      const x = mats.get(k) || { key: k, title: r.material_title || '（教材なし）', type: r.material_type, mins: 0, days: new Set(), first: r.date, last: r.date, m90: 0, m30: 0, m7: 0, records: 0, row: r, months: {} }
      x.mins += m; x.days.add(r.date); x.records += r.records || 0
      if (r.date < x.first) x.first = r.date; if (r.date > x.last) x.last = r.date
      if (r.date >= d90) x.m90 += m; if (r.date >= d30) x.m30 += m; if (r.date >= d7) x.m7 += m
      const mk = r.date.slice(0, 7); x.months[mk] = (x.months[mk] || 0) + m
      mats.set(k, x)
      ;(byMonth[mk] ||= []).push(r)
      ;(byDay[r.date] ||= []).push(r)
    }
    return { byYear, byMonth, byDay, mats: [...mats.values()].sort((a, b) => b.mins - a.mins), days, total, first: daily[0]?.date, last: daily[daily.length - 1]?.date }
  }, [daily])
  const subjOfMat = useMemo(() => Object.fromEntries(agg.mats.map(x => [x.key, spSubject(x.row, subjects, map)])), [agg, subjects, map])

  if (sp.error) return html`<div class="card errbox"><b>Studyplus の記録を読めませんでした</b><p>${sp.error}</p></div>`
  if (!sp.daily) return html`<div class="loading">Studyplus の記録を読み込み中…</div>`
  if (!daily.length) return html`<${Empty} icon="📗" title="Studyplus の記録はまだありません"
    text="Studyplus から書き出した記録の CSV（studyplus_records_all.csv）を取り込むと、年別・月別・教材別の勉強時間がここに出て、ロードマップの月の実績にも合算されます。CSV はこの端末の中で読むだけで、どこにも送りません。"
    action=${html`<button class="btn" onClick=${() => setImp(true)}>Studyplus の CSV を取り込む</button>`} />`

  // 年別
  // 積み上げの内訳：テーマ別（教材をつないだテーマ）／教材別（時間の多い6教材＋その他）／種類別（書籍・アプリ・自作教材など）
  // 教材別の色：直近90日に使った教材を優先して6つ（なければ合計の多い順）
  const topMats = [...agg.mats].sort((a, b) => b.m90 - a.m90 || b.mins - a.mins).slice(0, 6)
  const typeOf = r => SP_TYPES[r.material_type] || r.material_type || '（種類なし）'
  const types = Object.entries(daily.reduce((m, r) => { const t = typeOf(r); m[t] = (m[t] || 0) + r.duration_sec; return m }, {})).sort((a, b) => b[1] - a[1]).map(x => x[0])
  const keys = stackBy === 'subject'
    ? [...subjects.filter(sb => agg.mats.some(x => subjOfMat[x.key] === sb.id)).map(sb => ({ key: sb.id, label: sb.name, color: sb.color })), { key: '_none', label: 'テーマなし', color: 'var(--muted2)' }]
    : stackBy === 'type'
      ? types.map((t, i) => ({ key: t, label: t, color: i < 7 ? `var(--s${[1, 3, 2, 7, 4, 5, 8][i]})` : 'var(--muted2)' }))
      : [...topMats.map((x, i) => ({ key: x.key, label: x.title, color: `var(--s${i + 1})` })), { key: '_none', label: 'その他', color: 'var(--muted2)' }]
  const bucket = r => { const k = spKey(r); return stackBy === 'subject' ? subjOfMat[k] || '_none' : stackBy === 'type' ? typeOf(r) : topMats.some(x => x.key === k) ? k : '_none' }
  const colorOf = r => keys.find(k => k.key === bucket(r))?.color || 'var(--muted2)'
  const stack = (list, div = 3600) => { const v = {}; for (const r of list) { const b = bucket(r); v[b] = (v[b] || 0) + r.duration_sec / div } return v }
  // 日別（分）
  const dayRows = []; for (let i = dspan - 1; i >= 0; i--) { const d = dayKey(addDays(new Date(), -i)); dayRows.push({ label: `${+d.slice(5, 7)}/${+d.slice(8)}`, dk: d, values: stack(agg.byDay[d] || [], 60) }) }
  const dayTot = dayRows.reduce((t, r) => t + Object.values(r.values).reduce((a, b) => a + b, 0), 0), dayOn = dayRows.filter(r => Object.keys(r.values).length).length
  // 年別
  const byYearRows = {}; for (const r of daily) (byYearRows[r.date.slice(0, 4)] ||= []).push(r)
  const yearRows = Object.keys(byYearRows).sort().map(k => ({ label: `${k.slice(2)}年`, yk: k, values: stack(byYearRows[k]) }))
  // 月別
  const months = []; { const d = new Date(); d.setDate(1); for (let i = span - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); months.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`) } }
  const rows = months.map(mk => ({ label: `${+mk.slice(5)}月`, mk, values: stack(agg.byMonth[mk] || []) }))
  const yearMins = agg.byYear[y] || 0
  const last30 = agg.mats.reduce((t, x) => t + x.m30, 0)
  // 教材の並び：直近の時間が多い順（同じなら最後に学習した日が新しい順）
  const byLast = (a, b) => (b.last > a.last ? 1 : b.last < a.last ? -1 : 0)
  const MSORT = { m7: (a, b) => b.m7 - a.m7 || b.m30 - a.m30 || byLast(a, b) || b.mins - a.mins, days: (a, b) => b.days.size - a.days.size || b.mins - a.mins, m30: (a, b) => b.m30 - a.m30 || b.m90 - a.m90 || (b.last > a.last ? 1 : b.last < a.last ? -1 : 0) || b.mins - a.mins, m90: (a, b) => b.m90 - a.m90 || (b.last > a.last ? 1 : b.last < a.last ? -1 : 0) || b.mins - a.mins, last: (a, b) => (b.last > a.last ? 1 : b.last < a.last ? -1 : 0) || b.mins - a.mins, mins: (a, b) => b.mins - a.mins }
  const mats = agg.mats.filter(x => !q || x.title.includes(q)).sort(MSORT[msort] || MSORT.m30)
  const setMap = (k, v) => api.setting('learnMap', { ...map, [k]: v || undefined })
  const sel = x => {
    const k = mapKey('s', x.key), cur = map[k] || '', g = guessSubject(x.title, subjects)
    return html`<select class="sel-s" value=${cur} onChange=${e => setMap(k, e.target.value)} aria-label=${x.title + 'のテーマ'}>
      <option value="" selected=${!cur}>自動（${g ? subjName(g) : 'なし'}）</option>
      ${subjects.map(sb => html`<option value=${sb.id} selected=${cur === sb.id}>${sb.name}</option>`)}
      <option value="none" selected=${cur === 'none'}>対象外</option></select>`
  }
  const monthKeys12 = months.slice(-12)
  return html`
    <div class="stats">
      <${Stat} label="Studyplus の合計" value=${fmtH(agg.total)} sub=${`${fmtDate(agg.first)} 〜 ${fmtDate(agg.last)}・${agg.days.size.toLocaleString()}日`} />
      <${Stat} label=${`${y}年`} value=${fmtH(yearMins)} sub=${`1日あたり ${round(yearMins / Math.max(1, (keyToDate(today) - keyToDate(`${y}-01-01`)) / 864e5 + 1), 0)}分`} />
      <${Stat} label="直近30日" value=${fmtH(last30)} sub=${`1日あたり ${Math.round(last30 / 30)}分`} />
      <${Stat} label="教材" value=${`${agg.mats.length}教材`} sub=${`テーマにつながっている ${agg.mats.filter(x => subjOfMat[x.key]).length}`} />
    </div>
    <div class="toolbar"><span class="muted small">グラフの内訳</span><${Tabs} small tabs=${[['subject', 'テーマ別'], ['material', '教材別'], ['type', '種類別']]} value=${stackBy} onChange=${setStackBy} />
      ${stackBy === 'subject' && agg.mats.some(x => !subjOfMat[x.key]) && html`<span class="muted small">「テーマなし」は、下の教材ごとでテーマを選ぶと振り分けられます</span>`}</div>
    <div class="grid g-3 sp-charts">
      <${Card} title="年ごと">
        <${StackedColumns} keys=${keys} rows=${yearRows} height=${200} yFmt=${v => `${Math.round(v)}h`} tipTitle=${r => `${r.yk}年`} />
      <//>
      <${Card} title="月ごと" right=${html`<${Tabs} small tabs=${[[12, '1年'], [24, '2年'], [60, '5年']]} value=${span} onChange=${setSpan} />`}>
        <${StackedColumns} keys=${keys} rows=${rows} height=${200} yFmt=${v => `${round(v, 1)}h`} tipTitle=${r => `${r.mk.slice(0, 4)}年${+r.mk.slice(5)}月`} />
      <//>
      <${Card} title="日ごと" sub=${`${dayOn}日・1日あたり ${Math.round(dayTot / dspan)}分`} right=${html`<${Tabs} small tabs=${[[30, '30日'], [60, '60日'], [90, '90日']]} value=${dspan} onChange=${setDspan} />`}>
        <${StackedColumns} keys=${keys} rows=${dayRows} height=${200} yFmt=${v => `${Math.round(v)}分`} tipTitle=${r => fmtDate(r.dk)} />
      <//>
    </div>
    <${Card} title="教材ごと" sub="テーマを選ぶと、その教材の時間がロードマップの月の実績（○日・h）に入ります。自動はテーマのキーワードが教材名に入っているかで決めています" pad=${false}
      right=${html`<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select style="width:auto" value=${msort} onChange=${e => setMsort(e.target.value)} aria-label="教材の並び">${SORTS.map(([k, l]) => html`<option value=${k} selected=${msort === k}>${l}</option>`)}</select><div class="search"><input placeholder="教材を探す" value=${q} onInput=${e => setQ(e.target.value)} /></div></div>`}>
      <div class="tbl-wrap sp-mats"><table class="tbl">
        <thead><tr><th>教材</th><th>テーマ</th>${[['m7', '直近7日'], ['m30', '直近30日'], ['m90', '直近90日'], ['last', '最後'], ['mins', '合計'], ['days', '日数']].map(([k, l]) => html`<th class="num"><button class=${cls('th-sort', msort === k && 'on')} onClick=${() => setMsort(k)} title=${`${l}で並べる`}>${l}${msort === k ? ' ▼' : ''}</button></th>`)}<th>直近12か月</th></tr></thead>
        <tbody>${(showAll || q ? mats : mats.slice(0, 30)).map(x => { const c = colorOf(x.row); return html`<tr>
          <td class="sp-mt" style=${{ '--c': c }}><b>${x.title}</b><small class="muted d-b">${SP_TYPES[x.type] || x.type || ''}${x.records ? `・${x.records.toLocaleString()}回` : ''}・${fmtDate(x.first)}〜</small></td>
          <td>${sel(x)}</td>
          <td class=${cls('num', msort === 'm7' && 'b')}>${x.m7 ? mh(x.m7) : ''}</td>
          <td class=${cls('num', msort === 'm30' && 'b')}>${x.m30 ? mh(x.m30) : ''}</td>
          <td class=${cls('num', msort === 'm90' && 'b')}>${x.m90 ? fmtH(x.m90) : ''}</td>
          <td class=${cls('num small', msort === 'last' && 'b')} title=${fmtDate(x.last)}>${ago(x.last)}</td>
          <td class=${cls('num', msort === 'mins' && 'b')}>${fmtH(x.mins)}</td><td class=${cls('num', msort === 'days' && 'b')}>${x.days.size}</td>
          <td><${Spark} values=${monthKeys12.map(k => (x.months[k] || 0) / 60)} width=${110} height=${26} color=${c} /></td></tr>` })}</tbody>
      </table></div>
      ${!showAll && !q && mats.length > 30 && html`<div class="card-f"><button class="link" onClick=${() => setShowAll(true)}>残り ${mats.length - 30}件も表示</button></div>`}
    <//>
    <${Card} title="直近の記録">
      <ul class="sp-recent">${(sp.recent || []).map(r => html`<li style=${{ '--c': colorOf(r) }}>
        <span class="muted small">${fmtDate(r.date, false)} ${r.start_time ? r.start_time.slice(0, 5) : ''}</span>
        <span><b>${r.material_title}</b>${r.comment && html`<small class="muted d-b">${r.comment}</small>`}</span>
        <span class="num">${fmtHM(r.duration_sec)}${r.amount != null ? html`<small class="muted d-b">${r.amount}${r.unit}</small>` : ''}</span></li>`)}</ul>
    <//>`
}
