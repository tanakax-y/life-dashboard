// お金：収入と税。月の額面・賞与から、社会保険料・所得税・住民税・手取り、ふるさと納税の上限、住宅ローン控除の効き方を年ごと・月ごとに
import { stripLinked } from '../policies.js'
import { html, useState, useMemo, round, cls } from '../lib.js'
import { Ref, ChangeAt } from './money-ref.js'
import { api } from '../store.js'
import { Card, Stat, Tabs, Modal, useLocal } from '../ui.js'
import { LineChart } from '../charts.js'
import { incomeYear, incomeYears, incomeMonths, sweep, defaultSalary, defaultTax, salaryEndYm, housingUntilDefault } from '../income.js'
import { DEFAULT_RATES } from '../tax.js'

// 円 → 万円の表示
export const W = (v, d = 1) => (v == null || isNaN(v) ? '—' : (Math.round(v / 10000 * 10 ** d) / 10 ** d).toLocaleString('ja-JP', { maximumFractionDigits: d }))
const Wu = (v, d = 1) => `${W(v, d)}万円`
const pctS = v => `${round(v * 100, 1)}%`
const thisYear = () => new Date().getFullYear()
const ymNow = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

export function savePlan(sim, mutate) {
  const p = JSON.parse(JSON.stringify(sim.plan))
  mutate(p); p.sample = false; stripLinked(p)
  if (sim.row) api.update('ld_cf_plans', sim.row.id, { params: p }); else api.add('ld_cf_plans', { name: '基本プラン', params: p, is_default: true })
}

export function IncomeTax({ s, sim }) {
  const plan = sim.plan, ctx = sim.ctx
  const Y = thisYear()
  const [yr, setYr] = useLocal('inc.year', 'next')
  const [open, setOpen] = useState(false)
  const years = useMemo(() => incomeYears(plan, ctx, Y - 1, Y + 2), [plan, ctx])
  const sel = years.find(r => r.year === (yr === 'this' ? Y : Y + 1))
  const months = useMemo(() => incomeMonths(plan, ctx, ymNow(), 12), [plan, ctx])
  const cur = sel
  const sw = useMemo(() => { const g = []; for (let v = 400; v <= 4000; v += 100) g.push(v * 10000); return sweep(plan, ctx, cur.year, g) }, [plan, ctx, cur.year])
  const hist = Object.fromEntries((plan.salary?.history || []).map(h => [Number(h.year), h]))
  const histRows = (plan.salary?.history || []).map(h => { const r = incomeYear({ ...plan, salary: { ...(plan.salary || {}), periods: [{ from: `${h.year}-01`, monthly: Number(h.pay) / 12 / 10000 }], bonuses: [], bonusByYear: null, extra: 0, growth: 0, endYm: null } }, ctx, Number(h.year)); return { h, r, socialCalc: r.si.total } }).sort((a, b) => b.h.year - a.h.year).slice(0, 3)
  const end = salaryEndYm(plan, s.profile)
  const nr = cur.gross ? cur.netOwn / cur.gross : 0
  if (!plan.salary) return html`<${Card} title="収入と税" sub="月の額面と賞与を入れると、社会保険料・所得税・住民税・手取りを年ごと・月ごとに出します">
    <p class="small">いまの将来の見通しは、収入を手取りの定額で計算しています。額面を入れると、税・社会保険料・ふるさと納税・住宅ローン控除まで年ごとに計算できます。</p>
    <div class="row-end"><button class="btn" onClick=${() => setOpen(true)}>額面を入れる</button></div>
    ${open && html`<${IncomeModal} sim=${sim} s=${s} onClose=${() => setOpen(false)} />`}
  <//>`
  const tx = cur.tax
  return html`
    <div class="toolbar"><${Tabs} small tabs=${[['this', `${Y}年`], ['next', `${Y + 1}年`]]} value=${yr} onChange=${setYr} /><span style="flex:1"></span><button class="btn small" onClick=${() => setOpen(true)}>額面・控除を直す</button></div>
    <${SrcSummary} srcs=${plan.srcs} onOpen=${() => setOpen(true)} />
    <div class="stats">
      <${Stat} label=${`${cur.year}年の年収（額面）`} value=${Wu(cur.gross)} sub=${`月給 ${W(cur.sal.months.find(m => m.pay)?.pay)}万〜・賞与 ${W(cur.sal.bonuses.reduce((x, b) => x + b.amount, 0))}万${end && end.slice(0, 4) <= String(cur.year) ? `・${end.replace('-', '/')}で退職` : ''}`} />
      <${Stat} label="社会保険料" value=${Wu(cur.si.total)} sub=${`厚生年金 ${W(cur.si.pension)}・健保 ${W(cur.si.health + cur.si.care)}・雇用 ${W(cur.si.employ)}${cur.si.kosodate ? `・支援金 ${W(cur.si.kosodate)}` : ''}`} />
      <${Stat} label="所得税（復興税込み）" value=${Wu(tx.incomeTax)} sub=${`税率 ${pctS(tx.marginal)}・住宅ローン控除 −${W(tx.housingIt)}万`} />
      <${Stat} label=${`住民税（${cur.year + 1}年6月から）`} value=${Wu(tx.resident)} sub=${`月 ${W(tx.resident / 12)}万${tx.jumin.furusato ? `・ふるさと −${W(tx.jumin.furusato)}万` : ''}${tx.housingJ ? `・ローン控除 −${W(tx.housingJ)}万` : ''}`} />
      <${Stat} label="手取り（この年の所得の分）" value=${Wu(cur.netOwn)} sub=${`額面の ${pctS(nr)}・月 ${W(cur.netOwn / 12)}万`} />
      <${Stat} label="ふるさと納税の上限（目安）" value=${Wu(cur.furusatoLimit)} sub=${cur.furusato ? `寄附 ${W(cur.furusato)}万・自己負担 2,000円` : '寄附の予定は「額面・控除を直す」で'} />
    </div>
    <div class="grid g-2">
      <${TaxTable} years=${years} hist=${hist} />
      <${MonthTable} rows=${months} />
    </div>
    <${Card} title="年収と手取り" sub=${`${cur.year}年の控除のまま、いまの月給・賞与の割合で年収だけを変えたとき。右の目盛りは税率（所得税＋住民税の、次の1円にかかる率）`}>
      <${LineChart} height=${260} xFmt=${v => `${Math.round(v / 10000)}万`} yFmt=${v => `${Math.round(v / 10000)}万`} y2Fmt=${v => `${Math.round(v)}%`}
        refX=${[{ x: cur.gross, label: 'いま' }]}
        series=${[{ name: '手取り', color: 'var(--s3)', points: sw.map(r => ({ x: r.G, y: r.net })) }, { name: '所得税＋住民税', color: 'var(--s8)', points: sw.map(r => ({ x: r.G, y: r.it + r.rs })) }, { name: '社会保険料', color: 'var(--s1)', points: sw.map(r => ({ x: r.G, y: r.si })) }, { name: '税率（右）', color: 'var(--text3)', dash: '3 3', axis: 'r', points: sw.map(r => ({ x: r.G, y: (r.mr * 1.021 + 0.1) * 100 })) }]}
        tipFmt=${x => { const r = sw.find(q => q.G === x); return r && html`<b>年収 ${Wu(r.G, 0)}</b><div>手取り ${Wu(r.net)}（${pctS(r.net / r.G)}）</div><div>所得税 ${Wu(r.it)}・住民税 ${Wu(r.rs)}</div><div>社会保険料 ${Wu(r.si)}</div><div>ふるさと納税の上限 ${Wu(r.limit)}</div>` }} />
    <//>
    ${histRows.length > 0 && html`<${Card} title="源泉徴収票との検算" sub="実績の支払額から計算した税と、源泉徴収票の数字の差。社会保険料は実績の値で計算しています（料率の確かめは右の列）" pad=${false}>
      <div class="tbl-wrap"><table class="tbl small">
        <thead><tr><th>年</th><th class="num">支払額</th><th class="num">社会保険料（実績）</th><th class="num">（計算）</th><th class="num">源泉徴収税額（実績）</th><th class="num">（計算）</th><th class="num">差</th></tr></thead>
        <tbody>${histRows.map(({ h, r }) => { const r2 = incomeYear({ ...plan, salary: { periods: [{ from: `${h.year}-01`, monthly: Number(h.pay) / 12 / 10000 }], bonuses: [] } }, ctx, Number(h.year), { socialAdd: Number(h.social) - r.si.total }); const d = r2.tax.incomeTax - Number(h.withheld); return html`<tr>
          <td>${h.year}</td><td class="num">${W(h.pay)}</td><td class="num">${W(h.social)}</td><td class="num muted">${W(r.si.total)}</td><td class="num">${W(h.withheld)}</td><td class="num">${W(r2.tax.incomeTax)}</td>
          <td class=${cls('num', Math.abs(d) > Number(h.withheld) * 0.03 && 'neg')}>${d >= 0 ? '+' : ''}${W(d, 2)}</td></tr>` })}</tbody>
      </table></div>
      <p class="hint" style="padding:0 16px">直近3年。いまの前提（控除・料率）で支払額から計算した額との差なので、控除が年によって違うとずれます。計算の社会保険料は、支払額を12か月に均して出した目安です（賞与の上限などで実績とずれます）。2024年分は定額減税（1人3万円）を引いています。すべての年を票の数字どおりに検算するには${Ref('salary')}の「源泉徴収票」へ。</p>
    <//>`}
    <p class="hint">税・社会保険料は2026年12月時点の制度（基礎控除62万・給与所得控除の上限195万・子ども・子育て支援金・厚生年金の上限の引き上げ）で計算した目安です。給与が2,000万円を超える年は年末調整がないため、確定申告（3月）で差額を納めるか還付を受けます。</p>
    ${open && html`<${IncomeModal} sim=${sim} s=${s} onClose=${() => setOpen(false)} />`}`
}

function TaxTable({ years, hist }) {
  const L = (label, f, o = {}) => html`<tr class=${cls(o.b && 'b', o.sep && 'yend')}><td class=${cls(o.sub && 'muted')}>${o.sub ? '　' : ''}${label}</td>${years.map(r => html`<td class=${cls('num', o.neg && 'muted')}>${f(r)}</td>`)}</tr>`
  return html`<${Card} title="税の計算" sub="万円。源泉徴収票と同じ並び。住民税はその年の所得の分（払うのは翌年6月〜翌々年5月）" pad=${false}>
    <div class="tbl-wrap full-h"><table class="tbl small">
      <thead><tr><th></th>${years.map(r => html`<th class="num">${r.year}年${hist[r.year] ? html`<br /><small class="muted">実績あり</small>` : ''}</th>`)}</tr></thead>
      <tbody>
        ${L('給与の収入', r => W(r.gross), { b: true })}
        ${L('給与所得控除', r => W(r.tax.kyuyoKojo), { sub: true, neg: true })}
        ${L('所得金額調整控除', r => W(r.tax.chosei), { sub: true, neg: true })}
        ${L('合計所得', r => W(r.tax.total))}
        ${L('社会保険料・DC の本人掛金', r => W(r.tax.deductions.social), { sub: true, neg: true })}
        ${L('生命・地震保険料控除', r => W(r.tax.deductions.life + r.tax.deductions.quake), { sub: true, neg: true })}
        ${L('扶養・配偶者控除', r => W(r.tax.deductions.fuyo + r.tax.deductions.spouse), { sub: true, neg: true })}
        ${L('基礎控除', r => W(r.tax.deductions.kiso), { sub: true, neg: true })}
        ${L('医療費・寄附金控除', r => W(r.tax.deductions.medical + r.tax.deductions.kifu), { sub: true, neg: true })}
        ${L('課税所得', r => W(r.tax.taxable), { b: true })}
        ${L('税率', r => pctS(r.tax.marginal), { sub: true })}
        ${L('所得税（控除前）', r => W(r.tax.incomeTaxRaw))}
        ${L('住宅ローン控除', r => (r.tax.housingMax ? `−${W(r.tax.housingIt + r.tax.housingJ)}` : '—'), { sub: true, neg: true })}
        ${L('所得税（復興税込み）', r => W(r.tax.incomeTax), { b: true })}
        ${L('住民税の所得割', r => W(r.tax.jumin.shotoku))}
        ${L('ふるさと納税で減る分', r => (r.tax.jumin.furusato ? `−${W(r.tax.jumin.furusato)}` : '—'), { sub: true, neg: true })}
        ${L('住民税', r => W(r.tax.resident), { b: true })}
        ${L('社会保険料', r => W(r.si.total), { sep: true })}
        ${L('手取り（その年の所得の分）', r => W(r.netOwn), { b: true })}
        ${L('その年に払う住民税', r => W(r.residentPaid), { sub: true })}
        ${L('その年の手取り（払った額で）', r => W(r.netPaid), { b: true })}
        ${L('ふるさと納税の上限', r => W(r.furusatoLimit), { sep: true })}
      </tbody>
    </table></div>
  <//>`
}

function MonthTable({ rows }) {
  const sum = k => rows.reduce((x, r) => x + r[k], 0)
  return html`<${Card} title="月ごとの手取り（これから12か月）" sub="万円。所得税は年の税を額面の割合で配った目安。住民税は6月に前の年の所得の分へ切り替わります" pad=${false}>
    <div class="tbl-wrap full-h"><table class="tbl small">
      <thead><tr><th>月</th><th class="num">給与</th><th class="num">賞与</th><th class="num">社会保険料</th><th class="num">所得税</th><th class="num">住民税</th><th class="num">手取り</th></tr></thead>
      <tbody>${rows.map(r => html`<tr class=${cls(r.bonus && 'b', r.ym.endsWith('-06') && 'yend')}>
        <td>${r.ym.replace('-', '/')}</td><td class="num">${W(r.pay)}</td><td class="num">${r.bonus ? W(r.bonus) : ''}</td><td class="num muted">${W(r.si)}</td><td class="num muted">${W(r.incomeTax)}</td><td class="num muted">${W(r.resident)}</td><td class="num b">${W(r.net)}</td></tr>`)}
        <tr class="b yend"><td>合計</td><td class="num">${W(sum('pay'))}</td><td class="num">${W(sum('bonus'))}</td><td class="num">${W(sum('si'))}</td><td class="num">${W(sum('incomeTax'))}</td><td class="num">${W(sum('resident'))}</td><td class="num">${W(sum('net'))}</td></tr>
      </tbody>
    </table></div>
  <//>`
}

const SRC_LABEL = { 'salary.periods': '月の額面', 'salary.bonuses': '賞与', 'salary.bonusYear': '賞与の額の年', 'salary.growth': '昇給率', 'salary.extra': '課税される手当', 'salary.endYm': '給与が終わる月', 'tax.rates': '社会保険料の料率', 'tax.lifeIns': '生命保険料', 'tax.quake': '地震保険料', 'tax.medical': '医療費', 'tax.spouseIncome': 'パートナーの給与', 'tax.furusatoDefault': 'ふるさと納税', 'tax.housingUntil': '住宅ローン控除の最後の年', 'tax.housingCap': '住宅ローン控除の上限' }
function SrcSummary({ srcs = {}, onOpen }) {
  const by = k => Object.keys(SRC_LABEL).filter(x => (srcs[x]?.k || '') === k)
  const est = by('est'), tmp = by('tmp'), none = by(''), doc = by('doc')
  const chip = (x, cls) => html`<span class=${`src-chip src-${cls}`} title=${srcs[x]?.note || ''}>${SRC_LABEL[x]}${srcs[x]?.note ? ' ⓘ' : ''}</span>`
  return html`<div class="card src-sum">
    <div class="src-sum-h"><b>入力した値の出どころ</b><span class="muted small">書類・実績 ${doc.length}・推定 ${est.length}・仮 ${tmp.length}・未確認 ${none.length}</span><span style="flex:1"></span><button class="link small" onClick=${onOpen}>印をつける・直す</button></div>
    ${(est.length || tmp.length) ? html`<div class="src-sum-b">${est.length > 0 && html`<div><span class="muted small">推定（根拠あり）：</span>${est.map(x => chip(x, 'est'))}</div>`}${tmp.length > 0 && html`<div><span class="muted small">仮の値：</span>${tmp.map(x => chip(x, 'tmp'))}</div>`}</div>` : ''}
    ${none.length > 0 && html`<div class="muted small">未確認：${none.map(x => SRC_LABEL[x]).join('・')}（「額面・控除を直す」の各値の右で印をつけられます。印にカーソルを合わせると根拠のメモ）</div>`}
  </div>`
}

/* 額面・控除の入力 */
export const SRC_KINDS = [['', '未確認'], ['doc', '書類・実績'], ['est', '推定（根拠あり）'], ['tmp', '仮の値']]
function IncomeModal({ sim, s, onClose }) {
  const [S, setS] = useState(() => JSON.parse(JSON.stringify(sim.plan.salary || defaultSalary())))
  const [T, setT] = useState(() => ({ ...defaultTax(), ...JSON.parse(JSON.stringify(sim.plan.tax || {})) }))
  const Y = thisYear()
  const ni = (val, on, { step = 'any', w = 90, ph = '' } = {}) => html`<input class="cell-in num" type="number" step=${step} style=${{ width: `${w}px` }} placeholder=${ph} value=${val ?? ''} onInput=${e => on(e.target.value === '' ? null : Number(e.target.value))} />`
  const upS = f => setS(o => { const n = JSON.parse(JSON.stringify(o)); f(n); return n })
  const upT = f => setT(o => { const n = JSON.parse(JSON.stringify(o)); f(n); return n })
  const [SR, setSR] = useState(() => JSON.parse(JSON.stringify(sim.plan.srcs || {})))
  const save = () => { savePlan(sim, p => { p.salary = S; p.tax = T; p.srcs = SR }); onClose() }
  // 値の出どころ：書類・実績／推定（根拠あり）／仮の値。根拠はメモに残す
  const src = k => { const v = SR[k] || {}; const set = o => setSR(x => ({ ...x, [k]: { ...v, ...o } }))
    return html`<span class="src-mark">
      <select class=${`src-sel src-${v.k || 'none'}`} value=${v.k || ''} onChange=${e => set({ k: e.target.value })} title="この値の出どころ">${SRC_KINDS.map(([kk, l]) => html`<option value=${kk} selected=${(v.k || '') === kk}>${l}</option>`)}</select>
      ${v.k && v.k !== 'doc' && html`<input class="cell-in src-note" placeholder=${v.k === 'est' ? '根拠（例：2025年の源泉徴収票から逆算）' : 'なぜ仮か・いつ確かめるか'} value=${v.note || ''} onInput=${e => set({ note: e.target.value })} />`}
      ${v.k === 'doc' && html`<input class="cell-in src-note" placeholder="書類（例：給与明細 2026年11月）" value=${v.note || ''} onInput=${e => set({ note: e.target.value })} />`}
    </span>` }
  const R = { ...DEFAULT_RATES, ...(T.rates || {}) }
  const hu = housingUntilDefault(s.ld_loans || [])
  const row = (label, input, hint, k) => html`<div class="field"><label>${label}${k && src(k)}</label>${input}${hint && html`<div class="hint">${hint}</div>`}</div>`
  const lab = (label, k) => html`<label>${label}${src(k)}</label>`
  return html`<${Modal} title="額面・控除" wide onClose=${onClose} footer=${html`<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <p class="hint" style="margin:0 0 10px">それぞれの値の右の印で、出どころを分けられます：<b>書類・実績</b>（給与明細・源泉徴収票・保険の証券など）、<b>推定（根拠あり）</b>（書類から逆算した・Claude が根拠を示して見積もった値。根拠をメモに）、<b>仮の値</b>（あとで確かめる）。印は「収入と税」の上にも一覧で出ます。</p>
    <div class="form">
      ${S.sheet ? html`<div class="field full"><div class="card setup"><div><b>月の額面・賞与・昇給率は${Ref('salary')}から</b>
        <p class="sub">いまの月の額面 ${(S.periods || []).length ? `${S.periods[S.periods.length - 1].monthly}万円（${S.periods[S.periods.length - 1].from}から）` : '—'}・賞与 ${(S.bonuses || []).map(b => `${b.month}月 ${b.amount}万円`).join('・') || '—'}（${S.bonusYear || Y}年）・昇給率 ${S.growth ?? 0}%/年。それより後の年は、この昇給率で伸ばします。　${ChangeAt('salary')}</p></div></div></div>` : html`
      <div class="field full">${lab('月の額面（万円）', 'salary.periods')}
        <table class="tbl edit small"><thead><tr><th>いつから</th><th class="num">月の額面</th><th></th></tr></thead><tbody>
          ${(S.periods || []).map((p, i) => html`<tr><td><input class="cell-in" type="month" value=${p.from} onInput=${e => upS(n => { n.periods[i].from = e.target.value })} /></td><td>${ni(p.monthly, v => upS(n => { n.periods[i].monthly = v }))}</td><td><button class="icon-btn" onClick=${() => upS(n => { n.periods.splice(i, 1) })}>✕</button></td></tr>`)}
        </tbody></table>
        <button class="link small" onClick=${() => upS(n => { (n.periods ||= []).push({ from: `${Y}-${String(new Date().getMonth() + 1).padStart(2, '0')}`, monthly: n.periods?.[n.periods.length - 1]?.monthly ?? 50 }) })}>＋ 額面が変わる月を足す</button>
        <div class="hint">DC の会社掛金・通勤手当（非課税）は入れません。最後の行の額が、翌年から昇給率で伸びます。</div></div>
      <div class="field full">${lab('賞与（万円）', 'salary.bonuses')}
        <table class="tbl edit small"><thead><tr><th>月</th><th class="num">額面</th><th></th></tr></thead><tbody>
          ${(S.bonuses || []).map((b, i) => html`<tr><td>${ni(b.month, v => upS(n => { n.bonuses[i].month = v }), { step: 1, w: 60 })}月</td><td>${ni(b.amount, v => upS(n => { n.bonuses[i].amount = v }))}</td><td><button class="icon-btn" onClick=${() => upS(n => { n.bonuses.splice(i, 1) })}>✕</button></td></tr>`)}
        </tbody></table>
        <button class="link small" onClick=${() => upS(n => { (n.bonuses ||= []).push({ month: 12, amount: 100 }) })}>＋ 賞与を足す</button></div>
      ${row('賞与の額の年', ni(S.bonusYear, v => upS(n => { n.bonusYear = v }), { step: 1, ph: String(Y) }), 'この年より後は昇給率で伸ばします', 'salary.bonusYear')}
      ${row('昇給率（%/年）', ni(S.growth, v => upS(n => { n.growth = v }), { step: 0.1 }), '', 'salary.growth')}`}
      ${row('そのほかの課税される手当（万円/年）', ni(S.extra, v => upS(n => { n.extra = v })), '', 'salary.extra')}
      ${row('給与が終わる月', html`<input type="month" value=${S.endYm || ''} onInput=${e => upS(n => { n.endYm = e.target.value || null })} />`, `空欄なら退職する年齢（${s.profile.retire_age || 65}歳）の誕生月`, 'salary.endYm')}
      <div class="field full">${lab('社会保険料の料率（本人負担・%）', 'tax.rates')}
        <div class="row-c wrap">${[['health', '健康保険'], ['care', '介護'], ['kosodate', '子育て支援金'], ['pension', '厚生年金'], ['employ', '雇用保険']].map(([k, l]) => html`<span class="small">${l} ${ni(T.rates?.[k], v => upT(n => { n.rates = { ...(n.rates || {}), [k]: v } }), { w: 64, ph: String(R[k]) })}</span>`)}</div>
        <div class="hint">空欄は協会けんぽ東京（2026年度）の料率。会社の健保組合の料率に合わせると、源泉徴収票の社会保険料に近づきます。</div></div>
      <div class="field full">${lab('生命保険料（1年に払う額・円）', 'tax.lifeIns')}
        <div class="row-c wrap">${[['generalNew', '一般（新）'], ['generalOld', '一般（旧）'], ['pensionNew', '個人年金（新）'], ['pensionOld', '個人年金（旧）'], ['medical', '介護医療']].map(([k, l]) => html`<span class="small">${l} ${ni(T.lifeIns?.[k], v => upT(n => { n.lifeIns = { ...(n.lifeIns || {}), [k]: v } }), { w: 90 })}</span>`)}</div>
        <div class="hint">2011年までの契約は旧制度。控除は所得税12万・住民税7万まで。</div></div>
      ${row('地震保険料（円/年）', ni(T.quake, v => upT(n => { n.quake = v })), '', 'tax.quake')}
      ${row('医療費（円/年）', ni(T.medical, v => upT(n => { n.medical = v })), '10万円（所得の5%）を超えた分が控除', 'tax.medical')}
      ${row('パートナーの給与（額面・万円/年）', ni(T.spouseIncome, v => upT(n => { n.spouseIncome = v })), html`配偶者控除・配偶者特別控除の判定にだけ使います（本人の所得が1,000万円を超える年は控除なし）。<b>見通しの収入には入りません</b>。世帯の収入としてのパートナーの給与は${Ref('plan')}の収入の表で決めます`, 'tax.spouseIncome')}
      ${row('ふるさと納税（毎年・万円）', ni(T.furusatoDefault, v => upT(n => { n.furusatoDefault = v })), '空欄ならしない。上限は、このタブの上の「ふるさと納税の上限（目安）」で確かめてください', 'tax.furusatoDefault')}
      ${row('住宅ローン控除の最後の年分', ni(T.housingUntil, v => upT(n => { n.housingUntil = v }), { step: 1, ph: hu ? String(hu) : '' }), '入居の年から10年（2019/10〜2020年の入居などは13年）', 'tax.housingUntil')}
      ${row('住宅ローン控除の上限（万円/年）', ni(T.housingCap, v => upT(n => { n.housingCap = v }), { ph: '40' }), '年末残高×1%と、この額の小さいほう', 'tax.housingCap')}
      <div class="field full"><label>源泉徴収票の実績（検算用・円）</label>
        <table class="tbl edit small"><thead><tr><th>年</th><th class="num">支払金額</th><th class="num">社会保険料等の金額</th><th class="num">源泉徴収税額</th><th></th></tr></thead><tbody>
          ${(S.history || []).map((h, i) => html`<tr><td>${ni(h.year, v => upS(n => { n.history[i].year = v }), { step: 1, w: 64 })}</td><td>${ni(h.pay, v => upS(n => { n.history[i].pay = v }), { w: 110 })}</td><td>${ni(h.social, v => upS(n => { n.history[i].social = v }), { w: 100 })}</td><td>${ni(h.withheld, v => upS(n => { n.history[i].withheld = v }), { w: 100 })}</td><td><button class="icon-btn" onClick=${() => upS(n => { n.history.splice(i, 1) })}>✕</button></td></tr>`)}
        </tbody></table>
        <button class="link small" onClick=${() => upS(n => { (n.history ||= []).push({ year: Y - 1 }) })}>＋ 年を足す</button></div>
    </div>
  <//>`
}
