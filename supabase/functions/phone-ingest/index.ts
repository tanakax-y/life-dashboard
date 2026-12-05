// phone-ingest: iPhone の「ショートカット」の個人用オートメーション（アプリを開いた／閉じた）から、アプリの開閉を受け取る Edge Function
// 認証はヘルスケア連携と同じキー（ヘッダ x-ingest-token。ldh_ で始まる。DB の health_ingest_tokens にはハッシュだけ）。
// Supabase の JWT 検証はオフでデプロイする：supabase functions deploy phone-ingest --no-verify-jwt
//
// 受け付ける本文（どれでも可）
//   1) { "text": "YouTube 開いた" }            ← ショートカットの入力（テキスト）をそのまま送る形。「閉じた」も同じ
//   2) { "app": "YouTube", "event": "open" }   ← event は open / close（開いた・閉じた でも可）
//   3) { "events": [ { "app": "YouTube", "event": "close", "at": "2026-12-01T21:03:00+09:00" } ] }
//   4) 本文がただの文字列「YouTube 開いた」
// アプリ名が「テスト」のものは、受け取れたことだけを返して保存しない（ショートカットの動作確認用）
// 時刻はふだん受け取った時刻。at を送ったときは、7日前〜いまの範囲だけ受け付ける。
// 使用時間の計算（開いてから閉じるまで）は DB の関数 ld_phone_usage() が行う。ここでは1回ずつ記録するだけ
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
const OPEN = /^(open|opened|開いた|開く|開いている|開いたとき|起動|起動した)$/i
const CLOSE = /^(close|closed|閉じた|閉じる|閉じている|閉じたとき|終了|終了した)$/i
const eventOf = (w: unknown) => { const x = norm(w); return OPEN.test(x) ? 'open' : CLOSE.test(x) ? 'close' : null }
// 「YouTube 開いた」「YouTube:open」「YouTube,閉じた」→ アプリ名と開閉。いちばん後ろの語が開閉
function parseText(t: unknown) {
  const s = norm(t)
  const m = s.match(/^(.+?)[\s:：|,、]+(\S+)$/)
  if (!m) return null
  const event = eventOf(m[2])
  return event ? { app: m[1].trim(), event } : null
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

  // 本文は JSON でもただの文字列でもよい（ショートカットの「ファイル」で送ったときなど）
  const raw = await req.text()
  let body: any = raw
  try { body = JSON.parse(raw) } catch { /* 文字列のまま */ }

  const items: { app?: unknown, event?: unknown, text?: unknown, at?: unknown }[] =
    typeof body === 'string' ? [{ text: body }]
    : Array.isArray(body) ? body
    : Array.isArray(body?.events) ? body.events
    : body && typeof body === 'object' ? [body]
    : []
  if (!items.length) return json({ error: 'unknown body format' }, 400)
  if (items.length > 50) return json({ error: 'too many events (max 50)' }, 413)

  const now = Date.now()
  const rows: { user_id: string, app: string, event: string, at: string, source: string }[] = []
  const bad: string[] = []
  let tests = 0
  for (const it of items) {
    const p = it?.text != null && it?.app == null ? parseText(it.text) : { app: norm(it?.app), event: eventOf(it?.event) }
    const app = p?.app ? String(p.app).slice(0, 80) : ''
    if (!p || !app || !p.event) { bad.push(norm(it?.text ?? `${it?.app ?? ''} ${it?.event ?? ''}`).slice(0, 60) || '（空）'); continue }
    // 「テスト 開いた」は、キーと送り方を確かめるためのもの。保存しない
    if (/^(テスト|test)$/i.test(app)) { tests++; continue }
    let at = now
    if (it?.at != null && it.at !== '') {
      const t = new Date(String(it.at)).getTime()
      if (!isFinite(t) || t > now + 5 * 6e4 || t < now - 7 * 864e5) { bad.push(`${app} の時刻`); continue }
      at = t
    }
    rows.push({ user_id: tok.user_id, app, event: p.event, at: new Date(at).toISOString(), source: 'shortcut' })
  }
  if (!rows.length && tests) return json({ ok: true, saved: 0, test: true, message: 'テストを受け取りました。キーと送り方は正しく設定できています（テストは保存しません）' })
  if (!rows.length) return json({ error: '「アプリ名 開いた」「アプリ名 閉じた」の形で送ってください', skipped: bad }, 400)

  const { error } = await admin.from('ld_phone_app_events').insert(rows)
  if (error) return json({ error: error.message }, 500)
  await admin.from('health_ingest_tokens').update({ last_used_at: new Date(now).toISOString() }).eq('token_hash', hash)
  return json({ ok: true, saved: rows.length, skipped: bad })
})
