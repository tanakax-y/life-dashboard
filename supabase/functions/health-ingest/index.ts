// health-ingest: iPhone の「ショートカット」や Health Auto Export などから、ヘルスケアの日次データを受け取る Edge Function
// 認証はヘッダ x-ingest-token（LifeDashboard の設定で発行。DB にはハッシュだけ保存）。Supabase の JWT 検証はオフでデプロイする。
//
// 受け付ける本文（どれでも可）
//   1) { "date": "2026-11-27", "metrics": { "steps": 8123, "sleep_hours": 6.8 } }
//   2) { "rows": [ { "day": "2026-11-27", "metric": "steps", "value": 8123 } ] }
//   3) [ { "day": "2026-11-27", "metric": "steps", "value": 8123 } ]
//   4) Health Auto Export の JSON（「健康指標の一括エクスポート」を日ごと・v2・JSON で書き出したもの）
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-ingest-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const UNITS: Record<string, string> = {
  steps: '歩', sleep_hours: 'h', weight_kg: 'kg', body_fat_pct: '%', resting_hr: 'bpm', hrv_ms: 'ms',
  active_kcal: 'kcal', exercise_min: '分', stand_hours: 'h', walking_km: 'km', mindful_min: '分',
  blood_pressure_sys: 'mmHg', blood_pressure_dia: 'mmHg', vo2max: 'ml/kg/min',
}
// Health Auto Export の指標名 → こちらの名前と、単位の直し方
type Conv = [string, (v: number, u: string) => number]
const same = (v: number) => v
const kcal = (v: number, u: string) => u === 'kj' ? v / 4.184 : v
const km = (v: number, u: string) => u === 'm' ? v / 1000 : u === 'mi' ? v * 1.609344 : v
const cm = (v: number, u: string) => u === 'm' ? v * 100 : u === 'in' ? v * 2.54 : v
const kg = (v: number, u: string) => u === 'lb' ? v * 0.45359237 : v
// 単位が % なら そのまま（0.6% のような小さい値を 60% にしない）。単位なしの 0〜1 だけ 100 倍する
const pct = (v: number, u = '') => u.includes('%') ? v : v <= 1 ? v * 100 : v
const kmh = (v: number, u: string) => u === 'm/s' ? v * 3.6 : u === 'mi/hr' ? v * 1.609344 : v
const HAE: Record<string, Conv> = {
  step_count: ['steps', same], walking_running_distance: ['walking_km', km], active_energy: ['active_kcal', kcal],
  basal_energy_burned: ['basal_kcal', kcal], flights_climbed: ['flights', same], apple_exercise_time: ['exercise_min', same],
  apple_stand_time: ['stand_min', same], heart_rate: ['heart_rate', same], resting_heart_rate: ['resting_hr', same],
  walking_heart_rate_average: ['walking_hr', same], heart_rate_variability: ['hrv_ms', same],
  blood_oxygen_saturation: ['spo2_pct', pct], respiratory_rate: ['respiratory_rate', same], vo2_max: ['vo2max', same],
  walking_speed: ['walking_speed_kmh', kmh], walking_step_length: ['step_length_cm', cm],
  walking_double_support_percentage: ['double_support_pct', pct], walking_asymmetry_percentage: ['walking_asymmetry_pct', pct],
  weight_body_mass: ['weight_kg', kg], body_fat_percentage: ['body_fat_pct', pct], body_mass_index: ['bmi', same],
  lean_body_mass: ['lean_mass_kg', kg], height: ['height_cm', cm], mindful_minutes: ['mindful_min', same],
  dietary_energy: ['diet_kcal', kcal], protein: ['protein_g', same], total_fat: ['fat_g', same], saturated_fat: ['sat_fat_g', same],
  carbohydrates: ['carbs_g', same], dietary_sugar: ['sugar_g', same], fiber: ['fiber_g', same], dietary_water: ['water_ml', same],
  sodium: ['sodium_mg', same], calcium: ['calcium_mg', same], iron: ['iron_mg', same], vitamin_a: ['vitamin_a_ug', same],
  thiamin: ['thiamin_mg', same], riboflavin: ['riboflavin_mg', same], vitamin_c: ['vitamin_c_mg', same], vitamin_e: ['vitamin_e_mg', same],
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'content-type': 'application/json' } })
async function sha256(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const token = req.headers.get('x-ingest-token') ?? ''
  if (!token.startsWith('ldh_')) return json({ error: 'missing x-ingest-token' }, 401)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const hash = await sha256(token)
  const { data: tok, error: te } = await admin.from('health_ingest_tokens').select('user_id').eq('token_hash', hash).maybeSingle()
  if (te) return json({ error: 'lookup failed' }, 500)
  if (!tok) return json({ error: 'invalid token' }, 401)

  let body: any
  try { body = await req.json() } catch { return json({ error: 'invalid json' }, 400) }

  // 同じ日×指標が1回の送信に複数あると upsert が失敗するので、後のものを残す
  const byKey = new Map<string, { user_id: string, day: string, metric: string, value: number, unit: string, source: string, updated_at: string }>()
  const bad: string[] = []
  const now = new Date().toISOString()
  const push = (day: unknown, metric: unknown, value: unknown, source: unknown = 'ios') => {
    const d = String(day ?? '').slice(0, 10), m = String(metric ?? '').trim().toLowerCase()
    // ショートカットは「4,878 歩」「28.9%」「[81.4]」のように単位や記号つきで送ってくることがあるので、最初の数字を取り出す
    const one = Array.isArray(value) ? value[0] : value
    const raw = String(one ?? '').replace(/,/g, '').trim()
    const hit = raw.match(/-?\d+(\.\d+)?(e-?\d+)?/i), v = hit ? Number(hit[0]) : NaN
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^[a-z0-9_]{1,40}$/.test(m) || !isFinite(v)) { bad.push(`${d}/${m}=${raw.slice(0, 30)}`); return }
    byKey.set(`${d}|${m}`, { user_id: tok.user_id, day: d, metric: m, value: v, unit: UNITS[m] ?? '', source: String(source || 'ios').slice(0, 40), updated_at: now })
  }
  // 4) Health Auto Export の JSON（v2）: { data: { metrics: [ { name, units, data: [ { date, qty | Avg | systolic ... } ] } ] } }
  const hae = body?.data?.metrics ?? body?.metrics
  if (Array.isArray(hae)) {
    for (const m of hae) {
      const name = String(m?.name ?? ''), units = String(m?.units ?? '').toLowerCase()
      const conv = HAE[name]
      for (const r of Array.isArray(m?.data) ? m.data : []) {
        const day = String(r?.date ?? '').slice(0, 10)
        if (name === 'blood_pressure') { push(day, 'blood_pressure_sys', r?.systolic, 'hae'); push(day, 'blood_pressure_dia', r?.diastolic, 'hae'); continue }
        if (name === 'sleep_analysis') { const h = r?.totalSleep ?? r?.asleep; if (h != null) push(day, 'sleep_hours', units === 'min' ? Number(h) / 60 : h, 'hae'); continue }
        if (!conv) { bad.push(`${day}/${name}（未対応）`); continue }
        const raw = r?.qty ?? r?.Avg ?? r?.avg
        if (raw == null || !isFinite(Number(raw))) { bad.push(`${day}/${name}=`); continue }
        push(day, conv[0], conv[1](Number(raw), units), 'hae')
      }
    }
  }
  else if (Array.isArray(body)) for (const r of body) push(r?.day ?? r?.date, r?.metric, r?.value, r?.source)
  else if (Array.isArray(body?.rows)) for (const r of body.rows) push(r?.day ?? r?.date, r?.metric, r?.value, r?.source ?? body.source)
  else if (body?.metrics && typeof body.metrics === 'object') for (const [m, v] of Object.entries(body.metrics)) push(body.date ?? body.day, m, v, body.source)
  else return json({ error: 'unknown body format', keys: Object.keys(body ?? {}).slice(0, 10) }, 400)

  const rows = [...byKey.values()]
  if (rows.length > 2000) return json({ error: 'too many rows (max 2000)' }, 413)
  if (rows.length) {
    const { error } = await admin.from('health_metrics_daily').upsert(rows, { onConflict: 'user_id,day,metric' })
    if (error) return json({ error: error.message }, 500)
  }
  await admin.from('health_ingest_tokens').update({ last_used_at: now }).eq('token_hash', hash)
  return json({ ok: true, saved: rows.length, skipped: bad })
})
