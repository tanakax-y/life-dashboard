// 気持ちの浮き沈みと仕事の満足度を、年齢を横軸に重ねた図（キャリア → 経歴の「ライフライン」と、年表 → 人生曲線で使う）
// 上：満足度は役割ごとに 0 からの山・谷、出来事の気持ちは点と線。満足度が未入力の期間は、つながずに空ける
// 下：経歴の帯（学校・部署）。ほかの役割を丸ごと含む期間（会社の在籍全体など）は、別の段に分けて満足度も帯に書く
import { html, useState, useMemo, keyToDate, todayKey, fmtDate, fmtYM, round } from '../lib.js'
import { useWidth, Legend } from '../charts.js'
import { careerPeriods, careerBlocks } from '../career.js'

const sgn = v => (v > 0 ? '+' : '') + v
const FS = 11
const chW = ch => (/[ -~｡-ﾟ]/.test(ch) ? FS * 0.6 : FS)
const textW = t => [...t].reduce((n, ch) => n + chW(ch), 0)
// 幅 w に入る分だけを、最大 max 行に分ける。入りきらなければ「…」で切り、切ると意味が取れない短さなら出さない
function fit(t, w, max) {
  const lines = ['']
  for (const ch of t) {
    if (textW(lines[lines.length - 1] + ch) > w) lines.push('')
    lines[lines.length - 1] += ch
  }
  if (lines.length <= max) return textW([...t][0] || '') > w ? [] : lines
  const cut = lines.slice(0, max)
  while (cut[max - 1] && textW(cut[max - 1] + '…') > w) cut[max - 1] = [...cut[max - 1]].slice(0, -1).join('')
  cut[max - 1] += '…'
  return [...cut.join('')].length >= 5 ? cut : []
}

export const lifeChartReady = s => s.ld_events.filter(e => e.score != null && e.date < todayKey()).length + careerPeriods(s.ld_career || []).filter(p => p.score != null).length >= 2

export function LifeChart({ s, height = 220, onEvent, onCareer }) {
  const [ref, w] = useWidth()
  const [hv, setHv] = useState(null)
  const { evs, periods, lanes, x0, x1 } = useMemo(() => {
    const bd = keyToDate(s.profile.birthday), today = todayKey()
    const ageF = d => (keyToDate(d) - bd) / (365.25 * 864e5)
    const evs = s.ld_events.filter(e => e.score != null && e.date < today).sort((a, c) => (a.date > c.date ? 1 : -1)).map(e => ({ x: ageF(e.date), y: e.score, e }))
    const at = p => ({ ...p, x0: ageF(p.start), x1: ageF(p.end) })
    const periods = careerPeriods(s.ld_career || []).map(at)
    const xs = [...evs.map(p => p.x), ...periods.filter(p => p.score != null).flatMap(p => [p.x0, p.x1])]
    const x0 = Math.min(...xs), x1 = Math.max(ageF(today), x0 + 1)
    const lanes = careerBlocks(periods).map(l => ({ ...l, blocks: l.blocks.map(at).filter(k => k.x1 > x0) })).filter(l => l.blocks.length)
    return { evs, periods, lanes, x0, x1 }
  }, [s.ld_events, s.ld_career, s.profile.birthday])

  const M = { l: 34, r: 14, t: 24 }, iw = Math.max(10, w - M.l - M.r)
  const X = v => M.l + (v - x0) / (x1 - x0) * iw
  const Y = v => M.t + (5 - v) / 10 * (height - M.t - 28)
  const yBase = height // 帯の始まり
  const laneH = l => (l.whole ? 20 : 32)
  const tops = lanes.reduce((a, l) => [...a, a[a.length - 1] + laneH(l) + 4], [yBase])
  const bottom = tops[tops.length - 1], H = bottom + 20
  const every = [1, 2, 5, 10, 20].find(n => iw / ((x1 - x0) / n) >= 46) || 20
  const ticks = []; for (let v = Math.ceil(x0 / every) * every; v <= x1; v += every) ticks.push(v)
  const rated = periods.filter(p => p.score != null && !p.whole)

  // 出来事の名前：点の上（気持ちがマイナスなら下）に置き、先に置いた名前やほかの点と重なるなら出さない（点にのせると出る）
  const placed = []
  const names = [...evs].sort((a, b) => Math.abs(b.y) - Math.abs(a.y)).flatMap(p => {
    const t = [...p.e.title].length > 12 ? [...p.e.title].slice(0, 11).join('') + '…' : p.e.title
    const tw = textW(t) + 6, cx = Math.min(w - tw / 2, Math.max(M.l + tw / 2, X(p.x))), cy = Y(p.y) + (p.y < 0 ? 18 : -9)
    if (placed.some(q => Math.abs(q.cx - cx) < (q.tw + tw) / 2 && Math.abs(q.cy - cy) < 14) || evs.some(q => q !== p && Math.abs(X(q.x) - cx) < tw / 2 + 4 && Math.abs(Y(q.y) - (cy - 4)) < 11)) return []
    placed.push({ cx, cy, tw })
    return [{ t, cx, cy }]
  })

  const move = e => {
    const r = e.currentTarget.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top
    const age = Math.min(x1, Math.max(x0, x0 + (mx - M.l) / iw * (x1 - x0)))
    const near = evs.map(p => ({ p, d: Math.hypot(X(p.x) - mx, Y(p.y) - my) })).sort((a, b) => a.d - b.d)[0]
    const ev = near && near.d <= 16 ? near.p : null
    const x = ev ? ev.x : age
    setHv({ x, px: X(x), py: my, ev, on: periods.filter(p => p.x0 <= x && x <= p.x1).sort((a, b) => a.whole - b.whole) })
  }
  const click = () => { if (hv?.ev) return onEvent && onEvent(hv.ev.e); if (hv?.on.length && onCareer) onCareer() }
  // 吹き出しは図の幅からはみ出さないように置く（狭い画面では点の横に入りきらないので、端に寄せて下にずらす）
  const tw = Math.min(280, w), fits = hv && (hv.px + 14 + tw <= w || hv.px - 14 - tw >= 0)
  const tip = hv && { maxWidth: tw, top: Math.max(0, hv.py + (fits ? -10 : 18)), ...(hv.px + 14 + tw <= w ? { left: hv.px + 14 } : fits ? { right: w - hv.px + 14 } : hv.px < w / 2 ? { left: 0 } : { right: 0 }) }
  return html`<div class="chart lifechart" ref=${ref}>
    <${Legend} items=${[...(evs.length ? [{ label: 'そのときの気持ち（出来事）', color: 'var(--s1)', kind: 'line' }] : []), ...(rated.length ? [{ label: '仕事の満足度（経歴）', color: 'var(--s3)' }] : [])]} />
    <div style="position:relative">
      <svg width=${w} height=${H} role="img" aria-label="年齢ごとの気持ちと仕事の満足度、経歴の帯" style=${(hv?.ev && onEvent) || (hv?.on.length && onCareer) ? 'cursor:pointer' : ''} onMouseMove=${move} onMouseLeave=${() => setHv(null)} onClick=${click}>
        ${ticks.map(t => html`<g><line x1=${X(t)} x2=${X(t)} y1=${M.t} y2=${bottom} class="grid" /><text x=${X(t)} y=${H - 5} class="tick" text-anchor="middle">${t}歳</text></g>`)}
        ${[5, 0, -5].map(t => html`<g><line x1=${M.l} x2=${w - M.r} y1=${Y(t)} y2=${Y(t)} class=${t ? 'grid' : 'axis0'} /><text x=${M.l - 7} y=${Y(t) + 4} class="tick" text-anchor="end">${sgn(t)}</text></g>`)}
        ${rated.map(p => { const a = X(p.x0) + 1, b = Math.max(a + 2, X(p.x1) - 1), y = Y(p.score)
          return html`<g><rect x=${a} width=${b - a} y=${Math.min(y, Y(0))} height=${Math.abs(y - Y(0))} class="lc-sat" /><line x1=${a} x2=${b} y1=${y} y2=${y} class="lc-top" /></g>` })}
        ${evs.length > 1 && html`<path d=${'M' + evs.map(p => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('L')} class="lc-line" />`}
        ${hv && html`<line x1=${hv.px} x2=${hv.px} y1=${M.t} y2=${bottom - 4} class="cross" />`}
        ${evs.map(p => html`<circle cx=${X(p.x)} cy=${Y(p.y)} r=${hv?.ev === p ? 6.5 : 5} class="lc-dot" />`)}
        ${names.map(n => html`<text x=${n.cx} y=${n.cy} class="lc-name" text-anchor="middle">${n.t}</text>`)}
        ${lanes.map((l, i) => l.blocks.map(k => {
          const a = Math.max(M.l, X(k.x0)) + 1, b = Math.max(a + 2, X(k.x1) - 1), h = laneH(l), one = l.whole ? k.items[0] : null
          const lines = fit(one?.c.satisfaction ? `${k.label}（全体の満足度 ${one.c.satisfaction}/10）` : k.label, b - a - 6, l.whole ? 1 : 2)
          const mid = tops[i] + h / 2 + 4 - (lines.length - 1) * 6.5
          return html`<g class=${hv && k.x0 <= hv.x && hv.x <= k.x1 ? 'on' : ''}><rect x=${a} width=${b - a} y=${tops[i]} height=${h} rx="4" class="lc-band" />
            ${k.items.slice(1).filter(p => X(p.x0) > a + 2).map(p => html`<line x1=${X(p.x0)} x2=${X(p.x0)} y1=${tops[i] + h - 5} y2=${tops[i] + h} class="lc-move" />`)}
            ${lines.map((t, j) => html`<text x=${(a + b) / 2} y=${mid + j * 13} class="lc-label" text-anchor="middle">${t}</text>`)}</g>`
        }))}
      </svg>
      ${hv && (hv.ev || hv.on.length > 0) && html`<div class="tip lc-tip" style=${tip}>
        ${hv.ev ? html`<b>${hv.ev.e.title}</b><p>${Math.floor(hv.ev.x)}歳・${fmtDate(hv.ev.e.date)}・気持ち ${sgn(hv.ev.y)}</p>${hv.ev.e.note && html`<p class="muted">${hv.ev.e.note}</p>`}` : html`<b>${Math.floor(hv.x)}歳</b>`}
        ${hv.on.map(p => html`<div class="lc-tp"><p>${p.c.org}${p.c.role ? '・' + p.c.role : ''}</p><p class="muted">${fmtYM(p.c.start_date)}〜${p.ongoing ? '現在' : fmtYM(p.c.end_date)}${p.job ? `・満足度 ${p.c.satisfaction ? `${p.c.satisfaction}/10（${sgn(round(p.score, 1))}）` : '未入力'}` : ''}</p></div>`)}
      </div>`}
    </div>
  </div>`
}
