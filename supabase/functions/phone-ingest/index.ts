// phone-ingest: iPhone の「ショートカット」の個人用オートメーション（アプリを開いた／閉じた）から、アプリの開閉を受け取る Edge Function
// 認証はヘルスケア連携と同じキー（ヘッダ x-ingest-token。ldh_ で始まる。DB の health_ingest_tokens にはハッシュだけ）。
// Supabase の JWT 検証はオフでデプロイする：supabase functions deploy phone-ingest --no-verify-jwt
//
// 受け付ける本文（どれでも可）
//   1) { "text": "YouTube 開いた" }            ← ショートカットの入力（テキスト）をそのまま送る形。「閉じた」も同じ
//   2) { "app": "YouTube", "event": "open" }   ← event は open / close（開いた・閉じた でも可）
//   3) { "events": [ { "app": "YouTube", "event": "close", "at": "2026-12-01T21:03:00+09:00" } ] }
//   4) 本文がただの文字列「YouTube 開いた」
//   5) { "date": "2026-12-26", "screen_time": "YouTube,1234\nSafari,300" }
//      ← スクリーンタイムの1日分。1行に「アプリ名,継続時間(秒)」。screen_time_raw に1日1行で保存し、同じ日を送り直すと置き換える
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

// ── スクリーンタイム（1日分）──
// 「2026-12-26」「2026/12/26」「2026年12月26日」（うしろに時刻が付いてもよい）→ 2026-12-26
function dayOf(v: unknown) {
  const m = norm(v).match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?!\d)/)
  if (!m) return null
  const day = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  const t = new Date(`${day}T00:00:00Z`)
  return isFinite(t.getTime()) && t.toISOString().slice(0, 10) === day ? day : null
}
// 「1234」「1,234」「1234.5秒」「1:02:03」「1時間2分3秒」→ 秒。1日（86400秒）を超えるものは単位違いとみなして受け付けない
function secondsOf(v: string) {
  const x = v.replace(/\s+/g, '')
  let n = NaN, m
  if (/^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?秒?$/.test(x)) n = Number(x.replace(/[,秒]/g, ''))
  else if ((m = x.match(/^(\d+):([0-5]\d):([0-5]\d)$/))) n = +m[1] * 3600 + +m[2] * 60 + +m[3]
  else if (x && (m = x.match(/^(?:(\d+)時間)?(?:(\d+)分)?(?:(\d+)秒)?$/))) n = +(m[1] ?? 0) * 3600 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0)
  return n >= 0 && n <= 86400 ? Math.round(n) : null
}
// 1行「アプリ名,継続時間」。アプリ名にカンマが入っていてもよいように、うしろから区切る
function parseUsage(line: string) {
  const m = line.match(/^(.+?)\s*[,、\t]\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?秒?|[^,、\t]+)$/)
  if (!m) return null
  const app = norm(m[1]).slice(0, 80), sec = secondsOf(m[2])
  return app && sec != null ? { app, sec } : null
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

  // スクリーンタイムの1日分（screen_time があるときだけ。開閉の記録とは別の表に入れる）
  if (body && typeof body === 'object' && !Array.isArray(body) && 'screen_time' in body) {
    const text = (Array.isArray(body.screen_time) ? body.screen_time.join('\n') : String(body.screen_time ?? '')).normalize('NFKC')
    if (text.length > 20000) return json({ error: 'スクリーンタイムの文字が長すぎます（2万文字まで）' }, 413)
    const lines = text.split(/\r\n|\r|\n/).map((l: string) => l.trim()).filter(Boolean)
    const usage: { app: string, sec: number }[] = []
    const skipped: string[] = []
    for (const l of lines) { const u = parseUsage(l); u ? usage.push(u) : skipped.push(l.slice(0, 60)) }
    if (!usage.length) return json({ error: 'screen_time は1行に「アプリ名,継続時間(秒)」の形で送ってください', skipped: skipped.slice(0, 5) }, 400)
    // 日付は、日本時間のきょうまで・35日前から
    const day = dayOf(body.date)
    const jst = (ms: number) => new Date(ms + 9 * 36e5).toISOString().slice(0, 10)
    if (!day) return json({ error: 'date は 2026-12-26 の形で送ってください' }, 400)
    if (day > jst(Date.now()) || day < jst(Date.now() - 35 * 864e5)) return json({ error: `date が範囲外です（35日前〜きょう）：${day}` }, 400)
    const total_min = Math.round(usage.reduce((a, u) => a + u.sec, 0) / 60)
    // 「テスト,60」だけのときは、保存せずに受け取れたことだけを返す
    if (usage.every(u => /^(テスト|test)$/i.test(u.app))) return json({ ok: true, saved: 0, test: true, date: day, message: 'テストを受け取りました。キーと送り方は正しく設定できています（テストは保存しません）' })
    const at = new Date().toISOString()
    const { error } = await admin.from('screen_time_raw').upsert(
      { user_id: tok.user_id, target_date: day, body: usage.map(u => `${u.app},${u.sec}`).join('\n'), updated_at: at },
      { onConflict: 'user_id,target_date' })
    if (error) return json({ error: error.message }, 500)
    await admin.from('health_ingest_tokens').update({ last_used_at: at }).eq('token_hash', hash)
    return json({ ok: true, date: day, saved: usage.length, total_min, skipped })
  }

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
