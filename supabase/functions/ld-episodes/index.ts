// ld-episodes: 学び → 番組 の「回」を Web（Podcast の RSS・Apple Podcasts・YouTube）から取ってきて ld_learn_items に足す Edge Function
//   ・番組（kind='program'）の data.feed に取得元を書く：
//       Apple Podcasts の URL（…/id1450522865）/ apple:1450522865 / RSS の URL /
//       YouTube のチャンネル（…/channel/UC… か youtube:UC…）/ 再生リスト（…list=PL…）
//     data.feed_filter（正規表現）があれば、タイトルが合う回だけ
//   ・足すのは新しい回だけ（ext_id = feed:<guid> / yt:<videoId>）。自分で直した回・メモ・状態は変えない
//     同じタイトルの回がすでにある（手で足した・自動検索で見つけた）ときは新しく作らず、URL・配信日・内容の空きだけ埋める
//     YouTube の回は、見た履歴（ld_yt_watches）にあれば「視聴済み」で入れる
//   ・認証：ログイン中のユーザーのアクセストークン（Authorization: Bearer）→ その人の番組だけ
//           毎日の自動更新（pg_cron）は x-cron-key（ld_episode_cron にハッシュだけ保存）→ 全員の番組
//   ・本文：{ "mode": "refresh", "program_id"?: "..." } / { "mode": "preview", "feed": "..." } / { "mode": "search", "term": "..." }
//   JWT 検証はオフでデプロイする（中で確かめる）
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-cron-key', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'content-type': 'application/json' } })
async function sha256(t: string) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') }
const UA = 'LifeDashboard-episodes/1.0 (personal podcast log)'
const T = 'ld_learn_items'

/* ---------- 取りに行く ---------- */
function okUrl(u: string) {
  let x: URL; try { x = new URL(u) } catch { return false }
  if (x.protocol !== 'https:' && x.protocol !== 'http:') return false
  return !/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i.test(x.hostname) && !x.hostname.endsWith('.internal') && !x.hostname.endsWith('.local')
}
async function get(u: string, max = 12_000_000) {
  if (!okUrl(u)) throw new Error('この URL は読めません')
  const r = await fetch(u, { headers: { 'user-agent': UA, accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, */*' }, redirect: 'follow', signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`取得できませんでした（${r.status}）`)
  const len = Number(r.headers.get('content-length') || 0); if (len > max) throw new Error('大きすぎます')
  const t = await r.text(); if (t.length > max) throw new Error('大きすぎます')
  return t
}
// 取得元の書き方 → { kind, url, label }
async function resolve(feed: string) {
  const f = feed.trim()
  let m = f.match(/^apple:(\d+)$/i) || f.match(/podcasts\.apple\.com\/.*\bid(\d+)/i) || f.match(/itunes\.apple\.com\/.*\bid(\d+)/i)
  if (m) {
    const j = JSON.parse(await get(`https://itunes.apple.com/lookup?id=${m[1]}&entity=podcast&country=jp`))
    const p = j.results?.find((x: any) => x.feedUrl) ; if (!p) throw new Error('Apple Podcasts に RSS が見つかりません')
    return { kind: 'rss', url: p.feedUrl as string, label: p.collectionName as string }
  }
  m = f.match(/^youtube:(UC[\w-]{20,})$/i) || f.match(/youtube\.com\/channel\/(UC[\w-]{20,})/i) || f.match(/[?&]channel_id=(UC[\w-]{20,})/i)
  if (m) return { kind: 'yt', url: `https://www.youtube.com/feeds/videos.xml?channel_id=${m[1]}`, label: '' }
  m = f.match(/[?&]list=((?:PL|UU|OL)[\w-]{10,})/i) || f.match(/^youtube:((?:PL|UU)[\w-]{10,})$/i)
  if (m) return { kind: 'yt', url: `https://www.youtube.com/feeds/videos.xml?playlist_id=${m[1]}`, label: '' }
  if (/open\.spotify\.com/i.test(f)) throw new Error('Spotify の URL からは回の一覧を読めません。Apple Podcasts の URL か RSS を入れてください（「探す」で見つかります）')
  if (/youtube\.com\/@/i.test(f)) {
    const h = await get(f, 3_000_000); const c = h.match(/"(?:channelId|externalId)":"(UC[\w-]{20,})"/) || h.match(/channel\/(UC[\w-]{20,})/)
    if (!c) throw new Error('YouTube のチャンネル ID がわかりませんでした')
    return { kind: 'yt', url: `https://www.youtube.com/feeds/videos.xml?channel_id=${c[1]}`, label: '' }
  }
  if (/^https?:\/\//i.test(f)) return { kind: 'rss', url: f, label: '' }
  throw new Error('取得元の書き方がわかりません')
}

/* ---------- 読む（RSS / Atom を正規表現で。依存なし） ---------- */
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const unent = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (a, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? a)
const cdata = (s: string) => s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
const tag = (x: string, n: string) => { const m = x.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i')); return m ? cdata(m[1]) : '' }
const attr = (x: string, n: string, a: string) => { const m = x.match(new RegExp(`<${n}\\s[^>]*\\b${a}="([^"]*)"`, 'i')); return m ? unent(m[1]) : '' }
const text = (s: string) => unent(unent(s).replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u3000]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim()
const jst = (d: string) => { const t = Date.parse(d); if (isNaN(t)) return null; const x = new Date(t + 9 * 3600e3); return x.toISOString().slice(0, 10) }
const dur = (s: string) => { s = s.trim(); if (!s) return null; if (/^\d+$/.test(s)) return +s; const p = s.split(':').map(Number); return p.some(isNaN) ? null : p.reduce((a, b) => a * 60 + b, 0) }
type Ep = { guid: string; title: string; date: string | null; url: string; summary: string; duration: number | null; audio: string; vid?: string; image?: string }
function parse(xml: string, kind: string) {
  const out: Ep[] = []
  const chTitle = text(tag(xml.split(/<(item|entry)[\s>]/i)[0], 'title'))
  if (kind === 'yt' || /<feed[\s>]/i.test(xml.slice(0, 500))) {
    for (const m of xml.matchAll(/<entry[\s>]([\s\S]*?)<\/entry>/gi)) {
      const e = m[1], vid = text(tag(e, 'yt:videoId')), link = attr(e, 'link', 'href')
      out.push({ guid: vid ? `yt:${vid}` : link, vid, title: text(tag(e, 'title')), date: jst(text(tag(e, 'published')) || text(tag(e, 'updated'))), url: link || (vid ? `https://www.youtube.com/watch?v=${vid}` : ''), summary: text(tag(e, 'media:description')).slice(0, 600), duration: null, audio: '', image: attr(e, 'media:thumbnail', 'url') })
    }
  } else {
    for (const m of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)) {
      const e = m[1]
      const desc = tag(e, 'itunes:summary') || tag(e, 'description') || tag(e, 'content:encoded')
      const link = text(tag(e, 'link')), audio = attr(e, 'enclosure', 'url'), guid = text(tag(e, 'guid')) || link || audio
      out.push({ guid, title: text(tag(e, 'title')), date: jst(text(tag(e, 'pubDate')) || text(tag(e, 'dc:date'))), url: /^https?:/.test(link) ? link : '', summary: text(desc).slice(0, 600), duration: dur(text(tag(e, 'itunes:duration'))), audio, image: attr(e, 'itunes:image', 'href') })
    }
  }
  return { title: chTitle, items: out.filter(x => x.guid && x.title) }
}
async function load(feed: string, filter?: string) {
  const src = await resolve(feed)
  const xml = await get(src.url)
  const p = parse(xml, src.kind)
  let re: RegExp | null = null
  if (filter) { try { re = new RegExp(filter, 'i') } catch { re = new RegExp(filter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } }
  const ch = src.url.match(/channel_id=(UC[\w-]+)/)?.[1] || ''
  return { kind: src.kind, url: src.url, channel: ch, re, title: src.label || p.title, items: re ? p.items.filter(x => re!.test(x.title)) : p.items, total: p.items.length }
}

/* ---------- 足す ---------- */
const norm = (s: string) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s【】「」『』\[\]()（）#＃:：|｜!！?？、。・,.\-–—~〜]+/g, '')
const same = (a: string, b: string) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x)))) }
async function refreshProgram(admin: any, p: any) {
  const d = p.data || {}
  const res = { id: p.id, title: p.title, added: 0, merged: 0, total: 0, error: '' as string }
  try {
    const f = await load(d.feed, d.feed_filter)
    // YouTube のチャンネル：RSS は新しい 15 本だけなので、見た履歴にある同じチャンネルの動画も回として足す（視聴済み）
    if (f.channel) {
      const { data: w } = await admin.from('ld_yt_watches').select('video_id,title,watched_at').eq('user_id', p.user_id).eq('channel_id', f.channel).not('is_ad', 'is', true).order('watched_at', { ascending: true }).limit(5000)
      const seen = new Set(f.items.map(x => x.vid))
      for (const r of w || []) {
        if (!r.video_id || seen.has(r.video_id) || !r.title || (f.re && !f.re.test(r.title))) continue
        seen.add(r.video_id)
        f.items.push({ guid: `yt:${r.video_id}`, vid: r.video_id, title: r.title, date: jst(r.watched_at), url: `https://www.youtube.com/watch?v=${r.video_id}`, summary: '', duration: null, audio: '', fromWatch: true } as any)
      }
    }
    res.total = f.items.length
    const have: any[] = []
    for (let from = 0; ; from += 1000) { // 1000 行ずつ（PostgREST の上限）
      const { data, error } = await admin.from(T).select('id,ext_id,title,date,url,data').eq('user_id', p.user_id).eq('kind', 'episode').eq('parent_id', p.id).order('id').range(from, from + 999)
      if (error) throw error
      have.push(...(data || [])); if (!data || data.length < 1000) break
    }
    const byExt = new Set((have || []).map((e: any) => e.ext_id).filter(Boolean))
    const loose = (have || []).filter((e: any) => !String(e.ext_id || '').startsWith('feed:') && !String(e.ext_id || '').startsWith('yt:'))
    let watched = new Set<string>()
    const vids = f.items.map(x => x.vid).filter(Boolean) as string[]
    if (vids.length) { const { data: w } = await admin.from('ld_yt_watches').select('video_id').eq('user_id', p.user_id).in('video_id', vids.slice(0, 500)); watched = new Set((w || []).map((r: any) => r.video_id)) }
    const rows: any[] = []
    for (const it of f.items) {
      const ext = it.vid ? `yt:${it.vid}` : `feed:${it.guid}`.slice(0, 300)
      if (byExt.has(ext)) continue
      const m = loose.find((e: any) => same(e.title, it.title))
      if (m) {
        const patch: any = { ext_id: ext, data: { ...(m.data || {}), guid: it.guid, feed: true, summary: m.data?.summary || it.summary, duration: it.duration, audio: it.audio || undefined } }
        if (!m.url && (it.url || it.audio)) patch.url = it.url || it.audio
        if (!m.date && it.date) patch.date = it.date
        const { error: ue } = await admin.from(T).update(patch).eq('id', m.id); if (!ue) { res.merged++; loose.splice(loose.indexOf(m), 1) }
        continue
      }
      byExt.add(ext)
      rows.push({ user_id: p.user_id, kind: 'episode', ext_id: ext, parent_id: p.id, source: p.source || '', title: it.title.slice(0, 500), subtitle: '', category: p.category || '', url: it.url || it.audio || '', links: [], date: it.date, status: (it as any).fromWatch || (it.vid && watched.has(it.vid)) ? 'done' : 'todo', note: '', data: { feed: true, date_is_watched: (it as any).fromWatch || undefined, guid: it.guid, summary: it.summary, duration: it.duration, audio: it.audio || undefined, image: it.image || undefined, watched: it.vid && watched.has(it.vid) ? true : undefined } })
    }
    for (let i = 0; i < rows.length; i += 400) {
      const { error: ie } = await admin.from(T).upsert(rows.slice(i, i + 400), { onConflict: 'user_id,kind,ext_id', ignoreDuplicates: true }); if (ie) throw ie
    }
    res.added = rows.length
    await admin.from(T).update({ data: { ...d, feed_at: new Date().toISOString(), feed_title: f.title, feed_total: f.total, feed_error: null } }).eq('id', p.id)
  } catch (e) {
    res.error = (e as Error).message || String(e)
    await admin.from(T).update({ data: { ...d, feed_at: new Date().toISOString(), feed_error: res.error } }).eq('id', p.id)
  }
  return res
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  let body: any = {}
  try { body = await req.json() } catch { /* 空でもよい */ }

  // 毎日の自動更新（全員の番組）
  const ck = req.headers.get('x-cron-key')
  let uid: string | null = null
  if (ck) {
    const { data } = await admin.from('ld_episode_cron').select('key_hash').eq('key_hash', await sha256(ck)).maybeSingle()
    if (!data) return json({ error: 'invalid cron key' }, 401)
  } else {
    const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    const { data, error } = await admin.auth.getUser(tok)
    if (error || !data?.user) return json({ error: 'ログインが必要です' }, 401)
    uid = data.user.id
  }
  const mode = body.mode || 'refresh'
  try {
    if (mode === 'search') {
      const term = String(body.term || '').trim().slice(0, 100); if (!term) return json({ results: [] })
      const j = JSON.parse(await get(`https://itunes.apple.com/search?media=podcast&entity=podcast&country=jp&limit=12&term=${encodeURIComponent(term)}`))
      return json({ results: (j.results || []).map((x: any) => ({ id: x.collectionId, name: x.collectionName, artist: x.artistName, feed: x.feedUrl, url: x.collectionViewUrl, count: x.trackCount, image: x.artworkUrl100 })) })
    }
    if (mode === 'preview') {
      const f = await load(String(body.feed || ''), body.filter)
      return json({ title: f.title, url: f.url, total: f.total, count: f.items.length, items: f.items.slice(0, 8).map(x => ({ title: x.title, date: x.date })) })
    }
    // refresh
    let q = admin.from(T).select('id,user_id,title,source,category,data').eq('kind', 'program').not('data->>feed', 'is', null).neq('data->>feed', '')
    if (uid) q = q.eq('user_id', uid)
    if (body.program_id) q = q.eq('id', body.program_id)
    const { data: progs, error } = await q
    if (error) throw error
    const out = []
    for (const p of progs || []) out.push(await refreshProgram(admin, p))
    return json({ programs: out })
  } catch (e) { return json({ error: (e as Error).message || String(e) }, 400) }
})
