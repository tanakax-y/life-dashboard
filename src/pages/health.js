// 健康：iPhone のヘルスケアから毎日届く記録（health_metrics_daily）を、見出しごとに並べる。データのある項目だけ出す
import { html, dayKey, addDays, keyToDate, round, avg, fmtDate } from '../lib.js'
import { useHealth, reloadLifelog } from '../store.js'
import { Tabs, PageHead, Stat, useLocal, go } from '../ui.js'
import { Icon } from '../icons.js'
import { Spark } from '../charts.js'
import { healthOk } from '../analysis.js'
import { Health as HealthCharts, METRICS, healthNorm } from './log.js'

// 上に大きく出す項目（データがあるものだけ）
const TOP = ['steps', 'sleep_hours', 'active_kcal', 'resting_hr', 'weight_kg', 'diet_kcal']

export function Health() {
  const health = useHealth()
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
    ${health && data.length > 0 && html`<p class="small muted" style="margin-top:16px">送り方の設定は <button class="link" onClick=${() => go('settings', 'health')}>設定 → ヘルスケア連携</button></p>`}
  </div>`
}
