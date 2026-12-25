// 本棚の「未分類を自動で分ける」：ジャンルを推定する3つの方法
//   1. 書名のことば・Cコード（bookimport.js の guessGenre）
//   2. Web で調べる：ISBN があれば openBD の Cコード、なければ国立国会図書館サーチ（NDL）で書名から分類（NDC）を引く
//      どちらもこのブラウザから直接たずねる（NDL はクラウドのサーバーからだと断られるため）。引いた結果は端末に覚えておく
//   3. 学習：すでにジャンルが付いている本の書名から、未分類の本のジャンルを推定する（文字の2つ組を使う単純ベイズ）
import { guessGenre, openbdMeta } from './bookimport.js'
import { toIsbn13 } from './links.js'

/* ---------- NDC（日本十進分類）→ ジャンル ---------- */
export function ndcGenre(ndc) {
  const s = String(ndc || '').normalize('NFKC').trim()
  if (/^E/i.test(s)) return '児童書' // 絵本
  const d = s.replace(/^[A-Z]+/i, '').match(/^\d{1,3}/)?.[0]; if (!d) return ''
  const n = Number(d.padEnd(3, '0')), h = Math.floor(n / 100), t = Math.floor(n / 10)
  if (h === 0) return n === 7 ? 'コンピュータ・IT' : n === 2 || n === 19 ? '自己啓発' : t === 5 ? '雑誌' : t === 7 ? '社会・政治' : ''
  if (h === 1) return t === 14 ? '心理・脳' : n === 159 ? '自己啓発' : '哲学・思想・宗教'
  if (h === 2) return t === 29 ? '旅行・地理' : '歴史'
  if (h === 3) return n === 338 || n === 345 ? 'お金・投資' : t === 33 || n === 366 ? 'ビジネス・経済' : t === 37 ? '教育・子育て' : '社会・政治'
  if (h === 4) return t === 41 ? '数学' : t === 49 ? '医学・健康' : '科学'
  if (h === 5) return n === 547 || n === 548 ? 'コンピュータ・IT' : n === 591 ? 'お金・投資' : n === 598 ? '医学・健康' : n === 599 ? '教育・子育て' : t === 59 ? '趣味・実用' : '科学'
  if (h === 6) return t === 69 ? 'コンピュータ・IT' : t >= 61 && t <= 66 ? '趣味・実用' : 'ビジネス・経済'
  if (h === 7) return n === 726 ? 'マンガ' : t === 75 || t >= 78 ? '趣味・実用' : '芸術'
  return h === 8 ? '語学' : h === 9 ? '文学・小説' : ''
}

/* ---------- 書名を整える ---------- */
// レーベル（「(講談社現代新書)」）や電子版の飾り（【電子限定特典付き】）を外す
export function bareTitle(t) {
  return String(t || '').normalize('NFKC')
    .replace(/【[^】]*】|\[[^\]]*\]/g, ' ')
    .replace(/\s*[(（][^()（）]*(?:文庫|新書|選書|叢書|BOOKS|ブックス|シリーズ|ライブラリー|単行本|Kindle|コミックス|ムック|全書|学芸|プリマー|版)[^()（）]*[)）]\s*/gi, ' ')
    .replace(/(?:Kindle\s*版|電子書籍版|電子版|合本版|完全版)\s*$/i, '')
    .replace(/\s+/g, ' ').trim()
}
const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s　・:：;；,，.。、!！?？「」『』【】（）()[\]〈〉《》―—–\-~〜"'“”‘’/／]+/g, '')
const surname = a => String(a || '').normalize('NFKC').split(/[,\s　/／・]/).filter(Boolean)[0] || ''

/* ---------- 同じ著者 ---------- */
// ジャンルの付いた本が2冊以上あって、ぜんぶ同じジャンルの著者 → Map(著者 → ジャンル)
export function authorGenres(books) {
  const m = new Map()
  for (const b of books) { const a = (b.subtitle || '').trim(); if (!a || !b.category) continue; const x = m.get(a) || new Map(); x.set(b.category, (x.get(b.category) || 0) + 1); m.set(a, x) }
  const out = new Map()
  for (const [a, x] of m) if (x.size === 1) { const [[g, n]] = [...x]; if (n >= 2) out.set(a, g) }
  return out
}

/* ---------- 3. 学習（単純ベイズ） ---------- */
// 書名の特徴：日本語は文字の2つ組、英数字は単語、末尾の (レーベル)
function feats(t) {
  const s = String(t || '').normalize('NFKC').toLowerCase().replace(/【[^】]*】/g, ' '), out = new Set()
  for (const w of s.split(/[\s　・:：,、。!?「」『』()（）[\]―—\-~〜/]+/).filter(Boolean)) {
    if (/^[a-z0-9.+#]+$/.test(w)) { if (w.length > 1) out.add('w:' + w); continue }
    for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2))
  }
  const lab = s.match(/[(（]([^()（）]*)[)）]\s*$/); if (lab) out.add('L:' + lab[1].replace(/\s*\d.*$/, ''))
  return [...out]
}
const ALPHA = 0.1
// books：ジャンルの付いた本。5冊以上あるジャンルだけを候補にする
export function trainGenre(books) {
  const cls = {}, df = {}; let n = 0
  for (const b of books) {
    if (!b.category) continue
    const k = (cls[b.category] ||= { n: 0, tot: 0, f: {} }); k.n++; n++
    for (const f of feats(b.title)) { k.f[f] = (k.f[f] || 0) + 1; k.tot++; df[f] = (df[f] || 0) + 1 }
  }
  const V = Object.keys(df).length
  return { n, V, df, cls: Object.entries(cls).filter(([, k]) => k.n >= 5) }
}
// → { g, p }（p：確からしさ 0〜1。2つ以上の特徴が知っているものでないと出さない）
export function predictGenre(m, title) {
  if (!m?.n) return null
  const fs = feats(title).filter(f => m.df[f]); if (fs.length < 2) return null
  const sc = m.cls.map(([c, k]) => { let s = Math.log(k.n / m.n); for (const f of fs) s += Math.log(((k.f[f] || 0) + ALPHA) / (k.tot + ALPHA * m.V)); return [c, s] }).sort((a, b) => b[1] - a[1])
  const T = Math.max(1, fs.length / 3), mx = sc[0][1], z = sc.reduce((a, [, s]) => a + Math.exp((s - mx) / T), 0)
  return { g: sc[0][0], p: 1 / z }
}

/* ---------- 2. Web で調べる ---------- */
const CACHE = 'ld:bookGenreWeb'
const cache = () => { try { return JSON.parse(localStorage.getItem(CACHE) || '{}') } catch { return {} } }
const saveCache = c => { try { localStorage.setItem(CACHE, JSON.stringify(c)) } catch { /* いっぱい */ } }
const sameBook = (want, got) => {
  const a = norm(want), b = norm(got); if (!a || !b) return false
  const n = Math.min(a.length, b.length, 12)
  return a.slice(0, n) === b.slice(0, n) || (a.length >= 6 && b.includes(a)) || (b.length >= 6 && a.includes(b))
}
async function ndl(params, signal) {
  const u = new URL('https://ndlsearch.ndl.go.jp/api/opensearch')
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v)
  u.searchParams.set('cnt', '15')
  const r = await fetch(u, { signal })
  if (!r.ok) throw new Error(`国立国会図書館サーチ ${r.status}`)
  const xml = await r.text(), out = []
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const e = m[1]
    const title = ((e.match(/<dc:title>([\s\S]*?)<\/dc:title>/) || e.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').replace(/&amp;/g, '&')
    const subj = [...e.matchAll(/<dc:subject[^>]*xsi:type="dcndl:(NDC\d*)"[^>]*>([^<]+)<\/dc:subject>/g)].map(x => ({ k: x[1], v: x[2].trim() }))
    const ndc = (subj.find(x => x.k === 'NDC10') || subj.find(x => x.k === 'NDC9') || subj[0])?.v || ''
    if (ndc) out.push({ title, ndc })
  }
  return out
}
async function ndlFor(b, signal) {
  const t = bareTitle(b.title), main = t.split(/\s|―|──|—|:|：|～|〜/)[0], au = surname(b.subtitle)
  const tries = [{ title: t, creator: au }]
  if (main && main !== t && main.length >= 4) tries.push({ title: main, creator: au })
  if (au) tries.push({ title: t })
  for (const q of tries) {
    const hit = (await ndl(q, signal)).find(x => sameBook(q.title, x.title) || sameBook(t, x.title))
    if (hit) return hit.ndc
  }
  return ''
}
// books → Map(id → { g, src, note })。onStep(済み, 全部)。NDL に届かなければ（ブラウザから使えないなど）そこで止めて reason を返す
export async function lookupWeb(books, { onStep, signal } = {}) {
  const c = cache(), out = new Map(); let done = 0, reason = ''
  const put = (b, v) => { c[b.id] = v; const g = v.cc ? guessGenre('', v.cc) : v.ndc ? ndcGenre(v.ndc) : ''; if (g) out.set(b.id, { g, src: v.cc ? 'cc' : 'ndl', note: v.cc ? `Cコード ${v.cc}` : `NDC ${v.ndc}` }) }
  // 前に調べた本
  const todo = []
  for (const b of books) { if (c[b.id]) { put(b, c[b.id]); done++ } else todo.push(b) }
  onStep?.(done, books.length)
  // ISBN がある本：openBD の Cコード（100冊ずつ）
  const withIsbn = todo.filter(b => toIsbn13(b.data?.isbn))
  if (withIsbn.length) {
    const meta = await openbdMeta(withIsbn.map(b => toIsbn13(b.data.isbn)))
    for (const b of withIsbn) { const m = meta.get(toIsbn13(b.data.isbn)); if (m?.cc) put(b, { cc: m.cc }) }
  }
  // 残り：国立国会図書館サーチ（3冊ずつ並べて）
  const rest = todo.filter(b => !c[b.id])
  done += todo.length - rest.length; onStep?.(done, books.length)
  let i = 0, fails = 0
  const worker = async () => {
    while (i < rest.length && !reason && !signal?.aborted) {
      const b = rest[i++]
      try { const ndc = await ndlFor(b, signal); put(b, { ndc, at: Date.now() }); fails = 0 }
      catch (e) { if (signal?.aborted) return; if (++fails >= 3 || done === 0) reason = e instanceof TypeError ? '国立国会図書館サーチにこのブラウザから届きませんでした' : (e.message || String(e)) }
      done++; onStep?.(done, books.length)
      if (done % 20 === 0) saveCache(c)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  saveCache(c)
  return { found: out, reason, stopped: !!signal?.aborted }
}
export const forgetWebLookups = () => localStorage.removeItem(CACHE)
