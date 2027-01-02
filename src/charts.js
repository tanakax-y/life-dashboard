// 依存なしの SVG チャート。色は CSS 変数（--s1〜--s8 は系列色、ライト/ダークで切り替わる）
import { html, useState, useRef, useEffect, useMemo, round, sgn } from './lib.js'

export function useWidth(init = 600) {
  const ref = useRef(null)
  const [w, setW] = useState(init)
  useEffect(() => {
    const el = ref.current; if (!el) return
    const ro = new ResizeObserver(es => { const x = Math.floor(es[0].contentRect.width); if (x > 0) setW(x) })
    ro.observe(el); setW(Math.floor(el.getBoundingClientRect().width) || init)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

// きりのいい目盛り
export function niceTicks(min, max, n = 4) {
  if (!isFinite(min) || !isFinite(max)) return [0, 1]
  if (min === max) { max = min + 1; min = min - (min ? Math.abs(min) * 0.1 : 0) }
  const span = max - min, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0)), err = step0 / mag
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step
  const out = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(round(v, 10))
  return out
}
export const compact = v => {
  const a = Math.abs(v)
  if (a >= 10000) return `${round(v / 10000, a >= 100000 ? 0 : 1)}億`
  if (a >= 1000) return `${round(v / 1000, 1)}千`.replace('.0千', '千')
  return String(round(v, 1))
}

// 万円の軸：1億未満はそのまま（4,000）、1億以上は「1.5億」
export const manTick = v => (Math.abs(v) >= 10000 ? `${round(v / 10000, 1)}億` : Math.round(v).toLocaleString('ja-JP'))

function Tip({ x, y, w, children }) {
  if (x == null) return null
  const left = x > w * 0.62 ? undefined : x + 14, right = x > w * 0.62 ? w - x + 14 : undefined
  return html`<div class="tip" style=${{ left, right, top: Math.max(0, y - 10) }}>${children}</div>`
}
export function Legend({ items }) {
  return html`<div class="legend">${items.map(i => html`<span><i class=${i.kind === 'line' ? 'ln' : i.kind === 'band' ? 'bd' : ''} style=${{ background: i.color }}></i>${i.label}</span>`)}</div>`
}

/* ---------------- 折れ線（帯つき） ----------------
   series: [{ name, color, points:[{x,y}], dash?, dots? }]
   areas:  [{ name, color, opacity, points:[{x,lo,hi}] }]
   右の軸：series に axis: 'r' をつけると、その線だけ右の目盛り（y2Fmt）で描く  */
export function LineChart({ series = [], areas = [], height = 220, xFmt = String, yFmt = compact, tipFmt, yZero = true, refX = [], refY = [], xTicks, yTicks, legend = true, minY, maxY, onPoint, y2Fmt = compact, xMin, xMax }) {
  const [ref, w] = useWidth()
  const [hv, setHv] = useState(null)
  const right = series.filter(s => s.axis === 'r'), left = series.filter(s => s.axis !== 'r')
  const M = { l: 44, r: right.length ? 50 : 14, t: 12, b: 26 }
  const allX = useMemo(() => [...new Set([...series.flatMap(s => s.points.map(p => p.x)), ...areas.flatMap(a => a.points.map(p => p.x))])].sort((a, b) => a - b), [series, areas])
  if (!allX.length) return html`<div ref=${ref} class="empty-chart">データがまだありません</div>`
  let ys = [...left.flatMap(s => s.points.map(p => p.y)), ...areas.flatMap(a => a.points.flatMap(p => [p.lo, p.hi]))].filter(v => v != null && isFinite(v))
  if (yZero) ys.push(0)
  if (minY != null) ys.push(minY); if (maxY != null) ys.push(maxY)
  const ticks = yTicks || niceTicks(Math.min(...ys), Math.max(...ys), height < 160 ? 3 : 4)
  const y0 = ticks[0], y1 = ticks[ticks.length - 1]
  // xMin・xMax：棒グラフと横軸をそろえるとき（両端に半目盛りの余白）
  const x0 = xMin ?? allX[0], xe = xMax ?? allX[allX.length - 1], x1 = xe === x0 ? x0 + 1 : xe
  const iw = Math.max(10, w - M.l - M.r), ih = height - M.t - M.b
  const X = v => M.l + (v - x0) / (x1 - x0) * iw
  const Y = v => M.t + (1 - (v - y0) / (y1 - y0)) * ih
  const ys2 = right.flatMap(s => s.points.map(p => p.y)).filter(v => v != null && isFinite(v))
  const t2 = ys2.length ? niceTicks(Math.min(0, ...ys2), Math.max(...ys2), ticks.length - 1) : []
  const Y2 = v => M.t + (1 - (v - t2[0]) / (t2[t2.length - 1] - t2[0] || 1)) * ih
  const YS = s => (s.axis === 'r' ? Y2 : Y)
  const path = (pts, YY = Y) => pts.filter(p => p.y != null && isFinite(p.y)).map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${YY(p.y).toFixed(1)}`).join('')
  const band = pts => pts.length ? `M${pts.map(p => `${X(p.x).toFixed(1)},${Y(p.hi).toFixed(1)}`).join('L')}L${[...pts].reverse().map(p => `${X(p.x).toFixed(1)},${Y(p.lo).toFixed(1)}`).join('L')}Z` : ''
  const xt = xTicks || niceTicks(x0, x1, Math.max(2, Math.min(8, Math.floor(iw / 70)))).filter(v => v >= x0 && v <= x1)
  const move = e => {
    const r = e.currentTarget.getBoundingClientRect(), mx = e.clientX - r.left
    const v = x0 + (mx - M.l) / iw * (x1 - x0)
    let best = allX[0]; for (const x of allX) if (Math.abs(x - v) < Math.abs(best - v)) best = x
    setHv({ x: best, px: X(best), py: e.clientY - r.top })
  }
  const at = (s, x) => s.points.find(p => p.x === x)
  return html`<div class="chart" ref=${ref}>
    ${legend && (series.length + areas.length) > 1 && html`<${Legend} items=${[...areas.map(a => ({ label: a.name, color: a.color, kind: 'band' })), ...series.filter(s => s.name).map(s => ({ label: s.name, color: s.color, kind: 'line' }))]} />`}
    <div style="position:relative">
      <svg width=${w} height=${height} onMouseMove=${move} onMouseLeave=${() => setHv(null)} onClick=${() => hv && onPoint && onPoint(hv.x)}>
        ${ticks.map(t => html`<g><line x1=${M.l} x2=${w - M.r} y1=${Y(t)} y2=${Y(t)} class=${t === 0 ? 'axis0' : 'grid'} /><text x=${M.l - 6} y=${Y(t) + 4} class="tick" text-anchor="end">${yFmt(t)}</text></g>`)}
        ${t2.map(t => html`<text x=${w - M.r + 6} y=${Y2(t) + 4} class="tick" text-anchor="start">${y2Fmt(t)}</text>`)}
        ${xt.map(t => html`<text x=${X(t)} y=${height - 6} class="tick" text-anchor="middle">${xFmt(t)}</text>`)}
        ${refX.map(r => html`<g><line x1=${X(r.x)} x2=${X(r.x)} y1=${M.t} y2=${M.t + ih} class="ref" /><text x=${X(r.x) + 4} y=${M.t + 10} class="tick">${r.label}</text></g>`)}
        ${refY.map(r => html`<g><line x1=${M.l} x2=${w - M.r} y1=${Y(r.y)} y2=${Y(r.y)} class="ref" /><text x=${w - M.r} y=${Y(r.y) - 4} class="tick" text-anchor="end">${r.label}</text></g>`)}
        ${areas.map(a => html`<path d=${band(a.points)} fill=${a.color} opacity=${a.opacity ?? 0.14} />`)}
        ${series.map(s => html`<path d=${path(s.points, YS(s))} fill="none" stroke=${s.color} stroke-width=${s.width || 2} stroke-dasharray=${s.dash || ''} stroke-linejoin="round" stroke-linecap="round" />`)}
        ${series.filter(s => s.dots).flatMap(s => s.points.filter(p => p.y != null).map(p => html`<circle cx=${X(p.x)} cy=${YS(s)(p.y)} r="4.5" fill=${s.color} stroke="var(--surface)" stroke-width="2" />`))}
        ${hv && html`<g><line x1=${hv.px} x2=${hv.px} y1=${M.t} y2=${M.t + ih} class="cross" />
          ${series.map(s => { const p = at(s, hv.x); return p && p.y != null ? html`<circle cx=${hv.px} cy=${YS(s)(p.y)} r="4.5" fill=${s.color} stroke="var(--surface)" stroke-width="2" />` : null })}</g>`}
      </svg>
      ${hv && html`<${Tip} x=${hv.px} y=${hv.py} w=${w}>
        ${tipFmt ? tipFmt(hv.x) : html`<b>${xFmt(hv.x)}</b>
          ${areas.map(a => { const p = a.points.find(q => q.x === hv.x); return p ? html`<div><i class="bd" style=${{ background: a.color }}></i>${a.name}: ${yFmt(p.lo)} 〜 ${yFmt(p.hi)}</div>` : null })}
          ${series.map(s => { const p = at(s, hv.x); return p && p.y != null ? html`<div><i class="ln" style=${{ background: s.color }}></i>${s.name ? s.name + ': ' : ''}${(s.axis === 'r' ? y2Fmt : yFmt)(p.y)}</div>` : null })}`}
      <//>`}
    </div>
  </div>`
}

/* ---------------- 縦棒（マイナスも可） ----------------
   data: [{ x, label, value, color? }] */
export function Columns({ data = [], height = 200, yFmt = compact, xFmt, tipFmt, color = 'var(--s1)', negColor = 'var(--s8)', every, refX = [], refY = [], integer = false, maxY, onPick }) {
  const [ref, w] = useWidth()
  const [hv, setHv] = useState(null)
  if (!data.length) return html`<div ref=${ref} class="empty-chart">データがまだありません</div>`
  const M = { l: 44, r: 10, t: 10, b: 26 }
  const vals = data.map(d => d.value || 0)
  const mx = Math.max(0, ...vals, ...refY.map(r => r.y), maxY ?? 0)
  // 件数など整数の値は、目盛りも整数だけにする
  const ticks = integer && mx <= 5 ? Array.from({ length: Math.max(1, Math.ceil(mx)) + 1 }, (_, i) => i)
    : niceTicks(Math.min(0, ...vals), mx, height < 160 ? 3 : 4).filter(t => !integer || Number.isInteger(t))
  const y0 = ticks[0], y1 = ticks[ticks.length - 1]
  const iw = w - M.l - M.r, ih = height - M.t - M.b
  const bw = iw / data.length, bar = Math.max(2, Math.min(24, bw - 2))
  const Y = v => M.t + (1 - (v - y0) / (y1 - y0)) * ih
  const step = every || Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(iw / 54))))
  const rr = Math.min(4, bar / 2)
  const col = (d, i) => {
    const v = d.value || 0, x = M.l + i * bw + (bw - bar) / 2, top = Y(Math.max(0, v)), bot = Y(Math.min(0, v)), h = Math.max(0, bot - top)
    if (h < 0.5) return null
    const c = d.color || (v < 0 ? negColor : color)
    // データ側の端だけ丸める
    const p = v >= 0
      ? `M${x},${bot}V${top + rr}Q${x},${top} ${x + rr},${top}H${x + bar - rr}Q${x + bar},${top} ${x + bar},${top + rr}V${bot}Z`
      : `M${x},${top}V${bot - rr}Q${x},${bot} ${x + rr},${bot}H${x + bar - rr}Q${x + bar},${bot} ${x + bar},${bot - rr}V${top}Z`
    return html`<path d=${p} fill=${c} opacity=${hv && hv.i !== i ? 0.55 : 1} />`
  }
  return html`<div class="chart" ref=${ref}><div style="position:relative">
    <svg width=${w} height=${height} onMouseLeave=${() => setHv(null)}>
      ${ticks.map(t => html`<g><line x1=${M.l} x2=${w - M.r} y1=${Y(t)} y2=${Y(t)} class=${t === 0 ? 'axis0' : 'grid'} /><text x=${M.l - 6} y=${Y(t) + 4} class="tick" text-anchor="end">${yFmt(t)}</text></g>`)}
      ${data.map((d, i) => (i % step === 0 ? html`<text x=${M.l + i * bw + bw / 2} y=${height - 6} class="tick" text-anchor="middle">${xFmt ? xFmt(d) : d.label}</text>` : null))}
      ${refX.map(r => { const i = data.findIndex(d => d.x === r.x); return i < 0 ? null : html`<g><line x1=${M.l + i * bw + bw / 2} x2=${M.l + i * bw + bw / 2} y1=${M.t} y2=${M.t + ih} class="ref" /><text x=${M.l + i * bw + bw / 2 + 4} y=${M.t + 10} class="tick">${r.label}</text></g>` })}
      ${refY.map(r => html`<g><line x1=${M.l} x2=${w - M.r} y1=${Y(r.y)} y2=${Y(r.y)} class="ref" /><text x=${w - M.r} y=${Y(r.y) - 4} class="tick" text-anchor="end">${r.label}</text></g>`)}
      ${data.map(col)}
      ${data.map((d, i) => html`<rect x=${M.l + i * bw} y=${M.t} width=${bw} height=${ih} fill="transparent" style=${onPick ? "cursor:pointer" : null} onClick=${onPick ? () => onPick(d) : null} onMouseMove=${e => { const r = e.currentTarget.ownerSVGElement.getBoundingClientRect(); setHv({ i, px: M.l + i * bw + bw / 2, py: e.clientY - r.top }) }} />`)}
    </svg>
    ${hv && html`<${Tip} x=${hv.px} y=${hv.py} w=${w}>${tipFmt ? tipFmt(data[hv.i]) : html`<b>${data[hv.i].label}</b><div>${yFmt(data[hv.i].value)}</div>`}<//>`}
  </div></div>`
}

/* ---------------- 並べた縦棒（1つの x に系列ごとの棒を横に並べる） ----------------
   keys: [{key,label,color}], rows: [{ x, label, values:{key:v} }] */
export function GroupedColumns({ keys, rows, height = 200, yFmt = compact, tipFmt, every }) {
  const [ref, w] = useWidth()
  const [hv, setHv] = useState(null)
  if (!rows.length) return html`<div ref=${ref} class="empty-chart">データがまだありません</div>`
  const M = { l: 44, r: 10, t: 10, b: 26 }
  const vals = rows.flatMap(r => keys.map(k => r.values[k.key])).filter(v => v != null && isFinite(v))
  const ticks = niceTicks(0, Math.max(1, ...vals), height < 160 ? 3 : 4)
  const y1 = ticks[ticks.length - 1]
  const iw = w - M.l - M.r, ih = height - M.t - M.b
  const bw = iw / rows.length, gap = Math.min(4, bw * 0.2)
  const bar = Math.max(1, Math.min(14, (bw - gap) / keys.length))
  const Y = v => M.t + (1 - v / y1) * ih
  const step = every || Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(iw / 54))))
  return html`<div class="chart" ref=${ref}>
    ${keys.length > 1 && html`<${Legend} items=${keys.map(k => ({ label: k.label, color: k.color }))} />`}
    <div style="position:relative">
    <svg width=${w} height=${height} onMouseLeave=${() => setHv(null)}>
      ${ticks.map(t => html`<g><line x1=${M.l} x2=${w - M.r} y1=${Y(t)} y2=${Y(t)} class=${t === 0 ? 'axis0' : 'grid'} /><text x=${M.l - 6} y=${Y(t) + 4} class="tick" text-anchor="end">${yFmt(t)}</text></g>`)}
      ${rows.map((r, i) => {
        const x0 = M.l + i * bw + (bw - bar * keys.length) / 2
        const bars = keys.map((k, j) => { const v = r.values[k.key]; if (v == null || v <= 0) return null; const top = Y(v), h = Y(0) - top; return h > 0.5 ? html`<rect x=${x0 + j * bar} y=${top} width=${Math.max(1, bar - 1)} height=${h} rx=${Math.min(2, bar / 3)} fill=${k.color} opacity=${hv && hv.i !== i ? 0.55 : 1} />` : null })
        return html`<g>${bars}${i % step === 0 && html`<text x=${M.l + i * bw + bw / 2} y=${height - 6} class="tick" text-anchor="middle">${r.label}</text>`}
          <rect x=${M.l + i * bw} y=${M.t} width=${bw} height=${ih} fill="transparent" onMouseMove=${e => { const b = e.currentTarget.ownerSVGElement.getBoundingClientRect(); setHv({ i, px: M.l + i * bw + bw / 2, py: e.clientY - b.top }) }} /></g>`
      })}
    </svg>
    ${hv && html`<${Tip} x=${hv.px} y=${hv.py} w=${w}>${tipFmt ? tipFmt(rows[hv.i]) : html`<b>${rows[hv.i].label}</b>
      ${keys.map(k => { const v = rows[hv.i].values[k.key]; return html`<div><i style=${{ background: k.color }}></i>${k.label}: ${v != null ? yFmt(v) : '—'}</div>` })}`}<//>`}
    </div>
  </div>`
}

/* ---------------- 積み上げ縦棒 ----------------
   keys: [{key,label,color}], rows: [{label, values:{key:v}}] */
export function StackedColumns({ keys, rows, height = 220, yFmt = v => `${round(v, 1)}h`, tipTitle = r => r.label, every, margin, legend = true }) {
  const [ref, w] = useWidth()
  const [hv, setHv] = useState(null)
  if (!rows.length) return html`<div ref=${ref} class="empty-chart">データがまだありません</div>`
  const M = { l: 40, r: 8, t: 8, b: 26, ...(margin || {}) } // margin：折れ線の図と横軸をそろえるとき（LineChart は l:44・r:14）
  const totals = rows.map(r => keys.reduce((s, k) => s + (r.values[k.key] || 0), 0))
  const ticks = niceTicks(0, Math.max(1, ...totals), 4)
  const y1 = ticks[ticks.length - 1]
  const iw = w - M.l - M.r, ih = height - M.t - M.b
  // 棒が多くて狭いとき（スマホで日ごとの90本など）は、重ならないように細くする
  const bw = iw / rows.length, bar = Math.max(Math.min(4, Math.max(1, bw - 1)), Math.min(24, bw - 4))
  const Y = v => M.t + (1 - v / y1) * ih
  const step = every || Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(iw / 50))))
  return html`<div class="chart" ref=${ref}>
    ${legend && html`<${Legend} items=${keys.map(k => ({ label: k.label, color: k.color }))} />`}
    <div style="position:relative">
    <svg width=${w} height=${height} onMouseLeave=${() => setHv(null)}>
      ${ticks.map(t => html`<g><line x1=${M.l} x2=${w - M.r} y1=${Y(t)} y2=${Y(t)} class=${t === 0 ? 'axis0' : 'grid'} /><text x=${M.l - 6} y=${Y(t) + 4} class="tick" text-anchor="end">${yFmt(t)}</text></g>`)}
      ${rows.map((r, i) => {
        let acc = 0; const x = M.l + i * bw + (bw - bar) / 2
        const segs = keys.map(k => { const v = r.values[k.key] || 0; if (v <= 0) return null; const yTop = Y(acc + v), yBot = Y(acc); acc += v; const h = yBot - yTop - 2; return h > 0.5 ? html`<rect x=${x} y=${yTop + 1} width=${bar} height=${h} rx="2" fill=${k.color} opacity=${hv && hv.i !== i ? 0.55 : 1} />` : null })
        return html`<g>${segs}${i % step === 0 && html`<text x=${M.l + i * bw + bw / 2} y=${height - 6} class="tick" text-anchor="middle">${r.label}</text>`}
          <rect x=${M.l + i * bw} y=${M.t} width=${bw} height=${ih} fill="transparent" onMouseMove=${e => { const b = e.currentTarget.ownerSVGElement.getBoundingClientRect(); setHv({ i, px: M.l + i * bw + bw / 2, py: e.clientY - b.top }) }} /></g>`
      })}
    </svg>
    ${hv && html`<${Tip} x=${hv.px} y=${hv.py} w=${w}><b>${tipTitle(rows[hv.i])}</b>
      ${keys.filter(k => rows[hv.i].values[k.key]).map(k => html`<div><i style=${{ background: k.color }}></i>${k.label}: ${yFmt(rows[hv.i].values[k.key])}</div>`)}
      <div class="muted">合計 ${yFmt(totals[hv.i])}</div><//>`}
    </div>
  </div>`
}

/* ---------------- 資産（上に積む）・負債（下に積む）の縦棒 ＋ 折れ線 ----------------
   keys:  [{ key, label, color, neg? }]  neg の系列は 0 より下に積む（値は正の数で渡す）
   rows:  [{ label, title, values:{ key: v } }]
   lines: [{ label, color, marker: 'dot'|'x', values: [v...] }]（rows と同じ並び） */
export function BalanceBars({ keys, rows, lines = [], height = 300, yFmt = compact, every, onPick }) {
  const [ref, w] = useWidth()
  const [hv, setHv] = useState(null)
  if (!rows.length) return html`<div ref=${ref} class="empty-chart">データがまだありません</div>`
  const M = { l: 48, r: 10, t: 10, b: 26 }
  const pos = keys.filter(k => !k.neg), neg = keys.filter(k => k.neg)
  const up = rows.map(r => pos.reduce((s, k) => s + Math.max(0, r.values[k.key] || 0), 0))
  const down = rows.map(r => neg.reduce((s, k) => s + Math.max(0, r.values[k.key] || 0), 0))
  const lv = lines.flatMap(l => l.values).filter(v => v != null && isFinite(v))
  const ticks = niceTicks(Math.min(0, ...down.map(v => -v), ...lv), Math.max(1, ...up, ...lv), height < 220 ? 4 : 6)
  const y0 = ticks[0], y1 = ticks[ticks.length - 1]
  const iw = Math.max(10, w - M.l - M.r), ih = height - M.t - M.b
  const bw = iw / rows.length, bar = Math.max(2, Math.min(22, bw * 0.72))
  const Y = v => M.t + (1 - (v - y0) / (y1 - y0)) * ih
  const cx = i => M.l + i * bw + bw / 2
  const step = every || Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(iw / 56))))
  const dim = i => (hv && hv.i !== i ? 0.55 : 1)
  const stack = (r, i, ks, sign) => {
    let acc = 0; const x = cx(i) - bar / 2
    return ks.map(k => { const v = Math.max(0, r.values[k.key] || 0); if (!v) return null; const a = Y(sign * acc), b = Y(sign * (acc + v)); acc += v; const top = Math.min(a, b), h = Math.abs(b - a); return h > 0.3 ? html`<rect x=${x} y=${top} width=${bar} height=${h} fill=${k.color} opacity=${dim(i)} />` : null })
  }
  const linePath = l => l.values.map((v, i) => (v == null ? null : `${cx(i).toFixed(1)},${Y(v).toFixed(1)}`)).filter(Boolean).map((p, i) => (i ? 'L' : 'M') + p).join('')
  const mark = (l, i, v) => (l.marker === 'x'
    ? html`<path d=${`M${cx(i) - 3.5},${Y(v) - 3.5}L${cx(i) + 3.5},${Y(v) + 3.5}M${cx(i) - 3.5},${Y(v) + 3.5}L${cx(i) + 3.5},${Y(v) - 3.5}`} stroke=${l.color} stroke-width="1.8" />`
    : html`<circle cx=${cx(i)} cy=${Y(v)} r=${rows.length > 60 ? 2.6 : 3.6} fill=${l.color} stroke="var(--surface)" stroke-width="1.2" />`)
  return html`<div class="chart" ref=${ref}><div style="position:relative">
    <svg width=${w} height=${height} onMouseLeave=${() => setHv(null)}>
      ${ticks.map(t => html`<g><line x1=${M.l} x2=${w - M.r} y1=${Y(t)} y2=${Y(t)} class=${t === 0 ? 'axis0' : 'grid'} /><text x=${M.l - 6} y=${Y(t) + 4} class="tick" text-anchor="end">${yFmt(t)}</text></g>`)}
      ${rows.map((r, i) => html`<g>${stack(r, i, pos, 1)}${stack(r, i, neg, -1)}${i % step === 0 && html`<text x=${cx(i)} y=${height - 6} class="tick" text-anchor="middle">${r.label}</text>`}</g>`)}
      ${lines.map(l => html`<g><path d=${linePath(l)} fill="none" stroke=${l.color} stroke-width="1.6" stroke-linejoin="round" />${l.values.map((v, i) => (v == null ? null : mark(l, i, v)))}</g>`)}
      ${rows.map((r, i) => html`<rect x=${M.l + i * bw} y=${M.t} width=${bw} height=${ih} fill="transparent" style=${onPick ? "cursor:pointer" : ""} onClick=${() => onPick && onPick(r)} onMouseMove=${e => { const b = e.currentTarget.ownerSVGElement.getBoundingClientRect(); setHv({ i, px: cx(i), py: e.clientY - b.top }) }} />`)}
    </svg>
    ${hv && html`<${Tip} x=${hv.px} y=${hv.py} w=${w}><b>${rows[hv.i].title || rows[hv.i].label}</b>
      ${lines.map(l => (l.values[hv.i] == null ? null : html`<div><i class="ln" style=${{ background: l.color }}></i>${l.label}: <b>${yFmt(l.values[hv.i])}</b></div>`))}
      ${[...pos, ...neg].filter(k => rows[hv.i].values[k.key]).map(k => html`<div><i style=${{ background: k.color }}></i>${k.label}: ${k.neg ? '−' : ''}${yFmt(rows[hv.i].values[k.key])}</div>`)}<//>`}
  </div></div>`
}

/* ---------------- レーダー ---------------- */
// min がマイナスなら、まん中の輪が 0（濃い線）
export function Radar({ axes, series, min = 0, max = 10, size = 280, onAxis }) {
  const [hv, setHv] = useState(null)
  const c = size / 2, R = size / 2 - 46
  const at = (i, f) => { const a = -Math.PI / 2 + i * 2 * Math.PI / axes.length; return [c + Math.cos(a) * R * f, c + Math.sin(a) * R * f] }
  const pt = (i, v) => at(i, (v - min) / (max - min))
  const ring = f => axes.map((_, i) => at(i, f).join(',')).join(' ')
  const rings = [0.25, 0.5, 0.75, 1].map(ring)
  return html`<div class="chart radar" style=${{ maxWidth: size + 'px' }}>
    ${series.length > 1 && html`<${Legend} items=${series.map(s => ({ label: s.name, color: s.color, kind: 'line' }))} />`}
    <div style="position:relative">
    <svg viewBox=${`0 0 ${size} ${size}`} width="100%">
      ${rings.map(r => html`<polygon points=${r} class="grid" fill="none" />`)}
      ${min < 0 && html`<polygon points=${ring(-min / (max - min))} class="axis0" fill="none" />`}
      ${axes.map((a, i) => { const [x, y] = at(i, 1); const [lx, ly] = at(i, 1.2); return html`<g><line x1=${c} y1=${c} x2=${x} y2=${y} class="grid" />
        <text x=${lx} y=${ly + 4} text-anchor=${Math.abs(lx - c) < 8 ? 'middle' : lx > c ? 'start' : 'end'} class="tick strong" style=${onAxis ? 'cursor:pointer' : ''} onClick=${() => onAxis && onAxis(a)}>${a.label}</text></g>` })}
      ${series.map((s, si) => html`<g><polygon points=${axes.map((a, i) => pt(i, s.values[a.key] ?? min).join(',')).join(' ')} fill=${s.color} fill-opacity=${si === 0 ? 0.14 : 0.04} stroke=${s.color} stroke-width="2" stroke-dasharray=${s.dash || ''} stroke-linejoin="round" />
        ${axes.map((a, i) => { const v = s.values[a.key]; if (v == null) return null; const [x, y] = pt(i, v); return html`<circle cx=${x} cy=${y} r="4" fill=${s.color} stroke="var(--surface)" stroke-width="2" onMouseEnter=${() => setHv({ x, y, s, a, v })} onMouseLeave=${() => setHv(null)} />` })}</g>`)}
    </svg>
    ${hv && html`<div class="tip" style=${{ left: `${hv.x / size * 100}%`, top: `${hv.y / size * 100}%`, transform: 'translate(10px,-50%)' }}><b>${hv.a.label}</b><div>${hv.s.name ? hv.s.name + ': ' : ''}${min < 0 ? sgn(hv.v) : hv.v}${max === 10 ? ' / 10' : ''}</div></div>`}
    </div>
  </div>`
}

/* ---------------- ドーナツ ---------------- */
export function Donut({ parts, size = 160, center, sub, fmt = v => v }) {
  const [hv, setHv] = useState(null)
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0)
  const c = size / 2, R = size / 2 - 4, r = R - 22
  let a0 = -Math.PI / 2
  const gap = parts.filter(p => p.value > 0).length > 1 ? 0.025 : 0
  const arcs = parts.filter(p => p.value > 0).map(p => {
    const da = p.value / total * Math.PI * 2, s = a0 + gap / 2, e = a0 + da - gap / 2; a0 += da
    const large = e - s > Math.PI ? 1 : 0
    const P = (ang, rad) => `${c + Math.cos(ang) * rad},${c + Math.sin(ang) * rad}`
    if (da >= Math.PI * 2 - 0.001) return { p, d: `M${P(-Math.PI / 2, R)}A${R},${R} 0 1 1 ${P(Math.PI * 1.5 - 0.001, R)}L${P(Math.PI * 1.5 - 0.001, r)}A${r},${r} 0 1 0 ${P(-Math.PI / 2, r)}Z` }
    return { p, d: `M${P(s, R)}A${R},${R} 0 ${large} 1 ${P(e, R)}L${P(e, r)}A${r},${r} 0 ${large} 0 ${P(s, r)}Z` }
  })
  return html`<div class="donut" style=${{ width: size + 'px' }}>
    <svg viewBox=${`0 0 ${size} ${size}`} width=${size} height=${size}>
      ${total <= 0 && html`<circle cx=${c} cy=${c} r=${(R + r) / 2} fill="none" stroke="var(--grid)" stroke-width=${R - r} />`}
      ${arcs.map(a => html`<path d=${a.d} fill=${a.p.color} opacity=${hv && hv !== a.p ? 0.5 : 1} onMouseEnter=${() => setHv(a.p)} onMouseLeave=${() => setHv(null)} />`)}
    </svg>
    <div class="donut-c">${hv ? html`<b>${fmt(hv.value)}</b><span>${hv.label}・${Math.round(hv.value / total * 100)}%</span>` : html`<b>${center}</b><span>${sub}</span>`}</div>
  </div>`
}

/* ---------------- スパークライン ---------------- */
export function Spark({ values, color = 'var(--s1)', height = 32, width = 120 }) {
  const xs = values.filter(v => v != null)
  if (xs.length < 2) return null
  const mn = Math.min(...xs), mx = Math.max(...xs), sp = mx - mn || 1
  const pts = values.map((v, i) => (v == null ? null : [i / (values.length - 1) * (width - 6) + 3, height - 4 - (v - mn) / sp * (height - 8)])).filter(Boolean)
  const last = pts[pts.length - 1]
  return html`<svg width=${width} height=${height} class="spark"><path d=${pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')} fill="none" stroke="var(--muted2)" stroke-width="1.5" stroke-linejoin="round" />
    <circle cx=${last[0]} cy=${last[1]} r="3.5" fill=${color} stroke="var(--surface)" stroke-width="1.5" /></svg>`
}

/* ---------------- 進捗バー ---------------- */
export const Meter = ({ value, max = 100, color, thin }) => html`<div class=${'meter' + (thin ? ' thin' : '')}><i style=${{ width: `${Math.max(0, Math.min(100, value / max * 100))}%`, background: color }}></i></div>`

// −max〜+max の値：まん中を 0 として、プラスは右、マイナスは左に伸ばす
export const ZeroMeter = ({ value, max = 5, color }) => {
  const r = Math.min(1, Math.abs(value) / max) * 50
  return html`<div class="meter thin zero"><i style=${{ left: `${value < 0 ? 50 - r : 50}%`, width: `${r}%`, background: color }}></i></div>`
}

/* ---------------- 日ごとのマス（習慣など） ----------------
   rows: [{ label, cells:[{ key, v, title }] }]  v: 'done' | 'miss' | 'rest' | null | 0〜1 */
export function CellGrid({ rows, cols, colLabel, cell = 13 }) {
  const [hv, setHv] = useState(null)
  const color = v => (v === 'done' ? 'var(--s3)' : v === 'miss' ? 'var(--miss)' : v === 'rest' ? 'var(--rest)' : typeof v === 'number' ? `color-mix(in oklab, var(--s3) ${Math.round(15 + v * 85)}%, var(--grid))` : 'var(--empty)')
  return html`<div class="cellgrid" onMouseLeave=${() => setHv(null)}>
    <div class="cg-row cg-head"><span class="cg-l"></span>${cols.map((c, i) => html`<span class="cg-c" style=${{ width: cell + 'px' }}>${colLabel ? colLabel(c, i) : ''}</span>`)}</div>
    ${rows.map(r => html`<div class="cg-row"><span class="cg-l" title=${r.label}>${r.label}</span>
      ${r.cells.map(c => html`<span class="cg-c" style=${{ width: cell + 'px', height: cell + 'px', background: color(c.v) }} onMouseEnter=${e => setHv({ c, r, el: e.currentTarget })}></span>`)}
      ${r.right != null && html`<span class="cg-r">${r.right}</span>`}</div>`)}
    ${hv && html`<div class="cg-tip">${hv.r.label}・${hv.c.title || hv.c.key}</div>`}
  </div>`
}

/* ---------------- 人生カレンダー（1マス = 1週間） ---------------- */
export function LifeWeeks({ birthday, life = 90, marks = [], stages = [] }) {
  const [ref, w] = useWidth()
  const [hv, setHv] = useState(null)
  const cols = 52, rows = life
  const L = 30, cell = Math.max(3, Math.min(11, Math.floor((w - L - 4) / cols)))
  const gap = cell >= 7 ? 2 : 1, sz = cell - gap
  const H = rows * cell + 4
  const b = birthday ? new Date(birthday) : null
  const lived = b ? Math.floor((Date.now() - b) / (7 * 864e5)) : 0
  const markAt = useMemo(() => { const m0 = {}; if (b) for (const m of marks) { const wk = Math.floor((new Date(m.date) - b) / (7 * 864e5)); if (wk >= 0 && wk < rows * cols) (m0[wk] ||= []).push(m) } return m0 }, [birthday, marks, rows])
  // 4,000以上のマスはホバーのたびに作り直さない
  const cells = useMemo(() => {
    const out = []
    for (let y = 0; y < rows; y++) for (let k = 0; k < cols; k++) {
      const i = y * cols + k
      const fill = markAt[i] ? 'var(--s2)' : i < lived ? 'var(--lived)' : i === lived ? 'var(--s1)' : 'var(--empty)'
      out.push(html`<rect x=${L + k * cell} y=${y * cell} width=${sz} height=${sz} rx=${sz > 5 ? 1.5 : 0} fill=${fill} />`)
    }
    return html`<g>${out}</g>`
  }, [markAt, lived, rows, cell, sz])
  if (!birthday) return html`<div ref=${ref} class="empty-chart">設定で誕生日を入れると表示されます</div>`
  const stageOf = y => stages.find(s => y >= s.from && y < s.to)
  const move = e => {
    const r = e.currentTarget.getBoundingClientRect(), k = Math.floor((e.clientX - r.left - L) / cell), y = Math.floor((e.clientY - r.top) / cell)
    if (k < 0 || k >= cols || y < 0 || y >= rows) return setHv(null)
    setHv({ y, k, i: y * cols + k, px: L + k * cell, py: y * cell })
  }
  return html`<div class="chart" ref=${ref}><div style="position:relative">
    <svg width=${w} height=${H} onMouseMove=${move} onMouseLeave=${() => setHv(null)}>
      ${Array.from({ length: rows / 5 + 1 }, (_, i) => i * 5).filter(y => y < rows).map(y => html`<text x=${L - 6} y=${y * cell + sz} class="tick" text-anchor="end">${y}</text>`)}
      ${cells}
    </svg>
    ${hv && html`<${Tip} x=${hv.px} y=${hv.py} w=${w}><b>${hv.y}歳・${hv.k + 1}週目</b>
      <div class="muted">${stageOf(hv.y)?.label || ''}${hv.i < lived ? '（過ごした時間）' : hv.i === lived ? '（いま）' : `（あと${hv.i - lived}週）`}</div>
      ${(markAt[hv.i] || []).map(m => html`<div>● ${m.title}</div>`)}<//>`}
  </div></div>`
}
