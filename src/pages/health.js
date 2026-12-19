// 健康：iPhone のヘルスケアから毎日届く記録（health_metrics_daily）を、見出しごとに並べる。データのある項目だけ出す
import { html, useState, useEffect, useMemo, dayKey, addDays, keyToDate, round, avg, fmtDate, startOfWeek, todayKey, hours } from '../lib.js'
import { useHealth, useStore, reloadLifelog, useFin, useLifelog } from '../store.js'
import { cellView, itemsAt, monthDays, dayCls, DayHead, MonthNav, PlaceModal } from './daily-matrix.js'
import { thisMonth, dailyDone } from '../learn.js'
import { Tabs, PageHead, Stat, Card, useLocal, go, openDay, RangeTabs } from '../ui.js'
import { Icon } from '../icons.js'
import { Spark, Columns, GroupedColumns, compact } from '../charts.js'
import { healthOk, dimOf, DIMS, learnPerWeek, learnWeekHours, weekList } from '../analysis.js'
import { useLogSummary, useExerciseTime } from '../derived.js'
import { Health as HealthCharts, METRICS, healthNorm, healthGoals, goalMet } from './log.js'

// 上に大きく出す項目（データがあるものだけ）
const TOP = ['steps', 'sleep_hours', 'active_kcal', 'resting_hr', 'weight_kg', 'diet_kcal']

export function Health({ sub }) {
  const health = useHealth()
  useEffect(() => { if (sub) setTimeout(() => document.getElementById('h-' + sub)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120) }, [sub, !!health])
  const [range, setRange] = useLocal('health.range', 12)
  const data = (health || []).filter(healthOk)
  const goals = healthGoals(useStore())
  const tiles = TOP.filter(k => data.some(h => h.metric === k)).map(k => {
    const M = METRICS[k], from = dayKey(addDays(new Date(), -28))
    const raw = data.filter(h => h.metric === k && h.day >= from)
    if (!raw.length) return null
    const n = healthNorm(k, raw.map(h => Number(h.value))), ys = raw.map(h => n(Number(h.value)))
    const last = raw[raw.length - 1], a7 = avg(ys.slice(-7)), g = goals[k]
    const met = g != null ? `・目標 ${M.fmt(g)}${M.unit}（7日で${ys.slice(-7).filter(y => goalMet(k, y, g)).length}回）` : ''
    return html`<${Stat} label=${M.label} value=${`${M.fmt(ys[ys.length - 1])}${M.unit}`} onClick=${() => document.getElementById('hm-' + k)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
      sub=${`${fmtDate(last.day)}・7日平均 ${M.fmt(a7)}${M.unit}${met}`} spark=${html`<${Spark} values=${ys} color=${M.color} />`} />`
  }).filter(Boolean)
  return html`<div class="page">
    <${PageHead} title="健康" sub="iPhone のヘルスケアから毎日届く記録。データのある項目だけが出ます"
      right=${html`<${RangeTabs} value=${range} onChange=${setRange} /><button class="icon-btn" onClick=${reloadLifelog} title="読み直す"><${Icon} name="refresh" /></button>`} />
    ${!health && html`<div class="loading">ヘルスケアの記録を読み込み中…</div>`}
    ${health && tiles.length > 0 && html`<div class="stats">${tiles}</div>`}
    ${health && html`<${HealthCharts} health=${health} range=${range} />`}
    ${health && html`<${LifelogCompare} range=${range} />`}
    <${HealthDaily} health=${health} />
    ${health && html`<${Smoke} range=${range} />`}
    ${health && data.length > 0 && html`<p class="small muted" style="margin-top:16px">送り方の設定は <button class="link" onClick=${() => go('settings', 'health')}>設定 → ヘルスケア連携</button></p>`}
  </div>`
}

/* ---------- たばこ：LifeLog の本数（tb_smokes）と、時間の記録の「たばこ」に分類したアクション ---------- */
function Smoke({ range }) {
  const s = useStore()
  const ll = s.lifelog, sum0 = useLogSummary(s)
  const map = s.profile.settings?.actionMap || {}
  const D = useMemo(() => {
    if (!ll || ll.error || !sum0) return null
    const ids = new Set(ll.actions.filter(a => dimOf(a, map) === 'smoke').map(a => a.id))
    const smokes = ll.smokes || []
    if (!ids.size && !smokes.length) return null
    const count = {}, mins = {}, times = {}
    for (const x of smokes) { const k = dayKey(new Date(x.at)); count[k] = (count[k] || 0) + 1 }
    for (const [k, d] of Object.entries(sum0.byDay)) for (const [id, m] of Object.entries(d)) if (ids.has(id)) mins[k] = (mins[k] || 0) + m
    for (const l of ll.logs) if (ids.has(l.action_id)) { const k = dayKey(new Date(l.started_at)); times[k] = (times[k] || 0) + 1 }
    // 時間帯：本数の記録があればそれを、なければ時間の記録の始まりを数える
    const hrs = Array(24).fill(0), byCount = smokes.length > 0
    for (const t of byCount ? smokes.map(x => x.at) : ll.logs.filter(l => ids.has(l.action_id)).map(l => l.started_at)) hrs[new Date(t).getHours()]++
    const first = smokes.length ? dayKey(new Date(smokes[0].at)) : null
    return { count, mins, times, hrs, byCount, first, hasTime: ids.size > 0 }
  }, [ll, sum0, map])
  if (!D) return null
  const today = todayKey(), days = Array.from({ length: range * 7 }, (_, i) => dayKey(addDays(new Date(), i - range * 7 + 1)))
  const last7 = days.slice(-7)
  const weekly = range > 12
  const bucket = f => {
    if (!weekly) return days.map(k => ({ x: k, label: `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`, value: f(k) }))
    const m = new Map(); for (const k of days) { const w = dayKey(startOfWeek(keyToDate(k))); m.set(w, (m.get(w) || 0) + f(k)) }
    return [...m].map(([w, v]) => ({ x: w, label: `${Number(w.slice(5, 7))}/${Number(w.slice(8))}`, value: v }))
  }
  const per = weekly ? '週' : '日'
  return html`<${Card} id="h-smoke" title="たばこ" sub=${`LifeLog の記録から（読むだけ）。本数は「たばこ」ボタン${D.first ? `（${fmtDate(D.first, false)}から）` : ''}、時間は時間の記録で「${DIMS.smoke.label}」に分類したアクション`}>
    <div class="stats">
      <${Stat} label="今日の本数" value=${`${D.count[today] || 0}本`} sub=${`7日平均 ${round(avg(last7.map(k => D.count[k] || 0)), 1)}本`} />
      ${D.hasTime && html`<${Stat} label="たばこの時間（7日平均）" value=${hours(avg(last7.map(k => D.mins[k] || 0)))} sub=${`1日 ${round(avg(last7.map(k => D.times[k] || 0)), 1)}回（時間の記録）`} />`}
    </div>
    <h4 class="sub-h">${per}ごとの本数</h4>
    <${Columns} data=${bucket(k => D.count[k] || 0)} onPick=${d => openDay(d.x)} height=${150} integer yFmt=${v => v} color=${DIMS.smoke.color} tipFmt=${d => html`<b>${d.label}${weekly ? ' の週' : ''}</b><div>${d.value}本</div>`} />
    ${D.hasTime && html`<h4 class="sub-h">${per}ごとの時間</h4>
    <${Columns} data=${bucket(k => D.mins[k] || 0)} onPick=${d => openDay(d.x)} height=${150} yFmt=${v => `${Math.round(v)}分`} color=${DIMS.smoke.color} tipFmt=${d => html`<b>${d.label}${weekly ? ' の週' : ''}</b><div>${Math.round(d.value)}分</div>`} />`}
    <h4 class="sub-h">時間帯（${D.byCount ? '本数の記録' : '時間の記録の始まり'}）</h4>
    <${Columns} data=${D.hrs.map((v, h) => ({ x: h, label: `${h}時`, value: v }))} height=${130} integer every=${3} yFmt=${v => v} color=${DIMS.smoke.color} tipFmt=${d => html`<b>${d.label}台</b><div>${d.value}回</div>`} />
    <${SmokeCost} count=${D.count} />
  <//>`
}

/* ---------- LifeLog とくらべる（つなぎ 10〜12）：日付でつなぐ。LifeLog は読むだけ ---------- */
const EX_RE = /ウォーキング|散歩|ジョギング|ランニング|筋トレ|スクワット|腹筋|腕立て|階段|ジム|ストレッチ|ヨガ|運動|🚶|💪|🏃/
const MEAL_RE = /朝食|昼食|夕食|夕飯|朝ご飯|昼ご飯|夜ご飯|ランチ/
const ASKEN_RE = /あすけん/
const dayList = n => Array.from({ length: n }, (_, i) => dayKey(addDays(new Date(), i - n + 1)))
const metricByDay = (data, m) => { const o = {}; for (const h of data) if (h.metric === m) o[h.day] = Number(h.value); return o }
const short = k => `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`

function LifelogCompare({ range }) {
  const s = useStore()
  const health = useHealth()
  const sum = useLogSummary(s)
  const E = useExerciseTime(s)
  const ll = s.lifelog
  if (!ll || ll.error || !sum) return null
  const data = (health || []).filter(healthOk)
  const cards = [html`<${SleepCompare} sum=${sum} data=${data} range=${range} />`, html`<${MoveCompare} ll=${ll} sum=${sum} data=${data} E=${E} range=${range} />`, html`<${MealCompare} ll=${ll} sum=${sum} data=${data} />`]
  return html`<div class="section-h"><h2>LifeLog とくらべる</h2><span class="muted small">同じ日の LifeLog の記録と並べます（LifeLog 側は変えません）</span></div>
    <div class="grid g-2">${cards}</div>`
}

// 毎日の記録：LifeLog のデイリーのうち「健康」に置いた項目（ウォーキング・筋トレ・階段など）を月の表で。歩数はヘルスケアから
const NOPLACE = {}
function HealthDaily({ health }) {
  const s = useStore()
  useLifelog()
  const sum = useLogSummary(s)
  const [m, setM] = useState(thisMonth())
  const [place, setPlace] = useState(false)
  const ll = s.lifelog
  if (!ll || ll.error) return null
  const places = s.profile.settings?.llPlace || NOPLACE
  const items = itemsAt(ll, places, 'health')
  const steps = metricByDay((health || []).filter(healthOk), 'steps')
  const days = monthDays(m), today = todayKey(), vals = sum?.vals || {}
  const hasSteps = days.some(d => steps[d] != null)
  return html`<div class="section-h" id="h-daily"><h2>毎日の記録</h2><span class="muted small">LifeLog のデイリーのうち健康に置いた項目（LifeLog 側は変えません）</span></div>
    <div class="toolbar"><${MonthNav} m=${m} setM=${setM} /><span style="flex:1"></span><button class="btn ghost small" onClick=${() => setPlace(true)}>項目の置き場所</button></div>
    ${!items.length ? html`<p class="hint">健康に置いた項目がありません。「項目の置き場所」で選べます。</p>` : html`
    <div class="tl-wrap card dm-wrap"><table class="tl dm">
      <thead><tr><th class="sticky dm-d">日付</th>${items.map(i => html`<th class="dm-i" title=${i.name}>${i.icon && !/^[a-z]+$/.test(i.icon) ? i.icon : ''} ${i.name}</th>`)}${hasSteps && html`<th class="dm-i" title="ヘルスケアの歩数">👣 歩数</th>`}</tr></thead>
      <tbody>${days.map(d => html`<tr class=${dayCls(d, today)}><${DayHead} d=${d} />
        ${items.map(i => { const v = vals[i.id]?.[d]; const x = cellView(i, v); return html`<td class=${'dm-v ' + x.c} title=${v != null && x.c === 'tx' ? v : null}>${x.t}</td>` })}
        ${hasSteps && html`<td class="dm-v num">${steps[d] != null ? Math.round(steps[d]).toLocaleString() : ''}</td>`}</tr>`)}</tbody>
      <tfoot><tr><td class="sticky dm-d">計</td>${items.map(i => html`<td class="dm-v num">${days.filter(d => dailyDone(i, vals[i.id]?.[d])).length || ''}</td>`)}
        ${hasSteps && (xs => html`<td class="dm-v num">${xs.length ? `平均 ${Math.round(avg(xs)).toLocaleString()}` : ''}</td>`)(days.map(d => steps[d]).filter(v => v != null))}</tr></tfoot>
    </table></div>`}
    ${place && html`<${PlaceModal} ll=${ll} places=${places} onClose=${() => setPlace(false)} />`}`
}

// 11 眠る：LifeLog の睡眠（起きた日）とヘルスケアの睡眠時間。差の大きい日はつけ忘れ・つけ間違いの候補
function SleepCompare({ sum, data, range }) {
  const hk = metricByDay(data, 'sleep_hours'), lg = Object.fromEntries(Object.entries(sum.sleepByDay).map(([k, m]) => [k, m / 60]))
  const days = dayList(range * 7)
  if (!days.some(k => hk[k] != null) || !days.some(k => lg[k] != null)) return null
  const last = dayList(14), both = last.filter(k => hk[k] != null && lg[k] != null)
  const diff = both.length ? avg(both.map(k => hk[k] - lg[k])) : null
  const far = both.filter(k => Math.abs(hk[k] - lg[k]) >= 1.5).reverse().slice(0, 3)
  const rows = days.filter(k => hk[k] != null || lg[k] != null).map(k => ({ x: k, label: short(k), values: { hk: hk[k], lg: lg[k] } }))
  const a = o => { const xs = last.filter(k => o[k] != null).map(k => o[k]); return xs.length ? `${round(avg(xs), 1)}h` : '—' }
  return html`<${Card} id="h-sleep" title="眠る：睡眠時間" sub="ヘルスケアの睡眠時間と、LifeLog の「睡眠」に分類したアクション（起きた日に数える）">
    <div class="stats tight">
      <${Stat} label="ヘルスケア（14日平均）" value=${a(hk)} />
      <${Stat} label="LifeLog（14日平均）" value=${a(lg)} />
      ${diff != null && html`<${Stat} label="2つの差" value=${`${diff >= 0 ? '+' : '−'}${round(Math.abs(diff), 1)}h`} sub=${`両方ある${both.length}日で、${diff >= 0 ? 'ヘルスケア' : 'LifeLog'}のほうが長い`} />`}
    </div>
    <${GroupedColumns} height=${170} keys=${[{ key: 'hk', label: 'ヘルスケア', color: 'var(--s7)' }, { key: 'lg', label: 'LifeLog', color: 'var(--s3)' }]} rows=${rows}
      yFmt=${v => `${round(v, 1)}h`}
      tipFmt=${r => { const k = r.x; return html`<b>${fmtDate(k)}</b><div>ヘルスケア ${hk[k] != null ? `${round(hk[k], 1)}h` : '—'}</div><div>LifeLog ${lg[k] != null ? `${round(lg[k], 1)}h` : '—'}</div>` }} />
    ${far.length > 0 && html`<p class="small muted">差が1.5時間以上の日：${far.map(k => `${short(k)}（ヘルスケア ${round(hk[k], 1)}h・LifeLog ${round(lg[k], 1)}h）`).join('、')}。つけ忘れ・つけ間違いがないか見てください</p>`}
  <//>`
}

// 10 動く：LifeLog の運動の習慣（ウォーキング・筋トレ・階段など）をした日・しなかった日の歩数、運動の時間（LifeLog＋Studyplus の Goals など）
function MoveCompare({ ll, sum, data, E, range }) {
  const steps = metricByDay(data, 'steps')
  const ex = dItems(ll).filter(i => EX_RE.test(`${i.name} ${i.icon || ''}`))
  const last = dayList(28)
  const rows = ex.map(i => {
    const v = sum.vals[i.id] || {}
    const did = last.filter(k => sum.isDone(v[k])), not = last.filter(k => v[k] != null && !sum.isDone(v[k]) && v[k] !== '-')
    const st = ks => { const xs = ks.filter(k => steps[k] != null).map(k => steps[k]); return xs.length ? Math.round(avg(xs)) : null }
    return { i, n: did.length, a: st(did), b: st(not) }
  }).filter(r => r.n > 0 || r.b != null)
  const wk = E ? learnPerWeek(E, 28) : null
  const weeks = weekList(Math.min(range, 26))
  if (!rows.length && !(wk && wk.h > 0)) return null
  return html`<${Card} id="h-move" title="動く：運動の習慣と歩数" sub="LifeLog の運動の習慣をした日・しなかった日の歩数（直近4週）。運動の時間は LifeLog の「運動・健康」と Studyplus の運動の教材（重なりは1回）">
    ${wk && html`<div class="stats tight"><${Stat} label="運動の時間（直近4週）" value=${`${round(wk.h, 1)}h/週`} sub=${[wk.ll >= 0.05 && `LifeLog ${round(wk.ll, 1)}h`, wk.sp >= 0.05 && `Studyplus ${round(wk.sp, 1)}h`].filter(Boolean).join('・') || '記録なし'} />
      ${Object.keys(steps).length > 0 && html`<${Stat} label="歩数（直近4週の平均）" value=${`${Math.round(avg(last.filter(k => steps[k] != null).map(k => steps[k]))).toLocaleString()}歩`} />`}</div>`}
    ${rows.length > 0 && html`<div class="tbl-wrap"><table class="tbl small"><thead><tr><th>習慣</th><th class="num">した日</th><th class="num">した日の歩数</th><th class="num">しなかった日</th></tr></thead>
      <tbody>${rows.map(r => html`<tr><td>${r.i.icon && !/^[a-z]+$/.test(r.i.icon) ? r.i.icon + ' ' : ''}${r.i.name}</td><td class="num">${r.n}/28日</td>
        <td class="num">${r.a != null ? `${r.a.toLocaleString()}歩` : '—'}</td><td class="num">${r.b != null ? `${r.b.toLocaleString()}歩` : '—'}</td></tr>`)}</tbody></table></div>`}
    ${E && html`<h4 class="sub-h">週ごとの運動の時間</h4>
    <${Columns} data=${weeks.map(w => ({ x: w, label: short(w), value: learnWeekHours(E, w) }))} height=${130} yFmt=${v => `${round(v, 1)}h`} color="var(--s6)" tipFmt=${d => html`<b>${d.label} の週</b><div>${round(d.value, 1)}時間</div>`} />`}
  <//>`
}
// デイリーの項目（習慣にしていないチェックも含む。隠したものは除く）
const dItems = ll => (ll.dailyItems || []).filter(i => !i.hidden)

// 12 食べる：LifeLog の食事（アクション・昼食などの記録）と「あすけん」のチェック、ヘルスケアに届いた摂取エネルギー・PFC
function MealCompare({ ll, sum, data }) {
  const items = dItems(ll)
  const meals = items.filter(i => MEAL_RE.test(i.name) && !EX_RE.test(i.name) && i.kind !== 'check')
  const asken = items.find(i => ASKEN_RE.test(i.name))
  const mealActs = new Set(ll.actions.filter(a => /食事|朝食|昼食|夕食|🍴|🍽/.test(`${a.name} ${a.icon || ''}`)).map(a => a.id))
  const times = {}; for (const l of ll.logs) if (mealActs.has(l.action_id)) { const k = dayKey(new Date(l.started_at)); times[k] = (times[k] || 0) + 1 }
  const kcal = metricByDay(data, 'diet_kcal'), P = metricByDay(data, 'protein_g'), F = metricByDay(data, 'fat_g'), C = metricByDay(data, 'carbs_g')
  const days = dayList(14).reverse()
  const rows = days.map(k => {
    const txt = meals.map(i => { const v = (sum.vals[i.id] || {})[k]; return v && v !== '-' ? `${i.name} ${v}` : null }).filter(Boolean)
    const ak = asken ? (sum.vals[asken.id] || {})[k] : undefined
    return { k, n: times[k] || 0, txt, ak: ak == null ? null : sum.isDone(ak), kcal: kcal[k], pfc: P[k] != null ? [P[k], F[k], C[k]] : null }
  }).filter(r => r.n || r.txt.length || r.ak != null || r.kcal != null)
  if (!rows.length || (!mealActs.size && !meals.length && !asken)) return null
  const ak = rows.filter(r => r.ak), miss = ak.filter(r => r.kcal == null)
  return html`<${Card} id="h-meal" title="食べる：食事の記録" sub="LifeLog の食事（アクション・昼食などの記録）と、ヘルスケアに届いた摂取エネルギー・PFC（あすけん など）。直近14日">
    ${asken && html`<p class="small">「${asken.name}」にチェックした日 ${ak.length}日のうち、ヘルスケアに食事が届いたのは ${ak.length - miss.length}日${miss.length ? html`<span class="muted">（届いていない日：${miss.map(r => short(r.k)).join('、')}）</span>` : ''}</p>`}
    <div class="tbl-wrap"><table class="tbl small"><thead><tr><th>日付</th><th>LifeLog</th>${asken && html`<th>${asken.name}</th>`}<th class="num">摂取</th><th class="num">P・F・C</th></tr></thead>
      <tbody>${rows.map(r => html`<tr><td>${fmtDate(r.k, false)}</td><td>${[r.n ? `食事 ${r.n}回` : '', ...r.txt].filter(Boolean).join('・') || html`<span class="muted">—</span>`}</td>
        ${asken && html`<td>${r.ak == null ? html`<span class="muted">—</span>` : r.ak ? '✓' : html`<span class="muted">しなかった</span>`}</td>`}
        <td class="num">${r.kcal != null ? `${Math.round(r.kcal).toLocaleString()}kcal` : html`<span class="muted">—</span>`}</td>
        <td class="num">${r.pfc ? r.pfc.map(x => (x == null ? '—' : Math.round(x))).join('・') + 'g' : html`<span class="muted">—</span>`}</td></tr>`)}</tbody></table></div>
  <//>`
}

// 13 たばこ代：明細の「タバコ」の分類の月ごとの合計（お金の明細を読み込む）
function SmokeCost({ count }) {
  const s = useStore()
  const ready = useFin()
  const cat = s.ld_fin_categories.find(c => /タバコ|たばこ|煙草/.test(c.name))
  if (!ready || !cat) return null
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11 + i); return dayKey(d).slice(0, 7) })
  const by = {}; for (const t of s.ld_fin_transactions) if (t.category_id === cat.id && !t.excluded) { const m = t.date.slice(0, 7); by[m] = (by[m] || 0) - Number(t.amount || 0) }
  const total = months.reduce((a, m) => a + (by[m] || 0), 0)
  if (!total) return null
  const nOf = m => Object.entries(count).filter(([k]) => k.startsWith(m)).reduce((a, [, v]) => a + v, 0)
  const yen = v => `${Math.round(v).toLocaleString()}円`
  const cur = months[11], prev = months[10]
  return html`<h4 class="sub-h">たばこ代（明細の「${cat.name}」）</h4>
    <div class="stats tight"><${Stat} label="今月" value=${yen(by[cur] || 0)} sub=${`先月 ${yen(by[prev] || 0)}`} /><${Stat} label="12か月の合計" value=${yen(total)} sub=${`月平均 ${yen(total / 12)}`} /></div>
    <${Columns} data=${months.map(m => ({ x: m, label: `${Number(m.slice(5))}月`, value: by[m] || 0 }))} height=${130} yFmt=${v => compact(v)} color=${DIMS.smoke.color}
      tipFmt=${d => { const n = nOf(d.x); return html`<b>${d.x.slice(0, 4)}年${d.label}</b><div>${yen(d.value)}</div>${n > 0 && html`<div>本数の記録 ${n}本</div>`}` }} />`
}
