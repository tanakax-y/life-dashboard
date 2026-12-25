// ライフ計算エンジン：年齢・学年・未来年表の自動マイルストーン・キャッシュフロー・モンテカルロ・ストレステスト
import { keyToDate, ageAt, uuid, rng, gauss, clamp, todayKey, birthdayIssue } from './lib.js'
import { extraFlows, salaryMode } from './flows-plus.js'

export const RELATIONS = { partner: 'パートナー', child: '子ども', parent: '親', sibling: 'きょうだい', other: 'その他' }

/* ================= 学年（4/2〜翌4/1 生まれが同学年） ================= */
export function schoolBirthYear(birthday) {
  const d = keyToDate(birthday), y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate()
  return (m > 4 || (m === 4 && day >= 2)) ? y : y - 1
}
// 年度 Y（4月はじまり）での段階。s=0 が小1
export function schoolStage(birthday, fiscalYear) {
  const s = fiscalYear - schoolBirthYear(birthday) - 7
  if (s < -3) return { key: 'pre', label: '未就園', grade: null }
  if (s < 0) return { key: 'kinder', label: `幼稚園 ${['年少', '年中', '年長'][s + 3]}`, grade: s + 3 }
  if (s < 6) return { key: 'elem', label: `小${s + 1}`, grade: s + 1 }
  if (s < 9) return { key: 'jh', label: `中${s - 5}`, grade: s - 5 }
  if (s < 12) return { key: 'hs', label: `高${s - 8}`, grade: s - 8 }
  if (s < 16) return { key: 'univ', label: `大${s - 11}`, grade: s - 11 }
  return { key: 'adult', label: '社会人', grade: null }
}

/* ================= 自動マイルストーン（未来年表・振り返り年表に出る） ================= */
export function autoMilestones(profile, people) {
  const out = []
  const push = (date, title, category, person_id = null, auto = 'auto') => out.push({ id: `auto:${person_id || 'me'}:${title}:${date}`, date, title, category, person_id, auto, note: '', prep: [] })
  if (profile?.birthday) {
    const b = keyToDate(profile.birthday), y = b.getFullYear(), md = profile.birthday.slice(4)
    push(profile.birthday, '誕生', 'life')
    for (const [a, t] of [[20, '二十歳'], [30, '30歳'], [40, '40歳（不惑）'], [50, '50歳（知命）'], [60, '還暦'], [70, '古希'], [77, '喜寿'], [80, '傘寿'], [88, '米寿'], [100, '百寿']]) push(`${y + a}${md}`, t, 'life')
    const ra = profile.retire_age || 65
    push(`${y + ra}${md}`, `定年・リタイア（${ra}歳）`, 'career')
    push(`${y + 65}${md}`, '公的年金の受給開始（65歳・目安）', 'money')
  }
  for (const p of people || []) {
    if (!p.birthday || birthdayIssue(p.birthday)) continue
    const b = keyToDate(p.birthday), y = b.getFullYear(), md = p.birthday.slice(4)
    push(p.birthday, `${p.name} 誕生`, 'family', p.id)
    if (p.relation === 'child') {
      const sby = schoolBirthYear(p.birthday)
      push(`${sby + 4}-04-01`, `${p.name} 幼稚園入園（3年保育）`, 'family', p.id)
      push(`${sby + 7}-04-01`, `${p.name} 小学校入学`, 'family', p.id)
      push(`${sby + 13}-04-01`, `${p.name} 中学校入学`, 'family', p.id)
      push(`${sby + 16}-04-01`, `${p.name} 高校入学`, 'family', p.id)
      push(`${y + 18}${md}`, `${p.name} 18歳・成人`, 'family', p.id)
      push(`${sby + 19}-04-01`, `${p.name} 大学入学（現役）`, 'family', p.id)
      push(`${sby + 23}-04-01`, `${p.name} 社会人（大卒）`, 'family', p.id)
    } else if (p.relation === 'parent') {
      for (const [a, t] of [[70, '古希'], [77, '喜寿'], [80, '傘寿'], [88, '米寿']]) push(`${y + a}${md}`, `${p.name} ${t}`, 'family', p.id)
    } else if (p.relation === 'partner') {
      for (const [a, t] of [[40, '40歳'], [50, '50歳'], [60, '還暦']]) push(`${y + a}${md}`, `${p.name} ${t}`, 'family', p.id)
    }
  }
  return out
}

export const EVENT_CATS = {
  life: { label: '人生', color: 'var(--s1)' },
  family: { label: '家族', color: 'var(--s5)' },
  career: { label: 'キャリア', color: 'var(--s2)' },
  money: { label: 'お金', color: 'var(--s4)' },
  learning: { label: '学び', color: 'var(--s3)' },
  health: { label: '健康', color: 'var(--s6)' },
  travel: { label: '旅・体験', color: 'var(--s7)' },
  home: { label: '住まい', color: 'var(--s8)' },
}

/* ================= 残り時間 ================= */
export function remainingTimes(profile, people) {
  const me = ageAt(profile?.birthday)
  const life = profile?.life_expectancy || 90
  const out = []
  for (const p of people || []) {
    const raw = ageAt(p.birthday)
    if (raw == null || birthdayIssue(p.birthday)) continue
    // 出産予定（まだ生まれていない）は0歳として数え、expected で区別する
    const expected = raw < 0, a = Math.max(0, raw)
    const perYear = Number(p.data?.visits_per_year) || null
    if (p.relation === 'child') {
      const left = Math.max(0, 18 - a)
      out.push({ person: p, kind: 'child', age: a, expected, lines: [
        { n: left, unit: '回', text: `${p.name}が18歳になるまでの夏休み` },
        { n: left * 52, unit: '回', text: '一緒に過ごせる週末（18歳まで）' },
        { n: Math.max(0, 12 - a), unit: '年', text: '小学校卒業まで（親と過ごす時間が特に多い時期）' },
      ] })
    } else if (p.relation === 'parent') {
      const pl = Number(p.data?.life_expectancy) || 88
      const yrs = Math.max(0, pl - a)
      const v = perYear || 4
      out.push({ person: p, kind: 'parent', age: a, expected, lines: [
        { n: yrs * v, unit: '回', text: `${p.name}に会える回数（年${v}回 × ${pl}歳まで）` },
        { n: yrs, unit: '回', text: '一緒に迎えられるお正月' },
      ] })
    } else if (p.relation === 'partner' && me != null) {
      const yrs = Math.max(0, life - me)
      out.push({ person: p, kind: 'partner', age: a, expected, lines: [
        { n: yrs, unit: '回', text: `${p.name}と迎える結婚記念日・誕生日` },
        { n: yrs * 52, unit: '回', text: '一緒に過ごせる週末' },
      ] })
    } else if (perYear) {
      const yrs = Math.max(0, life - (me ?? 40))
      out.push({ person: p, kind: 'other', age: a, expected, lines: [{ n: yrs * perYear, unit: '回', text: `${p.name}に会える回数（年${perYear}回）` }] })
    }
  }
  return out
}

/* ================= 教育費（万円/年・目安） =================
   文部科学省「子供の学習費調査」(令和3年度) や大学の標準的な学費をもとにした概算。家庭により大きく違うので編集前提。 */
export const EDU_COST = {
  kinder: { public: 17, private: 31 },
  elem: { public: 35, private: 167 },
  jh: { public: 54, private: 144 },
  hs: { public: 51, private: 105 },
  univ: { public: 60, private: 110 },
  univEntry: { public: 28, private: 25 },
  away: 100, // 大学で自宅外（仕送りの目安）
}
export const EDU_COURSES = {
  public: { label: 'すべて公立 → 国公立大', k: 'public', e: 'public', j: 'public', h: 'public', u: 'public' },
  public_priv_univ: { label: '公立 → 私立大', k: 'private', e: 'public', j: 'public', h: 'public', u: 'private' },
  private_hs: { label: '公立小中 → 私立高・大', k: 'private', e: 'public', j: 'public', h: 'private', u: 'private' },
  private_jh: { label: '中学から私立', k: 'private', e: 'public', j: 'private', h: 'private', u: 'private' },
  all_private: { label: 'すべて私立', k: 'private', e: 'private', j: 'private', h: 'private', u: 'private' },
  no_univ: { label: '公立（大学に行かない）', k: 'public', e: 'public', j: 'public', h: 'public', u: null },
}
export function eduCostForYear(child, year, courseKey, away) {
  if (!child.birthday) return 0
  const c = EDU_COURSES[courseKey] || EDU_COURSES.public
  const st = schoolStage(child.birthday, year)
  switch (st.key) {
    case 'kinder': return EDU_COST.kinder[c.k]
    case 'elem': return EDU_COST.elem[c.e]
    case 'jh': return EDU_COST.jh[c.j]
    case 'hs': return EDU_COST.hs[c.h]
    case 'univ': if (!c.u) return 0; return EDU_COST.univ[c.u] + (st.grade === 1 ? EDU_COST.univEntry[c.u] : 0) + (away ? EDU_COST.away : 0)
    default: return 0
  }
}

/* ================= 教育費（くわしく：子どもごとに段階・塾・受験・大学を選ぶ） =================
   単位は万円。目安の出典：文部科学省「令和5年度 子供の学習費調査」（学校教育費＋給食費・学校外活動費）、
   国立大学の標準額（授業料 535,800円・入学料 282,000円）、公立大学の令和5年度平均（授業料 536,191円・入学料 地域内 224,066円／地域外 374,371円）、
   私立大学等の令和5年度初年度納付金（全体平均：授業料 959,205円・入学料 240,806円・施設設備費 165,271円、系統別は概算）、
   大手中学受験塾の例（小4 約45万・小5 約65万・小6 約105万、季節講習込み）。どれも目安なので、単価は前提タブで直せる */
export const EDU_UNIT = {
  school: { kinder: { public: 7.5, private: 16.5 }, elem: { public: 10.5, private: 111.7 }, jh: { public: 17.0, private: 106.9 }, hs: { public: 35.1, private: 75.4 } },
  lessons: { kinder: 8, elem: 12, jh: 7, hs: 5 },               // 習い事・スポーツ・文化活動（その他の学校外活動費）
  juku: {
    elem: { none: [0, 0, 0, 0, 0, 0], avg: [3, 3, 5, 8, 10, 12], jh_exam: [0, 0, 10, 45, 65, 105] },
    jh: { none: [0, 0, 0], avg: [20, 25, 30], hs_exam: [30, 35, 55] },
    hs: { none: [0, 0, 0], avg: [10, 15, 20], univ_exam: [20, 30, 60] },
  },
  entry: { elem: { public: 5, private: 30 }, jh: { public: 10, private: 40 }, hs: { public: 15, private: 40 } }, // 入学時（入学金・制服・指定品など）
  exam: { jhPrivate: 2.5, hsPublic: 0.22, hsPrivate: 2.3, univCommon: 1.8, univNational2: 1.7, univPrivate: 3.5, univTravel: 5 },
  univ: {
    national: { label: '国立大', tuition: 53.6, entry: 28.2, facility: 0, years: 4 },
    public_in: { label: '公立大（地域内）', tuition: 53.6, entry: 22.4, facility: 0, years: 4 },
    public_out: { label: '公立大（地域外）', tuition: 53.6, entry: 37.4, facility: 0, years: 4 },
    private_bun: { label: '私立大・文系', tuition: 83, entry: 22.5, facility: 15, years: 4 },
    private_ri: { label: '私立大・理系', tuition: 114, entry: 25, facility: 18, years: 4 },
    private_med: { label: '私立大・医歯系', tuition: 288, entry: 107, facility: 93, years: 6 },
    national_med: { label: '国公立大・医学部', tuition: 53.6, entry: 28.2, facility: 0, years: 6 },
  },
  univOther: 10,       // 教科書・通学・課外活動など（大学・年）
  grad: { tuition: 53.6, entry: 28.2 }, // 大学院（修士2年・国立の標準額）
  away: { monthly: 8, start: 30 },        // 自宅外：仕送り（万円/月）・はじめの引越し・敷金など
}
export const JUKU_LABEL = { none: 'なし', avg: '平均的（補習塾・通信など）', jh_exam: '中学受験塾（大手）', hs_exam: '高校受験塾', univ_exam: '大学受験（予備校）', custom: '自分で入れる' }
export const UNIV_KEYS = ['national', 'public_in', 'public_out', 'private_bun', 'private_ri', 'private_med', 'national_med', 'none']
export const defaultEduDetail = (course = 'public') => {
  const c = EDU_COURSES[course] || EDU_COURSES.public
  return {
    kinder: c.k, elem: c.e, jh: c.j, hs: c.h,
    univ: c.u === 'private' ? 'private_bun' : c.u === 'public' ? 'national' : 'none', grad: false,
    juku: { elem: c.j === 'private' ? 'jh_exam' : 'avg', jh: c.h === 'public' && c.j === 'public' ? 'hs_exam' : 'avg', hs: c.u ? 'univ_exam' : 'none' }, jukuCustom: {},
    lessons: true, jhSchools: 5, hsPrivateSchools: 2, univPrivateSchools: 4, away: false, awayMonthly: null,
  }
}
// 単価の上書き（前提で直した値）を目安に重ねる。数字だけを入れ替え、直していない値は目安のまま
const deepMerge = (a, b) => { if (b == null) return a; if (Array.isArray(a) || typeof a !== 'object' || a == null) return typeof b === 'number' && isFinite(b) ? b : a; const o = { ...a }; for (const k of Object.keys(b)) o[k] = k in a ? deepMerge(a[k], b[k]) : b[k]; return o }
const mergeUnit = u => (u ? deepMerge(EDU_UNIT, u) : EDU_UNIT)
// 年度 year の教育費の内訳（万円）
export function eduDetailYear(child, year, d, unitOverride) {
  const U = mergeUnit(unitOverride)
  const st = schoolStage(child.birthday, year)
  const out = { school: 0, juku: 0, lessons: 0, exam: 0, entry: 0, univ: 0, away: 0, label: st.label }
  const jk = (stage, g) => { const k = d.juku?.[stage] || 'none'; if (k === 'custom') return Number(d.jukuCustom?.[`${stage}${g}`]) || 0; return (U.juku[stage]?.[k] || U.juku[stage]?.none || [])[g - 1] || 0 }
  const uk = d.univ && d.univ !== 'none' ? U.univ[d.univ] : null
  if (st.key === 'kinder' && d.kinder !== 'none') { out.school = U.school.kinder[d.kinder] || 0; if (d.lessons) out.lessons = U.lessons.kinder }
  if (st.key === 'elem') {
    out.school = U.school.elem[d.elem]; out.juku = jk('elem', st.grade); if (d.lessons) out.lessons = U.lessons.elem
    if (st.grade === 1) out.entry = U.entry.elem[d.elem]
    if (st.grade === 6 && d.jh === 'private') out.exam = U.exam.jhPrivate * (Number(d.jhSchools) || 0)
  }
  if (st.key === 'jh') {
    out.school = U.school.jh[d.jh]; out.juku = jk('jh', st.grade); if (d.lessons) out.lessons = U.lessons.jh
    if (st.grade === 1) out.entry = U.entry.jh[d.jh]
    // 中高一貫（私立中 → 私立高）なら高校受験はしない
    if (st.grade === 3 && !(d.jh === 'private' && d.hs === 'private')) out.exam = (d.hs === 'public' ? U.exam.hsPublic : 0) + U.exam.hsPrivate * (Number(d.hsPrivateSchools) || 0)
  }
  if (st.key === 'hs') {
    out.school = U.school.hs[d.hs]; out.juku = jk('hs', st.grade); if (d.lessons) out.lessons = U.lessons.hs
    if (st.grade === 1 && !(d.jh === 'private' && d.hs === 'private')) out.entry = U.entry.hs[d.hs]
    if (st.grade === 3 && uk) {
      const nat = /national|public/.test(d.univ)
      out.exam = (nat ? U.exam.univCommon + U.exam.univNational2 : 0) + U.exam.univPrivate * (Number(d.univPrivateSchools) || 0) + U.exam.univTravel
    }
  }
  // 大学（医歯系は6年）・大学院（修士2年）
  const s = year - schoolBirthYear(child.birthday) - 7 // 0 が小1
  const uy = s - 12 // 0 が大学1年
  if (uk && uy >= 0 && uy < uk.years) {
    out.label = `${uk.label} ${uy + 1}年`
    out.univ = uk.tuition + uk.facility + U.univOther + (uy === 0 ? uk.entry : 0)
    if (d.away) out.away = (Number(d.awayMonthly) || U.away.monthly) * 12 + (uy === 0 ? U.away.start : 0)
  } else if (uk && d.grad && uy >= uk.years && uy < uk.years + 2) {
    out.label = `大学院 ${uy - uk.years + 1}年`
    out.univ = U.grad.tuition + U.univOther + (uy === uk.years ? U.grad.entry : 0)
    if (d.away) out.away = (Number(d.awayMonthly) || U.away.monthly) * 12
  }
  out.total = out.school + out.juku + out.lessons + out.exam + out.entry + out.univ + out.away
  return out
}

/* ================= キャッシュフロー計画（前提） =================
   金額は「万円／年」。年齢は本人の年齢。 */
export function defaultPlan(profile, people) {
  const age = ageAt(profile?.birthday) ?? 40
  const ra = profile?.retire_age || 65
  const courses = {}
  for (const p of people || []) if (p.relation === 'child') courses[p.id] = 'public'
  return {
    version: 1,
    sample: true,
    endAge: Math.max(95, profile?.life_expectancy || 90),
    inflation: 1.0,
    returnMean: 3.0,
    returnVol: 10.0,
    initialAssets: null,
    incomes: [
      { id: uuid(), name: '本人の給与（手取り）', who: 'self', type: 'work', amount: 600, from: age, to: ra - 1, growth: 1.0 },
      { id: uuid(), name: 'パートナーの収入（手取り）', who: 'partner', type: 'work', amount: 150, from: age, to: ra - 1, growth: 0.5 },
      { id: uuid(), name: '公的年金（世帯・目安）', who: 'self', type: 'pension', amount: 260, from: 65, to: 120, growth: 0 },
    ],
    expenses: [
      { id: uuid(), name: '基本生活費', type: 'living', amount: 320, from: age, to: 120, inflate: true },
      { id: uuid(), name: '住居費（住宅ローン・家賃）', type: 'housing', amount: 150, from: age, to: Math.max(age + 1, 70), inflate: false },
      { id: uuid(), name: '保険料', type: 'insurance', amount: 30, from: age, to: 65, inflate: false },
      { id: uuid(), name: '車関連', type: 'car', amount: 40, from: age, to: 75, inflate: true },
      { id: uuid(), name: 'ゆとり費（旅行・趣味）', type: 'leisure', amount: 60, from: age, to: 85, inflate: true },
    ],
    oneoffs: [
      { id: uuid(), name: '退職金（目安）', age: ra, amount: 1500 },
    ],
    education: { enabled: true, courses, away: {} },
    includeEvents: true,
  }
}
// 将来の見通しの表の列（支出の種類 → 列）
export const EXP_COL = { living: 'living', leisure: 'leisure', car: 'living', housing: 'housing', insurance: 'insurance', care: 'other', other: 'other' }
export const EXPENSE_TYPES = { living: '生活費', housing: '住居', insurance: '保険', car: '車', leisure: 'ゆとり', care: '介護', other: 'その他' }

// バランスシートから「運用に回る金融資産」を計算（自宅は除く・住宅ローンは住居費で計上するため差し引かない）
export const isFxAccount = a => a.kind === 'cash' && /外貨|USD|HKD|EUR|ドル|ユーロ/i.test(a.name || '')
export function financialAssets(accounts, balances) {
  const latest = latestBalances(accounts, balances)
  let fin = 0, total = 0, debt = 0, re = 0, cash = 0, fx = 0
  for (const a of accounts) {
    const v = latest[a.id]?.amount
    if (v == null || a.archived) continue
    if (a.kind === 'loan' || a.kind === 'debt') { debt += Number(v); continue }
    total += Number(v)
    if (a.kind === 'realestate') re += Number(v)
    else fin += Number(v)
    // 現預金は円の預金だけ。科目名に「外貨」「USD」などがある預金は外貨預金として分ける
    if (a.kind === 'cash') { if (isFxAccount(a)) fx += Number(v); else cash += Number(v) }
  }
  return { fin, total, debt, re, cash, fx, net: total - debt }
}
export function latestBalances(accounts, balances) {
  const m = {}
  for (const b of balances) if (!m[b.account_id] || m[b.account_id].as_of < b.as_of) m[b.account_id] = b
  return m
}
// ある日時点の金融資産（financialAssets と同じ数え方。過去の年表の「実績」に使う）。記録がなければ null
export function financialAssetsAt(accounts, balances, key) {
  const upto = balances.filter(b => b.as_of <= key)
  if (!upto.length) return null
  const latest = latestBalances(accounts, upto)
  let fin = 0, any = false
  for (const a of accounts) {
    const v = latest[a.id]?.amount
    if (v == null || a.kind === 'loan' || a.kind === 'debt' || a.kind === 'realestate') continue
    fin += Number(v); any = true
  }
  return any ? fin : null
}

/* ---- 年ごとの収支を組み立てる（運用益を除く） ---- */
export function buildFlows(plan, ctx, mod = {}) {
  const { profile, people = [], events = [] } = ctx
  const y0 = new Date().getFullYear()
  const by = profile?.birthday ? keyToDate(profile.birthday).getFullYear() : y0 - 40
  const age0 = y0 - by
  const endAge = mod.endAge ?? plan.endAge ?? 95
  const infl = ((plan.inflation ?? 1) + (mod.inflationAdd || 0)) / 100
  const today = todayKey()
  const kids = people.filter(p => p.relation === 'child' && p.birthday && !birthdayIssue(p.birthday))
  const rows = []
  // 足す流れ（src/flows-plus.js）：額面からの給与・老後の受け取り・給付・保険・見落としがちなCF
  const X = mod.noExtra ? null : extraFlows(plan, ctx, age0, endAge, { dcValueAt: ctx.dcValueAt })
  const salOn = X && salaryMode(plan), payOn = !!X?.payout, polOn = !!plan.policies?.length
  for (let age = age0; age <= endAge; age++) {
    const year = by + age, t = year - y0, inf = (1 + infl) ** t
    let income = 0, expense = 0, edu = 0, ev = 0, oneoff = 0, dcOut = null
    const items = []
    const wf = activeWhatifs(plan, age)
    for (const s of plan.incomes || []) {
      if (age < s.from || age > s.to) continue
      if (salOn && s.who === 'self' && s.type === 'work') continue // 額面から計算した給与に置き換え
      if (payOn && s.type === 'pension') continue // 老後の受け取り（パターン）に置き換え
      let v = Number(s.amount || 0) * (1 + (Number(s.growth) || 0) / 100) ** Math.max(0, age - Math.max(s.from, age0))
      if (mod.income) v = mod.income(s, age, t, v)
      // もしもの出来事：収入が変わる（勤労収入だけ）
      for (const w of wf) if (w.type === 'income' && s.type === 'work' && (w.who === 'all' || w.who === s.who)) v = v * (Number(w.pct) || 0) / 100
      income += v; if (v) items.push({ k: 'in', name: s.name, v, c: s.type === 'work' ? 'work' : s.type === 'pension' ? 'pension' : 'other', src: 'incomes' })
    }
    const useHousing = Array.isArray(plan.housing)
    for (const s of plan.expenses || []) {
      if (age < s.from || age > s.to) continue
      if (useHousing && s.type === 'housing') continue // 住宅関連費の表に移したもの
      if (polOn && s.type === 'insurance') continue // 保険の表に移したもの
      let v = Number(s.amount || 0) * (s.inflate ? inf : 1)
      if (mod.expense) v = mod.expense(s, age, t, v)
      expense += v; if (v) items.push({ k: 'out', name: s.name, v, c: EXP_COL[s.type] || 'other', src: s.book ? 'book' : 'expenses', inflate: !!s.inflate })
    }
    // 住宅関連費：住宅ローンは住宅ローンのタブで選んだシナリオの返済額（その年の合計）、ほかは金額×インフレ
    if (useHousing) {
      for (const h of plan.housing) {
        let v = 0
        if (h.kind === 'loan') v = (year >= y0 && ctx.loanYears?.[year]?.pay) || 0
        else if (age >= Number(h.from ?? 0) && age <= Number(h.to ?? 200)) v = Number(h.amount || 0) * (h.inflate ? inf : 1)
        if (v) { expense += v; items.push({ k: 'out', name: h.name || (h.kind === 'loan' ? '住宅ローン返済' : '住宅関連費'), v, c: 'housing', src: 'housing', loan: h.kind === 'loan', months: h.months?.length ? h.months : h.kind === 'tax' ? [6, 9, 12, 2] : undefined }) }
      }
    }
    // 区分ごとの前提：持株会の奨励金・DC の会社掛金は「収入」だが、現金ではなく持株会・DC に入る
    const B = plan.buckets
    if (B) {
      const ra = profile?.retire_age || 65
      const espp = B.espp || {}, dc = B.dc || {}
      if (age <= Number(espp.until ?? ra - 1)) { const own = (Number(espp.monthly) || 0) * 12 + (Number(espp.bonus) || 0); const inc = own * (Number(espp.incentivePct) || 0) / 100; if (inc) { income += inc; items.push({ k: 'in', name: '持株会の奨励金', v: inc, c: 'other', into: 'espp' }) } }
      if (age <= Number(dc.until ?? 59)) { const co = (Number(dc.company) || 0) * 12; if (co) { income += co; items.push({ k: 'in', name: 'DC の会社掛金', v: co, c: 'other', into: 'dc' }) } }
    }
    for (const w of wf) {
      if (w.type === 'expense' && Number(w.pct) && Number(w.pct) !== 100) {
        let d = 0
        for (const s of plan.expenses || []) { if (age < s.from || age > s.to || !(s.type === 'living' || s.type === 'leisure')) continue; d += Number(s.amount || 0) * (s.inflate ? inf : 1) * (Number(w.pct) / 100 - 1) }
        if (d) { expense += d; items.push({ k: d > 0 ? 'out' : 'in', name: `もしも：${w.name || '生活費の変化'}`, v: Math.abs(d) }) }
      }
      if (w.type === 'expense' && Number(w.add)) { const x = Number(w.add) * inf; expense += x; items.push({ k: 'out', name: `もしも：${w.name || '追加の支出'}`, v: x }) }
      if (w.type === 'oneoff' && Number(w.from) === age && Number(w.amount)) { const v = Number(w.amount); oneoff += v; items.push({ k: v >= 0 ? 'in' : 'out', name: `もしも：${w.name || '一時的な収支'}`, v: Math.abs(v), oneoff: true }) }
    }
    if (mod.extraExpense) { const x = mod.extraExpense(age, t) * inf; if (x) { expense += x; items.push({ k: 'out', name: mod.extraLabel || '追加支出', v: x }) } }
    if (plan.education?.enabled) {
      for (const c of kids) {
        const course = mod.eduCourse || plan.education.courses?.[c.id] || 'public'
        const det = !mod.eduCourse && plan.education.detail?.[c.id]
        const v = (det ? eduDetailYear(c, year, det, plan.education.unit).total : eduCostForYear(c, year, course, plan.education.away?.[c.id])) * inf
        if (v) { edu += v; items.push({ k: 'edu', name: `${c.name}の教育費（${schoolStage(c.birthday, year).label}）`, v, src: 'edu' }) }
      }
    }
    if (plan.includeEvents) {
      for (const e of events) {
        if (!e.cost || e.date < today || keyToDate(e.date).getFullYear() !== year) continue
        const v = Number(e.cost); ev += v; items.push({ k: 'ev', name: e.title, v, month: Number(e.date.slice(5, 7)), src: 'event' })
      }
    }
    const xa = X?.byAge[age]
    if (xa) {
      let salK = 1
      for (const it of xa.items) {
        let v = it.v * (it.infl ? inf : 1)
        if (it.self) { // 給与：減収・失業のシナリオと、もしもの出来事（収入の変化）を同じように
          const s = { who: 'self', type: 'work', name: it.name }
          if (mod.income) v = mod.income(s, age, t, v)
          for (const w of wf) if (w.type === 'income' && (w.who === 'all' || w.who === 'self')) v = v * (Number(w.pct) || 0) / 100
          salK = it.v ? v / it.v : 1
        }
        if (it.selfTax) v = v * salK // 給与が減ればその年の税・社会保険料も同じ割合で（住民税は前年の所得だが簡略化）
        if (it.oneoff && mod.oneoff) v = mod.oneoff({ name: '退職金' }, v)
        if (!v) continue
        if (it.k === 'in') { if (it.oneoff) oneoff += v; else income += v } else expense += v
        items.push({ ...it, v })
      }
      if (payOn) dcOut = xa.dcOut
    }
    for (const o of plan.oneoffs || []) {
      if (Number(o.age) !== age) continue
      if (payOn && /退職/.test(o.name || '')) continue // 老後の受け取り（パターン）の一時金に置き換え
      let v = Number(o.amount || 0)
      if (mod.oneoff) v = mod.oneoff(o, v)
      oneoff += v; items.push({ k: v >= 0 ? 'in' : 'out', name: o.name, v: Math.abs(v), oneoff: true, src: 'oneoffs' })
    }
    // 表の列：教育費・出来事・一時金・もしも（生活費の変化）など、まだ列のないもの
    for (const i of items) if (!i.c) i.c = i.k === 'edu' ? 'edu' : i.k === 'ev' ? 'ev' : i.oneoff ? 'oneoff' : /^もしも/.test(i.name) && i.k === 'out' ? 'living' : 'other'
    const out = expense + edu + ev
    rows.push({ year, age, t, income, expense, edu, ev, oneoff, out, net: income + oneoff - out, infl: inf, items, dcOut: payOn ? dcOut || 0 : null })
  }
  return rows
}

/* ---- もしもの出来事（時期つき）----
   plan.whatifs: [{ id, on, type, name, from(本人の年齢), years, who, pct, add, amount }]
   type：income（勤労収入が pct% に）・expense（生活費・ゆとり費が pct% に／毎年 add 万円を足す）・oneoff（from 歳に amount 万円）
         crash（from 歳に運用資産が pct% 変わる。例 -30）・return（from 歳から years 年、想定の利回りを pct%/年に） */
export const WHATIF_TYPES = { income: '収入が変わる', expense: '支出が変わる・増える', oneoff: '一時的な収入・支出', crash: '資産が急に下がる（暴落）', return: '運用成績が変わる' }
// その年齢で効いている出来事（一時的な収支はその年齢だけ、ほかは from 歳から years 年間）
export const activeWhatifs = (plan, age) => (plan.whatifs || []).filter(w => w.on !== false && (w.type === 'oneoff' || w.type === 'crash' ? Number(w.from) === age : age >= Number(w.from) && age < Number(w.from) + Math.max(1, Number(w.years) || 1)))
// 暴落（年 t → 掛ける率）と、期間ごとの想定の利回り（年 t → %）
export function whatifMarket(plan, flows) {
  const shocks = {}, ret = {}
  for (const w of (plan.whatifs || []).filter(x => x.on !== false)) {
    for (const f of flows) {
      if (w.type === 'crash' && f.age === Number(w.from)) shocks[f.t] = (shocks[f.t] || 1) * (1 + (Number(w.pct) || 0) / 100)
      if (w.type === 'return' && f.age >= Number(w.from) && f.age < Number(w.from) + Math.max(1, Number(w.years) || 1)) ret[f.t] = Number(w.pct) || 0
    }
  }
  return { shocks, ret }
}

/* ---- 決定論（想定の利回り一定）での資産推移 ---- */
export function runDeterministic(flows, initial, meanPct, shocks = {}, retByT = {}) {
  let a = initial
  return flows.map((f, i) => {
    const r = (retByT[f.t] ?? meanPct) / 100
    if (i > 0) a = a > 0 ? a * (1 + r) : a
    if (shocks[f.t]) a = a > 0 ? a * shocks[f.t] : a
    a += f.net
    return { ...f, assets: a }
  })
}

/* ---- 区分ごと（現預金・投信・持株会・DC）の決定論 ----
   plan.buckets = {
     cash:   { ret（%/年）, keep（手元に残す現預金・万円。超えた分は毎年投信へ。空なら移さない） },
     fx:     { ret（円で見た増え方 %/年：外貨の金利＋為替の見込み）, vol（為替の変動 %） }。積立も移し替えもしない。現預金が足りないときに最初に取り崩す
     invest: { ret, vol, monthly（万円/月）, bonus（万円/年）, until（何歳まで積み立てるか） },
     espp:   { growth（株価の伸び %/年）, divYield（配当利回り %）, reinvest（配当を再投資）, vol, monthly, bonus, incentivePct, until },
     dc:     { ret, vol, monthly（自分の掛金 万円/月）, company（会社の掛金 万円/月）, until, payout: 'lump'|'annuity', payoutAge, years } }
   掛金・積立は現預金からの移し替え。奨励金・会社掛金は buildFlows で収入に入れ、ここで持株会・DC に入れる。
   現預金が足りなくなったら 外貨預金 → 投信 → 持株会 → DC の順に取り崩す */
export const BUCKET_KEYS = ['cash', 'fx', 'invest', 'espp', 'dc']
export const BUCKET_LABEL = { cash: '現預金', fx: '外貨預金', invest: '投信', espp: '持株会', dc: 'DC' }
export function defaultBuckets(plan) {
  const m = Number(plan?.returnMean ?? 3), v = Number(plan?.returnVol ?? 10)
  return {
    cash: { ret: 0, keep: 0 }, // 初期値は「全部運用に回す」（区分を入れる前の計算と同じ）
    fx: { ret: Number(plan?.buckets?.cash?.ret ?? 0), vol: 0 }, // 初期値は現預金と同じ増え方・為替の変動なし（外貨預金を分ける前と同じ）
    invest: { ret: m, vol: v, monthly: 0, bonus: 0, until: null },
    espp: { growth: Math.max(0, m - 2), divYield: 2.5, reinvest: true, vol: Math.max(v, 20), monthly: 0, bonus: 0, incentivePct: 0, until: null },
    dc: { ret: m, vol: v, monthly: 0, company: 0, until: 59, payout: 'lump', payoutAge: 65, years: 10 },
  }
}
export const DIV_TAX = 0.20315
export function runBuckets(flows, init, plan, retireAge = 65, shocks = {}, retByT = {}, loanBal = {}) {
  const B = { ...defaultBuckets(plan), ...(plan.buckets || {}) }
  for (const k of BUCKET_KEYS) B[k] = { ...defaultBuckets(plan)[k], ...(plan.buckets?.[k] || {}) }
  const st = { cash: Number(init.cash) || 0, fx: Number(init.fx) || 0, invest: Number(init.invest) || 0, espp: Number(init.espp) || 0, dc: Number(init.dc) || 0 }
  const pct = x => (Number(x) || 0) / 100
  let dcAnnuity = null
  return flows.map((f, i) => {
    const flowsOut = { invest: 0, espp: 0, dc: 0 }, gain = { cash: 0, fx: 0, invest: 0, espp: 0, dc: 0 }
    let div = 0, divCash = 0, dcPay = 0, draw = 0, sweep = 0
    // 1年分の値動き（最初の年は動かさない：いまの残高が出発点）
    if (i > 0) {
      const o = retByT[f.t] // もしも：運用成績が変わる（想定の利回りを置き換える）。{ dev } なら区分ごとの利回りに、その年の上振れ・下振れを足す（1,000通りの1本を区分ごとに）
      const dev = o != null && typeof o === 'object' ? pct(o.dev) : null, over = dev == null ? o : null
      const g = { cash: pct(B.cash.ret), fx: pct(B.fx.ret), invest: over != null ? pct(over) : pct(B.invest.ret), espp: over != null ? pct(over) - pct(B.espp.divYield) * (1 - DIV_TAX) : pct(B.espp.growth), dc: over != null ? pct(over) : pct(B.dc.ret) }
      if (dev != null) for (const k of ['invest', 'espp', 'dc']) g[k] = Math.max(-0.9, g[k] + dev)
      for (const k of BUCKET_KEYS) if (st[k] > 0) { gain[k] = st[k] * g[k]; st[k] += gain[k] }
      if (st.espp > 0) { div = st.espp * pct(B.espp.divYield); const net = div * (1 - DIV_TAX); if (B.espp.reinvest !== false) { st.espp += net; gain.espp += net } else { st.cash += net; divCash = net } }
    }
    if (shocks[f.t]) for (const k of ['invest', 'espp', 'dc']) if (st[k] > 0) { const d = st[k] * (shocks[f.t] - 1); st[k] += d; gain[k] += d }
    // その年の収支（奨励金・会社掛金は持株会・DC へ）
    let toCash = f.net
    for (const it of f.items || []) if (it.into && it.k === 'in') { st[it.into] += it.v; toCash -= it.v }
    st.cash += toCash
    // 積立・掛金（現預金から）
    const ra = retireAge
    if (f.age <= Number(B.invest.until ?? ra - 1)) flowsOut.invest = (Number(B.invest.monthly) || 0) * 12 + (Number(B.invest.bonus) || 0)
    if (f.age <= Number(B.espp.until ?? ra - 1)) flowsOut.espp = (Number(B.espp.monthly) || 0) * 12 + (Number(B.espp.bonus) || 0)
    if (f.age <= Number(B.dc.until ?? 59)) flowsOut.dc = (Number(B.dc.monthly) || 0) * 12
    for (const k of ['invest', 'espp', 'dc']) { st.cash -= flowsOut[k]; st[k] += flowsOut[k] }
    // DC の受け取り
    const pa = Number(B.dc.payoutAge ?? 65)
    if (f.dcOut != null) {
      // 老後の受け取り（パターン）を使うとき：受け取った額は収支（税引後）に入っているので、DC の残高から引くだけ
      dcPay = Math.min(Math.max(0, st.dc), f.dcOut); st.dc -= dcPay
    } else if (f.age >= pa && st.dc > 0) {
      if (B.dc.payout === 'annuity') { const yrs = Math.max(1, Number(B.dc.years) || 10); if (dcAnnuity == null) dcAnnuity = st.dc / yrs; dcPay = Math.min(st.dc, dcAnnuity) }
      else dcPay = st.dc
      st.dc -= dcPay; st.cash += dcPay
    }
    // 手元に残す額を超えた現預金は投信へ
    const keep = B.cash.keep
    if (keep != null && keep !== '' && st.cash > Number(keep) && f.age < ra + 5) { sweep = st.cash - Number(keep); st.cash -= sweep; st.invest += sweep }
    // 足りなければ取り崩す
    for (const k of ['fx', 'invest', 'espp', 'dc']) { if (st.cash >= 0) break; const take = Math.min(st[k], -st.cash); if (take > 0) { st[k] -= take; st.cash += take; draw += take } }
    const assets = st.cash + st.fx + st.invest + st.espp + st.dc
    const lb = loanBal[f.year] ?? 0
    return { ...f, assets, by: { ...st }, gain: gain.cash + gain.fx + gain.invest + gain.espp + gain.dc, gainBy: gain, div, divCash, contrib: flowsOut, dcPay, draw, sweep, loanBal: lb, worth: assets - lb }
  })
}
// バランスシートの科目 → 区分（名前と種類から。証券口座の現金・MRF は投信の区分）
export function bucketOfAccount(a) {
  const nm = a.name || ''
  if (a.kind === 'loan' || a.kind === 'debt' || a.kind === 'realestate') return null
  if (a.kind === 'insurance' || /解約返戻/.test(nm)) return null // 保険の解約返戻金は使えるお金ではない（保険の年金・満期金は受け取りの年に収入へ）
  if (/持株/.test(nm)) return 'espp'
  if (a.kind === 'pension' || /iDeCo|確定拠出|企業型|DC/i.test(nm)) return 'dc'
  if (a.kind === 'invest' || /MRF|証券口座|預り金/.test(nm)) return 'invest'
  if (a.kind === 'fx' || isFxAccount(a)) return 'fx'
  if (a.kind === 'cash') return 'cash'
  return 'cash'
}
export function bucketBalances(accounts, balances) {
  const latest = latestBalances(accounts, balances)
  const out = { cash: 0, fx: 0, invest: 0, espp: 0, dc: 0 }
  for (const a of accounts) { if (a.archived) continue; const v = latest[a.id]?.amount; if (v == null) continue; const k = bucketOfAccount(a); if (k) out[k] += Number(v) }
  return out
}

/* ---- モンテカルロ（年リターン ~ 正規分布） ---- */
export function runMonteCarlo(flows, initial, meanPct, volPct, n = 1000, seed = 42, shocks = {}, retByT = {}) {
  const rand = rng(seed)
  const T = flows.length
  const paths = Array.from({ length: T }, () => new Float64Array(n))
  const rets = Array.from({ length: T }, () => new Float32Array(n))
  let ok = 0
  const failAges = []
  for (let p = 0; p < n; p++) {
    let a = initial, failed = false
    for (let i = 0; i < T; i++) {
      if (i > 0) { const r = clamp((retByT[flows[i].t] ?? meanPct) / 100 + (volPct / 100) * gauss(rand), -0.9, 2); rets[i][p] = r; a = a > 0 ? a * (1 + r) : a }
      if (shocks[flows[i].t]) a = a > 0 ? a * shocks[flows[i].t] : a
      a += flows[i].net
      paths[i][p] = a
      if (a < 0 && !failed) { failed = true; failAges.push(flows[i].age) }
    }
    if (!failed) ok++
  }
  const q = (arr, p) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(p * (arr.length - 1))))]
  const bands = paths.map((col, i) => {
    const s = Array.from(col).sort((x, y) => x - y)
    return { year: flows[i].year, age: flows[i].age, t: flows[i].t, p10: q(s, .1), p25: q(s, .25), p50: q(s, .5), p75: q(s, .75), p90: q(s, .9) }
  })
  failAges.sort((x, y) => x - y)
  // 代表の1本：最後の年の金融資産で並べて、下位10%・25%・中央値・上位25%・上位10% にあたる人生を1本ずつ取り出す
  const order = Array.from({ length: n }, (_, p) => p).sort((x, y) => paths[T - 1][x] - paths[T - 1][y])
  const reps = {}
  for (const [k, pq] of [['p10', 0.1], ['p25', 0.25], ['p50', 0.5], ['p75', 0.75], ['p90', 0.9]]) {
    const p = order[Math.floor(pq * (n - 1))]
    reps[k] = flows.map((f, i) => ({ age: f.age, year: f.year, t: f.t, ret: i ? rets[i][p] : null, assets: paths[i][p], net: f.net }))
  }
  // rets：年ごと・人生ごとの運用成績（現金の持ち方を試すカードで、同じ1,000通りの相場を使い回す）
  return { bands, reps, rets, meanPct, volPct, success: ok / n, n, failMedianAge: failAges.length ? failAges[Math.floor(failAges.length / 2)] : null, failP10Age: failAges.length ? failAges[Math.floor(failAges.length * .1)] : null }
}

export function summarize(rows, retireAge) {
  let min = Infinity, minAge = null, dep = null, peak = -Infinity, peakAge = null
  for (const r of rows) {
    if (r.assets < min) { min = r.assets; minAge = r.age }
    if (r.assets > peak) { peak = r.assets; peakAge = r.age }
    if (dep == null && r.assets < 0) dep = r.age
  }
  const atRetire = rows.find(r => r.age === retireAge)?.assets ?? null
  const end = rows[rows.length - 1]
  const negYears = rows.filter(r => r.net < 0 && r.age < retireAge).map(r => r.year)
  return { min, minAge, dep, peak, peakAge, atRetire, endAssets: end?.assets, endAge: end?.age, negYears }
}

/* ================= ストレステスト（財務DDのダウンサイド・シナリオ） ================= */
export const SCENARIOS = [
  { id: 'base', name: '基本シナリオ', desc: '今の前提のまま' },
  { id: 'income_cut', name: '減収', desc: '来年から5年間、本人の勤労収入が30%減る',
    mod: () => ({ income: (s, age, t, v) => (s.who === 'self' && s.type === 'work' && t >= 1 && t <= 5 ? v * 0.7 : v) }) },
  { id: 'job_loss', name: '失業（1年）', desc: '来年の1年間、本人の勤労収入がゼロ',
    mod: () => ({ income: (s, age, t, v) => (s.who === 'self' && s.type === 'work' && t === 1 ? 0 : v) }) },
  { id: 'disability', name: '病気で働けなくなる', desc: '来年以降、本人の勤労収入がゼロ・退職金は半分（公的保障は含めず）',
    mod: () => ({ income: (s, age, t, v) => (s.who === 'self' && s.type === 'work' && t >= 1 ? 0 : v), oneoff: (o, v) => (/退職/.test(o.name) ? v * 0.5 : v) }) },
  { id: 'crash', name: '市場の暴落', desc: '来年、金融資産が35%下落する', shocks: { 1: 0.65 } },
  { id: 'inflation', name: '高インフレ', desc: 'インフレ率が想定より +2%（生活費などが速く増える）', mod: () => ({ inflationAdd: 2 }) },
  { id: 'longevity', name: '長生き', desc: '100歳まで生きる（生活費は続く）', mod: p => ({ endAge: Math.max(100, p.endAge || 95) }) },
  { id: 'care', name: '親の介護', desc: '5年後から5年間、年100万円の介護費がかかる',
    mod: () => ({ extraExpense: (age, t) => (t >= 5 && t < 10 ? 100 : 0), extraLabel: '介護費' }) },
  { id: 'edu_private', name: '教育費の上振れ', desc: '子どもが全員、中学から私立に進む', mod: () => ({ eduCourse: 'private_jh' }) },
  { id: 'combo', name: '複合ダウンサイド', desc: '減収＋暴落＋高インフレが同時に起きる', shocks: { 1: 0.65 },
    mod: () => ({ inflationAdd: 2, income: (s, age, t, v) => (s.who === 'self' && s.type === 'work' && t >= 1 && t <= 5 ? v * 0.7 : v) }) },
]
export function runScenario(sc, plan, ctx, initial) {
  const mod = sc.mod ? sc.mod(plan) : {}
  const flows = buildFlows(plan, ctx, mod)
  const ra = ctx.profile?.retire_age || 65
  // 区分ごとの前提があれば、将来の見通しと同じ区分ごとの計算で（出発点は computeSim が ctx に入れた区分の残高）
  const rows = plan.buckets && ctx.bucketInit ? runBuckets(flows, ctx.bucketInit, plan, ra, sc.shocks || {}, {}, ctx.loanBal || {})
    : runDeterministic(flows, initial, plan.returnMean ?? 3, sc.shocks || {})
  return { rows, flows, ...summarize(rows, ra) }
}

/* ================= 人生のステージ ================= */
export function lifeStages(life = 90, retire = 65) {
  return [
    { from: 0, to: 6, label: '幼少期' }, { from: 6, to: 22, label: '学生' },
    { from: 22, to: retire, label: '働く' }, { from: retire, to: life, label: 'セカンドライフ' },
  ]
}
