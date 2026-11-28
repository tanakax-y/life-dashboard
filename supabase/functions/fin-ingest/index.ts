// fin-ingest: Gmail のカード利用通知（Google Apps Script で読み取ったもの）などから、支出の明細を受け取る Edge Function
// 認証はヘッダ x-ingest-token（LifeDashboard の お金 → 取り込み → Gmail で発行。DB にはハッシュだけ保存）。JWT 検証はオフでデプロイする。
//
// 本文：{ "items": [ { "date": "2026-11-27", "amount": 1234, "merchant": "AMAZON.CO.JP", "account": "三井住友カード",
//                    "external_id": "gmail:<messageId>:0", "memo": "" } ] }
//   amount は使った金額（正の数）。返金・取消はマイナスで送る。保存するときは符号を反転（支出＝マイナス）
//   external_id が同じものは2回目以降は無視（あとで画面で直した分類を上書きしない）
//   店名は LifeDashboard の自動分類ルール（ld_fin_settings.rules）で分類・項目をつける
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
const norm = (s: unknown) => String(s ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim()
type Rule = { match?: string, category_id?: string | null, item?: string, regex?: boolean }
function applyRules(merchant: string, rules: Rule[]) {
  const m = norm(merchant)
  for (const r of rules) {
    if (!r?.match) continue
    let hit = false
    try { hit = r.regex ? new RegExp(r.match, 'i').test(m) : m.toLowerCase().includes(norm(r.match).toLowerCase()) } catch { hit = false }
    if (hit) return { category_id: r.category_id || null, item: r.item || '' }
  }
  return null
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const token = req.headers.get('x-ingest-token') ?? ''
  if (!token.startsWith('ldf_')) return json({ error: 'missing x-ingest-token' }, 401)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const hash = await sha256(token)
  const { data: tok, error: te } = await admin.from('ld_fin_ingest_tokens').select('user_id').eq('token_hash', hash).maybeSingle()
  if (te) return json({ error: 'lookup failed' }, 500)
  if (!tok) return json({ error: 'invalid token' }, 401)

  let body: any
  try { body = await req.json() } catch { return json({ error: 'invalid json' }, 400) }
  const list = Array.isArray(body) ? body : Array.isArray(body?.items) ? body.items : null
  if (!list) return json({ error: 'items がありません' }, 400)
  if (list.length > 500) return json({ error: 'too many items (max 500)' }, 413)

  const { data: set } = await admin.from('ld_fin_settings').select('rules').eq('user_id', tok.user_id).maybeSingle()
  const rules: Rule[] = Array.isArray(set?.rules) ? set.rules : []
  const now = new Date().toISOString()
  const rows = new Map<string, Record<string, unknown>>()
  const bad: string[] = []
  for (const it of list) {
    const date = String(it?.date ?? '').slice(0, 10)
    const amt = Number(String(it?.amount ?? '').replace(/[,円¥\s]/g, ''))
    const ext = String(it?.external_id ?? '').slice(0, 200)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isFinite(amt) || amt === 0 || !ext) { bad.push(ext || date); continue }
    const merchant = norm(it?.merchant).slice(0, 200)
    const r = applyRules(merchant, rules)
    rows.set(ext, {
      user_id: tok.user_id, date, amount: -amt, merchant, account: norm(it?.account).slice(0, 100), memo: norm(it?.memo).slice(0, 500),
      category_id: r?.category_id ?? null, item: r?.item ?? '', source: 'gmail', external_id: ext, excluded: false, updated_at: now,
    })
  }
  let saved = 0
  if (rows.size) {
    const { data, error } = await admin.from('ld_fin_transactions').upsert([...rows.values()], { onConflict: 'user_id,external_id', ignoreDuplicates: true }).select('id')
    if (error) return json({ error: error.message }, 500)
    saved = data?.length ?? 0
  }
  await admin.from('ld_fin_ingest_tokens').update({ last_used_at: now }).eq('token_hash', hash)
  return json({ ok: true, received: list.length, saved, duplicates: rows.size - saved, skipped: bad })
})
