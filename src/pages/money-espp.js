// お金：持株会（拠出・奨励金・株数・平均取得単価・時価・配当・税・再投資）。月ごとの記録は ld_espp_months（金額は万円、株価・1株配当は円）
// 実績のあとは、月ごとに試算する（掛金・奨励金で買い付け、基準日の株数×1株配当の配当を税引後で翌月に再投資、株式分割は効力の月に株数を増やす）
import { html, useState, useMemo, useEffect, useRef, cls, round, rng, gauss, ageAt } from '../lib.js'
import { Ref, ChangeAt } from './money-ref.js'
import { incomeYear } from '../income.js'
import { currentPlan } from '../derived.js'
import { api } from '../store.js'
import { Card, Stat, Tabs, Modal, Empty, useLocal } from '../ui.js'
import { LineChart, Columns, Legend, manTick } from '../charts.js'
import { man1, ymAdd, ymLabel, thisYm, ymEnd, finSettings, saveFinSettings } from '../fin.js'

const n = v => (v == null || v === '' ? 0 : Number(v))
const num = v => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v))
const ymTs = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).getTime()
const ymDiff = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7))
const yen = v => (v == null || v === '' || isNaN(v) ? '—' : `${Math.round(v).toLocaleString('ja-JP')}円`)
const r1 = v => (v == null || isNaN(v) ? '' : round(v, 1))
const r2 = v => (v == null || isNaN(v) ? '' : round(v, 2))
export const ESPP_TAX = 20.315
const TAXR = ESPP_TAX / 100
const listOf = s => String(s || '').split(/[,、\s]+/).map(Number).filter(x => x >= 1 && x <= 12)

// 月ごとの行に累計を足す（古い順）。掛金・奨励金の累計は、記録に累計があればそれを使う（年に1行しかない期間があるため）
// 取得額（元本）＝ 掛金の累計 ＋ 奨励金の累計 ＋ 再投資した配当の累計（Excel の「資産額」と同じ）。平均取得単価 ＝ 取得額 ÷ 持株数
// 持株数は報告書の月（昔は3月・9月だけ）しか分からないので、あいだの月は「その月に投じた額 ÷ 株価」の割合で埋めて、次の報告書の株数にぴったり合わせる（est: true）
export const splitsAfter = (splits, ym) => (splits || []).filter(sp => sp.ym > ym).reduce((f, sp) => f * (Number(sp.ratio) || 1), 1)
export function useEspp(s) {
  return useMemo(() => esppRows(s.ld_espp_months, finSettings().asset_plan?.espp_sim?.splits), [s.ld_espp_months, s.ld_fin_settings])
}
export function esppRows(raw, splits = []) {
  {
    splits = splits || []
    const rows = [...(raw || [])].map(r => ({ ...r, ym: r.ym.slice(0, 7) })).sort((a, b) => (a.ym < b.ym ? -1 : 1))
    // 株数の推定（いまの株数に直した単位で足し上げる）
    const F = rows.map(r => splitsAfter(splits, r.ym))
    const buy = rows.map((r, i) => { const p = n(r.price) / F[i]; const inv = n(r.contrib) + n(r.bonus) + n(r.incentive) + n(rows[i - 1]?.div_reinvest); return p > 0 ? inv * 10000 / p : 0 })
    const est = new Array(rows.length).fill(null)
    let i0 = -1, a0 = 0
    rows.forEach((r, k) => {
      if (r.shares_total == null) return
      const b = n(r.shares_total) * F[k], seg = buy.slice(i0 + 1, k + 1), sum = seg.reduce((x, v) => x + v, 0), sc = sum > 0 && b >= a0 ? (b - a0) / sum : 0
      let acc = a0
      for (let j = i0 + 1; j < k; j++) { acc += buy[j] * sc; est[j] = acc / F[j] }
      i0 = k; a0 = b
    })
    if (i0 >= 0) { let acc = a0; for (let j = i0 + 1; j < rows.length; j++) { acc += buy[j]; est[j] = acc / F[j] } }
    let own = 0, inc = 0, reinv = 0, div = 0, tax = 0, net = 0
    return rows.map((r, k) => {
      own = r.contrib_cum != null ? n(r.contrib_cum) : own + n(r.contrib) + n(r.bonus)
      inc = r.incentive_cum != null ? n(r.incentive_cum) : inc + n(r.incentive)
      reinv += n(r.div_reinvest); div += n(r.div_gross); tax += n(r.div_tax); net += r.div_gross != null ? n(r.div_gross) - n(r.div_tax) : n(r.div_reinvest)
      const known = r.shares_total != null
      const shares = known ? n(r.shares_total) : est[k]
      const value = r.value != null ? n(r.value) : shares != null && r.price != null ? shares * n(r.price) / 10000 : null
      const cost = own + inc + reinv
      return { ...r, value, shares, est: !known && shares != null, adjPrice: r.price != null ? n(r.price) / F[k] : null, avg_cost: r.avg_cost != null ? n(r.avg_cost) : shares ? cost * 10000 / shares : null,
        cumOwn: own, cumInc: inc, cumReinv: reinv, cumDiv: div, cumTax: tax, cumNet: net, cost, gain: value != null ? value - cost : null }
    })
  }
}

// 試算の前提（fin settings の asset_plan.espp_sim）。空の項目は実績から決める
export function esppConfig(rows) {
  const saved = finSettings().asset_plan?.espp_sim || {}
  const last = [...rows].reverse().find(r => r.contrib != null) || {}
  const lastB = [...rows].reverse().find(r => n(r.bonus) > 0) || {}
  // 奨励金は掛金（月々＋賞与）に対する率。配当の月は、実績で配当があった月（直近3年）から
  const base = n(last.contrib) + n(last.bonus)
  const pct = base > 0 && last.incentive != null ? round(n(last.incentive) / base * 100, 1) : 10
  const lastYm = rows.length ? rows[rows.length - 1].ym : thisYm()
  const pms = [...new Set(rows.filter(r => r.ym > ymAdd(lastYm, -36) && (n(r.div_gross) > 0 || n(r.dps) > 0)).map(r => Number(r.ym.slice(5))))].sort((a, b) => a - b)
  return {
    company: '', splits: [], dps: [], monthly: num(last.contrib) ?? 1, bonus: num(lastB.bonus) ?? 0, bonusMonths: '6,12', incentivePct: pct,
    payMonths: pms.length ? pms.join(',') : '6,12', price: null, priceGrowth: 0, dpsGrowth: 0, years: 10, lag: 1, ...saved,
  }
}

// 株式分割の倍率：a の月末から b の月末までに効力が出た分割の積（b < a なら逆数）
const splitFactor = (splits, a, b) => {
  let f = 1
  for (const sp of splits || []) { const r = Number(sp.ratio) || 1; if (sp.ym > a && sp.ym <= b) f *= r; else if (sp.ym > b && sp.ym <= a) f /= r }
  return f
}

export function projectEspp(rows, cfg, { balance } = {}) {
  const act = rows.filter(r => r.shares != null)
  const lastA = act[act.length - 1]
  if (!lastA) return []
  const sharesAt = Object.fromEntries(act.map(r => [r.ym, r.shares]))
  const splits = cfg.splits || []
  // 株価の起点：前提の株価（いまの月）→ バランスシートの持株会の残高（実績より新しい月）→ 最後の実績の株価
  let anchor = null
  if (num(cfg.price)) anchor = { ym: thisYm(), price: Number(cfg.price) }
  else if (balance && balance.ym > lastA.ym) anchor = { ym: balance.ym, price: balance.amount * 10000 / (lastA.shares * splitFactor(splits, lastA.ym, balance.ym)) }
  else { const p = [...rows].reverse().find(r => r.price != null); if (p) anchor = { ym: p.ym, price: n(p.price) } }
  if (!anchor) return []
  const g = n(cfg.priceGrowth) / 100
  const priceAt = ym => anchor.price / splitFactor(splits, anchor.ym, ym) * (ym > anchor.ym ? (1 + g) ** (ymDiff(anchor.ym, ym) / 12) : 1)
  // 1株配当：前提の表 → 実績 → 1年前の同じ回を分割で直して伸び率をかける
  const dpsAct = {}
  for (const r of rows) {
    if (r.dps != null) dpsAct[r.ym] = n(r.dps)
    else if (n(r.div_gross) > 0) { const sh = sharesAt[ymAdd(r.ym, -3)]; if (sh) dpsAct[r.ym] = n(r.div_gross) * 10000 / sh }
  }
  const dpsTbl = Object.fromEntries((cfg.dps || []).filter(d => d.ym && num(d.dps) != null).map(d => [d.ym, Number(d.dps)]))
  const dg = n(cfg.dpsGrowth) / 100
  const firstYm = rows[0]?.ym || lastA.ym
  const lastDps = Object.entries({ ...dpsAct, ...dpsTbl }).filter(([y]) => y <= lastA.ym).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([ym, dps]) => ({ ym, dps })).pop()
  const dpsFor = (ym, depth = 0) => {
    if (dpsTbl[ym] != null) return dpsTbl[ym]
    if (dpsAct[ym] != null) return dpsAct[ym]
    const prev = ymAdd(ym, -12), R = ymAdd(ym, -3)
    // さかのぼっても同じ回がない（記録より前・支払月が変わった）ときは、いちばん新しい実績を分割で直して使う
    if (depth > 60 || prev < firstYm) return lastDps ? lastDps.dps / splitFactor(splits, ymAdd(lastDps.ym, -3), R) * (1 + dg) : 0
    return dpsFor(prev, depth + 1) / splitFactor(splits, ymAdd(prev, -3), R) * (1 + dg)
  }
  const bm = listOf(cfg.bonusMonths), pm = listOf(cfg.payMonths)
  const lag = Math.max(0, Number(cfg.lag ?? 1))
  let shares = lastA.shares, cost = lastA.cost, own = lastA.cumOwn, inc = lastA.cumInc, reinv = lastA.cumReinv, div = lastA.cumDiv, net = lastA.cumNet
  const queue = []
  // 実績の最後の月に払われ、まだ買い付けていない配当
  if (lag > 0 && n(lastA.div_reinvest) > 0) queue.push({ at: ymAdd(lastA.ym, lag), v: n(lastA.div_reinvest) })
  const out = [], months = Math.max(1, Math.round(n(cfg.years) * 12))
  for (let i = 1; i <= months; i++) {
    const ym = ymAdd(lastA.ym, i), mo = Number(ym.slice(5))
    const sp = splits.find(x => x.ym === ym)
    if (sp) shares *= Number(sp.ratio) || 1
    const p = priceAt(ym)
    const contrib = n(cfg.monthly), bonus = bm.includes(mo) ? n(cfg.bonus) : 0
    const incentive = (contrib + bonus) * n(cfg.incentivePct) / 100
    let dps = null, gross = null, tax = null, dnet = null
    if (pm.includes(mo)) {
      const R = ymAdd(ym, -3), sh = sharesAt[R]
      dps = dpsFor(ym)
      if (sh && dps) { gross = sh * dps / 10000; tax = gross * TAXR; dnet = gross - tax; queue.push({ at: ymAdd(ym, lag), v: dnet }) }
    }
    let rNow = 0
    for (let k = queue.length - 1; k >= 0; k--) if (queue[k].at <= ym) { rNow += queue[k].v; queue.splice(k, 1) }
    const add = contrib + bonus + incentive + rNow
    const bought = p > 0 ? add * 10000 / p : 0
    shares += bought; cost += add; own += contrib + bonus; inc += incentive; reinv += rNow; div += n(gross); net += n(dnet)
    sharesAt[ym] = shares
    const value = shares * p / 10000
    out.push({ ym, forecast: true, contrib, bonus: bonus || null, incentive, shares_bought: bought, shares, price: p, value, cost, gain: value - cost, avg_cost: shares ? cost * 10000 / shares : null,
      adjPrice: p / splitsAfter(splits, ym), dps, div_gross: gross, div_tax: tax, div_net: dnet, reinvNow: rNow, cumOwn: own, cumInc: inc, cumReinv: reinv, cumDiv: div, cumNet: net, split: sp ? Number(sp.ratio) : null })
  }
  return out
}

export function Espp({ s }) {
  const rows = useEspp(s)
  const [range, setRange] = useLocal('espp.range', '5y')
  const [chart, setChart] = useLocal('espp.chart', 'value')
  const [divMode, setDivMode] = useLocal('espp.div', 'net')
  const [edit, setEdit] = useState(null)
  const [showCfg, setShowCfg] = useState(false)
  const cur = thisYm()
  const cfg = esppConfig(rows)
  const espAcc = s.ld_accounts.find(a => !a.archived && /持株/.test(a.name))
  const balance = useMemo(() => {
    if (!espAcc) return null
    const b = s.ld_balances.filter(x => x.account_id === espAcc.id).sort((a, b2) => (a.as_of < b2.as_of ? 1 : -1))[0]
    return b ? { ym: b.as_of.slice(0, 7), amount: Number(b.amount) } : null
  }, [s.ld_balances, espAcc])
  const fc = useMemo(() => projectEspp(rows, cfg, { balance }), [rows, JSON.stringify(cfg), balance])
  if (!rows.length) return html`<${Empty} icon="🏢" title="持株会" text="毎月の拠出・賞与の拠出・奨励金・買い付けた株数・月末の株価・配当を記録します。Excel の取り込みか「今月を記録」から始められます。"
    action=${html`<button class="btn" onClick=${() => setEdit({ ym: cur })}>今月を記録</button>`} />
    ${edit && html`<${EsppModal} rows=${rows} s=${s} init=${edit} onClose=${() => setEdit(null)} />`}`
  const splitAt = Object.fromEntries((cfg.splits || []).map(x => [x.ym, Number(x.ratio)]))
  const all = [...rows.map(r => ({ ...r, div_net: r.div_gross != null ? n(r.div_gross) - n(r.div_tax) : r.div_reinvest, split: splitAt[r.ym] || null })), ...fc]
  const last = rows[rows.length - 1]
  const lastV = [...rows].reverse().find(r => r.value != null)
  const nowR = all.find(r => r.ym === cur) || (fc.length && fc[0].ym <= cur ? [...fc].reverse().find(r => r.ym <= cur) : null)
  const nextDiv = fc.find(r => r.div_gross && r.ym >= cur)
  const y12 = rows.filter(r => r.ym > ymAdd(last.ym, -12))
  const div12 = y12.reduce((x, r) => x + n(r.div_gross), 0), net12 = y12.reduce((x, r) => x + n(r.div_net ?? (n(r.div_gross) - n(r.div_tax))), 0)
  const fcEnd = fc[fc.length - 1]
  // 図：過去は範囲で切り、試算は最後まで
  const from = range === 'all' ? '0000-00' : ymAdd(cur, range === '1y' ? -12 : range === '3y' ? -36 : range === '5y' ? -60 : -120)
  const view = all.filter(r => r.ym >= from)
  const actV = view.filter(r => !r.forecast), fcV = view.filter(r => r.forecast)
  const joinPt = actV.length && fcV.length ? [actV[actV.length - 1]] : []
  const xFmt = v => { const d = new Date(v); return `${d.getFullYear() % 100}/${d.getMonth() + 1}` }, refX = fcV.length ? [{ x: ymTs(fcV[0].ym), label: "試算" }] : []
  const splitTxt = (cfg.splits || []).map(x => `${ymLabel(x.ym)} ×${x.ratio}`).join("・")
  const byYear = {}
  for (const r of all) { if (!r.div_gross) continue; const y = r.ym.slice(0, 4); const o = (byYear[y] ||= { gross: 0, net: 0, tax: 0, fc: false }); o.gross += n(r.div_gross); o.tax += n(r.div_tax); o.net += n(r.div_gross) - n(r.div_tax); if (r.forecast) o.fc = true }
  const years = Object.entries(byYear).filter(([y]) => Number(y) >= Number(cur.slice(0, 4)) - 9 && Number(y) <= Number(cur.slice(0, 4)) + 5)
  // 配当の増減の内訳：同じ回（1年前の同じ月）と比べ、1株配当の変化（増配）と基準日の株数の変化（再投資＋拠出）に分ける。単位は今の株数（分割後）にそろえる
  const pays = all.filter(r => n(r.div_gross) > 0).map(r => {
    const R = ymAdd(r.ym, -3), shR = all.find(q => q.ym === R)?.shares, f = splitsAfter(cfg.splits, R)
    const dps = r.dps != null ? n(r.dps) : shR ? n(r.div_gross) * 10000 / shR : null
    return { ym: r.ym, sh: shR != null ? shR * f : null, d: dps != null ? dps / f : null, net: n(r.div_gross) * (1 - TAXR), fc: !!r.forecast }
  })
  const decomp = {}
  for (const p of pays) {
    const q = pays.find(x => x.ym === ymAdd(p.ym, -12)), y = p.ym.slice(0, 4), o = (decomp[y] ||= { net: 0, dps: 0, sh: 0, fc: false, d: [] })
    o.net += p.net; if (p.fc) o.fc = true; o.d.push(p)
    if (q && p.sh != null && q.sh != null && p.d != null && q.d != null) { o.dps += q.sh * (p.d - q.d) / 10000 * (1 - TAXR); o.sh += (p.sh - q.sh) * p.d / 10000 * (1 - TAXR) }
  }
  const cy = Number(cur.slice(0, 4))
  const decompRows = Object.entries(decomp).filter(([y]) => Number(y) >= cy - 2 && Number(y) <= cy + 3)
  return html`
    <div class="stats">
      <${Stat} label=${nowR?.forecast ? `時価（${ymLabel(nowR.ym)}・試算）` : `時価（${ymLabel(lastV?.ym || last.ym)}末）`} value=${man1((nowR || lastV)?.value)} sub=${(nowR || lastV)?.price ? `株価 ${yen((nowR || lastV).price)}${nowR?.forecast ? '（前提）' : ''}` : ''} />
      <${Stat} label="取得額（元本）" value=${man1((nowR || lastV)?.cost)} sub=${`掛金の累計 ${man1((nowR || last).cumOwn)}・奨励金の累計 ${man1((nowR || last).cumInc)}`} />
      <${Stat} label="含み益" value=${man1((nowR || lastV)?.gain, { sign: true })} good=${(nowR || lastV)?.gain != null ? (nowR || lastV).gain >= 0 : null} delta=${(nowR || lastV)?.cost ? `${round(((nowR || lastV).gain / (nowR || lastV).cost) * 100, 1)}%` : null} sub="時価 − 取得額" />
      <${Stat} label="持株数" value=${(nowR || last).shares != null ? `${Math.round((nowR || last).shares).toLocaleString()}株` : '—'} sub=${(nowR || last).avg_cost ? `平均取得単価 ${yen((nowR || last).avg_cost)}` : ''} />
      <${Stat} label="配当（直近12か月の実績）" value=${man1(divMode === 'net' ? net12 : div12)} sub=${`${divMode === 'net' ? '税引後' : '税引前'}・${divMode === 'net' ? `税引前 ${man1(div12)}` : `税引後 ${man1(net12)}`}`} />
      <${Stat} label="次の配当（試算）" value=${nextDiv ? man1(divMode === 'net' ? nextDiv.div_net : nextDiv.div_gross) : '—'} sub=${nextDiv ? `${ymLabel(nextDiv.ym)}・1株 ${round(nextDiv.dps, 1)}円 × ${Math.round(all.find(r => r.ym === ymAdd(nextDiv.ym, -3))?.shares || 0).toLocaleString()}株・税引後を翌月に再投資` : ''} />
    </div>
    <div class="grid g-2-1">
      <${Card} title="持株会の推移" sub=${fcEnd ? `点線の先は試算（${ymLabel(fcEnd.ym)}まで）。${fcEnd ? `その時点の時価 ${man1(fcEnd.value)}・取得額 ${man1(fcEnd.cost)}` : ''}` : ''} right=${html`<${Tabs} small tabs=${[['value', '時価と元本'], ['shares', '株数']]} value=${chart === 'shares' ? 'shares' : 'value'} onChange=${setChart} /><${Tabs} small tabs=${[['3y', '3年'], ['5y', '5年'], ['10y', '10年'], ['all', 'すべて']]} value=${range} onChange=${setRange} />`}>
        ${chart !== 'shares' ? html`<${LineChart} height=${300} xFmt=${xFmt} yFmt=${manTick} y2Fmt=${v => `${Math.round(v).toLocaleString()}円`} refX=${refX}
          areas=${[
            { name: '掛金の累計', color: 'var(--s2)', opacity: 0.32, points: view.map(r => ({ x: ymTs(r.ym), lo: 0, hi: r.cumOwn })) },
            { name: '奨励金の累計', color: 'var(--s5)', opacity: 0.45, points: view.map(r => ({ x: ymTs(r.ym), lo: r.cumOwn, hi: r.cumOwn + r.cumInc })) },
            { name: '再投資した配当の累計', color: 'var(--s3)', opacity: 0.4, points: view.map(r => ({ x: ymTs(r.ym), lo: r.cumOwn + r.cumInc, hi: r.cost })) }]}
          series=${[{ name: '時価（左・万円）', color: 'var(--s4)', width: 2.5, points: actV.filter(r => r.value != null).map(r => ({ x: ymTs(r.ym), y: r.value })) },
            { color: 'var(--s4)', width: 2.5, dash: '5 4', points: [...joinPt, ...fcV].filter(r => r.value != null).map(r => ({ x: ymTs(r.ym), y: r.value })) },
            { name: '株価（右・円）', axis: 'r', color: 'var(--text2)', width: 1.25, points: actV.filter(r => r.adjPrice != null).map(r => ({ x: ymTs(r.ym), y: r.adjPrice })) },
            { axis: 'r', color: 'var(--text2)', width: 1.25, dash: '3 3', points: [...joinPt, ...fcV].filter(r => r.adjPrice != null).map(r => ({ x: ymTs(r.ym), y: r.adjPrice })) }]}
          tipFmt=${x => { const r = view.find(q => ymTs(q.ym) === x); return r && html`<b>${ymLabel(r.ym)}${r.forecast ? '（試算）' : ''}</b><div>時価 <b>${man1(r.value)}</b>${r.est ? '（株数は推定）' : ''}</div>
            <div>元本 ${man1(r.cost)}＝掛金 ${man1(r.cumOwn)}＋奨励金 ${man1(r.cumInc)}＋配当 ${man1(r.cumReinv)}</div><div>含み益 ${man1(r.gain, { sign: true })}</div>
            <div>株価 ${yen(r.adjPrice)}${r.adjPrice != null && r.price != null && Math.round(r.adjPrice) !== Math.round(r.price) ? `（当時の株価 ${yen(r.price)}）` : ''}・${r.est ? '≈' : ''}${r.shares != null ? Math.round(r.shares).toLocaleString() : '—'}株</div>${r.split ? html`<div>株式分割 1株→${r.split}株</div>` : ''}` }} />
        <p class="hint">帯は元本の内訳（下から 掛金・奨励金・再投資した配当）、太い線は時価（左の目盛り・万円）、細い線は株価（右の目盛り・円。分割を直して、いまの1株にそろえた値）。点線の先は試算。${rows.some(r => r.est) ? "持株数が報告書の月にしかない期間は、あいだの月の株数（と時価）を推定しています。" : ""}</p>`
        : html`<${LineChart} height=${300} xFmt=${xFmt} yFmt=${v => Math.round(v).toLocaleString()} refX=${refX}
          series=${[{ name: '持株数', color: 'var(--s4)', points: actV.filter(r => r.shares != null).map(r => ({ x: ymTs(r.ym), y: r.shares })) }, { name: '持株数（試算）', color: 'var(--s4)', dash: '5 4', points: [...joinPt, ...fcV].filter(r => r.shares != null).map(r => ({ x: ymTs(r.ym), y: r.shares })) }]}
          tipFmt=${x => { const r = view.find(q => ymTs(q.ym) === x); return r && html`<b>${ymLabel(r.ym)}${r.forecast ? '（試算）' : ''}</b><div>${r.est ? '≈' : ''}${r.shares != null ? round(r.shares, 1).toLocaleString() : '—'}株${r.est ? '（推定）' : ''}</div>${r.split ? html`<div>株式分割 1株→${r.split}株</div>` : ''}` }} />
        <p class="hint">${splitTxt ? `分割の月に株数が増えます（${splitTxt}）。` : "株式分割は「試算の前提」に入れると、その月に株数が増えます。"}${rows.some(r => r.est) ? "報告書のない月の株数は推定です。" : ""}</p>`}
      <//>
      <${Card} title="年ごとの配当" sub=${`${divMode === 'net' ? '税引後（再投資される額）' : '税引前'}・万円。薄い棒は試算を含む年`} right=${html`<${Tabs} small tabs=${[['net', '税引後'], ['gross', '税引前']]} value=${divMode} onChange=${setDivMode} />`}>
        <${Columns} height=${240} data=${years.map(([y, o]) => ({ x: Number(y), label: y.slice(2), value: divMode === 'net' ? o.net : o.gross, color: o.fc ? 'color-mix(in srgb, var(--s4) 45%, transparent)' : 'var(--s4)', o }))} maxY=${Math.max(0, ...years.map(([, o]) => o.gross))} yFmt=${v => round(v, 1)} color="var(--s4)"
          tipFmt=${d => html`<b>${d.x}年${d.o.fc ? '（試算を含む）' : ''}</b><div>税引前 ${man1(d.o.gross)}</div><div>税（${ESPP_TAX}%） ${man1(d.o.tax)}</div><div>税引後 <b>${man1(d.o.net)}</b></div>`} />
        <p class="hint">配当は基準日（3月末・9月末）の株数 × 1株配当。税 ${ESPP_TAX}% が引かれた額が、翌月に株の買い付けに回ります。</p>
        <table class="tbl small" style="margin-top:6px"><thead><tr><th>年</th><th class="num">税引後</th><th class="num">前年差</th><th class="num">増配</th><th class="num">株数</th></tr></thead>
          <tbody>${decompRows.map(([y, o]) => { const sg = v => (Math.abs(v) < 0.05 ? '' : (v > 0 ? '+' : '') + r1(v)); return html`<tr class=${cls(o.fc && 'dim')} title=${'1株配当（分割後）：' + o.d.map(p => `${Number(p.ym.slice(5))}月 ${r1(p.d)}円`).join('・')}><td>${y}${o.fc ? '*' : ''}</td><td class="num">${r1(o.net)}</td><td class="num b">${sg(o.dps + o.sh)}</td><td class="num">${sg(o.dps)}</td><td class="num">${sg(o.sh)}</td></tr>` })}</tbody></table>
        <p class="hint">万円。* は試算を含む年。「株数」は前の年の配当の再投資と毎月・賞与の拠出・奨励金で株が増えた分、「増配」は1株配当が変わった分（行にカーソルで1株配当）。試算の1株配当は「試算の前提」の1株配当の表（会社の発表）と伸び率（いま 年 ${n(cfg.dpsGrowth)}%）から。</p>
      <//>
    </div>
    <${EsppVsCard} s=${s} rows=${rows} cfg=${cfg} />
    <${EsppCfgCard} cfg=${cfg} open=${showCfg} setOpen=${setShowCfg} balance=${balance} fc=${fc} />
    <${EsppTable} all=${all} cur=${cur} onEdit=${r => !r.forecast && setEdit(r)} onAdd=${() => setEdit({ ym: rows.some(r => r.ym === cur) ? ymAdd(cur, 1) : cur })} />
    ${edit && html`<${EsppModal} rows=${rows} s=${s} init=${edit} onClose=${() => setEdit(null)} />`}`
}

/* 月ごとの表（Excel の持株会シートのような並び）。実績のあとに試算の行が続く */
function EsppTable({ all, cur, onEdit, onAdd }) {
  const [span, setSpan] = useLocal('espp.span', '3y')
  const ref = useRef(null)
  const lastAct = [...all].reverse().find(r => !r.forecast)
  const from = span === 'all' ? '0000-00' : ymAdd(lastAct?.ym || cur, span === '1y' ? -12 : span === '3y' ? -36 : -60)
  const to = span === 'all' ? '9999-99' : ymAdd(lastAct?.ym || cur, span === '1y' ? 24 : span === '3y' ? 36 : 60)
  const view = all.filter(r => r.ym >= from && r.ym <= to)
  useEffect(() => { const el = ref.current?.querySelector('tr.now') || ref.current?.querySelector('tr.fc'); if (el && ref.current) ref.current.scrollTop = Math.max(0, el.offsetTop - 160) }, [span])
  const d = v => (v ? r2(v) : '')
  return html`<${Card} title="月ごとの記録と試算" sub="万円（株価・1株配当は円）。白い行が実績（押すと直せます）、斜体の行が試算。掛金・奨励金は累計も" pad=${false}
    right=${html`<${Tabs} small tabs=${[['1y', '前後1〜2年'], ['3y', '前後3年'], ['5y', '前後5年'], ['all', 'すべて']]} value=${span} onChange=${setSpan} /><button class="btn small" onClick=${onAdd}>今月を記録</button>`}>
    <div class="tbl-wrap" style="max-height:560px" ref=${ref}><table class="tbl small cf espp">
      <thead>
        <tr><th rowspan="2" class="sticky-c">年月</th><th class="grp" colspan="3">掛金</th><th class="grp" colspan="2">奨励金</th><th class="grp" colspan="3">株数</th><th class="grp" colspan="4">評価</th><th class="grp" colspan="5">配当</th><th rowspan="2">メモ</th></tr>
        <tr><th class="num">月々</th><th class="num">賞与</th><th class="num">累計</th><th class="num">月</th><th class="num">累計</th><th class="num">買付</th><th class="num">持株数</th><th class="num">平均単価</th><th class="num">株価</th><th class="num">時価</th><th class="num">取得額</th><th class="num">含み益</th>
          <th class="num">1株</th><th class="num">税引前</th><th class="num">税</th><th class="num">税引後</th><th class="num">累計（税引後）</th></tr>
      </thead>
      <tbody>${view.map(r => html`<tr class=${cls(!r.forecast && 'click', r.forecast && 'fc', r.ym === cur && 'now', r.ym.endsWith('-12') && 'yend')} onClick=${() => onEdit(r)}>
        <td class="sticky-c nowrap">${r.ym.replace('-', '/')}${r.forecast ? html` <small class="muted">試算</small>` : ''}${r.split ? html` <span class="pill small">分割×${r.split}</span>` : ''}</td>
        <td class="num">${r2(r.contrib)}</td><td class="num">${d(r.bonus)}</td><td class="num muted">${r1(r.cumOwn)}</td>
        <td class="num">${r2(r.incentive)}</td><td class="num muted">${r2(r.cumInc)}</td>
        <td class="num">${r.shares_bought != null ? r2(r.shares_bought) : ''}</td><td class=${cls("num", r.est && "muted")} title=${r.est ? "報告書のない月の推定" : ""}>${r.shares != null ? `${r.est ? "≈" : ""}${round(r.shares, r.est ? 1 : 2).toLocaleString()}` : ''}</td><td class="num">${r.avg_cost != null ? Math.round(r.avg_cost).toLocaleString() : ''}</td>
        <td class="num" title=${r.adjPrice != null && r.price != null && Math.round(r.adjPrice) !== Math.round(r.price) ? `いまの1株に直すと ${Math.round(r.adjPrice).toLocaleString()}円` : ""}>${r.price != null ? Math.round(r.price).toLocaleString() : ''}</td><td class=${cls("num", !r.est && "b", r.est && "muted")}>${r.value != null ? `${r.est ? "≈" : ""}${r1(r.value)}` : ''}</td><td class="num muted">${r1(r.cost)}</td><td class=${cls('num', r.gain < 0 && 'neg')}>${r.gain != null ? r1(r.gain) : ''}</td>
        <td class="num">${r.dps != null ? r1(r.dps) : ''}</td><td class="num">${d(r.div_gross)}</td><td class="num muted">${d(r.div_tax)}</td><td class="num b">${d(r.div_net)}</td><td class="num muted">${r1(r.cumNet)}</td>
        <td class="muted small">${r.forecast ? (r.reinvNow ? `配当 ${r2(r.reinvNow)} を再投資` : '') : r.note}</td></tr>`)}</tbody>
    </table></div>
  <//>`
}

/* 試算の前提：掛金・奨励金・株価・配当・分割 */
function EsppCfgCard({ cfg, open, setOpen, balance, fc }) {
  const [c, setC] = useState(null)
  const v = c || cfg
  const up = patch => setC({ ...v, ...patch })
  const save = async () => { const ap = finSettings().asset_plan || {}; await saveFinSettings({ asset_plan: { ...ap, espp_sim: v } }); setC(null) }
  const f = (k, label, unit, step = 'any', ph = '') => html`<div class="field"><label>${label}</label><div class="inp-u"><input type="number" step=${step} placeholder=${ph} value=${v[k] ?? ''} onInput=${e => up({ [k]: e.target.value === '' ? null : Number(e.target.value) })} /><span>${unit}</span></div></div>`
  const listEd = (key, cols) => html`<table class="tbl small edit"><tbody>${(v[key] || []).map((x, i) => html`<tr>${cols.map(([k, ph, type, w]) => html`<td><input class="cell-in ${type === 'number' ? 'num' : ''}" type=${type} placeholder=${ph} style=${{ width: w }} value=${x[k] ?? ''} onInput=${e => up({ [key]: v[key].map((y, j) => (j === i ? { ...y, [k]: type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value } : y)) })} /></td>`)}
    <td><button class="icon-btn" aria-label="削除" onClick=${() => up({ [key]: v[key].filter((_, j) => j !== i) })}>✕</button></td></tr>`)}</tbody></table>`
  const p0 = fc[0]
  return html`<${Card} title="試算の前提" sub=${`${v.company ? v.company + '。' : ''}毎月 ${v.monthly}万円・賞与月（${v.bonusMonths}月）${v.bonus}万円・奨励金 ${v.incentivePct}%・株価 ${p0 ? yen(p0.price) : '—'} から年 ${v.priceGrowth || 0}%・配当の伸び 年 ${v.dpsGrowth || 0}%・${v.years}年分`}
    right=${html`<button class="btn small ghost" onClick=${() => setOpen(!open)}>${open ? '閉じる' : '前提を変える'}</button>`}>
    ${open && html`<div class="grid g-2">
      <div class="form">
        <div class="field full"><label>銘柄（メモ）</label><input value=${v.company || ''} onInput=${e => up({ company: e.target.value })} /></div>
        ${f('monthly', '月々の掛金', '万円')}${f('bonus', '賞与月の掛金', '万円')}
        <div class="field"><label>賞与月</label><input value=${v.bonusMonths} onInput=${e => up({ bonusMonths: e.target.value })} /></div>
        ${f('incentivePct', '奨励金（掛金に対して）', '%')}
        ${f('price', 'いまの株価', '円', 'any', balance ? `空欄ならバランスシート（${ymLabel(balance.ym)}）から` : '空欄なら最後の実績から')}
        ${f('priceGrowth', '株価の伸び', '%/年')}
        <div class="field"><label>配当の支払月</label><input value=${v.payMonths} onInput=${e => up({ payMonths: e.target.value })} /></div>
        ${f('dpsGrowth', '1株配当の伸び（表にない回）', '%/年')}
        ${f('years', '試算の長さ', '年', 1)}
        ${f('lag', '配当を買い付けに回す月', 'か月後', 1)}
      </div>
      <div>
        <b class="small">株式分割（効力が出た月。基準日はその前月末）</b>
        ${listEd('splits', [['ym', '2026-10', 'month', '130px'], ['ratio', '倍', 'number', '70px']])}
        <button class="btn small ghost" onClick=${() => up({ splits: [...(v.splits || []), { ym: thisYm(), ratio: 2 }] })}>＋ 分割</button>
        <b class="small" style="display:block;margin-top:12px">1株配当（支払月ごと・円。基準日の株数に対しての額）</b>
        ${listEd('dps', [['ym', '2026-12', 'month', '130px'], ['dps', '円', 'number', '70px'], ['note', 'メモ', 'text', '180px']])}
        <button class="btn small ghost" onClick=${() => up({ dps: [...(v.dps || []), { ym: thisYm(), dps: null, note: '' }] })}>＋ 1株配当</button>
        <p class="hint">表にない回は、1年前の同じ回の1株配当を分割で直し、伸び率をかけて出します。</p>
      </div>
    </div>
    <div class="row-end">${c && html`<button class="btn ghost small" onClick=${() => setC(null)}>元に戻す</button>`}<button class="btn small" disabled=${!c} onClick=${save}>保存</button></div>`}
  <//>`
}

// 記録・編集：前の月の値から、買付株数・持株数・平均取得単価・時価を自動で出す（直せる）
function EsppModal({ rows, s, init, onClose }) {
  const ex = init.id ? init : null
  const [ym, setYm] = useState(init.ym)
  const prev = [...rows].reverse().find(r => r.ym < ym)
  const prevBonus = [...rows].reverse().find(r => r.ym < ym && n(r.bonus) > 0 && Number(r.ym.slice(5)) === Number(ym.slice(5)))
  const rate = prev && n(prev.contrib) + n(prev.bonus) > 0 ? n(prev.incentive) / (n(prev.contrib) + n(prev.bonus)) : 0.1
  const pick = (k, d) => (ex ? ex[k] ?? '' : d ?? '')
  const [v, setV] = useState(() => ({
    contrib: pick('contrib', prev?.contrib), bonus: pick('bonus', prevBonus?.bonus), incentive: pick('incentive', prev ? round((n(prev.contrib) + n(prevBonus?.bonus)) * rate, 2) : ''),
    price: pick('price', prev?.price), dps: pick('dps'), div_gross: pick('div_gross'), div_tax: pick('div_tax'), div_reinvest: pick('div_reinvest'),
    shares_bought: pick('shares_bought'), shares_total: pick('shares_total'), avg_cost: pick('avg_cost'), value: pick('value'), note: pick('note', ''),
  }))
  const [syncBs, setSyncBs] = useState(!ex)
  const up = patch => setV(o => ({ ...o, ...patch }))
  // 自動の計算（空欄のときに使う値）
  const recShares = [...rows].reverse().find(r => r.ym <= ymAdd(ym, -3) && r.shares != null)?.shares
  const autoGross = v.dps !== '' && recShares ? round(n(v.dps) * recShares / 10000, 4) : null
  const gross = v.div_gross !== '' ? n(v.div_gross) : autoGross
  const autoTax = gross != null ? round(gross * TAXR, 4) : null
  const tax = v.div_tax !== '' ? n(v.div_tax) : autoTax
  const invest = n(v.contrib) + n(v.bonus) + n(v.incentive) + n(v.div_reinvest)
  const autoBought = n(v.price) > 0 ? invest * 10000 / n(v.price) : null
  const bought = v.shares_bought !== '' ? n(v.shares_bought) : autoBought
  const total = v.shares_total !== '' ? n(v.shares_total) : prev?.shares != null && bought != null ? prev.shares + bought : null
  const avg = v.avg_cost !== '' ? n(v.avg_cost) : total ? ((prev?.avg_cost != null && prev?.shares != null ? n(prev.avg_cost) * prev.shares : 0) + invest * 10000) / total : null
  const value = v.value !== '' ? n(v.value) : total != null && n(v.price) ? total * n(v.price) / 10000 : null
  const espAcc = s.ld_accounts.find(a => !a.archived && /持株/.test(a.name))
  const save = () => {
    const row = { ym: `${ym}-01`, contrib: num(v.contrib), bonus: num(v.bonus), incentive: num(v.incentive), price: num(v.price), dps: num(v.dps), div_gross: gross, div_tax: gross != null ? tax : null, div_reinvest: num(v.div_reinvest),
      contrib_cum: prev?.cumOwn != null ? round(prev.cumOwn + n(v.contrib) + n(v.bonus), 4) : null, incentive_cum: prev?.cumInc != null ? round(prev.cumInc + n(v.incentive), 4) : null,
      shares_bought: bought != null ? round(bought, 4) : null, shares_total: total != null ? round(total, 4) : null, avg_cost: avg != null ? round(avg, 1) : null, value: value != null ? round(value, 2) : null, note: v.note || '', source: ex?.source || 'manual' }
    if (ex) { delete row.contrib_cum; delete row.incentive_cum; api.update('ld_espp_months', ex.id, row) } else api.upsert('ld_espp_months', [row], 'user_id,ym')
    if (syncBs && espAcc && value != null) api.upsertBalances([{ account_id: espAcc.id, as_of: ymEnd(ym), amount: round(value, 1) }])
    onClose()
  }
  const f = (k, label, unit = '万円', ph) => html`<div class="field"><label>${label}</label><div class="inp-u"><input type="number" step="any" value=${v[k]} placeholder=${ph ?? ''} onInput=${e => up({ [k]: e.target.value })} /><span>${unit}</span></div></div>`
  return html`<${Modal} title=${ex ? `持株会・${ymLabel(ym)}` : '持株会を記録'} wide onClose=${onClose} footer=${html`${ex && html`<button class="btn ghost small" onClick=${() => { if (confirm('この月の記録を消しますか？')) { api.remove('ld_espp_months', ex.id); onClose() } }}>消す</button>`}<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <div class="form">
      <div class="field"><label>年月</label><input type="month" value=${ym} disabled=${!!ex} onInput=${e => e.target.value && setYm(e.target.value)} /></div>
      ${f('price', '月末の株価', '円')}
      ${f('contrib', '月々の拠出')}${f('bonus', '賞与の拠出')}${f('incentive', '奨励金', '万円', prev ? `前月の割合 ${round(rate * 100, 1)}%` : '')}
      ${f('dps', '配当（1株あたり）', '円', '配当の月だけ')}
      ${f('div_gross', '配当（税引前）', '万円', autoGross != null ? `空欄なら ${autoGross}（基準日 ${Math.round(recShares).toLocaleString()}株）` : '')}${f('div_tax', '配当の税', '万円', autoTax != null ? `空欄なら ${autoTax}（${ESPP_TAX}%）` : '')}${f('div_reinvest', 'この月に再投資した配当', '万円', '前の月の税引後の配当')}
      ${f('shares_bought', '買い付けた株数', '株', autoBought != null ? `空欄なら ${round(autoBought, 3)}` : '')}${f('shares_total', '月末の持株数', '株', total != null ? `空欄なら ${round(total, 3)}` : '')}
      ${f('avg_cost', '平均取得単価', '円', avg != null ? `空欄なら ${Math.round(avg).toLocaleString()}` : '')}${f('value', '月末の時価', '万円', value != null ? `空欄なら ${round(value, 1)}` : '')}
      <div class="field full"><label>メモ</label><input value=${v.note} onInput=${e => up({ note: e.target.value })} /></div>
      ${espAcc && html`<label class="check full"><input type="checkbox" checked=${syncBs} onChange=${e => setSyncBs(e.target.checked)} /> バランスシートの「${espAcc.name}」にも月末の時価を記録する</label>`}
    </div>
    <p class="hint">空欄の買付株数・持株数・平均取得単価・時価は、前の月の記録と今月の拠出・株価から計算します。持株会の報告書の数字があれば、その数字を入れてください。</p>
  <//>`
}

/* 持株会か、特定口座・NISA のインデックスか（同じ手取りのお金を毎月入れたら、65歳でいくら残るか）
   - 持株会：掛金 ＋ 奨励金（給与として課税：限界税率ぶんを手取りから払う）で株を買う。配当は毎回 20.315% 引かれて再投資。売るときに利益へ 20.315%
   - 特定：同じ現金（掛金 ＋ 奨励金にかかる税）で投信を買う。分配なし、売るときに利益へ 20.315%。NISA は税なし
   - 毎月のリターンは対数正規。株と指数は相関 ρ。期待リターン（算術平均）は同じに置き、持株の上乗せは動かして見る */
export function esppVsIndex({ monthly = 3, inc = 0.1, tm = 0.44, years = 20, hold = 0, muI = 0.07, sigI = 0.16, muS = 0.07, sigS = 0.27, rho = 0.6, dy = 0.025, n = 3000, seed = 11 }) {
  const rand = rng(seed), M = years * 12, H = (years + hold) * 12
  const par = (mu, sig) => { const s = Math.sqrt(Math.log(1 + sig * sig / ((1 + mu) * (1 + mu)))); return [(Math.log(1 + mu) - s * s / 2) / 12, s / Math.sqrt(12)] }
  const [ms, ss] = par(muS, sigS), [mi, si] = par(muI, sigI), rc = Math.sqrt(1 - rho * rho)
  const E = [], T = [], N = [], cash = monthly * (1 + inc * tm) * M
  for (let p = 0; p < n; p++) {
    let e = 0, eb = 0, x = 0, xb = 0
    for (let t = 0; t < H; t++) {
      if (t < M) { e += monthly * (1 + inc); eb += monthly * (1 + inc); const c = monthly * (1 + inc * tm); x += c; xb += c }
      const z1 = gauss(rand), z2 = rho * z1 + rc * gauss(rand)
      const div = e * dy / 12
      e = e * Math.exp(ms + ss * z1) - div * TAXR; eb += div * (1 - TAXR)
      x = x * Math.exp(mi + si * z2)
    }
    E.push(e - TAXR * Math.max(0, e - eb)); T.push(x - TAXR * Math.max(0, x - xb)); N.push(x)
  }
  const st = a => { const s = [...a].sort((u, v) => u - v), q = f => s[Math.min(s.length - 1, Math.floor(f * s.length))]; return { mean: a.reduce((u, v) => u + v, 0) / a.length, p10: q(0.1), p50: q(0.5), p90: q(0.9), loss: a.filter(v => v < cash).length / a.length } }
  let win = 0; for (let i = 0; i < n; i++) if (E[i] > T[i]) win++
  return { cash, espp: st(E), toku: st(T), nisa: st(N), win: win / n }
}
// 株価の実績（分割で直した月末の株価）から、年率のリターンと変動
export function esppPriceStats(rows, yearsBack) {
  const px = rows.filter(r => r.adjPrice > 0).map(r => ({ ym: r.ym, p: r.adjPrice }))
  if (px.length < 13) return null
  const last = px[px.length - 1], from = yearsBack ? ymAdd(last.ym, -12 * yearsBack) : px[0].ym
  const v = px.filter(r => r.ym >= from)
  const lr = v.slice(1).map((r, i) => Math.log(r.p / v[i].p))
  const m = lr.reduce((a, b) => a + b, 0) / lr.length, sd = Math.sqrt(lr.reduce((a, b) => a + (b - m) ** 2, 0) / (lr.length - 1))
  const yrs = ymDiff(v[0].ym, last.ym) / 12
  return { from: v[0].ym, to: last.ym, cagr: (last.p / v[0].p) ** (1 / yrs) - 1, vol: sd * Math.sqrt(12) }
}

function EsppVsCard({ s, rows, cfg }) {
  const ap = finSettings().asset_plan || {}
  const st10 = useMemo(() => esppPriceStats(rows, 10), [rows]), stAll = useMemo(() => esppPriceStats(rows, 0), [rows])
  // 奨励金の手取り：給与として所得税（復興税込み）と住民税がかかる。限界税率は「収入と税」の来年の計算から
  const tx = useMemo(() => {
    try { const y = Number(thisYm().slice(0, 4)) + 1, a = incomeYear(currentPlan(s), { profile: s.profile, people: s.ld_people, loans: s.ld_loans || [] }, y); return { y, it: a.tax.marginal, taxable: a.tax.taxable, gross: a.gross } } catch (e) { return null }
  }, [s.ld_cf_plans, s.profile, s.ld_people])
  const age = s.profile?.birthday ? ageAt(s.profile.birthday, new Date()) : 45, ra = s.profile?.retire_age || 65
  const [w, setW] = useState(() => ({ monthly: 3, prem: 0, sigS: Math.min(40, Math.max(15, Math.round((st10?.vol ?? 0.27) * 100))), muI: Number(ap.invest?.rate) || 5, rho: 0.6, years: Math.max(1, ra - age) }))
  const tm = tx ? tx.it * 1.021 + 0.1 : 0.44
  const inc = n(cfg.incentivePct) / 100
  const dy = 0.025
  const P = { monthly: w.monthly, inc, tm, years: w.years, muI: w.muI / 100, sigI: 0.16, muS: (w.muI + w.prem) / 100, sigS: w.sigS / 100, rho: w.rho, dy }
  const r = useMemo(() => esppVsIndex(P), [JSON.stringify(P)])
  // 中央値で並ぶには、持株が指数より年に何%多く稼ぐ必要があるか（二分法）
  const be = useMemo(() => {
    let lo = -0.03, hi = 0.08
    for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2, q = esppVsIndex({ ...P, muS: P.muI + mid, n: 1200 }); if (q.espp.p50 > q.toku.p50) hi = mid; else lo = mid }
    return (lo + hi) / 2
  }, [JSON.stringify({ ...P, muS: 0 })])
  const S = (k, label, min, max, step, fmt) => html`<div class="range-row"><span>${label}</span><input type="range" min=${min} max=${max} step=${step} value=${w[k]} onInput=${e => setW({ ...w, [k]: Number(e.target.value) })} /><b>${fmt(w[k])}</b></div>`
  const row = (label, q, note) => html`<tr><td>${label}<div class="muted small">${note}</div></td><td class="num">${r1(q.mean)}</td><td class="num b">${r1(q.p50)}</td><td class="num">${r1(q.p10)}</td><td class="num">${r1(q.p90)}</td><td class=${cls('num', q.loss > 0.1 && 'neg')}>${Math.round(q.loss * 100)}%</td></tr>`
  const incNet = inc * (1 - tm)
  return html`<${Card} title=${`毎月${w.monthly}万円：持株会か、特定口座・NISA のインデックスか`} sub=${`${age}歳から${ra - 1}歳まで毎月入れ続け、${ra}歳で売ったときの手取り（万円）。同じ手取りのお金で比べています：持株会は掛金＋奨励金で株を買い、奨励金にかかる税（限界税率 ${round(tm * 100, 1)}%）は給与から引かれる。特定・NISA には「掛金＋その税」を入れる`}>
    <div class="grid g-2-1">
      <div>
        <table class="tbl small"><thead><tr><th></th><th class="num">平均</th><th class="num">中央値</th><th class="num">下位10%</th><th class="num">上位10%</th><th class="num">元本割れ</th></tr></thead>
          <tbody>
            ${row('持株会（奨励金 ' + round(inc * 100, 1) + '%）', r.espp, `配当は毎回 ${ESPP_TAX}% 引かれて再投資・売るとき利益に ${ESPP_TAX}%`)}
            ${row('特定口座のインデックス', r.toku, `分配なし・売るとき利益に ${ESPP_TAX}%`)}
            ${row('NISA のインデックス（枠があれば）', r.nisa, '税なし')}
          </tbody></table>
        <p class="small">投じる手取り ${r1(r.cash)}万円。<b>持株会が特定口座を上回るのは ${Math.round(r.win * 100)}% の人生</b>。${be > 0 ? html`中央値で並ぶには、持株が指数より年 <b>${round(be * 100, 1)}%</b> 多く稼ぐ必要があります（変動による目減りと配当の税を、奨励金で埋めきれない分）。` : html`持株の期待リターンが指数より年 <b>${round(-be * 100, 1)}%</b> 低くても、中央値では並びます（奨励金が目減りと配当の税を上回る）。`}</p>
        <p class="muted small">奨励金 ${round(inc * 100, 1)}% は手取りで ${round(incNet * 100, 1)}%（${tx ? `${tx.y}年の課税所得 ${man1(tx.taxable / 10000)}・所得税の限界税率 ${Math.round(tx.it * 100)}%＋住民税 10%` : '限界税率は仮'}）。同じ期待リターンでも、変動が大きい1社の株は複利の目減り（変動²÷2）が大きく、持株 ${w.sigS}% なら年 ${round((w.sigS / 100) ** 2 / 2 * 100, 1)}%、指数 16% なら年 1.3%。配当への課税（利回り ${dy * 100}% × ${ESPP_TAX}%）で年 ${round(dy * TAXR * 100, 2)}% 。奨励金の上乗せは入れた年だけ、目減りは毎年続きます。</p>
      </div>
      <div>
        ${S('monthly', '毎月の額', 1, 10, 1, v => `${v}万円`)}
        ${S('prem', '持株の期待リターン（指数との差）', -3, 5, 0.5, v => `${v > 0 ? '+' : ''}${v}%/年`)}
        ${S('sigS', '持株の変動（標準偏差）', 15, 40, 1, v => `${v}%`)}
        ${S('muI', '指数の期待リターン', 2, 9, 0.5, v => `${v}%/年`)}
        ${S('rho', '持株と指数の連動（相関）', 0, 0.9, 0.1, v => round(v, 1))}
        ${S('years', '入れ続ける年数', 1, 30, 1, v => `${v}年`)}
        <p class="muted small">株価の実績（分割で直した月末）：${st10 ? `直近10年 年率 ${round(st10.cagr * 100, 1)}%・変動 ${round(st10.vol * 100, 1)}%` : ''}${stAll ? `／${ymLabel(stAll.from)}から 年率 ${round(stAll.cagr * 100, 1)}%・変動 ${round(stAll.vol * 100, 1)}%` : ''}。過去の上昇は将来の期待リターンの根拠になりにくいので、既定は「指数と同じ期待リターン」です。指数の期待リターンの既定は${Ref('book')}の証券の計画（${ap.invest?.rate != null ? `年 ${ap.invest.rate}%` : '未設定なら 5%'}）。</p>
      </div>
    </div>
    <p class="hint">この比較に入っていないこと：① 持株会は「自由に切り崩せない」前提（引き出して売れるなら、奨励金をもらってすぐ分散するのがいちばん有利）。② 給与と同じ会社への集中（会社の業績が悪いとき、収入と資産が同時に傷む）。③ 奨励金に社会保険料がかかる場合は、手取りがさらに少し減る。④ 持株会の事務手数料・投信の信託報酬。</p>
  <//>`
}
