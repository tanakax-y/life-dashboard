// お金：資産の区分（投信・持株会・DC・現預金）ごとの評価額・元本・含み益と、実績の利回り。月ごとの記録は ld_asset_book
import { html, useState, useMemo, cls, round } from '../lib.js'
import { api } from '../store.js'
import { Card, Stat, Tabs, Modal, useLocal } from '../ui.js'
import { LineChart, manTick } from '../charts.js'
import { man1, ymAdd, ymLabel, thisYm, finSettings, monthlyActuals, bucketOf } from '../fin.js'

export const BOOK = {
  invest: { label: '投信（NISA・特定）', short: '投信', color: 'var(--s1)', from: ['nisa', 'general', 'cash'] },
  espp: { label: '持株会', short: '持株会', color: 'var(--s4)', from: ['espp'] },
  dc: { label: '確定拠出年金（DC）', short: 'DC', color: 'var(--s7)', from: ['dc'] },
  cash: { label: '現預金', short: '現預金', color: '#7fb0e6', from: [] },
}
const n = v => (v == null || v === '' ? 0 : Number(v))
const ymTs = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).getTime()
const pctS = v => (v == null || !isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${round(v * 100, 1)}%`)

// 区分ごとの月末の評価額（バランスシートの記録から）。現預金は「証券口座の現金」以外の円・外貨の預金
export function bookValuesFromBalances(s, yms) {
  const map = finSettings().bucket_map || {}
  const accs = s.ld_accounts.filter(a => !a.archived)
  const act = monthlyActuals(accs, s.ld_balances, map, yms)
  const cashAcc = accs.filter(a => a.kind === 'cash' && !bucketOf(a, map))
  return yms.map((ym, i) => {
    const a = act[i], out = {}
    for (const [k, b] of Object.entries(BOOK)) if (b.from.length && a.total != null && b.from.some(x => a[x] != null)) out[k] = b.from.reduce((x, f) => x + n(a[f]), 0)
    const end = `${ym}-31`
    let cash = null
    for (const c of cashAcc) { let v = null; for (const bb of s.ld_balances) if (bb.account_id === c.id && bb.as_of <= end && (v == null || bb.as_of >= v.as_of)) v = bb; if (v) cash = n(cash) + Number(v.amount) }
    if (cash != null) out.cash = cash
    return out
  })
}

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

// 区分ごとの記録（古い順）。ym は 'YYYY-MM'
export function useBook(s) {
  return useMemo(() => {
    const by = Object.fromEntries(Object.keys(BOOK).map(k => [k, []]))
    for (const r of s.ld_asset_book || []) if (by[r.bucket]) by[r.bucket].push({ ...r, ym: r.ym.slice(0, 7) })
    for (const k in by) by[k].sort((a, b) => (a.ym < b.ym ? -1 : 1))
    return by
  }, [s.ld_asset_book])
}

export function AssetBook({ s }) {
  const by = useBook(s)
  const [sel, setSel] = useLocal('book.sel', 'all')
  const [range, setRange] = useLocal('book.range', '5y')
  const [edit, setEdit] = useState(null)
  const [rec, setRec] = useState(false)
  const cur = thisYm()
  const keys = Object.keys(BOOK).filter(k => by[k].length)
  const last = k => by[k][by[k].length - 1]
  // 合計（区分の記録がある月だけ。記録のない区分はその月までの最新を使う）
  const allYms = [...new Set(keys.flatMap(k => by[k].map(r => r.ym)))].sort()
  const total = allYms.map(ym => { const o = { ym, value: 0, cost: 0, flow: 0, income: 0 }; for (const k of keys) { const r = [...by[k]].reverse().find(x => x.ym <= ym); if (!r) continue; o.value += n(r.value); o.cost += n(r.cost ?? r.value); if (r.ym === ym) { o.flow += n(r.flow); o.income += n(r.income) } } return o })
  const rowsOf = k => (k === 'all' ? total : by[k])
  const from = range === 'all' ? '0000-00' : ymAdd(cur, range === '1y' ? -12 : range === '3y' ? -36 : -60)
  const view = rowsOf(sel).filter(r => r.ym >= from)
  const color = sel === 'all' ? 'var(--text2)' : BOOK[sel].color
  const summary = k => { const rows = rowsOf(k); const l = rows[rows.length - 1]; if (!l) return null; const gain = l.cost != null ? n(l.value) - n(l.cost) : null; return { l, gain, gainPct: gain != null && n(l.cost) > 0 ? gain / n(l.cost) : null, y1: twr(rows, 12), y3: twr(rows, 36), all: twr(rows, 9999), inc12: rows.filter(r => r.ym > ymAdd(l.ym, -12)).reduce((x, r) => x + n(r.income), 0) } }
  const sums = Object.fromEntries(['all', ...keys].map(k => [k, summary(k)]))
  const allS = sums.all
  return html`
    <${Card} title="資産の区分" sub="投信・持株会・DC・現預金を分けて、月末の評価額と元本（投資した額）を残します。含み益＝評価額 − 元本。利回りは入出金の影響を除いた年率（時間加重）"
      right=${html`<button class="btn small" onClick=${() => setRec(true)}>今月を記録</button>`} pad=${false}>
      ${!keys.length ? html`<div class="card-b"><p class="muted small">まだ記録がありません。「今月を記録」で、バランスシートの残高から区分ごとの評価額を入れ、元本を確かめて保存します。</p></div>` : html`
      <div class="tbl-wrap"><table class="tbl book-sum">
        <thead><tr><th>区分</th><th class="num">評価額</th><th class="num">元本</th><th class="num">含み益</th><th class="num">含み益率</th><th class="num">利回り 1年</th><th class="num">3年</th><th class="num">全期間</th><th class="num">配当・分配（12か月）</th><th>最新の記録</th></tr></thead>
        <tbody>${[...keys, 'all'].map(k => { const x = sums[k]; if (!x) return null; return html`<tr class=${cls('click', sel === k && 'now', k === 'all' && 'b')} onClick=${() => setSel(k)}>
          <td>${k === 'all' ? '合計' : html`<i class="sw" style=${{ background: BOOK[k].color }}></i>${BOOK[k].label}`}</td>
          <td class="num">${man1(x.l.value)}</td><td class="num">${x.l.cost != null ? man1(x.l.cost) : '—'}</td>
          <td class=${cls('num', x.gain < 0 && 'neg', x.gain > 0 && 'pos')}>${x.gain != null ? man1(x.gain, { sign: true }) : '—'}</td><td class="num">${pctS(x.gainPct)}</td>
          <td class="num">${pctS(x.y1)}</td><td class="num">${pctS(x.y3)}</td><td class="num">${pctS(x.all)}</td><td class="num">${x.inc12 ? man1(x.inc12) : ''}</td>
          <td class="muted small">${k === 'all' ? '' : ymLabel(x.l.ym)}${k !== 'all' && x.l.ym < ymAdd(cur, -1) ? html` <span class="warn">⚠ 古い</span>` : ''}</td></tr>` })}</tbody>
      </table></div>`}
    <//>
    ${keys.length > 0 && html`<${Card} title=${`${sel === 'all' ? '合計' : BOOK[sel].label}の評価額と元本`} sub="実線＝評価額、点線＝元本。間の帯が含み益（下回ると含み損）"
      right=${html`<${Tabs} small tabs=${[['all', '合計'], ...keys.map(k => [k, BOOK[k].short])]} value=${sel} onChange=${setSel} /><${Tabs} small tabs=${[['1y', '1年'], ['3y', '3年'], ['5y', '5年'], ['all', 'すべて']]} value=${range} onChange=${setRange} />`}>
      <${LineChart} height=${260} yFmt=${manTick} xFmt=${v => { const d = new Date(v); return `${d.getFullYear() % 100}/${d.getMonth() + 1}` }}
        areas=${[{ name: '含み益', color, opacity: 0.15, points: view.filter(r => r.cost != null && r.value != null).map(r => ({ x: ymTs(r.ym), lo: Math.min(n(r.cost), n(r.value)), hi: Math.max(n(r.cost), n(r.value)) })) }]}
        series=${[{ name: '評価額', color, points: view.filter(r => r.value != null).map(r => ({ x: ymTs(r.ym), y: n(r.value) })) }, { name: '元本', color: 'var(--text3)', dash: '5 4', points: view.filter(r => r.cost != null).map(r => ({ x: ymTs(r.ym), y: n(r.cost) })) }]}
        tipFmt=${x => { const r = view.find(q => ymTs(q.ym) === x); return r && html`<b>${ymLabel(r.ym)}</b><div>評価額 ${man1(r.value)}</div><div>元本 ${man1(r.cost)}</div><div>含み益 ${man1(n(r.value) - n(r.cost), { sign: true })}</div>${r.flow ? html`<div class="muted">入出金 ${man1(r.flow, { sign: true })}</div>` : ''}` }} />
      ${sel !== 'all' && html`<details class="small" style="margin-top:8px"><summary class="muted">月ごとの記録（押すと直せます）</summary>
        <div class="tbl-wrap" style="max-height:360px"><table class="tbl small"><thead><tr><th>年月</th><th class="num">評価額</th><th class="num">元本</th><th class="num">含み益</th><th class="num">入出金</th><th class="num">配当・分配</th><th>メモ</th></tr></thead>
          <tbody>${[...by[sel]].reverse().map(r => html`<tr class="click" onClick=${() => setEdit({ ...r })}><td>${r.ym.replace('-', '/')}</td><td class="num">${man1(r.value)}</td><td class="num">${r.cost != null ? man1(r.cost) : ''}</td><td class=${cls('num', n(r.value) < n(r.cost) && 'neg')}>${r.cost != null ? man1(n(r.value) - n(r.cost), { sign: true }) : ''}</td><td class="num">${r.flow ? man1(r.flow, { sign: true }) : ''}</td><td class="num">${r.income ? man1(r.income) : ''}</td><td class="muted small">${r.note}</td></tr>`)}</tbody></table></div></details>`}
    <//>`}
    ${edit && html`<${EditModal} row=${edit} onClose=${() => setEdit(null)} />`}
    ${rec && html`<${RecordModal} s=${s} by=${by} onClose=${() => setRec(false)} />`}`
}

function EditModal({ row, onClose }) {
  const [v, setV] = useState({ value: row.value ?? '', cost: row.cost ?? '', flow: row.flow ?? '', income: row.income ?? '', note: row.note || '' })
  const num = x => (x === '' || x == null ? null : Number(x))
  const save = () => { api.update('ld_asset_book', row.id, { value: num(v.value), cost: num(v.cost), flow: num(v.flow), income: num(v.income), note: v.note }); onClose() }
  const f = (k, label) => html`<div class="field"><label>${label}</label><div class="inp-u"><input type="number" step="0.1" value=${v[k]} onInput=${e => setV({ ...v, [k]: e.target.value })} /><span>万円</span></div></div>`
  return html`<${Modal} title=${`${BOOK[row.bucket].label}・${ymLabel(row.ym)}`} onClose=${onClose} footer=${html`<button class="btn ghost small" onClick=${() => { if (confirm('この月の記録を消しますか？')) { api.remove('ld_asset_book', row.id); onClose() } }}>消す</button><span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <div class="form">${f('value', '月末の評価額')}${f('cost', '元本（投資した額の累計）')}${f('flow', 'その月の入出金（拠出は＋、売却・受取は−）')}${f('income', 'その月の配当・分配金')}
      <div class="field full"><label>メモ</label><input value=${v.note} onInput=${e => setV({ ...v, note: e.target.value })} /></div></div>
  <//>`
}

// 今月を記録：評価額はバランスシートの残高から、元本は前の記録の元本 ＋ 今月の拠出（資産の月次・持株会の記録から）
function RecordModal({ s, by, onClose }) {
  const cur = thisYm()
  const [ym, setYm] = useState(cur)
  const vals = bookValuesFromBalances(s, [ym])[0]
  const flowOf = k => {
    if (k === 'cash') return null
    if (k === 'espp') { const e = (s.ld_espp_months || []).find(r => r.ym.slice(0, 7) === ym); if (e) return n(e.contrib) + n(e.bonus) + n(e.incentive) }
    const line = k === 'invest' ? 'invest' : k
    const r = (s.ld_asset_months || []).find(x => x.ym.slice(0, 7) === ym && x.bucket === line)
    return r ? n(r.contrib ?? r.plan_contrib) + n(r.bonus ?? r.plan_bonus) + n(r.incentive) : null
  }
  const init = () => Object.fromEntries(Object.keys(BOOK).map(k => {
    const prev = [...by[k]].reverse().find(r => r.ym < ym), same = by[k].find(r => r.ym === ym)
    const flow = same?.flow ?? flowOf(k)
    const value = same?.value ?? (vals[k] != null ? round(vals[k], 1) : '')
    const cost = same?.cost ?? (k === 'cash' ? value : prev?.cost != null ? round(n(prev.cost) + n(flow), 1) : '')
    return [k, { value, cost, flow: flow ?? '', on: value !== '' && value != null }]
  }))
  const [v, setV] = useState(init)
  const [lastYm, setLastYm] = useState(ym)
  if (lastYm !== ym) { setLastYm(ym); setV(init()) }
  const save = () => {
    const num = x => (x === '' || x == null ? null : Number(x))
    const rows = Object.entries(v).filter(([, x]) => x.on && x.value !== '').map(([k, x]) => ({ ym: `${ym}-01`, bucket: k, value: num(x.value), cost: num(x.cost), flow: num(x.flow), source: 'manual' }))
    if (rows.length) api.upsert('ld_asset_book', rows, 'user_id,ym,bucket')
    onClose()
  }
  const up = (k, patch) => setV({ ...v, [k]: { ...v[k], ...patch } })
  return html`<${Modal} title="資産の区分を記録（万円）" wide onClose=${onClose} footer=${html`<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>記録する</button>`}>
    <div class="field"><label>年月</label><input type="month" value=${ym} onInput=${e => e.target.value && setYm(e.target.value)} /></div>
    <p class="hint">評価額はバランスシートのその月末の残高から、元本は前の記録の元本に今月の拠出を足して入れてあります。証券会社の「取得額」があれば元本をそれに直してください。</p>
    <table class="tbl small edit"><thead><tr><th></th><th>区分</th><th class="num">評価額</th><th class="num">元本</th><th class="num">今月の入出金</th><th class="num">含み益</th></tr></thead>
      <tbody>${Object.entries(BOOK).map(([k, b]) => { const x = v[k]; return html`<tr class=${x.on ? '' : 'dim'}>
        <td><input type="checkbox" checked=${x.on} onChange=${e => up(k, { on: e.target.checked })} /></td><td><i class="sw" style=${{ background: b.color }}></i>${b.label}</td>
        <td><input class="cell-in num" type="number" step="0.1" value=${x.value} onInput=${e => up(k, { value: e.target.value, on: true })} /></td>
        <td><input class="cell-in num" type="number" step="0.1" value=${x.cost} onInput=${e => up(k, { cost: e.target.value })} /></td>
        <td><input class="cell-in num" type="number" step="0.1" value=${x.flow} onInput=${e => up(k, { flow: e.target.value })} /></td>
        <td class="num">${x.value !== '' && x.cost !== '' ? man1(Number(x.value) - Number(x.cost), { sign: true }) : ''}</td></tr>` })}</tbody></table>
  <//>`
}
