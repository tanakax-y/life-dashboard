// LifeDashboard のアプリ本体（HTML/CSS/JS）と CDN の部品を端末に保存し、開いたらまず端末の中のものを出す。
// 約100個のファイルの新旧を開くたびに確かめると、それだけで何往復も待たされるため。
// 新しい版は裏でまとめて取り、全部そろってから次に開いたときに切り替える（新旧のファイルが混ざると動かなくなる）。
// データ（Supabase）はここでは扱わない（src/store.js が別に保存する）。
const PREFIX = 'ld-shell-', META = 'ld-meta', CDN_CACHE = 'ld-cdn-v1'
const CDN = /^https:\/\/(unpkg\.com|esm\.sh)\//
// 手元のコードを試すとき（localhost）は、直したものがすぐ出るように、いつも最新を取りに行く
const DEV = ['localhost', '127.0.0.1'].includes(location.hostname)
const ROOT = new URL('./', self.registration.scope).href
const fresh = { cache: 'no-cache' } // ブラウザの10分のキャッシュに頼らず、変わったかを確かめる

self.addEventListener('install', () => { self.skipWaiting() })
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()) })

/* ---------- どの版を使うか：META に「いまの版（cur）」と「そろった次の版（next）」の名前を置く ---------- */
let state = null
async function getState() {
  if (!state) { const r = await (await caches.open(META)).match(ROOT + '__state'); state = r ? await r.json() : { cur: null, next: null } }
  return state
}
async function setState(s) { state = s; await (await caches.open(META)).put(ROOT + '__state', new Response(JSON.stringify(s))) }
// 次の版がそろっていれば切り替えて、古い版を消す。画面を開くときだけ呼ぶ（開いている途中で版が変わらないように）
async function promote() {
  const s = await getState()
  if (!s.next) return
  await setState({ cur: s.next, next: null })
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== state.cur) await caches.delete(k)
}

/* ---------- 新しい版を裏で取る ---------- */
let updating = null
const update = () => (updating ||= doUpdate().catch(err => console.warn('更新の確認', err)).finally(() => { updating = null }))
const stampOf = r => r.headers.get('last-modified') || r.headers.get('etag') || ''
async function doUpdate() {
  if (DEV) return
  const index = await fetch(ROOT, fresh)
  if (!index.ok || !stampOf(index)) return
  const name = PREFIX + stampOf(index), s = await getState()
  if (s.next === name || (!s.next && s.cur === name)) return
  const at = Date.parse(index.headers.get('last-modified')) // GitHub Pages は公開のたびに全ファイルの日時が変わる
  await caches.delete(name) // 前に途中まで取ったもの
  const c = await caches.open(name), seen = new Set()
  const add = async url => {
    if (seen.has(url)) return
    seen.add(url)
    const res = url === ROOT ? index : await fetch(url, fresh)
    if (res.status === 404) return // コメントの中の例など
    if (!res.ok) throw new Error(`${res.status} ${url}`)
    // 公開の直後は、配信側に前の版が残っていることがある。混ざらないよう、今回はやめて次の機会に取り直す
    if (at && Date.now() - at < 15 * 60e3 && Date.parse(res.headers.get('last-modified')) < at - 120e3) throw new Error('前の版が混ざっています ' + url)
    const type = res.headers.get('content-type') || ''
    const text = /html|javascript|css|manifest/.test(type) ? await res.clone().text() : ''
    // 配信側の「10分は使い回してよい」が残っていると、版を切り替えた直後にブラウザがメモリの中の古いファイルを使い、新旧が混ざる
    const headers = new Headers(res.headers); headers.set('cache-control', 'no-cache')
    for (const h of ['expires', 'content-encoding', 'content-length']) headers.delete(h)
    await c.put(url, new Response(await res.blob(), { status: 200, headers }))
    await Promise.all(linksIn(text, type).map(x => new URL(x, url).href.split('#')[0]).filter(u => u.startsWith(ROOT)).map(add))
  }
  try { await add(ROOT) } catch (err) { await caches.delete(name); throw err }
  const first = !(await getState()).cur
  await setState(first ? { cur: name, next: null } : { ...state, next: name })
  if (!first) for (const cl of await self.clients.matchAll()) cl.postMessage({ type: 'update-ready' })
}
// ファイルの中で使っているほかのファイル（import・href・src・url()）
function linksIn(text, type) {
  const re = /html/.test(type) ? /(?:href|src)="([^"]+)"/g
    : /javascript/.test(type) ? /(?:\bfrom|\bimport)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g
    : /css/.test(type) ? /url\(\s*['"]?([^'")]+)/g : /"src"\s*:\s*"([^"]+)"/g
  return [...text.matchAll(re)].flatMap(m => (m[1] ? [m[1]] : []))
}

/* ---------- 取り次ぎ ---------- */
self.addEventListener('message', e => {
  // 初めて開いたとき：画面が読み込んだ CDN の部品と、アプリ本体を保存する（オフラインで全ページが開けるように）
  if (e.data?.type !== 'cache' || !Array.isArray(e.data.urls)) return
  e.waitUntil(Promise.allSettled([update(), caches.open(CDN_CACHE).then(c => Promise.allSettled(
    e.data.urls.filter(u => CDN.test(u)).map(u => c.match(u).then(hit => hit || c.add(u)))))]))
})
self.addEventListener('fetch', e => {
  const r = e.request
  if (r.method !== 'GET') return
  if (CDN.test(r.url)) return e.respondWith(cdn(r))
  if (!r.url.startsWith(ROOT) || r.url === ROOT + 'sw.js') return
  if (r.mode === 'navigate') {
    const ready = promote()
    e.respondWith(ready.then(() => shell(r)))
    e.waitUntil(ready.then(update))
  } else e.respondWith(shell(r))
})
// CDN の部品は版の番号つきの URL なので、一度取ったら変わらない
async function cdn(req) {
  const hit = await caches.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok) { const copy = res.clone(); caches.open(CDN_CACHE).then(c => c.put(req, copy)).catch(() => {}) }
  return res
}
async function shell(req) {
  const { cur } = DEV ? {} : await getState()
  const toApp = req.mode === 'navigate' && [ROOT, ROOT + 'index.html'].includes(req.url.split(/[?#]/)[0])
  const find = async c => await c.match(req, { ignoreSearch: true }) || (toApp ? await c.match(ROOT) : undefined)
  if (cur && await caches.has(cur)) { const hit = await find(await caches.open(cur)); if (hit) return hit }
  // まだ保存していないとき（初回・手元で試すとき）
  try { return await fetch(req, fresh) } catch (err) {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX)) { const hit = await find(await caches.open(k)); if (hit) return hit }
    throw err
  }
}
