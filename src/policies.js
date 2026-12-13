// 保険（年金型・終身・医療・定期・学資など）：保険料（支出）と受け取り（年金・満期金・解約返戻金）を、本人の年齢ごとに。金額は円
// plan.policies: [{ id, name, insurer, holder:'self'|'partner', kind, currency:'JPY'|'USD', premium（1回の額・契約の通貨）, mode:'month'|'year',
//                   startYm（払い始め）, payUntil（払い終わる本人の年齢）, ded:'generalNew'|'generalOld'|'pensionNew'|'pensionOld'|'medical'|'none',
//                   annStart（年金を受け取り始める本人の年齢）, annYears, annAmount（年額・契約の通貨）, lumpAge, lumpAmount（満期金・解約返戻金）, note }]
// 税：年金は雑所得（年金額 − 払った保険料のうちその年に対応する分）、満期金・解約は一時所得（(受取 − 払込 − 50万) × 1/2）
export const POLICY_KINDS = { annuity: '年金型', whole: '終身', medical: '医療・がん', term: '定期（掛け捨て）', edu: '学資', variable: '変額・外貨', other: 'その他' }
export const DED_LABEL = { generalNew: '一般（新）', generalOld: '一般（旧）', pensionNew: '個人年金（新）', pensionOld: '個人年金（旧）', medical: '介護医療', none: '控除なし' }

const yearOf = d => (d ? Number(String(d).slice(0, 4)) : null)
export const fxOf = (po, plan) => (po.currency === 'USD' ? Number(po.fx || plan?.fx || 150) : 1)

// 1年あたりの保険料（円）と、払う年齢の範囲
export function policyYear(po, plan, by, age) {
  const fx = fxOf(po, plan)
  const year = by + age
  const start = po.startYm ? yearOf(po.startYm) : year
  const until = po.payUntil != null && po.payUntil !== '' ? Number(po.payUntil) : 200
  const yearly = (Number(po.premium) || 0) * (po.mode === 'year' ? 1 : 12) * fx
  const premium = year >= start && age < until ? yearly : 0
  const ann = po.annStart != null && po.annStart !== '' && age >= Number(po.annStart) && age < Number(po.annStart) + Math.max(1, Number(po.annYears) || 1) ? (Number(po.annAmount) || 0) * fx : 0
  const lump = po.lumpAge != null && po.lumpAge !== '' && age === Number(po.lumpAge) ? (Number(po.lumpAmount) || 0) * fx : 0
  return { premium, ann, lump }
}
// 払い込む保険料の合計（円）：払い始めから払い終わる年齢まで
export function totalPremium(po, plan, by) {
  const fx = fxOf(po, plan)
  const start = po.startYm ? yearOf(po.startYm) : null
  if (start == null || po.payUntil == null || po.payUntil === '') return null
  const years = Math.max(0, by + Number(po.payUntil) - start)
  return (Number(po.premium) || 0) * (po.mode === 'year' ? 1 : 12) * fx * years
}

// 本人の年齢ごとの保険の流れ（全契約の合計）。zatsu：年金の雑所得、ichiji：一時所得（1/2後）
export function policyFlows(plan, by, age) {
  let premium = 0, ann = 0, lump = 0, zatsu = 0, ichiji = 0
  const items = []
  for (const po of plan.policies || []) {
    const y = policyYear(po, plan, by, age)
    premium += y.premium; ann += y.ann; lump += y.lump
    const tp = totalPremium(po, plan, by)
    if (y.ann) { const totalAnn = (Number(po.annAmount) || 0) * fxOf(po, plan) * Math.max(1, Number(po.annYears) || 1); const exp = tp != null && totalAnn ? y.ann * Math.min(1, tp / totalAnn) : y.ann * 0.9; zatsu += Math.max(0, y.ann - exp) }
    if (y.lump) { const gain = y.lump - (tp ?? y.lump); ichiji += Math.max(0, gain - 500000) / 2 }
    if (y.premium || y.ann || y.lump) items.push({ id: po.id, name: po.name || POLICY_KINDS[po.kind] || '保険', premium: y.premium, ann: y.ann, lump: y.lump, mode: po.mode, startYm: po.startYm, payMonth: po.payMonth })
  }
  return { premium, ann, lump, zatsu, ichiji, items }
}

// 生命保険料控除の入力（区分ごとの1年の保険料・円）を保険の表から
export function lifeInsFromPolicies(plan, by, year) {
  const out = {}
  for (const po of plan.policies || []) {
    if (!po.ded || po.ded === 'none') continue
    const y = policyYear(po, plan, by, year - by)
    if (y.premium) out[po.ded] = (out[po.ded] || 0) + Math.round(y.premium)
  }
  return out
}

/* 保険の記録（リスク・保険の ld_insurance_policies）を見通しの契約に。記録にない項目（払込の終わり・控除の区分・年金の年数など）は
   plan.policyExtra[id] で上書きする。団体保険・共済会・企業年金などは在職中だけ払う（退職で終わる）とみなす */
const GROUP_RE = /団体|グループ|共済会|企業年金|拠出型|団信/
const KIND_OF = { pension: 'annuity', medical: 'medical', cancer: 'medical', life: 'whole', earthquake: 'other', fire: 'other', liability: 'other', other: 'other' }
export const EXTRA_KEYS = ['kind', 'currency', 'payUntil', 'startYm', 'payMonth', 'ded', 'annStart', 'annYears', 'annAmount', 'lumpAge', 'lumpAmount', 'off']
export function policyDefaults(r, { partnerName, retireAge = 65 } = {}) {
  const nm = `${r.name || ''} ${r.insurer || ''}`
  const m = /(\d{2})歳払込/.exec(nm)
  return {
    kind: KIND_OF[r.type] || 'other', currency: /米ドル|ドル建/.test(nm) ? 'USD' : 'JPY',
    payUntil: m ? Number(m[1]) : GROUP_RE.test(nm) ? retireAge : null,
    group: GROUP_RE.test(nm), ded: 'none',
    annStart: r.pension_start_age ?? null, annYears: r.pension_years ?? (r.pension_yearly ? 10 : null), annAmount: r.pension_yearly ? Number(r.pension_yearly) * 10000 : null,
    holder: partnerName && r.insured === partnerName ? 'partner' : 'self',
  }
}
export function linkPolicies(rows = [], extra = {}, opt = {}) {
  return rows.filter(r => !r.archived).map(r => {
    const d = policyDefaults(r, opt), x = extra[r.id] || {}
    // 記録の保険料は円（ドル建てでも円の引き落とし額）なので、通貨は円のまま計算し、年金額も記録の円の値
    return { id: r.id, linked: true, name: r.name, insurer: r.insurer, premium: Number(r.premium) || 0, mode: r.premium_freq === 'yearly' ? 'year' : 'month', ...d, currency: 'JPY', ...x, fxNote: d.currency === 'USD' }
  }).filter(p => !p.off)
}
// 保存するときは、記録から作った契約（linked）は params に残さない
export function stripLinked(p) {
  if (p._linkedPolicies) { delete p.policies; delete p._linkedPolicies }
  return p
}
