// お金：住宅ローン（変動金利）のシミュレーター。金利の実績と、これからの利上げ・利下げのシナリオを並べて比べる
import { html, useState, useMemo, uuid, cls, round } from '../lib.js'
import { api } from '../store.js'
import { Card, Empty, Stat, Tabs, FormModal, useLocal } from '../ui.js'
import { LineChart } from '../charts.js'
import { Impact } from './money-impact.js'
import { computeSim } from '../derived.js'
import { Ref } from './money-ref.js'
import { schedule, summarizeLoan, scenarioList, originalScenario, ymAdd, ymJa, ymShort, ym as toYm, nextReviewYm } from '../loan.js'

const yen = v => (v == null || isNaN(v) ? '—' : `${Math.round(v).toLocaleString('ja-JP')}円`)
const manYen = v => (v == null || isNaN(v) ? '—' : `${Math.round(v / 10000).toLocaleString('ja-JP')}万円`)
const ymX = s => Number(s.slice(0, 4)) + (Number(s.slice(5, 7)) - 1) / 12
const xYm = x => { const y = Math.floor(x + 1e-6), m = Math.round((x - y) * 12) + 1; return `${y}-${String(m).padStart(2, '0')}` }
const COLORS = ['var(--text)', 'var(--s8)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)']
const RULES = [['5y125', '5年ごとに見直し・上限1.25倍（5年ルール・125%ルール）'], ['recalc', '金利が変わるたびに計算し直す']]

export function LoanTab({ s, sim }) {
  const loans = (s.ld_loans || []).filter(l => !l.archived)
  const [pick, setPick] = useLocal('loan.pick', '')
  const [edit, setEdit] = useState(null)
  const loan = loans.find(l => l.id === pick) || loans[0]
  if (!loan) return html`<${Empty} icon="🏠" title="住宅ローンのシミュレーター" text="借入額・借入日・回数と、金利の実績を入れると、これからの返済額・残高・最終回の額を、利上げ・利下げのシナリオごとに比べられます。"
    action=${html`<button class="btn" onClick=${() => setEdit({ name: '住宅ローン', rule: '5y125', months: 420 })}>ローンを登録</button>`} />
    ${edit && html`<${LoanModal} value=${edit} s=${s} onClose=${() => setEdit(null)} />`}`
  return html`
    ${loans.length > 1 && html`<div class="toolbar"><${Tabs} small tabs=${loans.map(l => [l.id, l.name])} value=${loan.id} onChange=${setPick} /></div>`}
    <${LoanView} key=${loan.id} loan=${loan} s=${s} sim=${sim} onEdit=${() => setEdit(loan)} />
    <p class="hint"><button class="link" onClick=${() => setEdit({ name: '住宅ローン', rule: '5y125', months: 420 })}>＋ ほかのローンを登録</button></p>
    ${edit && html`<${LoanModal} value=${edit} s=${s} onClose=${() => setEdit(null)} />`}`
}

function LoanModal({ value, s, onClose }) {
  const loanAccounts = s.ld_accounts.filter(a => !a.archived && a.kind === 'loan')
  return html`<${FormModal} title=${value.id ? 'ローンの条件' : 'ローンを登録'} value=${{ ...value, principal: value.principal ?? '' }} onClose=${onClose}
    fields=${[
      { key: 'name', label: '名前', placeholder: '例：住宅ローン（変動）' },
      { key: 'bank', label: '銀行', placeholder: '例：〇〇銀行' },
      { key: 'principal', label: '借入額（円）', type: 'number', check: v => (!(Number(v) > 0) ? '借入額を入れてください' : null) },
      { key: 'months', label: '返済回数（35年なら420）', type: 'number', check: v => (!(Number(v) > 0) ? '回数を入れてください' : null) },
      { key: 'start_date', label: '借入日', type: 'date', check: v => (!v ? '借入日を入れてください' : null), half: true },
      { key: 'first_payment', label: '初回の返済日', type: 'date', check: v => (!v ? '初回の返済日を入れてください' : null), half: true },
      { key: 'rule', label: '返済額の見直し', type: 'select', options: RULES, full: true },
      { key: 'account_id', label: 'バランスシートの科目', type: 'select', options: [['', '（つながない）'], ...loanAccounts.map(a => [a.id, a.name])] },
    ]}
    onSave=${row => { const r = { ...row, principal: Number(row.principal), months: Number(row.months), account_id: row.account_id || null }; if (value.id) api.update('ld_loans', value.id, r); else api.add('ld_loans', { ...r, rates: [], payments: [], actuals: [], prepays: [], scenarios: [], scenario_id: 'flat', note: '', archived: false }) }}
    onDelete=${value.id ? () => { if (confirm('このローンを削除しますか？（金利の実績・シナリオも消えます）')) api.remove('ld_loans', value.id) } : null} />`
}

function LoanView({ loan, s, sim, onEdit }) {
  const today = toYm(new Date())
  const { list, lastRate, nextReview } = useMemo(() => scenarioList(loan), [loan])
  const results = useMemo(() => [...list, originalScenario(loan)].map((sc, i) => { const rows = schedule(loan, sc); return { sc, rows, sum: summarizeLoan(rows, today), color: sc.original ? 'var(--muted)' : COLORS[i % COLORS.length] } }), [list, loan])
  const [shown, setShown] = useLocal('loan.shown', ['flat', 'up', 'peak', 'down'])
  const [chart, setChart] = useLocal('loan.chart', 'pay')
  const [range, setRange] = useLocal('loan.range', 'future')
  const [tableSc, setTableSc] = useState(loan.scenario_id || 'flat')
  const use = results.find(r => r.sc.id === loan.scenario_id) || results[0]
  const base = results[0]
  const orig = results.find(r => r.sc.original)
  const visible = results.filter(r => shown.includes(r.sc.id) || r.sc.id === loan.scenario_id)
  const fromX = range === 'future' ? ymX(ymAdd(today, -24)) : -Infinity
  const ser = key => visible.map((r, i) => ({ name: r.sc.name, color: r.color, dash: r.sc.id === loan.scenario_id ? null : results.indexOf(r) ? '5 3' : null, points: r.rows.filter(x => ymX(x.ym) >= fromX).map(x => ({ x: ymX(x.ym), y: key(x) })) }))
  const cur = base.sum.cur
  const save = patch => api.update('ld_loans', loan.id, patch)
  const pct = v => `${round(v, 3)}%`
  // 表で選んだシナリオを見通しに使ったら、将来のお金がどう変わるか（いま見通しに使っているシナリオとの比較）
  const usedId = loan.scenario_id || 'flat'
  const pickSc = results.find(r => r.sc.id === tableSc && !r.sc.original)
  const trial = useMemo(() => (sim && pickSc && tableSc !== usedId ? computeSim(s, sim.plan, { loanScenario: tableSc, mc: false }) : null), [sim, tableSc, usedId, loan])
  // 繰上返済を入れた場合と入れない場合
  const noPre = useMemo(() => (sim && loan.prepays?.length ? computeSim({ ...s, ld_loans: (s.ld_loans || []).map(l => (l.id === loan.id ? { ...l, prepays: [] } : l)) }, sim.plan, { mc: false }) : null), [sim, loan])
  const ra = s.profile.retire_age || 65
  return html`
    <div class="stats">
      <${Stat} label="いまの残高（計算）" value=${manYen(base.sum.balanceNow)} sub=${`${ymJa(today)}の返済の前・借入 ${manYen(loan.principal)}`} />
      <${Stat} label="今月の返済額" value=${yen(cur?.pay)} sub=${cur ? `うち利息 ${yen(cur.interest)}・元金 ${yen(cur.principal)}` : ''} />
      <${Stat} label="いまの金利" value=${pct(cur?.rate ?? 0)} sub=${`最新の実績 ${pct(lastRate)}・次の見直し ${ymJa(nextReview)}（${ymShort(ymAdd(nextReview, 3))}の返済から）`} />
      <${Stat} label="次の返済額の見直し" value=${base.sum.nextReview ? ymJa(base.sum.nextReview.ym) : '—'} sub=${base.sum.nextReview ? `据え置きなら ${yen(base.sum.nextReview.pay)}（${yen(base.sum.nextReview.pay - (cur?.pay || 0))}）` : loan.rule === 'recalc' ? '金利が変わるたびに見直し' : ''} />
      <${Stat} label="完済・最終回" value=${ymJa(base.sum.endYm)} sub=${`最終回 ${yen(base.sum.finalPay)}（据え置きの場合）`} />
    </div>
    <${Card} title="これからの金利のシナリオ" sub=${`金利は毎年4/1・10/1に見直し、3か月後の返済から変わります。${loan.rule === '5y125' ? '返済額は5年ごとの見直しまで変わらず、増えるときは前の1.25倍まで。足りない利息は未払利息になり、最終回にまとめて払います。' : ''}`}
      right=${html`<button class="btn small ghost" onClick=${onEdit}>ローンの条件</button>`}>
      <div class="toolbar">
        <${Tabs} small tabs=${[['pay', '毎月の返済額'], ['bal', '残高'], ['rate', '金利'], ['unpaid', '未払利息']]} value=${chart} onChange=${setChart} />
        <${Tabs} small tabs=${[['future', '2年前から'], ['all', '借入から']]} value=${range} onChange=${setRange} />
      </div>
      ${chart === 'unpaid' && html`<p class="hint" style="margin:6px 0">未払利息：金利が上がっても返済額は5年ごとの見直しまで変わらず、上がるときも前の1.25倍までです。そのため、毎月の返済額がその月の利息に足りないことがあり、足りない分は払われずに残って、最終回にまとめて払います。これが未払利息です。${visible.every(r => r.rows.every(x => !x.unpaid)) ? '表示しているシナリオでは、どれも未払利息は出ません（返済額が毎回の利息を上回るため）。' : '図は、その月までにたまった未払利息の残りです。'}</p>`}
      ${chart === 'unpaid' && visible.every(r => r.rows.every(x => !x.unpaid)) ? '' : html`<${LineChart} height=${280} xFmt=${x => `${String(Math.floor(x + 1e-6)).slice(2)}年`} yFmt=${chart === 'rate' ? v => `${round(v, 2)}%` : chart === 'bal' ? v => `${Math.round(v / 10000).toLocaleString()}万` : v => `${(v / 10000).toFixed(1)}万`}
        refX=${[{ x: ymX(today), label: '今月' }]} yZero=${chart !== 'pay' && chart !== 'rate'}
        series=${ser(chart === 'pay' ? x => (x.flags.final ? null : x.pay) : chart === 'bal' ? x => x.balance : chart === 'rate' ? x => x.rate : x => x.unpaid)}
        tipFmt=${x => html`<b>${ymJa(xYm(x))}</b>${visible.map(r => { const q = r.rows.find(z => z.ym === xYm(x)); return q && html`<div><i class="sw" style=${{ background: r.color }}></i>${r.sc.name}：${chart === 'rate' ? pct(q.rate) : chart === 'bal' ? manYen(q.balance) : chart === 'unpaid' ? yen(q.unpaid) : yen(q.pay)}${q.flags.capped ? '（125%で抑えた）' : ''}</div>` })}`} />`}
      <div class="tbl-wrap"><table class="tbl small loan-cmp">
        <thead><tr><th>表示</th><th>シナリオ</th><th class="num">次の見直し後の返済額</th><th class="num">いちばん高い返済額</th><th class="num">これからの返済総額</th><th class="num">うち利息</th><th class="num" title="借入からの利息の合計。下は当初の想定との差">利息の総額（借入から）</th><th class="num">125%で抑えた回数</th><th>未払利息</th><th class="num">最終回の返済額</th><th>完済</th><th>見通しに使う</th></tr></thead>
        <tbody>${results.map((r, i) => html`<tr class=${cls(r.sc.id === loan.scenario_id && 'now', r.sc.original && 'orig', r.sc.id === tableSc && !r.sc.original && 'picked')} style=${r.sc.original ? '' : 'cursor:pointer'} onClick=${() => !r.sc.original && setTableSc(r.sc.id)} title=${r.sc.original ? '' : '押すと、このシナリオにしたときの将来のお金の変化が下に出ます'}>
          <td><input type="checkbox" checked=${shown.includes(r.sc.id) || r.sc.id === loan.scenario_id} onChange=${e => setShown(e.target.checked ? [...shown, r.sc.id] : shown.filter(x => x !== r.sc.id))} /></td>
          <td><i class="sw" style=${{ background: r.color }}></i>${r.sc.name}${r.sc.desc && html`<div class="muted small">${r.sc.desc}</div>`}</td>
          <td class="num">${r.sum.nextReview ? html`${yen(r.sum.nextReview.pay)}<div class="muted small">${ymShort(r.sum.nextReview.ym)}〜</div>` : '—'}</td>
          <td class="num">${yen(r.sum.maxPay)}</td>
          <td class="num">${manYen(r.sum.futurePaid)}${i > 0 && !r.sc.original && html`<div class=${cls('small', r.sum.futurePaid > base.sum.futurePaid ? 'neg' : 'pos')}>${r.sum.futurePaid >= base.sum.futurePaid ? '+' : '−'}${manYen(Math.abs(r.sum.futurePaid - base.sum.futurePaid))}</div>`}</td>
          <td class="num">${manYen(r.sum.futureInterest)}</td>
          <td class="num">${manYen(r.sum.totalInterest)}${!r.sc.original && orig && html`<div class=${cls('small', r.sum.totalInterest > orig.sum.totalInterest ? 'neg' : 'pos')} title="当初の想定との差（利上げで増えた利息）">${r.sum.totalInterest >= orig.sum.totalInterest ? '+' : '−'}${manYen(Math.abs(r.sum.totalInterest - orig.sum.totalInterest))}</div>`}</td>
          <td class="num">${r.sum.capped || ''}</td>
          <td class="small">${r.sum.firstUnpaid ? html`<span class="neg">${ymShort(r.sum.firstUnpaid)}から・最大 ${yen(r.sum.maxUnpaid)}</span>` : 'なし'}</td>
          <td class=${cls('num', r.sum.finalPay > r.sum.lastRegular * 1.5 && 'neg')}>${yen(r.sum.finalPay)}</td>
          <td>${ymShort(r.sum.endYm)}</td>
          <td>${!r.sc.original && html`<input type="radio" name="loan-use" checked=${r.sc.id === loan.scenario_id} onChange=${() => save({ scenario_id: r.sc.id })} title="将来の見通し（キャッシュフロー）の住宅ローン返済に使う" />`}</td>
        </tr>`)}</tbody>
      </table></div>
      <p class="hint">「見通しに使う」で選んだシナリオの返済額が、将来の見通しの住宅関連費に入ります。「当初の想定」は借入時の金利が完済まで続いた場合で、「利息の総額」の下の数字はそれとの差（利上げで増えた利息）です。利息は 残高×年利÷12（円未満切り捨て）で計算しているため、銀行の返済予定表と数円ずれることがあります。</p>
    <//>
    ${sim && !Array.isArray(sim.plan.housing) ? html`<div class="note-line">いまの将来の見通しは、住宅ローンの返済を使っていません（${Ref('plan')}の支出の表の「住居費」で計算）。返済額を見通しに入れるには、前提の「住宅関連費」で「住宅関連費の表に切り替える」を押します。</div>`
      : trial ? html`<${Impact} aLabel=${`見通しでいま使っている「${(results.find(r => r.sc.id === usedId) || results[0]).sc.name}」`} bLabel=${`表で選んだ「${pickSc.sc.name}」`} a=${sim.det} b=${trial.det} retire=${ra} title=${`「${pickSc.sc.name}」を見通しに使うと、将来のお金がどう変わるか`} note=${`返済額の差は支出の「住宅」に入ります。右端の「見通しに使う」を選ぶと、将来の見通しがこのシナリオになります`} />`
      : html`<div class="note-line">将来の見通しでは「${(results.find(r => r.sc.id === usedId) || results[0]).sc.name}」の返済額を、支出の「住宅」に入れています（${Ref('future')}）。表のほかの行を押すと、そのシナリオにしたときに将来のお金（年ごとの収支・金融資産）がどう変わるかがここに出ます。</div>`}
    <${ScenarioEditor} loan=${loan} save=${save} lastRate=${lastRate} nextReview=${nextReview} />
    <div class="grid g-2">
      <${History} loan=${loan} save=${save} />
      <${Prepays} loan=${loan} save=${save} />
    </div>
    ${noPre && Array.isArray(sim.plan.housing) && html`<${Impact} aLabel="繰上返済なし" bLabel="いま入れている繰上返済あり" a=${noPre.det} b=${sim.det} retire=${ra} title="繰上返済を入れると、将来のお金がどう変わるか" note="繰上返済の年は支出の「住宅」が増え、そのあとは返済が減ります。繰上返済は見通しにそのまま入っています" />`}
    <${ScheduleTable} results=${results} sel=${tableSc} setSel=${setTableSc} today=${today} />`
}

/* 自分で作るシナリオ：見直し月ごとに「何%にする」を並べる */
function ScenarioEditor({ loan, save, lastRate, nextReview }) {
  const sc = loan.scenarios || []
  const reviews = useMemo(() => { const out = []; let r = nextReview; for (let i = 0; i < 40; i++) { out.push(r); r = ymAdd(r, 6) } return out }, [nextReview])
  const setSc = (i, patch) => save({ scenarios: sc.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  const add = () => save({ scenarios: [...sc, { id: uuid(), name: `自分のシナリオ${sc.length + 1}`, steps: [{ ym: nextReview, rate: round(lastRate + 0.25, 3) }] }] })
  return html`<${Card} title="自分で作るシナリオ" sub="見直し月（4月・10月）ごとに、その時点の金利を何%にするかを並べます。利上げのあとに利下げも入れられます。行のない見直し月は前の金利のまま"
    right=${html`<button class="btn small soft" onClick=${add}>＋ シナリオを作る</button>`}>
    ${!sc.length ? html`<p class="muted small">まだありません。「＋ シナリオを作る」で、いまの金利 ${lastRate}% からの動きを自分で決められます。</p>` : sc.map((x, i) => html`<div class="loan-sc">
      <div class="row-c" style="justify-content:flex-start;gap:8px"><input class="cell-in" style="max-width:260px" value=${x.name} onChange=${e => setSc(i, { name: e.target.value })} />
        <span style="flex:1"></span><button class="link small" onClick=${() => { if (confirm(`「${x.name}」を消しますか？`)) save({ scenarios: sc.filter((_, j) => j !== i), ...(loan.scenario_id === x.id ? { scenario_id: 'flat' } : {}) }) }}>消す</button></div>
      <div class="chips" style="margin-top:6px">${[...(x.steps || [])].sort((a, b) => (a.ym < b.ym ? -1 : 1)).map(st => { const j = x.steps.indexOf(st); return html`<span class="loan-step">
        <select class="cell-in" value=${st.ym} onChange=${e => setSc(i, { steps: x.steps.map((q, k) => (k === j ? { ...q, ym: e.target.value } : q)) })}>${[...new Set([st.ym, ...reviews])].map(r => html`<option value=${r} selected=${r === st.ym}>${ymShort(r)}見直し</option>`)}</select>
        <input class="cell-in num" type="number" step="0.05" style="width:70px" value=${st.rate} onChange=${e => setSc(i, { steps: x.steps.map((q, k) => (k === j ? { ...q, rate: Number(e.target.value) } : q)) })} />%
        <button class="icon-btn" aria-label="削除" onClick=${() => setSc(i, { steps: x.steps.filter((_, k) => k !== j) })}>✕</button></span>` })}
        <button class="btn small ghost" onClick=${() => { const last = [...(x.steps || [])].sort((a, b) => (a.ym < b.ym ? -1 : 1)).pop(); setSc(i, { steps: [...(x.steps || []), { ym: last ? ymAdd(last.ym, 6) : nextReview, rate: last ? last.rate : lastRate }] }) }}>＋ 次の見直し</button></div>
    </div>`)}
  <//>`
}

/* 実績：金利・返済額・照合点（返済予定表の残高） */
function History({ loan, save }) {
  const rates = [...(loan.rates || [])].sort((a, b) => (a.from < b.from ? -1 : 1))
  const pays = [...(loan.payments || [])].sort((a, b) => (a.from < b.from ? -1 : 1))
  const acts = [...(loan.actuals || [])].sort((a, b) => (a.ym < b.ym ? -1 : 1))
  const upd = (key, list, i, patch) => save({ [key]: list.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  const del = (key, list, i) => save({ [key]: list.filter((_, j) => j !== i) })
  const first = toYm(loan.first_payment)
  return html`<${Card} title="実績" sub="銀行の「金利変更のお知らせ」と返済予定表の数字。過去はこの実績で計算します" pad=${false}>
    <div class="card-b">
      <b class="small">金利（その月の返済から）</b>
      <table class="tbl small edit inl"><tbody>${rates.map((r, i) => html`<tr><td><input type="month" class="cell-in" value=${r.from} onChange=${e => upd('rates', rates, i, { from: e.target.value })} /></td><td><input type="number" step="0.001" class="cell-in num" value=${r.rate} onChange=${e => upd('rates', rates, i, { rate: Number(e.target.value) })} />%</td><td><button class="icon-btn" aria-label="削除" onClick=${() => del('rates', rates, i)}>✕</button></td></tr>`)}</tbody></table>
      <button class="btn small ghost" onClick=${() => save({ rates: [...rates, { from: rates.length ? ymAdd(rates[rates.length - 1].from, 6) : first, rate: rates.length ? rates[rates.length - 1].rate : 0.5 }] })}>＋ 金利</button>
      <b class="small" style="display:block;margin-top:12px">返済額（銀行の額。空ならこの画面で計算）</b>
      <table class="tbl small edit inl"><tbody>${pays.map((r, i) => html`<tr><td><input type="month" class="cell-in" value=${r.from} onChange=${e => upd('payments', pays, i, { from: e.target.value })} /></td><td><input type="number" class="cell-in num" value=${r.amount} onChange=${e => upd('payments', pays, i, { amount: Number(e.target.value) })} />円</td><td><button class="icon-btn" aria-label="削除" onClick=${() => del('payments', pays, i)}>✕</button></td></tr>`)}</tbody></table>
      <button class="btn small ghost" onClick=${() => save({ payments: [...pays, { from: pays.length ? ymAdd(pays[pays.length - 1].from, 60) : first, amount: pays.length ? pays[pays.length - 1].amount : 0 }] })}>＋ 返済額</button>
      <b class="small" style="display:block;margin-top:12px">残高の照合（返済予定表のその月の返済後の残高）</b>
      <table class="tbl small edit inl"><tbody>${acts.map((r, i) => html`<tr><td><input type="month" class="cell-in" value=${r.ym} onChange=${e => upd('actuals', acts, i, { ym: e.target.value })} /></td><td><input type="number" class="cell-in num" value=${r.balance} onChange=${e => upd('actuals', acts, i, { balance: Number(e.target.value) })} />円</td><td><button class="icon-btn" aria-label="削除" onClick=${() => del('actuals', acts, i)}>✕</button></td></tr>`)}</tbody></table>
      <button class="btn small ghost" onClick=${() => save({ actuals: [...acts, { ym: toYm(new Date()), balance: 0 }] })}>＋ 残高</button>
    </div>
  <//>`
}

function Prepays({ loan, save }) {
  const list = [...(loan.prepays || [])].sort((a, b) => (a.ym < b.ym ? -1 : 1))
  const upd = (i, patch) => save({ prepays: list.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  return html`<${Card} title="繰上返済（もしも）" sub="入れると、すべてのシナリオに効きます。期間短縮＝返済額はそのまま早く終わる／返済額軽減＝終わりはそのまま毎月が減る">
    <table class="tbl small edit inl"><tbody>${list.map((r, i) => html`<tr>
      <td><input type="month" class="cell-in" value=${r.ym} onChange=${e => upd(i, { ym: e.target.value })} /></td>
      <td><input type="number" class="cell-in num" value=${r.amount} onChange=${e => upd(i, { amount: Number(e.target.value) })} />円</td>
      <td><select class="cell-in" value=${r.mode} onChange=${e => upd(i, { mode: e.target.value })}>${[['shorten', '期間短縮'], ['reduce', '返済額軽減']].map(([k, l]) => html`<option value=${k} selected=${r.mode === k}>${l}</option>`)}</select></td>
      <td><button class="icon-btn" aria-label="削除" onClick=${() => save({ prepays: list.filter((_, j) => j !== i) })}>✕</button></td></tr>`)}</tbody></table>
    <button class="btn small ghost" onClick=${() => save({ prepays: [...list, { ym: nextReviewYm(toYm(new Date())), amount: 3000000, mode: 'shorten' }] })}>＋ 繰上返済</button>
  <//>`
}

/* 返済予定表：年ごと（12月の行）か月ごと。見直しの月に印 */
function ScheduleTable({ results, sel, setSel, today }) {
  const [mode, setMode] = useLocal('loan.tbl', 'year')
  const r = results.find(x => x.sc.id === sel) || results[0]
  const rows = mode === 'year' ? (() => { const by = {}; for (const x of r.rows) { const y = x.ym.slice(0, 4); const o = (by[y] ||= { ym: `${y}`, pay: 0, interest: 0, principal: 0, prepay: 0, flags: {}, rate: x.rate, n: 0 }); o.pay += x.pay; o.interest += x.interest; o.principal += x.principal; o.prepay += x.prepay; o.balance = x.balance; o.unpaid = x.unpaid; o.rate = x.rate; o.n++; for (const k in x.flags) if (x.flags[k]) o.flags[k] = true; o.monthly = x.flags.final ? o.monthly : x.pay } return Object.values(by) })() : r.rows
  const mark = f => [f.rate && '金利', f.review && '返済額の見直し', f.capped && '125%で抑えた', f.final && '最終回', f.actual && '残高を照合'].filter(Boolean).join('・')
  return html`<${Card} title="返済予定表" pad=${false} right=${html`<select class="small" value=${sel} onChange=${e => setSel(e.target.value)}>${results.map(x => html`<option value=${x.sc.id} selected=${x.sc.id === sel}>${x.sc.name}</option>`)}</select><${Tabs} small tabs=${[['year', '年ごと'], ['month', '月ごと']]} value=${mode} onChange=${setMode} />`}>
    <div class="tbl-wrap" style="max-height:480px"><table class="tbl small">
      <thead><tr><th>${mode === 'year' ? '年' : '返済月'}</th><th class="num">金利</th><th class="num">${mode === 'year' ? '毎月の返済額' : '返済額'}</th>${mode === 'year' && html`<th class="num">年の返済額</th>`}<th class="num">利息</th><th class="num">元金</th><th class="num">未払利息</th><th class="num">残高</th><th>できごと</th></tr></thead>
      <tbody>${rows.map(x => html`<tr class=${cls((mode === 'year' ? x.ym === today.slice(0, 4) : x.ym === today) && 'now', (x.flags.review || x.flags.capped) && 'b')}>
        <td>${mode === 'year' ? x.ym : ymShort(x.ym)}</td><td class="num">${round(x.rate, 3)}%</td>
        <td class="num">${yen(mode === 'year' ? x.monthly : x.pay)}</td>${mode === 'year' && html`<td class="num">${yen(x.pay)}</td>`}
        <td class="num">${yen(x.interest)}</td><td class="num">${yen(x.principal)}</td><td class=${cls('num', x.unpaid > 0 && 'neg')}>${x.unpaid ? yen(x.unpaid) : ''}</td>
        <td class="num">${yen(x.balance)}</td><td class="small muted">${mark(x.flags)}${x.prepay ? `・繰上返済 ${manYen(x.prepay)}` : ''}</td></tr>`)}</tbody>
    </table></div>
  <//>`
}
