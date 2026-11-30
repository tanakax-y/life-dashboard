// キャリア：質問票（答える・採点・結果の表示）。キャリアのどのタブからも使う
import { html, useState, useMemo, fmtDate, keyToDate, round, avg, cls } from '../lib.js'
import { api } from '../store.js'
import { Card, Empty, Modal } from '../ui.js'
import { Radar, Meter, LineChart } from '../charts.js'
import { T, checksOf, saveCheck, rankDims, answeredCount, riasecCode } from '../career.js'

const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)']
const one = v => (v == null ? '—' : round(v, 1).toFixed(1))

// 結果のひとこと（いちばん強いところ・伸びしろ）
export function CheckSummary({ inst, scores }) {
  const r = rankDims(inst, scores)
  if (!r.length) return null
  if (inst.key === 'riasec') return html`<p class="cr-say">興味のコード <b class="cr-code">${riasecCode(scores)}</b>　${r.slice(0, 3).map(d => d.desc).join('／')}</p>`
  if (inst.key === 'anchor') return html`<p class="cr-say">手放したくないもの：<b>${r[0].label}</b>${r[1] && html`・<b>${r[1].label}</b>`}<br /><span class="muted small">合いやすい働き方の例：${r[0].fit}</span></p>`
  const low = r[r.length - 1], high = r[0]
  return html`<p class="cr-say">強み：<b>${high.label}</b>　伸びしろ：<b>${low.label}</b>${low.tip && html`<br /><span class="muted small">次の一歩：${low.tip}</span>`}</p>`
}

// 横棒（要素が多い質問票）。前回との差も出す
export function CheckBars({ inst, scores, prev }) {
  let g0 = null
  return html`<ul class="cr-bars">${inst.dims.map(d => {
    const v = scores?.[d.key], p = prev?.[d.key], dd = v != null && p != null ? round(v - p, 1) : 0
    const head = d.group && d.group !== g0 ? (g0 = d.group, html`<li class="cr-bars-g">${d.group}</li>`) : null
    return html`${head}<li title=${d.desc}><span>${d.label}</span><${Meter} value=${v || 0} max=${5} thin color=${v != null && v <= 2 ? 'var(--serious)' : 'var(--s1)'} /><b>${one(v)}</b><em class=${dd > 0 ? 'up' : dd < 0 ? 'down' : ''}>${dd > 0 ? '▲' + dd : dd < 0 ? '▼' + -dd : prev ? '―' : ''}</em></li>`
  })}</ul>`
}

export function CheckCard({ s, inst, class: c }) {
  const [open, setOpen] = useState(null) // null | 'new' | 'again'
  const rows = checksOf(s, inst.key)
  const last = rows[rows.length - 1], prev = rows[rows.length - 2]
  const n = inst.items.length, mins = Math.max(1, Math.round(n * 8 / 60))
  const axes = inst.dims.map(d => ({ key: d.key, label: d.short || d.label.replace(/（.*/, '') }))
  const series = [last && { name: fmtDate(last.data.day), color: 'var(--s1)', values: last.data.scores }, prev && { name: `${fmtDate(prev.data.day)}（前回）`, color: 'var(--s2)', values: prev.data.scores, dash: '4 3' }].filter(Boolean)
  const trend = useMemo(() => (rows.length >= 2 && inst.dims.length <= 5 ? inst.dims.map((d, i) => ({ name: d.label.replace(/（.*/, ''), color: SERIES[i], points: rows.map(r => ({ x: keyToDate(r.data.day).getTime(), y: r.data.scores[d.key] })), dots: true })) : null), [rows, inst])
  return html`<${Card} class=${c} title=${inst.title} sub=${inst.sub}
    right=${last && html`<button class="btn soft small" onClick=${() => setOpen('again')}>もう一度答える</button>`}>
    ${!last ? html`<${Empty} icon="📝" text=${`${n}問・約${mins}分。1〜5で、いまの自分にいちばん近いものを選びます。`} action=${html`<button class="btn" onClick=${() => setOpen('new')}>答える</button>`} />` : html`
      ${inst.chart === 'radar'
        ? html`<div class="cr-radar"><${Radar} axes=${axes} series=${series} max=${5} size=${320} /></div>`
        : html`<${CheckBars} inst=${inst} scores=${last.data.scores} prev=${prev?.data.scores} />`}
      <${CheckSummary} inst=${inst} scores=${last.data.scores} />
      ${trend && html`<details class="cr-more"><summary>これまでの推移（${rows.length}回）</summary><${LineChart} height=${170} series=${trend} minY=${1} maxY=${5} yTicks=${[1, 2, 3, 4, 5]} yZero=${false} yFmt=${v => v}
        xFmt=${v => { const d = new Date(v); return `${d.getFullYear() % 100}/${d.getMonth() + 1}` }} xTicks=${rows.length <= 6 ? rows.map(r => keyToDate(r.data.day).getTime()) : undefined} /></details>`}
      <div class="cr-hist">${[...rows].reverse().map(r => html`<span>${fmtDate(r.data.day)}<small class="muted"> 平均 ${one(avg(Object.values(r.data.scores).filter(v => v != null)))}</small><button class="link" onClick=${() => confirm(`${fmtDate(r.data.day)} の回答を削除しますか？`) && api.remove(T, r.id)}>削除</button></span>`)}</div>`}
    <p class="hint cr-src">${inst.source}</p>
    ${open && html`<${CheckModal} inst=${inst} init=${open === 'again' ? last?.data.answers : null} onClose=${() => setOpen(null)} />`}
  <//>`
}

// 回答の順番：同じ要素の質問が続かないように、要素ごとに1問ずつ交互に並べる（スキルの自己評価は要素の順のまま）
function order(inst) {
  if (inst.key === 'portable' || inst.key === 'kiso') return inst.items
  const by = inst.dims.map(d => inst.items.filter(i => i.dim === d.key))
  const out = []; for (let k = 0; k < Math.max(...by.map(x => x.length)); k++) for (const g of by) if (g[k]) out.push(g[k])
  return out
}

export function CheckModal({ inst, init, onClose }) {
  const [a, setA] = useState(() => ({ ...(init || {}) }))
  const items = useMemo(() => order(inst), [inst])
  const done = answeredCount(inst, a), left = inst.items.length - done
  const save = () => { saveCheck(inst, a); onClose() }
  return html`<${Modal} wide title=${inst.title} onClose=${onClose} footer=${html`
    <span class="muted small">${done} / ${inst.items.length} 問</span><span style="flex:1"></span>
    ${left > 0 && html`<span class="small muted">あと ${left} 問</span>`}
    <button class="btn ghost" onClick=${onClose}>キャンセル</button>
    <button class="btn" disabled=${left > 0} onClick=${save}>結果を見る</button>`}>
    <p class="sub" style="margin:0 0 10px">${inst.sub}</p>
    <div class="lk-head"><span></span><span>${inst.scale[0]}</span><span>${inst.scale[4]}</span></div>
    <ol class="lk">${items.map((it, i) => html`<li class=${a[it.id] != null ? 'ok' : ''}>
      <span class="lk-t"><small>${i + 1}</small>${it.text}</span>
      <span class="lk-b" role="radiogroup" aria-label=${it.text}>${[1, 2, 3, 4, 5].map(v => html`<button type="button" role="radio" aria-checked=${a[it.id] === v} class=${cls(a[it.id] === v && 'on')} title=${inst.scale[v - 1]} onClick=${() => setA({ ...a, [it.id]: v })}>${v}</button>`)}</span>
    </li>`)}</ol>
    <p class="hint">${inst.scale.map((l, i) => `${i + 1}＝${l}`).join('　')}</p>
  <//>`
}
