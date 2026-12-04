// health-ingest: iPhone の「ショートカット」や Health Auto Export などから、ヘルスケアの日次データを受け取る Edge Function
// 認証はヘッダ x-ingest-token（LifeDashboard の設定で発行。DB にはハッシュだけ保存）。Supabase の JWT 検証はオフでデプロイする。
//
// 受け付ける本文（どれでも可）
//   1) { "date": "2026-11-27", "metrics": { "steps": 8123, "sleep_hours": 6.8 } }
//   2) { "rows": [ { "day": "2026-11-27", "metric": "steps", "value": 8123 } ] }
//   3) [ { "day": "2026-11-27", "metric": "steps", "value": 8123 } ]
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
  if (Array.isArray(body)) for (const r of body) push(r?.day ?? r?.date, r?.metric, r?.value, r?.source)
  else if (Array.isArray(body?.rows)) for (const r of body.rows) push(r?.day ?? r?.date, r?.metric, r?.value, r?.source ?? body.source)
  else if (body?.metrics && typeof body.metrics === 'object') for (const [m, v] of Object.entries(body.metrics)) push(body.date ?? body.day, m, v, body.source)
  else return json({ error: 'unknown body format' }, 400)

  const rows = [...byKey.values()]
  if (rows.length > 2000) return json({ error: 'too many rows (max 2000)' }, 413)
  if (rows.length) {
    const { error } = await admin.from('health_metrics_daily').upsert(rows, { onConflict: 'user_id,day,metric' })
    if (error) return json({ error: error.message }, 500)
  }
  await admin.from('health_ingest_tokens').update({ last_used_at: now }).eq('token_hash', hash)
  return json({ ok: true, saved: rows.length, skipped: bad })
})
