// お知らせ：ボードが増えても見落とさないように、3つの種類で知らせる
//   更新あり … 前にそのボードを見たあとで、自動の取り込みや別の端末から入ったデータ
//   更新漏れ … 毎日・毎月の記録が止まっている、期限を過ぎたもの
//   もうすぐ … 近い予定・誕生日・試験・期限・保険の満了など
// 「見た」記録と「閉じた」記録はこの端末に保存する。種類ごとのオン・オフは設定（プロフィール）に保存して、どの端末でも同じにする
import { html, useState, useEffect, useRef, todayKey, keyToDate, daysBetween, dayKey, addDays, fmtDate, cls, hashStr, WD } from './lib.js'
import { useStore, useLifelog, ensureFin, api, net } from './store.js'
import { useStudyplusWindow } from './studyplus.js'
import { autoMilestones } from './sim.js'
import { tripEvents } from './derived.js'
import { healthOk } from './analysis.js'
import { go } from './ui.js'
import { SOURCE, staleNotice, lastDayOf } from './sources.js'

// どのテーブルが、どのボードのデータか（「更新あり」の印をつける先）
const TABLE_PAGE = {
  ld_events: 'years', ld_trips: 'travel', ld_career: 'career', ld_skills: 'career', ld_career_items: 'career',
  ld_list_items: 'vision', ld_goals: 'vision', ld_wheel: 'vision', ld_quotes: 'words',
  ld_risks: 'risk', ld_insurance_policies: 'risk', ld_world_events: 'world',
  ld_accounts: 'money', ld_balances: 'money', ld_cf_plans: 'money', ld_fin_transactions: 'money', ld_asset_months: 'money',
  ld_learn_subjects: 'learn', ld_learn_entries: 'learn', ld_learn_memos: 'learn', ld_learn_items: 'learn', ld_learn_logs: 'learn',
  ld_screen_time_weeks: 'digital', ld_mobile_data_months: 'digital',
  ld_contacts: 'network', ld_contact_touches: 'network',
}
// 世の中の予定は毎朝すべての行の updated_at が新しくなるので、新しく増えた行（created_at）だけを数える
const CREATED_ONLY = new Set(['ld_world_events'])

// 種類（設定でオン・オフできる単位）
export const RULES = [
  ['new', '更新あり', '前に見たあとで、自動の取り込み・別の端末から入ったデータ'],
  ...['balances', 'health', 'studyplus', 'lifelog', 'world', 'kakei'].map(id => {
    const x = SOURCE[id]
    return [id, x.label, x.monthly ? '前の月の末日の記録が、月の2日になってもない' : `データが${x.stale}日以上届いていない（${x.when}）`]
  }),
  ['wheel', 'ライフバランス', '自己評価が30日以上前のまま'],
  ['learnplan', '学びの予定', '今月の予定がまだ空'],
  ['screentime', 'スクリーンタイム', '週1回の手入力が先週の分まで入っていない'],
  ['mobiledata', 'モバイル通信量', '先月の通信量がまだ入っていない'],
  ['overdue', '期限切れ', '期限を過ぎた目標・行動計画・やりたいこと、見直し日を過ぎたリスク'],
  ['events', '近い予定', '7日以内の予定・旅・節目'],
  ['birthdays', '誕生日', '7日以内の家族・大切な人の誕生日'],
  ['deadlines', '近い期限', '試験・目標・行動計画・リスクの見直しが近い'],
  ['insurance', '保険', '払込や保障が60日以内に終わる'],
]
export const KINDS = { stale: { label: '更新漏れ', icon: '!' }, new: { label: '更新あり', icon: '●' }, info: { label: 'もうすぐ', icon: '◷' } }

// ボードの名前は main.js のメニュー（PAGES）から入れる。ボードの名前や構成を変えても、ここを直さずに済むように
const PAGE_LABEL = {}
export function setPageLabels(pages) { for (const p of pages) PAGE_LABEL[p.id] = p.label }
// 1つのテーブルを、行によって別のボードに分けるもの（本は 学び・本棚、やりたいことは 夢・目標）
const ROUTE = { ld_list_items: r => (r.list === 'book' ? 'books' : 'vision') }
const GROUP = { books: { page: 'learn', label: '本棚', go: ['learn', 'books'], what: '本' } }

/* ---------- この端末に保存する記録（ログインしている人ごと） ---------- */
const keyOf = (uid, k) => `ld:notify.${k}:${uid || 'none'}`
const readJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
const writeJ = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }
const subs = new Set()
const ping = () => subs.forEach(f => f(x => x + 1))
function useTick() { const [, set] = useState(0); useEffect(() => { subs.add(set); return () => subs.delete(set) }, []) }

// 「見た」時刻：ボードを開いたとき・離れたときに、いまの時刻にする。はじめて使う端末では、使い始めた時刻から数える
function seenOf(uid) {
  const k = keyOf(uid, 'seen'), v = readJ(k, null)
  if (v) return v
  const fresh = { _start: new Date().toISOString() }; writeJ(k, fresh); return fresh
}
export function markSeen(uid, pages) {
  const k = keyOf(uid, 'seen'), v = seenOf(uid), now = new Date().toISOString()
  for (const p of pages) if (p) v[p] = now
  writeJ(k, v); ping()
}
// 閉じたお知らせ：更新漏れは1日後にまた出す。もうすぐ は、その予定のあいだは出さない
const SNOOZE_DAYS = 1
function dismissedOf(uid) {
  const v = readJ(keyOf(uid, 'dismissed'), {}), now = Date.now(), out = {}
  for (let [k, until] of Object.entries(v)) {
    // 前は更新漏れを3日後にまた出していた。そのときに閉じたものも、閉じてから1日で出るように直す
    if (k.startsWith('stale:') && until > now + SNOOZE_DAYS * 864e5) until -= (3 - SNOOZE_DAYS) * 864e5
    if (until > now) out[k] = until
  }
  return out
}
export function dismiss(uid, n) {
  stamp(uid, [n])
  if (n.kind === 'new') return markSeen(uid, [n.page])
  const v = dismissedOf(uid)
  v[n.key] = n.kind === 'stale' ? Date.now() + SNOOZE_DAYS * 864e5 : Date.now() + 400 * 864e5
  writeJ(keyOf(uid, 'dismissed'), v); ping()
}
export function dismissAll(uid, list) {
  stamp(uid, list)
  const v = dismissedOf(uid), pages = []
  for (const n of list) { if (n.kind === 'new') pages.push(n.page); else v[n.key] = n.kind === 'stale' ? Date.now() + SNOOZE_DAYS * 864e5 : Date.now() + 400 * 864e5 }
  writeJ(keyOf(uid, 'dismissed'), v); markSeen(uid, pages)
}

// 既読の記録：一覧に出ていたお知らせを覚えておき、消えたもの（✕・すべて既読・ボードを開いた・解消した）を5日間「既読」として見せる
export const READ_DAYS = 5
const histKey = n => (n.kind === 'new' ? `${n.key}:${n.at || ''}` : n.key)
function logOf(uid) {
  const v = readJ(keyOf(uid, 'log'), {}), min = Date.now() - READ_DAYS * 864e5, out = {}
  for (const [k, x] of Object.entries(v)) if (x?.t > min) out[k] = x
  return out
}
// いま出ているお知らせを記録する（同じものは1分に1回だけ書き直す）
function remember(uid, list) {
  const v = logOf(uid), now = Date.now()
  let changed = false
  for (const n of list) {
    const k = histKey(n), x = v[k]
    if (x && now - x.t < 6e4 && x.n.title === n.title) continue
    v[k] = { t: now, n: { kind: n.kind, page: n.page, key: n.key, title: n.title, text: n.text || '', at: n.at || '', go: n.go } }
    changed = true
  }
  if (changed) writeJ(keyOf(uid, 'log'), v)
}
// 既読：記録にあって、いま一覧に出ていないもの。読んだ時刻（＝最後に一覧に出ていた時刻）の新しい順
function readOf(uid, list) {
  const now = new Set(list.map(histKey))
  return Object.entries(logOf(uid)).filter(([k]) => !now.has(k)).map(([, x]) => ({ ...x.n, title: x.n.title.replace(/^undefined/, PAGE_LABEL[x.n.page] || 'ボード'), readAt: x.t })).sort((a, b) => b.readAt - a.readAt)
}
// 消したときは、その時刻を既読の時刻にする
function stamp(uid, list) {
  const v = logOf(uid), now = Date.now()
  for (const n of list) { const k = histKey(n); if (v[k]) v[k].t = now }
  writeJ(keyOf(uid, 'log'), v)
}

const ts = r => r?.updated_at && r.updated_at > (r.created_at || '') ? r.updated_at : r?.created_at || ''
const ago = k => daysBetween(keyToDate(k), new Date())
const maxBy = (rows, f) => { let m = ''; for (const r of rows) { const x = f(r); if (x && x > m) m = x } return m }
const inDays = k => daysBetween(new Date(), keyToDate(k))
const md = k => fmtDate(k, false)
// お知らせの時刻：更新ありは届いた時刻（1時間以内は「◯分前」、今日・昨日はそう書く）、更新漏れはいつから、もうすぐはその日
export function noticeTime(n, now = new Date()) {
  if (!n.at) return null
  if (n.at.length > 10) {
    const d = new Date(n.at), min = Math.floor((now - d) / 6e4)
    if (isNaN(d)) return null
    const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
    const dd = daysBetween(d, now)
    const label = min < 1 ? 'たった今' : min < 60 ? `${min}分前` : dd === 0 ? `今日 ${hm}` : dd === 1 ? `昨日 ${hm}` : `${d.getFullYear() !== now.getFullYear() ? d.getFullYear() + '/' : ''}${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]}) ${hm}`
    return { label, title: `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${hm}` }
  }
  const d = keyToDate(n.at), day = `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`
  const full = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`
  if (n.kind === 'stale') { const ago = daysBetween(d, now); return { label: ago <= 0 ? '今日から' : `${day}から・${ago}日`, title: `${full}から` } }
  return { label: day, title: full }
}
const leftText = d => (d === 0 ? '今日' : d === 1 ? '明日' : `あと${d}日`)

/* ---------- お知らせを組み立てる ---------- */
// loadedAt より後に変わった行は、この端末でいま自分が編集したものなので数えない
export function buildNotices({ s, ll, health, sp, seen, loadedAt, page }) {
  const out = []
  const today = todayKey(), off = new Set(s.profile.settings?.notifyOff || [])
  const add = n => { if (!off.has(n.rule)) out.push(n) }
  const start = seen._start || ''

  /* 更新あり */
  const fresh = {}, freshAt = {}
  for (const [t, base] of Object.entries(TABLE_PAGE)) {
    const f = CREATED_ONLY.has(t) ? r => r.created_at || '' : ts
    const by = {}
    for (const r of s[t] || []) {
      const g = ROUTE[t] ? ROUTE[t](r) : base, pg = GROUP[g]?.page || g
      if (pg === page) continue
      const x = f(r)
      if (x > (seen[pg] || start) && x < loadedAt) (by[g] ||= []).push(r)
    }
    for (const [g, rows] of Object.entries(by)) { (fresh[g] ||= []).push([t, rows.length]); const m = maxBy(rows, f); if (m > (freshAt[g] || '')) freshAt[g] = m }
  }
  const newText = { ld_world_events: '新しい予定', ld_balances: '残高の記録', ld_fin_transactions: '家計の明細', ld_learn_entries: '学びのマス', ld_events: '出来事', ld_trips: '旅の記録', ld_career_items: 'キャリアの記録', ld_quotes: '言葉・心得', ld_risks: 'リスク', ld_goals: '目標', ld_insurance_policies: '保険', ld_screen_time_weeks: 'スクリーンタイム', ld_mobile_data_months: '通信量', ld_contacts: '人脈', ld_contact_touches: '人とのやりとり', ld_list_items: 'やりたいこと', ld_wheel: 'ライフバランス', ld_learn_subjects: '学びのテーマ', ld_learn_memos: '学びのメモ', ld_learn_items: '講座・番組', ld_learn_logs: '学びの手入力', ld_accounts: '口座', ld_cf_plans: 'CFの計画', ld_asset_months: '資産の記録', ld_career: '職歴', ld_skills: 'スキル' }
  for (const [g, list] of Object.entries(fresh)) {
    const G = GROUP[g], pg = G?.page || g
    const total = list.reduce((a, [, n]) => a + n, 0)
    const what = list.map(([t, n]) => `${(G?.what) || newText[t] || '記録'} ${n}件`).join('・')
    add({ kind: 'new', rule: 'new', page: pg, key: `new:${g}`, title: `${G?.label || PAGE_LABEL[pg] || 'ボード'}が更新されました`, text: what, count: total, at: freshAt[g], go: G?.go || [pg] })
  }
  // Studyplus とヘルスケアは取り込まれた時刻で数える
  if (page !== 'learn' && sp?.recs) {
    const since = seen.learn || start
    const got = sp.recs.filter(r => r.imported_at && r.imported_at > since), days = new Set(got.map(r => r.date))
    if (days.size) add({ at: maxBy(got, r => r.imported_at), kind: 'new', rule: 'new', page: 'learn', key: 'new:learn:sp', title: 'Studyplus の記録が取り込まれました', text: `${days.size}日分`, count: days.size, go: ['learn'] })
  }
  if (page !== 'health' && health?.length) {
    const since = seen.health || start
    const got = health.filter(h => h.updated_at && h.updated_at > since && h.updated_at < loadedAt), days = new Set(got.map(h => h.day))
    if (days.size) add({ at: maxBy(got, h => h.updated_at), kind: 'new', rule: 'new', page: 'health', key: 'new:health', title: 'ヘルスケアのデータが届きました', text: `${days.size}日分（${[...days].sort().slice(-1).map(md)}まで）`, count: days.size, go: ['health'] })
  }

  /* 更新漏れ（取り込み元の一覧 sources.js から。一度も使っていないもの・まだ読み込んでいないものは知らせない） */
  const ym = today.slice(0, 7)
  const lastOf = {
    balances: s.ld_accounts.length ? maxBy(s.ld_balances, b => b.as_of) : '',
    health: health?.length ? maxBy(health.filter(healthOk), h => h.day) : '',
    studyplus: sp?.recs?.length ? maxBy(sp.recs, r => r.date) : '',
    lifelog: ll?.logs?.length ? maxBy(ll.logs, l => l.started_at) : '',
    world: maxBy(s.ld_world_events.filter(SOURCE.world.keep), ts),
    kakei: s.finReady ? maxBy(s.ld_fin_transactions, x => x.date) : '',
  }
  for (const [id, v] of Object.entries(lastOf)) {
    const n = v && staleNotice(SOURCE[id], lastDayOf(SOURCE[id], v), today)
    if (n) add(n)
  }
  if (s.ld_wheel.length) {
    const last = maxBy(s.ld_wheel, w => w.day)
    if (last && ago(last) >= 30) add({ kind: 'stale', rule: 'wheel', page: 'vision', key: `stale:wheel:${last}`, at: dayKey(addDays(keyToDate(last), 30)), title: 'ライフバランスの自己評価が古くなっています', text: `最後は${fmtDate(last)}（${ago(last)}日前）。月に1回つけると変化が見えます`, go: ['vision', 'wheel'] })
  }
  if (s.ld_learn_subjects.length && s.ld_learn_entries.length) {
    const has = s.ld_learn_entries.some(e => (e.month || '').slice(0, 7) === ym)
    if (!has) add({ kind: 'stale', rule: 'learnplan', page: 'learn', key: `stale:learnplan:${ym}`, at: `${ym}-01`, title: `${Number(ym.slice(5))}月の学びの予定がまだ空です`, text: 'ロードマップに今月やることを入れておきましょう', go: ['learn'] })
  }
  // スクリーンタイム（週1回の手入力）：前に入れた週の次の週が終わって1週間たっても入っていない（日曜はじまりなら日曜、月曜はじまりなら月曜に知らせる）
  if (s.ld_screen_time_weeks?.length) {
    const last = maxBy(s.ld_screen_time_weeks, r => r.week_start)
    const n = last ? Math.floor((ago(last) - 7) / 7) : 0
    if (n >= 1) add({ kind: 'stale', rule: 'screentime', page: 'digital', key: `stale:screentime:${last}`, at: dayKey(addDays(keyToDate(last), 14)), title: n === 1 ? 'スクリーンタイムの先週の分がまだです' : `スクリーンタイムが${n}週分入っていません`, text: `${md(dayKey(addDays(keyToDate(last), 7)))}からの週がまだです。設定 → スクリーンタイム の「週」の画面を見て入れましょう`, go: ['digital', 'phone'] })
  }
  // モバイル通信量（月1回の手入力）：先月の分がまだ
  if (s.ld_mobile_data_months?.length) {
    const last = maxBy(s.ld_mobile_data_months, r => r.month).slice(0, 7)
    const pm = dayKey(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 2, 1)).slice(0, 7)
    if (last && last < pm) add({ kind: 'stale', rule: 'mobiledata', page: 'digital', key: `stale:mobiledata:${pm}`, at: `${ym}-01`, title: `${Number(pm.slice(5))}月の通信量がまだです`, text: `携帯会社のアプリ（マイページ）で先月のデータ利用量を見て入れましょう（最後の記録：${Number(last.slice(0, 4))}年${Number(last.slice(5))}月）`, go: ['digital', 'phone'] })
  }
  const overdue = [
    [s.ld_goals.filter(g => g.status === 'active' && g.target_date && g.target_date < today), '目標', 'vision', 'goals'],
    [(s.ld_career_items || []).filter(a => a.kind === 'action' && a.data?.status !== 'done' && a.data?.due && a.data.due < today), 'キャリアの行動計画', 'career', 'plan'],
    [s.ld_list_items.filter(x => (x.status === 'todo' || x.status === 'doing') && x.target_date && x.target_date < today), 'やりたいこと・リスト', 'vision', 'bucket'],
    [s.ld_risks.filter(r => (r.status === 'open' || r.status === 'mitigating') && r.review_date && r.review_date < today), 'リスク（見直し日）', 'risk', 'register'],
  ]
  for (const [rows, label, pg, sub] of overdue) {
    if (!rows.length) continue
    const due = rows.map(r => r.target_date || r.data?.due || r.review_date).filter(Boolean).sort()[0]
    const names = rows.slice(0, 3).map(r => r.title || r.name || '').filter(Boolean).join('、')
    add({ kind: 'stale', rule: 'overdue', page: pg, key: `stale:overdue:${pg}:${sub}:${hashStr(rows.map(r => r.id).sort().join(','))}`, at: due && dayKey(addDays(keyToDate(due), 1)), title: `期限を過ぎた${label}が${rows.length}件`, text: `${names}${rows.length > 3 ? ' ほか' : ''}。終わったもの・延ばすものを記録しましょう`, go: [pg, sub] })
  }

  /* もうすぐ */
  const soon = (k, n) => k && k >= today && inDays(k) <= n
  const evs = [...s.ld_events, ...autoMilestones(s.profile, s.ld_people), ...tripEvents(s.ld_trips).filter(e => e.trip.status === 'plan')]
  for (const e of evs) if (soon(e.date, 7)) add({ kind: 'info', rule: 'events', page: 'years', key: `info:event:${e.id}:${e.date}`, title: `${leftText(inDays(e.date))}：${e.title}`, at: e.date, days: inDays(e.date), go: ['years', 'countdown'] })
  for (const p of [{ id: 'me', name: 'あなた', birthday: s.profile.birthday }, ...s.ld_people]) {
    if (!p.birthday) continue
    const y = Number(today.slice(0, 4)), b = p.birthday.slice(5)
    const next = `${y}-${b}` >= today ? `${y}-${b}` : `${y + 1}-${b}`
    const age = Number(next.slice(0, 4)) - Number(p.birthday.slice(0, 4))
    if (age > 0 && soon(next, 7)) add({ kind: 'info', rule: 'birthdays', page: 'years', key: `info:bday:${p.id}:${next}`, title: `${leftText(inDays(next))}：${p.name}の誕生日（${age}歳）`, at: next, days: inDays(next), go: ['years'] })
  }
  for (const e of s.ld_learn_entries) {
    const k = e.day || null
    if (e.kind === 'exam' && e.status === 'planned' && soon(k, 30)) add({ kind: 'info', rule: 'deadlines', page: 'learn', key: `info:exam:${e.id}:${k}`, title: `${leftText(inDays(k))}：試験「${e.title || '試験'}」`, at: k, days: inDays(k), go: ['learn'] })
  }
  for (const g of s.ld_goals) if (g.status === 'active' && soon(g.target_date, 14)) add({ kind: 'info', rule: 'deadlines', page: 'vision', key: `info:goal:${g.id}:${g.target_date}`, title: `目標の期限まで${leftText(inDays(g.target_date))}：${g.title}`, at: g.target_date, days: inDays(g.target_date), go: ['vision', 'goals'] })
  for (const a of s.ld_career_items || []) if (a.kind === 'action' && a.data?.status !== 'done' && soon(a.data?.due, 7)) add({ kind: 'info', rule: 'deadlines', page: 'career', key: `info:act:${a.id}:${a.data.due}`, title: `行動計画の期限まで${leftText(inDays(a.data.due))}：${a.title}`, at: a.data.due, days: inDays(a.data.due), go: ['career', 'plan'] })
  for (const r of s.ld_risks) if ((r.status === 'open' || r.status === 'mitigating') && soon(r.review_date, 7)) add({ kind: 'info', rule: 'deadlines', page: 'risk', key: `info:risk:${r.id}:${r.review_date}`, title: `リスクの見直し日まで${leftText(inDays(r.review_date))}：${r.title}`, at: r.review_date, days: inDays(r.review_date), go: ['risk', 'register'] })
  for (const x of s.ld_insurance_policies || []) {
    if (x.archived) continue
    for (const [k, what] of [[x.paid_until, '払込'], [x.coverage_end, '保障']]) if (soon(k, 60)) add({ kind: 'info', rule: 'insurance', page: 'risk', key: `info:ins:${x.id}:${what}:${k}`, title: `保険「${x.name}」の${what}が${md(k)}で終わります`, text: `${leftText(inDays(k))}。更新・見直しが要るか確かめましょう`, at: k, days: inDays(k), go: ['risk', 'ins'] })
  }

  const order = { stale: 0, new: 1, info: 2 }
  // 更新ありは届いた時刻の新しい順、もうすぐは近い順
  const t = n => { const x = n.at ? Date.parse(n.at.length > 10 ? n.at : n.at + 'T00:00:00') : NaN; return isNaN(x) ? 0 : x }
  return out.sort((a, b) => order[a.kind] - order[b.kind] || (a.kind === 'new' ? t(b) - t(a) : (a.days ?? 0) - (b.days ?? 0)))
}

/* ---------- 画面全体で使うフック ---------- */
export function useNotices(page) {
  const s = useStore()
  useTick()
  const ll0 = useLifelog()
  const sp = useStudyplusWindow()
  // 前回の内容を先に出しているあいだは数えない（古い内容で「更新漏れ」と出たり、既読に残ったりしないように）
  const fresh = s.fresh || net.offline
  const ll = s.lifelogFresh || net.offline || ll0?.error ? ll0 : null
  const uid = s.backend?.userId
  // データを読み込んだ時刻（これより後に変わった行は、この端末での自分の編集）
  const loaded = useRef({ b: null, at: '' })
  if (s.ready && fresh && loaded.current.b !== s.backend) loaded.current = { b: s.backend, at: new Date().toISOString() }
  // ボードを開いたとき・離れたときに「見た」にする
  const prev = useRef(null)
  useEffect(() => { if (!uid) return; markSeen(uid, [prev.current, page]); prev.current = page }, [page, uid])
  useEffect(() => { if (!uid) return; const f = () => markSeen(uid, [prev.current]); addEventListener('pagehide', f); return () => removeEventListener('pagehide', f) }, [uid])
  const ready = s.ready && fresh && uid
  const seen = ready ? seenOf(uid) : null, dis = ready ? dismissedOf(uid) : {}
  const all = ready ? buildNotices({ s, ll, health: ll ? s.health : null, sp, seen, loadedAt: loaded.current.at, page }) : []
  const list = all.filter(n => !dis[n.key])
  const sig = list.map(n => histKey(n) + n.title).join('|')
  useEffect(() => { if (ready) remember(uid, list) }, [sig, ready])
  if (!ready) return { list: [], all: [], read: [], uid }
  return { list, all, read: readOf(uid, list), uid }
}

// 既読にした時刻
function readText(t) {
  const d = new Date(t), now = new Date(), dd = daysBetween(d, now)
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  return `既読 ${dd === 0 ? `今日 ${hm}` : dd === 1 ? `昨日 ${hm}` : `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]}) ${hm}`}`
}

/* ---------- ベルとお知らせの一覧 ---------- */
// onClick がなければ、ボタンの中に置く飾り（スマホの下のタブ）として span で描く
export function Bell({ n, onClick, warn }) {
  const inner = html`<svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" /></svg>
    ${n > 0 && html`<b>${n > 99 ? '99+' : n}</b>`}`
  const c = cls('bell', n && 'has', warn && 'warn')
  if (!onClick) return html`<span class=${c} aria-hidden="true">${inner}</span>`
  return html`<button class=${c} onClick=${onClick} aria-label=${`お知らせ${n ? ` ${n}件` : ''}`} title="お知らせ">${inner}</button>`
}

export function NoticePanel({ list, read = [], uid, onClose }) {
  const s = useStore()
  const [setup, setSetup] = useState(false)
  const [showRead, setShowRead] = useState(false)
  // 家計の明細は重いので、一覧を開いたときにだけ読む
  useEffect(() => { ensureFin() }, [])
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [])
  const off = new Set(s.profile.settings?.notifyOff || [])
  const toggle = id => api.setting('notifyOff', off.has(id) ? [...off].filter(x => x !== id) : [...off, id])
  const groups = ['stale', 'new', 'info'].map(k => [k, list.filter(n => n.kind === k)]).filter(([, l]) => l.length)
  const open = n => { onClose(); go(...n.go) }
  const item = (n, extra) => html`<button class="ntf-i" onClick=${() => open(n)}><b>${n.title}</b>${n.text && html`<small>${n.text}</small>`}<span class="ntf-m"><em>${PAGE_LABEL[n.page] || 'ボードを開く'} ›</em>${(t => t && html`<time datetime=${n.at} title=${t.title}>${t.label}</time>`)(noticeTime(n))}</span>${extra && html`<span class="ntf-ra">${extra}</span>`}</button>`
  return html`<div class="ntf-ov" onMouseDown=${e => { if (e.target === e.currentTarget) onClose() }}>
    <section class="ntf" role="dialog" aria-label="お知らせ">
      <header class="ntf-h"><h3>${setup ? 'お知らせの設定' : 'お知らせ'}</h3>
        ${!setup && list.length > 0 && html`<button class="link small" onClick=${() => dismissAll(uid, list)}>すべて既読</button>`}
        <button class="icon-btn" onClick=${() => setSetup(!setup)} title=${setup ? '一覧に戻る' : 'お知らせの設定'} aria-label=${setup ? '一覧に戻る' : 'お知らせの設定'}>${setup ? '←' : '⚙'}</button>
        <button class="icon-btn" onClick=${onClose} aria-label="閉じる">✕</button></header>
      <div class="ntf-b">
        ${setup ? html`<p class="hint">知らせてほしい種類を選びます（どの端末でも同じ設定になります）。</p>
          <ul class="ntf-set">${RULES.map(([id, label, text]) => html`<li><label><input type="checkbox" checked=${!off.has(id)} onChange=${() => toggle(id)} /><span><b>${label}</b><small class="muted">${text}</small></span></label></li>`)}</ul>`
        : !groups.length ? html`<div class="ntf-empty"><div>✓</div><b>お知らせはありません</b><p class="muted small">記録はそろっています。</p></div>`
        : groups.map(([k, l]) => html`<div class="ntf-g">
            <div class=${'ntf-gh k-' + k}><i>${KINDS[k].icon}</i>${KINDS[k].label}<span>${l.length}</span></div>
            <ul>${l.map(n => html`<li class=${'k-' + n.kind}>
              ${item(n)}
              <button class="icon-btn ntf-x" onClick=${() => dismiss(uid, n)} title=${n.kind === 'new' ? '既読にする' : n.kind === 'stale' ? `${SNOOZE_DAYS}日後にまた知らせる` : 'このお知らせを消す'} aria-label="閉じる">✕</button>
            </li>`)}</ul></div>`)}
        ${!setup && read.length > 0 && html`<div class="ntf-g ntf-read">
            <button class="ntf-gh k-read" onClick=${() => setShowRead(!showRead)} aria-expanded=${showRead}><i>✓</i>既読（${READ_DAYS}日間）<span>${read.length}</span><small>${showRead ? '閉じる' : '見る'}</small></button>
            ${showRead && html`<ul>${read.map(n => html`<li class=${'read k-' + n.kind}>${item(n, readText(n.readAt))}</li>`)}</ul>`}</div>`}
      </div>
      ${!setup && html`<footer class="ntf-f muted small">${groups.length > 0 && `✕ で閉じると、更新漏れは${SNOOZE_DAYS}日後にまた知らせます。`}<button class="link small" onClick=${() => { onClose(); go('settings', 'sources') }}>取り込み元の状態（データ連携）›</button></footer>`}
    </section>
  </div>`
}

// ボードごとの印（サイドバー・その他のメニュー）。更新漏れがあれば注意の色、更新ありなら点
export function pageMarks(list) {
  const m = {}
  for (const n of list) { if (n.kind === 'info') continue; const x = (m[n.page] ||= { n: 0, warn: false }); x.n++; if (n.kind === 'stale') x.warn = true }
  return m
}
