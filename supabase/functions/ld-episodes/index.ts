// ld-episodes: 学び → 番組 の「回」を Web（Podcast の RSS・Apple Podcasts・YouTube）から取ってきて ld_learn_items に足す Edge Function
//   ・番組（kind='program'）の data.feed に取得元を書く：
//       Apple Podcasts の URL（…/id1450522865）/ apple:1450522865 / RSS の URL /
//       YouTube のチャンネル（…/channel/UC… か youtube:UC…）/ 再生リスト（…list=PL…）
//       TVer の番組（https://tver.jp/series/sr… か tver:sr…）/ NewsPicks の動画シリーズ（…/movie-series/87/ か newspicks:87）
//     改行で区切れば複数の取得元を合わせる。data.feed が空なら、番組の URL・リンクのうち読めるものを使う（見つけたら data.feed に残す）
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
const BROWSER = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'ja,en;q=0.8' }
async function get(u: string, max = 12_000_000, headers: Record<string, string> = { 'user-agent': UA }) {
  if (!okUrl(u)) throw new Error('この URL は読めません')
  const r = await fetch(u, { headers: { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, text/html, */*', ...headers }, redirect: 'follow', signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`取得できませんでした（${new URL(u).hostname} ${r.status}）`)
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
  m = f.match(/^tver:(sr\w+)$/i) || f.match(/tver\.jp\/series\/(sr\w+)/i)
  if (m) return { kind: 'tver', url: m[1], label: '' }
  if (/tver\.jp\//i.test(f)) throw new Error('TVer は番組のページ（https://tver.jp/series/sr…）の URL を入れてください')
  m = f.match(/^newspicks:(\d+)$/i) || f.match(/newspicks\.com\/movie-series\/(\d+)/i)
  if (m) return { kind: 'np', url: m[1], label: '' }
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
/* ---------- TVer：番組（series）→ シーズン → 回。TVer にある回（多くは見逃し配信中のもの）だけ ---------- */
const pad = (n: number) => String(n).padStart(2, '0')
// 「12月13日(土)放送分」→ 日付。年は書いていないので、今日から見て一番近い日（2か月より先なら去年）
function mdDate(label: string) {
  const m = String(label || '').normalize('NFKC').match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/); if (!m) return null
  const now = new Date(Date.now() + 9 * 3600e3); let y = m[1] ? +m[1] : now.getUTCFullYear()
  if (!m[1] && Date.UTC(y, +m[2] - 1, +m[3]) - now.getTime() > 60 * 864e5) y--
  return `${y}-${pad(+m[2])}-${pad(+m[3])}`
}
async function tver(seriesId: string) {
  const H = { ...BROWSER, 'x-tver-platform-type': 'web', origin: 'https://tver.jp', referer: 'https://tver.jp/' }
  const js = async (u: string, init: RequestInit = {}) => {
    const r = await fetch(u, { ...init, headers: { ...H, ...(init.headers || {}) }, signal: AbortSignal.timeout(20000) })
    if (!r.ok) throw new Error(`TVer から取得できませんでした（${new URL(u).pathname.split('/').slice(-2, -1)[0] || ''} ${r.status}）`)
    return r.json()
  }
  const ses = await js('https://platform-api.tver.jp/v2/api/platform_users/browser/create', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'device_type=pc' })
  const q = `platform_uid=${encodeURIComponent(ses?.result?.platform_uid || '')}&platform_token=${encodeURIComponent(ses?.result?.platform_token || '')}`
  let title = ''
  try { const si = await js(`https://platform-api.tver.jp/service/api/v2/callSeries/${seriesId}?${q}`); title = si?.result?.content?.content?.title || si?.result?.content?.title || '' } catch { /* なくてもよい */ }
  const ss = await js(`https://service-api.tver.jp/api/v1/callSeriesSeasons/${seriesId}`)
  const seasons = (ss?.result?.contents || []).filter((c: any) => c.type === 'season').map((c: any) => c.content?.id).filter(Boolean)
  const eps: any[] = []
  for (const sid of seasons.slice(0, 12)) {
    const j = await js(`https://platform-api.tver.jp/service/api/v1/callSeasonEpisodes/${sid}?${q}`)
    for (const c of j?.result?.contents || []) if (c.type === 'episode' && c.content?.id && !eps.some(e => e.id === c.content.id)) eps.push(c.content)
  }
  // 回の説明（内容）は回ごとの JSON にある。新しいものから 40 件まで
  const desc: Record<string, any> = {}
  await Promise.all(eps.slice(0, 40).map(async e => {
    try { const r = await fetch(`https://statics.tver.jp/content/episode/${e.id}.json?v=${e.version || 5}`, { headers: { ...BROWSER, referer: 'https://tver.jp/' }, signal: AbortSignal.timeout(15000) }); if (r.ok) desc[e.id] = await r.json() } catch { /* 説明なしでよい */ }
  }))
  const items: Ep[] = eps.map(e => {
    const v = desc[e.id] || {}, start = v.viewStatus?.startAt || e.startAt
    const date = mdDate(e.broadcastDateLabel || v.broadcastDateLabel || '') || (start ? jst(new Date(start * 1000).toISOString()) : null)
    const label = [e.broadcastDateLabel, e.broadcasterName || e.productionProviderName].filter(Boolean).join('・')
    return { guid: `tver:${e.id}`, title: String(e.title || v.title || '').trim() || label, date, url: `https://tver.jp/episodes/${e.id}`, summary: text(String(v.description || '')).slice(0, 600), duration: v.duration || null, audio: '', image: `https://statics.tver.jp/images/content/thumbnail/episode/small/${e.id}.jpg` }
  })
  return { title: title || eps[0]?.seriesTitle || '', items: items.filter(x => x.title) }
}

/* ---------- NewsPicks：動画シリーズのページに埋め込まれたデータ（__NEXT_DATA__）から回を拾う ---------- */
async function newspicks(sid: string) {
  const html = await get(`https://newspicks.com/movie-series/${sid}/`, 6_000_000, BROWSER)
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  if (!m) throw new Error(`NewsPicks のページから回の一覧が読めませんでした（${html.length}字・データなし）`)
  const data = JSON.parse(m[1]), frag = data?.props?.pageProps?.fragment || data?.props?.pageProps || {}
  const movies = new Map<string, any>()
  const walk = (o: any, depth: number) => {
    if (!o || typeof o !== 'object' || depth > 12) return
    if (Array.isArray(o)) { for (const x of o) walk(x, depth + 1); return }
    if ((o.id != null) && typeof o.title === 'string' && (o.onAirStartDate || o.published || o.publishedAt) && !movies.has(String(o.id))) movies.set(String(o.id), o)
    for (const k in o) if (k !== 'series') walk(o[k], depth + 1)
  }
  walk(frag, 0)
  if (!movies.size) throw new Error(`NewsPicks のページに回が見つかりませんでした（データの項目：${Object.keys(frag).slice(0, 12).join(',')}）`)
  const items: Ep[] = [...movies.values()].map(o => ({
    guid: `np:${o.id}`, title: o.title.trim(), date: jst(o.onAirStartDate || o.published || o.publishedAt),
    url: `https://newspicks.com/movie-series/${sid}/?movieId=${o.id}`, summary: text(String(o.explanation || o.description || '')).slice(0, 600),
    duration: null, audio: '', image: o.image || o.coverImageUrl || undefined,
  }))
  return { title: frag?.series?.title || text(tag(html, 'title')).replace(/\s*[|｜].*$/, ''), items }
}

async function load(feed: string, filter?: string) {
  const src = await resolve(feed)
  const p = src.kind === 'tver' ? await tver(src.url) : src.kind === 'np' ? await newspicks(src.url) : parse(await get(src.url), src.kind)
  let re: RegExp | null = null
  if (filter) { try { re = new RegExp(filter, 'i') } catch { re = new RegExp(filter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } }
  const ch = src.url.match(/channel_id=(UC[\w-]+)/)?.[1] || ''
  return { kind: src.kind, url: src.url, channel: ch, re, title: src.label || p.title, items: re ? p.items.filter(x => re!.test(x.title)) : p.items, total: p.items.length }
}

// 番組の取得元：data.feed（改行で複数）。空なら番組の URL・リンクから読めるものを探す
const AUTO = /tver\.jp\/series\/sr|newspicks\.com\/movie-series\/\d+|podcasts\.apple\.com\/.*\bid\d+|youtube\.com\/(?:channel\/UC|@)|[?&]list=PL/i
function feedsOf(p: any) {
  const set = String(p.data?.feed || '').split(/\n+/).map(x => x.trim()).filter(Boolean)
  if (set.length) return { list: set, auto: false }
  const found = [p.url, ...(p.links || []).map((l: any) => l?.url)].filter((u: any) => typeof u === 'string' && AUTO.test(u))
  return { list: [...new Set(found)].slice(0, 3) as string[], auto: true }
}
async function loadAll(list: string[], filter?: string) {
  const out = { title: '', items: [] as Ep[], total: 0, channel: [] as string[], re: null as RegExp | null, errors: [] as string[] }
  for (const f of list) {
    try { const x = await load(f, filter); out.title ||= x.title; out.items.push(...x.items); out.total += x.total; if (x.channel) out.channel.push(x.channel); out.re = x.re }
    catch (e) { out.errors.push(`${f.slice(0, 60)}：${(e as Error).message || e}`) }
  }
  if (out.errors.length === list.length) throw new Error(out.errors.join(' / '))
  return out
}

/* ---------- 足す ---------- */
const norm = (s: string) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s【】「」『』\[\]()（）#＃:：|｜!！?？、。・,.\-–—~〜]+/g, '')
const same = (a: string, b: string) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x)))) }
async function refreshProgram(admin: any, p: any) {
  const d = p.data || {}
  const res = { id: p.id, title: p.title, added: 0, merged: 0, total: 0, error: '' as string, feeds: [] as string[] }
  const fs = feedsOf(p); res.feeds = fs.list
  if (!fs.list.length) return null
  try {
    const f = await loadAll(fs.list, d.feed_filter)
    if (f.errors.length) res.error = f.errors.join(' / ')
    // YouTube のチャンネル：RSS は新しい 15 本だけなので、見た履歴にある同じチャンネルの動画も回として足す（視聴済み）
    if (f.channel.length) {
      const { data: w } = await admin.from('ld_yt_watches').select('video_id,title,watched_at').eq('user_id', p.user_id).in('channel_id', f.channel).not('is_ad', 'is', true).order('watched_at', { ascending: true }).limit(5000)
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
    await admin.from(T).update({ data: { ...d, ...(fs.auto ? { feed: fs.list.join('\n') } : {}), feed_at: new Date().toISOString(), feed_title: f.title, feed_total: f.total, feed_error: res.error || null } }).eq('id', p.id)
  } catch (e) {
    res.error = (e as Error).message || String(e)
    await admin.from(T).update({ data: { ...d, ...(fs.auto ? { feed: fs.list.join('\n') } : {}), feed_at: new Date().toISOString(), feed_error: res.error } }).eq('id', p.id)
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
      const f = await loadAll(String(body.feed || '').split(/\n+/).map(x => x.trim()).filter(Boolean), body.filter)
      const items = [...f.items].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      return json({ title: f.title, total: f.total, count: f.items.length, errors: f.errors, items: items.slice(0, Math.min(Number(body.n) || 8, 50)).map(x => ({ title: x.title, date: x.date, url: x.url, summary: body.n ? x.summary.slice(0, 80) : undefined })) })
    }
    // refresh
    let q = admin.from(T).select('id,user_id,title,source,category,url,links,data').eq('kind', 'program')
    if (uid) q = q.eq('user_id', uid)
    if (body.program_id) q = q.eq('id', body.program_id)
    const { data: progs, error } = await q
    if (error) throw error
    const out = []
    for (const p of progs || []) { const r = await refreshProgram(admin, p); if (r) out.push(r) }
    return json({ programs: out })
  } catch (e) { return json({ error: (e as Error).message || String(e) }, 400) }
})
