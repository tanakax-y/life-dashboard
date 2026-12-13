// 家計の実績（ld_fin_transactions）から、将来の見通しの生活費・ゆとり費を作る。
// 分類ごとに直近12か月の合計を出し、「生活費・ゆとり費・ほかの表で計上（住宅・保険・教育・税）・入れない」に振り分ける
export const LIVING_DEST = {
  living: '生活費', leisure: 'ゆとり費', kids: '生活費（子ども。独立まで）',
  housing: '住宅関連費の表で計上', insurance: '保険の表で計上', edu: '教育費で計上', tax: '税・ふるさと納税で計上', skip: '入れない',
}
// 分類の名前・グループから、はじめの振り分けを決める
export function defaultDest(cat) {
  const n = cat?.name || '', g = cat?.grp || ''
  if (!cat || cat.kind === 'income') return 'skip'
  if (/^住宅$|家賃|管理費|住宅ローン/.test(n)) return 'housing'
  if (/保険/.test(n)) return 'insurance'
  if (/^教育$|保育|塾|習い事/.test(n)) return 'edu'
  if (/ふるさと|^税金$|住民税|固定資産/.test(n)) return 'tax'
  if (/会社オフィシャル|立替|特別/.test(n)) return 'skip'
  if (/^子ども$/.test(n)) return 'kids'
  if (/外食|居酒屋|バー|タバコ|ネイル|交際|贈り物|趣味|本・雑誌|くじ|博物館|劇場|レジャー|旅行/.test(n) || /娯楽|交際/.test(g)) return 'leisure'
  return 'living'
}
const ymOf = d => d.slice(0, 7)
const ymAdd = (s, n) => { const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)) - 1 + n; return `${y + Math.floor(m / 12)}-${String(((m % 12) + 12) % 12 + 1).padStart(2, '0')}` }
// 直近 months か月（今月を除く）の分類ごとの合計（円・支出はプラス）
export function bookByCategory(txs = [], cats = [], months = 12, nowYm) {
  const to = ymAdd(nowYm, -1), from = ymAdd(nowYm, -months)
  const byId = Object.fromEntries(cats.map(c => [c.id, c]))
  const out = {}
  for (const t of txs) {
    if (t.excluded || !t.date) continue
    const ym = ymOf(t.date); if (ym < from || ym > to) continue
    const c = byId[t.category_id]
    if (c?.kind === 'income') continue
    const k = t.category_id || 'none'
    const o = (out[k] ||= { id: k, name: c?.name || '（未分類）', grp: c?.grp || '', cat: c, total: 0, months: new Set() })
    o.total += -Number(t.amount || 0); o.months.add(ym)
  }
  return { from, to, rows: Object.values(out).filter(o => Math.abs(o.total) >= 1).map(o => ({ ...o, months: o.months.size })).sort((a, b) => b.total - a.total) }
}
// 振り分けから、支出の表の行（万円/年）を作る。グループ（食費・光熱…の上の区分）ごとに1行
export function linesFromBook(rows, map, { age, endAge, kidsUntilAge }) {
  const acc = {}
  for (const r of rows) {
    const d = map[r.id] || defaultDest(r.cat)
    if (!['living', 'leisure', 'kids'].includes(d)) continue
    // 年5万円以上の分類は1行ずつ、それより小さいものは「その他」にまとめる
    const big = r.total >= 50000 || d === 'kids'
    const key = big ? `${d}|${r.name}` : `${d}|その他`
    const o = (acc[key] ||= { d, label: big ? r.name : 'その他', total: 0, cats: [] })
    o.total += r.total; o.cats.push(r.name)
  }
  return Object.values(acc).filter(o => o.total > 0).sort((a, b) => b.total - a.total).map(o => ({
    name: `${o.d === 'leisure' ? 'ゆとり費' : '生活費'}：${o.label}`, type: o.d === 'leisure' ? 'leisure' : 'living',
    amount: Math.round(o.total / 1000) / 10, from: age, to: o.d === 'kids' ? kidsUntilAge : endAge, inflate: true, book: true, note: o.cats.join('・'),
  }))
}
