// world-ingest: 「世の中の予定」の自動更新（毎朝4時のクラウドのルーティン）から、予定を受け取る Edge Function
// 認証はヘッダ x-ingest-token（LifeDashboard の 世の中の予定 → 自動更新 で発行。ldw_ で始まる。DB にはハッシュだけ保存）。JWT 検証はオフでデプロイする。
//
// 本文：{ "events": [ { "key": "ai:google-io-2027", "category": "ai", "title": "Google I/O 2027",
//                      "start_date": "2027-05-18", "end_date": "2027-05-19", "start_time": "02:00", "end_time": null,
//                      "location": "Mountain View / オンライン", "url": "https://io.google/", "org": "Google",
//                      "summary": "Gemini の新モデルの発表が見込まれる", "importance": 3, "certainty": "confirmed" } ],
//        "removed": ["ai:old-key"] }
//   category: politics（政治・地政学）/ ai（AI 業界の発表）/ learn（学べるイベント・セミナー）/ people（友人・親族）
//   時刻は日本時間（HH:MM）。key（external_key）が同じものは上書き。画面で非表示にした印（hidden）と、画面で直した予定（source=manual）は上書きしない
//   removed：中止・誤りとわかった自動の予定の key（自動の予定だけ消す）。終わってから90日を過ぎた自動の予定も消す
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-ingest-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'content-type': 'application/json' } })
async function sha256(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
}
const str = (s: unknown, n: number) => String(s ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, n)
const CATS = new Set(['politics', 'ai', 'learn', 'people'])
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s))
const time = (s: unknown) => { const m = String(s ?? '').match(/^(\d{1,2}):(\d{2})/); return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null }
const url = (s: unknown) => { const u = str(s, 500); try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : '' } catch { return '' } }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const token = req.headers.get('x-ingest-token') ?? ''
  if (!token.startsWith('ldw_')) return json({ error: 'missing x-ingest-token' }, 401)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const hash = await sha256(token)
  const { data: tok, error: te } = await admin.from('ld_world_ingest_tokens').select('user_id').eq('token_hash', hash).maybeSingle()
  if (te) return json({ error: 'lookup failed' }, 500)
  if (!tok) return json({ error: 'invalid token' }, 401)
  const uid = tok.user_id

  let body: any
  try { body = await req.json() } catch { return json({ error: 'invalid json' }, 400) }
  const list = Array.isArray(body) ? body : Array.isArray(body?.events) ? body.events : []
  const removed: string[] = Array.isArray(body?.removed) ? body.removed.map((k: unknown) => str(k, 200)).filter(Boolean).slice(0, 200) : []
  if (list.length > 400) return json({ error: 'too many events (max 400)' }, 413)

  // 画面で直した予定（source=manual）は上書きしない
  const { data: manual } = await admin.from('ld_world_events').select('external_key').eq('user_id', uid).eq('source', 'manual').not('external_key', 'is', null)
  const keep = new Set((manual ?? []).map(r => r.external_key))
  const now = new Date().toISOString()
  const rows = new Map<string, Record<string, unknown>>()
  const bad: string[] = []
  for (const it of list) {
    const key = str(it?.key ?? it?.external_key, 200)
    const cat = str(it?.category, 20)
    const title = str(it?.title, 200)
    const sd = str(it?.start_date ?? it?.date, 10)
    let ed: string | null = str(it?.end_date, 10) || null
    if (!key || !CATS.has(cat) || !title || !isDate(sd)) { bad.push(key || title || '?'); continue }
    if (ed && (!isDate(ed) || ed < sd)) ed = null
    if (keep.has(key)) continue
    const imp = Math.round(Number(it?.importance))
    rows.set(key, {
      user_id: uid, external_key: key, source: 'auto', category: cat, title, start_date: sd, end_date: ed,
      start_time: time(it?.start_time), end_time: time(it?.end_time),
      location: str(it?.location, 200), url: url(it?.url), org: str(it?.org, 100), summary: str(it?.summary, 1000),
      importance: imp >= 1 && imp <= 3 ? imp : 2, certainty: it?.certainty === 'expected' ? 'expected' : 'confirmed',
      recur: '', updated_at: now,
    })
  }
  let saved = 0
  if (rows.size) {
    const { data, error } = await admin.from('ld_world_events').upsert([...rows.values()], { onConflict: 'user_id,external_key' }).select('id')
    if (error) return json({ error: error.message }, 500)
    saved = data?.length ?? 0
  }
  let deleted = 0
  if (removed.length) {
    const { data } = await admin.from('ld_world_events').delete().eq('user_id', uid).eq('source', 'auto').in('external_key', removed).select('id')
    deleted += data?.length ?? 0
  }
  // 終わってから90日を過ぎた自動の予定は片づける
  const old = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10)
  const { data: gone } = await admin.from('ld_world_events').delete().eq('user_id', uid).eq('source', 'auto').lt('start_date', old).or(`end_date.is.null,end_date.lt.${old}`).select('id')
  deleted += gone?.length ?? 0
  await admin.from('ld_world_ingest_tokens').update({ last_used_at: now }).eq('token_hash', hash)
  return json({ ok: true, received: list.length, saved, deleted, skipped: bad })
})
