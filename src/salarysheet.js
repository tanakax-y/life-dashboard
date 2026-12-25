// 年収シート：年ごとの月給（1〜3月・4〜6月・7〜12月）・賞与（夏に示される年額・夏のベースと加算・冬の実績）・源泉徴収票の記録から、
// 年収・社会保険料・所得税・住民税・手取りを出す。保存すると、将来の見通しの給与（月の額面・年ごとの賞与）と、年金の計算の給与の記録へつなぐ。
// 金額：月給・賞与は万円、源泉徴収票は円（票に書いてあるとおり）
import { YEN, incomeYear, salaryYear, defaultSalary } from './income.js'
import { incomeTaxRaw, floorTo, FUKKO, JUMIN_RATE, JUMIN_KINTOU, lifeInsKojo, kisoKojo, kisoKojoJumin, marginalRate } from './tax.js'
import { retirementAt } from './pension.js'

const num = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v))
const r2 = v => Math.round(v * 100) / 100
export const wareki = y => (y >= 2019 ? `R${y - 2018}` : y >= 1989 ? `H${y - 1988}` : `S${y - 1925}`)
export const SUMMER = 6, WINTER = 12

// 源泉徴収票の欄（円）。key は保存の名前
export const GENSEN = [
  ['pay', '支払金額'], ['after', '給与所得控除後の金額'], ['ded', '所得控除の額の合計額'], ['withheld', '源泉徴収税額'], ['social', '社会保険料等の金額'],
  ['lifeK', '生命保険料の控除額'], ['quakeK', '地震保険料の控除額'], ['housing', '住宅借入金等特別控除の額'], ['spouseInc', '配偶者の合計所得'],
  ['lifeNew', '新生命保険料'], ['lifeOld', '旧生命保険料'], ['medical', '介護医療保険料'], ['penNew', '新個人年金保険料'], ['penOld', '旧個人年金保険料'], ['longOld', '旧長期損害保険料'],
  ['kiso', '基礎控除の額'], ['chosei', '所得金額調整控除額'], ['adj', '調整'],
]

// 年の並びに沿って、月給の空欄を埋める（1〜3月が空なら前の年の7〜12月、なければ0。4〜6月・7〜12月が空ならその前の期間の額）
export function chainRows(rows) {
  const out = []
  let prev = null
  for (const r of [...rows].sort((a, b) => a.year - b.year)) {
    const m1 = num(r.m1), m4 = num(r.m4), m7 = num(r.m7)
    const hasPay = [m1, m4, m7].some(v => v != null)
    let m = null
    if (hasPay) { const a = m1 ?? (prev?.hasPay && prev.year === r.year - 1 ? prev.m[2] : 0); const b = m4 ?? a; m = [a, b, m7 ?? b] }
    const L = num(r.bonusYear), P = num(r.sBase), R = num(r.sAdd)
    const summer = num(r.sTot) ?? (P != null ? P + (R ?? 0) : L != null ? L / 2 : null)
    const winterEst = L != null ? L / 2 : null
    const winter = num(r.wAct) ?? winterEst
    const hasBonus = summer != null || winter != null
    const c = { year: r.year, row: r, hasPay, m, pay: hasPay ? 3 * m[0] + 3 * m[1] + 6 * m[2] : null, L, summer, winterEst, winter, winterDiff: num(r.wAct) != null && winterEst != null ? num(r.wAct) - winterEst : null, hasBonus, bonus: hasBonus ? (summer ?? 0) + (winter ?? 0) : null }
    c.gross = hasPay || hasBonus ? (c.pay ?? 0) + (c.bonus ?? 0) : null
    out.push(c)
    if (hasPay) prev = c
  }
  return out
}

// シートから将来の見通しの給与へ：月の額面（変わる月だけ）・年ごとの賞与・源泉徴収票の実績
export function syncSalary(plan, rows) {
  const S = { ...defaultSalary(), ...JSON.parse(JSON.stringify(plan.salary || {})) }
  const ch = chainRows(rows)
  const periods = []
  let last = null
  for (const c of ch) if (c.hasPay) for (const [mm, v] of [['01', c.m[0]], ['04', c.m[1]], ['07', c.m[2]]]) if (v !== last) { periods.push({ from: `${c.year}-${mm}`, monthly: r2(v) }); last = v }
  const bonusByYear = {}
  for (const c of ch) if (c.hasBonus) bonusByYear[c.year] = [{ month: SUMMER, amount: r2(c.summer ?? 0) }, { month: WINTER, amount: r2(c.winter ?? 0) }]
  if (periods.length) S.periods = periods
  const bys = Object.keys(bonusByYear).map(Number)
  if (bys.length) { const by = Math.max(...bys); S.bonusByYear = bonusByYear; S.bonusYear = by; S.bonuses = bonusByYear[by].map(b => ({ ...b })) }
  // 実績は、源泉徴収税額まで入っている年だけ（見込みで支払金額だけ入れた年は入れない）
  const hist = rows.filter(r => num(r.g?.pay) != null && num(r.g?.withheld) != null).map(r => ({ year: r.year, pay: num(r.g.pay), social: num(r.g.social), withheld: num(r.g.withheld) })).sort((a, b) => a.year - b.year)
  if (hist.length) S.history = hist
  return S
}

// 年金の計算に使う給与の記録（万円）：月給は働いた月の平均×12、賞与は1年の合計
export function pensionHistory(prev = [], rows) {
  const m = Object.fromEntries(prev.map(h => [Number(h.year), h]))
  for (const c of chainRows(rows)) {
    if (!c.hasPay) continue
    const nz = c.m.flatMap((v, i) => Array(i === 2 ? 6 : 3).fill(v)).filter(v => v > 0)
    m[c.year] = { year: c.year, pay: r2(nz.length ? nz.reduce((x, v) => x + v, 0) / nz.length * 12 : 0), bonus: r2(c.bonus ?? 0) }
  }
  return Object.values(m).sort((a, b) => a.year - b.year)
}

// 源泉徴収票の数字から：所得税の検算と、住民税の見積もり（住民税の控除は所得税より小さいので、その差を引き直す）
export function gensenTax(g, year, people = 0) {
  const total = num(g.after) ?? 0, ded = num(g.ded) ?? 0, social = num(g.social) ?? 0
  const lifeK = num(g.lifeK) ?? 0, quakeK = num(g.quakeK) ?? 0, housing = num(g.housing) ?? 0
  const taxable = floorTo(Math.max(0, total - ded), 1000)
  // 2006年分までは旧税率（10・20・30・37%）と定率減税（1999〜2005年 20%・上限25万円、2006年 10%・上限12.5万円）
  const OLD = [[3300000, 0.1, 0], [9000000, 0.2, 330000], [18000000, 0.3, 1230000], [Infinity, 0.37, 2490000]]
  const ob = OLD.find(x => taxable <= x[0])
  const raw = year <= 2006 ? Math.max(0, taxable * ob[1] - ob[2]) : incomeTaxRaw(taxable)
  const teiritsu = year <= 2006 && year >= 1999 ? Math.min(raw * (year === 2006 ? 0.1 : 0.2), year === 2006 ? 125000 : 250000) : 0
  const hIt = Math.min(raw - teiritsu, housing)
  const teigaku = year === 2024 && total <= 18050000 ? 30000 * (1 + people) : 0
  // 復興特別所得税は2013年分から（2012年までは所得税だけ）
  const itCalc = floorTo(Math.max(0, raw - teiritsu - hIt - teigaku) * (year >= 2013 ? 1 + FUKKO : 1), 100)
  const prem = ['lifeNew', 'lifeOld', 'medical', 'penNew', 'penOld'].some(k => num(g[k]))
  const lifeJ = prem ? lifeInsKojo({ generalNew: num(g.lifeNew), generalOld: num(g.lifeOld), medical: num(g.medical), pensionNew: num(g.penNew), pensionOld: num(g.penOld) })[1] : Math.round(lifeK * 7 / 12)
  const quakeJ = Math.min(Math.floor(quakeK / 2), 25000)
  const kisoIt = num(g.kiso) || (year >= 2025 ? kisoKojo(total, year) : year >= 2020 ? 480000 : 380000)
  const kisoJ = year >= 2020 ? kisoKojoJumin(total) : 330000
  const other = Math.max(0, ded - social - lifeK - quakeK - kisoIt) // 配偶者・扶養など（住民税は所得税のおよそ 33/38）
  const dedJ = social + lifeJ + quakeJ + kisoJ + other * 33 / 38
  const taxableJ = floorTo(Math.max(0, total - dedJ), 1000)
  const diff = 50000 + other * 5 / 38
  const adj = (taxableJ <= 2000000 ? Math.min(diff, taxableJ) : Math.max(diff - (taxableJ - 2000000), 50000)) * 0.05
  const hJ = Math.min(Math.max(0, housing - hIt), Math.min(taxable * 0.07, 136500))
  const resident = floorTo(Math.max(0, taxableJ * JUMIN_RATE - adj - hJ), 100) + (total > 450000 ? JUMIN_KINTOU : 0)
  const withheld = num(g.withheld)
  return { taxable, marginal: marginalRate(taxable), itCalc, incomeTax: withheld ?? itCalc, itDiff: withheld != null ? itCalc - withheld : null, resident, social, pay: num(g.pay) }
}

// 年ごとの表：入れた年は入れた値、空いている年は見通しの給与（最後に入れた額から昇給率で伸ばす）
// plan は syncSalary を入れた前提。手取りはふるさと納税を入れない額
export function sheetYears(plan, ctx, rows, years) {
  const ch = Object.fromEntries(chainRows(rows).map(c => [c.year, c]))
  const T = { ...(plan.tax || {}), furusato: {}, furusatoDefault: null }
  const p2 = { ...plan, tax: T }
  const people = T.teigakuPeople ?? ((ctx.people || []).filter(p => p.relation === 'child').length + ((ctx.people || []).some(p => p.relation === 'partner') ? 1 : 0))
  const R = plan.retirement || {}
  const tbl = Object.fromEntries((R.table || []).map(t => [Number(t.age), t]))
  const bd = ctx.profile?.birthday, by = bd ? Number(bd.slice(0, 4)) : null
  const joinY = Number(String(R.joinYm || plan.pension?.joinYm || '').slice(0, 4)) || null
  const out = []
  let prevGross = null
  for (const y of years) {
    const c = ch[y], row = c?.row || { year: y }
    const sal = salaryYear(p2, ctx.profile, y)
    const proj = !c?.hasPay
    const pm = [sal.months[0]?.pay, sal.months[3]?.pay, sal.months[6]?.pay].map(v => (v || 0) / YEN)
    const m = c?.hasPay ? c.m : pm
    const pay = c?.hasPay ? c.pay : sal.months.reduce((x, q) => x + q.pay, 0) / YEN
    const bS = sal.bonuses.filter(b => b.ym.endsWith(`-${String(SUMMER).padStart(2, '0')}`)).reduce((x, b) => x + b.amount, 0) / YEN
    const bW = sal.bonuses.filter(b => b.ym.endsWith(`-${String(WINTER).padStart(2, '0')}`)).reduce((x, b) => x + b.amount, 0) / YEN
    const projB = !c?.hasBonus
    const summer = projB ? bS : c.summer, winter = projB ? bW : c.winter
    const gross = (pay || 0) + (summer || 0) + (winter || 0)
    const age = by ? y - by : null
    const g = row.g || {}
    let tax = null
    if (num(g.pay) != null && num(g.withheld) != null) tax = { ...gensenTax(g, y, people), actual: true }
    else if (gross > 0) {
      const iy = incomeYear(p2, ctx, y)
      tax = { social: iy.si.total, incomeTax: iy.tax.incomeTax, resident: iy.tax.resident, marginal: iy.tax.marginal, taxable: iy.tax.taxable, pay: iy.gross, actual: false, total: iy.tax.total }
    }
    const base = tax ? (tax.actual ? tax.pay : gross * YEN) : 0
    const net = tax ? base - tax.social - tax.incomeTax - tax.resident : null
    const rt = age != null && (R.table || []).length ? { ...retirementAt(R, age), shown: !!tbl[age] && !tbl[age].est, est: !!tbl[age]?.est } : null
    out.push({
      year: y, wareki: wareki(y), yrs: joinY ? y - joinY + 1 : null, age, row, proj, projB, m, pay, L: c?.L ?? null, summer, winterEst: c?.winterEst ?? null, winter, winterDiff: c?.winterDiff ?? null,
      bonus: (summer || 0) + (winter || 0), gross, dGross: prevGross ? gross - prevGross : null, gRate: prevGross ? gross / prevGross - 1 : null,
      tax, net, netRate: net != null && base ? net / base : null, base, gensenGap: num(g.pay) != null && c?.gross != null ? num(g.pay) / YEN - c.gross : null,
      needsReturn: (tax?.actual ? tax.pay : gross * YEN) > 20000000, ret: rt,
    })
    prevGross = gross > 0 ? gross : prevGross
  }
  return out
}
