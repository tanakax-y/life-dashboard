// お金：持株会（拠出・奨励金・株数・平均取得単価・時価・配当・税・再投資）。月ごとの記録は ld_espp_months（金額は万円、株価は円）
import { html, useState, useMemo, cls, round } from '../lib.js'
import { api } from '../store.js'
import { Card, Stat, Tabs, Modal, Empty, useLocal } from '../ui.js'
import { LineChart, Columns, manTick } from '../charts.js'
import { man1, ymAdd, ymLabel, thisYm, ymEnd } from '../fin.js'

const n = v => (v == null || v === '' ? 0 : Number(v))
const ymTs = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).getTime()
const yen = v => (v == null || v === '' || isNaN(v) ? '—' : `${Math.round(v).toLocaleString('ja-JP')}円`)
export const ESPP_TAX = 20.315

// 月ごとの行に累計を足す（古い順）
export function useEspp(s) {
  return useMemo(() => {
    const rows = [...(s.ld_espp_months || [])].map(r => ({ ...r, ym: r.ym.slice(0, 7) })).sort((a, b) => (a.ym < b.ym ? -1 : 1))
    let own = 0, inc = 0, reinv = 0, div = 0, tax = 0
    return rows.map(r => {
      own += n(r.contrib) + n(r.bonus); inc += n(r.incentive); reinv += n(r.div_reinvest); div += n(r.div_gross); tax += n(r.div_tax)
      const shares = r.shares_total != null ? n(r.shares_total) : null
      const value = r.value != null ? n(r.value) : shares != null && r.price != null ? shares * n(r.price) / 10000 : null
      const cost = r.avg_cost != null && shares != null ? n(r.avg_cost) * shares / 10000 : own + inc + reinv
      return { ...r, value, shares, cumOwn: own, cumInc: inc, cumReinv: reinv, cumDiv: div, cumTax: tax, cost, gain: value != null ? value - cost : null }
    })
  }, [s.ld_espp_months])
}

export function Espp({ s }) {
  const rows = useEspp(s)
  const [range, setRange] = useLocal('espp.range', '5y')
  const [chart, setChart] = useLocal('espp.chart', 'value')
  const [edit, setEdit] = useState(null)
  const cur = thisYm()
  if (!rows.length) return html`<${Empty} icon="🏢" title="持株会" text="毎月の拠出・賞与の拠出・奨励金・買い付けた株数・月末の株価・配当を記録します。Excel の取り込みか「今月を記録」から始められます。"
    action=${html`<button class="btn" onClick=${() => setEdit({ ym: cur })}>今月を記録</button>`} />
    ${edit && html`<${EsppModal} rows=${rows} s=${s} init=${edit} onClose=${() => setEdit(null)} />`}`
  const last = rows[rows.length - 1]
  const lastV = [...rows].reverse().find(r => r.value != null)
  const y12 = rows.filter(r => r.ym > ymAdd(last.ym, -12))
  const div12 = y12.reduce((x, r) => x + n(r.div_gross), 0), divNet12 = y12.reduce((x, r) => x + n(r.div_gross) - n(r.div_tax), 0)
  const own12 = y12.reduce((x, r) => x + n(r.contrib) + n(r.bonus), 0), inc12 = y12.reduce((x, r) => x + n(r.incentive), 0)
  const from = range === 'all' ? '0000-00' : ymAdd(cur, range === '1y' ? -12 : range === '3y' ? -36 : range === '5y' ? -60 : -120)
  const view = rows.filter(r => r.ym >= from)
  const byYear = {}; for (const r of rows) { const y = r.ym.slice(0, 4); const o = (byYear[y] ||= { gross: 0, net: 0 }); o.gross += n(r.div_gross); o.net += n(r.div_gross) - n(r.div_tax) }
  const years = Object.entries(byYear).filter(([, o]) => o.gross).slice(-12)
  return html`
    <div class="stats">
      <${Stat} label=${`時価（${ymLabel(lastV?.ym || last.ym)}末）`} value=${man1(lastV?.value)} sub=${lastV?.price ? `株価 ${yen(lastV.price)}` : ''} />
      <${Stat} label="取得額（元本）" value=${man1(lastV?.cost)} sub=${`自分の拠出 ${man1(last.cumOwn)}・奨励金 ${man1(last.cumInc)}・配当の再投資 ${man1(last.cumReinv)}`} />
      <${Stat} label="含み益" value=${man1(lastV?.gain, { sign: true })} good=${lastV?.gain != null ? lastV.gain >= 0 : null} delta=${lastV?.cost ? `${round((lastV.gain / lastV.cost) * 100, 1)}%` : null} sub="時価 − 取得額" />
      <${Stat} label="持株数" value=${last.shares != null ? `${Math.round(last.shares).toLocaleString()}株` : '—'} sub=${last.avg_cost ? `平均取得単価 ${yen(last.avg_cost)}` : ''} />
      <${Stat} label="配当（直近12か月）" value=${man1(div12)} sub=${`税引後 ${man1(divNet12)}${lastV?.value ? `・利回り ${round(div12 / lastV.value * 100, 2)}%` : ''}`} />
      <${Stat} label="拠出（直近12か月）" value=${man1(own12)} sub=${`奨励金 ${man1(inc12)}${own12 ? `（${round(inc12 / own12 * 100, 1)}%）` : ''}`} />
    </div>
    <div class="grid g-2-1">
      <${Card} title="持株会の推移" right=${html`<${Tabs} small tabs=${[['value', '時価と取得額'], ['shares', '株数'], ['price', '株価']]} value=${chart} onChange=${setChart} /><${Tabs} small tabs=${[['3y', '3年'], ['5y', '5年'], ['10y', '10年'], ['all', 'すべて']]} value=${range} onChange=${setRange} />`}>
        <${LineChart} height=${260} xFmt=${v => { const d = new Date(v); return `${d.getFullYear() % 100}/${d.getMonth() + 1}` }} yFmt=${chart === 'value' ? manTick : v => Math.round(v).toLocaleString()} yZero=${chart !== 'price'}
          areas=${chart === 'value' ? [{ name: '含み益', color: 'var(--s4)', opacity: 0.15, points: view.filter(r => r.value != null).map(r => ({ x: ymTs(r.ym), lo: Math.min(r.cost, r.value), hi: Math.max(r.cost, r.value) })) }] : []}
          series=${chart === 'value' ? [{ name: '時価', color: 'var(--s4)', points: view.filter(r => r.value != null).map(r => ({ x: ymTs(r.ym), y: r.value })) }, { name: '取得額', color: 'var(--text3)', dash: '5 4', points: view.map(r => ({ x: ymTs(r.ym), y: r.cost })) }, { name: '自分の拠出の累計', color: 'var(--s2)', dash: '2 3', points: view.map(r => ({ x: ymTs(r.ym), y: r.cumOwn })) }]
            : chart === 'shares' ? [{ name: '持株数', color: 'var(--s4)', points: view.filter(r => r.shares != null).map(r => ({ x: ymTs(r.ym), y: r.shares })) }]
            : [{ name: '株価（円）', color: 'var(--s4)', points: view.filter(r => r.price != null).map(r => ({ x: ymTs(r.ym), y: n(r.price) })) }, { name: '平均取得単価', color: 'var(--text3)', dash: '5 4', points: view.filter(r => r.avg_cost != null).map(r => ({ x: ymTs(r.ym), y: n(r.avg_cost) })) }]}
          tipFmt=${x => { const r = view.find(q => ymTs(q.ym) === x); return r && html`<b>${ymLabel(r.ym)}</b><div>時価 ${man1(r.value)}</div><div>取得額 ${man1(r.cost)}</div><div>株数 ${r.shares != null ? Math.round(r.shares).toLocaleString() : '—'}株・株価 ${yen(r.price)}</div>` }} />
      <//>
      <${Card} title="年ごとの配当" sub="税引前（万円）">
        <${Columns} height=${260} data=${years.map(([y, o]) => ({ x: Number(y), label: y.slice(2), value: o.gross, o }))} yFmt=${v => round(v, 1)} color="var(--s4)" tipFmt=${d => html`<b>${d.x}年</b><div>税引前 ${man1(d.o.gross)}</div><div>税引後 ${man1(d.o.net)}</div>`} />
      <//>
    </div>
    <${Card} title="月ごとの記録" sub="新しい月が上。行を押すと直せます（金額は万円）" pad=${false} right=${html`<button class="btn small" onClick=${() => setEdit({ ym: rows.some(r => r.ym === cur) ? ymAdd(cur, 1) : cur })}>今月を記録</button>`}>
      <div class="tbl-wrap" style="max-height:520px"><table class="tbl small cf">
        <thead><tr><th class="sticky-c">年月</th><th class="num">拠出</th><th class="num">賞与</th><th class="num">奨励金</th><th class="num">買付株数</th><th class="num">持株数</th><th class="num">平均取得単価</th><th class="num">株価</th><th class="num">時価</th><th class="num">取得額</th><th class="num">含み益</th><th class="num">配当</th><th class="num">税</th><th class="num">再投資</th><th>メモ</th></tr></thead>
        <tbody>${[...rows].reverse().map(r => html`<tr class=${cls('click', r.ym === cur && 'now')} onClick=${() => setEdit(r)}>
          <td class="sticky-c nowrap">${r.ym.replace('-', '/')}</td><td class="num">${r.contrib ?? ''}</td><td class="num">${r.bonus ?? ''}</td><td class="num">${r.incentive ?? ''}</td>
          <td class="num">${r.shares_bought != null ? round(r.shares_bought, 2) : ''}</td><td class="num">${r.shares != null ? Math.round(r.shares).toLocaleString() : ''}</td>
          <td class="num">${r.avg_cost != null ? Math.round(r.avg_cost).toLocaleString() : ''}</td><td class="num">${r.price != null ? Math.round(r.price).toLocaleString() : ''}</td>
          <td class="num b">${r.value != null ? round(r.value, 1) : ''}</td><td class="num muted">${round(r.cost, 1)}</td><td class=${cls('num', r.gain < 0 && 'neg')}>${r.gain != null ? round(r.gain, 1) : ''}</td>
          <td class="num">${r.div_gross ?? ''}</td><td class="num muted">${r.div_tax ?? ''}</td><td class="num">${r.div_reinvest ?? ''}</td><td class="muted small">${r.note}</td></tr>`)}</tbody>
      </table></div>
    <//>
    ${edit && html`<${EsppModal} rows=${rows} s=${s} init=${edit} onClose=${() => setEdit(null)} />`}`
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
    price: pick('price', prev?.price), div_gross: pick('div_gross'), div_tax: pick('div_tax'), div_reinvest: pick('div_reinvest'),
    shares_bought: pick('shares_bought'), shares_total: pick('shares_total'), avg_cost: pick('avg_cost'), value: pick('value'), note: pick('note', ''),
  }))
  const [syncBs, setSyncBs] = useState(!ex)
  const up = patch => setV(o => ({ ...o, ...patch }))
  // 自動の計算（空欄のときに使う値）
  const invest = n(v.contrib) + n(v.bonus) + n(v.incentive) + n(v.div_reinvest)
  const autoBought = n(v.price) > 0 ? invest * 10000 / n(v.price) : null
  const bought = v.shares_bought !== '' ? n(v.shares_bought) : autoBought
  const total = v.shares_total !== '' ? n(v.shares_total) : prev?.shares != null && bought != null ? prev.shares + bought : null
  const avg = v.avg_cost !== '' ? n(v.avg_cost) : total ? ((prev?.avg_cost != null && prev?.shares != null ? n(prev.avg_cost) * prev.shares : 0) + invest * 10000) / total : null
  const value = v.value !== '' ? n(v.value) : total != null && n(v.price) ? total * n(v.price) / 10000 : null
  const autoTax = v.div_gross !== '' ? round(n(v.div_gross) * ESPP_TAX / 100, 2) : null
  const espAcc = s.ld_accounts.find(a => !a.archived && /持株/.test(a.name))
  const save = () => {
    const num = x => (x === '' || x == null ? null : Number(x))
    const row = { ym: `${ym}-01`, contrib: num(v.contrib), bonus: num(v.bonus), incentive: num(v.incentive), price: num(v.price), div_gross: num(v.div_gross), div_tax: v.div_tax !== '' ? num(v.div_tax) : autoTax, div_reinvest: num(v.div_reinvest),
      shares_bought: bought != null ? round(bought, 3) : null, shares_total: total != null ? round(total, 3) : null, avg_cost: avg != null ? Math.round(avg) : null, value: value != null ? round(value, 2) : null, note: v.note || '', source: ex?.source || 'manual' }
    if (ex) api.update('ld_espp_months', ex.id, row); else api.upsert('ld_espp_months', [row], 'user_id,ym')
    if (syncBs && espAcc && value != null) api.upsertBalances([{ account_id: espAcc.id, as_of: ymEnd(ym), amount: round(value, 1) }])
    onClose()
  }
  const f = (k, label, unit = '万円', ph) => html`<div class="field"><label>${label}</label><div class="inp-u"><input type="number" step="any" value=${v[k]} placeholder=${ph ?? ''} onInput=${e => up({ [k]: e.target.value })} /><span>${unit}</span></div></div>`
  return html`<${Modal} title=${ex ? `持株会・${ymLabel(ym)}` : '持株会を記録'} wide onClose=${onClose} footer=${html`${ex && html`<button class="btn ghost small" onClick=${() => { if (confirm('この月の記録を消しますか？')) { api.remove('ld_espp_months', ex.id); onClose() } }}>消す</button>`}<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <div class="form">
      <div class="field"><label>年月</label><input type="month" value=${ym} disabled=${!!ex} onInput=${e => e.target.value && setYm(e.target.value)} /></div>
      ${f('price', '月末の株価', '円')}
      ${f('contrib', '月々の拠出')}${f('bonus', '賞与の拠出')}${f('incentive', '奨励金', '万円', prev ? `前月の割合 ${round(rate * 100, 1)}%` : '')}
      ${f('div_gross', '配当（税引前）')}${f('div_tax', '配当の税', '万円', autoTax != null ? `空欄なら ${autoTax}（${ESPP_TAX}%）` : '')}${f('div_reinvest', '配当のうち再投資した額')}
      ${f('shares_bought', '買い付けた株数', '株', autoBought != null ? `空欄なら ${round(autoBought, 3)}` : '')}${f('shares_total', '月末の持株数', '株', total != null ? `空欄なら ${round(total, 3)}` : '')}
      ${f('avg_cost', '平均取得単価', '円', avg != null ? `空欄なら ${Math.round(avg).toLocaleString()}` : '')}${f('value', '月末の時価', '万円', value != null ? `空欄なら ${round(value, 1)}` : '')}
      <div class="field full"><label>メモ</label><input value=${v.note} onInput=${e => up({ note: e.target.value })} /></div>
      ${espAcc && html`<label class="check full"><input type="checkbox" checked=${syncBs} onChange=${e => setSyncBs(e.target.checked)} /> バランスシートの「${espAcc.name}」にも月末の時価を記録する</label>`}
    </div>
    <p class="hint">空欄の買付株数・持株数・平均取得単価・時価は、前の月の記録と今月の拠出・株価から計算します。持株会の報告書の数字があれば、その数字を入れてください。</p>
  <//>`
}
