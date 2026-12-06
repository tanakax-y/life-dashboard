// お金：個人のバランスシート・将来キャッシュフロー・モンテカルロ（ツインが1,000通りの未来を生きる）・前提の編集
import { html, useState, useMemo, useEffect, todayKey, fmtDate, keyToDate, man, pct, round, uuid, cls, ageAt, sum, birthdayIssue, isExpected } from '../lib.js'
import { useStore, api } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, Modal, useLocal, go, Stat } from '../ui.js'
import { Icon } from '../icons.js'
import { LineChart, Columns, Donut, Spark, manTick, BalanceBars } from '../charts.js'
import { financialAssets, latestBalances, isFxAccount, EDU_COURSES, EDU_COST, EXPENSE_TYPES, schoolStage, defaultPlan, EDU_UNIT, JUKU_LABEL, UNIV_KEYS, defaultEduDetail, eduDetailYear, WHATIF_TYPES } from '../sim.js'
import { KIND_LABEL } from '../analysis.js'
import { useSim, computeSim, currentPlan } from '../derived.js'
import { PeopleIssues } from './common.js'
import { useFin } from '../store.js'
import { Kakei, Daily, TxBrowser } from './money-kakei.js'
import { Assets } from './money-assets.js'
import { Imports } from './money-import.js'
import { LoanTab } from './money-loan.js'

const KIND_COLOR = { cash: 'var(--s1)', fx: 'var(--s2)', invest: 'var(--s3)', pension: 'var(--s7)', realestate: 'var(--s4)', insurance: 'var(--s5)', other: 'var(--s6)', loan: 'var(--s8)', debt: 'var(--s2)' }
const KLABEL = { ...KIND_LABEL, cash: '現預金（円）', fx: '外貨預金' }
const ageFmt = v => `${v}歳`
const manAxis = manTick

const FIN_TABS = ['kakei', 'tx', 'daily', 'assets', 'import']
export function Money({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('money.tab', 'bs')
  const t = sub || tab
  const sim = useSim(s)
  const fin = FIN_TABS.includes(t)
  const finReady = useFin()
  return html`<div class="page">
    <${PageHead} title="お金・キャッシュフロー" sub=${fin ? '家計（円）と資産の計画・実績（万円）。取り込みはブラウザの中で読み、確認してから保存します' : 'いまの資産（バランスシート）と、これからの収支を一続きで見る。金額の単位は万円'} />
    <${PeopleIssues} s=${s} />
    <${Tabs} tabs=${[['bs', 'バランスシート'], ['cf', 'キャッシュフロー'], ['mc', 'シミュレーション'], ['loan', '住宅ローン'], ['plan', '前提'], ['kakei', '家計'], ['tx', '明細'], ['daily', '毎日の支出'], ['assets', '資産の計画と実績'], ['import', '取り込み']]} value=${t} onChange=${k => { setTab(k); if (sub) go('money') }} />
    ${sim.plan.sample && (t === 'cf' || t === 'mc') && html`<div class="card setup"><div><b>前提はまだサンプル値です</b><p class="sub">収入・生活費・年金などをご自身の数字に変えると、ツインがあなたの未来に近づきます。</p></div><button class="btn" onClick=${() => { setTab('plan'); if (sub) go('money') }}>前提を編集</button></div>`}
    ${t === 'bs' && html`<${BalanceSheet} s=${s} sim=${sim} />`}
    ${t === 'cf' && html`<${Cashflow} s=${s} sim=${sim} />`}
    ${t === 'mc' && html`<${MonteCarlo} s=${s} sim=${sim} />`}
    ${t === 'loan' && html`<${LoanTab} s=${s} />`}
    ${t === 'plan' && html`<${PlanEditor} s=${s} sim=${sim} />`}
    ${fin && !finReady && (s.finError ? html`<div class="card errbox"><b>家計のデータを読み込めませんでした</b><p>${s.finError}</p></div>` : html`<div class="loading">家計のデータを読み込み中…</div>`)}
    ${fin && finReady && t === 'kakei' && html`<${Kakei} s=${s} />`}
    ${fin && finReady && t === 'tx' && html`<${TxBrowser} s=${s} />`}
    ${fin && finReady && t === 'daily' && html`<${Daily} s=${s} />`}
    ${fin && finReady && t === 'assets' && html`<${Assets} s=${s} />`}
    ${fin && finReady && t === 'import' && html`<${Imports} s=${s} />`}
    <p class="hint">※ この画面は自分の数字で将来を試算するための道具で、特定の金融商品や投資判断をすすめるものではありません。</p>
  </div>`
}

/* ================= バランスシート ================= */
function BalanceSheet({ s, sim }) {
  const [rec, setRec] = useState(false)
  const [acc, setAcc] = useState(null)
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
  const seed = () => api.addMany('ld_accounts', [['普通預金', 'cash'], ['定期預金', 'cash'], ['NISA', 'invest'], ['特定口座', 'invest'], ['iDeCo', 'pension'], ['自宅（時価の目安）', 'realestate'], ['住宅ローン', 'loan']].map(([name, kind]) => ({ name, kind, archived: false })))
  if (!accounts.length) return html`<${Empty} icon="🏦" title="個人のバランスシート" text="預金・投資・年金・不動産・ローンなどの科目を作り、ときどき残高を記録します。純資産の推移と、キャッシュフローの出発点になります。"
    action=${html`<div class="row-c"><button class="btn" onClick=${seed}>よく使う科目をまとめて作る</button><button class="btn ghost" onClick=${() => setAcc({ kind: 'cash' })}>1つずつ作る</button></div>`} />
    ${acc && html`<${AccountModal} value=${acc} onClose=${() => setAcc(null)} />`}`
  return html`
    <div class="stats">
      <${Stat} label="純資産" value=${man(fa.net)} delta=${prev ? man(last.net - prev.net, { sign: true }) : null} good=${prev ? last.net >= prev.net : null} sub=${prev ? `前回（${fmtDate(prev.d)}）比` : ''} />
      <${Stat} label="総資産" value=${man(fa.total)} />
      <${Stat} label="負債" value=${man(fa.debt)} />
      <${Stat} label="金融資産（不動産を除く）" value=${man(fa.fin)} sub="シミュレーションの出発点" />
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
    <p class="hint">住宅ローンは「前提」の住居費として毎年の支出に入るため、シミュレーションの初期資産からは差し引いていません。</p>
    ${rec && html`<${RecordModal} s=${s} onClose=${() => setRec(false)} />`}
    ${acc && html`<${AccountModal} value=${acc} onClose=${() => setAcc(null)} />`}`
  function BsTableFn() { return html`<${Card} id="bs-table" title="科目" sub=${at ? `${snapLabel(at)}時点の残高（その日までの最新の記録）` : '最新の残高'} pad=${false} right=${html`<select class="small" value=${at} onChange=${e => setAt(e.target.value)} title="いつの断面を見るか"><option value="">いま（最新）</option>${snaps.map(d => html`<option value=${d} selected=${at === d}>${snapLabel(d)}</option>`)}</select><button class="btn small ghost" onClick=${() => setAcc({ kind: 'cash' })}><${Icon} name="plus" size="14" /> 科目</button><button class="btn small" onClick=${() => setRec(true)}>残高を記録</button>`}>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>科目</th><th>種類</th><th class="num">${at ? '残高' : '最新残高'}</th><th class="num" title=${prevKey ? `${snapLabel(prevKey)}との差` : ''}>前の月との差</th><th>記録日</th><th>推移</th></tr></thead>
        <tbody>${accounts.map(a => { const hist = s.ld_balances.filter(b => b.account_id === a.id && (!at || b.as_of <= at)).map(b => Number(b.amount)); const neg = a.kind === 'loan' || a.kind === 'debt'; const v = lbAt[a.id], pv = lbPrev[a.id]; const dv = v && pv ? Number(v.amount) - Number(pv.amount) : null; return html`<tr class="click" onClick=${() => setAcc(a)}>
          <td><i class="sw" style=${{ background: KIND_COLOR[a.kind] }}></i>${a.name}</td><td class="muted">${KIND_LABEL[a.kind]}</td>
          <td class=${cls('num', neg && 'neg')}>${v ? (neg ? '−' : '') + man(v.amount) : '—'}</td>
          <td class=${cls('num small', dv != null && dv !== 0 && ((dv > 0) !== neg ? 'pos' : 'neg'))}>${dv == null || Math.abs(dv) < 0.005 ? '' : (neg ? (dv > 0 ? '−' : '＋') + man(Math.abs(dv)) : man(dv, { sign: true }))}</td>
          <td class=${cls('muted', v && at && v.as_of.slice(0, 7) !== at.slice(0, 7) && 'warn')} title=${v && at && v.as_of.slice(0, 7) !== at.slice(0, 7) ? 'この月の記録がないので、それより前の最新の記録' : ''}>${v ? fmtDate(v.as_of) : ''}</td>
          <td><${Spark} values=${hist.slice(-12)} color=${KIND_COLOR[a.kind]} width=${90} height=${24} /></td></tr>` })}</tbody>
      </table></div>
    <//>` }
}
/* 純資産の推移：月末ごとに、資産を種類別に上へ・負債を下へ積み、ネット資産と合計を線で重ねる */
const NW_GROUPS = [
  { key: 'yen', label: '円預金', color: '#7fb0e6', test: a => a.kind === 'cash' && !/外貨|USD|HKD|ドル/i.test(a.name) },
  { key: 'fx', label: '外貨預金', color: 'var(--s2)', test: a => a.kind === 'cash' && /外貨|USD|HKD|ドル/i.test(a.name) },
  { key: 'inv', label: '投資', color: '#a3a7ae', test: a => a.kind === 'invest' && !/持株/.test(a.name) },
  { key: 'dc', label: 'DC・iDeCo', color: 'var(--s4)', test: a => a.kind === 'pension' },
  { key: 'espp', label: '持株', color: 'var(--s1)', test: a => a.kind === 'invest' && /持株/.test(a.name) },
  { key: 'ins', label: '保険', color: 'var(--s6)', test: a => a.kind === 'insurance' },
  { key: 'other', label: 'その他の資産', color: 'var(--s7)', test: a => a.kind === 'other' },
  { key: 'home', label: '不動産', color: 'var(--s5)', test: a => a.kind === 'realestate', off: true },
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

function AccountModal({ value, onClose }) {
  return html`<${FormModal} title=${value.id ? '科目を編集' : '科目を追加'} value=${value} onClose=${onClose}
    fields=${[{ key: 'name', label: '名前', placeholder: '例：〇〇銀行 普通預金' }, { key: 'kind', label: '種類', type: 'select', options: Object.entries(KIND_LABEL) }, { key: 'archived', label: '', type: 'check', text: '使わなくなった（非表示）' }]}
    onSave=${row => (value.id ? api.update('ld_accounts', value.id, row) : api.add('ld_accounts', row))}
    onDelete=${value.id ? () => api.remove('ld_accounts', value.id) : null} />`
}
function RecordModal({ s, onClose }) {
  const accounts = s.ld_accounts.filter(a => !a.archived)
  const lb = latestBalances(s.ld_accounts, s.ld_balances)
  const [day, setDay] = useState(todayKey())
  const [v, setV] = useState(() => Object.fromEntries(accounts.map(a => [a.id, lb[a.id]?.amount ?? ''])))
  const save = () => { const rows = accounts.filter(a => v[a.id] !== '' && v[a.id] != null).map(a => ({ account_id: a.id, as_of: day, amount: Number(v[a.id]) })); if (rows.length) api.upsertBalances(rows); onClose() }
  return html`<${Modal} title="残高を記録（万円）" onClose=${onClose} footer=${html`<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>記録する</button>`}>
    <div class="field"><label>記録日</label><input type="date" value=${day} onInput=${e => setDay(e.target.value)} /></div>
    <p class="hint">前回の値を入れてあります。変わったところだけ直せばOK。ローンは残高をプラスの数字で。</p>
    <div class="rec-grid">${accounts.map(a => html`<label><span><i class="sw" style=${{ background: KIND_COLOR[a.kind] }}></i>${a.name}</span><div class="inp-u"><input type="number" inputmode="decimal" value=${v[a.id]} onInput=${e => setV({ ...v, [a.id]: e.target.value })} /><span>万円</span></div></label>`)}</div>
  <//>`
}

/* ================= キャッシュフロー ================= */
function Cashflow({ s, sim }) {
  const [real, setReal] = useLocal('cf.real', false)
  const [open, setOpen] = useState(null)
  const ra = s.profile.retire_age || 65
  const rows = sim.det.rows
  const adj = r => (real ? 1 / r.infl : 1)
  const d = sim.det
  const kids = s.ld_people.filter(p => p.relation === 'child' && p.birthday && !birthdayIssue(p.birthday))
  if (!s.profile.birthday) return html`<${Empty} text="誕生日を設定すると、年齢ごとのキャッシュフローを計算できます。" action=${html`<button class="btn soft" onClick=${() => go('settings')}>設定へ</button>`} />`
  return html`
    <div class="toolbar"><label class="check"><input type="checkbox" checked=${real} onChange=${e => setReal(e.target.checked)} /> いまのお金の価値に直して表示（インフレ ${sim.plan.inflation}%/年 を割り引く）</label></div>
    <div class="stats">
      <${Stat} label=${`${ra}歳（リタイア）時点の資産`} value=${d.atRetire != null ? man(d.atRetire * (real ? 1 / (rows.find(r => r.age === ra)?.infl || 1) : 1)) : '—'} />
      <${Stat} label="資産がいちばん少ない年" value=${d.minAge != null ? `${d.minAge}歳` : '—'} sub=${man(d.min)} />
      <${Stat} label="資産が尽きる年齢" value=${d.dep ? `${d.dep}歳` : 'なし'} good=${!d.dep} sub=${d.dep ? '期待リターンどおりでも不足' : `${d.endAge}歳まで持つ`} />
      <${Stat} label="資産のピーク" value=${d.peakAge != null ? `${d.peakAge}歳` : '—'} sub=${man(d.peak)} />
      <${Stat} label="出発点の金融資産" value=${man(sim.initial)} sub=${sim.plan.initialAssets != null ? '前提で指定' : 'バランスシートから'} />
    </div>
    <div class="grid g-2">
      <${Card} title="資産残高の推移" sub=${`期待リターン ${sim.plan.returnMean}% が毎年続く場合（決定論）`}>
        <${LineChart} height=${240} series=${[{ name: '年末資産', color: 'var(--s1)', points: rows.map(r => ({ x: r.age, y: r.assets * adj(r) })) }]} xFmt=${ageFmt} yFmt=${manAxis} refX=${[{ x: ra, label: 'リタイア' }]}
          tipFmt=${x => { const r = rows.find(q => q.age === x); return html`<b>${r.year}年・${r.age}歳</b><div>年末資産 ${man(r.assets * adj(r))}</div><div class="muted">収支 ${man(r.net * adj(r), { sign: true })}</div>` }} />
      <//>
      <${Card} title="年間の収支（収入 − 支出）" sub="マイナスの年は貯蓄を取り崩す年">
        <${Columns} height=${240} data=${rows.map(r => ({ x: r.age, label: `${r.age}`, value: r.net * adj(r), r }))} yFmt=${manAxis} color="var(--s3)" negColor="var(--s8)" refX=${[{ x: ra, label: 'リタイア' }]}
          tipFmt=${dd => html`<b>${dd.r.year}年・${dd.r.age}歳</b><div>収入 ${man((dd.r.income + Math.max(0, dd.r.oneoff)) * adj(dd.r))}</div><div>支出 ${man(dd.r.out * adj(dd.r))}${dd.r.edu ? `（教育 ${man(dd.r.edu * adj(dd.r))}）` : ''}</div><div><b>収支 ${man(dd.value, { sign: true })}</b></div>`} />
      <//>
    </div>
    <${Card} title="年ごとの明細" sub="行をクリックすると内訳" pad=${false}>
      <div class="tbl-wrap"><table class="tbl cf">
        <thead><tr><th>年</th><th>年齢</th>${kids.map(k => html`<th>${k.name}</th>`)}<th class="num">収入</th><th class="num">生活費など</th><th class="num">教育費</th><th class="num">イベント</th><th class="num">一時金</th><th class="num">収支</th><th class="num">年末資産</th></tr></thead>
        <tbody>${rows.map(r => html`<tr class=${cls('click', r.age === ra && 'retire', r.t === 0 && 'now')} onClick=${() => setOpen(open === r.year ? null : r.year)}>
          <td>${r.year}</td><td>${r.age}</td>${kids.map(k => { const st = schoolStage(k.birthday, r.year); const a = r.year - keyToDate(k.birthday).getFullYear(); return html`<td class="muted small">${a >= 0 ? `${a}歳` : ''}${st.key !== 'pre' && st.key !== 'adult' && a >= 0 ? ` ${st.label}` : ''}</td>` })}
          <td class="num">${man(r.income * adj(r), { unit: false })}</td><td class="num">${man(r.expense * adj(r), { unit: false })}</td><td class="num">${r.edu ? man(r.edu * adj(r), { unit: false }) : ''}</td><td class="num">${r.ev ? man(r.ev * adj(r), { unit: false }) : ''}</td><td class="num">${r.oneoff ? man(r.oneoff * adj(r), { unit: false, sign: true }) : ''}</td>
          <td class=${cls('num', r.net < 0 && 'neg')}>${man(r.net * adj(r), { unit: false, sign: true })}</td><td class=${cls('num b', r.assets < 0 && 'neg')}>${man(r.assets * adj(r), { unit: false })}</td>
        </tr>
        ${open === r.year && html`<tr class="detail"><td colspan=${9 + kids.length}><div class="cf-items">${r.items.map(i => html`<span class=${'it-' + i.k}>${i.k === 'in' ? '＋' : '−'} ${i.name} ${man(i.v * adj(r))}</span>`)}</div></td></tr>`}`)}</tbody>
      </table></div>
    <//>`
}

/* ================= モンテカルロ ================= */
function MonteCarlo({ s, sim }) {
  const base = sim.plan
  const ra0 = s.profile.retire_age || 65
  const [w, setW] = useState({ retire: ra0, living: 0, ret: base.returnMean, vol: base.returnVol, infl: base.inflation, raise: 0 })
  const [wi, setWi] = useState(() => JSON.parse(JSON.stringify(base.whatifs || [])))
  const wiChanged = JSON.stringify(wi) !== JSON.stringify(base.whatifs || [])
  const changed = w.retire !== ra0 || w.living !== 0 || w.ret !== base.returnMean || w.vol !== base.returnVol || w.infl !== base.inflation || w.raise !== 0 || wiChanged
  const plan = useMemo(() => {
    const p = JSON.parse(JSON.stringify(base))
    p.whatifs = wi
    p.returnMean = w.ret; p.returnVol = w.vol; p.inflation = w.infl
    const d = w.retire - ra0
    for (const i of p.incomes) { if (i.type === 'work' && i.to >= ra0 - 1) i.to = i.to + d; if (i.type === 'work' && i.who === 'self') i.growth = (Number(i.growth) || 0) + w.raise }
    for (const e of p.expenses) if (e.type === 'living' || e.type === 'leisure') e.amount = e.amount * (1 + w.living / 100)
    for (const o of p.oneoffs) if (/退職/.test(o.name)) o.age = Number(o.age) + d
    return p
  }, [w, wi, base])
  const r = useMemo(() => computeSim({ ...s, profile: { ...s.profile, retire_age: w.retire } }, plan), [plan, s.ld_people, s.ld_events, s.ld_trips, s.ld_accounts, s.ld_balances])
  const mc = r.mc, b = mc.bands
  const at = age => b.find(x => x.age === age)
  const atR = at(w.retire), end = b[b.length - 1]
  const savePlan = () => {
    const p = { ...plan, sample: false }
    if (sim.row) api.update('ld_cf_plans', sim.row.id, { params: p }); else api.add('ld_cf_plans', { name: '基本プラン', params: p, is_default: true })
    if (w.retire !== ra0) api.saveProfile({ retire_age: w.retire })
    setW({ ...w, living: 0, raise: 0 })
  }
  const Slider = ({ k, label, min, max, step, unit, fmt }) => html`<div class="range-row"><span>${label}</span><input type="range" min=${min} max=${max} step=${step} value=${w[k]} onInput=${e => setW({ ...w, [k]: Number(e.target.value) })} /><b>${fmt ? fmt(w[k]) : w[k] + unit}</b></div>`
  if (!s.profile.birthday) return html`<${Empty} text="誕生日を設定すると、シミュレーションできます。" action=${html`<button class="btn soft" onClick=${() => go('settings')}>設定へ</button>`} />`
  return html`
    <div class="grid g-1-2">
      <${Card} title="もしも…（what-if）" sub="動かすとすぐに再計算。保存するまで前提は変わりません">
        <${Slider} k="retire" label="リタイア年齢" min=${50} max=${75} step=${1} unit="歳" />
        <${Slider} k="living" label="生活費・ゆとり費" min=${-30} max=${30} step=${5} unit="%" fmt=${v => (v > 0 ? '+' : '') + v + '%'} />
        <${Slider} k="raise" label="本人の昇給率（上乗せ）" min=${-2} max=${3} step=${0.5} unit="%" fmt=${v => (v > 0 ? '+' : '') + v + '%/年'} />
        <${Slider} k="ret" label="期待リターン" min=${0} max=${8} step=${0.5} unit="%/年" />
        <${Slider} k="vol" label="変動の大きさ（標準偏差）" min=${0} max=${25} step=${1} unit="%" />
        <${Slider} k="infl" label="インフレ率" min=${0} max=${4} step=${0.5} unit="%/年" />
        <div class="row-end" style="margin-top:10px">${changed && html`<button class="btn ghost small" onClick=${() => { setW({ retire: ra0, living: 0, ret: base.returnMean, vol: base.returnVol, infl: base.inflation, raise: 0 }); setWi(JSON.parse(JSON.stringify(base.whatifs || []))) }}>元に戻す</button>`}<span style="flex:1"></span><button class="btn small" disabled=${!changed} onClick=${savePlan}>この条件を前提に保存</button></div>
      <//>
      <${Card} title="あなたのツインが 1,000通りの未来を生きた結果" sub="毎年の運用成績がランダムに上下する1,000本の人生から、資産残高の分布を描いたもの">
        <div class="stats tight">
          <${Stat} label=${`${end?.age}歳まで資産が尽きない確率`} value=${pct(mc.success)} good=${mc.success >= 0.85} delta=${mc.success >= 0.85 ? '良好' : mc.success >= 0.6 ? '要注意' : '不足'} />
          <${Stat} label=${`${w.retire}歳時点の資産（中央値）`} value=${atR ? man(atR.p50) : '—'} sub=${atR ? `下位10% ${man(atR.p10)} 〜 上位10% ${man(atR.p90)}` : ''} />
          <${Stat} label="尽きる場合の年齢（中央値）" value=${mc.failMedianAge ? `${mc.failMedianAge}歳` : '—'} sub=${mc.failMedianAge ? `早いケースで ${mc.failP10Age}歳` : '尽きるケースはほぼなし'} />
        </div>
        <${LineChart} height=${300} xFmt=${ageFmt} yFmt=${manAxis} refX=${[{ x: w.retire, label: 'リタイア' }]}
          areas=${[{ name: '10〜90%の範囲', color: 'var(--s1)', opacity: 0.12, points: b.map(x => ({ x: x.age, lo: x.p10, hi: x.p90 })) }, { name: '25〜75%の範囲', color: 'var(--s1)', opacity: 0.22, points: b.map(x => ({ x: x.age, lo: x.p25, hi: x.p75 })) }]}
          series=${[{ name: '中央値', color: 'var(--s1)', points: b.map(x => ({ x: x.age, y: x.p50 })) }, { name: '期待リターン一定の場合', color: 'var(--s2)', dash: '5 4', points: r.det.rows.map(x => ({ x: x.age, y: x.assets })) }]}
          tipFmt=${x => { const q = at(x); const dd = r.det.rows.find(y => y.age === x); return html`<b>${x}歳（${q.year}年）</b><div>上位10%: ${man(q.p90)}</div><div>中央値: <b>${man(q.p50)}</b></div><div>下位10%: ${man(q.p10)}</div><div class="muted">期待リターン一定: ${man(dd?.assets)}</div>` }} />
        <p class="hint">年リターンを平均 ${w.ret}%・標準偏差 ${w.vol}% の正規分布で毎年引いています。下の「もしもの出来事」の暴落・運用成績の変化も入れて計算します。リスクの画面で「ストレステスト」も見られます。</p>
      <//>
    </div>
    <${WhatIfEvents} s=${s} wi=${wi} setWi=${setWi} r=${r} base=${sim} />`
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
  return html`<${Card} title="もしもの出来事（時期つき）" sub="「何歳（何年）のときに、何年間、何が起きたら」を並べて重ねます。上のグラフ・確率と、キャッシュフローの年ごとの明細にも反映（保存すると前提にも）">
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
          : html`期待リターンが年 ${n(x.pct, v => up(i, { pct: v }), '%', 64, 0.5)}`}</td>
        <td class="nowrap">${x.type === 'oneoff' || x.type === 'crash' ? html`<small class="muted">その年だけ</small>` : html`${n(x.years, v => up(i, { years: v }), '年間', 52)}<small class="muted"> 〜${Number(x.from) + Math.max(1, Number(x.years) || 1) - 1}歳</small>`}</td>
        <td><button class="icon-btn" onClick=${() => setWi(wi.filter((_, j) => j !== i))} aria-label="削除">✕</button></td></tr>`)}</tbody></table></div>
      <div class="stats tight" style="margin-top:10px">
        <${Stat} label=${`${end?.age}歳時点の資産（期待リターン一定）`} value=${man(end?.assets)} delta=${baseEnd ? man(end.assets - baseEnd.assets, { sign: true }) : null} good=${baseEnd ? end.assets >= baseEnd.assets : null} sub="前提のままとの差（上のスライダーの変化も含む）" />
        <${Stat} label="資産が尽きる年齢（期待リターン一定）" value=${r.det.dep ? `${r.det.dep}歳` : '尽きない'} sub=${base.det.dep ? `前提のままだと ${base.det.dep}歳` : '前提のままでも尽きない'} />
        <${Stat} label="最も少なくなるとき" value=${man(r.det.min)} sub=${`${r.det.minAge}歳`} />
      </div>`}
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

function PlanEditor({ s, sim }) {
  const [p, setP] = useState(() => JSON.parse(JSON.stringify(sim.plan)))
  const [dirty, setDirty] = useState(false)
  const upd = f => { setP(o => { const n = JSON.parse(JSON.stringify(o)); f(n); return n }); setDirty(true) }
  const save = () => { const params = { ...p, sample: false }; if (sim.row) api.update('ld_cf_plans', sim.row.id, { params }); else api.add('ld_cf_plans', { name: '基本プラン', params, is_default: true }); setDirty(false) }
  const reset = () => { if (confirm('前提をサンプルの初期値に戻しますか？（保存するまで反映されません）')) { setP(defaultPlan(s.profile, s.ld_people)); setDirty(true) } }
  const kids = s.ld_people.filter(x => x.relation === 'child')
  const age = ageAt(s.profile.birthday) ?? 40
  const preview = useMemo(() => computeSim(s, p, { mc: false }), [p, s.ld_people, s.ld_events, s.ld_trips, s.ld_accounts, s.ld_balances, s.profile])
  const N = (o, k, opt = {}) => html`<input class="cell-in num" type="number" step=${opt.step || 1} value=${o[k]} onInput=${e => upd(n => { opt.get(n)[k] = e.target.value === '' ? 0 : Number(e.target.value) })} />`
  const T = (o, k, get) => html`<input class="cell-in" value=${o[k]} onInput=${e => upd(n => { get(n)[k] = e.target.value })} />`
  return html`
    <div class="savebar ${dirty ? 'on' : ''}"><span>${dirty ? '未保存の変更があります' : sim.plan.sample ? 'いまはサンプル値です。下の数字を自分の値に直して「保存」' : '保存済み'}</span><span class="muted small">試算：${preview.det.dep ? `${preview.det.dep}歳で資産が尽きる` : `${preview.det.endAge}歳時点の資産 ${man(preview.det.endAssets)}`}・リタイア時 ${man(preview.det.atRetire)}</span><span style="flex:1"></span><button class="btn ghost small" onClick=${reset}>初期値に戻す</button><button class="btn small" disabled=${!dirty} onClick=${save}>保存</button></div>
    <div class="grid g-3">
      <${Card} title="基本">
        <div class="form">
          <div class="field"><label>シミュレーションの終わり</label><div class="inp-u"><input type="number" value=${p.endAge} onInput=${e => upd(n => { n.endAge = Number(e.target.value) })} /><span>歳</span></div></div>
          <div class="field"><label>インフレ率</label><div class="inp-u"><input type="number" step="0.1" value=${p.inflation} onInput=${e => upd(n => { n.inflation = Number(e.target.value) })} /><span>%/年</span></div></div>
          <div class="field"><label>期待リターン（運用資産全体）</label><div class="inp-u"><input type="number" step="0.1" value=${p.returnMean} onInput=${e => upd(n => { n.returnMean = Number(e.target.value) })} /><span>%/年</span></div></div>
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
    <${Card} title="一時的な収入・支出（万円）" sub="退職金・相続・保険の満期（＋）、住宅の頭金など（−）。未来年表の出来事の費用は自動で入ります" pad=${false}>
      <div class="tbl-wrap"><table class="tbl edit">
        <thead><tr><th>名前</th><th class="num">何歳のとき</th><th class="num">金額（＋収入／−支出）</th><th></th></tr></thead>
        <tbody>${p.oneoffs.map((x, i) => html`<tr><td>${T(x, 'name', n => n.oneoffs[i])}</td><td>${N(x, 'age', { get: n => n.oneoffs[i] })}</td><td>${N(x, 'amount', { get: n => n.oneoffs[i] })}</td>
          <td><button class="icon-btn" onClick=${() => upd(n => { n.oneoffs.splice(i, 1) })} aria-label="削除">✕</button></td></tr>`)}</tbody>
      </table></div>
      <div class="card-f"><button class="btn small soft" onClick=${() => upd(n => { n.oneoffs.push({ id: uuid(), name: '一時金', age: age + 5, amount: 0 }) })}><${Icon} name="plus" size="14" /> 追加</button></div>
    <//>`
}
