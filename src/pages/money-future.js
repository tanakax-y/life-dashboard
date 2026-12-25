// お金：将来の見通し（キャッシュフロー＋シミュレーション）。区分ごとの資産・住宅ローン・もしもの出来事を一つの画面で
import { html, useState, useMemo, man, pct, round, uuid, cls, ageAt, keyToDate, birthdayIssue } from '../lib.js'
import { Ref, ChangeAt } from './money-ref.js'
import { api } from '../store.js'
import { Card, Stat, Tabs, Empty, useLocal, go } from '../ui.js'
import { LineChart, Columns, BalanceBars, Legend, manTick } from '../charts.js'
import { WHATIF_TYPES, BUCKET_LABEL, BUCKET_KEYS, defaultBuckets, schoolStage, runBuckets, whatifMarket } from '../sim.js'
import { computeSim } from '../derived.js'
import { stripLinked } from '../policies.js'
import { scenarioList } from '../loan.js'
import { useBook, twr } from './money-book.js'
import { Impact } from './money-impact.js'
import { ReserveCard, PriceIndex } from './money-reserve.js'
import { retirementAt } from '../pension.js'
import { salaryEndYm } from '../income.js'
import { W } from './money-income.js'
import { MonthlyCF, Checklist } from './money-monthly.js'
import { CF_COLS, cfCol, ItemsByCol, Assumptions, otherNames, expandCols, subValue, colHead } from '../cf-src.js'

const ageFmt = v => `${v}歳`
const BCOLOR = { cash: '#7fb0e6', fx: 'var(--s2)', invest: 'var(--s1)', espp: 'var(--s4)', dc: 'var(--s7)' }
const M = v => (v && Math.abs(v) >= 0.5 ? man(v, { unit: false }) : '')
const Ms = v => (v && Math.abs(v) >= 0.5 ? man(v, { unit: false, sign: true }) : '')

export function Future({ s, sim }) {
  const base = sim.plan
  const ra0 = s.profile.retire_age || 65
  const [w, setW] = useState({ retire: ra0, living: 0, ret: base.returnMean, vol: base.returnVol, infl: base.inflation, raise: 0 })
  const [wi, setWi] = useState(() => JSON.parse(JSON.stringify(base.whatifs || [])))
  const loans = (s.ld_loans || []).filter(l => !l.archived)
  const [loanSc, setLoanSc] = useState('')
  const [real, setReal] = useLocal('cf.real', false)
  const [notes, setNotes] = useLocal('fut.notes', true)
  const wiChanged = JSON.stringify(wi) !== JSON.stringify(base.whatifs || [])
  const changed = w.retire !== ra0 || w.living !== 0 || w.ret !== base.returnMean || w.vol !== base.returnVol || w.infl !== base.inflation || w.raise !== 0 || wiChanged
  const plan = useMemo(() => {
    const p = JSON.parse(JSON.stringify(base))
    p.whatifs = wi
    const dRet = w.ret - base.returnMean
    p.returnMean = w.ret; p.returnVol = w.vol; p.inflation = w.infl
    // 想定の利回りのスライダーは、区分ごとの利回りにも同じ差を足す
    if (p.buckets && dRet) { for (const k of ['invest', 'dc']) if (p.buckets[k]) p.buckets[k].ret = Number(p.buckets[k].ret ?? base.returnMean) + dRet; if (p.buckets.espp) p.buckets.espp.growth = Number(p.buckets.espp.growth ?? Math.max(0, base.returnMean - 2)) + dRet }
    // 変動のスライダーも同じ：区分に変動を入れてあれば、その値に同じ差を足す（空欄の区分は前提の変動を使うので、そのまま効く）
    const dVol = w.vol - base.returnVol
    if (p.buckets && dVol) for (const k of ['invest', 'espp', 'dc']) if (p.buckets[k]?.vol != null) p.buckets[k].vol = Math.max(0, Number(p.buckets[k].vol) + dVol)
    const d = w.retire - ra0
    for (const i of p.incomes) { if (i.type === 'work' && i.to >= ra0 - 1) i.to = i.to + d; if (i.type === 'work' && i.who === 'self') i.growth = (Number(i.growth) || 0) + w.raise }
    if (p.salary && w.raise) p.salary.growth = (Number(p.salary.growth) || 0) + w.raise
    if (w.living) for (const e of p.expenses) if (e.type === 'living' || e.type === 'leisure') { e.amount = Math.round(e.amount * (1 + w.living / 100) * 10) / 10; if (e.book) { e.auto = e.auto ?? e.amount; e.override = e.amount } }
    for (const o of p.oneoffs) if (/退職/.test(o.name)) o.age = Number(o.age) + d
    // 給与をやめる月を前提で決めているときは、同じだけずらす
    if (d && p.salary?.endYm) p.salary.endYm = `${Number(p.salary.endYm.slice(0, 4)) + d}${p.salary.endYm.slice(4)}`
    return p
  }, [w, wi, base])
  const r = useMemo(() => computeSim({ ...s, profile: { ...s.profile, retire_age: w.retire } }, plan, { loanScenario: loanSc || undefined }), [plan, loanSc, s.ld_people, s.ld_events, s.ld_trips, s.ld_accounts, s.ld_balances, s.ld_loans])
  if (!s.profile.birthday) return html`<${Empty} text="誕生日を設定すると、年齢ごとの見通しを計算できます。" action=${html`<button class="btn soft" onClick=${() => go('settings')}>設定へ</button>`} />`
  const rows = r.det.rows, d = r.det, mc = r.mc, b = mc.bands
  const c0 = colsOf(sim.det.rows[0] || { items: [] }), liv0 = (c0.living || 0) + (c0.leisure || 0)
  const adj = x => (real ? 1 / x.infl : 1)
  const atR = b.find(x => x.age === w.retire), end = b[b.length - 1]
  const savePlan = () => {
    const p = stripLinked(JSON.parse(JSON.stringify({ ...plan, sample: false })))
    if (sim.row) api.update('ld_cf_plans', sim.row.id, { params: p }); else api.add('ld_cf_plans', { name: '基本プラン', params: p, is_default: true })
    if (w.retire !== ra0) api.saveProfile({ retire_age: w.retire })
    setW({ ...w, living: 0, raise: 0 })
  }
  const Slider = ({ k, label, min, max, step, unit, fmt }) => html`<div class="range-row"><span>${label}</span><input type="range" min=${min} max=${max} step=${step} value=${w[k]} onInput=${e => setW({ ...w, [k]: Number(e.target.value) })} /><b>${fmt ? fmt(w[k]) : w[k] + unit}</b></div>`
  const loanList = loans.length ? scenarioList(loans[0]).list : []
  const curLoanSc = loanSc || loans[0]?.scenario_id || 'flat'
  return html`
    <div class="toolbar"><label class="check"><input type="checkbox" checked=${real} onChange=${e => setReal(e.target.checked)} /> いまのお金の価値に直して表示（インフレ ${plan.inflation}%/年 を割り引く）</label></div>
    <div class="stats">
      <${Stat} label=${`${w.retire}歳（リタイア）時点の金融資産（想定どおり）`} value=${d.atRetire != null ? man(d.atRetire * adj(rows.find(x => x.age === w.retire) || { infl: 1 })) : '—'} sub=${atR ? `1,000通りの中央値 ${man(atR.p50)}` : ''} />
      <${Stat} label="金融資産がいちばん少ない年" value=${d.minAge != null ? `${d.minAge}歳` : '—'} sub=${man(d.min)} />
      <${Stat} label="お金が尽きる年齢（想定どおりの場合）" value=${d.dep ? `${d.dep}歳` : '尽きない'} good=${!d.dep} sub=${d.dep ? '毎年 想定の利回りちょうどで運用できても足りなくなる（右の図のオレンジの点線）' : `毎年 想定の利回りちょうどで運用できれば ${d.endAge}歳まで持つ（右の図のオレンジの点線）`} />
      <${Stat} label=${`${end?.age}歳まで尽きない確率（運用がぶれる場合）`} value=${pct(mc.success)} good=${mc.success >= 0.85} delta=${mc.success >= 0.85 ? '安心ライン（85%）以上' : '安心ライン（85%）に届かない'}
        sub=${html`${mc.success < 1 ? `1,000通りのうち ${Math.round((1 - mc.success) * 1000)}通りは途中で尽きる${mc.failMedianAge ? `（多くは ${mc.failMedianAge}歳ごろ）` : ''}` : '1,000通りすべてで尽きない'}<br /><span class="muted" title="長期の資金計画でよく使われる目安（80〜90%）から、この画面では85%を安心ラインにしています。計算で決まる値ではなく、どこまでのぶれに備えるかの目安です">安心ライン85%は、長期の資金計画でよく使う目安（80〜90%）から決めた線</span>`} />
      <${Stat} label="出発点" value=${man(r.initial)} sub=${Object.entries(r.init).filter(([, v]) => v).map(([k, v]) => `${BUCKET_LABEL[k]} ${man(v)}`).join('・')} />
    </div>
    <div class="grid g-1-2">
      <${Card} title="もしも…" sub="動かすとすぐに、下の図と表まで再計算。保存するまで前提は変わりません"
        right=${html`<button class="btn small ghost" onClick=${() => setNotes(!notes)}>${notes ? '説明をたたむ' : '説明を出す'}</button>`}>
        <${Slider} k="retire" label="リタイア年齢" min=${50} max=${75} step=${1} unit="歳" />
        ${notes && html`<${RetireNote} s=${s} base=${base} plan=${plan} retire=${w.retire} ra0=${ra0} />`}
        <${Slider} k="living" label="生活費・ゆとり費を増減" min=${-30} max=${30} step=${5} unit="%" fmt=${v => (v > 0 ? '+' : '') + v + '%'} />
        ${notes && html`<p class="muted small range-note">${Ref('plan')}の支出の表にある生活費・ゆとり費の行を、全部まとめて同じ割合で増減します（今年は ${man(liv0)}／年${w.living ? `→ ${man(liv0 * (1 + w.living / 100))}` : ''}）。毎年の伸び率ではなく、どの年齢でも額の水準が ${w.living ? `${w.living > 0 ? '+' : ''}${w.living}%` : '±%'} になります。毎年の伸びはインフレ率のまま。年齢で額を変えたいとき（子どもの独立など）は、${Ref('plan')}の支出の表で行を分けます</p>`}
        <${Slider} k="raise" label="本人の昇給率（上乗せ）" min=${-2} max=${3} step=${0.5} unit="%" fmt=${v => (v > 0 ? '+' : '') + v + '%/年'} />
        <${Slider} k="ret" label="想定の利回り" min=${0} max=${8} step=${0.5} unit="%/年" fmt=${v => `${v}%/年${plan.buckets && v !== base.returnMean ? `（区分ごとに ${v > base.returnMean ? '+' : ''}${round(v - base.returnMean, 1)}%）` : ''}`} />
        <${Slider} k="vol" label="変動の大きさ（標準偏差）" min=${0} max=${25} step=${1} unit="%" />
        ${notes && (() => { const m = round(r.mcMean, 1), v = round(r.mcVol, 1); return html`<p class="muted small range-note">毎年の運用成績（前の年末の評価額から、その1年で何%増えるか減るか）のばらつきの大きさです。前の年の数字から ±${v}% 動くという意味ではなく、毎年の成績が平均 ${m}% を中心に散らばる幅です。いまの条件（区分を残高で重みづけ：平均 ${m}%・変動 ${v}%）では、3年に2年くらいは ${round(m - v, 1)}%〜+${round(m + v, 1)}%、20年に19年くらいは ${round(m - 2 * v, 1)}%〜+${round(m + 2 * v, 1)}% の範囲に入ります。毎年の成績は前の年と関係なく決まります（1,000通りの計算）。</p>` })()}
        <${Slider} k="infl" label="インフレ率" min=${0} max=${4} step=${0.5} unit="%/年" />
        ${loans.length > 0 && html`<div class="range-row"><span>住宅ローンの金利</span><select value=${curLoanSc} onChange=${e => setLoanSc(e.target.value)}>${loanList.map(x => html`<option value=${x.id} selected=${x.id === curLoanSc}>${x.name}</option>`)}</select><b></b></div>`}
        <div class="row-end" style="margin-top:10px">${(changed || loanSc) && html`<button class="btn ghost small" onClick=${() => { setW({ retire: ra0, living: 0, ret: base.returnMean, vol: base.returnVol, infl: base.inflation, raise: 0 }); setWi(JSON.parse(JSON.stringify(base.whatifs || []))); setLoanSc('') }}>元に戻す</button>`}<span style="flex:1"></span>
          ${loanSc && loans[0] && loanSc !== loans[0].scenario_id && html`<button class="btn small ghost" onClick=${() => { api.update('ld_loans', loans[0].id, { scenario_id: loanSc }); setLoanSc('') }}>この金利を使う</button>`}
          <button class="btn small" disabled=${!changed} onClick=${savePlan}>この条件で保存</button></div>
        ${changed && html`<${SaveList} w=${w} base=${base} ra0=${ra0} wiChanged=${wiChanged} plan=${plan} />`}
        ${!Array.isArray(plan.housing) && html`<p class="hint">住宅ローンの返済を見通しに入れるには、${Ref('plan')}の住宅関連費で「住宅ローン返済」の行を使います。</p>`}
      <//>
      <${Card} title="1,000通りの未来の金融資産" sub=${`毎年の運用成績が、想定の利回り（${round(r.mcMean, 2)}%。区分ごとの利回りを残高で重みづけ）を中心に、変動（標準偏差 ${round(r.mcVol, 1)}%）の幅でランダムに上下する1,000本の人生。収入・支出はどの人生も同じで、違うのは運用成績だけ。青い線（中央値）は1,000本を金額順に並べた真ん中、オレンジの点線（想定どおり）は毎年 想定の利回りちょうどで運用できた1本。中央値が点線より下になる理由は下の「1本の人生をのぞく」で`}>
        <${LineChart} height=${300} xFmt=${ageFmt} yFmt=${manTick} refX=${[{ x: w.retire, label: 'リタイア' }]}
          areas=${[{ name: '10〜90%の範囲', color: 'var(--s1)', opacity: 0.12, points: b.map(x => ({ x: x.age, lo: x.p10, hi: x.p90 })) }, { name: '25〜75%の範囲', color: 'var(--s1)', opacity: 0.22, points: b.map(x => ({ x: x.age, lo: x.p25, hi: x.p75 })) }]}
          series=${[{ name: '中央値', color: 'var(--s1)', points: b.map(x => ({ x: x.age, y: x.p50 })) }, { name: '想定どおり（毎年 想定の利回りちょうど）', color: 'var(--s2)', dash: '5 4', points: rows.map(x => ({ x: x.age, y: x.assets })) }]}
          tipFmt=${x => { const q = b.find(y => y.age === x); const dd = rows.find(y => y.age === x); return html`<b>${x}歳（${q.year}年）</b><div>上位10%: ${man(q.p90)}</div><div>中央値: <b>${man(q.p50)}</b></div><div>下位10%: ${man(q.p10)}</div><div class="muted">想定どおり: ${man(dd?.assets)}</div>` }} />
      <//>
    </div>
    ${(changed || loanSc) && html`<${Impact} aLabel="保存済みの前提" bLabel="いまのスライダー・もしもの出来事" a=${sim.det} b=${d} retire=${w.retire} title="動かした条件で、どこがどう変わったか" note="「この条件で保存」で「後」が前提になります" />`}
    <${PathCard} r=${r} rows=${rows} retire=${w.retire} />
    <${ReserveCard} key=${`${r.riskMean}|${r.riskVol}`} r=${r} plan=${plan} />
    <${WorthChart} rows=${rows} adj=${adj} retire=${w.retire} />
    <${MonthlyCF} r=${r} plan=${plan} />
    <${FlowTable} s=${s} r=${r} rows=${rows} adj=${adj} retire=${w.retire} plan=${plan} />
    <${Checklist} sim=${sim} plan=${base} />
    <${WhatIfEvents} s=${s} wi=${wi} setWi=${setWi} r=${r} base=${sim} />`
}

// リタイア年齢のスライダーで、何がどう変わるか
function RetireNote({ s, base, plan, retire, ra0 }) {
  const R = plan.retirement || {}
  const prof = { ...s.profile, retire_age: retire }
  const end = salaryEndYm(plan, prof)
  const leave = Math.min(Number(R.age) || 60, retire)
  const hasRet = !!R.table?.length
  const ret = hasRet ? retirementAt(R, leave) : null
  return html`<div class="muted small range-note retire-note">
    <div><b>給与</b>：${end ? `${end.replace('-', '年')}月まで` : `${retire}歳まで`}（${Ref('salary')}の額面${retire > leave && hasRet ? `。${leave}〜${retire}歳の給与も年収シートの見込みのまま` : ''}）</div>
    ${hasRet && html`<div><b>退職金</b>：${leave}歳で受け取る ${W(ret.total, 0)}万円${leave < (Number(R.age) || 60) ? html`（${Ref('payout')}の「受け取る年齢」${Number(R.age) || 60}歳より前に辞めるので、辞める年齢の額）` : html`（${Ref('payout')}の「受け取る年齢」。リタイア年齢がそれより早いときだけ、リタイア年齢で受け取る）`}</div>`}
    <div><b>公的年金</b>：働く年数が変わると厚生年金の額が変わる。受け取り始める年齢は${Ref('payout')}で選んだまま</div>
  </div>`
}
// 「この条件で保存」で、どこの何が書き換わるか
function SaveList({ w, base, ra0, wiChanged, plan }) {
  const L = []
  if (w.retire !== ra0) L.push(html`${Ref('settings')}のリタイア年齢：${ra0} → ${w.retire}歳`)
  if (w.living) L.push(html`${Ref('plan')}の支出の表：生活費・ゆとり費の行をすべて ${w.living > 0 ? '+' : ''}${w.living}%`)
  if (w.raise) L.push(html`${Ref('salary')}の昇給率：${base.salary?.growth ?? 0} → ${round((Number(base.salary?.growth) || 0) + w.raise, 1)}%/年`)
  if (w.ret !== base.returnMean) L.push(html`${Ref('plan')}の想定の利回り：${base.returnMean} → ${w.ret}%${base.buckets ? '（区分ごとの利回りにも同じ差）' : ''}`)
  if (w.vol !== base.returnVol) L.push(html`${Ref('plan')}の変動：${base.returnVol} → ${w.vol}%`)
  if (w.infl !== base.inflation) L.push(html`${Ref('plan')}のインフレ率：${base.inflation} → ${w.infl}%`)
  if (wiChanged) L.push(html`もしもの出来事（このページの下）`)
  return html`<div class="save-list small"><b>保存すると書き換わるもの</b><ul>${L.map(x => html`<li>${x}</li>`)}</ul><span class="muted">保存すると、スライダーは0（前提どおり）に戻ります</span></div>`
}

/* 1,000通りから1本を取り出して、年ごとの運用成績・収支・資産の内訳を見る。
   1,000通りの計算はひとつの財布で順位をつけ、選んだ1本の「その年の上振れ・下振れ」を区分ごとの利回りに足して、区分ごと（現預金・証券・持株会・DC）にもう一度組み立てる。
   想定どおり（点線）は、上の「想定どおりの場合（区分ごと）」と同じ計算 */
const REP = [['p10', '下位10%'], ['p25', '下位25%'], ['p50', '中央値'], ['p75', '上位25%'], ['p90', '上位10%']]
const IN_COLOR = { salary: 'var(--s1)', pension: 'var(--s7)', benefit: 'var(--s3)', lump: 'var(--s4)', inOther: '#9cc3ea', divCash: '#7ad1b0', company: '#b4a7f0' }
const OUT_COLOR = { tax: '#9aa0a6', housing: '#c0846a', living: '#e8a58c', leisure: '#f3cdb3', insurance: '#b9a3d6', edu: '#86b9c9', outOther: '#d4d4d4' }
// お金の出入りの棒（収入と運用益を上、支出と運用損を下）。list の各行は { c: colsOf, gain, cf, assets, age, year }、f は表示の倍率（いまの価値に直すとき）
function cfChartOf(list, title, f = () => 1) {
  const ins = CF_COLS.filter(x => x.g === 'in').map(x => ({ key: x.k, label: x.l, color: IN_COLOR[x.k] })).concat([{ key: 'divCash', label: '配当（受取）', color: IN_COLOR.divCash }, { key: 'company', label: '会社から（DC 掛金・奨励金）', color: IN_COLOR.company }, { key: 'gainUp', label: '運用益', color: 'var(--s6)' }])
  const outs = CF_COLS.filter(x => x.g === 'out').map(x => ({ key: x.k, label: x.l, color: OUT_COLOR[x.k], neg: true })).concat([{ key: 'gainDown', label: '運用の損', color: 'var(--s8)', neg: true }])
  const keys = [...ins, ...outs].filter(q => list.some(x => (q.key === 'gainUp' ? x.gain : q.key === 'gainDown' ? -x.gain : x.c[q.key]) > 0.5))
  const rows = list.map(x => ({ label: `${x.age}`, title: title(x), values: Object.fromEntries(Object.entries({ ...x.c, gainUp: Math.max(0, x.gain), gainDown: Math.max(0, -x.gain) }).map(([k, v]) => [k, v * f(x)])) }))
  const lines = [{ label: '収支（収入 − 支出）', color: 'var(--text)', marker: 'dot', values: list.map(x => x.cf * f(x)) }, { label: '金融資産の増減（収支 ＋ 運用益）', color: 'var(--s1)', marker: 'x', values: list.map((x, i) => (i ? (x.assets - list[i - 1].assets) * f(x) : null)) }]
  return { keys, rows, lines }
}
const flowOf = b => {
  const c = colsOf(b)
  const inc = CF_COLS.filter(x => x.g === 'in').reduce((s, x) => s + (c[x.k] || 0), 0) + (c.divCash || 0) + (c.company || 0)
  const out = CF_COLS.filter(x => x.g === 'out').reduce((s, x) => s + (c[x.k] || 0), 0)
  return { c, inc, out, cf: inc - out }
}
function PathCard({ r, rows, retire }) {
  const [k, setK] = useLocal('fut.rep', 'p50')
  const [view, setView] = useLocal('fut.rep.view', 'assets')
  const [tbl, setTbl] = useState(false)
  const rep = r.mc.reps?.[k]
  // 選んだ1本の運用成績で、区分ごとにもう一度
  const bk = useMemo(() => {
    if (!rep) return null
    const mk = whatifMarket(r.plan, r.flows), rb = {}
    for (const x of rep) if (x.ret != null) rb[x.t] = mk.ret[x.t] != null ? x.ret * 100 : { dev: x.ret * 100 - r.mcMean }
    return runBuckets(r.flows, r.init, r.plan, retire, mk.shocks, rb, r.ctx.loanBal || {})
  }, [rep, r, retire])
  if (!rep || !bk) return null
  const m = r.mcMean / 100, vol = r.mcVol / 100
  const list = bk.map((b, i) => {
    const e = rows[i] || {}
    return { ...b, ...flowOf(b), ret: rep[i]?.ret ?? null, start: i ? bk[i - 1].assets : null, exp: e.assets, expGain: e.gain || 0, gap: b.assets - (e.assets || 0) }
  })
  const T = list.length - 1
  const geo = T > 0 ? list.slice(1).reduce((g, x) => g * (1 + (x.ret ?? 0)), 1) ** (1 / T) - 1 : 0
  const worst = [...list.slice(1)].sort((a, b) => a.ret - b.ret).slice(0, 3)
  const atR = list.find(x => x.age === retire), last = list[list.length - 1]
  const dep = list.find(x => x.assets < 0 || x.by.cash < -0.5)
  const sold = list.filter(x => x.draw > 0.5)
  const drag = (vol * vol) / 2
  const pc = v => `${v >= 0 ? '+' : ''}${round(v * 100, 1)}%`
  const poolLast = rep[rep.length - 1]?.assets
  // 資産の内訳（区分ごとに積み上げ、ローンは下）
  const bkeys = [...BUCKET_KEYS.filter(q => list.some(x => x.by?.[q] > 0.5)).map(q => ({ key: q, label: BUCKET_LABEL[q], color: BCOLOR[q] })), ...(list.some(x => x.loanBal > 0) ? [{ key: 'loan', label: '住宅ローンの残高', color: 'var(--s8)', neg: true }] : [])]
  const brows = list.map(x => ({ label: `${x.age}`, title: `${x.year}年・${x.age}歳（運用成績 ${x.ret != null ? pc(x.ret) : '—'}）`, values: { ...Object.fromEntries(BUCKET_KEYS.map(q => [q, Math.max(0, x.by[q] || 0)])), loan: x.loanBal || 0 } }))
  const blines = [{ label: '金融資産の合計', color: 'var(--text)', marker: 'dot', values: list.map(x => x.assets) }, { label: '想定どおり（毎年 想定の利回りちょうど）', color: 'var(--s2)', marker: 'x', values: list.map(x => x.exp) }]
  // お金の出入り（収入と運用益を上、支出と運用損を下）
  const { keys: cfkeys, rows: cfrows, lines: cflines } = cfChartOf(list, x => `${x.year}年・${x.age}歳（運用成績 ${x.ret != null ? pc(x.ret) : '—'}）`)
  return html`<${Card} title="1本の人生をのぞく（1,000通りのうちの1本）" sub="最後の年の金融資産で1,000本を並べ、その順位にあたる1本。その年の運用の上振れ・下振れを区分ごとの利回りに足して、現預金・証券・持株会・DC を年ごとに組み立て直しています。収入・支出はどの人生も同じ"
    right=${html`<${Tabs} small tabs=${REP} value=${k} onChange=${setK} />`}>
    <div class="grid g-2-1">
      <div>
        <${Tabs} small tabs=${[['assets', '資産の内訳'], ['cf', 'お金の出入り'], ['ret', '運用成績'], ['price', '資産価格']]} value=${view} onChange=${setView} />
        ${view === 'price' && html`<${PriceIndex} r=${r} rep=${rep} />`}
        ${view === 'assets' && html`<${Legend} items=${[...bkeys.map(q => ({ label: q.label, color: q.color })), { label: '金融資産の合計', color: 'var(--text)', kind: 'line' }, { label: '想定どおり（毎年 想定の利回りちょうど）', color: 'var(--s2)', kind: 'line' }]} />
          <${BalanceBars} keys=${bkeys} rows=${brows} lines=${blines} height=${280} yFmt=${manTick} />`}
        ${view === 'cf' && html`<${Legend} items=${[...cfkeys.map(q => ({ label: q.label, color: q.color })), ...cflines.map(l => ({ label: l.label, color: l.color, kind: 'line' }))]} />
          <${BalanceBars} keys=${cfkeys} rows=${cfrows} lines=${cflines} height=${280} yFmt=${manTick} />
          <p class="hint">上に収入（給与は額面）と運用益、下に支出（税・社保を含む）と運用の損。積立（投信・持株会・DC へ）はお金の置き場所が変わるだけなので、ここには出ません（下の表の「取り崩し」「余りを投信へ」と、資産の内訳で見えます）。</p>`}
        ${view === 'ret' && html`<${Columns} height=${240} data=${list.slice(1).map(x => ({ x: x.age, label: `${x.age}`, value: (x.ret ?? 0) * 100, x2: x }))} yFmt=${v => `${round(v, 0)}%`} color="var(--pos, #1baf7a)" negColor="var(--s8)" refX=${[{ x: retire, label: 'リタイア' }]}
          tipFmt=${q => html`<b>${q.x}歳</b><div>運用成績 ${pc(q.x2.ret)}</div><div>運用益 ${man(q.x2.gain, { sign: true })}</div>`} />`}
      </div>
      <div class="path-why small">
        <p><b>この1本の運用成績</b>：年平均 ${pc(geo)}（想定の利回りは ${pc(m)}）</p>
        <p><b>${retire}歳</b>：${man(atR?.assets)}（想定どおりより ${man(atR?.gap, { sign: true })}）${atR ? html`<br /><span class="muted">${BUCKET_KEYS.filter(q => atR.by[q] > 0.5).map(q => `${BUCKET_LABEL[q]} ${man(atR.by[q])}`).join('・')}</span>` : ''}
          <br /><b>${last.age}歳</b>：${man(last.assets)}（${man(last.gap, { sign: true })}）${dep ? html`<br /><span class="neg">${dep.age}歳で尽きる</span>` : ''}</p>
        <p><b>悪かった年</b>：${worst.map(x => `${x.age}歳 ${pc(x.ret)}`).join('・')}</p>
        ${sold.length > 0 && html`<p><b>取り崩し</b>：${sold[0].age}歳から（${sold.length}年、合計 ${man(sold.reduce((s, x) => s + x.draw, 0))}）。現預金が足りない年に 証券 → 持株会 → DC の順で売ります</p>`}
        <p class="muted"><b>なぜ点線より下になりやすいか</b>：① 平均すると想定の利回りどおりでも、毎年上下すると複利が目減りします（−20% のあと +20% では元に戻らない）。目減りはおよそ 変動²÷2＝年 ${round(drag * 100, 2)}% です。② 取り崩しの時期に下落が来ると、安い値で売ることになり、あとで戻っても取り返せません（順番のリスク）。収入・支出はどの人生も同じなので、差はすべて運用成績の並びから生まれています。</p>
        <p class="muted">順位はひとつの財布で計算したもの（${last.age}歳 ${man(poolLast)}）。区分ごとに組み立て直すと、現預金は運用の上下を受けないので、少しずれます。</p>
      </div>
    </div>
    <div class="row-end"><button class="btn small ghost" onClick=${() => setTbl(!tbl)}>${tbl ? '年ごとの数字を閉じる' : 'この1本の年ごとの数字（お金の出入りと資産の内訳）'}</button></div>
    ${tbl && html`<div class="tbl-wrap" style="max-height:420px"><table class="tbl cf small fut"><thead>
      <tr><th colspan="3"></th><th colspan="4" class="grp">お金の出入り</th><th colspan="3" class="grp">置き場所の移動</th><th colspan=${3 + bkeys.length} class="grp">年末の資産</th></tr>
      <tr><th>年</th><th>年齢</th><th class="num">運用成績</th><th class="num">収入</th><th class="num">支出</th><th class="num">収支</th><th class="num">運用益</th><th class="num">積立</th><th class="num">余りを投信へ</th><th class="num">取り崩し</th>${bkeys.map(q => html`<th class="num">${q.label.replace('住宅ローンの残高', 'ローン残高')}</th>`)}<th class="num">金融資産</th><th class="num">想定どおり</th><th class="num">差</th></tr></thead>
      <tbody>${list.map(x => html`<tr class=${cls(x.age === retire && 'retire')}><td>${x.year}</td><td>${x.age}</td><td class=${cls('num', x.ret < 0 && 'neg')}>${x.ret != null ? pc(x.ret) : ''}</td>
        <td class="num">${M(x.inc)}</td><td class="num neg">${x.out >= 0.5 ? '−' + M(x.out) : ''}</td><td class=${cls('num b', x.cf < 0 && 'neg')}>${Ms(x.cf)}</td><td class=${cls('num', x.gain < 0 && 'neg')}>${Ms(x.gain)}</td>
        <td class="num muted">${M((x.contrib?.invest || 0) + (x.contrib?.espp || 0) + (x.contrib?.dc || 0))}</td><td class="num muted">${M(x.sweep)}</td><td class=${cls('num', x.draw > 0.5 && 'neg')}>${M(x.draw)}</td>
        ${bkeys.map(q => html`<td class=${cls('num', q.neg && 'neg')}>${q.key === 'loan' ? (x.loanBal >= 0.5 ? '−' + M(x.loanBal) : '') : M(x.by[q.key])}</td>`)}<td class="num b">${M(x.assets)}</td><td class="num muted">${M(x.exp)}</td><td class=${cls('num', x.gap < 0 && 'neg')}>${Ms(x.gap)}</td></tr>`)}</tbody></table></div>
      <p class="hint">収入には、会社の DC 掛金・持株会の奨励金（現金を通らず DC・持株会へ）と、持株会の配当を現金で受け取る分を含みます。年末の金融資産 ＝ 前の年 ＋ 収支 ＋ 運用益。積立・余りを投信へ・取り崩しは、現預金と証券・持株会・DC のあいだの移動です。</p>`}
  <//>`
}

/* 増えるか減るか：区分ごとの金融資産を積み上げ、下にローンの残高。線は純資産（金融資産 − ローン）。下の棒は1年の増減 */
function WorthChart({ rows, adj, retire }) {
  const [range, setRange] = useLocal('fut.range', 'all')
  const [tab, setTab] = useLocal('fut.worth.view', 'assets')
  const view = range === 'all' ? rows : rows.slice(0, Number(range) + 1)
  // お金の出入りと運用成績（想定どおり＝毎年 区分ごとの想定の利回りちょうど）
  const flist = view.map((r, i) => { const p = i ? view[i - 1] : null; const risky = p ? (p.by.invest || 0) + (p.by.espp || 0) + (p.by.dc || 0) : 0; const gb = r.gainBy || {}; return { ...r, ...flowOf(r), start: p ? p.assets : null, ret: p && p.assets > 0 ? r.gain / p.assets : null, retRisky: risky > 0 ? ((gb.invest || 0) + (gb.espp || 0) + (gb.dc || 0)) / risky : null, riskyShare: p && p.assets > 0 ? risky / p.assets : null } })
  const pc = v => (v == null ? '—' : `${v >= 0 ? '+' : ''}${round(v * 100, 1)}%`)
  const cfc = cfChartOf(flist, x => `${x.year}年・${x.age}歳`, adj)
  const keys = [...BUCKET_KEYS.filter(k => rows.some(r => r.by?.[k] > 0.5)).map(k => ({ key: k, label: BUCKET_LABEL[k], color: BCOLOR[k] })), ...(rows.some(r => r.loanBal > 0) ? [{ key: 'loan', label: '住宅ローンの残高', color: 'var(--s8)', neg: true }] : [])]
  const bars = view.map(r => ({ ym: String(r.age), label: `${r.age}`, title: `${r.year}年・${r.age}歳`, values: { ...Object.fromEntries(Object.entries(r.by || {}).map(([k, v]) => [k, Math.max(0, v) * adj(r)])), loan: (r.loanBal || 0) * adj(r) } }))
  const lines = [{ label: '純資産（金融資産 − ローン）', color: 'var(--text)', marker: 'dot', values: view.map(r => r.worth * adj(r)) }]
  const delta = view.map((r, i) => { const p = i ? view[i - 1] : null; const dv = p ? r.worth - p.worth : null; const loanDown = p ? (p.loanBal || 0) - (r.loanBal || 0) : 0; return { x: r.age, label: `${r.age}`, value: dv == null ? 0 : dv * adj(r), r, loanDown, gain: r.gain } })
  return html`<${Card} title="資産は増えるか、減るか" sub="上：年末の金融資産を区分ごとに積み上げ、ローンの残高を下に。線は純資産。下：純資産の1年の増減（緑＝増える年、赤＝減る年）"
    right=${html`<${Tabs} small tabs=${[['10', '10年'], ['20', '20年'], ['30', '30年'], ['all', 'すべて']]} value=${range} onChange=${setRange} />`}>
    <${Tabs} small tabs=${[['assets', '資産の内訳'], ['cf', 'お金の出入り'], ['ret', '運用成績']]} value=${tab} onChange=${setTab} />
    ${tab === 'assets' && html`<${Legend} items=${[...keys.map(k => ({ label: k.label, color: k.color })), { label: lines[0].label, color: 'var(--text)', kind: 'line' }]} />
    <${BalanceBars} keys=${keys} rows=${bars} lines=${lines} height=${300} yFmt=${manTick} />`}
    ${tab === 'cf' && html`<${Legend} items=${[...cfc.keys.map(q => ({ label: q.label, color: q.color })), ...cfc.lines.map(l => ({ label: l.label, color: l.color, kind: 'line' }))]} />
      <${BalanceBars} keys=${cfc.keys} rows=${cfc.rows} lines=${cfc.lines} height=${300} yFmt=${manTick} />
      <p class="hint">想定どおり（毎年 想定の利回りちょうど）の場合。上に収入（給与は額面）と運用益、下に支出（税・社保を含む）。積立（投信・持株会・DC へ）はお金の置き場所が変わるだけなので、ここには出ません。</p>`}
    ${tab === 'ret' && html`<${Columns} height=${200} data=${flist.slice(1).map(x => ({ x: x.age, label: `${x.age}`, value: (x.ret ?? 0) * 100, x2: x }))} yFmt=${v => `${round(v, 1)}%`} color="var(--pos, #1baf7a)" negColor="var(--s8)" refX=${[{ x: retire, label: 'リタイア' }]}
        tipFmt=${q => html`<b>${q.x2.year}年・${q.x}歳</b><div>金融資産全体の利回り <b>${pc(q.x2.ret)}</b></div><div>うち証券・持株会・DC ${pc(q.x2.retRisky)}（金融資産に占める割合 ${q.x2.riskyShare != null ? round(q.x2.riskyShare * 100, 0) + '%' : '—'}）</div><div>運用益 ${man(q.x2.gain * adj(q.x2), { sign: true })}</div>`} />
      <h4 class="sub-h">運用益（万円）</h4>
      <${Columns} height=${150} data=${flist.slice(1).map(x => ({ x: x.age, label: `${x.age}`, value: x.gain * adj(x), x2: x }))} yFmt=${manTick} color="var(--s6)" negColor="var(--s8)" refX=${[{ x: retire, label: 'リタイア' }]}
        tipFmt=${q => html`<b>${q.x2.year}年・${q.x}歳</b><div>運用益 <b>${man(q.value, { sign: true })}</b></div>${Object.entries(q.x2.gainBy || {}).filter(([, v]) => Math.abs(v) >= 0.5).map(([k, v]) => html`<div class="muted">${BUCKET_LABEL[k]} ${man(v * adj(q.x2), { sign: true })}</div>`)}`} />
      <p class="hint">想定どおりは、区分ごとの想定の利回りが毎年そのまま続く計算です。全体の利回りが年によって変わるのは、現預金（利回りが低い）と証券・持株会・DC の割合が変わるため。リタイア後に取り崩すと、証券の割合が下がって全体の利回りも下がります。運用益には持株会の配当の再投資を含みます。</p>`}
    <div style="margin-top:6px"><${Columns} height=${170} data=${delta.slice(1)} yFmt=${manTick} color="var(--pos, #1baf7a)" negColor="var(--s8)" refX=${[{ x: retire, label: 'リタイア' }]}
      tipFmt=${q => html`<b>${q.r.year}年・${q.r.age}歳</b><div>純資産の増減 <b>${man(q.value, { sign: true })}</b></div><div>収支（収入 − 支出） ${man(q.r.net + (q.r.divCash || 0), { sign: true })}</div><div>運用益（配当の再投資を含む） ${man(q.gain, { sign: true })}</div>${q.loanDown ? html`<div>ローン元金の減少 ${man(q.loanDown, { sign: true })}</div>` : ''}`} /></div>
    <h4 class="sub-h">運用益のほかで大きく動く年（退職金・一時金・ローンなど）</h4>
    <div class="big-years">${[...delta.slice(1)].sort((a, b) => Math.abs(b.value - (b.gain || 0)) - Math.abs(a.value - (a.gain || 0))).slice(0, 4).sort((a, b) => a.x - b.x).map(q => {
      const big = (q.r.items || []).filter(i => Math.abs(i.v) >= 100).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 3)
      return html`<div class="by"><b>${q.r.age}歳（${q.r.year}年）</b><span class=${q.value < 0 ? 'neg' : 'pos'}>${man(q.value, { sign: true })}</span>
        <small>収支 ${man(q.r.net + (q.r.divCash || 0), { sign: true })}・運用益 ${man(q.gain, { sign: true })}${q.loanDown ? `・ローン元金 ${man(q.loanDown, { sign: true })}` : ''}</small>
        ${big.length ? html`<small class="muted">大きな項目：${big.map(i => `${i.name.replace(/（.*$/, '')} ${i.k === 'in' ? '+' : '−'}${man(Math.abs(i.v), { unit: false })}`).join('・')}</small>` : ''}</div>`
    })}</div>
  <//>`
}

/* 年ごとの明細。収入・支出は現預金を出入りするお金（支出は赤の −）。会社の DC 掛金・持株会の奨励金は現金を通らないので積立の側に */
const COLS = [
  ...CF_COLS.filter(c => c.g === 'in').map(c => ({ ...c, g: '収入' })),
  { g: '収入', k: 'divCash', l: '配当（受取）', t: '持株会の配当を現金で受け取る場合（再投資なら運用益に入る）' },
  ...CF_COLS.filter(c => c.g === 'out').map(c => ({ ...c, g: '支出', out: true })),
  { g: '', k: 'net', l: '収支', b: true, always: true, t: '収入 − 支出。現預金に残る額（積立の前）' },
  { g: '積立（現預金から）', k: 'cInvest', l: '投信へ', save: true, t: '「前提」の区分ごとの前提の毎月の積立' },
  { g: '積立（現預金から）', k: 'sweep', l: '余りを投信へ', save: true, t: '現預金が「手元に残す額」を超えた分を投信に移す（区分ごとの前提）' },
  { g: '積立（現預金から）', k: 'cEspp', l: '持株会へ', save: true, t: '持株会の自分の拠出（毎月＋賞与）' },
  { g: '積立（現預金から）', k: 'cDc', l: 'DC へ（自分）', save: true, t: '企業型DC の本人掛金（給与から天引き。全額が所得控除）。0 なら出ません' },
  { g: '会社から', k: 'company', l: 'DC・持株会へ', t: '会社の DC 掛金と持株会の奨励金。給与とは別に会社が出し、現金を通らず DC・持株会に入る' },
  { g: '現預金へ', k: 'dcPay', l: 'DC から', t: 'DC を受け取って現預金へ（「老後の受け取り」を使うときは収入の年金・一時金に入っているので出ません）' },
  { g: '現預金へ', k: 'draw', l: '取り崩し', t: '現預金が足りない年に、外貨預金・投信・持株会・DC から取り崩した額' },
  { g: '年末の資産', k: 'bCash', l: '現預金', always: true }, { g: '年末の資産', k: 'bFx', l: '外貨預金' }, { g: '年末の資産', k: 'bInvest', l: '投信', always: true }, { g: '年末の資産', k: 'bEspp', l: '持株会' }, { g: '年末の資産', k: 'bDc', l: 'DC' }, { g: '年末の資産', k: 'loanBal', l: 'ローン残高', neg: true }, { g: '年末の資産', k: 'worth', l: '純資産', b: true, always: true },
]
export function colsOf(r) {
  const o = Object.fromEntries(CF_COLS.map(c => [c.k, 0]))
  let company = 0
  for (const i of r.items || []) { const k = cfCol(i); if (k) o[k] += i.v; else company += i.v }
  return { ...o, divCash: r.divCash || 0, net: r.net + (r.divCash || 0) - company, company,
    cInvest: r.contrib?.invest || 0, sweep: r.sweep || 0, cEspp: r.contrib?.espp || 0, cDc: r.contrib?.dc || 0, dcPay: r.dcOut == null ? r.dcPay || 0 : 0, draw: r.draw || 0,
    bCash: r.by?.cash, bFx: r.by?.fx, bInvest: r.by?.invest, bEspp: r.by?.espp, bDc: r.by?.dc, loanBal: r.loanBal || 0, worth: r.worth }
}
export function FlowTable({ s, r, rows, adj, retire, plan, title, sub, here }) {
  const [open, setOpen] = useState(null)
  const kids = s.ld_people.filter(p => p.relation === 'child' && p.birthday && !birthdayIssue(p.birthday))
  const vals = useMemo(() => rows.map(colsOf), [rows])
  const [ex, setEx] = useLocal('fut.year.ex', {})
  const [fam, setFam] = useLocal('fut.year.fam', true)
  const toggle = k => setEx({ ...ex, [k]: !ex[k] })
  const lists = rows.map(x => x.items)
  const cols = expandCols(COLS.filter(c => c.always || vals.some(v => Math.abs(v[c.k] || 0) >= 0.5)), lists, ex)
  const groups = [...new Set(cols.map(c => c.g))]
  const hdr = c => colHead(c, lists, ex, toggle)
  const gKey = { 収入: 'in', 支出: 'out' }
  const allOpen = g => CF_COLS.filter(c => c.g === g).every(c => ex[c.k])
  const openGroup = g => { const o = { ...ex }; const v = !allOpen(g); for (const c of CF_COLS) if (c.g === g) o[c.k] = v; setEx(o) }
  const showKids = fam ? kids : []
  // まとまりの境目（上の段の見出しが下の段のどこまでか）：まとまりの最初の列に左の線、まとまりごとに色を交互に。開いた内訳も、もとの列ごとに色を変える
  const gIdx = Object.fromEntries(groups.map((g, i) => [g, i]))
  const pIdx = {}; let pn = 0; for (const c of cols) if (c.parent && c.first) pIdx[c.parent] = pn++
  const colCls = (c, i) => cls(`gb${gIdx[c.g] % 2}`, (i === 0 || cols[i - 1].g !== c.g) && 'gs', c.parent && `ps${pIdx[c.parent] % 2}`, c.parent && c.first && 'pstart', c.parent && (i === cols.length - 1 || cols[i + 1].parent !== c.parent) && 'pend')
  // このページで決めた額（here の出どころの項目）が入っているマス
  const mine = it => here && it.src && here.src.includes(it.src)
  const hasMine = (items, col) => here && (items || []).some(it => mine(it) && Math.abs(it.v) >= 0.05 && (col.parent ? cfCol(it) === col.parent && it.name.replace(/（.*$/, '').trim() === col.l : cfCol(it) === col.k))
  const colMine = cols.map(col => here && rows.some(x => hasMine(x.items, col)))
  const head = html`<tr><th rowspan="2" class="stk1">年</th><th rowspan="2" class="stk2">年齢</th>${showKids.map(k => html`<th rowspan="2" class="kid-h">${k.name}</th>`)}${groups.map(g => html`<th class=${cls('grp', `gb${gIdx[g] % 2}`, 'gs')} colspan=${cols.filter(c => c.g === g).length}><span class="grp-l">${g}</span>${gKey[g] ? html` <button class="link tiny" onClick=${() => openGroup(gKey[g])}>${allOpen(gKey[g]) ? '内訳を閉じる' : '内訳を開く'}</button>` : ''}</th>`)}</tr>
    <tr>${cols.map((c, i) => colHead(c, lists, ex, toggle, cls(colCls(c, i), colMine[i] && 'mine-h')))}</tr>`
  const cell = (c, v, x = '') => {
    if (v == null) return html`<td class=${x}></td>`
    if (c.out) return html`<td class=${cls('num', v >= 0.5 && 'neg', x)}>${v >= 0.5 ? '−' + M(v) : v <= -0.5 ? '+' + M(-v) : ''}</td>`
    if (c.save) return html`<td class=${cls('num muted', x)}>${v >= 0.5 ? '−' + M(v) : ''}</td>`
    return html`<td class=${cls('num', c.b && 'b', (c.k === 'net' || c.k === 'worth') && v < 0 && 'neg', c.neg && v > 0 && 'neg', x)}>${c.neg && v > 0 ? '−' + M(v) : c.k === 'net' ? Ms(v) : M(v)}</td>`
  }
  return html`<${Card} title=${title || '年ごとの明細'} sub=${sub || "万円。1行が1年。収入（＋）から支出（赤の −）を引いた「収支」が現預金に残り、そこから積立（投信・持株会）に回します。会社の DC 掛金・持株会の奨励金は現金を通らないので「会社から」の列に。値のない列は出しません。見出しを押すとその列の内訳（項目ごとの列）を開く。年齢の横の ◂ で家族の年齢をたたむ。行を押すと列ごとの内訳と出どころ（「仮」は自分で確かめていない想定）。月ごとは下の「これからの月ごとのCF」"} pad=${false}>
    <div style="padding:0 16px 8px"><${Assumptions} plan=${plan} ctx=${r.ctx} /></div>
    <div class="fut-bar">${kids.length > 0 && html`<button class="btn small ghost" onClick=${() => setFam(!fam)}>${fam ? '◂ 家族の年齢をたたむ' : '家族の年齢を出す ▸'}</button>`}
      ${here && colMine.some(Boolean) && html`<span class="small"><i class="mine-sw"></i>${here.label || 'このページ'}で決めた額が入っているマス（列の見出しに <span style="color:var(--s2)">●</span>）</span>`}</div>
    <div class="tbl-wrap" style="max-height:620px"><table class="tbl cf small fut">
      <thead>${head}</thead>
      <tbody>${rows.map((x, i) => { const c = vals[i], a = adj(x); return html`<tr class=${cls('click', x.age === retire && 'retire', x.t === 0 && 'now')} onClick=${() => setOpen(open === x.year ? null : x.year)}>
          <td class="stk1">${x.year}</td><td class="stk2">${x.age}</td>${showKids.map(k => { const st = schoolStage(k.birthday, x.year); const ag = x.year - keyToDate(k.birthday).getFullYear(); return html`<td class="muted small kid-c">${ag >= 0 ? `${ag}歳` : ''}${st.key !== 'pre' && st.key !== 'adult' && ag >= 0 ? ` ${st.label}` : ''}</td>` })}
          ${cols.map((col, ci) => { const v = col.parent ? subValue(x.items, col) : c[col.k]; return cell(col, v == null ? null : v * a, cls(colCls(col, ci), hasMine(x.items, col) && 'mine')) })}</tr>
          ${open === x.year && html`<tr class="detail"><td colspan=${2 + showKids.length + cols.length}><${ItemsByCol} items=${x.items} plan=${plan} year=${x.year} a=${a}
            extra=${html`${x.gain ? html`<div class="cf-g"><h4><span>運用益（現金を通らない）</span><span class=${x.gain < 0 ? 'neg' : 'pos'}>${Ms(x.gain * a)}</span></h4><div class="cf-li"><span>投信・持株会・DC・現預金の値動き<small class="muted">区分ごとの前提の利回り</small></span><span></span></div></div>` : ''}`} /></td></tr>`}` })}</tbody>
    </table></div>
  <//>`
}

/* もしもの出来事（時期つき）：何歳のときに何が起きたら、を並べて重ねる */
const WI_PRESETS = [
  { label: '失業・転職の空白（1年 収入なし）', type: 'income', who: 'self', pct: 0, years: 1, name: '失業・転職の空白' },
  { label: '病気・ケガで働けない（3年 収入50%）', type: 'income', who: 'self', pct: 50, years: 3, name: '病気・ケガで収入減' },
  { label: '転職・役職定年で年収 −20%', type: 'income', who: 'self', pct: 80, years: 10, name: '年収ダウン' },
  { label: 'パートナーが働けない（収入なし）', type: 'income', who: 'partner', pct: 0, years: 5, name: 'パートナーの収入なし' },
  { label: '親の介護（年60万 × 5年）', type: 'expense', add: 60, years: 5, name: '親の介護' },
  { label: '生活費が 20% 上がる', type: 'expense', pct: 120, years: 10, name: '生活費の上昇' },
  { label: 'リフォーム・車の買い替え（−300万）', type: 'oneoff', amount: -300, name: 'リフォーム・車' },
  { label: '相続・贈与（＋1,000万）', type: 'oneoff', amount: 1000, name: '相続・贈与' },
  { label: '株価の暴落（−30%）', type: 'crash', pct: -30, name: '暴落' },
  { label: '低成長が続く（リターン年1%）', type: 'return', pct: 1, years: 10, name: '低成長' },
]
function WhatIfEvents({ s, wi, setWi, r, base }) {
  const me = ageAt(s.profile.birthday) ?? 40
  const by = s.profile.birthday ? Number(s.profile.birthday.slice(0, 4)) : new Date().getFullYear() - me
  const up = (i, patch) => setWi(wi.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const add = pr => setWi([...wi, { id: uuid(), on: true, from: me + 1, years: 1, who: 'self', pct: 100, add: 0, amount: 0, ...pr, label: undefined }])
  const n = (val, on, unit, w = 64, step = 1) => html`<span class="inp-u sm"><input type="number" step=${step} style=${{ width: `${w}px` }} value=${val ?? ''} onInput=${e => on(e.target.value === '' ? null : Number(e.target.value))} /><span>${unit}</span></span>`
  const yearOf = a => by + Number(a)
  const baseEnd = base.det.rows[base.det.rows.length - 1], end = r.det.rows[r.det.rows.length - 1]
  return html`<${Card} title="もしもの出来事（時期つき）" sub="「何歳（何年）のときに、何年間、何が起きたら」を並べて重ねます。上の図・確率・明細にすぐ反映（保存すると前提にも）">
    <div class="chips" style="margin-bottom:10px">${WI_PRESETS.map(pr => html`<button class="btn small soft" onClick=${() => add(pr)}>＋ ${pr.label}</button>`)}<button class="btn small ghost" onClick=${() => add({ type: 'income', name: '' })}>＋ 自分で作る</button></div>
    ${!wi.length ? html`<p class="muted small">まだありません。上のボタンから足すと、すぐに再計算します。</p>` : html`<div class="tbl-wrap"><table class="tbl small wi">
      <thead><tr><th></th><th>名前</th><th>何が</th><th>いつから</th><th>どのくらい</th><th>期間</th><th></th></tr></thead>
      <tbody>${wi.map((x, i) => html`<tr class=${x.on === false ? 'dim' : ''}>
        <td><input type="checkbox" checked=${x.on !== false} onChange=${e => up(i, { on: e.target.checked })} title="計算に入れる" /></td>
        <td><input class="cell-in" value=${x.name || ''} placeholder=${WHATIF_TYPES[x.type]} onInput=${e => up(i, { name: e.target.value })} /></td>
        <td><select class="cell-in" value=${x.type} onChange=${e => up(i, { type: e.target.value })}>${Object.entries(WHATIF_TYPES).map(([k, l]) => html`<option value=${k} selected=${x.type === k}>${l}</option>`)}</select></td>
        <td class="nowrap">${n(x.from, v => up(i, { from: v }), '歳')}<small class="muted"> ${yearOf(x.from)}年</small></td>
        <td class="nowrap">${x.type === 'income' ? html`<select class="cell-in" style="width:auto" value=${x.who} onChange=${e => up(i, { who: e.target.value })}>${[['self', '本人'], ['partner', 'パートナー'], ['all', '世帯']].map(([k, l]) => html`<option value=${k} selected=${x.who === k}>${l}</option>`)}</select> の勤労収入が ${n(x.pct, v => up(i, { pct: v }), '%に')}`
          : x.type === 'expense' ? html`生活費・ゆとり費が ${n(x.pct ?? 100, v => up(i, { pct: v }), '%に')} ＋ 毎年 ${n(x.add, v => up(i, { add: v }), '万円')}`
          : x.type === 'oneoff' ? html`${n(x.amount, v => up(i, { amount: v }), '万円', 80)}<small class="muted"> ＋収入／−支出</small>`
          : x.type === 'crash' ? html`運用資産が ${n(x.pct, v => up(i, { pct: v }), '%', 64)}<small class="muted"> 例 −30</small>`
          : html`想定の利回りが年 ${n(x.pct, v => up(i, { pct: v }), '%', 64, 0.5)}`}</td>
        <td class="nowrap">${x.type === 'oneoff' || x.type === 'crash' ? html`<small class="muted">その年だけ</small>` : html`${n(x.years, v => up(i, { years: v }), '年間', 52)}<small class="muted"> 〜${Number(x.from) + Math.max(1, Number(x.years) || 1) - 1}歳</small>`}</td>
        <td><button class="icon-btn" onClick=${() => setWi(wi.filter((_, j) => j !== i))} aria-label="削除">✕</button></td></tr>`)}</tbody></table></div>
      <div class="stats tight" style="margin-top:10px">
        <${Stat} label=${`${end?.age}歳時点の金融資産（想定どおり）`} value=${man(end?.assets)} delta=${baseEnd ? man(end.assets - baseEnd.assets, { sign: true }) : null} good=${baseEnd ? end.assets >= baseEnd.assets : null} sub="前提のままとの差（上のスライダーの変化も含む）" />
        <${Stat} label="資産が尽きる年齢（想定どおり）" value=${r.det.dep ? `${r.det.dep}歳` : '尽きない'} sub=${base.det.dep ? `前提のままだと ${base.det.dep}歳` : '前提のままでも尽きない'} />
        <${Stat} label="最も少なくなるとき" value=${man(r.det.min)} sub=${`${r.det.minAge}歳`} />
      </div>`}
  <//>`
}

/* ================= 前提：住宅関連費 ================= */
// plan.housing: [{ id, kind: 'loan'|'fee'|'storage'|'tax'|'ins'|'other', name, amount（万円/年）, from, to（本人の年齢）, inflate }]
const HOUSING_KINDS = { loan: '住宅ローン返済', fee: '管理費・修繕積立金', storage: 'トランクルーム', tax: '固定資産税', ins: '火災・地震保険', other: 'その他' }
const NI = (val, on, { step = 1, w = 72, ph = '' } = {}) => html`<input class="cell-in num" type="number" step=${step} style=${{ width: `${w}px` }} placeholder=${ph} value=${val ?? ''} onInput=${e => on(e.target.value === '' ? null : Number(e.target.value))} />`
export function HousingCard({ s, p, upd, sim, age }) {
  const loans = (s.ld_loans || []).filter(l => !l.archived)
  const y0 = new Date().getFullYear()
  const loanThisYear = (sim.loans || []).reduce((x, L) => x + (L.byYear[y0]?.pay || 0), 0)
  const scName = (sim.loans || []).map(L => L.scenario?.name).filter(Boolean).join('・')
  const old = (p.expenses || []).filter(e => e.type === 'housing')
  const toTable = () => upd(n => {
    const rows = []
    if (loans.length) rows.push({ id: uuid(), kind: 'loan', name: '住宅ローン返済' })
    for (const e of (n.expenses || []).filter(x => x.type === 'housing')) if (!loans.length) rows.push({ id: uuid(), kind: 'other', name: e.name, amount: e.amount, from: e.from, to: e.to, inflate: e.inflate })
    for (const k of ['fee', 'tax', 'ins']) rows.push({ id: uuid(), kind: k, name: HOUSING_KINDS[k], amount: 0, from: age, to: n.endAge ?? 95, inflate: true })
    n.housing = rows
  })
  if (!Array.isArray(p.housing)) return html`<${Card} title="住宅関連費" sub="住宅ローンの返済・管理費・トランクルーム・固定資産税などを1つの表に">
    <p class="small">いまは下の支出の表の「住居費」${old.length ? `（${old.map(e => `${e.name} ${man(e.amount)}/年`).join('・')}）` : ''}で計算しています。表に切り替えると、住宅ローンは${Ref('loan')}${loans.length ? 'で選んだ金利のシナリオの返済額が年ごとに入ります' : 'に登録すれば返済額が年ごとに入ります'}。</p>
    <div class="row-end"><button class="btn small" onClick=${toTable}>住宅関連費の表に切り替える</button></div>
  <//>`
  const H = p.housing
  const total = H.reduce((x, h) => x + (h.kind === 'loan' ? loanThisYear : age >= Number(h.from ?? 0) && age <= Number(h.to ?? 200) ? Number(h.amount) || 0 : 0), 0)
  return html`<${Card} title="住宅関連費（万円）" sub=${html`ローンの返済額は${Ref('loan')}の計算から（${ChangeAt('loan')}）。ほかは月額で入れると年額にします。今年の合計 ${man(total)}（月 ${man(total / 12)}）。支出の表の「住居費」の行は計算に入りません`} pad=${false}>
    <div class="tbl-wrap"><table class="tbl edit">
      <thead><tr><th>名前</th><th>種類</th><th class="num">月額</th><th class="num">年額</th><th class="num">何歳から</th><th class="num">何歳まで</th><th style="text-align:center">インフレ連動</th><th></th></tr></thead>
      <tbody>${H.map((h, i) => h.kind === 'loan' ? html`<tr><td><input class="cell-in" value=${h.name || ''} onInput=${e => upd(n => { n.housing[i].name = e.target.value })} /></td><td>${HOUSING_KINDS.loan}</td>
          <td colspan="5" class="small">${loans.length ? html`${Ref('loan')}の計算から（${scName || '据え置き'}）。今年 ${man(loanThisYear)}（月 ${man(loanThisYear / 12)}）、完済まで年ごとに変わります　${ChangeAt('loan')}` : html`<span class="muted">住宅ローンが未登録です。</span> <button class="link" onClick=${() => go('money', 'loan')}>住宅ローンを登録</button>`}</td>
          <td><button class="icon-btn" onClick=${() => upd(n => { n.housing.splice(i, 1) })} aria-label="削除">✕</button></td></tr>`
        : html`<tr><td><input class="cell-in" value=${h.name || ''} onInput=${e => upd(n => { n.housing[i].name = e.target.value })} /></td>
          <td><select class="cell-in" value=${h.kind} onChange=${e => upd(n => { n.housing[i].kind = e.target.value })}>${Object.entries(HOUSING_KINDS).filter(([k]) => k !== 'loan').map(([k, l]) => html`<option value=${k} selected=${h.kind === k}>${l}</option>`)}</select></td>
          <td>${NI(h.amount != null ? round(h.amount / 12, 2) : null, v => upd(n => { n.housing[i].amount = v == null ? 0 : round(v * 12, 2) }), { step: 0.1, w: 70 })}</td>
          <td>${NI(h.amount, v => upd(n => { n.housing[i].amount = v ?? 0 }), { step: 1, w: 70 })}</td>
          <td>${NI(h.from, v => upd(n => { n.housing[i].from = v }), { w: 56 })}</td><td>${NI(h.to, v => upd(n => { n.housing[i].to = v }), { w: 56 })}</td>
          <td style="text-align:center"><input type="checkbox" checked=${!!h.inflate} onChange=${e => upd(n => { n.housing[i].inflate = e.target.checked })} /></td>
          <td><button class="icon-btn" onClick=${() => upd(n => { n.housing.splice(i, 1) })} aria-label="削除">✕</button></td></tr>`)}</tbody>
    </table></div>
    <div class="card-f">
      ${!H.some(h => h.kind === 'loan') && loans.length > 0 && html`<button class="btn small soft" onClick=${() => upd(n => { n.housing.unshift({ id: uuid(), kind: 'loan', name: '住宅ローン返済' }) })}>＋ 住宅ローン返済</button>`}
      <button class="btn small soft" onClick=${() => upd(n => { n.housing.push({ id: uuid(), kind: 'other', name: '住宅関連費', amount: 0, from: age, to: n.endAge ?? 95, inflate: true }) })}>＋ 行を追加</button>
      <span style="flex:1"></span><button class="btn small ghost" onClick=${() => { if (confirm('住宅関連費の表をやめて、支出の表の「住居費」で計算しますか？')) upd(n => { delete n.housing }) }}>表をやめる</button>
    </div>
  <//>`
}

/* ================= 前提：区分ごとの利回り・積立 ================= */
export function BucketsCard({ s, p, upd, sim }) {
  const book = useBook(s)
  const real = k => { const rows = book[k] || []; return { y3: twr(rows, 36), all: twr(rows, 9999) } }
  const pctS = v => (v == null || !isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${round(v * 100, 1)}%`)
  if (!p.buckets) return html`<${Card} title="区分ごとの前提" sub="投信・持株会・DC・現預金を別々の利回りで計算する">
    <p class="small">いまは金融資産をひとまとめにして、上の「想定の利回り」で伸ばしています。区分ごとにすると、持株会の配当と税・奨励金、DC の掛金と受け取りも計算に入り、将来の見通しの表に区分ごとの残高が出ます。</p>
    <div class="row-end"><button class="btn small" onClick=${() => upd(n => {
      const B = defaultBuckets(n)
      const e = [...(s.ld_espp_months || [])].sort((a, b) => (a.ym < b.ym ? 1 : -1))[0]
      if (e) { B.espp.monthly = Number(e.contrib) || 0; if (Number(e.contrib) > 0 && e.incentive != null) B.espp.incentivePct = round(Number(e.incentive) / Number(e.contrib) * 100, 1) }
      n.buckets = B
    })}>区分ごとに分けて計算する</button></div>
  <//>`
  const B = {}; const D = defaultBuckets(p); for (const k of BUCKET_KEYS) B[k] = { ...D[k], ...(p.buckets[k] || {}) }
  // 入れた値だけを保存する（空欄は初期値＝前提の想定の利回り・変動などを使う。空欄に戻すと初期値へ）
  const set = (k, f) => v => upd(n => { const o = { ...(n.buckets[k] || {}) }; if (v == null || v === '') delete o[f]; else o[f] = v; n.buckets[k] = o })
  const S = k => p.buckets[k] || {}
  const ra = s.profile.retire_age || 65
  const row = (k, ret, extra) => { const r = real(k); return html`<tr>
    <td><b>${BUCKET_LABEL[k]}</b></td><td class="num nowrap">${man(sim.init?.[k] || 0)}</td>
    <td class="num small muted nowrap">${k !== 'cash' && k !== 'fx' && (r.y3 != null || r.all != null) ? html`3年 ${pctS(r.y3)}<br />全期間 ${pctS(r.all)}` : '—'}</td>
    <td><div class="fset">${ret}</div></td><td><div class="fset">${extra}</div></td></tr>` }
  // ラベル・入力・単位を1つのまとまりにして、折り返してもばらけないように
  const F = (label, input, unit) => html`<span class="fld">${label && html`<span class="fld-l">${label}</span>`}${input}${unit && html`<span class="fld-u">${unit}</span>`}</span>`
  const N = (k, f, o = {}) => NI(S(k)[f], set(k, f), { w: o.w || 58, step: o.step, ph: o.ph ?? (D[k][f] != null ? String(round(Number(D[k][f]), 2)) : '') })
  return html`<${Card} title="区分ごとの前提" sub=${html`利回りは年率・金額は万円。実績は${Ref('book')}の記録から入出金を除いて出した年率。想定の利回りは自分で決めてください。積立・掛金は現預金からの移し替え。現預金が足りなくなったら 外貨預金 → 投信 → 持株会 → DC の順に取り崩します。<br /><b>利回り・変動の優先順</b>：ここに入れた値 ＞ このページ上の「基本」の「想定の利回り」「変動の大きさ」（空欄の欄に薄い数字で出ている値）。${Ref('future')}のスライダーは、どちらにも同じ差を足してその場で試すだけです（「この条件で保存」で書き込み）。将来の見通しの「現金の持ち方を試す」の利回り・変動は、そのカードの中だけで試す値です`} pad=${false}>
    <div class="tbl-wrap"><table class="tbl edit small bk-tbl">
      <thead><tr><th>区分</th><th class="num">いま</th><th class="num">実績の利回り</th><th>想定の利回り</th><th>積立・その他</th></tr></thead>
      <tbody>
        ${row('cash', F('', N('cash', 'ret', { step: 0.1 }), '%'), html`${F('手元に残す額', N('cash', 'keep', { w: 72, ph: '移さない' }), '万円')}<span class="muted small">超えた分は毎年 投信へ（空欄なら移さない）</span>`)}
        ${(sim.init?.fx || p.buckets.fx) && row('fx', html`${F('', N('fx', 'ret', { step: 0.1 }), '%')}${F('変動', N('fx', 'vol'), '%')}`, html`<span class="muted small">利回りは円で見た増え方（外貨の金利＋為替の見込み。たとえば金利 4%・円高 年1% なら 3%）、変動は為替のぶれ。空欄なら現預金と同じ増え方・ぶれなし。積立・移し替えはせず、現預金が足りないときに最初に取り崩します</span>`)}
        ${row('invest', html`${F('', N('invest', 'ret', { step: 0.1 }), '%')}${F('変動', N('invest', 'vol'), '%')}`,
          html`${F('毎月', N('invest', 'monthly', { step: 0.5 }), '万円')}${F('＋年に', N('invest', 'bonus'), '万円')}${F('', N('invest', 'until', { w: 50, ph: String(ra - 1) }), '歳まで')}`)}
        ${row('espp', html`${F('株価', N('espp', 'growth', { step: 0.1 }), '%')}${F('＋配当', N('espp', 'divYield', { step: 0.1 }), '%')}${F('変動', N('espp', 'vol'), '%')}`,
          html`${F('毎月', N('espp', 'monthly', { step: 0.1 }), '万円')}${F('＋賞与月 計', N('espp', 'bonus', { step: 0.5 }), '万円/年')}${F('奨励金', N('espp', 'incentivePct', { w: 50 }), '%')}${F('', N('espp', 'until', { w: 50, ph: String(ra - 1) }), '歳まで')}
            <label class="fld"><input type="checkbox" checked=${B.espp.reinvest !== false} onChange=${e => set('espp', 'reinvest')(e.target.checked)} /><span>配当を再投資（税 20.315% を引いて）</span></label>`)}
        ${row('dc', html`${F('', N('dc', 'ret', { step: 0.1 }), '%')}${F('変動', N('dc', 'vol'), '%')}`,
          html`${F('自分', N('dc', 'monthly', { step: 0.1 }), '万円/月')}${F('会社', N('dc', 'company', { step: 0.1 }), '万円/月')}${F('', N('dc', 'until', { w: 50 }), '歳まで')}
            ${F('受け取り', html`<select class="cell-in" value=${B.dc.payout} onChange=${e => set('dc', 'payout')(e.target.value)}>${[['lump', '一時金'], ['annuity', '年金']].map(([k2, l]) => html`<option value=${k2} selected=${B.dc.payout === k2}>${l}</option>`)}</select>`, '')}
            ${F('', N('dc', 'payoutAge', { w: 50 }), '歳から')}${B.dc.payout === 'annuity' && F('', N('dc', 'years', { w: 44 }), '年')}`)}
      </tbody></table></div>
    <div class="card-f"><span class="muted small">1,000通りの計算は、区分の利回り・変動を残高で重みづけした合計で行います（区分どうしは同じ向きに動くとして単純化）。</span><span style="flex:1"></span><button class="btn small ghost" onClick=${() => { if (confirm('区分ごとの前提をやめて、ひとまとめの想定の利回りで計算しますか？')) upd(n => { delete n.buckets }) }}>ひとまとめに戻す</button></div>
  <//>`
}
