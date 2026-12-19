// デジタル：Google データエクスポート（Takeout）の YouTube の履歴と Chrome の閲覧履歴
//   ・読み込み … ld_yt_watches・ld_web_searches・ld_web_days を、デジタルのボードを開いたときに読む
//   ・読み取り … watch-history.json・検索履歴.json・Chrome/履歴.json（zip のままでも可）をブラウザの中で読む。ファイルはどこにも送らない
//   ・取り込み … ログイン中のユーザーで upsert（取り込み直しても重複しない）
// Chrome の履歴は URL・タイトルを残さず、日（日本時間）× ドメインの回数にまとめる。Google 検索だけは検索語を取り出す
// 例外：番組を見るサイト（TVer の回・NewsPicks の番組や記事）だけは、学び → 番組 のために日 × ページのタイトルを残す（ld_media_views）
import { useState, useEffect, pad } from './lib.js'
import { sb, S, useStore } from './store.js'

const H9 = 9 * 3600e3
// 日本時間の日付・時・曜日（0=日）
export const jstDay = ms => { const d = new Date(ms + H9); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` }
export const jstHour = ms => new Date(ms + H9).getUTCHours()
export const jstWd = ms => new Date(ms + H9).getUTCDay()

/* ---------- 読み込み（画面全体で1回。取り込みのあとは読み直す） ---------- */
const listeners = new Set()
let cache = { backend: null, watches: null, searches: null, days: null, media: null, error: null, loading: false }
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
async function demoData() {
  const d = demoDb()
  if (!d.ld_yt_watches) { Object.assign(d, buildDigitalDemo()); localStorage.setItem(DEMO_KEY, JSON.stringify(d)) }
  return { watches: d.ld_yt_watches, searches: d.ld_web_searches, days: d.ld_web_days, media: d.ld_media_views || [] }
}
// 時刻はミリ秒の数にしておく（集計で何度も使うため）
const withMs = (rows, k) => rows.map(r => ({ ...r, ms: Date.parse(r[k]) })).sort((a, b) => a.ms - b.ms)

async function load() {
  const b = S.backend
  cache = { backend: b, watches: null, searches: null, days: null, media: null, error: null, loading: true }; ping()
  try {
    const x = b.demo ? await demoData() : Object.fromEntries(await Promise.all([
      fetchAll(() => sb.from('ld_yt_watches').select('watched_at,video_id,title,channel_id,channel_name,is_ad,product').order('watched_at').order('video_id')).then(v => ['watches', v]),
      fetchAll(() => sb.from('ld_web_searches').select('searched_at,engine,query,source,hits').order('searched_at').order('engine').order('query')).then(v => ['searches', v]),
      fetchAll(() => sb.from('ld_web_days').select('day,host,visits,first_at,last_at').order('day').order('host')).then(v => ['days', v]),
      fetchAll(() => sb.from('ld_media_views').select('day,url,host,title,visits,first_at,last_at').order('day').order('url')).then(v => ['media', v]),
    ]))
    cache.watches = withMs(x.watches, 'watched_at')
    cache.searches = withMs(x.searches, 'searched_at')
    cache.days = x.days.map(r => ({ ...r, visits: Number(r.visits) || 0 }))
    cache.media = (x.media || []).map(r => ({ ...r, visits: Number(r.visits) || 0 }))
  } catch (e) { console.error(e); cache.error = e.message || String(e); cache.watches = []; cache.searches = []; cache.days = []; cache.media = [] }
  cache.loading = false; ping()
}
// { watches, searches, days, error, loading }。watches は null のあいだ読み込み中
export function useWebHistory() {
  const s = useStore()
  const [, set] = useState(0)
  useEffect(() => { const f = () => set(x => x + 1); listeners.add(f); return () => listeners.delete(f) }, [])
  useEffect(() => { if (s.ready && s.backend && cache.backend !== s.backend && !cache.loading) load() }, [s.ready, s.backend])
  return cache.backend === s.backend ? cache : { watches: null, searches: null, days: null, media: null, error: null, loading: true }
}
export const reloadWebHistory = () => { if (S.backend) load() }

/* ---------- zip（Takeout の書き出し）から JSON を取り出す ---------- */
// 中央ディレクトリを読み、.json のファイルだけを展開する（無圧縮か deflate。4GB を超える zip64 は扱わない）
export async function unzipJson(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer)
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error('zip を読めませんでした')
  const n = dv.getUint16(eocd + 10, true)
  let p = dv.getUint32(eocd + 16, true)
  const out = []
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true)
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true)
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl))
    p += 46 + nl + el + cl
    if (!/\.json$/i.test(name)) continue
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true)
    const raw = buf.subarray(start, start + csize)
    let text
    if (method === 0) text = new TextDecoder().decode(raw)
    else if (method === 8) text = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
    else continue
    out.push({ name, text })
  }
  return out
}

/* ---------- 読み取り ---------- */
const param = (url, k) => { try { return new URL(url).searchParams.get(k) || '' } catch { return '' } }
const cleanTitle = t => String(t || '').replace(/\s*を視聴しました$/, '').replace(/^Watched\s+/, '').replace(/^「\s*|\s*」を検索しました$/g, '').replace(/^Searched for\s+/, '').trim()
export const normHost = h => String(h || '').toLowerCase().replace(/^www\d?\./, '')

// どの書き出しか：watch（再生）・ytsearch（YouTube の検索）・chrome（閲覧履歴）・null
export function sniff(json) {
  if (json && !Array.isArray(json) && Array.isArray(json['Browser History'])) return 'chrome'
  if (!Array.isArray(json)) return null
  const x = json.find(r => r?.titleUrl) || json[0]
  if (!x || !('time' in x)) return null
  if (/\/results\?search_query=/.test(x.titleUrl || '') || /を検索しました$|^Searched for/.test(x.title || '')) return 'ytsearch'
  if (/\/watch\?v=/.test(x.titleUrl || '') || /を視聴しました$|^Watched /.test(x.title || '')) return 'watch'
  return null
}
export function parseWatches(json) {
  const m = new Map()
  for (const r of json) {
    if (!r?.time) continue
    const ms = Date.parse(r.time); if (isNaN(ms)) continue
    const ch = r.subtitles?.[0]
    const row = {
      watched_at: new Date(ms).toISOString(), video_id: param(r.titleUrl, 'v'), title: cleanTitle(r.title).slice(0, 500),
      channel_id: (/\/channel\/([^/?#]+)/.exec(ch?.url || '') || [])[1] || '', channel_name: ch?.name || '',
      is_ad: (r.details || []).some(d => /広告|Ads/i.test(d?.name || '')), product: r.header === 'YouTube Music' ? 'music' : 'youtube',
    }
    m.set(`${row.watched_at}|${row.video_id}`, row)
  }
  return [...m.values()]
}
export function parseYtSearches(json) {
  const m = new Map()
  for (const r of json) {
    if (!r?.time) continue
    const ms = Date.parse(r.time); if (isNaN(ms)) continue
    const q = (param(r.titleUrl, 'search_query') || cleanTitle(r.title)).trim().slice(0, 500)
    if (!q) continue
    const row = { searched_at: new Date(ms).toISOString(), engine: 'youtube', query: q, source: 'youtube_takeout', hits: 1 }
    m.set(`${row.searched_at}|${q}`, row)
  }
  return [...m.values()]
}
const GAP = 30 * 60e3
// タイトルを残すページ：TVer の回、NewsPicks の番組・ライブ・記事
export const MEDIA_PAGE = (host, path) => (host === 'tver.jp' && /^\/(episodes|lp\/episodes)\//.test(path)) || (host === 'newspicks.com' && /^\/(movie-series|live-movie|news|topics)\//.test(path))
const cleanPageTitle = t => String(t || '').replace(/\s*[|｜]\s*(TVer|NewsPicks).*$/i, '').replace(/^\(\d+\)\s*/, '').trim().slice(0, 300)
// Chrome の閲覧履歴 → 日 × ドメインの回数と、Google 検索の検索語（30分以内に続いた同じ言葉は1回にまとめる）
export function parseChrome(json) {
  const items = (json['Browser History'] || []).map(r => ({ ms: Number(r.time_usec) / 1000, url: r.url, title: r.title })).filter(r => r.ms > 0 && /^https?:/i.test(r.url || '')).sort((a, b) => a.ms - b.ms)
  const days = new Map(), searches = [], lastQ = new Map(), media = new Map()
  for (const r of items) {
    let u; try { u = new URL(r.url) } catch { continue }
    const host = normHost(u.hostname), day = jstDay(r.ms), k = `${day}|${host}`
    const x = days.get(k) || { day, host, visits: 0, first: r.ms, last: r.ms }
    x.visits++; x.last = r.ms; days.set(k, x)
    if (MEDIA_PAGE(host, u.pathname)) {
      const url = `${u.origin}${u.pathname.replace(/\/(body|comments?)\/?$/, '/')}`, mk = `${day}|${url}`
      const v = media.get(mk) || { day, url, host, title: '', visits: 0, first: r.ms, last: r.ms }
      v.visits++; v.last = r.ms; const tt = cleanPageTitle(r.title); if (tt && !/^https?:/.test(tt)) v.title = tt; media.set(mk, v)
    }
    if (/^google\.[a-z.]+$/.test(host) && u.pathname === '/search') {
      const q = (u.searchParams.get('q') || '').trim().replace(/\s+/g, ' ').slice(0, 500)
      if (!q) continue
      const prev = lastQ.get(q.toLowerCase())
      if (prev && r.ms - prev.lastMs <= GAP) { prev.row.hits++; prev.lastMs = r.ms; continue }
      const row = { searched_at: new Date(r.ms).toISOString(), engine: 'google', query: q, source: 'chrome', hits: 1 }
      searches.push(row); lastQ.set(q.toLowerCase(), { row, lastMs: r.ms })
    }
  }
  const dayRows = [...days.values()].map(x => ({ day: x.day, host: x.host, visits: x.visits, first_at: new Date(x.first).toISOString(), last_at: new Date(x.last).toISOString() }))
  const mediaRows = [...media.values()].map(x => ({ day: x.day, url: x.url, host: x.host, title: x.title, visits: x.visits, first_at: new Date(x.first).toISOString(), last_at: new Date(x.last).toISOString() }))
  return { days: dayRows, searches, media: mediaRows, from: items[0]?.ms ?? null, to: items[items.length - 1]?.ms ?? null, raw: items.length }
}

// 選んだファイル（.json か .zip。いくつでも）を読んで、種類ごとにまとめる
export async function readFiles(files) {
  const texts = []
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) texts.push(...(await unzipJson(f)).map(x => ({ ...x, from: f.name })))
    else texts.push({ name: f.name, text: await f.text(), from: f.name })
  }
  const res = { watches: [], ytSearches: [], chrome: null, found: [], skipped: [] }
  for (const t of texts) {
    let json; try { json = JSON.parse(t.text.replace(/^﻿/, '')) } catch { res.skipped.push(t.name); continue }
    const kind = sniff(json)
    if (kind === 'watch') { const rows = parseWatches(json); res.watches.push(...rows); res.found.push({ name: t.name, kind, n: rows.length }) }
    else if (kind === 'ytsearch') { const rows = parseYtSearches(json); res.ytSearches.push(...rows); res.found.push({ name: t.name, kind, n: rows.length }) }
    else if (kind === 'chrome') { const c = parseChrome(json); res.chrome = c; res.found.push({ name: t.name, kind, n: c.raw }) }
    else res.skipped.push(t.name)
  }
  return res
}

/* ---------- 取り込み ---------- */
const KEYS = { ld_yt_watches: 'user_id,watched_at,video_id', ld_web_searches: 'user_id,engine,searched_at,query', ld_web_days: 'user_id,day,host', ld_media_views: 'user_id,day,url' }
const same = (t, a, b) => KEYS[t].split(',').filter(k => k !== 'user_id').every(k => String(a[k]) === String(b[k]))
async function put(t, rows, onProgress) {
  const b = S.backend
  if (!rows.length) return
  if (b.demo) {
    const d = demoDb(), list = (d[t] ||= [])
    for (const r of rows) { const i = list.findIndex(x => same(t, x, r)); if (i >= 0) list[i] = r; else list.push(r) }
    localStorage.setItem(DEMO_KEY, JSON.stringify(d)); onProgress?.(rows.length); return
  }
  const now = new Date().toISOString()
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from(t).upsert(rows.slice(i, i + 500).map(r => ({ ...r, user_id: b.userId, imported_at: now })), { onConflict: KEYS[t] })
    if (error) throw error
    onProgress?.(Math.min(rows.length, i + 500))
  }
}
// Chrome の書き出しの最初の日は、途中からしか入っていないことがある。もう入っている日なら、回数を減らさないように飛ばす
async function dropPartialFirstDay(days) {
  if (!days.length) return days
  const first = days.reduce((m, r) => (r.day < m ? r.day : m), days[0].day)
  let has
  if (S.backend.demo) has = (demoDb().ld_web_days || []).some(r => r.day === first)
  else { const { count, error } = await sb.from('ld_web_days').select('day', { count: 'exact', head: true }).eq('day', first); if (error) throw error; has = count > 0 }
  return has ? days.filter(r => r.day !== first) : days
}
// 読み取った結果を保存する。onProgress(テーブルの名前, 済んだ数, 全体)
export async function saveParsed(res, onProgress) {
  const days = res.chrome ? await dropPartialFirstDay(res.chrome.days) : []
  const searches = [...res.ytSearches, ...(res.chrome?.searches || [])]
  await put('ld_yt_watches', res.watches, n => onProgress?.('YouTube の再生', n, res.watches.length))
  await put('ld_web_searches', searches, n => onProgress?.('検索', n, searches.length))
  await put('ld_web_days', days, n => onProgress?.('サイト（日 × ドメイン）', n, days.length))
  const media = res.chrome?.media || []
  await put('ld_media_views', media, n => onProgress?.('番組のページ（TVer・NewsPicks）', n, media.length))
  await load()
  return { watches: res.watches.length, searches: searches.length, days: days.length, media: media.length }
}

/* ---------- デモ（架空のサンプル） ---------- */
export function buildDigitalDemo() {
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = a => a[Math.floor(rnd() * a.length)]
  const now = Date.now(), day = 864e5
  const chans = [['ch_ai', 'AI ニュース解説'], ['ch_cook', 'かんたん料理'], ['ch_run', 'ランニング教室'], ['ch_eng', '英語の耳'], ['ch_music', '作業用 BGM'], ['ch_tech', 'ガジェット研究所']]
  const watches = [], searches = [], days = []
  for (let i = 720; i >= 1; i--) {
    const n = Math.floor(rnd() * (i < 200 ? 5 : 3))
    for (let j = 0; j < n; j++) {
      const t = now - i * day + (rnd() < 0.3 ? 22 : 19) * 3600e3 + rnd() * 3 * 3600e3 - H9
      const [cid, cname] = pick(chans), ad = rnd() < 0.08
      watches.push({ watched_at: new Date(t).toISOString(), video_id: `demo${i}_${j}`, title: ad ? '広告の動画' : `${cname} の動画 ${i}-${j}`, channel_id: ad ? '' : cid, channel_name: ad ? '' : cname, is_ad: ad, product: cid === 'ch_music' ? 'music' : 'youtube' })
    }
    if (rnd() < 0.5) searches.push({ searched_at: new Date(now - i * day + 12 * 3600e3 - H9).toISOString(), engine: pick(['youtube', 'google', 'google']), query: pick(['生成AI 使い方', '筋トレ 自宅', '英語 リスニング', '確定申告 ふるさと納税', '週末 キャンプ 関東', 'レシピ 鶏むね']), source: 'demo', hits: 1 })
    if (i <= 270) for (const [h, base] of [['amazon.co.jp', 30], ['google.com', 15], ['youtube.com', 8], ['claude.ai', 6], ['newspicks.com', 4], ['tver.jp', 3]]) {
      const v = Math.round(base * (0.4 + rnd()))
      const d0 = now - i * day
      days.push({ day: jstDay(d0), host: h, visits: v, first_at: new Date(d0 - 4 * 3600e3).toISOString(), last_at: new Date(d0 + 5 * 3600e3).toISOString() })
    }
  }
  return { ld_yt_watches: watches, ld_web_searches: searches, ld_web_days: days }
}
