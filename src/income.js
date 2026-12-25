// 給与の額面から、社会保険料・所得税・住民税・手取りを年ごと・月ごとに出す（前提 plan.salary・plan.tax、金額の入力は万円、計算は円）
// 住民税はその年の所得に対して翌年6月〜翌々年5月に払う。住宅ローン控除の年末残高は住宅ローンのタブの計算（ctx.loanBal：万円）から
import { socialInsurance, annualTax, salaryMonths, furusatoLimit, marginalRate } from './tax.js'

export const YEN = 10000
const yearOf = d => (d ? Number(String(d).slice(0, 4)) : null)
export const ageAtYearEnd = (bd, y) => (bd ? y - yearOf(bd) : null)

export function defaultSalary(y = new Date().getFullYear()) {
  return { periods: [{ from: `${y}-01`, monthly: 50 }], bonuses: [{ month: 6, amount: 100 }, { month: 12, amount: 100 }], growth: 1, extra: 0, history: [] }
}
export function defaultTax() {
  return { rates: {}, lifeIns: {}, quake: 0, medical: 0, furusato: {}, furusatoDefault: null, spouseIncome: null, housingUntil: null, housingCap: 40, teigakuPeople: null }
}
// 住宅ローン控除の最後の年分（入居の年から10年。2019/10〜2020年の入居などは13年だが、ここでは前提で直す）
export function housingUntilDefault(loans = []) {
  const l = loans.find(x => !x.archived)
  return l?.start_date ? yearOf(l.start_date) + 9 : null
}

// 給与をやめる月：前提の salary.endYm、なければ退職する年齢の誕生月
export function salaryEndYm(plan, profile) {
  if (plan.salary?.endYm) return plan.salary.endYm
  const bd = profile?.birthday, ra = profile?.retire_age || 65
  if (!bd) return null
  return `${yearOf(bd) + ra}-${bd.slice(5, 7)}`
}

// 1年分の給与（円）。退職の月より後は0
export function salaryYear(plan, profile, year) {
  const S = plan.salary || defaultSalary()
  const toYen = { ...S, periods: (S.periods || []).map(p => ({ ...p, monthly: (Number(p.monthly) || 0) * YEN })), bonuses: (S.bonuses || []).map(b => ({ ...b, amount: (Number(b.amount) || 0) * YEN })), bonusByYear: S.bonusByYear ? Object.fromEntries(Object.entries(S.bonusByYear).map(([y, l]) => [y, l.map(b => ({ ...b, amount: (Number(b.amount) || 0) * YEN }))])) : null }
  const { months, bonuses } = salaryMonths(toYen, year)
  const end = salaryEndYm(plan, profile)
  const cut = ym => !end || ym <= end
  const ms = months.map(m => ({ ...m, pay: cut(m.ym) ? m.pay : 0 }))
  const bs = bonuses.map(b => ({ ...b, amount: cut(b.ym) ? b.amount : 0 }))
  const extra = cut(`${year}-12`) ? (Number(S.extra) || 0) * YEN * (1 + (Number(S.growth) || 0) / 100) ** Math.max(0, year - (yearOf(S.periods?.[S.periods.length - 1]?.from) || year)) : 0
  return { months: ms, bonuses: bs, extra: Math.round(extra), gross: ms.reduce((x, m) => x + m.pay, 0) + bs.reduce((x, b) => x + b.amount, 0) + Math.round(extra) }
}

// DC（iDeCo・企業型DC のマッチング）の本人掛金：その年に払う額（円）。給与のある年・掛金を出す年齢まで
export function dcOwnYear(plan, age, gross) {
  const dc = plan?.buckets?.dc
  if (!dc || !gross || age > Number(dc.until ?? 59)) return 0
  return (Number(dc.monthly) || 0) * 12 * YEN
}

// その年の税の計算（給与＋そのほかの所得 otherIncome 円・社会保険料の追加 socialAdd 円）
export function incomeYear(plan, ctx, year, opt = {}) {
  const { profile, people = [] } = ctx
  const T = { ...defaultTax(), ...(plan.tax || {}) }
  const sal = salaryYear(plan, profile, year)
  const age = ageAtYearEnd(profile?.birthday, year) ?? 45
  const si = socialInsurance({ months: sal.months, bonuses: sal.bonuses, age, rates: T.rates })
  const kids = people.filter(p => p.relation === 'child' && p.birthday)
  const kidAges = kids.map(k => ageAtYearEnd(k.birthday, year))
  const partner = people.find(p => p.relation === 'partner')
  const fz = T.furusato?.[year] ?? T.furusatoDefault
  const hu = T.housingUntil ?? housingUntilDefault(ctx.loans)
  const bal = ctx.loanBal?.[year]
  const input = {
    year, salary: sal.gross, social: si.total + (opt.socialAdd || 0), otherIncome: opt.otherIncome || 0, shokibo: dcOwnYear(plan, age, sal.gross),
    dependents: kidAges.filter(a => a >= 0).map(a => ({ age: a })), spouseIncome: partner ? (T.spouseIncome ?? 0) * YEN : null,
    childUnder23: kidAges.some(a => a >= 0 && a < 23), lifeIns: T.lifeIns, quake: T.quake, medical: T.medical,
    furusato: fz != null ? Number(fz) * YEN : 0, teigakuPeople: T.teigakuPeople ?? (kids.length + (partner ? 1 : 0)),
    housing: bal != null && hu ? { balance: bal * YEN, until: hu, cap: (Number(T.housingCap) || 40) * YEN } : null,
  }
  const tax = annualTax(input)
  // ふるさと納税の上限（寄附0の住民税の所得割から。住宅ローン控除で減る前の所得割を使う）
  const t0 = fz ? annualTax({ ...input, furusato: 0 }) : tax
  const limit = t0.furusatoLimit ?? furusatoLimit(t0.jumin.shotoku + t0.housingJ, marginalRate(t0.taxable))
  return { year, age, sal, si, tax, gross: sal.gross, furusato: fz != null ? Number(fz) * YEN : 0, furusatoLimit: limit,
    // その年の所得に対する手取り（住民税はこの年の所得の分で見る）
    netOwn: sal.gross - si.total - tax.incomeTax - tax.resident }
}

// 年ごと：その年に実際に出ていく住民税（前年・前々年の所得の分）も入れた手取り
export function incomeYears(plan, ctx, from, to) {
  const res = {}
  for (let y = from - 2; y <= to; y++) res[y] = incomeYear(plan, ctx, y)
  const out = []
  for (let y = from; y <= to; y++) {
    const r = res[y]
    const residentPaid = Math.round(res[y - 2].tax.resident * 5 / 12 + res[y - 1].tax.resident * 7 / 12)
    out.push({ ...r, residentPaid, netPaid: r.gross - r.si.total - r.tax.incomeTax - residentPaid })
  }
  return out
}

// 月ごと：額面・賞与・社会保険料・所得税（年の税を額面の割合で配る近似）・住民税（6月で切り替え）・手取り
export function incomeMonths(plan, ctx, fromYm, n = 12) {
  const y0 = Number(fromYm.slice(0, 4))
  const ys = {}
  for (let y = y0 - 2; y <= y0 + Math.ceil(n / 12) + 1; y++) ys[y] = incomeYear(plan, ctx, y)
  const T = { ...defaultTax(), ...(plan.tax || {}) }
  const out = []
  let [y, m] = [y0, Number(fromYm.slice(5, 7))]
  for (let i = 0; i < n; i++) {
    const ym = `${y}-${String(m).padStart(2, '0')}`
    const r = ys[y]
    const mo = r.sal.months.find(x => x.ym === ym) || { pay: 0 }
    const bo = r.sal.bonuses.filter(b => b.ym === ym).reduce((x, b) => x + b.amount, 0)
    const si = socialInsurance({ months: [{ ym, pay: mo.pay }], bonuses: bo ? [{ ym, amount: bo }] : [], age: r.age, rates: T.rates }).total
    const g = mo.pay + bo
    const it = r.gross ? Math.round(r.tax.incomeTax * g / r.gross) : 0
    const rs = Math.round((m >= 6 ? ys[y - 1] : ys[y - 2]).tax.resident / 12)
    out.push({ ym, pay: mo.pay, bonus: bo, gross: g, si, incomeTax: it, resident: rs, net: g - si - it - rs })
    m++; if (m > 12) { m = 1; y++ }
  }
  return out
}

// 年収を変えたとき（いまの月給・賞与の割合のまま）
export function sweep(plan, ctx, year, grossList) {
  const base = salaryYear(plan, ctx.profile, year)
  return grossList.map(G => {
    const k = base.gross ? G / base.gross : 0
    const p2 = { ...plan, salary: { ...(plan.salary || {}), periods: (plan.salary?.periods || []).map(p => ({ ...p, monthly: (Number(p.monthly) || 0) * k })), bonuses: (plan.salary?.bonuses || []).map(b => ({ ...b, amount: (Number(b.amount) || 0) * k })), bonusByYear: plan.salary?.bonusByYear ? Object.fromEntries(Object.entries(plan.salary.bonusByYear).map(([y, l]) => [y, l.map(b => ({ ...b, amount: (Number(b.amount) || 0) * k }))])) : null, extra: (Number(plan.salary?.extra) || 0) * k, growth: 0, endYm: null } }
    const r = incomeYear(p2, ctx, year)
    return { G, si: r.si.total, it: r.tax.incomeTax, rs: r.tax.resident, net: r.netOwn, mr: r.tax.marginal, limit: r.furusatoLimit }
  })
}
