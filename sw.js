// LifeDashboard のオフライン用：アプリ本体（HTML/CSS/JS）と CDN の部品を端末に保存する。
// データ（Supabase）は保存しない＝オフラインでは画面だけ開ける。
const SHELL = 'ld-shell-v5'
const CDN = /^https:\/\/(unpkg\.com|esm\.sh)\//

self.addEventListener('install', e => { self.skipWaiting() })
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('ld-shell-') && k !== SHELL) await caches.delete(k)
    await self.clients.claim()
  })())
})

// 画面が「いま読み込んだファイル」の一覧を送ってくるので、まだ保存していないものを保存する（初めて開いたときも、オフラインで全ページが開けるように）
self.addEventListener('message', e => {
  if (e.data?.type !== 'cache' || !Array.isArray(e.data.urls)) return
  e.waitUntil(caches.open(SHELL).then(c => Promise.allSettled(
    e.data.urls.filter(u => CDN.test(u) || new URL(u).origin === location.origin).map(u => c.match(u, { ignoreSearch: true }).then(hit => hit || c.add(u))))))
})

self.addEventListener('fetch', e => {
  const r = e.request
  if (r.method !== 'GET') return
  const url = new URL(r.url)
  if (CDN.test(r.url)) return e.respondWith(cacheFirst(r))
  if (url.origin === location.origin) return e.respondWith(networkFirst(r))
})

async function cacheFirst(req) {
  const c = await caches.open(SHELL)
  const hit = await c.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok) c.put(req, res.clone())
  return res
}
// アプリ本体はいつも最新を取りに行き、つながらないときだけ保存済みを使う
async function networkFirst(req) {
  const c = await caches.open(SHELL)
  try {
    const res = await fetch(req, { cache: 'no-cache' })
    if (res.ok) c.put(req, res.clone())
    return res
  } catch (err) {
    const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && await c.match(new URL('./', self.registration.scope).href))
    if (hit) return hit
    throw err
  }
}
