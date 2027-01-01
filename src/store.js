// データ層：Supabase（LifeLog と同じプロジェクト・同じアカウント）と、ログイン不要のデモ（端末内）を同じ API で扱う
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4'
import { useState, useEffect, uuid, nowIso, dayKey, addDays } from './lib.js'

export const SUPABASE_URL = 'https://aowozgaddvxfrmxvhdms.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_UoEj1KjRpaoCH1f__MplAw_Yd6NOY0L'
/* ================= オフライン（段階1：閲覧のみ） =================
   一度読み込んだデータを端末（Cache Storage）に保存し、電波がないときはそれを表示する。保存（書き込み）はオンラインのときだけ。
   LifeLog（task-board）と同じ仕組み */
const DATA_CACHE = 'ld-data-v1'
let cacheUid = '' // ログイン中のユーザー（別のユーザーのデータを混ぜない）
export const net = { offline: typeof navigator !== 'undefined' && navigator.onLine === false, at: null, subs: new Set(),
  set(v) { if (this.offline !== v) { this.offline = v; if (!v) this.at = null; this.subs.forEach(f => f(v)) } } }
addEventListener('offline', () => net.set(true))
export function useOffline() {
  const [v, setV] = useState(net.offline)
  useEffect(() => { net.subs.add(setV); setV(net.offline); return () => net.subs.delete(setV) }, [])
  return v
}
const strHash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) }
const isReadReq = (url, m) => url.includes('/rest/v1/') && (m === 'GET' || m === 'HEAD' || (m === 'POST' && url.includes('/rest/v1/rpc/')))
// 「400日前から」「63日前から」のような日付の条件は毎日変わるので、値を伏せた形で保存する（オフラインでは最後に読んだものを出す）
const normUrl = url => url.replace(/(=(?:gte|gt|lte|lt)\.)[^&]*/g, '$1*')
const cacheKey = (url, m, body) => `https://ld-cache.local/${cacheUid}/${m}/${encodeURIComponent(normUrl(url))}${typeof body === 'string' ? '/' + strHash(body) : ''}`
async function netFetch(input, init = {}) {
  const url = typeof input === 'string' ? input : input.url
  const m = (init.method || (typeof input === 'string' ? 'GET' : input.method) || 'GET').toUpperCase()
  const read = !!cacheUid && typeof caches !== 'undefined' && isReadReq(url, m)
  try {
    const res = await fetch(input, read && !init.signal && AbortSignal.timeout ? { ...init, signal: AbortSignal.timeout(15000) } : init)
    net.set(false)
    if (read && res.ok) {
      const key = cacheKey(url, m, init.body), copy = res.clone()
      copy.text().then(t => caches.open(DATA_CACHE).then(c => c.put(key, new Response(t, { status: res.status,
        headers: { 'content-type': res.headers.get('content-type') || 'application/json', 'content-range': res.headers.get('content-range') || '', 'x-saved-at': String(Date.now()) } })))).catch(() => {})
    }
    return res
  } catch (e) {
    if (e?.name === 'AbortError' && init.signal?.aborted) throw e // 呼び出し側が中断した
    net.set(true)
    if (read) {
      const hit = await caches.open(DATA_CACHE).then(c => c.match(cacheKey(url, m, init.body))).catch(() => null)
      if (hit) { const at = Number(hit.headers.get('x-saved-at')) || null; if (at && (!net.at || at < net.at)) { net.at = at; net.subs.forEach(f => f(true)) } return hit }
    }
    throw new Error(read ? 'オフラインで、この内容はまだ端末に保存されていません' : 'オフラインのため保存できません')
  }
}
export const clearDataCache = () => { snapSaved.clear(); if (typeof caches !== 'undefined') caches.delete(DATA_CACHE).catch(() => {}) }
export const setCacheUser = uid => { cacheUid = uid || '' }
// 電波がなくてトークンを更新できないときも、端末に残っているログイン情報で閲覧はできるようにする
export const storedSession = () => {
  try { const k = Object.keys(localStorage).find(k => /^sb-.+-auth-token$/.test(k)); const s = k && JSON.parse(localStorage.getItem(k)); return s?.user?.id ? s : null } catch { return null }
}

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: netFetch } })

/* ================= オフライン（段階2：書き込みを端末にためて、電波が戻ったら送る） =================
   電波がないときの保存は、操作（追加・変更・削除）を順番どおり localStorage にためておく。画面にはすぐ反映し、
   電波が戻ったら古い順に送る。送るまでに読み込み直しても、ためた操作を重ねて表示する（消えたように見えない） */
const OUTBOX_PREFIX = 'ld_outbox:'
export const outbox = {
  uid: '', list: [], subs: new Set(),
  load(uid) { this.uid = uid || ''; try { this.list = JSON.parse(localStorage.getItem(OUTBOX_PREFIX + this.uid) || '[]') } catch { this.list = [] } this.emit() },
  save() { try { if (this.list.length) localStorage.setItem(OUTBOX_PREFIX + this.uid, JSON.stringify(this.list)); else localStorage.removeItem(OUTBOX_PREFIX + this.uid) } catch (e) { console.error(e) } this.emit() },
  push(op, args) { this.list.push({ op, args, at: nowIso() }); this.save() },
  shift() { this.list.shift(); this.save() },
  emit() { this.subs.forEach(f => f(this.list.length)) },
}
export function usePending() {
  const [n, setN] = useState(outbox.list.length)
  useEffect(() => { outbox.subs.add(setN); setN(outbox.list.length); return () => outbox.subs.delete(setN) }, [])
  return n
}
const OFFLINE_MSG = 'オフラインのため保存できません'
const isNetErr = e => String(e?.message || e).includes(OFFLINE_MSG)
// ログインの期限切れ（電波が戻った直後など）は、操作を捨てずに次の機会に送り直す
const isAuthErr = e => /^PGRST30/.test(e?.code || '') || /JWT/i.test(e?.message || '')

// 追加・変更・削除を、手元のデータ（{ テーブル名: 行の配列 }）に当てる。デモの保存と、ためた操作の重ね表示で共通
const MUT = {
  saveProfile(d, row) { d.profile = { ...(d.profile || {}), ...row } },
  insert(d, t, rows) { const l = (d[t] ||= []); for (const r of rows) if (r.id == null || !l.some(x => x.id === r.id)) l.push({ created_at: nowIso(), ...r }) },
  update(d, t, id, patch) { d[t] = (d[t] || []).map(r => (r.id === id ? { ...r, ...patch } : r)) },
  updateMany(d, t, ids, patch) { const s = new Set(ids); d[t] = (d[t] || []).map(r => (s.has(r.id) ? { ...r, ...patch } : r)) },
  remove(d, t, id) {
    d[t] = (d[t] || []).filter(r => r.id !== id)
    if (t === 'ld_accounts' && d.ld_balances) d.ld_balances = d.ld_balances.filter(b => b.account_id !== id)
    if (t === 'ld_people' && d.ld_events) d.ld_events = d.ld_events.map(e => (e.person_id === id ? { ...e, person_id: null } : e))
    if (t === 'ld_learn_subjects') learnCascade(d, id)
    if (t === 'ld_contacts' && d.ld_contact_touches) d.ld_contact_touches = d.ld_contact_touches.filter(x => x.contact_id !== id)
    if (t === 'ld_fin_categories' && d.ld_fin_transactions) d.ld_fin_transactions = d.ld_fin_transactions.map(x => (x.category_id === id ? { ...x, category_id: null } : x))
  },
  upsertBalances(d, rows) { const l = (d.ld_balances ||= []); for (const r of rows) { const i = l.findIndex(b => b.account_id === r.account_id && b.as_of === r.as_of); if (i >= 0) l[i] = { ...l[i], ...r }; else l.push({ id: uuid(), ...r }) } },
  upsertHealth(d, rows) { const l = (d.health ||= []); for (const r of rows) { const i = l.findIndex(h => h.day === r.day && h.metric === r.metric); if (i >= 0) l[i] = r; else l.push(r) } },
  upsert(d, t, rows, onConflict, ignoreDuplicates) {
    const keys = onConflict.split(',').filter(k => k !== 'user_id'), list = (d[t] ||= [])
    for (const r of rows) { const i = list.findIndex(x => keys.every(k => x[k] === r[k])); if (i >= 0) { if (!ignoreDuplicates) list[i] = { ...list[i], ...r } } else list.push({ created_at: nowIso(), ...r }) }
  },
  removeMany(d, t, ids) { const s = new Set(ids); d[t] = (d[t] || []).filter(r => !s.has(r.id)) },
}
const WRITES = Object.keys(MUT)
// その操作が当たるテーブル（読み込んだデータにそのテーブルがあるときだけ重ねる）
const opTable = ({ op, args }) => (op === 'saveProfile' ? 'profile' : op === 'upsertBalances' ? 'ld_balances' : op === 'upsertHealth' ? 'health' : args[0])
function applyPending(d) {
  const touched = new Set()
  for (const it of outbox.list) { const t = opTable(it); if (!(t in d)) continue; MUT[it.op](d, ...it.args); touched.add(t) }
  for (const t of touched) if (ORDER[t] && Array.isArray(d[t])) d[t] = sortRows(t, d[t])
  return d
}

export const TABLES = ['ld_people', 'ld_events', 'ld_trips', 'ld_career', 'ld_skills', 'ld_list_items', 'ld_quotes', 'ld_risks', 'ld_goals', 'ld_wheel', 'ld_accounts', 'ld_balances', 'ld_cf_plans']
const ORDER = { ld_people: 'position', ld_events: 'date', ld_trips: 'start_date', ld_career: 'start_date', ld_skills: 'position', ld_list_items: 'position', ld_quotes: 'created_at', ld_risks: 'created_at', ld_goals: 'position', ld_wheel: 'day', ld_accounts: 'position', ld_balances: 'as_of', ld_cf_plans: 'created_at' }
const HAS_UPDATED = new Set(['ld_events', 'ld_trips', 'ld_list_items', 'ld_risks', 'ld_goals', 'ld_cf_plans', 'ld_fin_transactions', 'ld_fin_settings', 'ld_asset_months'])
// 家計・資産の月次（行が多いので、お金の画面を開いたときに読む）
export const FIN_TABLES = ['ld_fin_categories', 'ld_fin_transactions', 'ld_fin_settings', 'ld_asset_months', 'ld_espp_months', 'ld_asset_book']
Object.assign(ORDER, { ld_fin_categories: 'position', ld_fin_transactions: 'date', ld_fin_settings: 'created_at', ld_asset_months: 'ym', ld_espp_months: 'ym', ld_asset_book: 'ym' })
HAS_UPDATED.add('ld_espp_months').add('ld_asset_book')
// 住宅ローン（将来の見通しでも使うので最初に読む）
TABLES.push('ld_loans')
ORDER.ld_loans = 'created_at'
HAS_UPDATED.add('ld_loans')
const TOKEN_KEY = { health_ingest_tokens: 'tokens', ld_fin_ingest_tokens: 'finTokens', ld_world_ingest_tokens: 'worldTokens' }
// 同じ形の行だけをまとめて送る（upsert で列がそろっていないと、無い列が null で上書きされるため）
const byShape = rows => { const m = new Map(); for (const r of rows) { const k = Object.keys(r).sort().join(','); if (!m.has(k)) m.set(k, []); m.get(k).push(r) } return [...m.values()] }
const chunks = (a, n = 500) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out }
export const emptyProfile = () => ({ display_name: '', birthday: null, life_expectancy: 90, retire_age: 65, vision: '', mission: '', annual_theme: '', core_values: [], settings: {} })

// 学び（学習ロードマップ）
TABLES.push('ld_learn_subjects', 'ld_learn_entries', 'ld_learn_memos')
Object.assign(ORDER, { ld_learn_subjects: 'position', ld_learn_entries: 'month', ld_learn_memos: 'start_month' })
HAS_UPDATED.add('ld_learn_entries').add('ld_learn_memos')
// テーマを消すと、そのマスも消える（DB の on delete cascade と同じ）。方針メモはテーマなしで残す
const learnCascade = (d, id) => {
  d.ld_learn_entries = (d.ld_learn_entries || []).filter(e => e.subject_id !== id)
  d.ld_learn_memos = (d.ld_learn_memos || []).map(m => (m.subject_id === id ? { ...m, subject_id: null } : m))
  d.ld_learn_logs = (d.ld_learn_logs || []).map(m => (m.subject_id === id ? { ...m, subject_id: null } : m))
}

// 学びの棚（Udemy・オンライン講座・サロンのアーカイブ・番組とその回。learnitems.js）
TABLES.push('ld_learn_items')
ORDER.ld_learn_items = 'created_at'
HAS_UPDATED.add('ld_learn_items')
// 学びの手入力（毎日の記録。LifeLog には書かないので、ここに残す）
TABLES.push('ld_learn_logs')
ORDER.ld_learn_logs = 'day'
HAS_UPDATED.add('ld_learn_logs')

// 人脈（つながりの棚卸）。やりとりの記録は、人を消すと一緒に消える（DB の on delete cascade と同じ）
TABLES.push('ld_contacts', 'ld_contact_touches')
Object.assign(ORDER, { ld_contacts: 'position', ld_contact_touches: 'date' })
HAS_UPDATED.add('ld_contacts')
// 家系図（人脈 → 家系図）。1行＝1人。gen＝世代（自分が0）、parent_ids・partner_id で行どうしをつなぐ
TABLES.push('ld_family_tree')
ORDER.ld_family_tree = 'position'
HAS_UPDATED.add('ld_family_tree')

// 保険・保障（リスク・DD）。リスク台帳とは risk_ids でつなぐ
TABLES.push('ld_insurance_policies')
ORDER.ld_insurance_policies = 'created_at'
HAS_UPDATED.add('ld_insurance_policies')

// 世の中の予定（毎朝4時に自動更新。手入力の友人・親族の予定も）
TABLES.push('ld_world_events')
ORDER.ld_world_events = 'start_date'
HAS_UPDATED.add('ld_world_events')
// サブスク（定期の支払い）。候補は家計の明細から画面で計算し、登録・解約・「違う」を残す
TABLES.push('ld_subscriptions')
ORDER.ld_subscriptions = 'position'
HAS_UPDATED.add('ld_subscriptions')
// 人が確定するつなぎ（旅 ↔ 明細、日記の遠出 → 旅 など）。確定と「違う」だけを残す（docs/redesign-2026-12.md 4-2）
TABLES.push('ld_links')
ORDER.ld_links = 'created_at'

// キャリア（ワークシートの答え・質問票の回答・キャリア資産・行動計画・変えたいこと・セカンドキャリアの案）。kind で種類を分け、中身は data に
TABLES.push('ld_career_items')
ORDER.ld_career_items = 'position'
HAS_UPDATED.add('ld_career_items')

// 価値観ワーク（夢・目標 → 価値観ワーク。7つの習慣などの手法で価値観を棚卸する）。kind で種類を分ける
TABLES.push('ld_value_work')
ORDER.ld_value_work = 'position'
HAS_UPDATED.add('ld_value_work')

// 週次レビュー（夢・目標 → 週次レビュー）。1行＝1週（week_start は月曜）
TABLES.push('ld_weekly_reviews')
ORDER.ld_weekly_reviews = 'week_start'
HAS_UPDATED.add('ld_weekly_reviews')

// スマホ（ログ分析）：スクリーンタイムの週の値と、モバイル通信量の月の値（どちらも手入力）。
// アプリの開閉の記録（ld_phone_app_events）は行が多いので、スマホのタブを開いたときに日 × アプリの集計だけを読む
TABLES.push('ld_screen_time_weeks', 'ld_mobile_data_months')
Object.assign(ORDER, { ld_screen_time_weeks: 'week_start', ld_mobile_data_months: 'month' })
HAS_UPDATED.add('ld_screen_time_weeks').add('ld_mobile_data_months')

// Supabase は1回で最大1000行なので、ページを分けて全部取る。1ページ目で件数も聞き、残りは並べて取る
// （前のページを待って順番に取ると、行の多い表では往復の回数だけ待たされる）
const PAGE = 1000, PARALLEL = 6
export async function fetchAll(make) {
  const page = async (i, count) => {
    const q = make()
    const { data, error, count: n } = await (count ? q.setHeader('Prefer', 'count=exact') : q).range(i * PAGE, i * PAGE + PAGE - 1)
    if (error) throw error
    return { data, n }
  }
  const first = await page(0, true), pages = [first.data]
  if (first.data.length < PAGE) return first.data
  const last = first.n != null ? Math.ceil(first.n / PAGE) - 1 : 0
  let next = 1
  await Promise.all(Array.from({ length: Math.min(PARALLEL, last) }, async () => { while (next <= last) { const i = next++; pages[i] = (await page(i)).data } }))
  // 件数がわからなかったとき（前に端末へ保存した内容など）と、読んでいる間に行が増えたときは、続きを順番に取る
  while (pages.at(-1).length === PAGE) pages.push((await page(pages.length)).data)
  return pages.flat()
}

/* ---------------- 前回の内容（端末の保存）から先に表示する ----------------
   開くたびに全部の表がそろうのを待つと、通信のぶんだけ画面が出ない。前回の内容を表ごとに端末へ残しておき、
   次に開いたときはまずそれを出して、裏で最新を読み直して差し替える（ログアウトでオフライン用の保存と一緒に消える） */
const snapKey = (uid, k) => `https://ld-cache.local/${uid}/snap/${k}`
const snapSaved = new Map() // 表 → 最後に保存した（または端末から読んだ）中身。同じものなら書き直さない
async function readSnap(uid, keys) {
  if (!uid || typeof caches === 'undefined') return null
  try {
    const c = await caches.open(DATA_CACHE)
    const hits = await Promise.all(keys.map(k => c.match(snapKey(uid, k))))
    if (hits.some(h => !h)) return null // 表が増えた直後などでそろっていなければ、いつもどおり読み込む
    const vals = await Promise.all(hits.map(h => h.json()))
    return Object.fromEntries(keys.map((k, i) => [k, vals[i]]))
  } catch (e) { console.warn(e); return null }
}
async function writeSnap(uid, data) {
  if (!uid || uid !== cacheUid || typeof caches === 'undefined') return
  try {
    const c = await caches.open(DATA_CACHE)
    for (const [k, v] of Object.entries(data)) {
      if (snapSaved.get(k) === v || uid !== cacheUid) continue
      await c.put(snapKey(uid, k), new Response(JSON.stringify(v ?? null), { headers: { 'content-type': 'application/json' } }))
      snapSaved.set(k, v)
    }
  } catch (e) { console.warn(e) }
}

/* ---------------- Supabase ---------------- */
class Remote {
  constructor(userId) { this.userId = userId; this.demo = false; this.replayAt = null }
  // 書き込みの時刻（ためた操作を後から送るときは、操作した時刻を使う）
  now() { return this.replayAt || nowIso() }
  // 書き込みはすべてここを通る。電波がないとき（または先にためた操作が残っているとき）は端末にためて、成功として返す
  send(op, args) { return track(this._send(op, args)) }
  async _send(op, args) {
    if (outbox.list.length || net.offline) return queue(op, args)
    try { await this.run(op, args) } catch (e) { if (isNetErr(e)) return queue(op, args); throw e }
  }
  run(op, args) { return this['_' + op](...args) }
  async loadAll() {
    const res = await Promise.all([
      sb.from('ld_profile').select('*').maybeSingle(),
      // 並べる列が同じ値の行があっても、ページの境目で抜けたり重なったりしないよう id でも並べる
      ...TABLES.map(t => fetchAll(() => sb.from(t).select('*').order(ORDER[t]).order('id'))),
    ])
    const [pr, ...lists] = res
    if (pr.error) throw pr.error
    const data = { profile: pr.data || null }
    TABLES.forEach((t, i) => { data[t] = lists[i] })
    return applyPending(data)
  }
  async latestProfile() { const { data, error } = await sb.from('ld_profile').select('*').maybeSingle(); if (error) throw error; return data }
  // ログインが切れていると、エラーではなく空の一覧が返る。それで画面や保存を上書きしないための確認
  async signedIn() { const { data } = await sb.auth.getSession(); return data.session?.user?.id === this.userId }
  snapshot(keys) { return readSnap(this.userId, keys) }
  async _saveProfile(row) {
    const { error } = await sb.from('ld_profile').upsert({ ...row, user_id: this.userId, updated_at: this.now() })
    if (error) throw error
  }
  async _insert(t, rows) { for (const part of chunks(rows)) { const { error } = await sb.from(t).insert(part.map(r => ({ ...r, user_id: this.userId }))); if (error) throw error } }
  async _update(t, id, patch) {
    const { error } = await sb.from(t).update(HAS_UPDATED.has(t) ? { ...patch, updated_at: this.now() } : patch).eq('id', id); if (error) throw error
  }
  async _updateMany(t, ids, patch) {
    const p = HAS_UPDATED.has(t) ? { ...patch, updated_at: this.now() } : patch
    for (const part of chunks(ids, 200)) { const { error } = await sb.from(t).update(p).in('id', part); if (error) throw error }
  }
  async _remove(t, id) { const { error } = await sb.from(t).delete().eq('id', id); if (error) throw error }
  async _upsertBalances(rows) {
    const { error } = await sb.from('ld_balances').upsert(rows.map(r => ({ ...r, user_id: this.userId })), { onConflict: 'account_id,as_of' }); if (error) throw error
  }
  // LifeLog（tb_）のデータは読むだけ
  async lifelog(fromDate) {
    const from = fromDate.toISOString(), fromK = dayKey(fromDate)
    const columnsP = fetchAll(() => sb.from('tb_columns').select('id,title,position').order('position')).catch(() => [])
    const [actions, logs, dailyItems, dailyValues, items, memos, smokes] = await Promise.all([
      fetchAll(() => sb.from('tb_actions').select('*').order('position')),
      fetchAll(() => sb.from('tb_logs').select('id,action_id,started_at,ended_at').gte('started_at', from).order('started_at')),
      fetchAll(() => sb.from('tb_daily_items').select('*').order('position')),
      fetchAll(() => sb.from('tb_daily_values').select('item_id,day,value').gte('day', fromK).order('day')),
      fetchAll(() => sb.from('tb_items').select('id,content,done,done_at,created_at,due,category_id,column_id').order('created_at')),
      fetchAll(() => sb.from('tb_memos').select('id,content,created_at').gte('created_at', from).order('created_at', { ascending: false })),
      // たばこの本数（LifeLog が 2026-12-05 から記録。1本＝1行）。古い LifeLog にはないので、読めなくても止めない
      fetchAll(() => sb.from('tb_smokes').select('id,at').gte('at', from).order('at')).catch(() => []),
    ])
    // タスクボードの列の名前（本棚・名言・欲しいもの・学ぶもの をダッシュボードにつなぐ。links.js）
    const columns = await columnsP
    return { actions, logs, dailyItems, dailyValues, items, memos, smokes, columns }
  }
  // 取り込み元ごとの「最後のデータ」と件数（データ連携のページ）
  async sourceStatus(x) {
    let q = sb.from(x.table).select(x.col, { count: 'exact' }).not(x.col, 'is', null)
    if (x.where) q = x.where(q)
    const { data, count, error } = await q.order(x.col, { ascending: false }).limit(1)
    if (error) throw error
    return { last: data[0]?.[x.col] || null, count: count ?? 0 }
  }
  async health(fromDate) {
    const list = await fetchAll(() => sb.from('health_metrics_daily').select('day,metric,value,unit,source,updated_at').gte('day', dayKey(fromDate)).order('day'))
    return applyPending({ health: list }).health
  }
  async _upsertHealth(rows) {
    const { error } = await sb.from('health_metrics_daily').upsert(rows.map(r => ({ ...r, user_id: this.userId, updated_at: this.now() })), { onConflict: 'user_id,day,metric' }); if (error) throw error
  }
  // アプリの開閉：日（日本時間）× アプリの使用時間（DB の関数 ld_phone_usage で集計）と、最近受け取った記録
  async phone(days = 400) {
    const [daily, recent] = await Promise.all([
      fetchAll(() => sb.rpc('ld_phone_usage', { p_days: days }).order('day').order('app')),
      sb.from('ld_phone_app_events').select('app,event,at').order('at', { ascending: false }).limit(12).then(({ data, error }) => { if (error) throw error; return data }),
    ])
    return { daily, recent }
  }
  async listTokens(t = 'health_ingest_tokens') { const { data, error } = await sb.from(t).select('token_hash,label,created_at,last_used_at').order('created_at'); if (error) throw error; return data }
  async addToken(token_hash, label, t = 'health_ingest_tokens') { const { error } = await sb.from(t).insert({ token_hash, label, user_id: this.userId }); if (error) throw error }
  async removeToken(token_hash, t = 'health_ingest_tokens') { const { error } = await sb.from(t).delete().eq('token_hash', token_hash); if (error) throw error }
  async loadFin() {
    const lists = await Promise.all(FIN_TABLES.map(t => fetchAll(() => sb.from(t).select('*').order(ORDER[t]).order('id'))))
    return applyPending(Object.fromEntries(FIN_TABLES.map((t, i) => [t, lists[i]])))
  }
  async _upsert(t, rows, onConflict, ignoreDuplicates = false) {
    ignoreDuplicates = !!ignoreDuplicates
    const stamp = HAS_UPDATED.has(t) ? { updated_at: this.now() } : {}
    for (const group of byShape(rows.map(({ created_at, ...r }) => ({ ...r, ...stamp, user_id: this.userId }))))
      for (const part of chunks(group)) { const { error } = await sb.from(t).upsert(part, { onConflict, ignoreDuplicates }); if (error) throw error }
  }
  async reload(t) { return applyPending({ [t]: await fetchAll(() => sb.from(t).select('*').order(ORDER[t]).order('id')) })[t] }
  async _removeMany(t, ids) { for (const part of chunks(ids, 200)) { const { error } = await sb.from(t).delete().in('id', part); if (error) throw error } }
}
for (const op of WRITES) Remote.prototype[op] = function (...args) { return this.send(op, args) }

/* ---------------- デモ（この端末の localStorage だけに保存） ---------------- */
const DEMO_KEY = 'ld_demo_v1'
class Local {
  constructor() { this.demo = true; this.userId = 'demo' }
  async db() {
    let raw = localStorage.getItem(DEMO_KEY)
    if (!raw) { const { buildDemo } = await import('./demo.js'); raw = JSON.stringify(buildDemo()); localStorage.setItem(DEMO_KEY, raw) }
    const d = JSON.parse(raw)
    // 満足度が 1〜10 だったころに作ったデモは、−5〜+5 に直す（本番のデータは 20270102000000_satisfaction_minus5_to_5.sql）
    if (!d.satScale) {
      const to5 = v => (v == null ? null : v <= 5 ? v - 6 : v - 5)
      for (const c of d.ld_career || []) c.satisfaction = to5(c.satisfaction)
      for (const w of d.ld_wheel || []) w.scores = Object.fromEntries(Object.entries(w.scores || {}).map(([k, v]) => [k, to5(v)]))
      d.satScale = 5
      localStorage.setItem(DEMO_KEY, JSON.stringify(d))
    }
    // あとから増えた画面のテーブルは、前から使っているデモにもサンプルを足す
    if (TABLES.some(t => !(t in d)) || (d.lifelog && !d.lifelog.smokes)) {
      const { buildDemo } = await import('./demo.js'); const fresh = buildDemo()
      for (const t of TABLES) if (!(t in d)) d[t] = fresh[t] || []
      if (d.lifelog && !d.lifelog.smokes) d.lifelog.smokes = fresh.lifelog.smokes || []
      localStorage.setItem(DEMO_KEY, JSON.stringify(d))
    }
    if (d.lifelog && !d.lifelog.columns) {
      const { demoBoard } = await import('./demo.js'); const b = demoBoard()
      d.lifelog.columns = b.columns; d.lifelog.items = [...(d.lifelog.items || []), ...b.items]
      localStorage.setItem(DEMO_KEY, JSON.stringify(d))
    }
    return d
  }
  // 全体を読んで書き戻すので、続けて来た書き込みは1つずつ順番に行う（重なると先の変更が消える）
  write(f) { const run = async () => { const d = await this.db(); f(d); localStorage.setItem(DEMO_KEY, JSON.stringify(d)) }; return (this.last = (this.last || Promise.resolve()).then(run, run)) }
  async loadAll() { const d = await this.db(); const out = { profile: d.profile }; for (const t of TABLES) out[t] = d[t] || []; return out }
  async saveProfile(row) { await this.write(d => MUT.saveProfile(d, row)) }
  async insert(t, rows) { await this.write(d => MUT.insert(d, t, rows)) }
  async update(t, id, patch) { await this.write(d => MUT.update(d, t, id, patch)) }
  async updateMany(t, ids, patch) { await this.write(d => MUT.updateMany(d, t, ids, patch)) }
  async remove(t, id) { await this.write(d => MUT.remove(d, t, id)) }
  async upsertBalances(rows) { await this.write(d => MUT.upsertBalances(d, rows)) }
  async lifelog(fromDate) { const d = await this.db(); const f = fromDate.toISOString(); const l = d.lifelog; return { ...l, logs: l.logs.filter(x => x.started_at >= f), memos: l.memos.filter(x => x.created_at >= f), smokes: (l.smokes || []).filter(x => x.at >= f) } }
  async sourceStatus(x) {
    const d = await this.db()
    const rows = { health_metrics_daily: d.health, tb_logs: d.lifelog?.logs, tb_smokes: d.lifelog?.smokes, ld_studyplus_records: d.studyplus_records, ld_diary_days: d.diary_days, ld_phone_app_events: d.phoneEvents }[x.table] ?? d[x.table] ?? []
    const ok = rows.filter(r => r[x.col] != null && (!x.keep || x.keep(r)))
    return { last: ok.reduce((m, r) => (r[x.col] > m ? r[x.col] : m), '') || null, count: ok.length }
  }
  async health(fromDate) { const d = await this.db(); const k = dayKey(fromDate); return d.health.filter(h => h.day >= k) }
  async upsertHealth(rows) { await this.write(d => MUT.upsertHealth(d, rows)) }
  async phone(days = 400) {
    let d = await this.db()
    // スマホの機能より前に作ったデモには開閉の記録がないので、そこだけ足す
    if (!d.phoneDaily) { const { buildPhoneDemo } = await import('./demo.js'); const p = buildPhoneDemo(); await this.write(x => { x.phoneDaily = p.phoneDaily; x.phoneEvents = p.phoneEvents }); d = await this.db() }
    const from = dayKey(addDays(new Date(), -days))
    return { daily: d.phoneDaily.filter(r => r.day >= from), recent: d.phoneEvents || [] }
  }
  async listTokens(t = 'health_ingest_tokens') { const d = await this.db(); return d[TOKEN_KEY[t]] || [] }
  async addToken(token_hash, label, t = 'health_ingest_tokens') { await this.write(d => { (d[TOKEN_KEY[t]] ||= []).push({ token_hash, label, created_at: nowIso(), last_used_at: null }) }) }
  async removeToken(h, t = 'health_ingest_tokens') { await this.write(d => { d[TOKEN_KEY[t]] = (d[TOKEN_KEY[t]] || []).filter(x => x.token_hash !== h) }) }
  async loadFin() {
    let d = await this.db()
    // 家計の機能より前に作ったデモには家計のサンプルがないので、そこだけ足す
    if (!d.ld_fin_categories) { const { buildFinDemo } = await import('./demo.js'); await this.write(x => Object.assign(x, buildFinDemo(x))); d = await this.db(); return { ...Object.fromEntries(FIN_TABLES.map(t => [t, d[t] || []])), ld_accounts: d.ld_accounts, ld_balances: d.ld_balances } }
    // 持株会・資産の区分より前に作ったデモには、そのサンプルだけ足す
    if (!d.ld_espp_months) { const { buildMoneyExtraDemo } = await import('./demo.js'); await this.write(x => Object.assign(x, buildMoneyExtraDemo(x))); d = await this.db() }
    return Object.fromEntries(FIN_TABLES.map(t => [t, d[t] || []]))
  }
  async upsert(t, rows, onConflict, ignoreDuplicates = false) { await this.write(d => MUT.upsert(d, t, rows, onConflict, ignoreDuplicates)) }
  async reload(t) { const d = await this.db(); return d[t] || [] }
  async removeMany(t, ids) { await this.write(d => MUT.removeMany(d, t, ids)) }
}
export const resetDemo = () => localStorage.removeItem(DEMO_KEY)

/* ---------------- ストア（画面全体で共有） ---------------- */
const listeners = new Set()
export const S = {
  backend: null, ready: false, error: null, profile: emptyProfile(),
  lifelog: null, lifelogLoading: false, health: null, toast: null,
}
for (const t of [...TABLES, ...FIN_TABLES]) S[t] = []
S.finReady = false; S.finLoading = false
// 出している内容が最新か（false のあいだは前回の内容）
S.fresh = false; S.finFresh = false; S.lifelogFresh = false
S.loading = null // 最初の読み込み（最新になるまで）の Promise
let ver = 0
function emit() { ver++; listeners.forEach(f => f(ver)) }
// 画面に渡す S。中身はいつも S そのものだが、最新に差し替えたときだけ別物として渡し、
// 「s が同じなら計算し直さない」useMemo にも新しい内容で計算し直させる
let view = new Proxy(S, {})
const renewView = () => { view = new Proxy(S, {}) }
export function useStore() {
  const [, set] = useState(0)
  useEffect(() => { listeners.add(set); return () => listeners.delete(set) }, [])
  return view
}

let toastTimer
export function toast(msg, kind = 'info') { S.toast = { msg, kind, id: Math.random() }; emit(); clearTimeout(toastTimer); toastTimer = setTimeout(() => { S.toast = null; emit() }, kind === 'error' ? 6000 : 2600) }
const fail = e => { console.error(e); toast(isNetErr(e) ? 'オフラインのため保存できません。電波が戻ってからもう一度どうぞ' : '保存に失敗しました: ' + (e?.message || e), 'error') }

const putMain = d => { S.profile = { ...emptyProfile(), ...(d.profile || {}) }; S.hasProfile = !!d.profile; for (const t of TABLES) S[t] = d[t] || [] }
const putFin = d => { for (const t of FIN_TABLES) S[t] = d[t] || []; if (d.ld_accounts) { S.ld_accounts = d.ld_accounts; S.ld_balances = d.ld_balances } }
const sleep = ms => new Promise(r => setTimeout(r, ms))

export function start(backend) { return (S.loading = load(backend).finally(() => { if (S.backend === backend) { S.loading = null; emit() } })) }
async function load(backend) {
  S.backend = backend; S.ready = false; S.error = null; S.lifelog = null; S.lifelogLoading = false; S.health = null; S.phone = null; S.phoneLoading = false
  S.finReady = false; S.finLoading = false; S.finError = null; for (const t of FIN_TABLES) S[t] = []
  S.fresh = false; S.finFresh = false; S.lifelogFresh = false
  snapSaved.clear()
  emit()
  const snap = await backend.snapshot?.(['profile', ...TABLES])
  if (S.backend !== backend) return
  if (snap) { for (const k in snap) snapSaved.set(k, snap[k]); putMain(applyPending(snap)); S.ready = true; renewView(); emit() }
  try {
    const d = await loadSettled(backend, () => backend.loadAll())
    if (!d) return
    // 電波がないときに読めるのは「最後に読み込んだとき」の内容。前回の内容（そのあとの編集も入っている）が出ていれば、そちらを残す
    if (!(snap && net.offline)) { putMain(d); S.ready = true; S.fresh = true; renewView(); saveSnapSoon() }
  } catch (e) {
    console.error(e)
    if (S.backend !== backend) return
    if (!S.ready) S.error = e.message || String(e)
    else if (!net.offline) toast('最新のデータを読み込めませんでした。前回の内容を表示しています', 'error')
  }
  emit()
}
// 読んでいる間に編集があると、編集の前の内容で画面を戻してしまう。書き込みが終わるのを待って、重なったら読み直す。
// 別のアカウントに切り替わったときは null
async function loadSettled(be, load) {
  for (;;) {
    while (writing.size) await Promise.allSettled([...writing])
    const v = writeVer
    if (be.signedIn && !await be.signedIn() && !net.offline) throw new Error('ログインの確認ができませんでした')
    const d = await load()
    if (S.backend !== be) return null
    if (writeVer === v && !writing.size) return d
    await sleep(300)
  }
}
// いまの内容を端末に残す（変わった表だけ）。続けて編集しているあいだは待つ
let snapTimer = null
function saveSnapSoon(ms = 1500) { clearTimeout(snapTimer); snapTimer = setTimeout(saveSnap, ms) }
function saveSnap() {
  clearTimeout(snapTimer); snapTimer = null
  const b = S.backend
  if (!b || b.demo || !S.fresh) return
  const d = { profile: S.hasProfile ? S.profile : null }
  for (const t of TABLES) d[t] = S[t]
  if (S.finFresh) for (const t of FIN_TABLES) d[t] = S[t]
  if (S.lifelogFresh && S.lifelog && S.health) { d.lifelog = S.lifelog; d.health = S.health }
  return writeSnap(b.userId, d)
}
addEventListener('pagehide', () => { if (snapTimer) saveSnap() })
export const startRemote = async userId => { outbox.load(userId); await start(new Remote(userId)); flushOutbox() }

/* ---------------- ためた書き込みを送る ---------------- */
let writeVer = 0
const writing = new Set() // 送っている途中の書き込み
function track(p) {
  writeVer++; writing.add(p)
  const done = () => { writing.delete(p); saveSnapSoon() }
  p.then(done, done)
  return p
}
let queuedNotice = false, flushing = null, retryTimer = null
function queue(op, args) {
  outbox.push(op, args)
  if (!queuedNotice) { queuedNotice = true; toast('オフラインのため端末に保存しました。電波が戻ったら自動で送ります') }
  if (navigator.onLine !== false) setTimeout(flushOutbox, 0) // 「オフライン」が古いだけかもしれないので、すぐ送ってみる
  scheduleRetry()
}
// ためた操作が残っているあいだは、30秒ごとに送ってみる（iPhone は「オンラインに戻った」の知らせが来ないことがある）
function scheduleRetry() {
  if (retryTimer || !outbox.list.length) return
  retryTimer = setTimeout(() => { retryTimer = null; flushOutbox().finally(scheduleRetry) }, 30000)
}
export function flushOutbox() {
  if (flushing) return flushing
  const be = S.backend
  if (!be || be.demo || !outbox.list.length || outbox.uid !== be.userId) return Promise.resolve(0)
  flushing = (async () => {
    let sent = 0
    const failed = []
    while (outbox.list.length && S.backend === be) {
      const it = outbox.list[0]
      try { be.replayAt = it.at; await be.run(it.op, it.args); sent++ }
      catch (e) {
        if (isNetErr(e) || isAuthErr(e)) break // まだつながらない → 次の機会に
        if (it.op === 'insert' && e?.code === '23505') sent++ // 電波が切れる直前に届いていた
        else { console.error(e); failed.push(e?.message || String(e)) }
      } finally { be.replayAt = null }
      outbox.shift()
    }
    if (!outbox.list.length) queuedNotice = false
    if (failed.length) toast(`オフライン中の変更のうち ${failed.length}件は保存できませんでした: ${failed[0]}`, 'error')
    else if (sent) toast(`オフライン中の変更 ${sent}件を送信しました`)
    if ((sent || failed.length) && !outbox.list.length) refreshQuiet(be) // 保存できなかったものは画面からも消える
    return sent
  })().finally(() => { flushing = null; scheduleRetry() })
  return flushing
}
// 送ったあとに最新を読み直す（端末の保存も新しくなり、次にオフラインで開いたときも今の内容が出る）
async function refreshQuiet(be) {
  try {
    const d = await loadSettled(be, () => be.loadAll())
    const f = d && S.finReady ? await loadSettled(be, () => be.loadFin()) : null
    if (!d || S.backend !== be) return
    putMain(d); S.fresh = true
    if (f) { putFin(f); S.finFresh = true }
    renewView(); emit(); saveSnapSoon()
  } catch (e) { console.warn(e) }
}
net.subs.add(off => { if (off) return; flushOutbox(); if (S.ready && !S.fresh && !S.loading && S.backend && !S.backend.demo) refreshQuiet(S.backend) })
addEventListener('online', () => flushOutbox())
export const startDemo = () => start(new Local())

const sortRows = (t, rows) => { const k = ORDER[t]; return [...rows].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0)) }

// プロフィールへの変更を、別の（新しい）プロフィールにも当てられる形にする。settings は変えたキーだけ
function profilePatch(base, patch) {
  const a = base.settings || {}, b = patch.settings
  const keys = b ? [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]) : []
  return p => {
    const out = { ...p, ...patch }
    if (b) { const st = { ...(p.settings || {}) }; for (const k of keys) { if (k in b) st[k] = b[k]; else delete st[k] } out.settings = st }
    return out
  }
}

export const api = {
  async add(t, row) {
    const r = { id: uuid(), created_at: nowIso(), ...row }
    if (ORDER[t] === 'position' && r.position == null) r.position = (S[t].reduce((m, x) => Math.max(m, x.position || 0), 0) || 0) + 1
    S[t] = sortRows(t, [...S[t], r]); emit()
    try { const { created_at, ...send } = r; await S.backend.insert(t, [send]) } catch (e) { fail(e); S[t] = S[t].filter(x => x.id !== r.id); emit() }
    return r
  },
  async addMany(t, rows) {
    const rs = rows.map((row, i) => ({ id: uuid(), created_at: nowIso(), ...(ORDER[t] === 'position' ? { position: Date.now() + i } : {}), ...row }))
    S[t] = sortRows(t, [...S[t], ...rs]); emit()
    try { await S.backend.insert(t, rs.map(({ created_at, ...x }) => x)); return true } catch (e) { fail(e); const ids = new Set(rs.map(r => r.id)); S[t] = S[t].filter(x => !ids.has(x.id)); emit(); return false }
  },
  async update(t, id, patch) {
    const prev = S[t].find(x => x.id === id)
    S[t] = sortRows(t, S[t].map(x => (x.id === id ? { ...x, ...patch } : x))); emit()
    try { await S.backend.update(t, id, patch) } catch (e) { fail(e); if (prev) { S[t] = sortRows(t, S[t].map(x => (x.id === id ? prev : x))); emit() } }
  },
  // たくさんの行に同じ変更を当てる（本棚のまとめてカテゴリ分けなど）
  async updateMany(t, ids, patch) {
    if (!ids.length) return
    const prev = S[t], s = new Set(ids)
    S[t] = sortRows(t, S[t].map(x => (s.has(x.id) ? { ...x, ...patch } : x))); emit()
    try { await S.backend.updateMany(t, ids, patch) } catch (e) { fail(e); S[t] = prev; emit() }
  },
  async remove(t, id) {
    const prev = S[t]
    S[t] = S[t].filter(x => x.id !== id)
    if (t === 'ld_accounts') S.ld_balances = S.ld_balances.filter(b => b.account_id !== id)
    if (t === 'ld_fin_categories') S.ld_fin_transactions = S.ld_fin_transactions.map(x => (x.category_id === id ? { ...x, category_id: null } : x))
    if (t === 'ld_people') S.ld_events = S.ld_events.map(e => (e.person_id === id ? { ...e, person_id: null } : e))
    const touchPrev = t === 'ld_contacts' ? S.ld_contact_touches : null
    if (touchPrev) S.ld_contact_touches = touchPrev.filter(x => x.contact_id !== id)
    const learnPrev = t === 'ld_learn_subjects' ? { e: S.ld_learn_entries, m: S.ld_learn_memos, l: S.ld_learn_logs } : null
    if (learnPrev) learnCascade(S, id)
    emit()
    try { await S.backend.remove(t, id) } catch (e) { fail(e); S[t] = prev; if (learnPrev) { S.ld_learn_entries = learnPrev.e; S.ld_learn_memos = learnPrev.m; S.ld_learn_logs = learnPrev.l } if (touchPrev) S.ld_contact_touches = touchPrev; emit() }
  },
  async saveProfile(patch) {
    const prev = S.profile, be = S.backend
    const put = profilePatch(prev, patch)
    S.profile = put(prev); S.hasProfile = true; emit()
    try {
      // プロフィールは1行まるごと送る。前回の内容を出しているあいだは、ほかの端末での変更を消さないよう、最新の行に当ててから送る
      if (!S.fresh && !be.demo && !net.offline) await track((async () => {
        const latest = await be.latestProfile().catch(e => { if (isNetErr(e)) return null; throw e })
        if (latest && S.backend === be) { S.profile = put({ ...emptyProfile(), ...latest }); emit() }
      })())
      const { user_id, ...row } = S.profile; await be.saveProfile(row)
    } catch (e) { fail(e); S.profile = prev; emit() }
  },
  async setting(key, value) { await api.saveProfile({ settings: { ...(S.profile.settings || {}), [key]: value } }) },
  async upsertBalances(rows) {
    const before = S.ld_balances
    let next = [...S.ld_balances]
    for (const r of rows) { const i = next.findIndex(b => b.account_id === r.account_id && b.as_of === r.as_of); if (i >= 0) next[i] = { ...next[i], ...r }; else next.push({ id: uuid(), ...r }) }
    S.ld_balances = sortRows('ld_balances', next); emit()
    try { await S.backend.upsertBalances(rows) } catch (e) { fail(e); S.ld_balances = before; emit() }
  },
  async upsertHealth(rows) { try { await S.backend.upsertHealth(rows); S.health = null; emit(); toast(`${rows.length}件を取り込みました`) } catch (e) { fail(e) } },
  // まとめて追加・更新（onConflict の列が同じ行は上書き。ignore=true なら既存は残す）。成功したら true
  async upsert(t, rows, onConflict, { ignore = false } = {}) {
    if (!rows.length) return true
    const keys = onConflict.split(',').filter(k => k !== 'user_id')
    // キーが空（external_id のない手入力の行など）は重複とみなさない
    const keyOf = r => (keys.every(k => r[k] != null && r[k] !== '') ? keys.map(k => r[k]).join('|') : null)
    const before = S[t], idx = new Map()
    before.forEach((r, i) => { const k = keyOf(r); if (k) idx.set(k, i) })
    const next = [...before], send = []
    for (const row of rows) {
      const k = keyOf(row), i = k ? idx.get(k) : null
      if (i != null) { if (ignore) continue; const r = { ...next[i], ...row, id: next[i].id }; next[i] = r; send.push({ ...row, id: r.id }) }
      else { const r = { id: uuid(), created_at: nowIso(), ...row }; if (k) idx.set(k, next.length); next.push(r); send.push({ ...row, id: r.id }) }
    }
    S[t] = sortRows(t, next); emit()
    try { await S.backend.upsert(t, send, onConflict, ignore); return true } catch (e) { fail(e); S[t] = before; emit(); return false }
  },
  // 1つのテーブルを読み直す（毎朝の自動更新の結果を、開いたままの画面に出す）
  async reload(t) { try { S[t] = sortRows(t, await S.backend.reload(t)); emit() } catch (e) { fail(e) } },
  async removeMany(t, ids) {
    if (!ids.length) return
    const prev = S[t], s = new Set(ids)
    S[t] = S[t].filter(x => !s.has(x.id)); emit()
    try { await S.backend.removeMany(t, ids) } catch (e) { fail(e); S[t] = prev; emit() }
  },
}

// 家計・資産の月次は、お金の画面を開いたときに読み込む
export async function ensureFin() {
  if (S.finFresh || !S.backend) return
  if (S.finLoading) return S.finLoading
  const be = S.backend
  S.finLoading = (async () => {
    try {
      const snap = await be.snapshot?.(FIN_TABLES)
      if (S.backend !== be) return
      if (snap) { for (const k in snap) snapSaved.set(k, snap[k]); putFin(applyPending(snap)); S.finReady = true; renewView(); emit() }
      const d = await loadSettled(be, () => be.loadFin())
      if (!d) return
      if (!(snap && net.offline)) { putFin(d); S.finReady = true; S.finFresh = true; S.finError = null; renewView(); saveSnapSoon() }
    } catch (e) { if (S.backend !== be) return; console.error(e); if (!S.finReady) S.finError = e.message || String(e) }
    S.finLoading = false; emit()
  })()
  return S.finLoading
}
export function useFin() {
  const s = useStore()
  useEffect(() => { if (s.ready && !s.finReady && !s.finLoading && !s.finError) ensureFin() }, [s.ready, s.finReady])
  return s.finReady
}

// LifeLog とヘルスケアは必要になったときに 1年分を読み込む
export function useLifelog() {
  const s = useStore()
  useEffect(() => {
    if (!s.ready || s.lifelog || s.lifelogLoading) return
    S.lifelogLoading = true
    const from = addDays(new Date(), -400); from.setHours(0, 0, 0, 0)
    const be = S.backend
    const snap = S.lifelogFresh ? null : be.snapshot?.(['lifelog', 'health']) // 「読み直す」のときは前回の内容を出さない
    let done = false
    snap?.then(x => { if (x && !done && S.backend === be) { S.lifelog = x.lifelog; S.health = x.health; renewView(); emit() } })
    Promise.all([be.lifelog(from).catch(e => ({ error: e.message || String(e) })), be.health(from).catch(() => null)])
      .then(async ([ll, h]) => {
        await snap // 前回の内容があるのに読めなかったときは、それを出したままにする
        done = true
        if (S.backend !== be) return
        const ok = !ll.error && h
        if (ok || !S.lifelog) { S.lifelog = ll; S.health = h || [] }
        S.lifelogFresh = !!ok; S.lifelogLoading = false; renewView(); emit()
        if (ok) saveSnapSoon()
      })
  }, [s.ready, s.lifelog])
  return s.lifelog
}
export function reloadLifelog() { S.lifelog = null; S.health = null; S.phone = null; emit() }
export function useHealth() { useLifelog(); return S.health }

// アプリの開閉の集計は、スマホのタブを開いたときに読む（読めなかったときは error）
export function usePhone() {
  const s = useStore()
  useEffect(() => {
    if (!s.ready || s.phone || s.phoneLoading) return
    S.phoneLoading = true
    S.backend.phone(400).catch(e => ({ daily: [], recent: [], error: e.message || String(e) }))
      .then(p => { S.phone = p; S.phoneLoading = false; emit() })
  }, [s.ready, s.phone])
  return s.phone
}
