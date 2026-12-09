// 日ごとの数字（docs/redesign-2026-12.md 5-2・6-4）：ビュー ld_day_summary を1回だけ読み、日記マトリックス・その日のページ・年表が同じものを使う
// 1日1行：study_min（Studyplus）・book_min（そのうち書籍）・spend（日々の支出）・income・steps・sleep_h・weight_kg・active_kcal・place・far_km・photos
import { useState, useEffect, hours, round } from './lib.js'
import { sb, useStore } from './store.js'

const SEL = 'date,study_min,book_min,spend,income,steps,sleep_h,weight_kg,active_kcal,place,far_km,photos'
const NUM = ['study_min', 'book_min', 'spend', 'income', 'steps', 'sleep_h', 'weight_kg', 'active_kcal', 'far_km', 'photos']

// 数字の見せ方と色（日記の色の切り替え・その日のページで同じものを使う）
export const DAY_METRICS = {
  study_min: { label: '勉強', hint: 'Studyplus の1日の勉強時間', fmt: m => hours(m), color: 'var(--s3)' },
  spend: { label: '支出', hint: '明細の日々の支出（月まとめの取り込みは除く）', fmt: v => `${Math.round(v).toLocaleString()}円`, color: 'var(--s8)' },
  steps: { label: '歩数', hint: 'ヘルスケアの歩数', fmt: v => `${Math.round(v).toLocaleString()}歩`, color: 'var(--s6)' },
  sleep_h: { label: '睡眠', hint: 'ヘルスケアの睡眠時間', fmt: v => `${round(v, 1)}h`, color: 'var(--s7)' },
  weight_kg: { label: '体重', hint: 'ヘルスケアの体重', fmt: v => `${round(v, 1)}kg`, color: 'var(--s1)' },
  income: { label: '収入', hint: '明細の入金', fmt: v => `${Math.round(v).toLocaleString()}円`, color: 'var(--s2)' },
}

async function fetchAll(make) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999)
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) return out
  }
}

// デモ：デモのデータ（Studyplus・明細・ヘルスケア・日記）から同じ形を作る
async function demoRows(b) {
  // まだ作っていないデモの部分（家計・Studyplus・日記）を先に作る
  await b.loadFin?.()
  { const d0 = JSON.parse(localStorage.getItem('ld_demo_v1') || '{}'), dm = await import('./demo.js'); let ch = false
    if (!d0.studyplus_records) { d0.studyplus_records = dm.buildStudyplusDemo(); ch = true }
    if (!d0.diary_days) { d0.diary_days = dm.buildDiaryDemo(d0); ch = true }
    if (ch) localStorage.setItem('ld_demo_v1', JSON.stringify(d0)) }
  let d = {}; try { d = JSON.parse(localStorage.getItem('ld_demo_v1') || '{}') } catch { }
  const m = new Map(), row = k => { if (!m.has(k)) m.set(k, { date: k }); return m.get(k) }
  const add = (k, f, v) => { const r = row(k); r[f] = (r[f] || 0) + v }
  for (const r of d.studyplus_records || []) if (r.duration_sec > 0) { add(r.date, 'study_min', r.duration_sec / 60); if (['書籍', 'amazon'].includes(r.material_type)) add(r.date, 'book_min', r.duration_sec / 60) }
  const cats = Object.fromEntries((d.ld_fin_categories || []).map(c => [c.id, c]))
  for (const t of d.ld_fin_transactions || []) {
    const a = Number(t.amount) || 0
    if (a < 0 && (t.item || (cats[t.category_id]?.daily && !t.excluded && t.source !== 'excel'))) add(t.date, 'spend', -a)
    if (a > 0 && !t.excluded) add(t.date, 'income', a)
  }
  const HM = { steps: 'steps', sleep_hours: 'sleep_h', weight_kg: 'weight_kg', active_kcal: 'active_kcal' }
  for (const h of d.health || []) if (HM[h.metric] && Number(h.value) > 0) row(h.day)[HM[h.metric]] = Number(h.value)
  for (const x of d.diary_days || []) Object.assign(row(x.date), { place: x.place, far_km: x.far_km, photos: x.photos })
  return [...m.values()]
}

let cache = { backend: null, map: null, error: null, loading: false }
const listeners = new Set()
async function load(b) {
  cache = { backend: b, map: null, error: null, loading: true }
  try {
    const rows = b.demo ? await demoRows(b) : await fetchAll(() => sb.from('ld_day_summary').select(SEL).order('date'))
    const map = new Map()
    for (const r of rows) { for (const k of NUM) if (r[k] != null) r[k] = Number(r[k]); map.set(r.date, r) }
    cache.map = map
  } catch (e) { console.error(e); cache.error = e.message || String(e); cache.map = new Map() }
  cache.loading = false
  for (const f of listeners) f()
}
// 取り込みのあとなどに読み直す
export function reloadDaySummary() { if (cache.backend) load(cache.backend) }

// Map(日付 → 1日の行)。読み込み中は null
export function useDaySummary() {
  const s = useStore()
  const [, set] = useState(0)
  useEffect(() => { const f = () => set(x => x + 1); listeners.add(f); return () => listeners.delete(f) }, [])
  useEffect(() => { if (s.ready && s.backend && cache.backend !== s.backend && !cache.loading) load(s.backend) }, [s.ready, s.backend])
  return cache.backend === s.backend ? cache.map : null
}
// 1つの数字だけの Map(日付 → 値)（0 より大きい日だけ）
export function metricMap(sum, key) {
  if (!sum) return null
  const m = new Map(); for (const [k, r] of sum) if (r[key] > 0) m.set(k, r[key])
  return m
}
