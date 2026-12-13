// お金・将来の見通し：これから24か月の月ごとのCFと、見落としがちなCFの一覧
import { html, useState, useMemo, man, cls } from '../lib.js'
import { Card, Tabs, useLocal } from '../ui.js'
import { Columns, manTick } from '../charts.js'
import { monthlyCF, MCOLS } from '../monthly.js'
import { CHECKLIST, checkCfg } from '../flows-plus.js'
import { savePlan } from './money-income.js'

const M = v => (v && Math.abs(v) >= 0.05 ? (Math.round(v * 10) / 10).toLocaleString('ja-JP', { maximumFractionDigits: 1 }) : '')
const thisYm = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

export function MonthlyCF({ r, plan }) {
  const [n, setN] = useLocal('fut.mcf.n', '24')
  const [open, setOpen] = useState(null)
  const months = useMemo(() => monthlyCF(plan, r.ctx, r.det.rows, r.loans, thisYm(), Number(n)), [plan, r, n])
  const low = months.reduce((a, m) => (m.cum < a.cum ? m : a), months[0] || { cum: 0 })
  const minus = months.filter(m => m.cash < 0)
  const SV = [['invest', '投信へ'], ['espp', '持株会へ'], ['dc', 'DC へ（自分）']]
  const sv = SV.filter(([k]) => months.some(m => m.save[k]))
  const nIn = MCOLS.filter(c => c.g === 'in').length, nOut = MCOLS.filter(c => c.g === 'out').length
  return html`<${Card} title="これからの月ごとのCF" sub=${`万円。行を押すと内訳。給与は額面（賞与の月を含む）で、税・社保に社会保険料・源泉の所得税・住民税（6月から前の年の所得の分に切り替わる）。児童手当・018サポートは入金の月、住宅ローンは返済予定表、固定資産税は住宅関連費で決めた月、ふるさと納税は${plan.tax?.furusatoMonth || 12}月、年払いの保険は払う月。生活費・ゆとり費などは年額÷12。積立・掛金は「前提」の区分ごとの前提から（持株会の賞与拠出は6・12月）`}
    right=${html`<${Tabs} small tabs=${[['12', '12か月'], ['24', '24か月'], ['36', '36か月']]} value=${n} onChange=${setN} />`} pad=${false}>
    <div style="padding:0 16px">
      <p class="small">${minus.length ? html`積立のあとで現預金が減る月：<b>${minus.map(m => `${m.ym.slice(2, 4)}/${Number(m.ym.slice(5))}`).slice(0, 14).join('・')}</b>${minus.length > 14 ? ' ほか' : ''}。` : '積立のあとでも現預金が減る月はありません。'}
        ${low && low.cum < 0 ? html` 現預金がいちばん減るのは <b>${low.ym.replace('-', '/')}</b>（いまから ${man(low.cum, { sign: true })}）。` : ''}</p>
      <${Columns} height=${150} data=${months.map(m => ({ x: m.ym, label: `${Number(m.ym.slice(5))}`, value: m.cash, m }))} yFmt=${manTick} color="var(--pos, #1baf7a)" negColor="var(--s8)"
        tipFmt=${q => html`<b>${q.m.ym.replace('-', '/')}</b><div>収入 ${man(q.m.in)}・支出 ${man(q.m.out)}・収支 ${man(q.m.net, { sign: true })}</div><div>積立 ${man(q.m.saveAll)} → 現預金 <b>${man(q.m.cash, { sign: true })}</b>（累計 ${man(q.m.cum, { sign: true })}）</div>`} />
    </div>
    <div class="tbl-wrap" style="max-height:560px"><table class="tbl cf small fut">
      <thead><tr><th rowspan="2">年月</th><th class="grp" colspan=${nIn}>収入</th><th class="grp" colspan=${nOut}>支出</th><th rowspan="2" class="num">収支</th>${sv.length ? html`<th class="grp" colspan=${sv.length}>積立・掛金</th>` : ''}<th rowspan="2" class="num">現預金の<br />増減</th><th rowspan="2" class="num">累計</th></tr>
        <tr>${MCOLS.map(c => html`<th class="num">${c.l}</th>`)}${sv.map(([, l]) => html`<th class="num">${l}</th>`)}</tr></thead>
      <tbody>${months.map(m => html`<tr class=${cls('click', m.ym.endsWith('-01') && 'b')} onClick=${() => setOpen(open === m.ym ? null : m.ym)}>
          <td class="nowrap">${m.ym.replace('-', '/')}</td>${MCOLS.map(c => html`<td class="num">${M(m.c[c.k])}</td>`)}
          <td class=${cls('num b', m.net < 0 && 'neg')}>${m.net >= 0 ? '+' : ''}${M(m.net) || '0'}</td>
          ${sv.map(([k]) => html`<td class="num muted">${M(m.save[k])}</td>`)}
          <td class=${cls('num b', m.cash < 0 && 'neg')}>${m.cash >= 0 ? '+' : ''}${M(m.cash) || '0'}</td><td class=${cls('num', m.cum < 0 && 'neg')}>${M(m.cum)}</td></tr>
        ${open === m.ym && html`<tr class="detail"><td colspan=${MCOLS.length + sv.length + 4}><div class="cf-items">${[...m.items].sort((a, b) => (a.k === 'in' ? 0 : 1) - (b.k === 'in' ? 0 : 1) || b.v - a.v).map(i => html`<span class=${'it-' + (i.k === 'in' ? 'in' : 'out')}>${i.k === 'in' || i.v < 0 ? '＋' : '−'} ${i.name} ${man(Math.abs(i.v))}</span>`)}</div></td></tr>`}`)}</tbody>
    </table></div>
  <//>`
}

/* 見落としがちなCF：入れる・入れない・金額・時期。保存すると将来の見通しの流れに入る */
export function Checklist({ sim, plan }) {
  const [cl, setCl] = useState(() => JSON.parse(JSON.stringify(plan.checklist || {})))
  const [dirty, setDirty] = useState(false)
  const up = (id, k, v) => { setCl(o => ({ ...o, [id]: { ...(o[id] || {}), [k]: v } })); setDirty(true) }
  const view = { ...plan, checklist: cl }
  const num = (c, k, unit, w = 60, ph) => html`<span class="inp-u sm"><input type="number" placeholder=${ph ?? ''} style=${{ width: `${w}px` }} value=${c[k] ?? ''} onInput=${e => up(c.id, k, e.target.value === '' ? null : Number(e.target.value))} /><span>${unit}</span></span>`
  const save = () => { savePlan(sim, p => { p.checklist = cl }); setDirty(false) }
  const auto = id => ({ partnerNenkin: '本人が退職したあと、パートナーが60歳になるまで自動で計算' }[id])
  return html`<${Card} title="見落としがちなCF" sub="入れたものは、上の図・確率・明細と月ごとのCFに入ります（金額は今の価値。インフレで増やします）。年齢は本人の年齢、空欄なら今から最後まで"
    right=${html`<button class="btn small" disabled=${!dirty} onClick=${save}>保存</button>`}>
    <div class="tbl-wrap"><table class="tbl small">
      <thead><tr><th>入れる</th><th>項目</th><th class="num">金額（1回）</th><th>何年ごと</th><th>何歳から</th><th>何歳まで</th><th>月</th><th>目安・メモ</th></tr></thead>
      <tbody>${CHECKLIST.map(c0 => { const c = checkCfg(view, c0); return html`<tr class=${cls(!c.on && 'muted')}>
        <td><input type="checkbox" checked=${c.on} onChange=${e => up(c.id, 'on', e.target.checked)} /></td>
        <td>${c.name}${c.kind === 'in' ? html` <span class="pill small">収入</span>` : ''}</td>
        ${c.kind === 'auto' ? html`<td colspan="5" class="muted small">${auto(c.id)}</td>` : html`
          <td class="num">${num(c, 'amount', '万')}</td>
          <td>${num(c, 'every', '年', 44)}</td>
          <td>${num(c, 'from', '歳', 44, c.fromAbs ?? c.fromRel ?? c.atAbs)}</td>
          <td>${num(c, 'to', '歳', 44, c.toRel ?? c.atAbs)}</td>
          <td>${c.months ? html`<span class="small muted">${c.months.join('・')}月</span>` : num(c, 'month', '月', 40)}</td>`}
        <td class="small muted" style="white-space:normal;min-width:220px">${c.note}</td></tr>` })}</tbody>
    </table></div>
    <p class="hint">「何年ごと」が 0 なら一度だけ（何歳からの年）。子どもの結婚・住まいの援助は、子どもごとに30歳の年に入ります。</p>
  <//>`
}
