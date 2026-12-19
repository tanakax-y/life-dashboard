// お金：資産の区分（証券＝NISA・特定・口座の現金／持株会／DC）ごとの評価額・元本・含み益と、実績の利回り・年ごとの運用益。
// ここでは何も入れない：評価額はバランスシートの残高（ld_balances）、元本は拠出の記録（ld_asset_months・ld_espp_months）から自動で作る。
// ld_asset_book は「この月の元本はこれ」という上書き・証券会社の取得額のスナップショット（NISA・特定）にだけ使う
import { html, useState, useMemo, cls, round } from '../lib.js'
import { api } from '../store.js'
import { Card, Tabs, Modal, useLocal } from '../ui.js'
import { LineChart, Columns, manTick } from '../charts.js'
import { man1, ymAdd, ymLabel, thisYm, finSettings, monthlyActuals, investByMonth, BUCKET_COLOR } from '../fin.js'

export const BOOK = {
  invest: { label: '証券口座（NISA＋特定＋現金）', short: '証券', color: 'var(--s1)', buckets: ['nisa', 'general', 'cash'] },
  nisa: { label: 'NISA', short: 'NISA', color: BUCKET_COLOR.nisa, buckets: ['nisa'], parent: 'invest' },
  general: { label: '特定（一般）', short: '特定', color: BUCKET_COLOR.general, buckets: ['general'], parent: 'invest' },
  espp: { label: '持株会', short: '持株会', color: 'var(--s4)', buckets: ['espp'] },
  dc: { label: '確定拠出年金（DC）', short: 'DC', color: 'var(--s7)', buckets: ['dc'] },
}
const TOP = ['invest', 'espp', 'dc']
const n = v => (v == null || v === '' ? 0 : Number(v))
const num = v => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v))
const ymTs = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).getTime()
const pctS = v => (v == null || !isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${round(v * 100, 1)}%`)

// 時間加重の利回り（入出金の影響を除く）：月ごとに (今月の評価額 − 今月の入出金) ÷ 前月の評価額 を掛け合わせ、年率に直す
export function twr(rows, months) {
  const list = rows.filter(r => r.value != null).slice(-(months + 1))
  if (list.length < 2) return null
  let g = 1, m = 0
  for (let i = 1; i < list.length; i++) {
    const p = list[i - 1], c = list[i]
    if (!(n(p.value) > 0)) continue
    const flow = c.flow != null ? n(c.flow) : c.cost != null && p.cost != null ? n(c.cost) - n(p.cost) : 0
    g *= (n(c.value) - flow) / n(p.value); m += ymDiff(p.ym, c.ym)
  }
  if (!m) return null
  return m >= 12 ? g ** (12 / m) - 1 : g - 1
}
const ymDiff = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7))

// 区分ごとの月の行（古い順）：{ ym, value, cost, flow, income, costSrc }
export function bookSeries(s) {
  const map = finSettings().bucket_map || {}
  const accs = s.ld_accounts.filter(a => !a.archived)
  const am = s.ld_asset_months || [], ep = s.ld_espp_months || [], ab = s.ld_asset_book || []
  const yms0 = [...s.ld_balances.map(b => b.as_of.slice(0, 7)), ...ep.map(r => r.ym.slice(0, 7)), ...ab.map(r => r.ym.slice(0, 7))].filter(Boolean).sort()
  const cur = thisYm(), out = Object.fromEntries(Object.keys(BOOK).map(k => [k, []]))
  if (!yms0.length) return out
  const months = []; for (let ym = yms0[0]; ym <= cur; ym = ymAdd(ym, 1)) months.push(ym)
  const act = monthlyActuals(accs, s.ld_balances, map, months)
  const amBy = {}; for (const r of am) (amBy[r.bucket] ||= {})[r.ym.slice(0, 7)] = r
  const abBy = {}; for (const r of ab) (abBy[r.bucket] ||= {})[r.ym.slice(0, 7)] = r
  const epBy = {}; for (const r of ep) epBy[r.ym.slice(0, 7)] = r
  const txInv = investByMonth(s.ld_fin_transactions)
  const flowOf = (r, ym, line) => (r && (r.contrib != null || r.bonus != null) ? n(r.contrib) + n(r.bonus) + n(r.incentive) : line === 'invest' && txInv[ym] != null ? round(txInv[ym], 2) : null)
  const val = (a, bs) => (a.total != null && bs.some(b => a[b] != null) ? bs.reduce((x, b) => x + n(a[b]), 0) : null)
  // 証券：元本は Excel の「含み益（証券会社）」があれば 評価額 − 含み益、なければ前の月の元本 ＋ 拠出
  {
    let cost = null
    months.forEach((ym, i) => {
      const value = val(act[i], BOOK.invest.buckets), r = amBy.invest?.[ym], o = abBy.invest?.[ym]
      const flow = flowOf(r, ym, 'invest')
      let src = ''
      if (o?.cost != null) { cost = Number(o.cost); src = '手で直した元本' }
      else if (r?.gain != null && value != null) { cost = value - Number(r.gain); src = '評価額 − 含み益（運用.xlsx）' }
      else if (cost != null) { cost += n(flow); src = '前の月の元本 ＋ 拠出' }
      else if (value != null) { cost = value; src = '最初の月は評価額を元本とみなす' }
      if (value == null && o?.value == null) return
      out.invest.push({ ym, value: o?.value != null ? Number(o.value) : value, cost, flow: o?.flow != null ? Number(o.flow) : flow, income: o?.income != null ? Number(o.income) : num(r?.dist_net ?? r?.dist), costSrc: src })
    })
  }
  // NISA・特定：評価額は残高から。元本は証券会社の取得額のスナップショット（ld_asset_book の nisa・general）がある月だけ
  for (const k of ['nisa', 'general']) months.forEach((ym, i) => {
    const value = val(act[i], BOOK[k].buckets), o = abBy[k]?.[ym]
    if (value == null && !o) return
    out[k].push({ ym, value: value ?? num(o?.value), snapValue: num(o?.value), cost: num(o?.cost), flow: null, income: null, costSrc: o ? `${o.source === 'moneytree' ? 'Moneytree' : '証券会社'}の取得額（${ymLabel(ym)}）` : '' })
  })
  // 持株会：持株会の月次（2006〜）。元本＝拠出の累計＋奨励金の累計＋再投資した配当の累計（取得額）
  {
    let c = 0, cumDiv = 0, started = false
    months.forEach((ym, i) => {
      const e = epBy[ym], o = abBy.espp?.[ym], a = act[i]
      const flow = e ? n(e.contrib) + n(e.bonus) + n(e.incentive) : null
      const reinv = e ? (e.div_reinvest != null ? n(e.div_reinvest) : e.div_gross != null ? n(e.div_gross) - n(e.div_tax) : 0) : 0
      if (e) { started = true; c += n(flow); cumDiv += reinv }
      const value = num(e?.value) ?? (a.espp != null ? a.espp : null)
      if (!started && value == null) return
      const costCalc = e?.contrib_cum != null ? n(e.contrib_cum) + n(e.incentive_cum) + cumDiv : c + cumDiv
      out.espp.push({ ym, value: o?.value != null ? Number(o.value) : value, cost: o?.cost != null ? Number(o.cost) : costCalc, flow, income: num(e?.div_gross), shares: num(e?.shares_total), price: num(e?.price), costSrc: o?.cost != null ? '運用.xlsx の取得額' : '拠出＋奨励金＋再投資した配当の累計' })
    })
  }
  // DC：運用.xlsx の評価額・掛金の累計（ld_asset_book の dc）があればそれ、なければ残高と掛金の記録の累計
  {
    let c = 0
    months.forEach((ym, i) => {
      const o = abBy.dc?.[ym], r = amBy.dc?.[ym], a = act[i]
      const flow = o?.flow != null ? Number(o.flow) : flowOf(r, ym, 'dc')
      c += n(flow)
      if (o?.cost != null) c = Number(o.cost)
      const value = o?.value != null ? Number(o.value) : a.dc != null ? a.dc : null
      if (value == null) return
      out.dc.push({ ym, value, cost: c || null, flow, income: null, costSrc: o?.cost != null ? '掛金の累計（記録）' : '掛金の記録の累計' })
    })
  }
  return out
}
export function useBook(s) {
  return useMemo(() => bookSeries(s), [s.ld_balances, s.ld_accounts, s.ld_asset_months, s.ld_espp_months, s.ld_asset_book, s.ld_fin_transactions, s.ld_fin_settings])
}
// 年ごとの運用益：年末の評価額 − 前の年末の評価額 − その年の入出金
export function yearlyGains(rows) {
  const by = {}
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1], r = rows[i]
    if (r.value == null || p.value == null) continue
    const y = r.ym.slice(0, 4), o = (by[y] ||= { y, gain: 0, flow: 0, income: 0, months: 0 })
    o.gain += r.value - p.value - n(r.flow); o.flow += n(r.flow); o.income += n(r.income); o.months++
  }
  return Object.values(by)
}

export function AssetBook({ s }) {
  const by = useBook(s)
  const [sel, setSel] = useLocal('book.sel2', 'invest')
  const [range, setRange] = useLocal('book.range2', 'all')
  const [open, setOpen] = useLocal('book.open', true)
  const [edit, setEdit] = useState(null)
  const cur = thisYm()
  const keys = TOP.filter(k => by[k].length)
  // 合計（区分の記録がない月はその月までの最新）
  const allYms = [...new Set(keys.flatMap(k => by[k].map(r => r.ym)))].sort()
  const total = allYms.map(ym => { const o = { ym, value: 0, cost: 0, flow: 0, income: 0 }; for (const k of keys) { const r = [...by[k]].reverse().find(x => x.ym <= ym); if (!r) continue; o.value += n(r.value); o.cost += n(r.cost ?? r.value); if (r.ym === ym) { o.flow += n(r.flow); o.income += n(r.income) } } return o })
  const rowsOf = k => (k === 'all' ? total : by[k] || [])
  const summary = k => {
    const rows = rowsOf(k), l = rows[rows.length - 1]; if (!l) return null
    const sub = !!BOOK[k]?.parent, snap = sub ? [...rows].reverse().find(r => r.cost != null) : null
    const cost = sub ? snap?.cost ?? null : l.cost, valForGain = sub ? snap?.snapValue ?? snap?.value : l.value
    const gain = cost != null ? n(valForGain) - cost : null
    const yg = yearlyGains(rows), ty = yg.find(o => o.y === cur.slice(0, 4))
    return { l, first: rows[0], cost, gain, gainPct: gain != null && cost > 0 ? gain / cost : null, snap, sub, y1: sub ? null : twr(rows, 12), y3: sub ? null : twr(rows, 36), all: sub ? null : twr(rows, 9999), inc12: rows.filter(r => r.ym > ymAdd(l.ym, -12)).reduce((x, r) => x + n(r.income), 0), ytd: ty?.gain }
  }
  const sums = Object.fromEntries(['all', ...Object.keys(BOOK)].map(k => [k, summary(k)]))
  const from = range === 'all' ? '0000-00' : ymAdd(cur, range === '1y' ? -12 : range === '3y' ? -36 : range === '5y' ? -60 : -120)
  const view = rowsOf(sel).filter(r => r.ym >= from)
  const color = sel === 'all' ? 'var(--text2)' : BOOK[sel].color
  const subRow = BOOK[sel]?.parent
  const yg = yearlyGains(rowsOf(sel)).filter(o => o.y >= from.slice(0, 4))
  const rowHtml = (k, depth = 0) => {
    const x = sums[k]; if (!x) return null
    const label = k === 'all' ? '合計' : BOOK[k].label
    return html`<tr class=${cls('click', sel === k && 'now', k === 'all' && 'b', depth && 'sub-line')} onClick=${() => setSel(k)}>
      <td>${k === 'invest' ? html`<button class="link small tgl" onClick=${e => { e.stopPropagation(); setOpen(!open) }}>${open ? '▾' : '▸'}</button>` : ''}${k === 'all' ? '' : html`<i class="sw" style=${{ background: BOOK[k].color }}></i>`}<span class=${depth ? 'ind' : ''}>${label}</span></td>
      <td class="num">${man1(x.l.value)}</td>
      <td class="num" title=${x.sub ? x.snap?.costSrc || '取得額のスナップショットがまだありません' : x.l.costSrc || ''}>${x.cost != null ? man1(x.cost) : '—'}${x.sub && x.snap ? html`<small class="muted"> ${ymLabel(x.snap.ym)}</small>` : ''}</td>
      <td class=${cls('num', x.gain < 0 && 'neg', x.gain > 0 && 'pos')}>${x.gain != null ? man1(x.gain, { sign: true }) : '—'}</td><td class="num">${pctS(x.gainPct)}</td>
      <td class="num">${x.sub ? html`<span class="muted" title="NISA・特定ごとの入出金の記録がないので、証券口座全体でだけ出します">—</span>` : pctS(x.y1)}</td><td class="num">${x.sub ? '' : pctS(x.y3)}</td><td class="num">${x.sub ? '' : pctS(x.all)}</td>
      <td class=${cls('num', x.ytd < 0 && 'neg')}>${x.ytd != null && !x.sub ? man1(x.ytd, { sign: true }) : ''}</td>
      <td class="num">${x.inc12 ? man1(x.inc12) : ''}</td>
      <td class="muted small nowrap">${k === 'all' ? '' : html`${ymLabel(x.first.ym)}〜${ymLabel(x.l.ym)}${x.l.ym < ymAdd(cur, -1) ? html` <span class="warn" title="バランスシートにこの月までしか記録がありません">⚠ 古い</span>` : ''}`}</td></tr>`
  }
  const tabs = [['all', '合計'], ...keys.flatMap(k => (k === 'invest' ? [['invest', '証券'], ['nisa', 'NISA'], ['general', '特定']] : [[k, BOOK[k].short]]))]
  return html`
    <${Card} title="資産の区分（投資の成績）" sub="評価額＝バランスシートの月末の残高、元本＝拠出（積立・賞与・奨励金・掛金）の累計。ここで入れるものはなく、バランスシートと拠出の記録から自動で計算します。利回りは入出金の影響を除いた年率（時間加重）" pad=${false}>
      ${!keys.length ? html`<div class="card-b"><p class="muted small">バランスシートに NISA・特定・持株会・DC の科目の残高が記録されると、ここに出ます。</p></div>` : html`
      <div class="tbl-wrap"><table class="tbl book-sum">
        <thead><tr><th>区分</th><th class="num">評価額</th><th class="num">元本</th><th class="num">含み益</th><th class="num">含み益率</th><th class="num">利回り 1年</th><th class="num">3年</th><th class="num">全期間</th><th class="num">${cur.slice(0, 4)}年の運用益</th><th class="num">配当・分配（12か月）</th><th>期間</th></tr></thead>
        <tbody>${keys.map(k => html`${rowHtml(k)}${k === 'invest' && open ? ['nisa', 'general'].filter(x => by[x].length).map(x => rowHtml(x, 1)) : ''}`)}${rowHtml('all')}</tbody>
      </table></div>
      <p class="hint" style="margin:8px 14px">NISA・特定の元本は、証券会社の取得額（Moneytree の保有明細）を取り込んだ月の値です。NISA と特定のあいだの入出金は記録がないので、利回りは証券口座全体で出しています。</p>`}
    <//>
    ${keys.length > 0 && html`<div class="grid g-2-1">
    <${Card} title=${`${sel === 'all' ? '合計' : BOOK[sel].label}の評価額と元本`} sub=${subRow ? '線＝評価額（バランスシート）。点は証券会社の取得額（元本）' : '濃い線＝評価額、色の面＝元本（投資したお金）、その上の帯＝含み益（評価額が元本を下回ると赤）'}
      right=${html`<${Tabs} small tabs=${[['1y', '1年'], ['3y', '3年'], ['5y', '5年'], ['10y', '10年'], ['all', 'すべて']]} value=${range} onChange=${setRange} />`}>
      <div class="toolbar"><${Tabs} small tabs=${tabs} value=${sel} onChange=${setSel} /></div>
      <${LineChart} height=${280} yFmt=${manTick} xFmt=${v => { const d = new Date(v); return `${d.getFullYear() % 100}/${d.getMonth() + 1}` }}
        areas=${subRow ? [] : [
          { name: '元本', color, opacity: 0.28, points: view.filter(r => r.cost != null).map(r => ({ x: ymTs(r.ym), lo: 0, hi: n(r.cost) })) },
          { name: '含み益', color, opacity: 0.12, points: view.filter(r => r.cost != null && r.value != null).map(r => ({ x: ymTs(r.ym), lo: Math.min(n(r.cost), n(r.value)), hi: Math.max(n(r.cost), n(r.value)) })) },
          { name: '含み損', color: 'var(--neg, #d64545)', opacity: 0.25, points: view.filter(r => r.cost != null && r.value != null).map(r => ({ x: ymTs(r.ym), lo: Math.min(n(r.cost), n(r.value)), hi: n(r.cost) })) }]}
        series=${[{ name: '評価額', color, width: 2, points: view.filter(r => r.value != null).map(r => ({ x: ymTs(r.ym), y: n(r.value) })) },
          { name: '元本', color, dash: '4 3', width: 1.2, marker: subRow ? 'dot' : undefined, points: view.filter(r => r.cost != null).map(r => ({ x: ymTs(r.ym), y: n(r.cost) })) }]}
        tipFmt=${x => { const r = view.find(q => ymTs(q.ym) === x); return r && html`<b>${ymLabel(r.ym)}</b><div>評価額 ${man1(r.value)}</div>${r.cost != null ? html`<div>元本 ${man1(r.cost)}</div><div>含み益 ${man1(n(r.value) - n(r.cost), { sign: true })}</div>` : ''}${r.flow ? html`<div class="muted">入出金 ${man1(r.flow, { sign: true })}</div>` : ''}${r.shares ? html`<div class="muted">${Math.round(r.shares).toLocaleString()}株 × ${Math.round(r.price).toLocaleString()}円</div>` : ''}` }} />
    <//>
    <${Card} title="年ごとの運用益" sub=${subRow ? 'NISA・特定ごとの入出金の記録がないので、証券口座全体で見てください' : '年末の評価額 − 前の年末 − その年の入出金（万円）。配当・分配の再投資も運用益に入ります。今年は途中まで'}>
      ${subRow ? html`<p class="muted small">「証券」を選ぶと出ます。</p>` : html`<${Columns} height=${250} data=${yg.map(o => ({ x: Number(o.y), label: o.y.slice(2), value: o.gain, color: o.months < 12 ? `color-mix(in srgb, ${color} 50%, transparent)` : undefined, o }))} yFmt=${v => round(v, 0)} color=${color}
        tipFmt=${d => html`<b>${d.x}年${d.o.months < 12 ? `（${d.o.months}か月分）` : ''}</b><div>運用益 ${man1(d.o.gain, { sign: true })}</div><div>拠出 ${man1(d.o.flow)}</div>${d.o.income ? html`<div>配当・分配 ${man1(d.o.income)}</div>` : ''}`} />`}
    <//>
    </div>`}
    ${keys.length > 0 && sel !== 'all' && html`<${Card} title=${`${BOOK[sel].label}の月ごとの数字`} sub="元本を直したい月は押してください（証券・DC はその月から後も、直した元本に拠出を足していきます）" pad=${false}>
      <details><summary class="muted small" style="padding:10px 14px">開く（${rowsOf(sel).length}か月）</summary>
      <div class="tbl-wrap" style="max-height:360px"><table class="tbl small"><thead><tr><th>年月</th><th class="num">評価額</th><th class="num">元本</th><th class="num">含み益</th><th class="num">入出金</th><th class="num">配当・分配</th><th>元本の出どころ</th></tr></thead>
        <tbody>${[...rowsOf(sel)].reverse().map(r => html`<tr class="click" onClick=${() => setEdit({ bucket: sel, ...r })}><td>${r.ym.replace('-', '/')}</td><td class="num">${man1(r.value)}</td><td class="num">${r.cost != null ? man1(r.cost) : ''}</td><td class=${cls('num', n(r.value) < n(r.cost) && 'neg')}>${r.cost != null ? man1(n(r.value) - n(r.cost), { sign: true }) : ''}</td><td class="num">${r.flow ? man1(r.flow, { sign: true }) : ''}</td><td class="num">${r.income ? man1(r.income) : ''}</td><td class="muted small">${r.costSrc}</td></tr>`)}</tbody></table></div></details>
    <//>`}
    ${edit && html`<${EditModal} s=${s} row=${edit} onClose=${() => setEdit(null)} />`}`
}

// 元本の上書き（ld_asset_book）。評価額は上書きせず、バランスシートで直す
function EditModal({ s, row, onClose }) {
  const ex = (s.ld_asset_book || []).find(r => r.bucket === row.bucket && r.ym.slice(0, 7) === row.ym)
  const [cost, setCost] = useState(ex?.cost ?? '')
  const [note, setNote] = useState(ex?.note || '')
  const save = () => { api.upsert('ld_asset_book', [{ ym: `${row.ym}-01`, bucket: row.bucket, cost: cost === '' ? null : Number(cost), note, source: ex?.source || 'manual', value: ex?.value ?? null, flow: ex?.flow ?? null, income: ex?.income ?? null }], 'user_id,ym,bucket'); onClose() }
  return html`<${Modal} title=${`${BOOK[row.bucket].label}・${ymLabel(row.ym)}の元本`} onClose=${onClose} footer=${html`${ex && html`<button class="btn ghost small" onClick=${() => { if (confirm('この月の上書きを消して、自動の計算に戻しますか？')) { api.remove('ld_asset_book', ex.id); onClose() } }}>自動に戻す</button>`}<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <p class="muted small">いまの元本 ${man1(row.cost)}（${row.costSrc || '—'}）。評価額 ${man1(row.value)} はバランスシートの残高なので、直すときはバランスシートで。</p>
    <div class="form"><div class="field"><label>元本（取得額）</label><div class="inp-u"><input type="number" step="any" value=${cost} placeholder="空欄なら自動" onInput=${e => setCost(e.target.value)} /><span>万円</span></div></div>
      <div class="field"><label>メモ</label><input value=${note} onInput=${e => setNote(e.target.value)} /></div></div>
  <//>`
}
