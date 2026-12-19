// つなぎ（docs/redesign-2026-12.md 4章）：日付・ISBN・キーワードのように計算でつなげるものは保存せず、ここの関数でつなぐ。
// どのボードも同じ関数を使う。LifeLog のデータは読むだけ
import { todayKey, keyToDate, daysBetween } from './lib.js'
import { SP_TYPES } from './studyplus.js'

/* ---------- ISBN ---------- */
export const isbnDigits = s => String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase()
export function toIsbn13(s) {
  const d = isbnDigits(s)
  if (d.length === 13) return d
  if (d.length !== 10) return ''
  const b = '978' + d.slice(0, 9)
  const sum = [...b].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0)
  return b + ((10 - (sum % 10)) % 10)
}
export function toIsbn10(s) {
  const d = isbnDigits(s)
  if (d.length === 10) return d
  if (d.length !== 13 || !d.startsWith('978')) return ''
  const b = d.slice(3, 12)
  const sum = [...b].reduce((a, c, i) => a + Number(c) * (10 - i), 0)
  const c = (11 - (sum % 11)) % 11
  return b + (c === 10 ? 'X' : c)
}
// Studyplus の書籍の教材コード「ASIN4004150930」＝ 日本の本の ISBN-10
export const asinIsbn10 = code => (/^ASIN(\d{9}[\dX])$/i.exec(String(code || '').trim()) || [])[1]?.toUpperCase() || ''

// 書名をくらべる形に（全角・半角、空白、記号、かっこの中の巻数表記の揺れをならす）
export const normTitle = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s・:：,、。.!?'"「」『』()[\]【】〈〉《》~〜\-ー―‐]/g, '')
// LifeLog のカードの書名から、後ろの日付（「2026/4/27」など）を外す
export const cleanTitle = s => String(s || '').replace(/\s*(\d{4}[/.-]\d{1,2}[/.-]\d{1,2}|\d{1,2}\/\d{1,2})\s*$/, '').trim()

/* ---------- Studyplus の書籍 → 本棚（つなぎ 1） ---------- */
export const READING_DAYS = 30 // 最後に読んだ日からこの日数のあいだは「読書中」、過ぎたら「記録が止まった本（読了の候補）」
export const isSpBook = m => (SP_TYPES[m.material_type] || m.material_type) === '書籍'
// materials：教材ごとの合計（ld_studyplus_materials）、books：本棚（ld_list_items の list='book'）
// 本棚の本とは、data.sp（つないだ教材）か ISBN でつなぐ
export function spBooks(materials, books, today = todayKey()) {
  const byKey = new Map(), byIsbn = new Map()
  for (const b of books) {
    if (b.data?.sp) byKey.set(b.data.sp, b)
    const i = toIsbn10(b.data?.isbn); if (i) byIsbn.set(i, b)
  }
  return (materials || []).filter(isSpBook).map(m => {
    const isbn10 = asinIsbn10(m.material_code)
    const book = byKey.get(m.material_key) || (isbn10 && byIsbn.get(isbn10)) || null
    const idle = daysBetween(keyToDate(m.last_date), keyToDate(today))
    return { ...m, minutes: Number(m.minutes) || 0, pages: m.pages == null ? null : Number(m.pages), isbn10, isbn13: toIsbn13(isbn10), book, idle, reading: idle <= READING_DAYS }
  })
}
// 本棚の本 → Studyplus の合計（ないときは null）
export function spOfBook(b, list) {
  if (!list) return null
  const i = toIsbn10(b.data?.isbn)
  return list.find(m => (b.data?.sp && m.material_key === b.data.sp) || (i && m.isbn10 === i)) || null
}

/* ---------- LifeLog のボードの列（タスクボード）→ 本棚・言葉・やりたいこと・学び（つなぎ 2〜5） ---------- */
export const LL_COLS = {
  books: /本棚|📕|読みたい本/,
  words: /名言|心構え|心得/,
  wants: /欲しいもの|ほしいもの/,
  learn: /学ぶもの|調べるもの|🔍/,
  todo: /^\s*(TODO|進行中|未着手|NICE TO DO)\s*$/i, // 週次レビューで見直すタスク
}
// 列の名前で、その列のカード（未完了・完了とも）を返す。列が読めない古いデータでは []
export function llColumn(ll, key) {
  if (!ll || ll.error || !ll.columns) return []
  const re = LL_COLS[key]
  const ids = new Set(ll.columns.filter(c => re.test(c.title || '')).map(c => c.id))
  return (ll.items || []).filter(i => ids.has(i.column_id))
}
// LifeLog の本棚のカード → 本棚の本（data.lifelog でつないだもの、なければ書名で）
// 本棚が数千冊になっても重くならないよう、本ごとの書名の正規化は1回だけ計算して覚えておく
const normCache = new WeakMap()
const normOf = b => { let v = normCache.get(b); if (v == null) { v = normTitle(b.title); normCache.set(b, v) } return v }
export function bookOfLifelog(item, books) {
  const t = normTitle(cleanTitle(item.content))
  return books.find(b => b.data?.lifelog === item.id) || (t.length >= 3 ? books.find(b => { const x = normOf(b); return x && (x.includes(t) || t.includes(x)) }) : null) || null
}
