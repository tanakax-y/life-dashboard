// 家計・資産の月次：集計・毎日の支出・取り込み（MoneyForward / SBI証券 / Excel）・資産の計画
// 金額：明細（ld_fin_transactions）は円で支出がマイナス。資産の月次（ld_asset_months）と残高（ld_balances）は万円
import { pad, dayKey, keyToDate, todayKey, round, sum, uuid } from './lib.js'
import { S, api } from './store.js'

/* ---------------- 表示 ---------------- */
export const yen = (v, { sign = false, unit = true } = {}) => {
  if (v == null || isNaN(v)) return '—'
  const s = sign && v > 0 ? '+' : ''
  return `${s}${Math.round(v).toLocaleString('ja-JP')}${unit ? '円' : ''}`
}
// 万円（小数1桁まで）
export const man1 = (v, { sign = false } = {}) => (v == null || isNaN(v) ? '—' : `${sign && v > 0 ? '+' : ''}${round(v, Math.abs(v) >= 1000 ? 0 : 1).toLocaleString('ja-JP')}万円`)
export const ymKey = k => String(k).slice(0, 7) // 'YYYY-MM'
export const ymStart = ym => `${ym}-01`
export const ymEnd = ym => { const [y, m] = ym.split('-').map(Number); return dayKey(new Date(y, m, 0)) }
export const ymAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}` }
export const ymLabel = ym => { const [y, m] = ym.split('-').map(Number); return `${y}年${m}月` }
export const daysIn = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate() }
export const thisYm = () => ymKey(todayKey())

/* ---------------- 分類・項目の初期値 ---------------- */
export const GROUPS = { '00': '住まい・暮らし', '01': '買い物', '02': '医療・健康', '03': '交通', '04': '美容・ケア', '05': '学び', '06': '娯楽', '07': '通信・サービス', '08': '交際', '09': '手数料', '10': '税・寄付', '11': '自己投資', '99': 'その他' }
export const groupOf = code => GROUPS[String(code || '').padStart(4, '0').slice(0, 2)] || 'その他'
export const DEFAULT_CATEGORIES = [
  ['0001', '住宅'], ['0002', '子ども'], ['0003', '電気'], ['0004', 'ガス'], ['0005', '水道'], ['0006', '携帯電話'], ['0007', 'タバコ', true], ['0008', '生命保険'],
  ['0011', '食費', true], ['0012', '外食', true], ['0013', 'コンビニ', true], ['0101', '買い物', true], ['0102', '消耗品', true], ['0105', '衣服'],
  ['0202', '病院'], ['0203', '薬'], ['0302', '電車'], ['0403', 'タクシー'], ['0501', '本・雑誌', true], ['0502', '教育'], ['0601', 'くじ', true], ['0604', 'レジャー'],
  ['0701', '年会費'], ['0702', 'サブスク'], ['0703', 'WEBサービス'], ['0801', '贈り物'], ['0901', '手数料'], ['1001', 'ふるさと納税'], ['1002', '税金'], ['1114', '自己投資'],
  ['9001', '給与', false, 'income'], ['9002', '賞与', false, 'income'], ['9003', 'その他の収入', false, 'income'], ['9999', '未分類'],
]
const PALETTE = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)']
export const catColor = (c, i = 0) => c?.color || PALETTE[(Number(String(c?.code || '').replace(/\D/g, '')) || i) % PALETTE.length]
export const defaultCategoryRows = () => DEFAULT_CATEGORIES.map(([code, name, daily = false, kind = 'expense'], i) => ({ code, name, grp: kind === 'income' ? '収入' : groupOf(code), kind, daily, color: '', budget: null, position: i + 1, archived: false }))
export const DEFAULT_ITEMS = [['珈琲・水', '食費'], ['昼食', '外食'], ['夕飯', '食費'], ['Kindle', '本・雑誌'], ['Amazon', '買い物'], ['Rakuten', '買い物'], ['DAISO', '消耗品'], ['西友', '食費'], ['タバコ', 'タバコ'], ['他', '未分類']]

/* ---------------- 設定（1人1行） ---------------- */
export const finSettings = () => S.ld_fin_settings[0] || { daily_target: 10000, target_by_month: {}, items: [], rules: [], mf_map: {}, bucket_map: {}, asset_plan: {} }
export async function saveFinSettings(patch) {
  const row = S.ld_fin_settings[0]
  if (row) await api.update('ld_fin_settings', row.id, patch)
  else await api.add('ld_fin_settings', { daily_target: 10000, target_by_month: {}, items: [], rules: [], mf_map: {}, bucket_map: {}, asset_plan: {}, ...patch })
}
export const targetFor = (set, ym) => Number(set.target_by_month?.[ym] ?? set.daily_target ?? 10000)
// 分類が1つもなければ初期値を作る（毎日の支出の項目も）
export async function seedCategories() {
  if (S.ld_fin_categories.length) return
  await api.addMany('ld_fin_categories', defaultCategoryRows())
  const byName = Object.fromEntries(S.ld_fin_categories.map(c => [c.name, c.id]))
  if (!finSettings().items?.length) await saveFinSettings({ items: DEFAULT_ITEMS.map(([name, cat]) => ({ name, category_id: byName[cat] || null })) })
}

/* ---------------- 集計 ---------------- */
// 家計の集計に入る支出（excluded と収入・振替の分類を除く）
export function ledger(tx, cats) {
  const kind = Object.fromEntries(cats.map(c => [c.id, c.kind]))
  return tx.filter(t => !t.excluded && (kind[t.category_id] || 'expense') !== 'transfer')
}
// 分類 × 年・月。value は円（支出はマイナスのまま）
export function buildMatrix(tx, cats, year) {
  const rows = new Map() // category_id|'' → { cat, years:{y:v}, months:{m:v} }
  const get = id => { if (!rows.has(id)) rows.set(id, { id, cat: cats.find(c => c.id === id) || null, years: {}, months: {}, prevMonths: {}, n: 0 }); return rows.get(id) }
  const years = new Set(), monthsWithData = new Set()
  for (const t of ledger(tx, cats)) {
    const y = Number(t.date.slice(0, 4)), m = Number(t.date.slice(5, 7)), v = Number(t.amount) || 0
    years.add(y)
    const r = get(t.category_id || '')
    r.years[y] = (r.years[y] || 0) + v; r.n++
    if (y === year) { r.months[m] = (r.months[m] || 0) + v; monthsWithData.add(m) }
    if (y === year - 1) r.prevMonths[m] = (r.prevMonths[m] || 0) + v
  }
  const ys = [...years].sort((a, b) => a - b)
  const cur = ymKey(todayKey())
  // 月平均は「その年でデータのある月」で割る（今年は今月まで）
  const nMonths = Math.max(1, monthsWithData.size || (year === Number(cur.slice(0, 4)) ? Number(cur.slice(5, 7)) : 12))
  // 今年はまだ途中なので、前年も同じ月まで（1月〜今月）で比べる
  const partial = year === Number(cur.slice(0, 4)) ? Number(cur.slice(5, 7)) : 0
  const prevOf = r => { if (!partial) return r.years[year - 1]; const ks = Object.keys(r.prevMonths).filter(k => Number(k) <= partial); return ks.length ? ks.reduce((a, k) => a + r.prevMonths[k], 0) : undefined }
  const out = [...rows.values()].map(r => {
    const tot = r.years[year] || 0, prev = prevOf(r)
    return { ...r, total: tot, avg: tot / nMonths, prev: prev ?? null, diff: prev == null ? null : tot - prev, ratio: prev ? (tot - prev) / Math.abs(prev) : null }
  })
  const order = new Map(cats.map((c, i) => [c.id, [c.kind === 'income' ? 1 : 0, c.position ?? i]]))
  out.sort((a, b) => { const A = order.get(a.id) || [2, 1e9], B = order.get(b.id) || [2, 1e9]; return A[0] - B[0] || A[1] - B[1] })
  const totals = { years: {}, months: {} }
  for (const r of out) { if (r.cat?.kind === 'income') continue; for (const [y, v] of Object.entries(r.years)) totals.years[y] = (totals.years[y] || 0) + v; for (const [m, v] of Object.entries(r.months)) totals.months[m] = (totals.months[m] || 0) + v }
  totals.prev = out.filter(r => r.cat?.kind !== 'income' && r.prev != null).reduce((a, r) => a + r.prev, 0)
  return { rows: out, years: ys, nMonths, totals, partial }
}

// 証券会社への積立（カードの明細の「ＳＢＩ証券投信積立」「楽天証券投信積立」など）。毎日の支出には入れず、資産の「拠出」の実績にする（万円・月ごと）
export const INVEST_TX = /投信積立|積立.*証券|証券.*積立/
export function investByMonth(tx) {
  const out = {}
  for (const t of tx || []) if (Number(t.amount) < 0 && INVEST_TX.test(t.merchant || '')) { const ym = t.date.slice(0, 7); out[ym] = (out[ym] || 0) - Number(t.amount) / 10000 }
  return out
}

// 毎日の支出に入る明細：項目（item）がついたもの、または「毎日の支出に入れる」分類の支出
// （Excel から入れた月合計は日の明細ではないので、項目がない限り入れない）
export function isDaily(t, catMap) { const c = catMap[t.category_id]; return Number(t.amount) < 0 && (!!t.item || (!!c?.daily && !t.excluded && t.source !== 'excel')) }
export function dailyTable(tx, cats, set, ym) {
  const catMap = Object.fromEntries(cats.map(c => [c.id, c]))
  const target = targetFor(set, ym), n = daysIn(ym), today = todayKey()
  const items = [...(set.items || []).map(i => i.name)]
  const days = Array.from({ length: n }, (_, i) => ({ day: `${ym}-${pad(i + 1)}`, by: {}, total: 0, list: [] }))
  for (const t of tx) {
    if (!t.date.startsWith(ym) || !isDaily(t, catMap)) continue
    const d = days[Number(t.date.slice(8, 10)) - 1]; if (!d) continue
    const col = t.item || catMap[t.category_id]?.name || '他'
    if (!items.includes(col)) items.push(col)
    const v = -Number(t.amount)
    d.by[col] = (d.by[col] || 0) + v; d.total += v; d.list.push(t)
  }
  let cum = 0, spent = 0
  for (const d of days) {
    d.future = d.day > today
    d.target = target
    d.remain = target - d.total
    if (!d.future) { cum += d.remain; spent += d.total }
    d.monthRemain = d.future ? null : cum
    d.spent = d.future ? null : spent
  }
  const elapsed = days.filter(d => !d.future).length
  const colTotals = Object.fromEntries(items.map(k => [k, sum(days.map(d => d.by[k] || 0))]))
  const used = items.filter(k => colTotals[k] > 0 || (set.items || []).some(i => i.name === k))
  return { days, items: used, colTotals, target, elapsed, spent, budget: target * n, budgetToDate: target * elapsed, remainToDate: cum, perDayLeft: elapsed < n ? (target * n - spent) / (n - elapsed) : null }
}

/* ---------------- 自動分類（店名 → 分類・項目） ---------------- */
export function applyRules(merchant, rules = []) {
  const m = normalize(merchant)
  for (const r of rules) {
    if (!r.match) continue
    let hit = false
    try { hit = r.regex ? new RegExp(r.match, 'i').test(m) : m.toLowerCase().includes(normalize(r.match).toLowerCase()) } catch { hit = false }
    if (hit) return { category_id: r.category_id || null, item: r.item || '' }
  }
  return null
}
export const normalize = s => String(s ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim()

/* ---------------- CSV ---------------- */
// ファイルの文字コードを推定（MoneyForward・SBI証券の CSV は Shift_JIS のことが多い）
export function decodeText(buf) {
  const u8 = new Uint8Array(buf)
  if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return new TextDecoder('utf-8').decode(u8.slice(3))
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8) } catch { return new TextDecoder('shift_jis').decode(u8) }
}
export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false
  const s = text.replace(/\r\n?/g, '\n')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += ch; continue }
    if (ch === '"') q = true
    else if (ch === ',' || ch === '\t') { row.push(cell); cell = '' }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.map(r => r.map(c => c.trim()))
}
export const toNum = v => { if (v == null || v === '') return null; if (typeof v === 'number') return isFinite(v) ? v : null; const s = String(v).normalize('NFKC').replace(/[,円¥\s]/g, '').replace(/^\((.*)\)$/, '-$1').replace(/^▲/, '-'); if (s === '' || s === '-' || s === '--' || /^-+$/.test(s)) return null; const n = Number(s); return isFinite(n) ? n : null }
export function toDateKey(v) {
  if (v == null || v === '') return null
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` }
  const m = String(v).normalize('NFKC').match(/(\d{4})[\/\-年.](\d{1,2})[\/\-月.](\d{1,2})/)
  return m ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : null
}

/* ---------------- MoneyForward ME の入出金 CSV ---------------- */
// 列：計算対象,日付,内容,金額（円）,保有金融機関,大項目,中項目,メモ,振替,ID
export function parseMF(text) {
  const rows = parseCSV(text)
  const h = rows.findIndex(r => r.some(c => /日付/.test(c)) && r.some(c => /金額/.test(c)))
  if (h < 0) throw new Error('MoneyForward の入出金 CSV の見出し（日付・金額）が見つかりません')
  const head = rows[h], col = re => head.findIndex(c => re.test(c))
  const C = { calc: col(/計算対象/), date: col(/日付/), name: col(/内容/), amount: col(/金額/), inst: col(/保有金融機関|金融機関/), big: col(/大項目/), mid: col(/中項目/), memo: col(/メモ/), transfer: col(/振替/), id: col(/^ID$/i) }
  const out = []
  for (const r of rows.slice(h + 1)) {
    const date = toDateKey(r[C.date]), amount = toNum(r[C.amount])
    if (!date || amount == null) continue
    const id = C.id >= 0 && r[C.id] ? r[C.id] : `${date}|${r[C.name]}|${amount}|${r[C.inst] || ''}`
    out.push({ date, amount, merchant: r[C.name] || '', account: C.inst >= 0 ? r[C.inst] || '' : '', big: C.big >= 0 ? r[C.big] || '' : '', mid: C.mid >= 0 ? r[C.mid] || '' : '', memo: C.memo >= 0 ? r[C.memo] || '' : '', counted: C.calc < 0 || r[C.calc] !== '0', transfer: C.transfer >= 0 && r[C.transfer] === '1', external_id: 'mf:' + id })
  }
  return out
}
// MoneyForward の中項目 → こちらの分類（名前の近いもの）
const MF_GUESS = [[/外食|カフェ/, '外食'], [/食料品|食費|朝ご飯|昼ご飯|夕ご飯/, '食費'], [/コンビニ/, 'コンビニ'], [/家賃|ローン|管理費|住宅/, '住宅'], [/電気/, '電気'], [/ガス/, 'ガス'], [/水道/, '水道'], [/携帯|電話/, '携帯電話'], [/書籍|本/, '本・雑誌'], [/日用品|消耗/, '消耗品'], [/衣服|服|靴/, '衣服'], [/病院|医療/, '病院'], [/薬/, '薬'], [/電車|交通/, '電車'], [/タクシー/, 'タクシー'], [/生命保険|保険/, '生命保険'], [/ふるさと/, 'ふるさと納税'], [/税/, '税金'], [/教育|学費|塾|習い事/, '教育'], [/レジャー|旅行|趣味|娯楽/, 'レジャー'], [/サブスク|動画|音楽/, 'サブスク'], [/情報サービス|インターネット|WEB/i, 'WEBサービス'], [/プレゼント|贈/, '贈り物'], [/手数料/, '手数料'], [/給与/, '給与'], [/賞与/, '賞与'], [/収入/, 'その他の収入'], [/たばこ|タバコ/, 'タバコ'], [/宝くじ|くじ/, 'くじ']]
export function guessCategoryId(text, cats) {
  const s = normalize(text)
  const exact = cats.find(c => c.name === s); if (exact) return exact.id
  for (const [re, name] of MF_GUESS) if (re.test(s)) { const c = cats.find(x => x.name === name); if (c) return c.id }
  return null
}

/* ---------------- SBI証券の保有証券 CSV（ポートフォリオ） ---------------- */
// 「株式（現物/NISA預り）」などの見出しごとに 評価額・損益 を合計する
export function parseSBI(text) {
  const rows = parseCSV(text)
  let asOf = null
  for (const r of rows.slice(0, 12)) for (const c of r) { const k = toDateKey(c); if (k) { asOf = k; break } } // 先頭付近の日付
  const sections = []; let cur = null, idx = null
  for (const r of rows) {
    const cells = r.filter(c => c !== '')
    if (!cells.length) { idx = null; continue }
    const first = r.find(c => c !== '') || ''
    if (cells.length <= 2 && /(株式|投資信託|債券|外国|MMF|MRF|ETF|預り)/.test(first) && !/合計/.test(first)) { cur = { label: first, bucket: /NISA/i.test(first) ? 'nisa' : 'general', value: 0, gain: 0, items: [] }; sections.push(cur); idx = null; continue }
    if (r.some(c => /評価額/.test(c)) && r.some(c => /(銘柄|ファンド|名称)/.test(c) || /数量|保有/.test(c))) { idx = { value: r.findIndex(c => /評価額/.test(c)), gain: r.findIndex(c => /^損益$|評価損益|損益\(円\)|損益（円）/.test(c)) }; if (idx.gain < 0) idx.gain = r.findIndex(c => /損益/.test(c) && !/[%％]/.test(c)); continue }
    if (cur && idx && !/合計/.test(first)) {
      const v = toNum(r[idx.value]); if (v == null) continue
      const g = idx.gain >= 0 ? toNum(r[idx.gain]) : null
      cur.items.push({ name: first, value: v, gain: g }); cur.value += v; cur.gain += g || 0
    }
  }
  const used = sections.filter(s => s.items.length)
  if (!used.length) throw new Error('評価額の列が見つかりません。SBI証券の「ポートフォリオ」→ CSV ダウンロードのファイルか確認してください')
  return { asOf: asOf || todayKey(), sections: used }
}

/* ---------------- 資産：bucket と科目 ---------------- */
export const BUCKETS = { nisa: 'NISA', general: '一般（特定）', cash: '証券口座の現金', dc: '確定拠出年金', espp: '持株会' }
export const LINES = { invest: { label: '証券（NISA・特定・口座の現金）', buckets: ['nisa', 'general', 'cash'], color: 'var(--s1)' }, dc: { label: '確定拠出年金（DC）', buckets: ['dc'], color: 'var(--s7)' }, espp: { label: '持株会', buckets: ['espp'], color: 'var(--s4)' } }
export const BUCKET_COLOR = { nisa: 'var(--s1)', general: 'var(--s3)', cash: 'var(--s6)', dc: 'var(--s7)', espp: 'var(--s4)' }
export const BUCKET_KIND = { nisa: 'invest', general: 'invest', cash: 'invest', dc: 'pension', espp: 'invest' }
export function guessBucket(a) {
  const n = normalize(a.name)
  if (/NISA/i.test(n)) return 'nisa'
  if (/iDeCo|確定拠出|DC|企業型/i.test(n)) return 'dc'
  if (/持株/.test(n)) return 'espp'
  if (/特定|一般|証券|投信|株/.test(n) && a.kind === 'invest') return 'general'
  if (/証券.*(現金|預り|MRF)|買付余力/.test(n)) return 'cash'
  if (a.kind === 'invest') return 'general'
  if (a.kind === 'pension') return 'dc'
  return null
}
export const bucketOf = (a, map = {}) => (a.id in map ? map[a.id] || null : guessBucket(a))

// 月ごとの bucket 別の残高（万円）。その月末までの最新の記録を使う（記録が始まる前の月は null）
export function monthlyActuals(accounts, balances, map, months) {
  const acc = accounts.filter(a => bucketOf(a, map))
  const byAcc = {}; for (const b of balances) (byAcc[b.account_id] ||= []).push(b)
  for (const k in byAcc) byAcc[k].sort((a, b) => (a.as_of < b.as_of ? -1 : 1))
  const lastRecord = balances.reduce((m, b) => (acc.some(a => a.id === b.account_id) && b.as_of > m ? b.as_of : m), '')
  return months.map(ym => {
    const end = ymEnd(ym), out = { ym, total: 0, any: false }
    if (!lastRecord || ymStart(ym) > lastRecord) return { ym, total: null, any: false }
    for (const a of acc) {
      const list = byAcc[a.id] || []; let v = null
      for (const b of list) { if (b.as_of <= end) v = Number(b.amount); else break }
      if (v == null) continue
      const k = bucketOf(a, map); out[k] = (out[k] || 0) + v; out.total += v; out.any = true
    }
    if (!out.any) out.total = null
    return out
  })
}

// 計画を作る：毎月 (1+年率)^(1/12) で増やし、毎月の積立と賞与月の上乗せを足す
// rate：値上がり（年%）。distYield：分配金・配当の利回り（年%、残高に対して毎月 1/12 ずつ）。
// reinvest：分配金を再投資するか（しないなら受け取って残高には足さない）。tax：分配金にかかる税（%。NISA なら 0）
export function genPlan({ from, months = 120, start = 0, monthly = 0, bonus = 0, bonusMonths = [6, 12], rate = 3, distYield = 0, reinvest = true, tax = 0 }) {
  const g = (1 + Number(rate) / 100) ** (1 / 12)
  const dy = (Number(distYield) || 0) / 100 / 12, keep = 1 - (Number(tax) || 0) / 100
  let v = Number(start) || 0
  const out = []
  for (let i = 0; i < months; i++) {
    const ym = ymAdd(from, i), m = Number(ym.slice(5, 7))
    const b = bonusMonths.includes(m) ? Number(bonus) || 0 : 0
    const dist = i === 0 ? 0 : v * dy * keep
    v = (i === 0 ? v : v * g) + (Number(monthly) || 0) + b + (reinvest ? dist : 0)
    // 始めの残高は最初の月の拠出として数える（累計拠出・含み益の起点になる）
    out.push({ ym, plan_value: round(v, 4), plan_contrib: (Number(monthly) || 0) + (i === 0 ? Number(start) || 0 : 0), plan_bonus: b, plan_dist: dy ? round(dist, 4) : null })
  }
  return out
}
// 計画の条件を1行で
export const planSummary = q => !q ? '' : [`${ymLabel(q.from)}から${q.months}か月`, `始めの残高 ${q.start || 0}万円`, `毎月 ${q.monthly || 0}万円`, Number(q.bonus) ? `賞与月（${[].concat(q.bonusMonths ?? '6,12').join(',')}月）+${q.bonus}万円` : '', `値上がり 年${q.rate || 0}%`, Number(q.distYield) ? `分配金 年${q.distYield}%（${q.reinvest === false || q.reinvest === 'false' ? '受け取る' : '再投資'}・税${q.tax || 0}%）` : '分配金なし'].filter(Boolean).join('・')

/* ---------------- Excel（ブラウザで読む。SheetJS を CDN から必要なときだけ） ---------------- */
let XLSXmod = null
export async function loadXLSX() { if (!XLSXmod) XLSXmod = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs'); return XLSXmod }
export async function readBook(buf) { const X = await loadXLSX(); return X.read(buf, { type: 'array', bookSheets: true }).SheetNames }
export async function readSheet(buf, name) {
  const X = await loadXLSX()
  const wb = X.read(buf, { type: 'array', sheets: [name], cellFormula: false, cellHTML: false, cellText: false })
  const ws = wb.Sheets[name]
  return X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true })
}
export const colName = i => { let s = '', n = i + 1; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26) } return s }
const isInt = (v, a, b) => typeof v === 'number' && Number.isInteger(v) && v >= a && v <= b
const txt = v => (v == null ? '' : typeof v === 'string' ? normalize(v) : '')
// 見出しの文字（データの上の数行と、左にある大見出し）
export function headerText(grid, c, upto) {
  const parts = []
  for (let r = Math.max(0, upto - 5); r < upto; r++) {
    const row = grid[r] || []; let t = txt(row[c])
    // 大見出し（結合セル）は左から引き継ぐ。ただし下の行にこの列の小見出しがあるときだけ
    const below = () => { for (let q = r + 1; q < upto; q++) if (txt(grid[q]?.[c])) return true; return false }
    if (!t && r < upto - 1 && below()) { for (let k = c - 1; k >= Math.max(0, c - 12); k--) { const u = txt(row[k]); if (u) { t = u + '›'; break } } }
    if (t) parts.push(t)
  }
  return parts.join(' ').replace(/›\s*/g, '› ')
}

// 支出（分類 × 月の横長の表）：年の行・月の行を探し、1〜12 と並ぶ列を月として読む
export function detectWide(grid) {
  const R = Math.min(grid.length, 40)
  let monthRow = -1, best = 0
  for (let r = 0; r < R; r++) { const n = (grid[r] || []).filter(v => isInt(v, 1, 12)).length; if (n > best) { best = n; monthRow = r } }
  if (monthRow < 0 || best < 3) throw new Error('月（1〜12）の見出しの行が見つかりません')
  let yearRow = -1; best = 0
  for (let r = Math.max(0, monthRow - 4); r < monthRow; r++) { const n = (grid[r] || []).filter(v => isInt(v, 1990, 2100)).length; if (n > best) { best = n; yearRow = r } }
  // 分類名の列：データ行で文字が多い列。番号の列：その左で数字が多い列
  const dataRows = grid.slice(monthRow + 1, monthRow + 80)
  const score = c => dataRows.filter(r => txt(r?.[c]) && !/^[-*]$/.test(txt(r?.[c]))).length
  let nameCol = 0, ns = 0
  for (let c = 0; c < 8; c++) { const s = score(c); if (s > ns) { ns = s; nameCol = c } }
  let codeCol = -1; best = 0
  for (let c = 0; c < nameCol; c++) { const n = dataRows.filter(r => isInt(r?.[c], 0, 99999)).length; if (n > best) { best = n; codeCol = c } }
  const runs = []; let run = null
  const width = Math.max(...grid.slice(0, monthRow + 1).map(r => (r || []).length))
  const yr = c => (yearRow >= 0 && isInt(grid[yearRow]?.[c], 1990, 2100) ? grid[yearRow][c] : null)
  for (let c = 0; c < width; c++) {
    const m = grid[monthRow]?.[c]
    if (!isInt(m, 1, 12)) continue
    if (run && m === run.cols[run.cols.length - 1].m + 1) run.cols.push({ c, m })
    else { run = { cols: [{ c, m }] }; runs.push(run) }
  }
  const good = runs.filter(r => r.cols.length >= 2)
  // 年：月の列の上にあればそれ、なければ区切りのすぐ右（年合計の列）、それもなければ前の年 + 1
  let prevYear = null
  for (const r of good) {
    const inRun = r.cols.map(x => yr(x.c)).find(Boolean)
    const last = r.cols[r.cols.length - 1].c
    let after = null; for (let c = last + 1; c <= last + 3; c++) if (yr(c)) { after = yr(c); break }
    r.year = inRun || after || (prevYear ? prevYear + 1 : null); prevYear = r.year
  }
  const years = new Set(good.map(r => r.year))
  const yearOnly = []
  if (yearRow >= 0) for (let c = 0; c < width; c++) { const y = yr(c); if (y && !years.has(y) && grid[monthRow]?.[c] == null && !yearOnly.some(x => x.year === y)) yearOnly.push({ year: y, c }) }
  // 分類の行に「*」などの印がついた列があれば、印のある行だけを読む（表の下の集計を拾わないため）
  let markCol = -1, mark = ''
  for (let c = 0; c < nameCol; c++) {
    const cnt = {}; for (const r of dataRows) { if (!txt(r?.[nameCol])) continue; const t = txt(r?.[c]); if (t && t.length <= 2 && !/^\d+$/.test(t)) cnt[t] = (cnt[t] || 0) + 1 }
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]
    if (top && top[1] >= 8) { markCol = c; mark = top[0]; break }
  }
  return { monthRow, yearRow, nameCol, codeCol, markCol, mark, useMark: markCol >= 0, dataStart: monthRow + 1, runs: good.filter(r => r.year), yearOnly }
}
export function parseWide(grid, cfg) {
  const out = []
  for (let r = cfg.dataStart; r < grid.length; r++) {
    const row = grid[r] || []
    const name = txt(row[cfg.nameCol])
    if (!name || /^(合計|総計|小計|total)$/i.test(name)) continue
    if (cfg.useMark && cfg.markCol >= 0 && txt(row[cfg.markCol]) !== cfg.mark) continue
    const rawCode = cfg.codeCol >= 0 ? row[cfg.codeCol] : null
    const code = isInt(rawCode, 0, 99999) ? String(rawCode).padStart(4, '0') : ''
    for (const run of cfg.runs) {
      if (!run.on) continue
      for (const { c, m } of run.cols) { const v = toNum(row[c]); if (v) out.push({ code, name, ym: `${run.year}-${pad(m)}`, amount: v }) }
    }
    for (const y of cfg.yearOnly || []) if (y.on) { const v = toNum(row[y.c]); if (v) out.push({ code, name, ym: `${y.year}-12`, amount: v, yearOnly: true }) }
  }
  return out
}

// 毎日の支出（1行1日）：日付の列・目標の列、そのあいだの項目の列、日残・月残・支出累計は読み飛ばす
export function detectDaily(grid) {
  let head = -1
  for (let r = 0; r < Math.min(grid.length, 30); r++) { const row = (grid[r] || []).map(txt); if (row.some(t => /^(DATE|日付)$/i.test(t))) { head = r; break } }
  if (head < 0) throw new Error('「DATE」または「日付」の見出しが見つかりません')
  const row = (grid[head] || []).map(txt)
  const dateCol = row.findIndex(t => /^(DATE|日付)$/i.test(t))
  const targetCol = row.findIndex(t => /^(Target|目標|予算)$/i.test(t))
  const memoCol = row.findIndex(t => /^(メモ|memo|備考)$/i.test(t))
  const stop = row.findIndex((t, i) => i > dateCol && /^(日残|残り|残|月残|支出累計|合計)$/.test(t))
  const items = []
  for (let c = Math.max(dateCol, targetCol) + 1; c < (stop > 0 ? stop : row.length); c++) { const t = row[c]; if (t && !/^[*＊]$|^(WD|曜日)$/i.test(t) && c !== memoCol) items.push({ c, name: t, on: true }) }
  return { head, dateCol, targetCol, memoCol, items }
}
export function parseDaily(grid, cfg) {
  const tx = [], targets = {}
  for (let r = cfg.head + 1; r < grid.length; r++) {
    const row = grid[r] || []
    const date = toDateKey(row[cfg.dateCol]); if (!date) continue
    const tg = cfg.targetCol >= 0 ? toNum(row[cfg.targetCol]) : null
    if (tg) { const ym = ymKey(date); (targets[ym] ||= {})[tg] = ((targets[ym] || {})[tg] || 0) + 1 }
    const memo = cfg.memoCol >= 0 ? txt(row[cfg.memoCol]) : ''
    let first = true
    for (const it of cfg.items) {
      if (!it.on) continue
      const v = toNum(row[it.c]); if (!v) continue
      tx.push({ date, item: it.name, amount: -v, memo: first && memo ? memo : '' }); first = false
    }
  }
  // 月ごとにいちばん多い目標
  const tgt = {}; for (const [ym, m] of Object.entries(targets)) tgt[ym] = Number(Object.entries(m).sort((a, b) => b[1] - a[1])[0][0])
  return { tx, targets: tgt }
}

// 資産（1行1か月）：年・月の列を探す（年は1月の行だけのことが多いので下に引き継ぐ）
export const ASSET_FIELDS = {
  invest: [['plan_value', '計画（運用の総額）', /^計画$|計画総額|計画残高/], ['contrib', '毎月の投資', /mthly|月々|月額|毎月/i], ['bonus', 'ボーナス投資', /bou?nus|賞与|ボーナス/i], ['plan_dist', '計画の分配金（月）', /計画分配(?!.*年)/], ['nisa', '月末実績：NISA', /NISA/i], ['general', '月末実績：一般', /一般|特定/], ['cash', '月末実績：現金', /現金/], ['total', '月末実績：合計（内訳がないとき）', /^資産$|月末実績.*資産/], ['dist', '分配金（実績）', /分配金.*実績|^分配金$/], ['gain', '含み益（実績）', /含み益.*実績/]],
  dc: [['plan_value', '計画', /^計画$|計画額|計画残高/], ['contrib', '掛金（月）', /掛金(?!累計)/], ['dc', '評価額（月末）', /評価額|資産/]],
  espp: [['plan_value', '計画', /^計画$|計画額|計画残高/], ['contrib', '掛金（月々）', /掛金.*月々|月々/], ['bonus', '掛金（賞与）', /賞与/], ['incentive', '奨励金（月）', /奨励金.*月|奨励金/], ['shares', '株式数', /株式数|株数/], ['dist', '配当', /配当(?!.*(税|率|／))/], ['dist_net', '配当（税引後）', /税引後|税後/], ['espp', '時価（月末）', /時価|資産額|評価額/]],
}
export function detectAssetCols(grid) {
  const R = Math.min(grid.length, 400)
  let monthCol = -1, best = 0
  const width = Math.max(...grid.slice(0, 40).map(r => (r || []).length))
  for (let c = 0; c < Math.min(width, 30); c++) {
    let n = 0; for (let r = 1; r < R; r++) { const a = grid[r - 1]?.[c], b = grid[r]?.[c]; if (isInt(a, 1, 12) && isInt(b, 1, 12) && (b === a + 1 || (a === 12 && b === 1))) n++ }
    if (n > best) { best = n; monthCol = c }
  }
  if (monthCol < 0 || best < 3) throw new Error('月（1〜12 が続く列）が見つかりません')
  // 年の列：月の列のすぐ左を優先（金額の列にたまたま 2000 前後の数が入ることがあるため）
  let yearCol = -1; best = 0
  const yearsIn = c => grid.slice(0, R).filter(r => isInt(r?.[c], 1990, 2100)).length
  for (let c = monthCol - 1; c >= Math.max(0, monthCol - 3); c--) { const n = yearsIn(c); if (n > best) { best = n; yearCol = c } }
  if (yearCol < 0) for (let c = 0; c < Math.min(width, 30); c++) { if (c === monthCol) continue; const n = yearsIn(c); if (n > best) { best = n; yearCol = c } }
  let dataStart = grid.findIndex(r => isInt(r?.[monthCol], 1, 12))
  return { monthCol, yearCol, dataStart, width }
}
export function guessAssetMap(grid, base, line) {
  const map = {}, used = new Set([base.monthCol, base.yearCol])
  for (const [key, , re] of ASSET_FIELDS[line]) {
    for (let c = 0; c < base.width; c++) {
      if (used.has(c)) continue
      const h = headerText(grid, c, base.dataStart)
      const last = h.split(' ').pop() || ''
      if (re.test(last) || re.test(h.replace(/›/g, ''))) { if (/年額|累計/.test(last) && !/累計/.test(re.source)) continue; map[key] = c; used.add(c); break }
    }
  }
  return map
}
export function parseAssetRows(grid, base, map, unit = 1) {
  const out = []; let year = null, prevM = null
  for (let r = base.dataStart; r < grid.length; r++) {
    const row = grid[r] || []
    const y = base.yearCol >= 0 && isInt(row[base.yearCol], 1990, 2100) ? row[base.yearCol] : null
    const m = isInt(row[base.monthCol], 1, 12) ? row[base.monthCol] : null
    if (y) year = y
    if (!m) continue
    if (!y && prevM === 12 && m === 1 && year) year++
    prevM = m
    if (!year) continue
    const rec = { ym: `${year}-${pad(m)}` }
    for (const [k, c] of Object.entries(map)) { if (c == null || c === '') continue; const v = toNum(row[c]); if (v != null) rec[k] = k === 'shares' ? v : round(v * unit, 4) }
    out.push(rec)
  }
  // 同じ月が2行あれば後のもの
  const by = new Map(); for (const r of out) by.set(r.ym, { ...(by.get(r.ym) || {}), ...r })
  return [...by.values()].sort((a, b) => (a.ym < b.ym ? -1 : 1))
}

export const newId = uuid
