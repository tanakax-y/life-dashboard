// お金：個人のバランスシート・将来キャッシュフロー・モンテカルロ（ツインが1,000通りの未来を生きる）・前提の編集
import { html, useState, useMemo, useEffect, todayKey, fmtDate, keyToDate, man, pct, round, uuid, cls, ageAt, sum, birthdayIssue, isExpected } from '../lib.js'
import { useStore, api } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, Modal, useLocal, go, Stat } from '../ui.js'
import { Icon } from '../icons.js'
import { LineChart, Columns, Donut, Spark, manTick, BalanceBars } from '../charts.js'
import { financialAssets, latestBalances, isFxAccount, EDU_COURSES, EDU_COST, EXPENSE_TYPES, schoolStage, defaultPlan, EDU_UNIT, JUKU_LABEL, UNIV_KEYS, defaultEduDetail, eduDetailYear, WHATIF_TYPES } from '../sim.js'
import { KIND_LABEL } from '../analysis.js'
import { useSim, computeSim, currentPlan } from '../derived.js'
import { stripLinked } from '../policies.js'
import { LivingFromBook } from './money-living.js'
import { PeopleIssues } from './common.js'
import { useFin } from '../store.js'
import { Kakei, Daily, TxBrowser } from './money-kakei.js'
import { Assets } from './money-assets.js'
import { Imports } from './money-import.js'
import { LoanTab } from './money-loan.js'
import { Future, HousingCard, BucketsCard } from './money-future.js'
import { Espp } from './money-espp.js'
import { Dc } from './money-dc.js'
import { AssetBook } from './money-book.js'
import { IncomeTax } from './money-income.js'
import { SalarySheet } from './money-salary.js'
import { Payout } from './money-payout.js'
import { Benefits } from './money-benefits.js'
import { Subs } from './money-subs.js'
import { RecordModal, AccountModal, detailLines, unitText, lineAsOf } from './money-record.js'
import { man1 } from '../fin.js'

const KIND_COLOR = { cash: 'var(--s1)', fx: 'var(--s2)', invest: 'var(--s3)', pension: 'var(--s7)', realestate: 'var(--s4)', insurance: 'var(--s5)', other: 'var(--s6)', loan: 'var(--s8)', debt: 'var(--s2)' }
const KLABEL = { ...KIND_LABEL, cash: '現預金（円）', fx: '外貨預金' }
const ageFmt = v => `${v}歳`
const manAxis = manTick

const FIN_TABS = ['kakei', 'tx', 'daily', 'subs', 'assets', 'espp', 'dc', 'import']
// 2段のタブ：いまの記録／これからの見通し。前の「キャッシュフロー」「シミュレーション」は「将来の見通し」に
const TAB_NOW = [['bs', 'バランスシート'], ['kakei', '家計'], ['tx', '明細'], ['daily', '毎日の支出'], ['subs', 'サブスク'], ['assets', '資産の区分'], ['espp', '持株会'], ['dc', 'DC'], ['import', '取り込み']]
const TAB_FUT = [['future', '将来の見通し'], ['income', '収入と税'], ['salary', '年収シート'], ['payout', '老後の受け取り'], ['benefits', '子育ての給付'], ['loan', '住宅ローン'], ['plan', '前提']]
const TAB_ALIAS = { cf: 'future', mc: 'future' }
export function Money({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('money.tab', 'bs')
  const t0 = sub || tab, t = TAB_ALIAS[t0] || t0
  const sim = useSim(s)
  const fin = FIN_TABS.includes(t)
  const finReady = useFin()
  const pick = k => { setTab(k); if (sub) go('money') }
  return html`<div class="page">
    <${PageHead} title="お金・キャッシュフロー" sub=${fin ? '家計（円）と資産の区分・持株会（万円）。取り込みはブラウザの中で読み、確認してから保存します' : 'いまの資産（バランスシート）と、これからの収支を一続きで見る。金額の単位は万円'} />
    <${PeopleIssues} s=${s} />
    <div class="tab-groups">
      <div class="tab-group"><span class="tg-label">いまの記録</span><${Tabs} tabs=${TAB_NOW} value=${t} onChange=${pick} /></div>
      <div class="tab-group"><span class="tg-label">これからの見通し</span><${Tabs} tabs=${TAB_FUT} value=${t} onChange=${pick} /></div>
    </div>
    ${t !== 'plan' && planDraft.p && html`<div class="card setup warn"><div><b>前提に保存していない変更があります</b><p class="sub">ほかのタブの計算は保存済みの前提を使うため、まだ反映されていません。</p></div><button class="btn" onClick=${() => pick('plan')}>前提に戻って保存</button></div>`}
    ${sim.plan.sample && t === 'future' && html`<div class="card setup"><div><b>前提はまだサンプル値です</b><p class="sub">収入・生活費・年金などをご自身の数字に変えると、ツインがあなたの未来に近づきます。</p></div><button class="btn" onClick=${() => pick('plan')}>前提を編集</button></div>`}
    ${t === 'bs' && html`<${BalanceSheet} s=${s} sim=${sim} />`}
    ${t === 'future' && html`<${Future} s=${s} sim=${sim} />`}
    ${t === 'income' && html`<${IncomeTax} s=${s} sim=${sim} />`}
    ${t === 'salary' && html`<${SalarySheet} s=${s} sim=${sim} />`}
    ${t === 'payout' && html`<${Payout} s=${s} sim=${sim} />`}
    ${t === 'benefits' && html`<${Benefits} s=${s} sim=${sim} />`}
    ${t === 'loan' && html`<${LoanTab} s=${s} />`}
    ${t === 'plan' && html`<${PlanEditor} s=${s} sim=${sim} />`}
    ${fin && !finReady && (s.finError ? html`<div class="card errbox"><b>家計のデータを読み込めませんでした</b><p>${s.finError}</p></div>` : html`<div class="loading">家計のデータを読み込み中…</div>`)}
    ${fin && finReady && t === 'kakei' && html`<${Kakei} s=${s} />`}
    ${fin && finReady && t === 'tx' && html`<${TxBrowser} s=${s} />`}
    ${fin && finReady && t === 'daily' && html`<${Daily} s=${s} />`}
    ${fin && finReady && t === 'subs' && html`<${Subs} s=${s} />`}
    ${fin && finReady && t === 'assets' && html`<${AssetBook} s=${s} /><${Assets} s=${s} />`}
    ${fin && finReady && t === 'espp' && html`<${Espp} s=${s} />`}
    ${fin && finReady && t === 'dc' && html`<${Dc} s=${s} />`}
    ${fin && finReady && t === 'import' && html`<${Imports} s=${s} />`}
    <p class="hint">※ この画面は自分の数字で将来を試算するための道具で、特定の金融商品や投資判断をすすめるものではありません。</p>
  </div>`
}

/* ================= バランスシート ================= */
function BalanceSheet({ s, sim }) {
  const [rec, setRec] = useState(false)
  const [acc, setAcc] = useState(null)
  const [open, setOpen] = useState({})
  const accounts = s.ld_accounts.filter(a => !a.archived)
  const lb = latestBalances(s.ld_accounts, s.ld_balances)
  const fa = sim.fa
  const dates = [...new Set(s.ld_balances.map(b => b.as_of))].sort()
  // 日付ごとの純資産（その日までの最新残高で）
  const trend = useMemo(() => {
    const cur = {}; const out = []
    const byDate = {}; for (const b of s.ld_balances) (byDate[b.as_of] ||= []).push(b)
    for (const d of dates) {
      for (const b of byDate[d]) cur[b.account_id] = Number(b.amount)
      let net = 0, fin = 0
      for (const a of s.ld_accounts) { const v = cur[a.id]; if (v == null) continue; if (a.kind === 'loan' || a.kind === 'debt') net -= v; else { net += v; if (a.kind !== 'realestate') fin += v } }
      out.push({ x: keyToDate(d).getTime(), d, net, fin })
    }
    return out
  }, [s.ld_balances, s.ld_accounts])
  const prev = trend[trend.length - 2], last = trend[trend.length - 1]
  // 断面：月ごとの最後の記録日（新しい順）。選んだ日までの最新残高で科目の内訳を出す
  const [at, setAt] = useState('')
  const snaps = useMemo(() => { const m = {}; for (const d of dates) m[d.slice(0, 7)] = d; return Object.values(m).sort().reverse() }, [dates.join()])
  const balAt = key => latestBalances(s.ld_accounts, key ? s.ld_balances.filter(b => b.as_of <= key) : s.ld_balances)
  const atKey = at || snaps[0] || ''
  const lbAt = at ? balAt(at) : lb
  const prevKey = snaps[snaps.indexOf(atKey) + 1]
  const lbPrev = prevKey ? balAt(prevKey) : {}
  const byKind = {}
  for (const a of accounts) { const v = lbAt[a.id]?.amount; if (v == null || a.kind === 'loan' || a.kind === 'debt') continue; const k = isFxAccount(a) ? 'fx' : a.kind; byKind[k] = (byKind[k] || 0) + Number(v) }
  const totAt = Object.values(byKind).reduce((x, v) => x + v, 0)
  const debtAt = accounts.filter(a => a.kind === 'loan' || a.kind === 'debt').reduce((x, a) => x + Number(lbAt[a.id]?.amount || 0), 0)
  const snapLabel = d => `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月（${Number(d.slice(5, 7))}/${Number(d.slice(8))}）`
  const seed = () => api.addMany('ld_accounts', [['普通預金', 'cash'], ['定期預金', 'cash'], ['NISA', 'invest'], ['特定口座', 'invest'], ['確定拠出年金（DC）', 'pension'], ['自宅', 'realestate'], ['住宅ローン', 'loan']].map(([name, kind]) => ({ name, kind, archived: false })))
  if (!accounts.length) return html`<${Empty} icon="🏦" title="個人のバランスシート" text="預金・投資・年金・自宅・ローンなどの科目を作り、ときどき残高を記録します。純資産の推移と、キャッシュフローの出発点になります。"
    action=${html`<div class="row-c"><button class="btn" onClick=${seed}>よく使う科目をまとめて作る</button><button class="btn ghost" onClick=${() => setAcc({ kind: 'cash' })}>1つずつ作る</button></div>`} />
    ${acc && html`<${AccountModal} value=${acc} balances=${s.ld_balances} onClose=${() => setAcc(null)} />`}`
  return html`
    <div class="stats">
      <${Stat} label="純資産" value=${man(fa.net)} delta=${prev ? man(last.net - prev.net, { sign: true }) : null} good=${prev ? last.net >= prev.net : null} sub=${prev ? `前回（${fmtDate(prev.d)}）比` : ''} />
      <${Stat} label="総資産" value=${man(fa.total)} />
      <${Stat} label="負債" value=${man(fa.debt)} />
      <${Stat} label="金融資産（自宅を除く）" value=${man(fa.fin)} sub="シミュレーションの出発点" />
      <${Stat} label="現預金（円）" value=${man(fa.cash)} sub=${[sim.flows[0] ? `生活費の ${round(fa.cash / (sim.flows[0].expense / 12), 1)}ヶ月分` : '', fa.fx ? `ほかに外貨預金 ${man(fa.fx)}` : ''].filter(Boolean).join('・')} />
    </div>
    <${NetWorthChart} s=${s} onRecord=${() => setRec(true)} onPick=${r => { const d = snaps.find(x => x.startsWith(r.ym)); if (d) { setAt(d === snaps[0] ? "" : d); document.getElementById("bs-table")?.scrollIntoView({ behavior: "smooth", block: "start" }) } }} />
    <div class="grid g-2-1">
      ${BsTableFn()}
      <${Card} title="資産の内訳" sub=${at ? `${snapLabel(at)}の断面` : 'いま（最新の記録）'}>
        <div style="display:grid;place-items:center"><${Donut} parts=${Object.entries(byKind).map(([k, v]) => ({ label: KLABEL[k], value: v, color: KIND_COLOR[k] }))} center=${man(totAt)} sub="総資産" size=${170} fmt=${v => man(v)} /></div>
        <ul class="legend-list">${Object.entries(byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => html`<li><i style=${{ background: KIND_COLOR[k] }}></i><span>${KLABEL[k]}</span><b>${man(v)}</b><small class="muted">${pct(v / totAt)}</small></li>`)}</ul>
        <p class="muted small" style="margin-top:8px">負債 ${man(debtAt)}・純資産 ${man(totAt - debtAt)}</p>
      <//>
    </div>
    <p class="hint">住宅ローンは「住宅ローン」のタブで返済を計算し、将来の見通しでは返済額を住宅関連費（支出）に、残高を純資産から差し引いて出します。金融資産（出発点）からは差し引いていません。</p>
    ${rec && html`<${RecordModal} s=${s} onClose=${() => setRec(false)} />`}
    ${acc && html`<${AccountModal} value=${acc} balances=${s.ld_balances} onClose=${() => setAcc(null)} />`}`
  function BsTableFn() { return html`<${Card} id="bs-table" title="科目" sub=${at ? `${snapLabel(at)}時点の残高（その日までの最新の記録）` : '最新の残高'} pad=${false} right=${html`<select class="small" value=${at} onChange=${e => setAt(e.target.value)} title="いつの断面を見るか"><option value="">いま（最新）</option>${snaps.map(d => html`<option value=${d} selected=${at === d}>${snapLabel(d)}</option>`)}</select><button class="btn small ghost" onClick=${() => setAcc({ kind: 'cash' })}><${Icon} name="plus" size="14" /> 科目</button><button class="btn small" onClick=${() => setRec(true)}>残高を記録</button>`}>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>科目</th><th>種類</th><th class="num">${at ? '残高' : '最新残高'}</th><th class="num" title=${prevKey ? `${snapLabel(prevKey)}との差` : ''}>前の月との差</th><th>記録日</th><th>推移</th></tr></thead>
        <tbody>${accounts.map(a => { const hist = s.ld_balances.filter(b => b.account_id === a.id && (!at || b.as_of <= at)).map(b => Number(b.amount)); const neg = a.kind === 'loan' || a.kind === 'debt'; const v = lbAt[a.id], pv = lbPrev[a.id]; const dl = (a.meta?.lines?.length || v?.detail?.lines) ? detailLines(a, v) : null; const lines = dl && dl.length && v?.detail?.lines ? dl : null; const dv = v && pv ? Number(v.amount) - Number(pv.amount) : null; return html`<tr class="click" onClick=${() => setAcc(a)}>
          <td>${lines ? html`<button class="link small tgl" onClick=${e => { e.stopPropagation(); setOpen({ ...open, [a.id]: !open[a.id] }) }} aria-label="内訳">${open[a.id] ? '▾' : '▸'}</button>` : ''}<i class="sw" style=${{ background: KIND_COLOR[a.kind] }}></i>${a.name}${!lines && v?.detail ? html` <small class="muted">${unitText(detailLines(a, v)[0], detailLines(a, v)[0])}</small>` : ''}</td><td class="muted">${KIND_LABEL[a.kind]}</td>
          <td class=${cls('num', neg && 'neg')}>${v ? (neg ? '−' : '') + man(v.amount) : '—'}</td>
          <td class=${cls('num small', dv != null && dv !== 0 && ((dv > 0) !== neg ? 'pos' : 'neg'))}>${dv == null || Math.abs(dv) < 0.005 ? '' : (neg ? (dv > 0 ? '−' : '＋') + man(Math.abs(dv)) : man(dv, { sign: true }))}</td>
          <td class=${cls('muted', v && at && v.as_of.slice(0, 7) !== at.slice(0, 7) && 'warn')} title=${v && at && v.as_of.slice(0, 7) !== at.slice(0, 7) ? 'この月の記録がないので、それより前の最新の記録' : ''}>${v ? fmtDate(v.as_of) : ''}</td>
          <td><${Spark} values=${hist.slice(-12)} color=${KIND_COLOR[a.kind]} width=${90} height=${24} /></td></tr>
          ${lines && open[a.id] && lines.map(l => html`<tr class="sub-line"><td><span class="ind">${l.name}</span> <small class="muted">${unitText(l, l)}</small></td><td class="muted small">${l.ccy !== 'JPY' ? `${l.ccy}建て` : ''}</td><td class="num small">${l.yen != null ? man1(l.yen) : '—'}</td><td></td><td class="muted small">${(() => { const ld = lineAsOf(v, (v.detail.lines || []).find(x => x.id === l.id)); return ld && ld !== v.as_of ? html`<span class="warn-i" title="この内訳は前の記録の値を引き継いでいます">${fmtDate(ld)}</span><br />` : '' })()}${v.detail.fx?.[l.ccy] ? `1${l.ccy}＝${v.detail.fx[l.ccy]}円` : ''}</td><td></td></tr>`)}` })}</tbody>
      </table></div>
    <//>` }
}
/* 純資産の推移：月末ごとに、資産を種類別に上へ・負債を下へ積み、ネット資産と合計を線で重ねる */
const NW_GROUPS = [
  { key: 'yen', label: '円預金', color: '#7fb0e6', test: a => a.kind === 'cash' && !/外貨|USD|HKD|ドル/i.test(a.name) },
  { key: 'fx', label: '外貨預金', color: 'var(--s2)', test: a => a.kind === 'cash' && /外貨|USD|HKD|ドル/i.test(a.name) },
  { key: 'inv', label: '投資', color: '#a3a7ae', test: a => a.kind === 'invest' && !/持株/.test(a.name) },
  { key: 'dc', label: 'DC（確定拠出年金）', color: 'var(--s4)', test: a => a.kind === 'pension' },
  { key: 'espp', label: '持株', color: 'var(--s1)', test: a => a.kind === 'invest' && /持株/.test(a.name) },
  { key: 'ins', label: '保険', color: 'var(--s6)', test: a => a.kind === 'insurance' },
  { key: 'other', label: 'その他の資産', color: 'var(--s7)', test: a => a.kind === 'other' },
  { key: 'home', label: '自宅', color: 'var(--s5)', test: a => a.kind === 'realestate', off: true },
  { key: 'loan', label: '住宅ローン', color: 'var(--s8)', neg: true, test: a => a.kind === 'loan' },
  { key: 'debt', label: 'その他の負債', color: '#f0a3a3', neg: true, test: a => a.kind === 'debt' },
]
const NW_RANGES = [['1y', '1年'], ['3y', '3年'], ['5y', '5年'], ['10y', '10年'], ['all', 'すべて']]
function NetWorthChart({ s, onRecord, onPick }) {
  const [range, setRange] = useLocal('bs.range', '5y')
  const [off, setOff] = useLocal('bs.off', Object.fromEntries(NW_GROUPS.filter(g => g.off).map(g => [g.key, true])))
  const [showNet, setShowNet] = useLocal('bs.showNet', true)
  const [showTotal, setShowTotal] = useLocal('bs.showTotal', true)
  // 月末ごとの残高（その月までの最新の記録）を種類別に
  const months = useMemo(() => {
    const groupOf = Object.fromEntries(s.ld_accounts.map(a => [a.id, NW_GROUPS.find(g => g.test(a))?.key]))
    const bs = [...s.ld_balances].sort((a, b) => (a.as_of < b.as_of ? -1 : 1))
    if (!bs.length) return []
    const ym = d => d.slice(0, 7)
    const first = ym(bs[0].as_of), last = ym(bs[bs.length - 1].as_of)
    const out = [], cur = {}
    let i = 0
    for (let y = Number(first.slice(0, 4)), m = Number(first.slice(5)); `${y}-${String(m).padStart(2, '0')}` <= last; m === 12 ? (y++, m = 1) : m++) {
      const key = `${y}-${String(m).padStart(2, '0')}`
      while (i < bs.length && ym(bs[i].as_of) <= key) { cur[bs[i].account_id] = Number(bs[i].amount); i++ }
      const values = {}
      for (const [id, v] of Object.entries(cur)) { const g = groupOf[id]; if (g) values[g] = (values[g] || 0) + v }
      out.push({ ym: key, label: `${y % 100}/${m}`, title: `${y}年${m}月末`, values })
    }
    return out
  }, [s.ld_balances, s.ld_accounts])
  const present = NW_GROUPS.filter(g => months.some(r => r.values[g.key]))
  const on = present.filter(g => !off[g.key])
  const years = { '1y': 1, '3y': 3, '5y': 5, '10y': 10 }[range]
  const view = years ? months.slice(-(years * 12 + 1)) : months
  const total = view.map(r => on.filter(g => !g.neg).reduce((a, g) => a + (r.values[g.key] || 0), 0))
  const net = view.map((r, i) => total[i] - on.filter(g => g.neg).reduce((a, g) => a + (r.values[g.key] || 0), 0))
  const lines = [showNet && { label: 'ネット資産', color: 'var(--text)', marker: 'dot', values: net }, showTotal && { label: '合計（資産）', color: 'var(--s7)', marker: 'x', values: total }].filter(Boolean)
  const check = (checked, onChange, color, label, kind) => html`<label class="lg-check"><input type="checkbox" checked=${checked} onChange=${e => onChange(e.target.checked)} /><i class=${kind || ''} style=${{ background: color }}></i>${label}</label>`
  return html`<${Card} title="純資産の推移" sub="月末の残高（万円）。資産を上に、負債を下に積み、線はチェックした項目で計算。棒を押すとその月の科目の内訳" right=${html`<button class="btn small" onClick=${onRecord}>残高を記録</button>`}>
    <div class="toolbar"><${Tabs} small tabs=${NW_RANGES} value=${range} onChange=${setRange} /></div>
    <div class="legend lg-checks">
      ${present.map(g => check(!off[g.key], v => setOff({ ...off, [g.key]: !v }), g.color, g.label))}
      ${check(showNet, setShowNet, 'var(--text)', 'ネット資産', 'ln')}
      ${check(showTotal, setShowTotal, 'var(--s7)', '合計（資産）', 'ln')}
    </div>
    <${BalanceBars} keys=${on} rows=${view} lines=${lines} height=${320} yFmt=${manAxis} onPick=${onPick} />
  <//>`
}

/* ================= 前提の編集 ================= */
/* 教育費：子どもごと。進路の段階・塾・受験・大学・自宅外を選び、年度ごとの内訳を見る */
const STAGE_OPT = { kinder: [['public', '公立'], ['private', '私立'], ['none', '通わない（保育園など）']], elem: [['public', '公立'], ['private', '私立']], jh: [['public', '公立'], ['private', '私立']], hs: [['public', '公立'], ['private', '私立']] }
function EduChild({ k, p, upd }) {
  const d = p.education?.detail?.[k.id]
  const status = !k.birthday ? html`<small class="neg">誕生日が未登録</small>` : birthdayIssue(k.birthday) ? html`<small class="neg">⚠ 誕生日が${birthdayIssue(k.birthday)}（教育費は計算していません）</small>` : isExpected(k.birthday) ? html`<small class="muted">誕生予定</small>` : html`<small class="muted">${ageAt(k.birthday)}歳・${schoolStage(k.birthday, new Date().getFullYear()).label}</small>`
  const setD = f => upd(n => { n.education.detail = n.education.detail || {}; const x = n.education.detail[k.id] || defaultEduDetail(n.education.courses?.[k.id]); f(x); n.education.detail[k.id] = x })
  if (!d) return html`<div class="edu-kid"><div class="edu-h"><b>${k.name}</b>${status}</div>
    <div class="row-c" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">
      <select value=${p.education?.courses?.[k.id] || 'public'} onChange=${e => upd(n => { n.education.courses = { ...(n.education.courses || {}), [k.id]: e.target.value } })}>${Object.entries(EDU_COURSES).map(([c, v]) => html`<option value=${c} selected=${(p.education?.courses?.[k.id] || 'public') === c}>${v.label}</option>`)}</select>
      <button class="btn small" onClick=${() => setD(() => {})}>くわしく設定する（塾・受験・大学の種類など）</button></div></div>`
  const sel = (val, opts, on) => html`<select value=${val} onChange=${e => on(e.target.value)}>${opts.map(([v, l]) => html`<option value=${v} selected=${val === v}>${l}</option>`)}</select>`
  const num = (val, on, unit, w = 70) => html`<span class="inp-u sm"><input type="number" style=${{ width: `${w}px` }} value=${val ?? ''} onInput=${e => on(e.target.value === '' ? null : Number(e.target.value))} /><span>${unit}</span></span>`
  const jukuOpts = st => Object.keys(EDU_UNIT.juku[st]).concat('custom').map(x => [x, JUKU_LABEL[x]])
  const years = (() => {
    if (!k.birthday || birthdayIssue(k.birthday)) return []
    const y0 = new Date().getFullYear(), out = []
    for (let y = y0; y < y0 + 30; y++) { const r = eduDetailYear(k, y, d, p.education?.unit); if (r.total > 0 || out.length) out.push({ y, ...r }); if (out.length && r.total === 0 && y > y0 + 1) break }
    while (out.length && out[out.length - 1].total === 0) out.pop()
    return out
  })()
  const sum = key => years.reduce((a, r) => a + r[key], 0)
  const grades = { elem: [1, 2, 3, 4, 5, 6], jh: [1, 2, 3], hs: [1, 2, 3] }
  return html`<div class="edu-kid"><div class="edu-h"><b>${k.name}</b>${status}<span style="flex:1"></span><button class="link small" onClick=${() => { if (confirm('くわしい設定をやめて、コースの選択に戻しますか？')) upd(n => { delete n.education.detail[k.id] }) }}>コースの選択に戻す</button></div>
    <div class="edu-grid">
      <div><label>幼稚園</label>${sel(d.kinder, STAGE_OPT.kinder, v => setD(x => { x.kinder = v }))}</div>
      <div><label>小学校</label>${sel(d.elem, STAGE_OPT.elem, v => setD(x => { x.elem = v }))}</div>
      <div><label>中学校</label>${sel(d.jh, STAGE_OPT.jh, v => setD(x => { x.jh = v; if (v === 'private' && x.juku.elem === 'avg') x.juku.elem = 'jh_exam'; if (v === 'private' && x.hs === 'private' && x.juku.jh === 'hs_exam') x.juku.jh = 'avg' }))}</div>
      <div><label>高校</label>${sel(d.hs, STAGE_OPT.hs, v => setD(x => { x.hs = v; if (x.jh === 'private' && v === 'private' && x.juku.jh === 'hs_exam') x.juku.jh = 'avg' }))}${d.jh === 'private' && d.hs === 'private' && html`<small class="muted">中高一貫（高校受験なし）</small>`}</div>
      <div><label>大学</label>${sel(d.univ, UNIV_KEYS.map(u => [u, u === 'none' ? '進学しない' : EDU_UNIT.univ[u].label]), v => setD(x => { x.univ = v; if (v !== 'none' && x.juku.hs === 'none') x.juku.hs = 'univ_exam' }))}</div>
      <div><label>大学院（修士2年）</label>${sel(d.grad ? '1' : '', [['', '行かない'], ['1', '行く']], v => setD(x => { x.grad = !!v }))}</div>
      <div><label>塾（小学校）</label>${sel(d.juku.elem, jukuOpts('elem'), v => setD(x => { x.juku.elem = v }))}</div>
      <div><label>塾（中学）</label>${sel(d.juku.jh, jukuOpts('jh'), v => setD(x => { x.juku.jh = v }))}</div>
      <div><label>塾・予備校（高校）</label>${sel(d.juku.hs, jukuOpts('hs'), v => setD(x => { x.juku.hs = v }))}</div>
      <div><label>習い事・スポーツなど</label>${sel(d.lessons ? '1' : '', [['1', '入れる（平均的な額）'], ['', '入れない']], v => setD(x => { x.lessons = !!v }))}</div>
      ${d.jh === 'private' && html`<div><label>中学受験の受験校数</label>${num(d.jhSchools, v => setD(x => { x.jhSchools = v }), '校')}</div>`}
      ${!(d.jh === 'private' && d.hs === 'private') && html`<div><label>高校受験の私立併願</label>${num(d.hsPrivateSchools, v => setD(x => { x.hsPrivateSchools = v }), '校')}</div>`}
      ${d.univ !== 'none' && html`<div><label>大学受験の私立の受験数</label>${num(d.univPrivateSchools, v => setD(x => { x.univPrivateSchools = v }), '校')}</div>`}
      ${d.univ !== 'none' && html`<div><label>大学は自宅外</label>${sel(d.away ? '1' : '', [['', '自宅から'], ['1', '自宅外（仕送り）']], v => setD(x => { x.away = !!v }))}${d.away && html`<span style="margin-top:4px">${num(d.awayMonthly ?? EDU_UNIT.away.monthly, v => setD(x => { x.awayMonthly = v }), '万円/月')}</span>`}</div>`}
    </div>
    ${['elem', 'jh', 'hs'].some(st => d.juku[st] === 'custom') && html`<div class="edu-custom">${['elem', 'jh', 'hs'].filter(st => d.juku[st] === 'custom').map(st => html`<div><b class="small">${{ elem: '小', jh: '中', hs: '高' }[st]}学校の塾（万円/年）</b>${grades[st].map(g => html`<span class="inp-u sm"><span>${{ elem: '小', jh: '中', hs: '高' }[st]}${g}</span><input type="number" style="width:60px" value=${d.jukuCustom?.[`${st}${g}`] ?? ''} onInput=${e => setD(x => { x.jukuCustom = { ...(x.jukuCustom || {}), [`${st}${g}`]: Number(e.target.value) || 0 } })} /></span>`)}</div>`)}</div>`}
    ${years.length > 0 && html`<details class="edu-years"><summary>年度ごとの内訳（今の金額・インフレ前）：これから合計 <b>${Math.round(sum('total')).toLocaleString()}万円</b><span class="muted">（学校 ${Math.round(sum('school') + sum('entry'))}・塾 ${Math.round(sum('juku'))}・受験 ${Math.round(sum('exam'))}・大学 ${Math.round(sum('univ'))}・仕送り ${Math.round(sum('away'))}・習い事 ${Math.round(sum('lessons'))}）</span></summary>
      <div class="tbl-wrap"><table class="tbl small"><thead><tr><th>年度</th><th>学年</th><th class="num">学校</th><th class="num">入学時</th><th class="num">塾</th><th class="num">受験料</th><th class="num">大学</th><th class="num">仕送り</th><th class="num">習い事</th><th class="num">合計</th></tr></thead>
        <tbody>${years.map(r => html`<tr><td>${r.y}</td><td>${r.label}</td>${['school', 'entry', 'juku', 'exam', 'univ', 'away', 'lessons'].map(c => html`<td class="num">${r[c] ? round(r[c], 1) : ''}</td>`)}<td class="num b">${round(r.total, 1)}</td></tr>`)}</tbody></table></div></details>`}
  </div>`
}
// 単価（目安）を見る・直す
function EduUnits({ p, upd }) {
  const u = p.education?.unit || {}
  const get = (path, def) => path.reduce((o, k) => (o == null ? undefined : o[k]), u) ?? def
  const set = (path, v) => upd(n => { n.education.unit = n.education.unit || {}; let o = n.education.unit; for (const k of path.slice(0, -1)) o = o[k] = o[k] || {}; o[path[path.length - 1]] = v })
  const inp = (path, def) => html`<input type="number" step="0.1" class="cell-in num" value=${get(path, def)} onInput=${e => set(path, e.target.value === '' ? undefined : Number(e.target.value))} />`
  const sc = EDU_UNIT.school
  return html`<details class="small" style="margin-top:10px"><summary class="muted">単価（目安・万円）を見る・直す — 出典：文部科学省「令和5年度 子供の学習費調査」、国公立・私立大学の学生納付金、大手塾の例</summary>
    <div class="tbl-wrap"><table class="tbl small edit"><thead><tr><th>学校（1年あたり、学校教育費＋給食）</th><th class="num">公立</th><th class="num">私立</th></tr></thead><tbody>
      ${[['kinder', '幼稚園'], ['elem', '小学校'], ['jh', '中学校'], ['hs', '高校']].map(([k, l]) => html`<tr><td>${l}</td><td>${inp(['school', k, 'public'], sc[k].public)}</td><td>${inp(['school', k, 'private'], sc[k].private)}</td></tr>`)}
    </tbody></table></div>
    <div class="tbl-wrap"><table class="tbl small edit"><thead><tr><th>大学</th><th class="num">授業料/年</th><th class="num">施設費/年</th><th class="num">入学金</th><th class="num">年数</th></tr></thead><tbody>
      ${Object.entries(EDU_UNIT.univ).map(([k, v]) => html`<tr><td>${v.label}</td><td>${inp(['univ', k, 'tuition'], v.tuition)}</td><td>${inp(['univ', k, 'facility'], v.facility)}</td><td>${inp(['univ', k, 'entry'], v.entry)}</td><td>${inp(['univ', k, 'years'], v.years)}</td></tr>`)}
    </tbody></table></div>
    <p class="muted">塾の目安（万円/年）：中学受験塾 小4 ${EDU_UNIT.juku.elem.jh_exam[3]}・小5 ${EDU_UNIT.juku.elem.jh_exam[4]}・小6 ${EDU_UNIT.juku.elem.jh_exam[5]}（夏期・冬期講習、模試込み）／高校受験 中1〜3 ${EDU_UNIT.juku.jh.hs_exam.join('・')}／大学受験 高1〜3 ${EDU_UNIT.juku.hs.univ_exam.join('・')}。受験料：私立中 ${EDU_UNIT.exam.jhPrivate}万/校・私立高 ${EDU_UNIT.exam.hsPrivate}万/校・共通テスト ${EDU_UNIT.exam.univCommon}万・国公立二次 ${EDU_UNIT.exam.univNational2}万・私立大 ${EDU_UNIT.exam.univPrivate}万/校＋交通・宿泊 ${EDU_UNIT.exam.univTravel}万。塾の額が違うときは「自分で入れる」で学年ごとに。</p>
  </details>`
}

// 前提の下書き：タブを移っても捨てない（ほかのタブは保存済みの前提で計算するので、未保存のときは知らせる）
const planDraft = { p: null }
function PlanEditor({ s, sim }) {
  const [p, setP0] = useState(() => planDraft.p || JSON.parse(JSON.stringify(sim.plan)))
  const [dirty, setDirty0] = useState(!!planDraft.p)
  const setP = f => setP0(o => { const n = typeof f === 'function' ? f(o) : f; planDraft.p = n; return n })
  const setDirty = d => { setDirty0(d); if (!d) planDraft.p = null }
  const upd = f => { setP(o => { const n = JSON.parse(JSON.stringify(o)); f(n); return n }); setDirty(true) }
  const save = () => { const params = stripLinked(JSON.parse(JSON.stringify({ ...p, sample: false }))); if (sim.row) api.update('ld_cf_plans', sim.row.id, { params }); else api.add('ld_cf_plans', { name: '基本プラン', params, is_default: true }); setDirty(false) }
  const discard = () => { if (confirm('保存していない変更を捨てて、保存済みの前提に戻しますか？')) { planDraft.p = null; setP0(JSON.parse(JSON.stringify(sim.plan))); setDirty0(false) } }
  const reset = () => { if (confirm('前提をサンプルの初期値に戻しますか？（保存するまで反映されません）')) { setP(defaultPlan(s.profile, s.ld_people)); setDirty(true) } }
  const kids = s.ld_people.filter(x => x.relation === 'child')
  const age = ageAt(s.profile.birthday) ?? 40
  useFin() // 区分の実績（資産の区分・持株会の記録）を参考に出すため
  const preview = useMemo(() => computeSim(s, p, { mc: false }), [p, s.ld_people, s.ld_events, s.ld_trips, s.ld_accounts, s.ld_balances, s.profile, s.ld_loans])
  const N = (o, k, opt = {}) => html`<input class="cell-in num" type="number" step=${opt.step || 1} value=${o[k]} onInput=${e => upd(n => { opt.get(n)[k] = e.target.value === '' ? 0 : Number(e.target.value) })} />`
  const T = (o, k, get) => html`<input class="cell-in" value=${o[k]} onInput=${e => upd(n => { get(n)[k] = e.target.value })} />`
  return html`
    <div class="savebar ${dirty ? 'on' : ''}"><span>${dirty ? '未保存の変更があります' : sim.plan.sample ? 'いまはサンプル値です。下の数字を自分の値に直して「保存」' : '保存済み'}</span><span class="muted small">試算：${preview.det.dep ? `${preview.det.dep}歳で資産が尽きる` : `${preview.det.endAge}歳時点の資産 ${man(preview.det.endAssets)}`}・リタイア時 ${man(preview.det.atRetire)}</span><span style="flex:1"></span>${dirty && html`<button class="btn ghost small" onClick=${discard}>変更を捨てる</button>`}<button class="btn ghost small" onClick=${reset}>初期値に戻す</button><button class="btn small" disabled=${!dirty} onClick=${save}>保存</button></div>
    <div class="grid g-3">
      <${Card} title="基本">
        <div class="form">
          <div class="field"><label>シミュレーションの終わり</label><div class="inp-u"><input type="number" value=${p.endAge} onInput=${e => upd(n => { n.endAge = Number(e.target.value) })} /><span>歳</span></div></div>
          <div class="field"><label>インフレ率</label><div class="inp-u"><input type="number" step="0.1" value=${p.inflation} onInput=${e => upd(n => { n.inflation = Number(e.target.value) })} /><span>%/年</span></div></div>
          <div class="field"><label>期待リターン（運用資産全体${p.buckets ? '。区分ごとの前提があればそちらを使う' : ''}）</label><div class="inp-u"><input type="number" step="0.1" value=${p.returnMean} onInput=${e => upd(n => { n.returnMean = Number(e.target.value) })} /><span>%/年</span></div></div>
          <div class="field"><label>変動の大きさ（標準偏差）</label><div class="inp-u"><input type="number" step="0.5" value=${p.returnVol} onInput=${e => upd(n => { n.returnVol = Number(e.target.value) })} /><span>%</span></div></div>
          <div class="field full"><label>出発点の金融資産</label><div class="inp-u"><input type="number" placeholder=${`空欄ならバランスシートから（いま ${man(sim.fa.fin)}）`} value=${p.initialAssets ?? ''} onInput=${e => upd(n => { n.initialAssets = e.target.value === '' ? null : Number(e.target.value) })} /><span>万円</span></div></div>
          <label class="check full"><input type="checkbox" checked=${p.includeEvents} onChange=${e => upd(n => { n.includeEvents = e.target.checked })} /> 未来年表の出来事の「費用」を支出に入れる</label>
        </div>
      <//>
      <${Card} class="span2" title="教育費" sub="子どもの学年に合わせて自動で入ります（文部科学省「子供の学習費調査」などをもとにした目安・年額）">
        <label class="check"><input type="checkbox" checked=${p.education?.enabled} onChange=${e => upd(n => { n.education = { ...(n.education || { courses: {}, away: {} }), enabled: e.target.checked } })} /> 教育費を計算に入れる</label>
        ${!kids.length ? html`<p class="muted small" style="margin-top:8px">設定で子どもを登録すると、ここで進路を選べます。</p>` : kids.map(k => html`<${EduChild} k=${k} p=${p} upd=${upd} />`)}
        <${EduUnits} p=${p} upd=${upd} />
      <//>
    </div>
    <${Card} title="収入（手取り・万円/年）" sub=${`年齢は本人の年齢（いま ${age}歳）。伸び率は毎年の増加率`} pad=${false}>
      <div class="tbl-wrap"><table class="tbl edit">
        <thead><tr><th>名前</th><th>誰の</th><th>種類</th><th class="num">金額</th><th class="num">何歳から</th><th class="num">何歳まで</th><th class="num">伸び率%</th><th></th></tr></thead>
        <tbody>${p.incomes.map((x, i) => html`<tr>
          <td>${T(x, 'name', n => n.incomes[i])}</td>
          <td><select class="cell-in" value=${x.who} onChange=${e => upd(n => { n.incomes[i].who = e.target.value })}>${[['self', '本人'], ['partner', 'パートナー'], ['other', 'その他']].map(([k, l]) => html`<option value=${k} selected=${x.who === k}>${l}</option>`)}</select></td>
          <td><select class="cell-in" value=${x.type} onChange=${e => upd(n => { n.incomes[i].type = e.target.value })}>${[['work', '勤労'], ['pension', '年金'], ['other', 'その他']].map(([k, l]) => html`<option value=${k} selected=${x.type === k}>${l}</option>`)}</select></td>
          <td>${N(x, 'amount', { get: n => n.incomes[i] })}</td><td>${N(x, 'from', { get: n => n.incomes[i] })}</td><td>${N(x, 'to', { get: n => n.incomes[i] })}</td><td>${N(x, 'growth', { get: n => n.incomes[i], step: 0.1 })}</td>
          <td><button class="icon-btn" onClick=${() => upd(n => { n.incomes.splice(i, 1) })} aria-label="削除">✕</button></td></tr>`)}</tbody>
      </table></div>
      <div class="card-f"><button class="btn small soft" onClick=${() => upd(n => { n.incomes.push({ id: uuid(), name: '収入', who: 'self', type: 'other', amount: 0, from: age, to: age + 10, growth: 0 }) })}><${Icon} name="plus" size="14" /> 収入を追加</button></div>
    <//>
    <${LivingFromBook} s=${s} p=${p} upd=${upd} age=${age} />
    <${Card} title="支出（万円/年）" sub="インフレ連動にした項目は、インフレ率で毎年増えます。教育費・未来の出来事の費用は自動で入るので、ここには入れない" pad=${false}>
      <div class="tbl-wrap"><table class="tbl edit">
        <thead><tr><th>名前</th><th>種類</th><th class="num">金額</th><th class="num">何歳から</th><th class="num">何歳まで</th><th style="text-align:center">インフレ連動</th><th></th></tr></thead>
        <tbody>${p.expenses.map((x, i) => html`<tr>
          <td>${T(x, 'name', n => n.expenses[i])}</td>
          <td><select class="cell-in" value=${x.type} onChange=${e => upd(n => { n.expenses[i].type = e.target.value })}>${Object.entries(EXPENSE_TYPES).map(([k, l]) => html`<option value=${k} selected=${x.type === k}>${l}</option>`)}</select></td>
          <td>${N(x, 'amount', { get: n => n.expenses[i] })}</td><td>${N(x, 'from', { get: n => n.expenses[i] })}</td><td>${N(x, 'to', { get: n => n.expenses[i] })}</td>
          <td><input type="checkbox" checked=${x.inflate} onChange=${e => upd(n => { n.expenses[i].inflate = e.target.checked })} /></td>
          <td><button class="icon-btn" onClick=${() => upd(n => { n.expenses.splice(i, 1) })} aria-label="削除">✕</button></td></tr>`)}</tbody>
      </table></div>
      <div class="card-f"><button class="btn small soft" onClick=${() => upd(n => { n.expenses.push({ id: uuid(), name: '支出', type: 'other', amount: 0, from: age, to: age + 10, inflate: true }) })}><${Icon} name="plus" size="14" /> 支出を追加</button></div>
    <//>
    <${HousingCard} s=${s} p=${p} upd=${upd} sim=${preview} age=${age} />
    <${BucketsCard} s=${s} p=${p} upd=${upd} sim=${preview} />
    <${Card} title="一時的な収入・支出（万円）" sub="退職金・相続・保険の満期（＋）、住宅の頭金など（−）。未来年表の出来事の費用は自動で入ります" pad=${false}>
      <div class="tbl-wrap"><table class="tbl edit">
        <thead><tr><th>名前</th><th class="num">何歳のとき</th><th class="num">金額（＋収入／−支出）</th><th></th></tr></thead>
        <tbody>${p.oneoffs.map((x, i) => html`<tr><td>${T(x, 'name', n => n.oneoffs[i])}</td><td>${N(x, 'age', { get: n => n.oneoffs[i] })}</td><td>${N(x, 'amount', { get: n => n.oneoffs[i] })}</td>
          <td><button class="icon-btn" onClick=${() => upd(n => { n.oneoffs.splice(i, 1) })} aria-label="削除">✕</button></td></tr>`)}</tbody>
      </table></div>
      <div class="card-f"><button class="btn small soft" onClick=${() => upd(n => { n.oneoffs.push({ id: uuid(), name: '一時金', age: age + 5, amount: 0 }) })}><${Icon} name="plus" size="14" /> 追加</button></div>
    <//>`
}
