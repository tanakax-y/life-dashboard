// 老後の受け取り：公的年金（繰上げ・繰下げ・加給・在職老齢）・退職金（一時金／年金）・DC（一時金／年金）・年金型保険を、
// 受け取り方のパターンごとに年ごとの手取り（税・社会保険料を引いた額）にして比べる。入力は万円、計算は円
// 出典（確認日 2026-12）：日本年金機構 令和8年度の年金額（基礎年金満額 847,300円/年）・繰上げ・繰下げ・在職老齢年金（基準額65万円）、
//   国税庁 No.1420 退職金を受け取ったとき（重複期間の調整）、令和7年度改正（DC一時金→退職金の調整期間を10年に）
import { retirementKojo, incomeTaxRaw, floorTo, FUKKO, JUMIN_RATE, pensionKojo, annualTax, kokuhoPremium } from './tax.js'
import { salaryYear, incomeYear, YEN } from './income.js'

export const BASIC_FULL = 847300 // 老齢基礎年金の満額（2026年度・年額）
export const KAKYU_DEFAULT = 42.4 // 加給年金（配偶者・特別加算込み・万円/年。2026年度の目安）
export const KOSEI_RATE = 5.481 / 1000 // 報酬比例（2003年4月以後の期間）
const yearOf = d => (d ? Number(String(d).slice(0, 4)) : null)
const ymOf = (y, m) => `${y}-${String(m).padStart(2, '0')}`
const ymDiff = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7))

// 受け取り始める年齢（歳・小数で月）→ 増減の率
export function startFactor(age) {
  const m = Math.round((age - 65) * 12)
  if (m < 0) return Math.max(0.76, 1 + 0.004 * m) // 繰上げ：1か月 −0.4%（60歳で −24%）
  return 1 + 0.007 * Math.min(m, 120) // 繰下げ：1か月 +0.7%（75歳で +84%）
}

/* ---- 公的年金の見込み（65歳から受け取る年額・円）----
   P = plan.pension：{ joinYm（厚生年金に入った月）, basicMonths（国民年金の納付月数・最大480）, history:[{ year, pay（給与の年額・万円）, bonus（賞与の年額・万円） }],
                        override:{ basic, kosei }（ねんきん定期便の65歳からの年額・万円）, partner:{ basic, kosei, start }, kakyu（万円）, kakyuOn } */
export function estimatePension(plan, profile) {
  const P = plan.pension || {}
  const bd = profile?.birthday
  const by = yearOf(bd), bm = bd ? Number(bd.slice(5, 7)) : 4
  const endYm = plan.salary?.endYm || (bd ? ymOf(by + (profile?.retire_age || 65), bm) : null)
  const join = P.joinYm || (by ? ymOf(by + 22, 4) : null)
  // 年ごとの標準報酬（月額の上限 2020/9 から65万・それまで62万、賞与は1回150万×2回）
  const hist = Object.fromEntries((P.history || []).map(h => [Number(h.year), h]))
  let total = 0, months = 0
  if (join && endYm) {
    const y0 = yearOf(join), y1 = yearOf(endYm)
    for (let y = y0; y <= y1; y++) {
      const mFrom = y === y0 ? Number(join.slice(5, 7)) : 1, mTo = y === y1 ? Number(endYm.slice(5, 7)) - 1 : 12
      const n = Math.max(0, mTo - mFrom + 1); if (!n) continue
      let pay, bonus
      if (hist[y]) { pay = (Number(hist[y].pay) || 0) * YEN / 12; bonus = (Number(hist[y].bonus) || 0) * YEN }
      else { const s = salaryYear(plan, profile, y); const ms = s.months.filter(m => m.pay); pay = ms.length ? ms.reduce((x, m) => x + m.pay, 0) / ms.length : 0; bonus = s.bonuses.reduce((x, b) => x + b.amount, 0) }
      const cap = y >= 2030 ? 750000 : y >= 2028 ? 710000 : y >= 2027 ? 680000 : y >= 2021 ? 650000 : 620000
      total += Math.min(pay, cap) * n + Math.min(bonus / 2, 1500000) * Math.min(2, Math.round(2 * n / 12))
      months += n
    }
  }
  const est = { kosei: Math.round(total * KOSEI_RATE), basic: Math.round(BASIC_FULL * Math.min(480, Number(P.basicMonths ?? 480)) / 480), months }
  const ov = P.override || {}
  return { est, basic: ov.basic != null && ov.basic !== '' ? Number(ov.basic) * YEN : est.basic, kosei: ov.kosei != null && ov.kosei !== '' ? Number(ov.kosei) * YEN : est.kosei, months }
}

/* ---- 退職金（年齢ごとの見込み）----
   R = plan.retirement：{ table:[{ age, total（万円）, annuity（うち年金部分・万円） }], growLump, growAnnuity（最後の年齢より後の1年の増え方・万円）,
                          extraLump（補填金など別の一時金・万円）, age（受け取る年齢）, joinYm（勤続の始まり）, dcJoinYm（DC に入った月）, rate（年金部分の予定利率 %）} */
export function retirementAt(R = {}, age) {
  const t = [...(R.table || [])].sort((a, b) => a.age - b.age)
  if (!t.length) return { total: 0, annuity: 0, lump: 0 }
  let row = t.find(x => Number(x.age) === age)
  if (!row) {
    const last = t[t.length - 1], first = t[0]
    if (age > last.age) { const k = age - last.age; row = { total: Number(last.total) + k * ((Number(R.growLump) || 0) + (Number(R.growAnnuity) || 0)), annuity: Number(last.annuity) + k * (Number(R.growAnnuity) || 0) } }
    else if (age < first.age) row = first
    else { const lo = [...t].reverse().find(x => x.age < age), hi = t.find(x => x.age > age); const f = (age - lo.age) / (hi.age - lo.age); row = { total: lo.total + (hi.total - lo.total) * f, annuity: lo.annuity + (hi.annuity - lo.annuity) * f } }
  }
  const total = Number(row.total) || 0, annuity = Math.min(total, Number(row.annuity) || 0)
  return { total: total * YEN, annuity: annuity * YEN, lump: (total - annuity) * YEN }
}
// 元利均等の年金額（年払い）
export const annuityPay = (P, ratePct, years) => { const r = (Number(ratePct) || 0) / 100, n = Math.max(1, Number(years) || 1); return r ? P * r / (1 - (1 + r) ** -n) : P / n }

/* ---- 退職所得の税（一時金を受け取る出来事の並び）----
   events: [{ year, kind:'retire'|'dc', amount（円）, from（勤続の始まり YYYY-MM）, to（終わり YYYY-MM） }]
   同じ年はまとめて1つの控除。前の年以前に受け取った一時金と勤続期間が重なるときは、重なった年数の控除を差し引く：
   退職金のあとの DC 一時金は19年以内、DC 一時金のあとの退職金は2026年から9年以内（10年ルール） */
export function lumpTaxes(events) {
  const byYear = {}
  for (const e of events.filter(x => x.amount > 0)) (byYear[e.year] ||= []).push(e)
  const years = Object.keys(byYear).map(Number).sort((a, b) => a - b)
  const out = []
  const done = []
  for (const y of years) {
    const es = byYear[y]
    const from = es.map(e => e.from).sort()[0], to = es.map(e => e.to).sort().reverse()[0]
    const svc = Math.ceil(Math.max(1, ymDiff(from, to)) / 12)
    let reduce = 0
    for (const p of done) {
      const kindsNow = es.map(e => e.kind), look = kindsNow.includes('retire') && p.kinds.every(k => k === 'dc') ? (y >= 2026 ? 9 : 4) : 19
      if (y - p.year > look) continue
      const ov = Math.max(0, ymDiff(from > p.from ? from : p.from, to < p.to ? to : p.to))
      const ovY = Math.floor(ov / 12)
      if (ovY > 0) reduce += ovY <= 20 ? 400000 * ovY : 8000000 + 700000 * (ovY - 20)
    }
    const amount = es.reduce((x, e) => x + e.amount, 0)
    const full = retirementKojo(svc)
    const kojo = Math.max(0, full - reduce)
    const taxable = floorTo(Math.max(0, amount - kojo) / 2, 1000)
    const it = floorTo(incomeTaxRaw(taxable) * (1 + FUKKO), 100), jt = floorTo(taxable * JUMIN_RATE, 100)
    out.push({ year: y, kinds: es.map(e => e.kind), amount, svc, kojo, reduced: reduce, taxable, incomeTax: it, resident: jt, tax: it + jt, net: amount - it - jt })
    done.push({ year: y, from, to, kinds: es.map(e => e.kind) })
  }
  return out
}

/* ---- 受け取り方のパターン ----
   { id, name, selfBasic（本人の基礎年金を受け取り始める年齢）, selfKosei（厚生年金）, partnerStart, db:'lump'|'annuity', dbYears, dc:'lump'|'annuity', dcAge, dcYears } */
export function defaultPatterns(R = {}) {
  const ra = Number(R.age) || 60
  return [
    { id: 'base', name: '65歳から・退職金も DC も一時金', selfBasic: 65, selfKosei: 65, partnerStart: 65, db: 'lump', dbYears: 15, dc: 'lump', dcAge: ra, dcYears: 10 },
    { id: 'defer70', name: '公的年金を70歳に繰り下げ', selfBasic: 70, selfKosei: 70, partnerStart: 65, db: 'lump', dbYears: 15, dc: 'lump', dcAge: ra, dcYears: 10 },
    { id: 'dbann', name: '退職金の年金部分を年金で', selfBasic: 65, selfKosei: 65, partnerStart: 65, db: 'annuity', dbYears: 15, dc: 'lump', dcAge: ra, dcYears: 10 },
    { id: 'dcann', name: 'DC を年金で（10年）', selfBasic: 65, selfKosei: 65, partnerStart: 65, db: 'lump', dbYears: 15, dc: 'annuity', dcAge: ra, dcYears: 10 },
  ]
}
export function patternList(plan) {
  const R = plan.retirement || {}
  const saved = plan.payout?.patterns
  return saved?.length ? saved : defaultPatterns(R)
}

/* 年ごとの受け取り（本人の年齢 fromAge〜endAge）。dcValueAt(age)：その年齢の DC の残高（円） */
export function payoutRows(plan, ctx, pat, { dcValueAt = () => 0, endAge } = {}) {
  const { profile, people = [] } = ctx
  const bd = profile?.birthday, by = yearOf(bd) || 1980
  const partner = people.find(p => p.relation === 'partner'), pby = yearOf(partner?.birthday)
  const P = plan.pension || {}, R = plan.retirement || {}
  const pen = estimatePension(plan, profile)
  const leave = Number(R.age) || Math.min(profile?.retire_age || 65, 60)
  const ret = retirementAt(R, leave)
  const extra = (Number(R.extraLump) || 0) * YEN
  const joinYm = R.joinYm || P.joinYm || ymOf(by + 22, 4)
  const bm = bd ? Number(bd.slice(5, 7)) : 4
  const leaveYm = ymOf(by + leave, bm)
  const dcJoin = R.dcJoinYm || joinYm
  const dcAge = Number(pat.dcAge) || leave
  const dcVal = dcValueAt(dcAge)
  const end = endAge ?? plan.endAge ?? 95
  const fBasic = startFactor(Number(pat.selfBasic) || 65), fKosei = startFactor(Number(pat.selfKosei) || 65)
  const partnerBasic = (P.partner?.basic != null && P.partner.basic !== '' ? Number(P.partner.basic) * YEN : BASIC_FULL), partnerKosei = (Number(P.partner?.kosei) || 0) * YEN
  const fPartner = startFactor(Number(pat.partnerStart) || 65)
  const kakyu = P.kakyuOn === false || !partner ? 0 : (Number(P.kakyu ?? KAKYU_DEFAULT)) * YEN
  // 一時金の出来事
  const ev = []
  const dbLump = pat.db === 'annuity' ? 0 : ret.annuity
  ev.push({ year: by + leave, kind: 'retire', amount: ret.lump + dbLump + extra, from: joinYm, to: leaveYm })
  if (pat.dc !== 'annuity' && dcVal > 0) ev.push({ year: by + dcAge, kind: 'dc', amount: dcVal, from: dcJoin, to: ymOf(by + dcAge, bm) })
  const lumps = lumpTaxes(ev)
  const dbPay = pat.db === 'annuity' ? annuityPay(ret.annuity, R.rate ?? 1.5, pat.dbYears) : 0
  const dcPay = pat.dc === 'annuity' && dcVal > 0 ? annuityPay(dcVal, R.dcRate ?? 0, pat.dcYears) : 0
  const policies = (plan.policies || [])
  const rows = []
  for (let age = Math.min(leave, dcAge, 60); age <= end; age++) {
    const year = by + age
    // 公的年金：受け取り始めた年からの年額（始めた年は誕生月の翌月から：月数で按分）
    const part = (startAge, amount) => { if (!amount) return 0; const sm = Math.round(startAge * 12); const am = age * 12; if (am + 12 <= sm) return 0; const months = Math.min(12, am + 12 - sm); return amount * months / 12 }
    const basic = part(Number(pat.selfBasic) || 65, pen.basic * fBasic)
    let kosei = part(Number(pat.selfKosei) || 65, pen.kosei * fKosei)
    // 在職老齢年金：その年の給与（総報酬月額相当）と厚生年金の月額の合計が65万円を超えた分の半分を止める
    const sal = salaryYear(plan, profile, year)
    if (kosei && sal.gross) { const over = Math.max(0, (kosei / 12 + sal.gross / 12 - 650000) / 2) * 12; kosei = Math.max(0, kosei - over) }
    // 加給年金：本人が65歳（厚生年金を受け取っている）〜パートナーが65歳。厚生年金を繰り下げている間は止まる
    const pAge = pby ? year - pby : null
    const kk = kakyu && age >= Math.max(65, Number(pat.selfKosei) || 65) && pAge != null && pAge < 65 ? kakyu : 0
    const pp = pAge != null && pAge >= Math.floor(Number(pat.partnerStart) || 65) ? (partnerBasic + partnerKosei) * fPartner : 0 // パートナーの年金（税は小さいため見ない）
    const db = dbPay && age >= leave && age < leave + Number(pat.dbYears) ? dbPay : 0
    const dc = dcPay && age >= dcAge && age < dcAge + Number(pat.dcYears) ? dcPay : 0
    // 保険（年金型）：受け取る年齢の範囲で年額
    let ins = 0, insPrem = 0
    for (const po of policies) {
      const fx = po.currency === 'USD' ? Number(po.fx || plan.fx || 150) : 1
      if (po.payStart != null && age >= Number(po.payStart) && age < Number(po.payStart) + Math.max(1, Number(po.payYears) || 1)) ins += (Number(po.payAmount) || 0) * fx * (po.unit === 'yen' ? 1 : YEN)
    }
    // 税：公的年金等（本人の公的年金＋DB年金＋DC年金）の雑所得＋給与
    const pubIncome = basic + kosei + db + dc
    const insIncome = ins // 年金型保険は雑所得（必要経費は保険料の按分。ここでは受取額の1/3を経費とみなす目安）
    const kyuyoTotal = sal.gross ? Math.max(0, sal.gross - 1950000) : 0
    const zatsu = Math.max(0, pubIncome - pensionKojo(pubIncome, age, kyuyoTotal)) + insIncome * 2 / 3
    let incomeTax, resident, premium
    if (sal.gross) { // 給与のある年：年金の受け取りで増えた税だけ（社会保険料は給与から）
      const a = incomeYear(plan, ctx, year), b = zatsu ? incomeYear(plan, ctx, year, { otherIncome: zatsu }) : a
      incomeTax = b.tax.incomeTax - a.tax.incomeTax; resident = b.tax.resident - a.tax.resident; premium = 0
    } else {
      const t = annualTax({ year, salary: 0, otherIncome: zatsu, social: 0, dependents: [] })
      const total = t.total
      // 社会保険料：75歳まで国民健康保険（世帯）・75歳から後期高齢者医療。65歳から介護保険の第1号（所得で段階・目安）
      const members = 1 + (pAge != null && pAge < 75 && age < 75 ? 1 : 0)
      premium = age < 75 ? kokuhoPremium({ total, members, careMembers: (age < 65 ? 1 : 0) + (pAge != null && pAge >= 40 && pAge < 65 ? 1 : 0) }) : Math.min(850000, Math.max(0, total - 430000) * 0.0967 + 47300)
      if (age >= 65) premium += total < 1200000 ? 75000 : total < 3200000 ? 120000 : 180000
      const t2 = annualTax({ year, salary: 0, otherIncome: zatsu, social: premium, dependents: [] })
      incomeTax = t2.incomeTax; resident = t2.resident
    }
    const lump = lumps.filter(l => l.year === year)
    const lumpGross = lump.reduce((x, l) => x + l.amount, 0), lumpTax = lump.reduce((x, l) => x + l.tax, 0)
    const gross = basic + kosei + kk + db + dc + ins + pp + lumpGross
    const tax = incomeTax + resident + lumpTax
    rows.push({ age, year, basic, kosei, kakyu: kk, partner: pp, db, dc, ins, lumpGross, lumpTax, incomeTax, resident, premium, salary: sal.gross, gross, tax, net: gross - tax - premium, lumps: lump })
  }
  return { rows, pen, ret, extra, lumps, dbPay, dcPay, dcVal, leave, dcAge, fBasic, fKosei }
}

// パターンを並べた比較：生涯の合計と、基準のパターンに追いつく年齢（累計の手取りで）
export function comparePatterns(plan, ctx, pats, opt) {
  const res = pats.map(p => ({ pat: p, ...payoutRows(plan, ctx, p, opt) }))
  for (const r of res) {
    let c = 0
    r.cum = r.rows.map(x => (c += x.net))
    r.total = { gross: r.rows.reduce((a, x) => a + x.gross, 0), tax: r.rows.reduce((a, x) => a + x.tax, 0), premium: r.rows.reduce((a, x) => a + x.premium, 0), net: c }
  }
  const base = res[0]
  for (const r of res) {
    r.diff = r.total.net - base.total.net
    if (r === base) { r.cross = null; continue }
    // 基準より累計が多くなり、その後ずっと上回る最初の年齢
    let cross = null
    for (let i = 0; i < r.rows.length; i++) { const d = r.cum[i] - (base.cum[i] ?? 0); if (d >= 0 && cross == null) cross = r.rows[i].age; if (d < 0) cross = null }
    r.cross = cross
    r.ahead = r.cum.map((v, i) => v - (base.cum[i] ?? 0))
  }
  return res
}
