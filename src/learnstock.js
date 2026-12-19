// LearnStock（別アプリ）の記録を、学び → LearnStock で読むだけ。同じ Supabase の ls_* テーブル（自分の行だけ読める）
//   ・ここからは書き込まない。読む量をしぼる（集計は直近120日、新着・用語は少しだけ）
import { useState, useEffect, dayKey, addDays } from './lib.js'
import { sb, S, useStore } from './store.js'

export const LS_URL = 'https://tanakax-y.github.io/learnstock/'
const listeners = new Set()
let cache = { backend: null, data: null, error: null, loading: false }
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
const need = r => { if (r.error) throw r.error; return r }

async function loadRemote() {
  const from = dayKey(addDays(new Date(), -120))
  const [stats, all, recent, topics, terms, nTerms, nCards, feed] = await Promise.all([
    sb.from('ls_daily_stats').select('day,xp,items_consumed,items_read,cards_reviewed,cards_correct,terms_added,creations').gte('day', from).order('day').then(need),
    fetchAll(() => sb.from('ls_items').select('id,source,kind,status,captured_at,topic_ids').eq('deleted', false).order('captured_at').order('id')),
    sb.from('ls_items').select('id,title,url,source,kind,status,captured_at,importance,tldr:summary->>tldr').eq('deleted', false).neq('source', 'Google Drive').order('captured_at', { ascending: false }).limit(20).then(need),
    sb.from('ls_topics').select('id,name,parent_id').eq('deleted', false).then(need),
    sb.from('ls_terms').select('id,name,kind,meaning_ja,definition,starred,created_at').eq('deleted', false).order('created_at', { ascending: false }).limit(24).then(need),
    sb.from('ls_terms').select('id', { count: 'exact', head: true }).eq('deleted', false).then(need),
    sb.from('ls_cards').select('id', { count: 'exact', head: true }).eq('deleted', false).then(need),
    sb.from('ls_feed_entries').select('id,title,url,importance,digest,published_at,status,created_at').eq('deleted', false).gte('importance', 4).order('created_at', { ascending: false }).limit(12).then(need),
  ])
  return { stats: stats.data, all, recent: recent.data, topics: topics.data, terms: terms.data, nTerms: nTerms.count || 0, nCards: nCards.count || 0, feed: feed.data }
}
async function load() {
  const b = S.backend
  cache = { backend: b, data: null, error: null, loading: true }; ping()
  try { cache.data = b.demo ? (await import('./demo.js')).buildLearnStockDemo() : await loadRemote() }
  catch (e) { console.error(e); cache.error = e.message || String(e) }
  cache.loading = false; ping()
}
// { data, error, loading }。data は null のあいだ読み込み中
export function useLearnStock() {
  const s = useStore()
  const [, set] = useState(0)
  useEffect(() => { const f = () => set(x => x + 1); listeners.add(f); return () => listeners.delete(f) }, [])
  useEffect(() => { if (s.ready && s.backend && cache.backend !== s.backend && !cache.loading) load() }, [s.ready, s.backend])
  return cache.backend === s.backend ? cache : { data: null, error: null, loading: true }
}
export const reloadLearnStock = () => { if (S.backend) load() }
