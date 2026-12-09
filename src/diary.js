// 日記マトリックス：1日1行（場所は写真の位置情報・タイムラインから取り込み、memo は自分で書く）
// 行が多い（20年で5,000行超）ので、日記の画面を開いたときだけ読む。デモは端末の中のサンプル
import { useState, useEffect, pad, nowIso, dayKey, keyToDate } from './lib.js'
import { sb, S, useStore, toast, net } from './store.js'

const T = 'ld_diary_days'
// 取り込みで書く列（memo は含めない＝取り込み直しても自分のメモは残る）
export const PLACE_COLS = ['place', 'route', 'home_work', 'far_km', 'far_place', 'transport', 'photos', 'spread_km', 'source']
const NUM_COLS = new Set(['far_km', 'photos', 'spread_km'])
const SEL = ['id', 'date', ...PLACE_COLS, 'imported_at', 'memo', 'updated_at'].join(',')

/* ---------- 読み込み（画面全体で1回。取り込みのあとは読み直す） ---------- */
const listeners = new Set()
let cache = { backend: null, days: null, notes: null, error: null, loading: false }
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
const DEMO_KEY = 'ld_demo_v1'
const demoDb = () => JSON.parse(localStorage.getItem(DEMO_KEY) || '{}')
async function demoDays() {
  const d = demoDb()
  if (!d.diary_days) { const { buildDiaryDemo } = await import('./demo.js'); d.diary_days = buildDiaryDemo(d); localStorage.setItem(DEMO_KEY, JSON.stringify(d)) }
  return d.diary_days
}
const toMap = rows => new Map(rows.map(r => [r.date, r]))
// LifeLog のメモ（tb_memos）を日付ごとに。読むだけ
const notesByDay = memos => { const m = new Map(); for (const x of memos || []) { const k = dayKey(new Date(x.created_at)); if (!m.has(k)) m.set(k, []); m.get(k).push(x) } return m }

async function load() {
  const b = S.backend
  cache = { backend: b, days: null, notes: null, error: null, loading: true }; ping()
  try {
    if (b.demo) { cache.days = toMap(await demoDays()); cache.notes = notesByDay(demoDb().lifelog?.memos) }
    else {
      const [rows, memos] = await Promise.all([
        fetchAll(() => sb.from(T).select(SEL).order('date')),
        fetchAll(() => sb.from('tb_memos').select('id,content,created_at').order('created_at')).catch(() => []),
      ])
      cache.days = toMap(rows.map(r => ({ ...r, far_km: r.far_km == null ? null : Number(r.far_km), spread_km: r.spread_km == null ? null : Number(r.spread_km) })))
      cache.notes = notesByDay(memos)
    }
  } catch (e) { console.error(e); cache.error = e.message || String(e) }
  cache.loading = false; ping()
}
// { days: Map(日付 → 行), notes: Map(日付 → LifeLog のメモ), error, loading }。days は null のあいだ読み込み中
export function useDiary() {
  const s = useStore()
  const [, set] = useState(0)
  useEffect(() => { const f = () => set(x => x + 1); listeners.add(f); return () => listeners.delete(f) }, [])
  useEffect(() => { if (s.ready && s.backend && cache.backend !== s.backend && !cache.loading) load() }, [s.ready, s.backend])
  return cache.backend === s.backend ? cache : { days: null, notes: null, error: null, loading: true }
}
export const reloadDiary = () => { if (S.backend) load() }

/* ---------- 自分のメモ ---------- */
// 場所の記録がない日のメモを消したら、行ごと消す
export async function saveMemo(date, memo) {
  const b = S.backend, days = cache.days
  if (!days) return false
  if (net.offline && !b.demo) { toast('オフラインのため保存できません。電波が戻ってからもう一度どうぞ', 'error'); return false }
  const prev = days.get(date), text = String(memo || '').replace(/\s+$/, '')
  if (!prev && !text) return true
  const drop = !text && !(prev.imported_at || prev.place || prev.photos)
  // 画面が変化に気づけるように、Map は作り直す
  const next = new Map(days)
  if (drop) next.delete(date); else next.set(date, { ...(prev || { date }), memo: text, updated_at: nowIso() })
  cache.days = next; ping()
  try {
    if (b.demo) {
      const d = demoDb(), list = d.diary_days || [], i = list.findIndex(r => r.date === date)
      if (drop) { if (i >= 0) list.splice(i, 1) } else if (i >= 0) { list[i] = { ...list[i], memo: text } } else list.push({ date, memo: text })
      d.diary_days = list; localStorage.setItem(DEMO_KEY, JSON.stringify(d))
    } else if (drop) {
      const { error } = await sb.from(T).delete().eq('date', date); if (error) throw error
    } else {
      const { error } = await sb.from(T).upsert({ user_id: b.userId, date, memo: text, updated_at: nowIso() }, { onConflict: 'user_id,date' }); if (error) throw error
    }
    return true
  } catch (e) {
    console.error(e)
    if (cache.days === next) cache.days = days
    ping(); toast('保存に失敗しました: ' + (e?.message || e), 'error'); return false
  }
}

/* ---------- 場所の取り込み（日付が同じ行は場所の列だけ上書き。メモは残す） ---------- */
export async function importPlaces(rows, onProgress) {
  const b = S.backend, now = nowIso()
  const clean = rows.map(r => { const o = { date: r.date }; for (const k of PLACE_COLS) o[k] = NUM_COLS.has(k) ? (r[k] ?? null) : (r[k] || ''); return o })
  if (b.demo) {
    const d = demoDb(), m = new Map((d.diary_days || []).map(r => [r.date, r]))
    for (const r of clean) m.set(r.date, { ...(m.get(r.date) || {}), ...r, imported_at: now })
    d.diary_days = [...m.values()].sort((a, c) => a.date.localeCompare(c.date)); localStorage.setItem(DEMO_KEY, JSON.stringify(d))
    onProgress?.(clean.length)
  } else {
    for (let i = 0; i < clean.length; i += 500) {
      const part = clean.slice(i, i + 500).map(r => ({ ...r, user_id: b.userId, imported_at: now, updated_at: now }))
      const { error } = await sb.from(T).upsert(part, { onConflict: 'user_id,date' })
      if (error) throw error
      onProgress?.(Math.min(clean.length, i + 500))
    }
  }
  await load()
}

/* ---------- 「日別の居場所」の表（写真の位置情報・Google タイムラインから作ったもの）の読み取り ---------- */
// 見出し：日付, 曜日, 主な滞在地, 訪れた市区町村（時系列）, 自宅・職場, 自宅からの最遠距離(km)※, 最遠地点(30km超), 主な移動手段, 写真枚数（カメラロール）, 根拠, 写真の撮影地の広がり(km)
const normHead = t => String(t ?? '').replace(/[﻿​"'\s　※]/g, '').replace(/（/g, '(').replace(/）/g, ')').toLowerCase()
const HEADS = {
  date: /^(日付|日にち|date)$/, place: /^(主な滞在地|滞在地|場所|place)$/, route: /^(訪れた(市区町村|場所).*|route)$/, home_work: /^(自宅・職場|home_?work)$/,
  far_km: /^(自宅からの)?最遠距離.*|^far_?km$/, far_place: /^最遠地点.*|^far_?place$/, transport: /^(主な)?移動手段$|^transport$/,
  photos: /^写真(の)?枚数.*|^photos$/, spread_km: /撮影地の広がり|^spread_?km$/, source: /^(根拠|source)$/,
}
const headIndex = row => { const h = row.map(normHead); const idx = {}; for (const [k, re] of Object.entries(HEADS)) idx[k] = h.findIndex(t => re.test(t)); return idx }
// 見出しの行（日付と主な滞在地がある行）。なければ -1
export function findHeader(grid) {
  for (let i = 0; i < Math.min(10, grid?.length || 0); i++) { const x = headIndex(grid[i]); if (x.date >= 0 && x.place >= 0) return i }
  return -1
}
// Excel の日付（シリアル値）・「2019/12/1」「2019-12-01」を YYYY-MM-DD に
export function toDateKey(v) {
  if (v == null || v === '') return null
  if (v instanceof Date && !isNaN(v)) return dayKey(v)
  if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v).trim())) {
    const n = Math.floor(Number(v)); if (n < 1 || n > 80000) return null
    const d = new Date(Date.UTC(1899, 11, 30) + n * 864e5)
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  }
  const x = /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/.exec(String(v).trim())
  if (!x) return null
  const k = `${x[1]}-${pad(+x[2])}-${pad(+x[3])}`, d = keyToDate(k)
  return dayKey(d) === k ? k : null
}
const toNum = v => { if (v == null || v === '') return null; const n = Number(String(v).replace(/[,\s]/g, '')); return isNaN(n) ? null : n }
// grid は行の配列（セルは値そのもの）。{ rows, bad: 読めなかった行番号 }
export function parsePlaces(grid) {
  const hdr = findHeader(grid)
  if (hdr < 0) return { rows: [], bad: [] }
  const idx = headIndex(grid[hdr])
  const rows = new Map(), bad = []
  for (let i = hdr + 1; i < grid.length; i++) {
    const row = grid[i] || []
    if (!row.some(c => c != null && c !== '')) continue
    const g = k => (idx[k] >= 0 ? row[idx[k]] : null)
    const date = toDateKey(g('date'))
    if (!date) { bad.push(i + 1); continue }
    const t = k => String(g(k) ?? '').trim()
    rows.set(date, {
      date, place: t('place'), route: t('route'), home_work: t('home_work'), far_km: toNum(g('far_km')), far_place: t('far_place'),
      transport: t('transport'), photos: toNum(g('photos')), spread_km: toNum(g('spread_km')), source: t('source'),
    })
  }
  return { rows: [...rows.values()].sort((a, b) => a.date.localeCompare(b.date)), bad }
}
// .xlsx は SheetJS（公式 CDN）をそのときだけ読み込む。CSV もこれで読める。全行を読む（日別の表は5,000行を超えるため）
const SHEETJS = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs'
export async function readSheets(file) {
  const XLSX = await import(SHEETJS)
  const buf = await file.arrayBuffer()
  const wb = /\.(csv|tsv|txt)$/i.test(file.name) ? XLSX.read(new TextDecoder().decode(buf), { type: 'string', raw: true }) : XLSX.read(buf)
  return wb.SheetNames.map(name => ({ name, grid: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false }) }))
}

/* ---------- 表示の補助 ---------- */
const JP = /^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)(.*)$/
export const isJapan = p => JP.test(String(p || ''))
// マスに出す短い名前：「東京都新宿区」→「新宿区」、「北海道札幌市北区」→「札幌市」、「長野県北安曇郡白馬村」→「白馬村」、「フランス・Paris（Ile-de-France）」→「フランス・Paris」
export function shortPlace(p) {
  if (!p) return ''
  const s = String(p).replace(/（[^）]*）|\([^)]*\)/g, '').trim()
  const jp = JP.exec(s)
  if (jp) {
    let r = jp[2] || jp[1]
    r = r.replace(/^.+?郡(?=.+[町村]$)/, '')
    const m = /^(.+?市)(.+区)$/.exec(r)
    return m ? m[1] : r
  }
  return s.length > 14 ? s.split('・')[0] : s
}
export const shortRoute = r => String(r || '').split(/\s*→\s*/).filter(Boolean).map(shortPlace).join(' → ')
// 色分け：far=遠出（自宅から30km超・旅の記録の日）、abroad=海外での遠出、near=近場・自宅、photo=写真だけ（場所なし）
export function dayKind(row, trips) {
  const far = (row?.far_km ?? 0) >= 30 || !!trips?.length
  if (far) return row?.place && !isJapan(row.place) ? 'abroad' : 'far'
  if (row?.place) return 'near'
  if (row?.photos) return 'photo'
  return ''
}
// 旅の記録（行った旅・日付まで分かるもの）を日付ごとに
export function tripsByDay(trips) {
  const m = new Map()
  for (const t of trips || []) {
    if (t.status !== 'done' || !t.start_date || (t.date_precision && t.date_precision !== 'day')) continue
    const end = t.end_date && t.end_date >= t.start_date ? t.end_date : t.start_date
    for (let d = keyToDate(t.start_date), n = 0; dayKey(d) <= end && n < 120; d.setDate(d.getDate() + 1), n++) {
      const k = dayKey(d); if (!m.has(k)) m.set(k, []); m.get(k).push(t)
    }
  }
  return m
}

/* ---------- 歩数・睡眠の全期間（色分け用）。ふだんの健康データは直近400日だけなので、日記では項目を1つに絞って全部読む ---------- */
const hcache = new Map() // metric → { backend, map: Map(日付 → 値) | null, error }
export function useDiaryHealth(metric) {
  const s = useStore()
  const [, set] = useState(0)
  useEffect(() => {
    if (!s.ready || !s.backend) return
    const c = hcache.get(metric)
    if (c && c.backend === s.backend) return
    const b = s.backend, me = { backend: b, map: null, error: null }
    hcache.set(metric, me)
    ;(async () => {
      try {
        const rows = b.demo ? (await b.health(new Date(2000, 0, 1))).filter(x => x.metric === metric)
          : await fetchAll(() => sb.from('health_metrics_daily').select('day,value').eq('metric', metric).order('day'))
        const m = new Map(); for (const x of rows) { const v = Number(x.value); if (v > 0) m.set(x.day, v) }
        me.map = m
      } catch (e) { console.error(e); me.error = e.message || String(e); me.map = new Map() }
      set(x => x + 1)
    })()
  }, [s.ready, s.backend, metric])
  const c = hcache.get(metric)
  return c && c.backend === s.backend ? c.map : null
}
