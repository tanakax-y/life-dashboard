// 将来の見通しに足す流れ：額面からの給与の手取り（収入と税）・老後の受け取り（選んだパターン）・子育ての給付・保険・見落としがちなCF。
// buildFlows（src/sim.js）が年ごとに使う。金額は万円で返す
import { incomeYears, salaryYear, YEN } from './income.js'
import { patternList, payoutRows } from './pension.js'
import { benefitsByYear, BENEFITS } from './benefits.js'
const BENEFIT_INCOME = new Set(BENEFITS.filter(b => b.kind === 'income').map(b => b.name))
import { policyFlows } from './policies.js'

export const NENKIN1_MONTHLY = 17920 // 国民年金保険料（2026年度・月額の目安）

/* 見落としがちなCF。plan.checklist[id] = { on, amount（万円/回）, from, to（本人の年齢）, every（何年ごと）, month } */
export const CHECKLIST = [
  { id: 'kotei', name: '固定資産税・都市計画税', kind: 'out', amount: 15, every: 1, on: false, months: [6, 9, 12, 2], note: '23区は6・9・12・2月の4回払い。納税通知書の年税額を入れる（住宅関連費に入れていれば不要）' },
  { id: 'kaden', name: '家電・スマホ・PC の買い替え', kind: 'out', amount: 20, every: 1, on: true, inBook: true, note: '冷蔵庫・洗濯機・エアコンは10年前後、スマホ・PC は3〜5年。年にならして' },
  { id: 'kankon', name: '冠婚葬祭・お祝い・お年玉', kind: 'out', amount: 15, every: 1, on: true, inBook: true, note: '親族・友人の結婚式、香典、出産祝い、入学祝い、お年玉' },
  { id: 'medical', name: '医療費（自己負担）', kind: 'out', amount: 10, every: 1, on: true, inBook: true, fromRel: 60, note: '年を重ねると増える。高額療養費の上限があるので、1か月の自己負担は所得に応じて約8〜25万円まで' },
  { id: 'shuzen', name: 'マンションの修繕積立金の値上げ', kind: 'out', amount: 12, every: 1, on: false, note: '段階増額で月1万円前後上がる例が多い。管理組合の長期修繕計画で確かめる' },
  { id: 'shuzenLump', name: '大規模修繕の一時金・専有部のリフォーム', kind: 'out', amount: 200, every: 15, on: false, note: '水回り・内装の交換は15〜20年ごと' },
  { id: 'car', name: '車の買い替え', kind: 'out', amount: 300, every: 10, on: false, note: '車を持つなら。自動車税は5月、車検は2年ごと' },
  { id: 'kaigoParent', name: '親の介護・帰省', kind: 'out', amount: 60, every: 1, on: false, fromRel: 55, toRel: 65, note: '介護の費用は平均で月約9万円・期間は約5年（生命保険文化センターの調査）。仕送りや帰省の交通費も' },
  { id: 'kidsWedding', name: '子どもの結婚・住まいの援助', kind: 'out', amount: 200, every: 0, on: false, note: '子ども1人ずつ、30歳ごろに1回（贈与税の非課税の特例も確かめる）' },
  { id: 'kidsAbroad', name: '子どもの留学・一人暮らしの仕送り', kind: 'out', amount: 100, every: 1, on: false, note: '大学で家を出るなら、仕送りは月約7万円（全国大学生活協同組合連合会の調査）' },
  { id: 'kaigoSelf', name: '自分たちの介護・住み替え', kind: 'out', amount: 100, every: 1, on: false, fromAbs: 80, note: '80代以降。有料老人ホームなら入居一時金も' },
  { id: 'funeral', name: '葬儀・お墓', kind: 'out', amount: 200, every: 0, on: false, atAbs: 90, note: '一度きり' },
  { id: 'partnerNenkin', name: 'パートナーの国民年金保険料（本人の退職後）', kind: 'auto', on: true, note: '本人が会社を辞めると、60歳前のパートナーは第3号から第1号になり、月約1.8万円を払う' },
  { id: 'koyou', name: '雇用保険の基本手当（退職後）', kind: 'in', amount: 0, every: 0, on: false, note: '退職後に求職するなら。60歳以上の自己都合退職で、賃金日額の45〜80%×90〜150日' },
]
// 家計の実績から生活費を作ったときは、実績に入っている項目（家電・冠婚葬祭・医療費）は初めから入れない（二重になる）
export const checkCfg = (plan, c) => ({ ...c, ...(plan.checklist?.[c.id] || {}), on: plan.checklist?.[c.id]?.on ?? (c.on && !(c.inBook && plan.livingBook)) })

export const salaryMode = plan => !!plan.salary?.periods?.length && plan.incomeMode !== 'net'
export const payoutMode = plan => !!plan.retirement?.table?.length && plan.payout?.use !== 'off'

/* 年ごと（本人の年齢）に足す項目。opts.dcValueAt：DC の残高（円）を返す関数（なければ DC は0） */
export function extraFlows(plan, ctx, age0, endAge, opts = {}) {
  const { profile, people = [] } = ctx
  const by = profile?.birthday ? Number(profile.birthday.slice(0, 4)) : new Date().getFullYear() - age0
  const y0 = by + age0
  const out = {}
  const add = (age, item) => { (out[age] ||= { items: [], dcOut: 0 }).items.push(item) }
  // 給与：額面 → 手取り（その年に払う住民税で）。退職の翌年は住民税だけが残る
  if (salaryMode(plan)) {
    for (const r of incomeYears(plan, ctx, y0, by + endAge)) {
      const age = r.year - by
      if (r.gross > 0) {
        add(age, { k: 'in', name: '本人の給与（額面）', v: r.gross / YEN, c: 'work', self: true })
        add(age, { k: 'out', name: '給与の社会保険料・所得税・住民税', v: (r.si.total + r.tax.incomeTax + r.residentPaid) / YEN, c: 'tax', selfTax: true, si: r.si.total / YEN, it: r.tax.incomeTax / YEN, rs: r.residentPaid / YEN })
      } else if (r.residentPaid > 0) add(age, { k: 'out', name: '前の年の所得の住民税', v: r.residentPaid / YEN, c: 'tax' })
      if (r.furusato) add(age, { k: 'out', name: 'ふるさと納税（寄附。翌年の住民税で戻る）', v: r.furusato / YEN, c: 'tax' })
    }
  }
  // 老後の受け取り（選んだパターン）
  let pat = null, pay = null
  if (payoutMode(plan) && opts.dcValueAt !== undefined) {
    const pats = patternList(plan)
    pat = pats.find(p => p.id === plan.payout?.use) || pats[0]
    pay = payoutRows(plan, ctx, pat, { dcValueAt: opts.dcValueAt || (() => 0), endAge, fromAge: age0 })
    for (const x of pay.rows) {
      const pub = x.basic + x.kosei + x.kakyu
      if (pub) add(x.age, { k: 'in', name: '公的年金（本人・加給を含む）', v: pub / YEN, src: 'payout', c: 'pension' })
      if (x.partner) add(x.age, { k: 'in', name: 'パートナーの公的年金', v: x.partner / YEN, src: 'payout', c: 'pension' })
      if (x.db) add(x.age, { k: 'in', name: '退職金の年金', v: x.db / YEN, src: 'payout', c: 'pension' })
      if (x.dc) add(x.age, { k: 'in', name: 'DC の年金', v: x.dc / YEN, src: 'payout', c: 'pension' })
      if (x.ins) add(x.age, { k: 'in', name: '保険の年金・満期金', v: x.ins / YEN, c: 'pension', src: 'policy' })
      for (const l of x.lumps) add(x.age, { k: 'in', name: `${l.kinds.map(k => (k === 'dc' ? 'DC' : '退職金')).join('・')}の一時金（税引後）`, v: l.net / YEN, oneoff: true, src: 'payout', c: 'oneoff' })
      const t = x.incomeTax + x.resident
      if (t > 0) add(x.age, { k: 'out', name: '年金などにかかる所得税・住民税', v: t / YEN, src: 'payout', c: 'tax' })
      if (x.premium > 0) add(x.age, { k: 'out', name: '国民健康保険・介護保険料など', v: x.premium / YEN, src: 'payout', c: 'tax' })
      // DC から出ていく額（区分ごとの計算で DC の残高から引く）
      const dcLump = x.lumps.some(l => l.kinds.includes('dc')) ? pay.dcVal : 0
      if (dcLump || x.dc) (out[x.age] ||= { items: [], dcOut: 0 }).dcOut += (dcLump + x.dc) / YEN
    }
  }
  // 子育ての給付（入金と、無償化・助成で浮く額）
  const kids = people.filter(p => p.relation === 'child' && p.birthday)
  if (kids.length && plan.benefitsOff !== true) {
    const B = benefitsByYear(plan, people, y0, by + endAge)
    for (const [y, o] of Object.entries(B)) {
      const age = Number(y) - by
      for (const [nm, v] of Object.entries(o.items)) if (BENEFIT_INCOME.has(nm) && v) add(age, { k: 'in', name: nm, v: v / YEN, c: 'benefit', benefit: true })
      // 無償化・助成は現金の入金ではなく「教育費が減る分」。医療費助成は家計の実績（生活費）にもう入っているので数えない
      if (plan.education?.enabled) {
        const sv = Object.entries(o.items).filter(([nm]) => !BENEFIT_INCOME.has(nm) && nm !== '子どもの医療費助成').reduce((x, [, v]) => x + v, 0)
        if (sv) add(age, { k: 'out', name: '教育費のうち無償化・助成で減る分（給食・授業料）', v: -sv / YEN, c: 'edu' })
      }
    }
  }
  // 保険：保険料（老後の受け取りを使わないときは受け取りもここで）
  if (plan.policies?.length) {
    for (let age = age0; age <= endAge; age++) {
      const pf = policyFlows(plan, by, age)
      for (const it of pf.items) if (it.premium) add(age, { k: 'out', name: `保険料：${it.name}`, v: it.premium / YEN, c: 'insurance', policy: it })
      if (!pay && pf.ann + pf.lump) add(age, { k: 'in', name: '保険の年金・満期金', v: (pf.ann + pf.lump) / YEN, c: 'pension', src: 'policy' })
    }
  }
  // 見落としがちなCF
  const partner = people.find(p => p.relation === 'partner')
  const pby = partner?.birthday ? Number(partner.birthday.slice(0, 4)) : null
  for (const c0 of CHECKLIST) {
    const c = checkCfg(plan, c0)
    if (!c.on) continue
    if (c.id === 'partnerNenkin') {
      if (!pby) continue
      for (let age = age0; age <= endAge; age++) { const y = by + age, pa = y - pby; if (pa >= 20 && pa < 60 && salaryYear(plan, profile, y).gross === 0 && (!salaryMode(plan) || age >= (profile?.retire_age || 65) - 1)) add(age, { k: 'out', name: c.name, v: NENKIN1_MONTHLY * 12 / YEN, c: 'tax', check: c.id }) }
      continue
    }
    if (c.id === 'kidsWedding') { for (const k of kids) { const age = Number(k.birthday.slice(0, 4)) + 30 - by; if (age >= age0 && age <= endAge) add(age, { k: 'out', name: `${c.name}（${k.name}）`, v: Number(c.amount) || 0, c: 'other', infl: true, check: c.id }) } continue }
    const from = c.from ?? (c.fromAbs ?? (c.fromRel ?? age0)), to = c.to ?? (c.toRel ?? (c.atAbs ?? endAge))
    for (let age = Math.max(age0, from); age <= Math.min(endAge, to); age++) {
      if (c.atAbs != null && age !== c.atAbs) continue
      const ev = Number(c.every) || 0
      if (ev > 1 && (age - Math.max(age0, from)) % ev !== 0) continue
      if (ev === 0 && c.atAbs == null && age !== Math.max(age0, from)) continue
      if (Number(c.amount)) add(age, { k: c.kind === 'in' ? 'in' : 'out', name: c.name, v: Number(c.amount), c: 'other', infl: true, check: c.id, months: c.months, month: c.month })
    }
  }
  return { byAge: out, pattern: pat, payout: pay }
}
