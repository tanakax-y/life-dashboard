// 住宅ローン（元利均等・変動金利）の返済予定を月ごとに計算する
// - 金利：実績（rates）と、これからのシナリオ（見直し月 4月・10月 → 3か月後の返済から）
// - 返済額：rule '5y125' は「5回目の10月1日」と以後5年ごとに見直し（上限は前の1.25倍、足りない利息は未払利息にためて最終回に精算）
//           rule 'recalc' は金利が変わるたびに残りの回数で計算し直す
// - 金額は円。利息は 残高 × 年利 ÷ 12 の円未満切り捨て（日割りの初回などで銀行の数字と数円ずれることがある）

export const ym = d => (typeof d === 'string' ? d.slice(0, 7) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
export const ymAdd = (s, n) => { const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)) - 1 + n; return `${y + Math.floor(m / 12)}-${String(((m % 12) + 12) % 12 + 1).padStart(2, '0')}` }
export const ymDiff = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7))
export const ymJa = s => `${Number(s.slice(0, 4))}年${Number(s.slice(5, 7))}月`
export const ymShort = s => `${s.slice(2, 4)}/${Number(s.slice(5, 7))}`

// 元利均等の毎月の返済額（円未満は四捨五入）
export function annuity(P, ratePct, n) {
  if (n <= 0) return Math.round(P)
  const r = ratePct / 100 / 12
  if (!r) return Math.ceil(P / n)
  return Math.round(P * r / (1 - (1 + r) ** -n))
}

// 金利の見直し月（4月・10月）→ 反映される返済の月（3か月後）
export const effectiveYm = reviewYm => ymAdd(reviewYm, 3)
// いまより後の、次の金利の見直し月
export function nextReviewYm(from) {
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7))
  if (m < 4) return `${y}-04`
  if (m < 10) return `${y}-10`
  return `${y + 1}-04`
}
// 返済額の見直しが効く月（5y125）：借入後「5回目の10月1日」の翌年1月、以後5年ごと
export function paymentReviewYms(loan, last) {
  const s = loan.start_date
  const y = Number(s.slice(0, 4)), md = s.slice(5)
  const firstOct = md < '10-01' ? y : y + 1 // 借入日が10/1より前なら、その年の10/1が1回目
  const out = []
  for (let k = firstOct + 4; ; k += 5) { const e = `${k + 1}-01`; if (e > last) break; out.push(e) }
  return out
}

/* ---- 金利のシナリオ ----
   steps: [{ ym: 見直し月 'YYYY-04' / 'YYYY-10', rate: % }]（その見直しで金利を何%にするか）
   ひな形は「いまの最新の金利」と「次の見直し月」から作る */
export const PRESETS = [
  { id: 'flat', name: '据え置き', desc: 'いまの金利のまま' },
  { id: 'up', name: '半年ごとに +0.25%（2.5%まで）', desc: '見直しのたびに0.25%ずつ上がり、2.5%で止まる' },
  { id: 'peak', name: '3%まで上がってから下がる', desc: '半年ごとに +0.5% で3%まで → 2年そのまま → 半年ごとに −0.25% で1.5%まで' },
  { id: 'down', name: '利下げ', desc: '次の見直しから半年ごとに −0.25%、1.0%まで' },
]
export function presetSteps(id, lastRate, fromReview) {
  const steps = []
  let r = lastRate, at = fromReview
  const push = v => { r = Math.round(v * 1000) / 1000; steps.push({ ym: at, rate: r }); at = ymAdd(at, 6) }
  if (id === 'up') { while (r < 2.5 - 1e-9) push(Math.min(2.5, r + 0.25)) }
  if (id === 'peak') { while (r < 3 - 1e-9) push(Math.min(3, r + 0.5)); at = ymAdd(at, 18); while (r > 1.5 + 1e-9) push(Math.max(1.5, r - 0.25)) }
  if (id === 'down') { while (r > 1.0 + 1e-9) push(Math.max(1.0, r - 0.25)) }
  return steps
}
export function scenarioList(loan) {
  const rates = sortedBy(loan.rates || [], 'from')
  const last = rates.length ? Number(rates[rates.length - 1].rate) : 0
  const lastFrom = rates.length ? rates[rates.length - 1].from : ym(loan.first_payment)
  // 次の見直し：最新の実績が反映される月より後で、今月より後
  const base = [lastFrom, ym(new Date())].sort()[1]
  let rv = nextReviewYm(base); while (effectiveYm(rv) <= lastFrom) rv = ymAdd(rv, 6)
  const presets = PRESETS.map(p => ({ ...p, preset: true, steps: presetSteps(p.id, last, rv) }))
  const custom = (loan.scenarios || []).map(c => ({ ...c, preset: false, steps: sortedBy(c.steps || [], 'ym') }))
  return { list: [...presets, ...custom], lastRate: last, nextReview: rv }
}
// 当初の想定：借入時の金利が完済まで変わらなかった場合（利上げで増えた利息を比べる元）
export function originalScenario(loan) {
  const rates = sortedBy(loan.rates || [], 'from')
  const rate = rates.length ? Number(rates[0].rate) : 0
  return { id: 'orig', name: `当初の想定（${Math.round(rate * 1000) / 1000}%のまま）`, desc: '借入時の金利が完済まで変わらなかった場合', original: true, rate, steps: [] }
}
const sortedBy = (a, k) => [...a].sort((x, y) => (x[k] < y[k] ? -1 : x[k] > y[k] ? 1 : 0))

/* ---- 返済予定 ----
   返り値 rows: [{ k(回), ym, rate, pay, interest, principal, unpaid（未払利息の残り）, balance（返済後の残高）, prepay, flags }]
   flags: rate=金利が変わった月, review=返済額の見直し月, capped=125%で抑えた, final=最終回, actual=照合点で残高を合わせた */
export function schedule(loan, scenario) {
  const n = Number(loan.months)
  const first = ym(loan.first_payment)
  const lastYm = ymAdd(first, n - 1)
  // 金利の表：実績 ＋ シナリオ（実績より後に効くものだけ）
  // 当初の想定（scenario.original）は金利の実績・あとの返済額の実績・残高の照合点を使わず、借入時の金利だけで計算する
  const orig = !!scenario?.original
  const actualRates = orig ? [{ from: first, rate: Number(scenario.rate) }] : sortedBy((loan.rates || []).map(r => ({ from: r.from, rate: Number(r.rate) })), 'from')
  const lastActual = actualRates.length ? actualRates[actualRates.length - 1].from : ''
  const scen = (scenario?.steps || []).map(s => ({ from: effectiveYm(s.ym), rate: Number(s.rate), scen: true })).filter(s => s.from > lastActual)
  const rateTable = sortedBy([...actualRates, ...scen], 'from')
  const rateAt = m => { let r = rateTable.length ? rateTable[0].rate : 0; for (const x of rateTable) { if (x.from <= m) r = x.rate; else break } return r }
  const payFix = Object.fromEntries((loan.payments || []).filter(p => !orig || p.from <= first).map(p => [p.from, Number(p.amount)]))
  const actual = orig ? {} : Object.fromEntries((loan.actuals || []).map(a => [a.ym, Number(a.balance)]))
  const prepays = {}; for (const p of loan.prepays || []) (prepays[p.ym] ||= []).push(p)
  const reviews = new Set(loan.rule === 'recalc' ? [] : paymentReviewYms(loan, lastYm))
  let bal = Number(loan.principal), unpaid = 0, pay = null, prevRate = null
  const rows = []
  for (let k = 1; k <= n && bal > 0; k++) {
    const m = ymAdd(first, k - 1)
    const rate = rateAt(m)
    const flags = {}
    if (prevRate != null && rate !== prevRate) flags.rate = true
    const remain = n - k + 1
    // 返済額を決める
    if (payFix[m] != null) { pay = payFix[m]; flags.fixed = true }
    else if (pay == null) pay = annuity(bal, rate, remain)
    else if (loan.rule === 'recalc' ? flags.rate : reviews.has(m)) {
      const next = annuity(bal, rate, remain)
      if (loan.rule !== 'recalc' && next > pay * 1.25) { pay = Math.floor(pay * 1.25); flags.capped = true } else pay = next
      flags.review = true
    }
    if (reviews.has(m)) flags.review = true
    const interest = Math.floor(bal * rate / 100 / 12)
    let principal, payNow = pay, unpaidAdd = 0
    if (k === n) { // 最終回：残りの元金と未払利息をまとめて
      principal = bal; payNow = bal + interest + unpaid; unpaid = 0; flags.final = true
    } else if (interest >= pay) {
      principal = 0; unpaidAdd = interest - pay; unpaid += unpaidAdd
    } else {
      let extra = pay - interest
      const payUnpaid = Math.min(unpaid, extra); unpaid -= payUnpaid; extra -= payUnpaid
      principal = Math.min(bal, extra); if (principal < extra) payNow = interest + payUnpaid + principal
    }
    bal -= principal
    // 繰上返済（その月の返済のあと）
    let pre = 0
    for (const p of prepays[m] || []) {
      const a = Math.min(bal, Number(p.amount) || 0); bal -= a; pre += a
      if (p.mode === 'reduce' && bal > 0) { pay = annuity(bal, rate, n - k); flags.review = true }
    }
    if (actual[m] != null) { bal = actual[m]; flags.actual = true }
    if (bal <= 0 && k < n) flags.final = true
    rows.push({ k, ym: m, rate, pay: payNow, interest, principal, unpaidAdd, unpaid, balance: Math.max(0, bal), prepay: pre, flags })
    prevRate = rate
  }
  return rows
}

// 返済予定のまとめ（today 以降の分も）
export function summarizeLoan(rows, today = ym(new Date())) {
  if (!rows.length) return {}
  const cur = rows.find(r => r.ym >= today) || rows[rows.length - 1]
  const before = [...rows].reverse().find(r => r.ym < today)
  const fut = rows.filter(r => r.ym >= today)
  const last = rows[rows.length - 1]
  const sum = (a, k) => a.reduce((x, r) => x + r[k], 0)
  const firstUnpaid = rows.find(r => r.unpaidAdd > 0)
  const nextReview = fut.find(r => r.flags.review && !r.flags.fixed)
  const nextRate = fut.find(r => r.flags.rate)
  return {
    cur, balanceNow: before ? before.balance : rows[0].balance + rows[0].principal,
    endYm: last.ym, finalPay: last.pay, lastRegular: rows.length > 1 ? rows[rows.length - 2].pay : last.pay,
    totalPaid: sum(rows, 'pay') + sum(rows, 'prepay'), totalInterest: sum(rows, 'interest'),
    futurePaid: sum(fut, 'pay') + sum(fut, 'prepay'), futureInterest: sum(fut, 'interest'),
    capped: rows.filter(r => r.flags.capped).length, firstUnpaid: firstUnpaid?.ym || null, maxUnpaid: Math.max(0, ...rows.map(r => r.unpaid)),
    nextReview, nextRate, maxPay: Math.max(...fut.filter(r => !r.flags.final).map(r => r.pay), 0),
  }
}

// 暦年ごとの返済額（万円）と年末の残高（万円）。将来の見通しで使う
export function loanByYear(rows) {
  const out = {}
  for (const r of rows) { const y = Number(r.ym.slice(0, 4)); const o = (out[y] ||= { pay: 0, interest: 0, balance: 0, months: {} }); o.pay += (r.pay + r.prepay) / 10000; o.interest += r.interest / 10000; o.balance = r.balance / 10000; o.months[Number(r.ym.slice(5, 7))] = (r.pay + r.prepay) / 10000 }
  return out
}
export function scenarioById(loan, id) {
  const { list } = scenarioList(loan)
  return list.find(s => s.id === (id || loan.scenario_id)) || list[0]
}
// 将来の見通しで使う：ローンごとに、選んだシナリオの年ごとの返済
export function loansForSim(loans = [], override) {
  return loans.filter(l => !l.archived).map(l => {
    const sc = scenarioById(l, override || l.scenario_id)
    const rows = schedule(l, sc)
    return { loan: l, scenario: sc, rows, byYear: loanByYear(rows) }
  })
}
