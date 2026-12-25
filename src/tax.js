// 税と社会保険（日本・2026年12月時点の制度）。金額はすべて円
// - 給与：社会保険料（健康保険・介護・子ども子育て支援金・厚生年金・雇用保険）→ 給与所得 → 所得控除 → 所得税（復興税込み）・住民税
// - 控除：基礎・扶養・配偶者・社会保険料・生命保険料・地震保険料・医療費・寄附金（ふるさと納税）・所得金額調整控除・住宅ローン控除（税額控除）
// - 退職所得（退職所得控除・1/2課税・10年ルール）、公的年金等控除、国民健康保険料（目安）
// 制度は年分ごとに変わるため year を受け取る。料率は rates で上書きできる（会社の健保組合の料率など）
// 出典（確認日 2026-12）：国税庁 No.2260 所得税の税率・No.1410 給与所得控除・No.1199 基礎控除、財務省 令和8年度税制改正の大綱、
//   協会けんぽ 令和8年度保険料率、厚生労働省 雇用保険料率、日本年金機構 在職老齢年金

export const floorTo = (v, u) => Math.floor(v / u) * u

/* ---- 社会保険料の料率（本人負担・%）---- */
export const DEFAULT_RATES = {
  health: 4.925,   // 健康保険（協会けんぽ東京 2026年度 9.85% の半分）
  care: 0.81,      // 介護保険（40〜64歳。1.62% の半分）
  kosodate: 0.115, // 子ども・子育て支援金（2026年4月分から。0.23% の半分）
  pension: 9.15,   // 厚生年金（18.3% の半分）
  employ: 0.5,     // 雇用保険（一般の事業 2026年度）
}
// 厚生年金の標準報酬月額の上限（2025年改正：2027/9 68万・2028/9 71万・2029/9 75万）
export function pensionCapMonthly(ym) {
  if (ym >= '2029-09') return 750000
  if (ym >= '2028-09') return 710000
  if (ym >= '2027-09') return 680000
  return 650000
}
export const HEALTH_CAP_MONTHLY = 1390000 // 健康保険の標準報酬月額の上限
export const HEALTH_BONUS_CAP_YEAR = 5730000 // 健康保険の標準賞与額の年度の上限
export const PENSION_BONUS_CAP = 1500000 // 厚生年金の標準賞与額の1回の上限

/* 1年分の給与の社会保険料
   months: [{ ym:'2026-01', pay:月の額面 }]（12か月）、bonuses: [{ ym, amount }]、age: その年の年齢（介護は40〜64歳）
   標準報酬月額は千円単位に丸めた額で近似（等級表の代わり） */
export function socialInsurance({ months = [], bonuses = [], age = 45, rates = {} }) {
  const R = { ...DEFAULT_RATES, ...rates }
  const out = { health: 0, care: 0, kosodate: 0, pension: 0, employ: 0 }
  const careOn = age >= 40 && age < 65
  const std = pay => floorTo(Math.min(pay, HEALTH_CAP_MONTHLY), 1000)
  for (const m of months) {
    const pay = Number(m.pay) || 0; if (!pay) continue
    const h = std(pay)
    out.health += h * R.health / 100
    if (careOn) out.care += h * R.care / 100
    if (m.ym >= '2026-04') out.kosodate += h * R.kosodate / 100
    out.pension += Math.min(floorTo(pay, 1000), pensionCapMonthly(m.ym)) * R.pension / 100
    out.employ += pay * R.employ / 100
  }
  let hb = 0
  for (const b of bonuses) {
    const amt = Number(b.amount) || 0; if (!amt) continue
    const sb = Math.min(floorTo(amt, 1000), Math.max(0, HEALTH_BONUS_CAP_YEAR - hb)); hb += sb
    out.health += sb * R.health / 100
    if (careOn) out.care += sb * R.care / 100
    if (b.ym >= '2026-04') out.kosodate += sb * R.kosodate / 100
    out.pension += Math.min(floorTo(amt, 1000), PENSION_BONUS_CAP) * R.pension / 100
    out.employ += amt * R.employ / 100
  }
  for (const k in out) out[k] = Math.round(out[k])
  out.total = out.health + out.care + out.kosodate + out.pension + out.employ
  return out
}

/* ---- 所得・控除 ---- */
// 給与所得控除（令和8・9年分は最低保障 74万＝本則69万＋特例5万）
export function kyuyoKojo(income, year = 2026) {
  const min = year >= 2028 ? 690000 : year >= 2026 ? 740000 : year >= 2020 ? 650000 : 650000
  if (income <= 1900000) return Math.min(income, min)
  if (income <= 3600000) return Math.max(min, income * 0.3 + 80000)
  if (income <= 6600000) return income * 0.2 + 440000
  if (income <= 8500000) return income * 0.1 + 1100000
  return year >= 2020 ? 1950000 : 2200000
}
// 所得金額調整控除（給与850万超で、23歳未満の扶養親族がいる等）
export const choseiKojo = (income, eligible) => (eligible && income > 8500000 ? Math.min(150000, Math.ceil((Math.min(income, 10000000) - 8500000) * 0.1)) : 0)
// 基礎控除（所得税）。令和8・9年分は本則62万（合計所得2,350万まで）、低所得の特例は132万以下だけ反映（それ以外の特例は目安で本則）
export function kisoKojo(total, year = 2026) {
  if (year >= 2026) {
    if (total <= 1320000) return 1040000
    if (total <= 23500000) return 620000
  } else if (year >= 2025) {
    if (total <= 1320000) return 950000
    if (total <= 3360000) return 880000
    if (total <= 4890000) return 680000
    if (total <= 6550000) return 630000
    if (total <= 23500000) return 580000
  } else if (total <= 24000000) return 480000
  if (total <= 24000000) return 480000
  if (total <= 24500000) return 320000
  if (total <= 25000000) return 160000
  return 0
}
// 基礎控除（住民税）
export const kisoKojoJumin = total => (total <= 24000000 ? 430000 : total <= 24500000 ? 290000 : total <= 25000000 ? 150000 : 0)
// 扶養控除（年末の年齢。16歳未満は0）：[所得税, 住民税]
export function fuyoKojo(age) {
  if (age < 16) return [0, 0]
  if (age >= 19 && age <= 22) return [630000, 450000]
  if (age >= 70) return [480000, 380000]
  return [380000, 330000]
}
// 配偶者控除（本人の合計所得1,000万超は0。配偶者の給与103万→123万以下（2025〜）で控除対象。特別控除は略式）：[所得税, 住民税]
export function spouseKojo(ownTotal, spouseIncome, year = 2026) {
  if (ownTotal > 10000000 || spouseIncome == null) return [0, 0]
  const sTotal = Math.max(0, spouseIncome - kyuyoKojo(spouseIncome, year))
  const step = ownTotal <= 9000000 ? 0 : ownTotal <= 9500000 ? 1 : 2
  const base = [[380000, 330000], [260000, 220000], [130000, 110000]][step]
  if (sTotal <= (year >= 2025 ? 580000 : 480000)) return base
  if (sTotal <= 1330000) return base.map(v => Math.round(v * Math.max(0, (1330000 - sTotal) / (1330000 - 950000)))) // 配偶者特別控除（段階を直線で近似）
  return [0, 0]
}
// 生命保険料控除：新制度・旧制度の支払額（区分ごと）→ [所得税, 住民税]
const lifeNew = p => (p <= 20000 ? p : p <= 40000 ? p / 2 + 10000 : p <= 80000 ? p / 4 + 20000 : 40000)
const lifeOld = p => (p <= 25000 ? p : p <= 50000 ? p / 2 + 12500 : p <= 100000 ? p / 4 + 25000 : 50000)
const lifeNewJ = p => (p <= 12000 ? p : p <= 32000 ? p / 2 + 6000 : p <= 56000 ? p / 4 + 14000 : 28000)
const lifeOldJ = p => (p <= 15000 ? p : p <= 40000 ? p / 2 + 7500 : p <= 70000 ? p / 4 + 17500 : 35000)
export function lifeInsKojo(ins = {}) {
  // 区分ごと：旧制度だけで申告（上限5万・住民税3.5万）か、新旧を合わせて（上限4万・2.8万）の大きいほう
  const cat = (n, o, fN, fO, cap) => { const a = Number(n) ? fN(Number(n)) : 0, b = Number(o) ? fO(Number(o)) : 0; return Math.max(b, Math.min(a + b, cap)) }
  const it = cat(ins.generalNew, ins.generalOld, lifeNew, lifeOld, 40000) + cat(ins.pensionNew, ins.pensionOld, lifeNew, lifeOld, 40000) + (Number(ins.medical) ? lifeNew(Number(ins.medical)) : 0)
  const jt = cat(ins.generalNew, ins.generalOld, lifeNewJ, lifeOldJ, 28000) + cat(ins.pensionNew, ins.pensionOld, lifeNewJ, lifeOldJ, 28000) + (Number(ins.medical) ? lifeNewJ(Number(ins.medical)) : 0)
  return [Math.round(Math.min(it, 120000)), Math.round(Math.min(jt, 70000))]
}
export const quakeKojo = p => [Math.min(Number(p) || 0, 50000), Math.min(Math.floor((Number(p) || 0) / 2), 25000)]
export const medicalKojo = (paid, total) => Math.max(0, Math.min(2000000, (Number(paid) || 0) - Math.min(100000, total * 0.05)))

/* ---- 税率 ---- */
const BRACKETS = [[1950000, 0.05, 0], [3300000, 0.1, 97500], [6950000, 0.2, 427500], [9000000, 0.23, 636000], [18000000, 0.33, 1536000], [40000000, 0.4, 2796000], [Infinity, 0.45, 4796000]]
export const incomeTaxRaw = taxable => { const t = floorTo(Math.max(0, taxable), 1000); const b = BRACKETS.find(x => t <= x[0]); return Math.max(0, t * b[1] - b[2]) }
export const marginalRate = taxable => BRACKETS.find(x => taxable <= x[0])[1]
export const FUKKO = 0.021
export const JUMIN_RATE = 0.10, JUMIN_KINTOU = 5000 // 区民税3,000＋都民税1,000＋森林環境税1,000

/* ---- 1年分の所得税・住民税（給与＋そのほかの所得）----
   input: { year, salary（給与収入の合計）, social（社会保険料の合計。給与天引き＋国民年金など）, otherIncome（雑所得などの所得）,
            shokibo（小規模企業共済等掛金：iDeCo・企業型DC の本人掛金。全額が所得控除）,
            ages:{ self }, dependents:[{ age }], spouseIncome, childUnder23（所得金額調整控除）, lifeIns:{...}, quake, medical,
            furusato（ふるさと納税の寄附額）, housing:{ balance（年末残高）, rate（%）, cap, until（最後の年分）, juminCap } } */
export function annualTax(input) {
  const y = input.year || 2026
  const salary = Number(input.salary) || 0
  const kk = salary ? kyuyoKojo(salary, y) : 0
  const kyuyo = Math.max(0, salary - kk)
  const chosei = choseiKojo(salary, input.childUnder23)
  const other = Number(input.otherIncome) || 0
  const total = Math.max(0, kyuyo - chosei) + other
  const social = (Number(input.social) || 0) + (Number(input.shokibo) || 0) // 小規模企業共済等掛金控除も、社会保険料控除と同じく全額を所得から引く（所得税・住民税とも）
  const [life, lifeJ] = lifeInsKojo(input.lifeIns)
  const [quake, quakeJ] = quakeKojo(input.quake)
  const med = medicalKojo(input.medical, total)
  let fuyo = 0, fuyoJ = 0
  for (const d of input.dependents || []) { const [a, b] = fuyoKojo(Number(d.age)); fuyo += a; fuyoJ += b }
  const [sp, spJ] = spouseKojo(total, input.spouseIncome, y)
  const kiso = kisoKojo(total, y), kisoJ = kisoKojoJumin(total)
  const don = Number(input.furusato) || 0
  const kifu = don > 2000 ? Math.min(don, total * 0.4) - 2000 : 0
  const ded = social + life + quake + med + fuyo + sp + kiso + kifu
  const taxable = floorTo(Math.max(0, total - ded), 1000)
  const itRaw = incomeTaxRaw(taxable)
  // 住宅ローン控除（税額控除）：年末残高×1%（上限）。所得税から引き、残りは住民税から（上限 課税総所得×7%・13.65万）
  const H = input.housing
  const hOn = H && (H.until == null || y <= Number(H.until))
  const hMax = hOn ? Math.min(floorTo((Number(H.balance) || 0) * (Number(H.rate ?? 1) / 100), 100), Number(H.cap ?? 400000)) : 0
  const hIt = Math.min(itRaw, hMax)
  const base = itRaw - hIt
  // 2024年分だけの定額減税（所得税3万×本人・同一生計配偶者・扶養親族。合計所得1,805万以下）
  const teigaku = y === 2024 && total <= 18050000 ? 30000 * (1 + (Number(input.teigakuPeople) || 0)) : 0
  // 定額減税は所得税（復興税の前）から引き、復興特別所得税は引いたあとの額に 2.1%
  const incomeTax = floorTo(Math.max(0, base - teigaku) * (1 + FUKKO), 100)
  // 住民税
  const dedJ = social + lifeJ + quakeJ + med + fuyoJ + spJ + kisoJ
  const taxableJ = floorTo(Math.max(0, total - dedJ), 1000)
  let shotoku = taxableJ * JUMIN_RATE
  // 調整控除（合計所得2,500万以下）：人的控除の差（基礎5万＋扶養・配偶者の差）
  if (total <= 25000000) {
    const diff = 50000 + (fuyo - fuyoJ) + (sp - spJ)
    const adj = taxableJ <= 2000000 ? Math.min(diff, taxableJ) * 0.05 : Math.max(diff - (taxableJ - 2000000), 50000) * 0.05
    shotoku = Math.max(0, shotoku - adj)
  }
  const hJ = hOn ? Math.min(hMax - hIt, Math.min(taxable * 0.07, Number(H.juminCap ?? 136500)), shotoku) : 0
  const shotokuPre = shotoku // ふるさと納税の特例分の上限（所得割の2割）は住宅ローン控除の前の所得割で
  shotoku = Math.max(0, shotoku - hJ)
  // ふるさと納税：基本分（寄附−2,000）×10% ＋ 特例分（寄附−2,000）×(90%−所得税率×1.021)（上限 所得割×20%）
  const mr = marginalRate(taxable)
  let furuJ = 0
  if (don > 2000) {
    const basic = Math.min(don, total * 0.3) - 2000
    const special = Math.min((don - 2000) * (0.9 - mr * (1 + FUKKO)), shotokuPre * 0.2)
    furuJ = Math.round(basic * JUMIN_RATE + special)
  }
  const shotokuNet = Math.max(0, floorTo(shotoku - furuJ, 100))
  const resident = shotokuNet + (total > 450000 ? JUMIN_KINTOU : 0)
  // ふるさと納税の上限の目安（寄附0のときの所得割から）
  const shotokuNoDon = don ? null : shotokuPre
  return {
    year: y, salary, kyuyoKojo: kk, kyuyo, chosei, other, total,
    deductions: { social, life, quake, medical: med, fuyo, spouse: sp, kiso, kifu }, dedTotal: ded, taxable, marginal: mr,
    incomeTaxRaw: itRaw, housingIt: hIt, housingJ: hJ, housingMax: hMax, incomeTax,
    jumin: { taxable: taxableJ, deductions: dedJ, shotoku: shotokuNet, kintou: total > 450000 ? JUMIN_KINTOU : 0, furusato: furuJ }, resident,
    furusatoLimit: shotokuNoDon != null ? furusatoLimit(shotokuNoDon, mr) : null,
  }
}
// ふるさと納税の上限の目安：(住民税の所得割×20%) ÷ (90% − 所得税率×1.021) + 2,000円
export const furusatoLimit = (shotokuwari, mr) => floorTo(shotokuwari * 0.2 / (0.9 - mr * (1 + FUKKO)) + 2000, 1000)

/* ---- 退職所得 ----
   years：勤続年数（1年未満の端数は切り上げ）。reduce：同じ年や10年以内に受け取った別の一時金で使った控除（重複期間の分）を差し引く */
export function retirementKojo(years, reduce = 0) {
  const y = Math.max(1, Math.ceil(years))
  const k = y <= 20 ? Math.max(800000, 400000 * y) : 8000000 + 700000 * (y - 20)
  return Math.max(800000, k - reduce)
}
export function retirementTax(amount, years, reduce = 0) {
  const kojo = retirementKojo(years, reduce)
  const taxable = floorTo(Math.max(0, amount - kojo) / 2, 1000)
  const it = floorTo(incomeTaxRaw(taxable) * (1 + FUKKO), 100)
  const jt = floorTo(taxable * JUMIN_RATE, 100)
  return { kojo, taxable, incomeTax: it, resident: jt, tax: it + jt, net: amount - it - jt }
}

/* ---- 公的年金等控除（公的年金・企業年金・DC の年金・年金型の退職金をまとめた収入に対して）----
   otherTotal：公的年金等以外の合計所得（1,000万超で控除が減る） */
export function pensionKojo(income, age, otherTotal = 0) {
  const adj = otherTotal > 20000000 ? 200000 : otherTotal > 10000000 ? 100000 : 0
  let k
  if (age >= 65) {
    if (income <= 3300000) k = 1100000
    else if (income <= 4100000) k = income * 0.25 + 275000
    else if (income <= 7700000) k = income * 0.15 + 685000
    else if (income <= 10000000) k = income * 0.05 + 1455000
    else k = 1955000
  } else {
    if (income <= 1300000) k = 600000
    else if (income <= 4100000) k = income * 0.25 + 275000
    else if (income <= 7700000) k = income * 0.15 + 685000
    else if (income <= 10000000) k = income * 0.05 + 1455000
    else k = 1955000
  }
  return Math.max(0, Math.min(income, k - adj))
}

/* ---- 国民健康保険料（江東区・目安）：前年の所得 − 43万 を基準に、所得割と均等割（1人ごと）。上限あり。料率は前提で直せる ---- */
export const KOKUHO_DEFAULT = { rate: 11.6, careRate: 2.25, perHead: 70000, carePerHead: 17000, cap: 1090000, careCap: 170000 }
export function kokuhoPremium({ total = 0, members = 1, careMembers = 0, rates = {} }) {
  const R = { ...KOKUHO_DEFAULT, ...rates }
  const base = Math.max(0, total - 430000)
  const main = Math.min(R.cap - R.careCap, base * R.rate / 100 + R.perHead * members)
  const care = careMembers ? Math.min(R.careCap, base * R.careRate / 100 + R.carePerHead * careMembers) : 0
  return Math.round(main + care)
}

/* ---- 給与の1年分（月ごとの額面・賞与・社会保険料・税）----
   sal = { periods:[{ from:'YYYY-MM', monthly }], bonuses:[{ month:6, amount }], growth（%/年。periods の最後から先）, extra（年の課税手当） } */
export function salaryMonths(sal, year) {
  const ps = [...(sal?.periods || [])].filter(p => p.from).sort((a, b) => (a.from < b.from ? -1 : 1))
  if (!ps.length) return { months: [], bonuses: [] }
  const last = ps[ps.length - 1], g = (Number(sal.growth) || 0) / 100
  const lastY = Number(last.from.slice(0, 4))
  const months = []
  for (let m = 1; m <= 12; m++) {
    const ym = `${year}-${String(m).padStart(2, '0')}`
    let cur = ps[0] // 最初の期間より前は、最初の額で
    for (const p of ps) if (p.from <= ym) cur = p
    let pay = cur ? Number(cur.monthly) || 0 : 0
    if (cur === last && year > lastY) pay = pay * (1 + g) ** (year - lastY)
    months.push({ ym, pay: Math.round(pay) })
  }
  const bYear = Number(sal.bonusYear) || lastY
  // 年ごとの賞与（年収シートから）：その年か、それより前でいちばん近い年の額。最後の年より後は昇給率で伸ばす
  const bys = sal.bonusByYear ? Object.keys(sal.bonusByYear).map(Number).filter(y => y <= year) : []
  const src = bys.length ? { list: sal.bonusByYear[Math.max(...bys)], from: Math.max(...bys) } : { list: sal.bonuses || [], from: bYear }
  const bonuses = src.list.map(b => ({ ym: `${year}-${String(b.month).padStart(2, '0')}`, amount: Math.round((Number(b.amount) || 0) * (year > src.from ? (1 + g) ** (year - src.from) : 1)) }))
  return { months, bonuses }
}
