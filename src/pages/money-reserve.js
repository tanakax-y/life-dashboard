// お金・将来の見通し：現金の持ち方を試す（押し目買い資金・下落の年に投資を売らずに済む資金）と、資産価格の指数
import { html, useState, useMemo, man, round, cls } from '../lib.js'
import { Card } from '../ui.js'
import { LineChart, manTick } from '../charts.js'
import { reserveCompare } from '../reserve.js'

// 将来の見通しの1,000通りの運用成績から、各年の「平均からのずれ」（標準偏差いくつ分か）を取り出す
export function zOf(mc) {
  if (!mc?.rets) return null
  const m = mc.meanPct / 100, s = mc.volPct / 100 || 1
  return mc.rets.map(col => Float32Array.from(col, r => (r - m) / s))
}

const pc = v => `${round(v * 100, 0)}%`
const sg = v => (Math.abs(v) < 0.5 ? '±0' : man(v, { sign: true }))
const NI = (v, on, { w = 64, step = 1 } = {}) => html`<input class="cell-in num" type="number" step=${step} style=${{ width: `${w}px` }} value=${v ?? ''} onInput=${e => on(e.target.value === '' ? 0 : Number(e.target.value))} />`

export function ReserveCard({ r, plan }) {
  const z = useMemo(() => zOf(r.mc), [r.mc])
  const [o, setO] = useState(() => ({ mean: round(r.riskMean, 1), vol: round(r.riskVol, 1), cashRet: round(r.cashRet || 0, 1), infl: plan.inflation ?? 1, dipAt: -20, dipBuy: 1000, protect: true, extra: 3000, focus: 3000 }))
  const set = k => v => setO(x => ({ ...x, [k]: v }))
  const reserves = useMemo(() => [...new Set([0, 500, 1000, 2000, 3000, 5000, Number(o.extra) || 0])].sort((a, b) => a - b), [o.extra])
  const base = { z, flows: r.flows, initial: r.initial, cashRet: o.cashRet, infl: o.infl, dipAt: o.dipAt, dipBuy: o.dipBuy, protect: o.protect }
  const res = useMemo(() => (z ? reserveCompare({ ...base, mean: o.mean, vol: o.vol }, reserves) : []), [z, r.flows, r.initial, o, reserves])
  // 利回り・変動を変えると、取り置き（focus）の効き方がどう変わるか
  const ms = [-2, -1, 0, 1, 2].map(d => round(o.mean + d, 1)), vs = [-5, 0, 5, 10].map(d => Math.max(1, round(o.vol + d, 1)))
  const grid = useMemo(() => (z ? ms.map(m => vs.map(v => reserveCompare({ ...base, mean: m, vol: v }, [o.focus])[0])) : []), [z, r.flows, r.initial, o])
  if (!z) return null
  const end = r.flows[r.flows.length - 1]?.age
  const best = k => res.reduce((a, b) => (b[k] > a[k] ? b : a), res[0])
  const bMed = best('p50'), bP10 = best('p10'), bOk = best('success')
  const base0 = res.find(x => x.R === 0)
  return html`<${Card} title="現金の持ち方を試す：押し目買い資金・下落の年に売らずに済む資金" sub=${`上の1,000通りと同じ相場（各年の上振れ・下振れ）で、「現金で取り置く額」を変えて比べます。取り置きは、相場が大きく下がった年の押し目買いと、下落の年に投資を売らずに生活費を払うのに使います。取り置きなし＝余ったお金はすべて投資。結果は ${end}歳の金融資産を、いまのお金の価値（インフレ ${o.infl}%/年で割り引き）に直したもの`} pad=${false}>
    <div class="fset rsv-ctl">
      <span class="fld"><span class="fld-l">運用資産の想定の利回り</span>${NI(o.mean, set('mean'), { step: 0.5, w: 56 })}<span class="fld-u">%/年</span></span>
      <span class="fld"><span class="fld-l">変動（標準偏差）</span>${NI(o.vol, set('vol'), { step: 1, w: 56 })}<span class="fld-u">%</span></span>
      <span class="fld"><span class="fld-l">現金の利回り</span>${NI(o.cashRet, set('cashRet'), { step: 0.1, w: 50 })}<span class="fld-u">%</span></span>
      <span class="fld"><span class="fld-l">インフレ</span>${NI(o.infl, set('infl'), { step: 0.5, w: 50 })}<span class="fld-u">%/年</span></span>
      <span class="fld"><span class="fld-l">押し目買い：運用成績が</span>${NI(o.dipAt, set('dipAt'), { step: 5, w: 50 })}<span class="fld-u">%以下の年に</span>${NI(o.dipBuy, set('dipBuy'), { step: 500, w: 70 })}<span class="fld-u">万円（いまの価値・0でしない）</span></span>
      <label class="fld"><input type="checkbox" checked=${o.protect} onChange=${e => set('protect')(e.target.checked)} /><span>下落の年は投資を売らず、現金から払う（取り置きを投資から戻すのは上がった年だけ）</span></label>
      <span class="fld"><span class="fld-l">ほかに試す額</span>${NI(o.extra, set('extra'), { step: 500, w: 70 })}<span class="fld-u">万円</span></span>
    </div>
    <p class="muted small" style="padding:0 16px">ここの利回り・変動・インフレは、<b>このカードの中だけで試す値</b>です（前提・区分ごとの前提には書き込みません。将来の見通しの数字も変わりません）。はじめの値は、区分ごとの前提の投信・持株会・DC を残高で重みづけした想定の利回り ${round(r.riskMean, 1)}%・変動 ${round(r.riskVol, 1)}%。現金の利回りは区分ごとの前提の現預金。</p>
    <div class="tbl-wrap"><table class="tbl small rsv-tbl">
      <thead><tr><th class="num">現金で取り置く額<br /><small>いまの価値</small></th><th class="num">尽きない確率</th><th class="num">${end}歳の金融資産<br /><small>下位10%</small></th><th class="num"><br /><small>中央値</small></th><th class="num"><br /><small>上位10%</small></th>
        <th class="num" title="同じ相場の人生どうしで比べて、取り置きなしより最後の資産が多くなった割合">取り置きなしより<br />多くなる確率</th><th class="num" title="同じ相場の人生どうしの差（取り置きあり − なし）の中央値と、下位10%〜上位10%">取り置きなしとの差<br /><small>中央値（下位10%〜上位10%）</small></th>
        <th class="num" title="下落の年に、生活費などを払うために投資を売った額の累計（中央値・その年のお金）">下落の年に<br />売った額</th><th class="num" title="押し目買いをした回数の平均">押し目買い<br />の回数</th></tr></thead>
      <tbody>${res.map(x => html`<tr class=${cls(x.R === 0 && 'rsv-base')}>
        <td class="num"><b>${x.R ? man(x.R) : 'なし（全部投資）'}</b></td>
        <td class=${cls('num', x === bOk && 'rsv-best')}>${pc(x.success)}</td>
        <td class=${cls('num', x === bP10 && 'rsv-best')}>${man(x.p10)}</td><td class=${cls('num', x === bMed && 'rsv-best')}><b>${man(x.p50)}</b></td><td class="num">${man(x.p90)}</td>
        <td class="num">${x.R ? pc(x.win) : '—'}</td>
        <td class="num">${x.R ? html`<span class=${x.d50 >= 0 ? 'good-t' : 'bad-t'}>${sg(x.d50)}</span><div class="muted small">${sg(x.d10)}〜${sg(x.d90)}</div>` : '—'}</td>
        <td class="num">${man(x.soldDown)}</td><td class="num">${round(x.dips, 1)}回</td></tr>`)}</tbody>
    </table></div>
    <div class="rsv-read small">
      <b>読み方</b>：いまの条件では、最後の資産の中央値がいちばん多いのは<b>${bMed.R ? `${man(bMed.R)}を取り置く` : '取り置きなし'}</b>、下位10%（悪いほうの人生）がいちばんましなのは<b>${bP10.R ? `${man(bP10.R)}を取り置く` : '取り置きなし'}</b>、尽きない確率がいちばん高いのは<b>${bOk.R ? `${man(bOk.R)}を取り置く` : '取り置きなし'}</b>です。
      取り置きは、大きく下がった年に安く買えて、下落の年に売らずに済む代わりに、上がり続ける間は現金のぶん増えにくくなります（インフレ ${o.infl}%・現金の利回り ${o.cashRet}%）。どちらが勝つかは、利回りと変動で変わります（下の表）。
      ${base0 && html`<br /><span class="muted">取り置きなしでも、下落の年に売った額の中央値は ${man(base0.soldDown)}（取り崩しの時期の下落で売る分）。</span>`}
    </div>
    <div class="rsv-grid">
      <div class="imp-h">利回りと変動を変えると：<select class="small" value=${o.focus} onChange=${e => set('focus')(Number(e.target.value))}>${reserves.filter(x => x).map(x => html`<option value=${x} selected=${x === o.focus}>${man(x)}</option>`)}</select> を取り置いたとき、取り置きなしより多くなる確率（下は差の中央値）</div>
      <table class="tbl small"><thead><tr><th>想定の利回り ＼ 変動</th>${vs.map(v => html`<th class="num">${v}%</th>`)}</tr></thead>
        <tbody>${ms.map((m, i) => html`<tr><td>${m}%/年${m === o.mean ? '（いま）' : ''}</td>${vs.map((v, j) => { const g = grid[i]?.[j]; return g && html`<td class="num rsv-cell" style=${{ background: `color-mix(in oklab, ${g.win >= 0.5 ? 'var(--s3)' : 'var(--s8)'} ${Math.round(Math.abs(g.win - 0.5) * 60)}%, var(--surface))` }}><b>${pc(g.win)}</b><div class="small">${sg(g.d50)}</div></td>` })}</tr>`)}</tbody></table>
      <p class="muted small">緑は取り置きが有利になりやすい条件（50%より上）、赤は取り置きなしが有利になりやすい条件。変動が大きいほど、利回りが低いほど、取り置きが効きやすくなります。</p>
    </div>
    <p class="hint" style="padding:0 16px">単純化：運用資産（投信・持株会・DC）はひとつにまとめ、いつでも売り買いできるとしています（DC は60歳まで引き出せない・持株会は売るのに手間がかかる点、税・手数料は入れていません）。インフレは毎年同じ率。下落の年の判定は、その年の運用成績がマイナスかどうか。</p>
  <//>`
}

// 資産価格の指数（はじめ＝100）：運用資産（現金を除く）が、1,000通りでどう動くか
export function PriceIndex({ r, rep }) {
  const z = useMemo(() => zOf(r.mc), [r.mc])
  const data = useMemo(() => {
    if (!z) return null
    const m = r.riskMean / 100, s = r.riskVol / 100, T = z.length, n = z[0].length
    const idx = new Float64Array(n).fill(100), bands = []
    for (let i = 0; i < T; i++) {
      if (i > 0) for (let p = 0; p < n; p++) idx[p] *= 1 + Math.min(2, Math.max(-0.9, m + s * z[i][p]))
      const srt = Array.from(idx).sort((a, b) => a - b), q = f => srt[Math.floor(f * (n - 1))]
      bands.push({ age: r.flows[i].age, p10: q(0.1), p25: q(0.25), p50: q(0.5), p75: q(0.75), p90: q(0.9), exp: 100 * (1 + m) ** i })
    }
    // 選んだ1本
    const mm = r.mc.meanPct / 100, ss = r.mc.volPct / 100 || 1
    let v = 100; const one = rep.map((x, i) => { if (i > 0 && x.ret != null) v *= 1 + Math.min(2, Math.max(-0.9, m + s * ((x.ret - mm) / ss))); return { x: x.age, y: v } })
    return { bands, one }
  }, [z, r, rep])
  if (!data) return null
  const { bands, one } = data, last = bands[bands.length - 1], oneLast = one[one.length - 1]
  return html`<div>
    <${LineChart} height=${260} xFmt=${v => `${v}歳`} yFmt=${v => `${Math.round(v)}`}
      areas=${[{ name: '10〜90%の範囲', color: 'var(--s1)', opacity: 0.12, points: bands.map(b => ({ x: b.age, lo: b.p10, hi: b.p90 })) }, { name: '25〜75%の範囲', color: 'var(--s1)', opacity: 0.22, points: bands.map(b => ({ x: b.age, lo: b.p25, hi: b.p75 })) }]}
      series=${[{ name: 'この1本', color: 'var(--text)', points: one }, { name: '1,000通りの中央値', color: 'var(--s1)', points: bands.map(b => ({ x: b.age, y: b.p50 })) }, { name: '想定どおり（毎年 想定の利回りちょうど）', color: 'var(--s2)', dash: '5 4', points: bands.map(b => ({ x: b.age, y: b.exp })) }]}
      tipFmt=${x => { const b = bands.find(q => q.age === x), o = one.find(q => q.x === x); return html`<b>${x}歳</b><div>この1本：${Math.round(o?.y)}</div><div>中央値：${Math.round(b.p50)}（10〜90%：${Math.round(b.p10)}〜${Math.round(b.p90)}）</div><div class="muted">想定どおり：${Math.round(b.exp)}</div>` }} />
    <p class="muted small">投信・持株会・DC の値動き（配当込み・はじめ＝100、その年のお金）。売り買い・入金の影響を除いた、相場そのものの動きです。${last.age}歳で この1本 ${Math.round(oneLast.y)}・中央値 ${Math.round(last.p50)}・想定どおり ${Math.round(last.exp)}。想定の利回り ${round(r.riskMean, 1)}%・変動 ${round(r.riskVol, 1)}%で毎年上下すると、想定の利回りちょうどの年が続く線（想定どおり）より、真ん中の人生は低くなります（上下で複利が目減りするため。年およそ 変動²÷2＝${round(r.riskVol * r.riskVol / 200, 2)}%）。</p>
  </div>`
}
