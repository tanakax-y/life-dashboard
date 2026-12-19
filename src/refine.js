// LifeLog の記録の補正（精緻化）：粒度が荒い記録を、ほかのデータとの整合から分け直してから集計する。LifeLog のデータそのものは変えない
//  ・たばこ … 1回のうち smokeMax 分までをたばこ。超えた分は、アプリ制作をしていた時間帯（ブラウザの履歴）と重なればアプリ制作、
//             重ならなければ「記録の延長（内容不明）」
//  ・準備・家事 … choresMax 分を超えた分のうち、アプリ制作の時間帯と重なるところはアプリ制作
//  ・家族 … 寝る時刻（bedtime）〜起きる時刻（wake）の分は、寝かしつけのまま眠っている時間として睡眠
//  ・夜の記録のすき間 … bedtime〜wake のあいだで何も記録がない90分以上のすき間は、睡眠（記録なし）
// 補正は設定（settings.refine）で切り替え・調整できる。結果は summarizeLifelog にそのまま渡せる形（actions・logs を足す）で返す
import { useState, useEffect, dayKey, addDays, startOfDay } from './lib.js'
import { sb, S, useStore } from './store.js'
import { guessDim } from './analysis.js'

export const REFINE_DEFAULT = { on: true, smokeMax: 15, choresMax: 30, bedtime: 22, wake: 6, nightGap: true, devAsLearn: true }
export const refineCfg = settings => ({ ...REFINE_DEFAULT, ...(settings?.refine || {}) })
// 補正でできる「仮のアクション」。dim で分類を決める（dimOf が a.dim を見る）
export const V = {
  dev: { id: '~dev', name: 'アプリ制作（推定）', icon: '💻', dim: 'dev', virtual: true },
  unk: { id: '~unk', name: '記録の延長（内容不明）', icon: '❔', dim: 'other', virtual: true },
  fsleep: { id: '~fsleep', name: '睡眠（寝かしつけから）', icon: '🌙', dim: 'sleep', virtual: true },
  gap: { id: '~gap', name: '睡眠（夜の記録なし）', icon: '💤', dim: 'sleep', virtual: true },
}
export const DEV_HOST = /(^|\.)(claude\.ai|code\.claude\.com|platform\.claude\.com|github\.com|supabase\.com|supabase\.co|vercel\.com|stackblitz\.com|codepen\.io)$/i

/* ---------- アプリ制作の時間帯（ブラウザの履歴：日 × サイトの最初・最後の時刻と回数） ---------- */
let devCache = { backend: null, rows: null, win: null, loading: false }
const devSubs = new Set()
async function loadDev() {
  const b = S.backend
  devCache = { backend: b, rows: null, win: null, loading: true }
  try {
    let rows
    if (b.demo) rows = (JSON.parse(localStorage.getItem('ld_demo_v1') || '{}').ld_web_days || [])
    else {
      const from = dayKey(addDays(new Date(), -420)); rows = []
      for (let i = 0; ; i += 1000) {
        const { data, error } = await sb.from('ld_web_days').select('day,host,visits,first_at,last_at').gte('day', from)
          .or('host.ilike.%claude%,host.ilike.%github.com,host.ilike.%supabase%,host.ilike.%vercel.com,host.ilike.%stackblitz%,host.ilike.%codepen%').order('day').order('host').range(i, i + 999)
        if (error) throw error
        rows.push(...data); if (data.length < 1000) break
      }
    }
    devCache.rows = rows.filter(r => DEV_HOST.test(r.host || ''))
  } catch (e) { console.warn(e); devCache.rows = [] }
  devCache.win = devWindows(devCache.rows)
  devCache.loading = false; devSubs.forEach(f => f(x => x + 1))
}
// アプリ制作の時間帯 { windows: { day: [[s, e], …] }, last: 'YYYY-MM-DD' }。読み込み中は null
export function useDevWindows() {
  const s = useStore()
  const [, set] = useState(0)
  useEffect(() => { devSubs.add(set); return () => devSubs.delete(set) }, [])
  useEffect(() => { if (s.ready && s.backend && devCache.backend !== s.backend && !devCache.loading) loadDev() }, [s.ready, s.backend])
  if (devCache.backend !== s.backend || !devCache.win) return null
  return devCache.win
}
export function devWindows(rows) {
  const by = {}
  let last = ''
  for (const r of rows) {
    if (r.day > last) last = r.day
    if (!(Number(r.visits) >= 2) || !r.first_at || !r.last_at) continue
    const o = (by[r.day] ||= { visits: 0, iv: [] })
    o.visits += Number(r.visits); o.iv.push([Date.parse(r.first_at), Date.parse(r.last_at) + 10 * 6e4])
  }
  const windows = {}
  for (const [d, o] of Object.entries(by)) if (o.visits >= 3) windows[d] = merge(o.iv)
  return { windows, last }
}

/* ---------- 区間の計算 ---------- */
const merge = xs => { const out = []; for (const [a, b] of [...xs].sort((p, q) => p[0] - q[0])) { const l = out[out.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]) } return out }
// [s, e) を、区間の集合 ws と重なる部分・重ならない部分に分ける
function splitBy(s, e, ws) {
  const inn = [], out = []; let x = s
  for (const [a, b] of ws) {
    if (b <= x || a >= e) continue
    if (a > x) out.push([x, Math.min(a, e)])
    inn.push([Math.max(a, x), Math.min(b, e)]); x = Math.min(b, e)
    if (x >= e) break
  }
  if (x < e) out.push([x, e])
  return { inn, out }
}
// [s, e) にかかる夜（bedtime 時〜翌 wake 時）の区間
function nights(s, e, bed, wake) {
  const out = []
  for (let d = startOfDay(addDays(new Date(s), -1)); d.getTime() < e; d = addDays(d, 1)) {
    const a = new Date(d); a.setHours(bed, 0, 0, 0)
    const b = addDays(d, 1); b.setHours(wake, 0, 0, 0)
    if (b.getTime() > s && a.getTime() < e) out.push([a.getTime(), b.getTime()])
  }
  return out
}
const dayWin = (dev, s, e) => { if (!dev) return []; const ks = new Set([dayKey(new Date(s)), dayKey(new Date(e))]); return merge([...ks].flatMap(k => dev.windows[k] || [])) }

/* ---------- 本体 ---------- */
// ll：LifeLog の読み込み結果。map：アクションの分類（settings.actionMap）。dev：useDevWindows の結果（なければ null）
// 返り値：{ ll（補正後）, report: { moves: { 'たばこ→アプリ制作': 分, … }, from, devLast } }
export function refineLifelog(ll, map = {}, cfg = REFINE_DEFAULT, dev = null) {
  if (!ll || ll.error || !cfg.on) return { ll, report: null }
  const acts = Object.fromEntries(ll.actions.map(a => [a.id, a]))
  const dimA = a => map[a.id] || a.dim || guessDim(a)
  const now = Date.now(), from28 = addDays(new Date(), -28).getTime()
  const moves = {}
  const mv = (k, s, e) => { if (e > s && e > from28) moves[k] = (moves[k] || 0) + (Math.min(e, now) - Math.max(s, from28)) / 6e4 }
  const out = []
  const push = (src, aid, s, e) => { if (e - s >= 6e4) out.push({ ...src, id: `${src.id}:${aid}:${s}`, action_id: aid, started_at: new Date(s).toISOString(), ended_at: new Date(e).toISOString() }) }
  const max = m => Math.max(1, Number(m) || 0) * 6e4
  for (const l of ll.logs) {
    const a = acts[l.action_id]
    const s = Date.parse(l.started_at), e = l.ended_at ? Date.parse(l.ended_at) : now
    if (!a || !(e > s) || e - s > 36 * 36e5) { out.push(l); continue }
    const dim = dimA(a)
    if (dim === 'smoke' && e - s > max(cfg.smokeMax)) {
      const cut = s + max(cfg.smokeMax)
      push(l, l.action_id, s, cut)
      const { inn, out: rest } = splitBy(cut, e, dayWin(dev, cut, e))
      for (const [x, y] of inn) { push(l, V.dev.id, x, y); mv('たばこ → アプリ制作', x, y) }
      for (const [x, y] of rest) { push(l, V.unk.id, x, y); mv('たばこ → 内容不明', x, y) }
    } else if (dim === 'chores' && dev && e - s > max(cfg.choresMax)) {
      const cut = s + max(cfg.choresMax)
      push(l, l.action_id, s, cut)
      const { inn, out: rest } = splitBy(cut, e, dayWin(dev, cut, e))
      for (const [x, y] of inn) { push(l, V.dev.id, x, y); mv('準備・家事 → アプリ制作', x, y) }
      for (const [x, y] of rest) push(l, l.action_id, x, y)
    } else if (dim === 'family') {
      const { inn, out: rest } = splitBy(s, e, nights(s, e, cfg.bedtime, cfg.wake))
      for (const [x, y] of rest) push(l, l.action_id, x, y)
      for (const [x, y] of inn) { push(l, V.fsleep.id, x, y); mv('家族 → 睡眠（寝かしつけ）', x, y) }
    } else out.push(l)
  }
  // 夜のすき間（何も記録がない90分以上）を睡眠に。14時間を超えるすき間は記録をつけていない日として除く
  if (cfg.nightGap) {
    const xs = out.map(l => [Date.parse(l.started_at), l.ended_at ? Date.parse(l.ended_at) : now]).sort((p, q) => p[0] - q[0])
    let end = xs.length ? xs[0][1] : 0
    for (let i = 1; i < xs.length; i++) {
      const [s, e] = xs[i]
      if (s - end >= 90 * 6e4 && s - end <= 14 * 36e5) {
        for (const [a, b] of nights(end, s, cfg.bedtime, cfg.wake)) {
          const x = Math.max(a, end), y = Math.min(b, s)
          if (y - x >= 90 * 6e4) { out.push({ id: `gap:${x}`, action_id: V.gap.id, started_at: new Date(x).toISOString(), ended_at: new Date(y).toISOString() }); mv('夜の記録なし → 睡眠', x, y) }
        }
      }
      end = Math.max(end, e)
    }
  }
  const virt = Object.values(V).map(v => ({ ...v, learn: v.id === V.dev.id && cfg.devAsLearn }))
  return { ll: { ...ll, actions: [...ll.actions, ...virt], logs: out }, report: { moves, devLast: dev?.last || null } }
}
