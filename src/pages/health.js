// 健康：iPhone のヘルスケアから毎日届く記録（health_metrics_daily）を、見出しごとに並べる。データのある項目だけ出す
import { html, useEffect, useMemo, dayKey, addDays, keyToDate, round, avg, fmtDate, startOfWeek, todayKey, hours } from '../lib.js'
import { useHealth, useStore, reloadLifelog } from '../store.js'
import { Tabs, PageHead, Stat, Card, useLocal, go } from '../ui.js'
import { Icon } from '../icons.js'
import { Spark, Columns } from '../charts.js'
import { healthOk, dimOf, DIMS } from '../analysis.js'
import { useLogSummary } from '../derived.js'
import { Health as HealthCharts, METRICS, healthNorm } from './log.js'

// 上に大きく出す項目（データがあるものだけ）
const TOP = ['steps', 'sleep_hours', 'active_kcal', 'resting_hr', 'weight_kg', 'diet_kcal']

export function Health({ sub }) {
  const health = useHealth()
  useEffect(() => { if (sub) setTimeout(() => document.getElementById('h-' + sub)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120) }, [sub, !!health])
  const [range, setRange] = useLocal('health.range', 12)
  const data = (health || []).filter(healthOk)
  const tiles = TOP.filter(k => data.some(h => h.metric === k)).map(k => {
    const M = METRICS[k], from = dayKey(addDays(new Date(), -28))
    const raw = data.filter(h => h.metric === k && h.day >= from)
    if (!raw.length) return null
    const n = healthNorm(k, raw.map(h => Number(h.value))), ys = raw.map(h => n(Number(h.value)))
    const last = raw[raw.length - 1], a7 = avg(ys.slice(-7))
    return html`<${Stat} label=${M.label} value=${`${M.fmt(ys[ys.length - 1])}${M.unit}`}
      sub=${`${fmtDate(last.day)}・7日平均 ${M.fmt(a7)}${M.unit}`} spark=${html`<${Spark} values=${ys} color=${M.color} />`} />`
  }).filter(Boolean)
  return html`<div class="page">
    <${PageHead} title="健康" sub="iPhone のヘルスケアから毎日届く記録。データのある項目だけが出ます"
      right=${html`<${Tabs} small tabs=${[[4, '4週'], [12, '12週'], [26, '半年'], [52, '1年']]} value=${range} onChange=${setRange} /><button class="icon-btn" onClick=${reloadLifelog} title="読み直す"><${Icon} name="refresh" /></button>`} />
    ${!health && html`<div class="loading">ヘルスケアの記録を読み込み中…</div>`}
    ${health && tiles.length > 0 && html`<div class="stats">${tiles}</div>`}
    ${health && html`<${HealthCharts} health=${health} range=${range} />`}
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
    <${Columns} data=${bucket(k => D.count[k] || 0)} height=${150} integer yFmt=${v => v} color=${DIMS.smoke.color} tipFmt=${d => html`<b>${d.label}${weekly ? ' の週' : ''}</b><div>${d.value}本</div>`} />
    ${D.hasTime && html`<h4 class="sub-h">${per}ごとの時間</h4>
    <${Columns} data=${bucket(k => D.mins[k] || 0)} height=${150} yFmt=${v => `${Math.round(v)}分`} color=${DIMS.smoke.color} tipFmt=${d => html`<b>${d.label}${weekly ? ' の週' : ''}</b><div>${Math.round(d.value)}分</div>`} />`}
    <h4 class="sub-h">時間帯（${D.byCount ? '本数の記録' : '時間の記録の始まり'}）</h4>
    <${Columns} data=${D.hrs.map((v, h) => ({ x: h, label: `${h}時`, value: v }))} height=${130} integer every=${3} yFmt=${v => v} color=${DIMS.smoke.color} tipFmt=${d => html`<b>${d.label}台</b><div>${d.value}回</div>`} />
  <//>`
}
