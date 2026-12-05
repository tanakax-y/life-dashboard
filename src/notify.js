// お知らせ：ボードが増えても見落とさないように、3つの種類で知らせる
//   更新あり … 前にそのボードを見たあとで、自動の取り込みや別の端末から入ったデータ
//   更新漏れ … 毎日・毎月の記録が止まっている、期限を過ぎたもの
//   もうすぐ … 近い予定・誕生日・試験・期限・保険の満了など
// 「見た」記録と「閉じた」記録はこの端末に保存する。種類ごとのオン・オフは設定（プロフィール）に保存して、どの端末でも同じにする
import { html, useState, useEffect, useRef, todayKey, keyToDate, daysBetween, dayKey, addDays, fmtDate, cls, hashStr } from './lib.js'
import { useStore, useLifelog, ensureFin, api } from './store.js'
import { useStudyplusWindow } from './studyplus.js'
import { autoMilestones } from './sim.js'
import { tripEvents } from './derived.js'
import { healthOk } from './analysis.js'
import { go } from './ui.js'

// どのテーブルが、どのボードのデータか（「更新あり」の印をつける先）
const TABLE_PAGE = {
  ld_events: 'future', ld_trips: 'past', ld_career: 'career', ld_skills: 'career', ld_career_items: 'career',
  ld_list_items: 'vision', ld_goals: 'vision', ld_wheel: 'vision', ld_quotes: 'library',
  ld_risks: 'risk', ld_insurance_policies: 'risk', ld_world_events: 'world',
  ld_accounts: 'money', ld_balances: 'money', ld_cf_plans: 'money', ld_fin_transactions: 'money', ld_asset_months: 'money',
  ld_learn_subjects: 'learn', ld_learn_entries: 'learn', ld_learn_memos: 'learn',
  ld_screen_time_weeks: 'log', ld_mobile_data_months: 'log',
}
// 世の中の予定は毎朝すべての行の updated_at が新しくなるので、新しく増えた行（created_at）だけを数える
const CREATED_ONLY = new Set(['ld_world_events'])

// 種類（設定でオン・オフできる単位）
export const RULES = [
  ['new', '更新あり', '前に見たあとで、自動の取り込み・別の端末から入ったデータ'],
  ['balances', '月初の残高', '今月の残高（Moneytree）がまだ記録されていない'],
  ['health', 'ヘルスケア', 'iPhone からの送信が3日以上止まっている'],
  ['studyplus', 'Studyplus', '学習の記録が4日以上ない'],
  ['lifelog', 'LifeLog', '時間の記録が2日以上ない'],
  ['world', '世の中の予定', '毎朝の自動更新が止まっている'],
  ['kakei', '家計', '家計の明細が1週間以上入っていない'],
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

const PAGE_LABEL = { future: '未来年表', past: '振り返り・棚卸', world: '世の中の予定', vision: '夢・目標', library: '本・心得・名言', learn: '学び', career: 'キャリア', money: 'お金・CF', risk: 'リスク・DD', log: 'ログ分析', health: '健康' }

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
// 閉じたお知らせ：更新漏れは3日後にまた出す。もうすぐ は、その予定のあいだは出さない
const SNOOZE_DAYS = 3
function dismissedOf(uid) {
  const v = readJ(keyOf(uid, 'dismissed'), {}), now = Date.now(), out = {}
  for (const [k, until] of Object.entries(v)) if (until > now) out[k] = until
  return out
}
export function dismiss(uid, n) {
  if (n.kind === 'new') return markSeen(uid, [n.page])
  const v = dismissedOf(uid)
  v[n.key] = n.kind === 'stale' ? Date.now() + SNOOZE_DAYS * 864e5 : Date.now() + 400 * 864e5
  writeJ(keyOf(uid, 'dismissed'), v); ping()
}
export function dismissAll(uid, list) {
  const v = dismissedOf(uid), pages = []
  for (const n of list) { if (n.kind === 'new') pages.push(n.page); else v[n.key] = n.kind === 'stale' ? Date.now() + SNOOZE_DAYS * 864e5 : Date.now() + 400 * 864e5 }
  writeJ(keyOf(uid, 'dismissed'), v); markSeen(uid, pages)
}

const ts = r => r?.updated_at && r.updated_at > (r.created_at || '') ? r.updated_at : r?.created_at || ''
const ago = k => daysBetween(keyToDate(k), new Date())
const maxBy = (rows, f) => { let m = ''; for (const r of rows) { const x = f(r); if (x && x > m) m = x } return m }
const inDays = k => daysBetween(new Date(), keyToDate(k))
const md = k => fmtDate(k, false)
const leftText = d => (d === 0 ? '今日' : d === 1 ? '明日' : `あと${d}日`)

/* ---------- お知らせを組み立てる ---------- */
// loadedAt より後に変わった行は、この端末でいま自分が編集したものなので数えない
export function buildNotices({ s, ll, health, sp, seen, loadedAt, page }) {
  const out = []
  const today = todayKey(), off = new Set(s.profile.settings?.notifyOff || [])
  const add = n => { if (!off.has(n.rule)) out.push(n) }
  const start = seen._start || ''

  /* 更新あり */
  const fresh = {}
  for (const [t, pg] of Object.entries(TABLE_PAGE)) {
    const since = seen[pg] || start
    if (pg === page) continue
    const f = CREATED_ONLY.has(t) ? r => r.created_at || '' : ts
    const n = (s[t] || []).filter(r => { const x = f(r); return x > since && x < loadedAt }).length
    if (n) (fresh[pg] ||= []).push([t, n])
  }
  const newText = { ld_world_events: '新しい予定', ld_balances: '残高の記録', ld_fin_transactions: '家計の明細', ld_learn_entries: '学びのマス', ld_events: '出来事', ld_trips: '旅の記録', ld_career_items: 'キャリアの記録', ld_quotes: '言葉・心得', ld_risks: 'リスク', ld_goals: '目標', ld_insurance_policies: '保険', ld_screen_time_weeks: 'スクリーンタイム', ld_mobile_data_months: '通信量' }
  for (const [pg, list] of Object.entries(fresh)) {
    const total = list.reduce((a, [, n]) => a + n, 0)
    const what = list.map(([t, n]) => `${newText[t] || '記録'} ${n}件`).join('・')
    add({ kind: 'new', rule: 'new', page: pg, key: `new:${pg}`, title: `${PAGE_LABEL[pg]}が更新されました`, text: what, count: total, go: [pg] })
  }
  // Studyplus とヘルスケアは取り込まれた時刻で数える
  if (page !== 'learn' && sp?.recs) {
    const since = seen.learn || start
    const days = new Set(sp.recs.filter(r => r.imported_at && r.imported_at > since).map(r => r.date))
    if (days.size) add({ kind: 'new', rule: 'new', page: 'learn', key: 'new:learn:sp', title: 'Studyplus の記録が取り込まれました', text: `${days.size}日分`, count: days.size, go: ['learn'] })
  }
  if (page !== 'health' && health?.length) {
    const since = seen.health || start
    const days = new Set(health.filter(h => h.updated_at && h.updated_at > since && h.updated_at < loadedAt).map(h => h.day))
    if (days.size) add({ kind: 'new', rule: 'new', page: 'health', key: 'new:health', title: 'ヘルスケアのデータが届きました', text: `${days.size}日分（${[...days].sort().slice(-1).map(md)}まで）`, count: days.size, go: ['health'] })
  }

  /* 更新漏れ（一度も使っていないものは知らせない） */
  const ym = today.slice(0, 7)
  if (s.ld_accounts.length && s.ld_balances.length) {
    // 月初（1日の自動実行）に「前の月の末日」付けで記録する。前月末の記録がなく、2日以降なら知らせる
    const last = maxBy(s.ld_balances, b => b.as_of)
    const pm = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, 0) // 前の月の末日
    const prevEnd = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}-${String(pm.getDate()).padStart(2, '0')}`
    if (last && last < prevEnd && Number(today.slice(8)) >= 2) add({ kind: 'stale', rule: 'balances', page: 'money', key: `stale:balances:${prevEnd}`, title: `${pm.getMonth() + 1}月末の残高がまだです`, text: `毎月1日の自動記録（Moneytree）が動いていないかもしれません。Moneytree にログインして、タスクを「今すぐ実行」してください（最後の記録：${fmtDate(last)}）`, go: ['money', 'bs'] })
  }
  if (health?.length) {
    const last = maxBy(health.filter(healthOk), h => h.day)
    if (last && ago(last) >= 3) add({ kind: 'stale', rule: 'health', page: 'health', key: `stale:health:${last}`, title: `ヘルスケアのデータが${ago(last) - 1}日届いていません`, text: `最後は${md(last)}の分です。iPhone のショートカットの自動実行を確かめてください（ロック中は送れません）`, go: ['health'] })
  }
  if (sp?.recs?.length) {
    const last = maxBy(sp.recs, r => r.date)
    if (last && ago(last) >= 4) add({ kind: 'stale', rule: 'studyplus', page: 'learn', key: `stale:studyplus:${last}`, title: `Studyplus の記録が${ago(last)}日ありません`, text: `最後は${md(last)}です。勉強していない日が続いているか、毎朝の取り込みが止まっています`, go: ['learn'] })
  }
  if (ll?.logs?.length) {
    const last = maxBy(ll.logs, l => l.started_at)
    const d = last ? ago(dayKey(new Date(last))) : 0
    if (d >= 2) add({ kind: 'stale', rule: 'lifelog', page: 'log', key: `stale:lifelog:${dayKey(new Date(last))}`, title: `LifeLog の記録が${d}日ありません`, text: `最後は${md(dayKey(new Date(last)))}です`, go: ['log', 'time'] })
  }
  const auto = s.ld_world_events.filter(e => e.source === 'auto')
  if (auto.length) {
    const last = maxBy(auto, ts)
    const d = last ? ago(dayKey(new Date(last))) : 0
    if (d >= 2) add({ kind: 'stale', rule: 'world', page: 'world', key: `stale:world:${dayKey(new Date(last))}`, title: `世の中の予定の自動更新が${d}日止まっています`, text: '毎朝4時の自動更新（claude.ai のルーティン）を確かめてください', go: ['world'] })
  }
  if (s.finReady && s.ld_fin_transactions.length) {
    const last = maxBy(s.ld_fin_transactions, x => x.date)
    if (last && ago(last) >= 7) add({ kind: 'stale', rule: 'kakei', page: 'money', key: `stale:kakei:${last}`, title: `家計の明細が${ago(last)}日入っていません`, text: `最後は${md(last)}です。取り込みを確かめてください`, go: ['money', 'tx'] })
  }
  if (s.ld_wheel.length) {
    const last = maxBy(s.ld_wheel, w => w.day)
    if (last && ago(last) >= 30) add({ kind: 'stale', rule: 'wheel', page: 'vision', key: `stale:wheel:${last}`, title: 'ライフバランスの自己評価が古くなっています', text: `最後は${fmtDate(last)}（${ago(last)}日前）。月に1回つけると変化が見えます`, go: ['vision', 'wheel'] })
  }
  if (s.ld_learn_subjects.length && s.ld_learn_entries.length) {
    const has = s.ld_learn_entries.some(e => (e.month || '').slice(0, 7) === ym)
    if (!has) add({ kind: 'stale', rule: 'learnplan', page: 'learn', key: `stale:learnplan:${ym}`, title: `${Number(ym.slice(5))}月の学びの予定がまだ空です`, text: 'ロードマップに今月やることを入れておきましょう', go: ['learn'] })
  }
  // スクリーンタイム（週1回の手入力）：前に入れた週の次の週が終わって1週間たっても入っていない（日曜はじまりなら日曜、月曜はじまりなら月曜に知らせる）
  if (s.ld_screen_time_weeks?.length) {
    const last = maxBy(s.ld_screen_time_weeks, r => r.week_start)
    const n = last ? Math.floor((ago(last) - 7) / 7) : 0
    if (n >= 1) add({ kind: 'stale', rule: 'screentime', page: 'log', key: `stale:screentime:${last}`, title: n === 1 ? 'スクリーンタイムの先週の分がまだです' : `スクリーンタイムが${n}週分入っていません`, text: `${md(dayKey(addDays(keyToDate(last), 7)))}からの週がまだです。設定 → スクリーンタイム の「週」の画面を見て入れましょう`, go: ['log', 'phone'] })
  }
  // モバイル通信量（月1回の手入力）：先月の分がまだ
  if (s.ld_mobile_data_months?.length) {
    const last = maxBy(s.ld_mobile_data_months, r => r.month).slice(0, 7)
    const pm = dayKey(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 2, 1)).slice(0, 7)
    if (last && last < pm) add({ kind: 'stale', rule: 'mobiledata', page: 'log', key: `stale:mobiledata:${pm}`, title: `${Number(pm.slice(5))}月の通信量がまだです`, text: `携帯会社のアプリ（マイページ）で先月のデータ利用量を見て入れましょう（最後の記録：${Number(last.slice(0, 4))}年${Number(last.slice(5))}月）`, go: ['log', 'phone'] })
  }
  const overdue = [
    [s.ld_goals.filter(g => g.status === 'active' && g.target_date && g.target_date < today), '目標', 'vision', 'goals'],
    [(s.ld_career_items || []).filter(a => a.kind === 'action' && a.data?.status !== 'done' && a.data?.due && a.data.due < today), 'キャリアの行動計画', 'career', 'plan'],
    [s.ld_list_items.filter(x => (x.status === 'todo' || x.status === 'doing') && x.target_date && x.target_date < today), 'やりたいこと・リスト', 'vision', 'bucket'],
    [s.ld_risks.filter(r => (r.status === 'open' || r.status === 'mitigating') && r.review_date && r.review_date < today), 'リスク（見直し日）', 'risk', 'register'],
  ]
  for (const [rows, label, pg, sub] of overdue) {
    if (!rows.length) continue
    const names = rows.slice(0, 3).map(r => r.title || r.name || '').filter(Boolean).join('、')
    add({ kind: 'stale', rule: 'overdue', page: pg, key: `stale:overdue:${pg}:${sub}:${hashStr(rows.map(r => r.id).sort().join(','))}`, title: `期限を過ぎた${label}が${rows.length}件`, text: `${names}${rows.length > 3 ? ' ほか' : ''}。終わったもの・延ばすものを記録しましょう`, go: [pg, sub] })
  }

  /* もうすぐ */
  const soon = (k, n) => k && k >= today && inDays(k) <= n
  const evs = [...s.ld_events, ...autoMilestones(s.profile, s.ld_people), ...tripEvents(s.ld_trips).filter(e => e.trip.status === 'plan')]
  for (const e of evs) if (soon(e.date, 7)) add({ kind: 'info', rule: 'events', page: 'future', key: `info:event:${e.id}:${e.date}`, title: `${leftText(inDays(e.date))}：${e.title}`, text: md(e.date), days: inDays(e.date), go: ['future', 'countdown'] })
  for (const p of [{ id: 'me', name: 'あなた', birthday: s.profile.birthday }, ...s.ld_people]) {
    if (!p.birthday) continue
    const y = Number(today.slice(0, 4)), b = p.birthday.slice(5)
    const next = `${y}-${b}` >= today ? `${y}-${b}` : `${y + 1}-${b}`
    const age = Number(next.slice(0, 4)) - Number(p.birthday.slice(0, 4))
    if (age > 0 && soon(next, 7)) add({ kind: 'info', rule: 'birthdays', page: 'future', key: `info:bday:${p.id}:${next}`, title: `${leftText(inDays(next))}：${p.name}の誕生日（${age}歳）`, text: md(next), days: inDays(next), go: ['future'] })
  }
  for (const e of s.ld_learn_entries) {
    const k = e.day || null
    if (e.kind === 'exam' && e.status === 'planned' && soon(k, 30)) add({ kind: 'info', rule: 'deadlines', page: 'learn', key: `info:exam:${e.id}:${k}`, title: `${leftText(inDays(k))}：試験「${e.title || '試験'}」`, text: md(k), days: inDays(k), go: ['learn'] })
  }
  for (const g of s.ld_goals) if (g.status === 'active' && soon(g.target_date, 14)) add({ kind: 'info', rule: 'deadlines', page: 'vision', key: `info:goal:${g.id}:${g.target_date}`, title: `目標の期限まで${leftText(inDays(g.target_date))}：${g.title}`, text: md(g.target_date), days: inDays(g.target_date), go: ['vision', 'goals'] })
  for (const a of s.ld_career_items || []) if (a.kind === 'action' && a.data?.status !== 'done' && soon(a.data?.due, 7)) add({ kind: 'info', rule: 'deadlines', page: 'career', key: `info:act:${a.id}:${a.data.due}`, title: `行動計画の期限まで${leftText(inDays(a.data.due))}：${a.title}`, text: md(a.data.due), days: inDays(a.data.due), go: ['career', 'plan'] })
  for (const r of s.ld_risks) if ((r.status === 'open' || r.status === 'mitigating') && soon(r.review_date, 7)) add({ kind: 'info', rule: 'deadlines', page: 'risk', key: `info:risk:${r.id}:${r.review_date}`, title: `リスクの見直し日まで${leftText(inDays(r.review_date))}：${r.title}`, text: md(r.review_date), days: inDays(r.review_date), go: ['risk', 'register'] })
  for (const x of s.ld_insurance_policies || []) {
    if (x.archived) continue
    for (const [k, what] of [[x.paid_until, '払込'], [x.coverage_end, '保障']]) if (soon(k, 60)) add({ kind: 'info', rule: 'insurance', page: 'risk', key: `info:ins:${x.id}:${what}:${k}`, title: `保険「${x.name}」の${what}が${md(k)}で終わります`, text: `${leftText(inDays(k))}。更新・見直しが要るか確かめましょう`, days: inDays(k), go: ['risk', 'ins'] })
  }

  const order = { stale: 0, new: 1, info: 2 }
  return out.sort((a, b) => order[a.kind] - order[b.kind] || (a.days ?? 0) - (b.days ?? 0))
}

/* ---------- 画面全体で使うフック ---------- */
export function useNotices(page) {
  const s = useStore()
  useTick()
  const ll = useLifelog()
  const sp = useStudyplusWindow()
  const uid = s.backend?.userId
  // データを読み込んだ時刻（これより後に変わった行は、この端末での自分の編集）
  const loaded = useRef({ b: null, at: '' })
  if (s.ready && loaded.current.b !== s.backend) loaded.current = { b: s.backend, at: new Date().toISOString() }
  // ボードを開いたとき・離れたときに「見た」にする
  const prev = useRef(null)
  useEffect(() => { if (!uid) return; markSeen(uid, [prev.current, page]); prev.current = page }, [page, uid])
  useEffect(() => { if (!uid) return; const f = () => markSeen(uid, [prev.current]); addEventListener('pagehide', f); return () => removeEventListener('pagehide', f) }, [uid])
  if (!s.ready || !uid) return { list: [], all: [], uid }
  const seen = seenOf(uid), dis = dismissedOf(uid)
  const all = buildNotices({ s, ll, health: s.health, sp, seen, loadedAt: loaded.current.at, page })
  return { list: all.filter(n => !dis[n.key]), all, uid }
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

export function NoticePanel({ list, uid, onClose }) {
  const s = useStore()
  const [setup, setSetup] = useState(false)
  // 家計の明細は重いので、一覧を開いたときにだけ読む
  useEffect(() => { ensureFin() }, [])
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [])
  const off = new Set(s.profile.settings?.notifyOff || [])
  const toggle = id => api.setting('notifyOff', off.has(id) ? [...off].filter(x => x !== id) : [...off, id])
  const groups = ['stale', 'new', 'info'].map(k => [k, list.filter(n => n.kind === k)]).filter(([, l]) => l.length)
  const open = n => { onClose(); go(...n.go) }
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
              <button class="ntf-i" onClick=${() => open(n)}><b>${n.title}</b>${n.text && html`<small>${n.text}</small>`}<em>${PAGE_LABEL[n.page] || ''} ›</em></button>
              <button class="icon-btn ntf-x" onClick=${() => dismiss(uid, n)} title=${n.kind === 'new' ? '既読にする' : n.kind === 'stale' ? `${SNOOZE_DAYS}日後にまた知らせる` : 'このお知らせを消す'} aria-label="閉じる">✕</button>
            </li>`)}</ul></div>`)}
      </div>
      ${!setup && groups.length > 0 && html`<footer class="ntf-f muted small">✕ で閉じると、更新漏れは${SNOOZE_DAYS}日後にまた知らせます。</footer>`}
    </section>
  </div>`
}

// ボードごとの印（サイドバー・その他のメニュー）。更新漏れがあれば注意の色、更新ありなら点
export function pageMarks(list) {
  const m = {}
  for (const n of list) { if (n.kind === 'info') continue; const x = (m[n.page] ||= { n: 0, warn: false }); x.n++; if (n.kind === 'stale') x.warn = true }
  return m
}
