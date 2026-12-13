// 月ごとのCF：将来の見通しの年ごとの内訳（rows[].items）を、実際の月に配る。金額は万円
//  給与は額面からの月の手取り（賞与月・6月の住民税の切り替え）、児童手当・018サポートは入金の月、住宅ローンは返済予定表の月、
//  ふるさと納税は12月、年払いの保険は契約の月、見落としの一覧で月を決めたものはその月、ほかは年額÷12
import { incomeMonths, YEN } from './income.js'
import { benefitFlows } from './benefits.js'
const round1 = v => Math.round(v * 10) / 10
import { salaryMode } from './flows-plus.js'
import { ymAdd } from './loan.js'

export const MCOLS = [
  { k: 'salary', l: '給与（額面）', g: 'in' }, { k: 'pension', l: '年金', g: 'in' }, { k: 'benefit', l: '給付', g: 'in' }, { k: 'inOther', l: 'その他', g: 'in' },
  { k: 'tax', l: '税・社保', g: 'out' }, { k: 'housing', l: '住宅', g: 'out' }, { k: 'living', l: '生活費', g: 'out' }, { k: 'leisure', l: 'ゆとり費', g: 'out' },
  { k: 'insurance', l: '保険', g: 'out' }, { k: 'edu', l: '教育', g: 'out' }, { k: 'outOther', l: 'その他', g: 'out' },
]
const colOf = it => {
  if (it.k === 'in') return it.c === 'work' ? 'salary' : it.c === 'pension' ? 'pension' : it.benefit || it.c === 'benefit' ? 'benefit' : 'inOther'
  if (it.c === 'edu' || it.k === 'edu') return 'edu'
  return ['housing', 'living', 'leisure', 'insurance', 'tax'].includes(it.c) ? it.c : 'outOther'
}

export function monthlyCF(plan, ctx, rows, loans, fromYm, n = 24) {
  const toYm = ymAdd(fromYm, n - 1)
  const { profile, people = [] } = ctx
  const by = profile?.birthday ? Number(profile.birthday.slice(0, 4)) : null
  const bm = profile?.birthday ? Number(profile.birthday.slice(5, 7)) : 4
  const sal = salaryMode(plan) ? incomeMonths(plan, ctx, fromYm, n) : null
  const ben = benefitFlows(plan, people, fromYm, toYm).pays
  const months = []
  for (let i = 0; i < n; i++) months.push({ ym: ymAdd(fromYm, i), items: [] })
  const at = ym => months.find(x => x.ym === ym)
  const put = (ym, it) => { const m = at(ym); if (m && it.v) m.items.push({ ...it, col: colOf(it) }) }
  const loanMonth = (y, m) => { let v = 0; for (const L of loans || []) v += L.byYear[y]?.months?.[m] || 0; return v }
  for (const m of months) {
    const y = Number(m.ym.slice(0, 4)), mo = Number(m.ym.slice(5, 7))
    const row = rows.find(r => r.year === y); if (!row) continue
    for (const it of row.items || []) {
      if (it.into) continue // 奨励金・会社掛金は持株会・DC へ（現金ではない）
      if (sal && (it.self || it.selfTax || it.name === '前の年の所得の住民税')) continue // 下で月の額に
      if (it.benefit) continue // 下で入金の月に
      if (it.loan) { put(m.ym, { ...it, v: loanMonth(y, mo) }); continue }
      if (/^ふるさと納税/.test(it.name)) { if (mo === Number(plan.tax?.furusatoMonth || 12)) put(m.ym, it); continue }
      if (it.policy) { // 年払いは払う月（契約の月）に、月払いは毎月
        const pm = Number(it.policy.payMonth) || Number((it.policy.startYm || '').slice(5, 7)) || 1
        if (it.policy.mode === 'year') { if (mo === pm) put(m.ym, it) } else put(m.ym, { ...it, v: it.v / 12 })
        continue
      }
      if (it.months?.length) { if (it.months.includes(mo)) put(m.ym, { ...it, v: it.v / it.months.length }); continue }
      if (it.month) { if (Number(it.month) === mo) put(m.ym, it); continue }
      if (it.oneoff) { if (mo === bm) put(m.ym, it); continue }
      put(m.ym, { ...it, v: it.v / 12 })
    }
    if (sal) {
      const s = sal.find(x => x.ym === m.ym)
      if (s?.gross > 0) {
        put(m.ym, { k: 'in', c: 'work', self: true, name: s.bonus ? `本人の給与（月給 ${round1(s.pay / YEN)}万＋賞与 ${round1(s.bonus / YEN)}万）` : '本人の給与（額面）', v: s.gross / YEN })
        put(m.ym, { k: 'out', c: 'tax', name: '社会保険料', v: s.si / YEN })
        put(m.ym, { k: 'out', c: 'tax', name: '所得税（源泉）', v: s.incomeTax / YEN })
      }
      if (s?.resident > 0) put(m.ym, { k: 'out', c: 'tax', name: m.ym.slice(5) >= '06' ? `住民税（${y - 1}年の所得の分）` : `住民税（${y - 2}年の所得の分）`, v: s.resident / YEN })
    }
    for (const p of ben.filter(b => b.ym === m.ym)) put(m.ym, { k: 'in', c: 'benefit', benefit: true, name: `${p.name}（${p.child}・${p.months.length}か月分）`, v: p.amount / YEN })
  }
  let cum = 0
  for (const m of months) {
    m.c = Object.fromEntries(MCOLS.map(c => [c.k, 0]))
    for (const it of m.items) m.c[it.col] += it.v
    m.in = MCOLS.filter(c => c.g === 'in').reduce((x, c) => x + m.c[c.k], 0)
    m.out = MCOLS.filter(c => c.g === 'out').reduce((x, c) => x + m.c[c.k], 0)
    m.net = m.in - m.out
    // 積立・掛金（現預金から投信・持株会・DC へ。賞与月の分は6・12月に半分ずつ）
    const age = by ? Number(m.ym.slice(0, 4)) - by : 0, mo = Number(m.ym.slice(5, 7)), ra = profile?.retire_age || 65, Bk = plan.buckets || {}
    const on = (b, def) => age <= Number(b?.until ?? def)
    const bon = b => (mo === 6 || mo === 12 ? (Number(b?.bonus) || 0) / 2 : 0)
    m.save = { invest: on(Bk.invest, ra - 1) ? (Number(Bk.invest?.monthly) || 0) + bon(Bk.invest) : 0, espp: on(Bk.espp, ra - 1) ? (Number(Bk.espp?.monthly) || 0) + bon(Bk.espp) : 0, dc: on(Bk.dc, 59) ? Number(Bk.dc?.monthly) || 0 : 0 }
    m.saveAll = m.save.invest + m.save.espp + m.save.dc
    m.cash = m.net - m.saveAll; cum += m.cash; m.cum = cum
  }
  return months
}
