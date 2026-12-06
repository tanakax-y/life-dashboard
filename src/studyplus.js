// Studyplus の学習記録：読み込み（日別×教材の集計ビュー）・CSV の読み取り・取り込み（ログイン中のユーザーで upsert）
// 行が多い（10年で1万件超）ので、学びの画面を開いたときだけ読む。デモは端末の中のサンプル
import { useState, useEffect, pad } from './lib.js'
import { sb, S, useStore } from './store.js'

// 教材の種類。CSV と毎日の取り込みは日本語（書籍・アプリ・自作教材）、API とデモは英語のコードなので、表示はそろえる
export const SP_TYPES = { itunes_app: 'アプリ', google_play: 'アプリ', google_play_app: 'アプリ', amazon: '書籍', private: '自作教材', web: 'Web', dummy: 'その他' }
export const matKey = r => r.material_code || r.material_title || '（教材なし）'

/* ---------- 読み込み（画面全体で1回。取り込みのあとは読み直す） ---------- */
const listeners = new Set()
let cache = { backend: null, daily: null, recent: null, error: null, loading: false }
const ping = () => listeners.forEach(f => f({}))

async function fetchAll(make) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999)
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) return out
  }
}
// 日別×教材の集計を、記録の一覧から作る（デモ用。Supabase のビュー ld_studyplus_daily と同じ形）
export function dailyFromRecords(records) {
  const m = new Map()
  for (const r of records) {
    const k = `${r.date}|${r.material_code}|${r.material_title}|${r.material_type}`
    const x = m.get(k) || { date: r.date, material_code: r.material_code, material_title: r.material_title, material_type: r.material_type, duration_sec: 0, amount: null, unit: '', records: 0 }
    x.duration_sec += r.duration_sec || 0; x.records++
    if (r.amount != null) x.amount = (x.amount || 0) + Number(r.amount)
    if (r.unit > x.unit) x.unit = r.unit
    m.set(k, x)
  }
  return [...m.values()].map(x => ({ ...x, minutes: Math.round(x.duration_sec / 6) / 10 })).sort((a, b) => a.date.localeCompare(b.date))
}
const DEMO_KEY = 'ld_demo_v1'
async function demoRecords() {
  const d = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}')
  if (!d.studyplus_records) { const { buildStudyplusDemo } = await import('./demo.js'); d.studyplus_records = buildStudyplusDemo(); localStorage.setItem(DEMO_KEY, JSON.stringify(d)) }
  return d.studyplus_records
}
const recentOf = rs => [...rs].sort((a, b) => (b.date + (b.start_time || '')).localeCompare(a.date + (a.start_time || ''))).slice(0, 40)

async function load() {
  const b = S.backend
  cache = { backend: b, daily: null, recent: null, error: null, loading: true }; ping()
  try {
    if (b.demo) { const rs = await demoRecords(); cache.daily = dailyFromRecords(rs); cache.recent = recentOf(rs) }
    else {
      const [daily, recent] = await Promise.all([
        fetchAll(() => sb.from('ld_studyplus_daily').select('date,material_code,material_title,material_type,duration_sec,minutes,amount,unit,records').order('date').order('material_code').order('material_title').order('material_type')),
        sb.from('ld_studyplus_records').select('record_id,date,start_time,material_code,material_title,material_type,duration_sec,amount,unit,comment').order('date', { ascending: false }).order('start_time', { ascending: false, nullsFirst: false }).limit(40),
      ])
      if (recent.error) throw recent.error
      cache.daily = daily.map(x => ({ ...x, duration_sec: Number(x.duration_sec) || 0, minutes: Number(x.minutes) || 0 })); cache.recent = recent.data
    }
  } catch (e) { console.error(e); cache.error = e.message || String(e) }
  cache.loading = false; ping()
  if (win.backend === b) loadWindow() // 取り込みのあとは、直近の記録も読み直す
}

/* ---------- 直近の記録（開始時刻つき）：ホーム・リスクの「学びの時間」用。全件は読まず、直近 WINDOW_DAYS 日だけ ---------- */
export const WINDOW_DAYS = 63
let win = { backend: null, recs: null, error: null, loading: false }
async function loadWindow() {
  const b = S.backend
  win = { backend: b, recs: null, error: null, loading: true }; ping()
  const d = new Date(); d.setDate(d.getDate() - WINDOW_DAYS)
  const from = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  try {
    const cols = 'date,start_time,duration_sec,material_code,material_title,imported_at'
    const rs = b.demo ? (await demoRecords()).filter(r => r.date >= from)
      : await fetchAll(() => sb.from('ld_studyplus_records').select(cols).gte('date', from).order('date').order('record_id'))
    win.recs = rs.map(r => ({ date: r.date, start_time: r.start_time, duration_sec: Number(r.duration_sec) || 0, material_code: r.material_code, material_title: r.material_title, imported_at: r.imported_at || null }))
  } catch (e) { console.error(e); win.error = e.message || String(e); win.recs = [] }
  win.loading = false; ping()
}
// 直近の記録の配列（読み込み中は null）。読めなかったときは [] と error
export function useStudyplusWindow() {
  const s = useStore()
  const [, set] = useState(0)
  useEffect(() => { const f = () => set(x => x + 1); listeners.add(f); return () => listeners.delete(f) }, [])
  useEffect(() => { if (s.ready && s.backend && win.backend !== s.backend && !win.loading) loadWindow() }, [s.ready, s.backend])
  return win.backend === s.backend ? win : { recs: null, error: null, loading: true }
}
// { daily, recent, error, loading }。daily は null のあいだ読み込み中
export function useStudyplus() {
  const s = useStore()
  const [, set] = useState(0)
  useEffect(() => { const f = () => set(x => x + 1); listeners.add(f); return () => listeners.delete(f) }, [])
  useEffect(() => { if (s.ready && s.backend && cache.backend !== s.backend && !cache.loading) load() }, [s.ready, s.backend])
  return cache.backend === s.backend ? cache : { daily: null, recent: null, error: null, loading: true }
}
export const reloadStudyplus = () => { if (S.backend) { load(); if (mats.backend) loadMaterials() } }

/* ---------- 教材ごとの合計（ビュー ld_studyplus_materials）：学び → 本棚 で、書籍を本棚につなぐ ---------- */
let mats = { backend: null, list: null, error: null, loading: false }
// 記録の一覧から教材ごとの合計を作る（デモ用。ビューと同じ形）
export function materialsFromRecords(rs) {
  const m = new Map()
  for (const r of rs) {
    const k = r.material_code || r.material_title
    const x = m.get(k) || { material_key: k, material_code: r.material_code, material_title: r.material_title, material_type: r.material_type, first_date: r.date, last_date: r.date, dates: new Set(), minutes: 0, pages: null }
    if (r.date < x.first_date) x.first_date = r.date
    if (r.date >= x.last_date) { x.last_date = r.date; x.material_title = r.material_title }
    x.dates.add(r.date); x.minutes += (Number(r.duration_sec) || 0) / 60
    if (r.unit === 'ページ' && r.amount != null) x.pages = (x.pages || 0) + Number(r.amount)
    m.set(k, x)
  }
  return [...m.values()].map(({ dates, ...x }) => ({ ...x, days: dates.size, minutes: Math.round(x.minutes * 10) / 10 })).sort((a, b) => b.last_date.localeCompare(a.last_date))
}
async function loadMaterials() {
  const b = S.backend
  mats = { backend: b, list: null, error: null, loading: true }; ping()
  try {
    mats.list = b.demo ? materialsFromRecords(await demoRecords())
      : await fetchAll(() => sb.from('ld_studyplus_materials').select('material_key,material_code,material_title,material_type,first_date,last_date,days,minutes,pages').order('last_date', { ascending: false }).order('material_key'))
  } catch (e) { console.error(e); mats.error = e.message || String(e); mats.list = [] }
  mats.loading = false; ping()
}
// { list, error, loading }。list は null のあいだ読み込み中
export function useSpMaterials() {
  const s = useStore()
  const [, set] = useState(0)
  useEffect(() => { const f = () => set(x => x + 1); listeners.add(f); return () => listeners.delete(f) }, [])
  useEffect(() => { if (s.ready && s.backend && mats.backend !== s.backend && !mats.loading) loadMaterials() }, [s.ready, s.backend])
  return mats.backend === s.backend ? mats : { list: null, error: null, loading: true }
}

/* ---------- CSV（studyplus_records_all.csv）の読み取り ---------- */
// 見出し：record_id, 日付, 開始時刻, 教材, 時間（分）, 量, 単位, 教材の種類, コメント, 教材コード, 記録日時（UTC）
// 見出しは、空白・BOM・引用符を除き、全角かっこを半角に、小文字にしてから比べる（Excel やスプレッドシートで保存し直すと少し変わるため）
export const normHead = t => String(t || '').replace(/[﻿​"'\s　]/g, '').replace(/（/g, '(').replace(/）/g, ')').replace(/＿/g, '_').toLowerCase()
const COLS = {
  record_id: /^(record_?id|記録id|記録番号|id)$/, date: /^(日付|日にち|学習日|date)$/, start_time: /^(開始時刻|開始時間|開始|start_?time|time)$/,
  material_title: /^(教材|教材名|material(_?title)?|title)$/, minutes: /^(時間\(分\)|学習時間\(分\)|分|minutes?|時間)$/, duration_sec: /^(duration_?sec|秒|時間\(秒\))$/,
  amount: /^(量|学習量|amount)$/, unit: /^(単位|unit)$/, material_type: /^(教材の種類|種類|material_?type|type)$/,
  comment: /^(コメント|メモ|comment)$/, material_code: /^(教材コード|material_?code|code)$/, recorded_at: /^(記録日時.*|recorded_?at.*)$/,
}
const colIndex = row => { const h = row.map(c => normHead(c.t)); const idx = {}; for (const [k, re] of Object.entries(COLS)) idx[k] = h.findIndex(t => re.test(t)); return idx }
// どんな CSV か：{ kind: 'records', hdr }（1回ずつの記録）／{ kind: 'daily' }（日別×教材の集計）／null
export function sniffStudyplus(grid) {
  for (let i = 0; i < Math.min(10, grid?.length || 0); i++) {
    const x = colIndex(grid[i])
    if (x.date < 0 || x.material_title < 0) continue
    if (x.record_id >= 0 && (x.minutes >= 0 || x.duration_sec >= 0)) return { kind: 'records', hdr: i }
    if (x.minutes >= 0 || x.duration_sec >= 0) return { kind: 'daily', hdr: i }
  }
  return null
}
export const isStudyplusGrid = grid => sniffStudyplus(grid)?.kind === 'records'
const normDate = t => { const x = /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/.exec(t || ''); return x ? `${x[1]}-${pad(+x[2])}-${pad(+x[3])}` : null }
const normTime = t => { const x = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t || ''); return x ? `${pad(+x[1])}:${x[2]}:${x[3] || '00'}` : null }
const normUtc = t => { const x = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t || ''); return x ? `${x[1]}-${pad(+x[2])}-${pad(+x[3])}T${pad(+x[4])}:${x[5]}:${x[6] || '00'}Z` : null }
// 記録の行（ld_studyplus_records の形）と、読めなかった行の数
export function parseStudyplus(grid) {
  const hdr = sniffStudyplus(grid)?.hdr ?? 0
  const idx = colIndex(grid[hdr])
  const g = (row, k) => (idx[k] >= 0 ? (row[idx[k]]?.t ?? '').trim() : '')
  const rows = [], bad = []
  const seen = new Map()
  for (let i = hdr + 1; i < grid.length; i++) {
    const row = grid[i]
    if (!row.some(c => c.t)) continue
    const id = g(row, 'record_id').replace(/[,\s]/g, ''), date = normDate(g(row, 'date'))
    const min = idx.minutes >= 0 ? Number(g(row, 'minutes').replace(/,/g, '') || 0) : Number(g(row, 'duration_sec').replace(/,/g, '') || 0) / 60
    if (!/^\d+$/.test(id) || !date || isNaN(min)) { bad.push(i + 1); continue }
    const amt = g(row, 'amount')
    seen.set(id, {
      record_id: Number(id), date, start_time: normTime(g(row, 'start_time')),
      material_code: g(row, 'material_code'), material_title: g(row, 'material_title'), material_type: g(row, 'material_type'),
      duration_sec: Math.round(min * 60), amount: amt === '' || isNaN(Number(amt)) ? null : Number(amt), unit: g(row, 'unit'),
      comment: g(row, 'comment'), recorded_at: normUtc(g(row, 'recorded_at')),
    })
  }
  rows.push(...seen.values())
  rows.sort((a, b) => a.date.localeCompare(b.date))
  return { rows, bad }
}

/* ---------- 取り込み（同じ record_id は上書き） ---------- */
export async function countStored() {
  if (S.backend.demo) return (await demoRecords()).length
  const { count, error } = await sb.from('ld_studyplus_records').select('record_id', { count: 'exact', head: true })
  if (error) throw error
  return count || 0
}
export async function upsertStudyplus(rows, onProgress) {
  const b = S.backend
  if (b.demo) {
    const d = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}')
    const m = new Map((d.studyplus_records || []).map(r => [r.record_id, r]))
    for (const r of rows) m.set(r.record_id, r)
    d.studyplus_records = [...m.values()]; localStorage.setItem(DEMO_KEY, JSON.stringify(d))
    onProgress?.(rows.length)
  } else {
    const now = new Date().toISOString()
    for (let i = 0; i < rows.length; i += 500) {
      const part = rows.slice(i, i + 500).map(r => ({ ...r, user_id: b.userId, imported_at: now }))
      const { error } = await sb.from('ld_studyplus_records').upsert(part, { onConflict: 'user_id,record_id' })
      if (error) throw error
      onProgress?.(Math.min(rows.length, i + 500))
    }
  }
  await load()
}
