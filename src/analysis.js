// LifeLog の集計・「デジタルツイン」スコア・ライフDD（自動で見つかるリスクの所見）
import { dayKey, keyToDate, addDays, startOfWeek, startOfDay, avg, sum, clamp, round, sgn, ageAt, todayKey, daysBetween, birthdayIssue } from './lib.js'
import { financialAssets, latestBalances } from './sim.js'
import { mapKey, subjectOf, spKey } from './learn.js'

/* ================= LifeLog のアクションを「次元」に分類 ================= */
export const DIMS = {
  sleep: { label: '睡眠', color: 'var(--s7)' },
  work: { label: '仕事', color: 'var(--s1)' },
  growth: { label: '自己投資', color: 'var(--s3)' },
  dev: { label: 'アプリ制作', color: 'var(--s4)' },
  family: { label: '家族', color: 'var(--s5)' },
  health: { label: '運動・健康', color: 'var(--s6)' },
  chores: { label: '家事・準備', color: 'var(--s4)' },
  move: { label: '移動', color: 'var(--s2)' },
  leisure: { label: '余暇・趣味', color: 'var(--s8)' },
  smoke: { label: 'たばこ', color: 'var(--text2)' },
  life: { label: '生活（食事・身支度）', color: 'var(--muted2)' },
  other: { label: 'その他', color: 'var(--muted2)' },
}
const GUESS = [
  ['smoke', /タバコ|たばこ|煙草|喫煙|🚬/i],
  ['sleep',/睡眠|寝|仮眠|sleep|😴|🛌/i],
  ['family', /家族|子ども|子供|育児|娘|息子|妻|夫|family|👶|👪|👨‍👩|❤/i],
  ['dev', /アプリ制作|アプリ開発|個人開発|コーディング|プログラミング|💻/i],
  ['growth', /勉強|学習|読書|レトロ|振り返り|英語|資格|study|自己投資|日記|📚|📖|🌀/i],
  ['health', /運動|筋トレ|ウォーキング|ジム|ラン|散歩|ヨガ|健康|🏃|💪|🚶/i],
  ['work', /仕事|業務|会議|残業|work|💼/i],
  ['chores', /家事|準備|掃除|料理|買い物|洗濯|🏠|🧹/i],
  ['move', /移動|通勤|電車|車|🚃|🚆|🚗/i],
  ['leisure', /趣味|ゲーム|テレビ|休憩|娯楽|🎮|☕|📺/i],
  ['life', /食事|シャワー|風呂|トイレ|身支度|着替え|🍴|🛁|🚽/i],
]
export function guessDim(a) { const s = `${a.name} ${a.icon || ''}`; for (const [k, re] of GUESS) if (re.test(s)) return k; return 'other' }
// a.dim は補正（refine.js）でできた仮のアクションの分類
export const dimOf = (a, map = {}) => map[a.id] || a.dim || guessDim(a)

/* ================= LifeLog の集計 ================= */
// ログを日ごとに分割して分数を数える（日をまたぐ記録は0時で分ける）
function splitByDay(start, end, f) {
  let s = start
  while (s < end) {
    const next = Math.min(end, startOfDay(addDays(new Date(s), 1)).getTime())
    f(dayKey(new Date(s)), (next - s) / 6e4)
    s = next
  }
}
export function summarizeLifelog(ll, actionMap = {}) {
  if (!ll || ll.error) return null
  const actions = Object.fromEntries(ll.actions.map(a => [a.id, a]))
  const now = Date.now()
  const byDay = {}           // day -> { actionId: minutes }
  const sleepByDay = {}      // 起きた日 -> 分
  const spans = []           // 記録そのもの（開始・終了の時刻）。学びの時間で Studyplus との重なりを見るのに使う
  for (const l of ll.logs) {
    const a = actions[l.action_id]; if (!a) continue
    const s = new Date(l.started_at).getTime(), e = l.ended_at ? new Date(l.ended_at).getTime() : now
    if (e <= s || e - s > 36 * 36e5) continue
    spans.push({ aid: a.id, s, e })
    splitByDay(s, e, (k, m) => { const d = (byDay[k] ||= {}); d[a.id] = (d[a.id] || 0) + m })
    if (dimOf(a, actionMap) === 'sleep') { const k = dayKey(new Date(e)); sleepByDay[k] = (sleepByDay[k] || 0) + (e - s) / 6e4 }
  }
  const days = Object.keys(byDay).sort()
  const firstDay = days[0] || null
  // 週ごと（月曜はじまり）の次元別時間
  const weeks = {}
  for (const k of days) {
    const w = dayKey(startOfWeek(keyToDate(k)))
    const W = (weeks[w] ||= { week: w, dims: {}, actions: {}, total: 0 })
    for (const [id, m] of Object.entries(byDay[k])) {
      const dim = dimOf(actions[id], actionMap)
      W.dims[dim] = (W.dims[dim] || 0) + m; W.actions[id] = (W.actions[id] || 0) + m; W.total += m
    }
  }
  // 習慣（LifeLog のデイリーで「習慣」にしている項目）
  const habitItems = ll.dailyItems.filter(i => !i.hidden && (i.is_habit || i.kind === 'habit'))
  const vals = {}
  for (const v of ll.dailyValues) (vals[v.item_id] ||= {})[v.day] = v.value
  const isDone = v => v != null && v !== '' && v !== '0' && v !== '-' && !(Number(v) === 0 && !isNaN(Number(v)))
  const habitWeeks = {}
  for (const h of habitItems) {
    const hv = vals[h.id] || {}
    for (const [d, v] of Object.entries(hv)) {
      const w = dayKey(startOfWeek(keyToDate(d)))
      const H = ((habitWeeks[w] ||= {})[h.id] ||= { done: 0, rest: 0, logged: 0 })
      H.logged++; if (isDone(v)) H.done++; if (v === '-') H.rest++
    }
  }
  const habitRate = w => {
    const hw = habitWeeks[w]; if (!hw) return null
    const rates = habitItems.filter(h => hw[h.id]).map(h => { const t = h.target || 7; const x = hw[h.id]; return clamp(x.done / Math.max(1, t - x.rest), 0, 1) })
    return rates.length ? avg(rates) : null
  }
  // タスク
  const tasks = ll.items || []
  const tasksDoneByWeek = {}, tasksNewByWeek = {}
  for (const t of tasks) {
    const wc = dayKey(startOfWeek(new Date(t.created_at))); tasksNewByWeek[wc] = (tasksNewByWeek[wc] || 0) + 1
    if (t.done && t.done_at) { const wd = dayKey(startOfWeek(new Date(t.done_at))); tasksDoneByWeek[wd] = (tasksDoneByWeek[wd] || 0) + 1 }
  }
  const today = todayKey()
  const open = tasks.filter(t => !t.done)
  const overdue = open.filter(t => t.due && t.due < today)
  return { actions, byDay, spans, sleepByDay, weeks, firstDay, habitItems, vals, isDone, habitWeeks, habitRate, tasks, open, overdue, tasksDoneByWeek, tasksNewByWeek, memos: ll.memos || [] }
}

// 直近 n 日の次元ごとの「1週間あたり時間（h）」。記録のある日だけで平均する
export function dimHoursPerWeek(s, actionMap = {}, nDays = 28) {
  if (!s) return { perWeek: {}, covered: 0 }
  const tot = {}; let covered = 0
  for (let i = 0; i < nDays; i++) {
    const k = dayKey(addDays(new Date(), -i)); const d = s.byDay[k]; if (!d) continue
    covered++
    for (const [id, m] of Object.entries(d)) { const dim = dimOf(s.actions[id], actionMap); tot[dim] = (tot[dim] || 0) + m }
  }
  const perWeek = {}
  for (const [k, m] of Object.entries(tot)) perWeek[k] = covered ? (m / 60) / covered * 7 : 0
  return { perWeek, covered }
}
/* ================= 学び（自己投資）の時間：ホーム・リスク・学びで同じ数字を使う =================
   LifeLog の「時間」で自己投資に分類した記録・学びのテーマにつないだ記録と、Studyplus の記録を合わせる。
   同じ時間帯に両方で記録したところ（Studyplus の2つの教材で同時に記録したところも）は1回だけ数える。
   学びの「テーマと連携」で「対象外」にした項目・教材は入れない */
const unionMin = xs => {
  let t = 0, cs = 0, ce = -Infinity
  for (const [a, b] of [...xs].sort((p, q) => p[0] - q[0])) {
    if (a > ce) { if (ce > cs) t += ce - cs; cs = a; ce = b } else if (b > ce) ce = b
  }
  if (ce > cs) t += ce - cs
  return t / 6e4
}
export function isLearnAction(a, actionMap = {}, learnMap = {}, subjects = []) {
  if (!a || learnMap[mapKey('a', a.id)] === 'none') return false
  return dimOf(a, actionMap) === 'growth' || !!a.learn || !!subjectOf('a', a, subjects, learnMap)
}
// Studyplus の教材のうち運動の記録（Goals などのフィットネスアプリ）。健康への投資として学びにも入り、運動・健康にも入る
export const EXERCISE_MAT = /ジョギング|ランニング|ウォーキング|フィットネス|筋トレ|ヨガ|ストレッチ|ワークアウト|workout|fitness|jogging|running|walking/i
export const isExerciseMat = r => EXERCISE_MAT.test(r.material_title || '')
// LifeLog の記録（llOk でえらぶ）と Studyplus の記録（spOk でえらぶ）を合わせる。日ごとに { ll, sp, total }（分）。
// ll・sp はそれぞれの記録の合計、total は重なりを除いた実際の時間。spDays は Studyplus に何か記録がある日（その日の記録がなければ 0 分の日として数える）
function mergeTime(s, llOk, spRecs, spOk, learnMap) {
  const ivs = {}, loose = {}
  const add = (src, a, b) => { let x = a; while (x < b) { const nx = Math.min(b, startOfDay(addDays(new Date(x), 1)).getTime()); (ivs[dayKey(new Date(x))] ||= []).push([x, nx, src]); x = nx } }
  if (s) {
    const ok = {}
    for (const x of s.spans || []) {
      if (!(x.aid in ok)) ok[x.aid] = llOk(s.actions[x.aid])
      if (ok[x.aid]) add('ll', x.s, x.e)
    }
  }
  const spDays = new Set()
  for (const r of spRecs || []) {
    if (!(r.duration_sec > 0) || learnMap[mapKey('s', spKey(r))] === 'none') continue
    spDays.add(r.date)
    if (!spOk(r)) continue
    const t = r.start_time ? new Date(`${r.date}T${r.start_time}`).getTime() : NaN
    if (!isNaN(t)) add('sp', t, t + r.duration_sec * 1000)
    else loose[r.date] = (loose[r.date] || 0) + r.duration_sec / 60 // 開始時刻のない記録は重なりを見られないので、そのまま足す
  }
  const byDay = {}
  for (const k of new Set([...Object.keys(ivs), ...Object.keys(loose)])) {
    const xs = ivs[k] || [], lz = loose[k] || 0
    const len = src => xs.filter(x => x[2] === src).reduce((t, x) => t + (x[1] - x[0]) / 6e4, 0)
    byDay[k] = { ll: len('ll'), sp: len('sp') + lz, total: unionMin(xs) + lz }
  }
  return { byDay, spDays, llDays: new Set(Object.keys(s?.byDay || {})) }
}
// 学び（自己投資）：LifeLog の自己投資・学びのテーマにつないだ記録 ＋ Studyplus の全教材（運動の教材も「健康への投資」として入る）。
// 移動中・休憩中などの「ながら学習」も入る（LifeLog の移動などは学びではないので、重なりで減ることはない）
export function learnTime({ sum: s, spRecs, actionMap = {}, learnMap = {}, subjects = [] }) {
  return mergeTime(s, a => isLearnAction(a, actionMap, learnMap, subjects), spRecs, () => true, learnMap)
}
// 運動：LifeLog の「運動・健康」の記録 ＋ Studyplus の運動の教材
export function exerciseTime({ sum: s, spRecs, actionMap = {}, learnMap = {} }) {
  return mergeTime(s, a => !!a && dimOf(a, actionMap) === 'health', spRecs, isExerciseMat, learnMap)
}
// 第2領域（緊急ではないが重要。『7つの習慣』第3の習慣）：学び（自己投資・Studyplus の全教材）＋運動 ＋ dims にえらんだ LifeLog の分類（既定は家族）。
// 同じ時間帯に重なったところは1回だけ数える
export const Q2_DIMS_DEFAULT = ['family']
export function q2Time({ sum: s, spRecs, actionMap = {}, learnMap = {}, subjects = [], dims = Q2_DIMS_DEFAULT }) {
  const ok = a => !!a && (isLearnAction(a, actionMap, learnMap, subjects) || ['growth', 'health', ...dims].includes(dimOf(a, actionMap)))
  return mergeTime(s, ok, spRecs, () => true, learnMap)
}
// 直近 nDays 日（今日を含む）の1週間あたり時間（h）。Studyplus の記録がある期間は毎日を数え（記録のない日は 0）、LifeLog だけのときは記録のある日だけで平均する
export function learnPerWeek(L, nDays = 28, end = new Date()) {
  if (!L) return null
  const keys = Array.from({ length: nDays }, (_, i) => dayKey(addDays(end, -i)))
  const spOn = keys.some(k => L.spDays.has(k))
  const days = spOn ? nDays : keys.filter(k => L.llDays.has(k)).length
  const t = { ll: 0, sp: 0, total: 0 }
  for (const k of keys) { const d = L.byDay[k]; if (d) { t.ll += d.ll; t.sp += d.sp; t.total += d.total } }
  const w = m => (days ? m / 60 / days * 7 : 0)
  const active = keys.filter(k => (L.byDay[k]?.total || 0) >= 1).length // 記録のあった日（1分以上）
  return { h: w(t.total), ll: w(t.ll), sp: w(t.sp), overlap: Math.max(0, w(t.ll + t.sp - t.total)), days, n: nDays, spOn, active }
}
// 週（月曜はじまり 'YYYY-MM-DD'）の時間（h）。学び・運動どちらにも使う
export const learnWeekHours = (L, w) => Array.from({ length: 7 }, (_, i) => L?.byDay[dayKey(addDays(keyToDate(w), i))]?.total || 0).reduce((a, b) => a + b, 0) / 60
// 根拠の文：「学び 平均10.3時間/週（直近4週・Studyplus 10.4h＋LifeLog 1.7h、同じ時間帯の重なり 1.8h は1回だけ）」
export function learnEvidence(x) {
  const parts = [x.spOn && `Studyplus ${round(x.sp, 1)}h`, x.ll >= 0.05 && `LifeLog ${round(x.ll, 1)}h`].filter(Boolean)
  return `学び 平均${round(x.h, 1)}時間/週（${x.spOn ? `直近${x.n}日` : `LifeLog の記録がある${x.days}日`}${parts.length ? '・' + parts.join('＋') : ''}${x.overlap >= 0.05 ? `、同じ時間帯の重なり ${round(x.overlap, 1)}h は1回だけ` : ''}）`
}

// ショートカットは測っていない日・記録していない日を 0 で送ってくることがあるので、0 は「記録なし」として扱う（エクササイズの0分だけは本当の0）
export const healthOk = h => Number(h.value) > 0 || (h.metric === 'exercise_min' && h.value !== '' && h.value != null && Number(h.value) === 0)
export function avgSleep(s, health, nDays = 14) {
  const hs = (health || []).filter(h => h.metric === 'sleep_hours' && healthOk(h) && daysBetween(keyToDate(h.day), new Date()) < nDays).map(h => Number(h.value))
  if (hs.length >= 3) return { h: avg(hs), n: hs.length, src: 'ヘルスケア' }
  if (!s) return null
  const xs = []
  for (let i = 0; i < nDays; i++) { const m = s.sleepByDay[dayKey(addDays(new Date(), -i))]; if (m) xs.push(m / 60) }
  return xs.length >= 3 ? { h: avg(xs), n: xs.length, src: 'LifeLog' } : null
}
export function healthAvg(health, metric, nDays = 14) {
  const xs = (health || []).filter(h => h.metric === metric && healthOk(h) && daysBetween(keyToDate(h.day), new Date()) < nDays).map(h => Number(h.value))
  return xs.length ? { v: avg(xs), n: xs.length } : null
}
export function weekList(n, end = new Date()) {
  const w0 = startOfWeek(end); return Array.from({ length: n }, (_, i) => dayKey(addDays(w0, -7 * (n - 1 - i))))
}

/* ================= 共通の文脈（各ページが使う） ================= */
export function wheelLatest(S) { const w = S.ld_wheel; return w.length ? w[w.length - 1] : null }

/* ================= デジタルツイン：6つの次元のスコア ================= */
export function twinScores({ S, sum: s, health, sim, learn, exercise }) {
  const map = S.profile.settings?.actionMap || {}
  const { perWeek, covered } = dimHoursPerWeek(s, map, 28)
  const wl = wheelLatest(S)?.scores || {} // 自己評価は −5〜+5。ほかの材料とそろえて 0〜1 にして平均する
  const out = []
  // 健康
  {
    const parts = []; const xs = []
    const sl = avgSleep(s, health)
    if (sl) { xs.push(clamp((sl.h - 5) / 2.5, 0, 1)); parts.push(`睡眠 平均${round(sl.h, 1)}h（${sl.src}）`) }
    const st = healthAvg(health, 'steps')
    if (st) { xs.push(clamp(st.v / 8000, 0, 1)); parts.push(`歩数 ${Math.round(st.v).toLocaleString()}歩/日`) }
    // 運動は LifeLog の「運動・健康」＋ Studyplus の運動の教材（重なりは1回）。Studyplus を読み込み中（exercise が null）のあいだは入れない
    if (exercise && exercise.days >= 7 && (exercise.h > 0 || perWeek.health != null)) { xs.push(clamp(exercise.h / 2.5, 0, 1)); parts.push(`運動 ${round(exercise.h, 1)}h/週${exercise.sp >= 0.05 ? '（Studyplus 込み）' : ''}`) }
    if (wl.health != null) { xs.push((wl.health + 5) / 10); parts.push(`自己評価 ${sgn(wl.health)}`) }
    out.push({ key: 'health', label: '健康', score: xs.length ? Math.round(avg(xs) * 100) : null, parts })
  }
  // 時間（自己投資）
  {
    const parts = []; const xs = []
    if (learn && learn.days >= 7) { const g = learn.h; xs.push(clamp(g / 10, 0, 1)); parts.push(`自己投資（学び）${round(g, 1)}h/週（目安10h）`) }
    if (covered >= 7 && perWeek.work) { const w = perWeek.work; xs.push(w > 55 ? 0.3 : w > 50 ? 0.6 : 1); parts.push(`仕事 ${round(w, 1)}h/週`) }
    out.push({ key: 'time', label: '時間の使い方', score: xs.length ? Math.round(avg(xs) * 100) : null, parts })
  }
  // 家族
  {
    const parts = []; const xs = []
    if (covered >= 7 && S.ld_people.length) { const f = perWeek.family || 0; xs.push(clamp(f / 14, 0, 1)); parts.push(`家族との時間 ${round(f, 1)}h/週`) }
    if (wl.family != null) { xs.push((wl.family + 5) / 10); parts.push(`自己評価 ${sgn(wl.family)}`) }
    out.push({ key: 'family', label: '家族', score: xs.length ? Math.round(avg(xs) * 100) : null, parts })
  }
  // お金
  {
    const parts = []; const xs = []
    if (sim?.mc) { xs.push(sim.mc.success); parts.push(`資産が尽きない確率 ${Math.round(sim.mc.success * 100)}%`) }
    const ef = emergencyMonths(S, sim)
    if (ef != null) { xs.push(clamp(ef / 6, 0, 1)); parts.push(`生活防衛資金 ${round(ef, 1)}ヶ月分`) }
    if (wl.money != null) { xs.push((wl.money + 5) / 10); parts.push(`自己評価 ${sgn(wl.money)}`) }
    out.push({ key: 'money', label: 'お金', score: xs.length ? Math.round(avg(xs) * 100) : null, parts })
  }
  // 成長
  {
    const parts = []; const xs = []
    const y = String(new Date().getFullYear())
    const books = S.ld_list_items.filter(i => i.list === 'book' && i.status === 'done' && (i.done_at || '').startsWith(y)).length
    const goal = Number(S.profile.settings?.bookGoal) || 24
    const yearPart = (daysBetween(new Date(new Date().getFullYear(), 0, 1), new Date()) + 1) / 365
    if (S.ld_list_items.some(i => i.list === 'book')) { xs.push(clamp(books / Math.max(1, goal * yearPart), 0, 1)); parts.push(`今年の読了 ${books}冊（目標${goal}冊）`) }
    const sk = S.ld_skills.filter(k => k.target_level > 0)
    if (sk.length) { xs.push(clamp(avg(sk.map(k => k.level / k.target_level)), 0, 1)); parts.push(`スキル到達度 ${Math.round(avg(sk.map(k => clamp(k.level / k.target_level, 0, 1))) * 100)}%`) }
    const gs = S.ld_goals.filter(g => g.status === 'active')
    if (gs.length) { xs.push(avg(gs.map(g => g.progress)) / 100); parts.push(`目標の進捗 平均${Math.round(avg(gs.map(g => g.progress)))}%`) }
    // 学び：続けているか（直近4週で学んだ日。週6日で満点）。時間の長さは「時間の使い方」で見ているので、ここでは日数を見る
    if (learn && learn.days >= 7) { xs.push(clamp(learn.active / (learn.days * 6 / 7), 0, 1)); parts.push(`学んだ日 ${learn.active}/${learn.days}日（直近4週）`) }
    // 学びのロードマップ：今年の先月までの予定のうち済んだ割合（見送りは除く）
    {
      const cur = `${y}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`
      const past = (S.ld_learn_entries || []).filter(e => e.kind !== 'note' && e.month >= `${y}-01-01` && e.month < cur && e.status !== 'skipped')
      if (past.length >= 3) { const r = past.filter(e => e.status === 'done').length / past.length; xs.push(r); parts.push(`学びの予定の実行 ${Math.round(r * 100)}%（今年）`) }
    }
    if (wl.growth != null) { xs.push((wl.growth + 5) / 10); parts.push(`自己評価 ${sgn(wl.growth)}`) }
    out.push({ key: 'growth', label: '成長', score: xs.length ? Math.round(avg(xs) * 100) : null, parts })
  }
  // 心・生きがい
  {
    const parts = []; const xs = []
    if (s) { const ws = weekList(4).map(w => s.habitRate(w)).filter(v => v != null); if (ws.length) { xs.push(avg(ws)); parts.push(`習慣の達成率 ${Math.round(avg(ws) * 100)}%（4週）`) } }
    if (wl.purpose != null) { xs.push((wl.purpose + 5) / 10); parts.push(`生きがい 自己評価 ${sgn(wl.purpose)}`) }
    if (wl.fun != null) { xs.push((wl.fun + 5) / 10); parts.push(`遊び 自己評価 ${sgn(wl.fun)}`) }
    out.push({ key: 'mind', label: '心・生きがい', score: xs.length ? Math.round(avg(xs) * 100) : null, parts })
  }
  return out
}

export function monthlyLiving(S, sim) {
  // キャッシュフロー計画の今年の支出（教育費・イベント除く）÷12
  const f = sim?.flows?.[0]
  if (f) return (f.expense) / 12
  return null
}
export function emergencyMonths(S, sim) {
  const { cash } = financialAssets(S.ld_accounts, S.ld_balances)
  const m = monthlyLiving(S, sim)
  if (!cash || !m) return null
  return cash / m
}

/* ================= ライフ・デューデリジェンス：自動で見つかる所見 =================
   sev: high（重要） / mid（注意） / low（参考） / good（強み） */
// 保険料の年額（円）。払込済み・一時払いは 0
export const insuranceYearly = x => (x.premium_freq === 'monthly' ? Number(x.premium || 0) * 12 : x.premium_freq === 'yearly' ? Number(x.premium || 0) : 0) * (x.paid_until && x.paid_until < todayKey() ? 0 : 1)
export function ddFindings({ S, sum: s, health, sim, learn }) {
  const F = []
  const add = (sev, area, title, evidence, hint) => F.push({ sev, area, title, evidence, hint })
  const p = S.profile
  const age = ageAt(p.birthday)
  const map = p.settings?.actionMap || {}
  const fa = financialAssets(S.ld_accounts, S.ld_balances)
  const lb = latestBalances(S.ld_accounts, S.ld_balances)

  // ---- お金 ----
  if (sim?.mc) {
    const pr = sim.mc.success
    if (pr < 0.6) add('high', 'お金', '資産が寿命より先に尽きる可能性が高い', `1,000通りの未来のうち ${Math.round((1 - pr) * 100)}% で資産がマイナスに（中央値で${sim.mc.failMedianAge ?? '—'}歳ごろ）`, '支出・退職年齢・運用の前提をシミュレーションで動かし、どこを変えると効くかを確かめる')
    else if (pr < 0.85) add('mid', 'お金', '老後資金にやや不安が残る', `資産が尽きない確率は ${Math.round(pr * 100)}%`, '下振れシナリオ（ストレステスト）で、どのリスクに一番弱いかを確認する')
    else add('good', 'お金', '老後資金の見通しは良好', `資産が尽きない確率は ${Math.round(pr * 100)}%`, '前提（生活費・利回り）が楽観的すぎないかだけ年1回見直す')
  }
  if (sim?.det?.negYears?.length) {
    const ys = sim.det.negYears
    add(ys.length >= 5 ? 'mid' : 'low', 'お金', '年間収支がマイナスになる年がある', `${ys[0]}年〜${ys[ys.length - 1]}年のうち ${ys.length}年（退職前）`, '教育費や大きな出費の山に向けて、前もって現預金を積み増しておく')
  }
  const ef = emergencyMonths(S, sim)
  if (ef != null) {
    if (ef < 3) add('high', 'お金', '生活防衛資金が少ない', `現預金は生活費の ${round(ef, 1)}ヶ月分`, '収入が途絶えても半年〜1年暮らせる現預金があると、他のリスクにも強くなる')
    else if (ef < 6) add('mid', 'お金', '生活防衛資金がやや少ない', `現預金は生活費の ${round(ef, 1)}ヶ月分`, '6ヶ月分を目安に')
  }
  // ---- 保険・保障 ----
  const pols = (S.ld_insurance_policies || []).filter(x => !x.archived)
  const kids = (S.ld_people || []).filter(x => x.relation === 'child')
  if (!pols.length) add('low', '保険・保障', '保険・保障が未登録', 'リスク・DD の「保険・保障」に契約がありません', '生命・医療・就業不能・火災・地震・賠償など、入っている保険を書いておくと、リスクとの対応や保障の過不足を点検できる')
  else {
    const soon = pols.filter(x => x.coverage_end && x.coverage_end >= todayKey() && daysBetween(new Date(), keyToDate(x.coverage_end)) <= 365)
    if (soon.length) add('mid', '保険・保障', '1年以内に保障が終わる保険がある', soon.map(x => `${x.name}（${x.coverage_end}まで）`).join('・'), '更新・乗り換え・不要かを、終わる前に決めておく')
    const yearly = pols.reduce((a, x) => a + insuranceYearly(x), 0)
    const inc = sim?.flows?.[0]?.income
    if (inc && yearly / 10000 / inc > 0.1) add('mid', '保険・保障', '保険料が収入に比べて多い', `年間の保険料 ${Math.round(yearly / 10000).toLocaleString()}万円（収入の ${Math.round(yearly / 10000 / inc * 100)}%）`, '保障が重なっていないか、貯蓄性の保険を他の手段と比べてみる')
    const death = pols.filter(x => x.death_benefit).reduce((a, x) => a + Number(x.death_benefit), 0)
    if (kids.length && !death) add('mid', '保険・保障', '子どもがいるのに死亡保障が登録されていない', `子ども ${kids.length}人・死亡保険金の合計 0円`, '遺族年金や団体信用生命保険（住宅ローン）でどこまで足りるかを確かめる')
    else if (death) add('good', '保険・保障', '死亡保障を把握している', `死亡保険金の合計 ${death.toLocaleString()}万円・${pols.length}件の保険`, '子どもの独立や住宅ローンの完済に合わせて、必要な額を見直す')
  }
  const uncovered = (S.ld_risks || []).filter(r => r.status !== 'done' && r.impact >= 4 && ['health', 'family', 'disaster'].includes(r.category) && !pols.some(x => (x.risk_ids || []).includes(r.id)))
  if (uncovered.length && pols.length) add('low', '保険・保障', '影響の大きいリスクに保険がつながっていない', uncovered.slice(0, 4).map(r => r.title).join('・') + (uncovered.length > 4 ? ` ほか${uncovered.length - 4}件` : ''), '保険で備えるリスクなら「保険・保障」でつなぐ。保険以外（貯蓄・対策）で備えるなら対策欄に書く')

  if (fa.total > 0 && fa.debt / fa.total > 0.6) add('mid', 'お金', '負債の比率が高い', `負債 ÷ 総資産 = ${Math.round(fa.debt / fa.total * 100)}%`, '金利上昇シナリオで返済額がどう変わるかを確認する')
  if (fa.total > 0) {
    const byKind = {}
    for (const a of S.ld_accounts) { const v = lb[a.id]?.amount; if (v == null || a.kind === 'loan' || a.kind === 'debt') continue; byKind[a.kind] = (byKind[a.kind] || 0) + Number(v) }
    const top = Object.entries(byKind).sort((a, b) => b[1] - a[1])[0]
    if (top && top[1] / fa.total > 0.7) add('low', 'お金', '資産が1つの種類に偏っている', `${KIND_LABEL[top[0]] || top[0]} が総資産の ${Math.round(top[1] / fa.total * 100)}%`, '偏りそのものが悪いわけではないが、その資産が下がったときの影響を把握しておく')
  }
  const lastAsOf = S.ld_balances.reduce((m, b) => (b.as_of > m ? b.as_of : m), '')
  if (lastAsOf && daysBetween(keyToDate(lastAsOf), new Date()) > 100) add('low', 'お金', 'バランスシートが古い', `最終記録 ${lastAsOf}`, '四半期に1回くらい残高を更新すると、推移が見えるようになる')
  // 収入の集中（キーパーソンリスク）
  const plan = sim?.plan
  if (plan && age != null) {
    const work = (plan.incomes || []).filter(i => i.type === 'work' && age >= i.from && age <= i.to)
    const tot = sum(work.map(i => i.amount)), self = sum(work.filter(i => i.who === 'self').map(i => i.amount))
    if (tot > 0 && self / tot >= 0.8 && S.ld_people.some(x => x.relation === 'child')) add('mid', '家族', '世帯収入が本人に集中している', `勤労収入の ${Math.round(self / tot * 100)}% が本人`, '本人が働けなくなったときの備え（就業不能・死亡時の保障、遺族年金の目安）を確認する')
  }
  // ---- 健康・時間（LifeLog / ヘルスケア） ----
  const sl = avgSleep(s, health)
  if (sl) {
    if (sl.h < 6) add('high', '健康', '睡眠が不足している', `直近の平均睡眠 ${round(sl.h, 1)}時間（${sl.src}・${sl.n}日）`, '睡眠不足は判断力・健康の両方に効く。就寝時刻を固定するところから')
    else if (sl.h < 6.5) add('mid', '健康', '睡眠がやや短い', `直近の平均睡眠 ${round(sl.h, 1)}時間（${sl.src}）`, '7時間前後を目安に')
    else add('good', '健康', '睡眠時間は確保できている', `直近の平均睡眠 ${round(sl.h, 1)}時間（${sl.src}）`, '')
  }
  const { perWeek, covered } = dimHoursPerWeek(s, map, 28)
  if (covered >= 7) {
    if (perWeek.work > 55) add('high', '仕事', '長時間労働が続いている', `仕事 平均${round(perWeek.work, 1)}時間/週（直近4週）`, '燃え尽きと健康のリスク。削れる会議・任せられる仕事を洗い出す')
    else if (perWeek.work > 48) add('mid', '仕事', '仕事の時間が長め', `仕事 平均${round(perWeek.work, 1)}時間/週`, '')
  }
  // 自己投資は「学び」と同じ数字（LifeLog ＋ Studyplus、重なりは1回）。Studyplus を読み込み中（learn が null）のあいだは判定しない
  if (learn && learn.days >= 7) {
    if (learn.h >= 7) add('good', '成長', '自己投資の時間がしっかり取れている', learnEvidence(learn), '')
    else if (learn.h < 2) add('low', '成長', '自己投資の時間が少ない', learnEvidence(learn), 'スキルの陳腐化リスク。週2〜3時間でも「刃を研ぐ」時間を')
  }
  if (s) {
    const ws = weekList(5).map(w => s.habitRate(w))
    const last = ws[ws.length - 1], prev = ws.slice(0, 4).filter(v => v != null)
    if (last != null && prev.length >= 2 && avg(prev) - last > 0.2) add('low', '習慣', '習慣の達成率が下がっている', `今週 ${Math.round(last * 100)}%（それまでの平均 ${Math.round(avg(prev) * 100)}%）`, '疲れのサインかもしれない。目標回数を一時的に下げるのも手')
    if (s.overdue.length >= 5) add('low', '仕事', '期限切れのタスクが溜まっている', `期限切れ ${s.overdue.length}件 / 未完了 ${s.open.length}件`, 'LifeLog で期限を見直すか、やらないと決める')
  }
  const steps = healthAvg(health, 'steps')
  if (steps && steps.v < 5000) add('mid', '健康', '歩数が少ない', `平均 ${Math.round(steps.v).toLocaleString()}歩/日（${steps.n}日）`, '')
  // ---- 家族・人 ----
  for (const x of S.ld_people.filter(x => x.relation === 'parent' && !birthdayIssue(x.birthday))) {
    const a = ageAt(x.birthday)
    if (a != null && a >= 75) add('mid', '家族', `${x.name}の介護・見守り`, `${x.name}は${a}歳`, '介護が始まったときの役割分担・費用・住まいを家族で話しておく')
  }
  // ---- 人生の輪（自己評価） ----
  const wl = wheelLatest(S)
  if (wl) {
    for (const [k, v] of Object.entries(wl.scores || {})) if (v <= -3) add('mid', '心', `「${WHEEL_LABEL[k] || k}」の満足度が低い`, `自己評価 ${sgn(v)}（${wl.day}）`, '小さく1つ、今週できることを目標に')
    if (daysBetween(keyToDate(wl.day), new Date()) > 120) add('low', '心', 'ライフバランスの自己評価が古い', `最終記録 ${wl.day}`, '季節に1回くらい付け直すと変化が見える')
  }
  // ---- リスク台帳 ----
  const hot = S.ld_risks.filter(r => r.status !== 'done' && r.likelihood * r.impact >= 15)
  if (hot.length) add('high', 'リスク台帳', '影響の大きい未対応リスクがある', hot.map(r => r.title).join('、'), '対策と早期警戒指標を決めておく')
  const unreviewed = S.ld_risks.filter(r => r.review_date && r.review_date < todayKey() && r.status !== 'done')
  if (unreviewed.length) add('low', 'リスク台帳', '見直し日を過ぎたリスク', unreviewed.map(r => r.title).join('、'), '')
  // ---- やりたいこと ----
  if (age != null) {
    const late = S.ld_list_items.filter(i => i.list === 'bucket' && i.status !== 'done' && i.status !== 'dropped' && i.target_date && i.target_date < todayKey())
    if (late.length) add('low', '夢', '目標時期を過ぎた「やりたいこと」', late.map(i => i.title).slice(0, 4).join('、') + (late.length > 4 ? ` ほか${late.length - 4}件` : ''), '時期を決め直すか、今年の予定に入れる')
  }
  const ord = { high: 0, mid: 1, low: 2, good: 3 }
  return F.sort((a, b) => ord[a.sev] - ord[b.sev])
}
export const SEV = { high: { label: '重要', icon: '▲' }, mid: { label: '注意', icon: '●' }, low: { label: '参考', icon: '○' }, good: { label: '強み', icon: '✓' } }
export const KIND_LABEL = { cash: '現金・預金', invest: '投資（株式・投信など）', pension: '年金資産（確定拠出年金 DC）', realestate: '自宅', insurance: '保険（解約返戻金）', other: 'その他の資産', loan: '住宅ローン', debt: 'その他の負債' }
export const WHEEL = [
  { key: 'health', label: '健康' }, { key: 'work', label: '仕事・キャリア' }, { key: 'money', label: 'お金' }, { key: 'family', label: '家族' },
  { key: 'people', label: '人間関係' }, { key: 'growth', label: '学び・成長' }, { key: 'fun', label: '遊び・趣味' }, { key: 'purpose', label: '生きがい' },
]
export const WHEEL_LABEL = Object.fromEntries(WHEEL.map(w => [w.key, w.label]))

// 総合評価（DD のレーティング風）
export function overallRating(F) {
  const h = F.filter(f => f.sev === 'high').length, m = F.filter(f => f.sev === 'mid').length
  if (h >= 3) return { grade: 'C', label: '要対応の論点が複数' }
  if (h >= 1) return { grade: 'B', label: '重要な論点あり' }
  if (m >= 3) return { grade: 'B+', label: '注意点がいくつか' }
  if (m >= 1) return { grade: 'A-', label: '概ね健全' }
  return { grade: 'A', label: '健全' }
}
