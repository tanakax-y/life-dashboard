// 共通ユーティリティ（ビルド不要：Preact + htm を CDN から読む。LifeLog と同じ版）
import { html as rawHtml, h, useState as useStateP } from 'https://unpkg.com/htm@3.1.1/preact/standalone.module.js'
export { render, useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from 'https://unpkg.com/htm@3.1.1/preact/standalone.module.js'

// 数字の入力欄（type="number"）：打っている間は、打った文字をそのまま残す。
// 画面は入力のたびに描き直され、そのとき値（数字）を書き戻すと「21.」が「21」になったり、カーソルが先頭へ飛んだりして、
// バックスペースで消せない・カーソルを動かせないことになる。入力中は打った文字を表示し、欄を離れたら保存された値に戻す
function NumIn(p) {
  const [txt, setTxt] = useStateP(null)
  const { value, onInput, onChange, onBlur, onFocus, type, step, min, max, ...rest } = p
  // 計算の端数（21.849999999999998 など）は、表示のときに丸める
  const raw = typeof value === 'number' && isFinite(value) ? String(Number(value.toFixed(8))) : value ?? ''
  // 入力していないときは、会計の表のように3桁ごとにカンマ（入力中はカンマなし）
  const shown = txt ?? commaNum(raw)
  // カンマや全角の数字を入れても数字として受け取れるように、ハンドラーに渡す前に直す
  const clean = e => { const v = e.target.value, c = v.replace(/[０-９．－]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/[,，\s]/g, '').replace('ー', '-'); if (c !== v) e.target.value = c; return c }
  const bump = (e, d) => { const n = Number(clean(e) || 0); if (!isFinite(n)) return; const st = Number(step) > 0 ? Number(step) : 1; let x = Number((n + d * st).toFixed(8)); if (min != null && min !== '' && x < Number(min)) x = Number(min); if (max != null && max !== '' && x > Number(max)) x = Number(max); e.target.value = String(x); setTxt(String(x)); onInput && onInput(e); onChange && onChange(e) }
  return h('input', { ...rest, type: 'text', inputMode: 'decimal', value: shown,
    onFocus: e => { setTxt(String(raw)); onFocus && onFocus(e) },
    onKeyDown: e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); bump(e, e.key === 'ArrowUp' ? 1 : -1) } rest.onKeyDown && rest.onKeyDown(e) },
    onInput: e => { setTxt(clean(e)); onInput && onInput(e) }, onChange: onChange && (e => { clean(e); onChange(e) }),
    onBlur: e => { setTxt(null); onBlur && onBlur(e) } })
}
// 3桁ごとのカンマ（数字でなければそのまま）
const commaNum = s => { const t = String(s); const m = /^(-?)(\d+)(\.\d+)?$/.exec(t); return m ? m[1] + m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (m[3] || '') : t }
const fixNum = v => {
  if (Array.isArray(v)) { for (const x of v) fixNum(x); return }
  if (!v || typeof v !== 'object' || !v.props || v.__nf) return
  v.__nf = 1
  if (v.type === 'input' && v.props.type === 'number') v.type = NumIn
  if (v.props.children) fixNum(v.props.children)
}
export const html = (...a) => { const r = rawHtml(...a); fixNum(r); return r }
// ほかのタブの値を引用していて、ここでは使わない・直せない欄：中の入力欄・選択をすべて入力できなくする（白い欄で表示）
export const lockIf = (on, v) => {
  if (!on) return v
  const walk = n => { if (Array.isArray(n)) return n.forEach(walk); if (!n || typeof n !== 'object' || !n.props) return
    if (n.type === 'input' || n.type === 'select' || n.type === 'textarea' || n.type === NumIn) n.props = { ...n.props, disabled: true }
    if (n.props.children) walk(n.props.children) }
  walk(v); return v
}

export const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16) }))

export const pad = n => String(n).padStart(2, '0')
export const WD = '日月火水木金土'
export const nowIso = () => new Date().toISOString()

/* ---------- 日付 ---------- */
export const dayKey = d => { const x = typeof d === 'string' ? new Date(d) : d; return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}` }
export const todayKey = () => dayKey(new Date())
export const keyToDate = k => { const [y, m, d] = String(k).slice(0, 10).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
export const startOfWeek = d => { const x = startOfDay(d); const wd = (x.getDay() + 6) % 7; return addDays(x, -wd) } // 月曜はじまり
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 864e5)
export const fmtDate = (k, withYear = true) => {
  if (!k) return ''
  const d = keyToDate(k)
  return withYear ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : `${d.getMonth() + 1}/${d.getDate()}`
}
export const fmtDateW = k => { if (!k) return ''; const d = keyToDate(k); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})` }
export const fmtYM = k => { if (!k) return ''; const d = keyToDate(k); return `${d.getFullYear()}年${d.getMonth() + 1}月` }

// 満年齢
export function ageAt(birthday, at = new Date()) {
  if (!birthday) return null
  const b = keyToDate(birthday), d = typeof at === 'string' ? keyToDate(at) : at
  let a = d.getFullYear() - b.getFullYear()
  if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) a--
  return a
}
// その年の誕生日を迎えたあとの年齢（年表用）
export const ageInYear = (birthday, year) => (birthday ? year - keyToDate(birthday).getFullYear() : null)

// 誕生日の入力ミス（2121年のような打ち間違い）を見つける。出産予定日は1年先まで許す
export const BIRTHDAY_MIN = '1900-01-01'
export const birthdayMax = () => dayKey(addDays(new Date(), 366))
export function birthdayIssue(k) {
  if (!k) return null
  const d = keyToDate(k), y = d.getFullYear()
  if (isNaN(y)) return '日付が読めません'
  if (k < BIRTHDAY_MIN) return `${y}年になっています。入力ミスではありませんか？`
  if (k > birthdayMax()) return `${y}年（${y - new Date().getFullYear()}年後）になっています。入力ミスではありませんか？`
  return null
}
// まだ生まれていない（出産予定日を入れている）
export const isExpected = k => !!k && !birthdayIssue(k) && k > todayKey()
// 出来事・旅などの日付の打ち間違い（1900〜2150年の外）
export function dateIssue(k) {
  if (!k) return null
  const y = keyToDate(k).getFullYear()
  if (isNaN(y)) return '日付が読めません'
  return y < 1900 || y > 2150 ? `${y}年になっています。入力ミスではありませんか？` : null
}

// 2つの日付の差を「◯年◯ヶ月」に
export function ymDiff(from, to) {
  const a = typeof from === 'string' ? keyToDate(from) : from, b = typeof to === 'string' ? keyToDate(to) : to
  let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth())
  if (b.getDate() < a.getDate()) m--
  return { y: Math.floor(m / 12), m: m % 12, months: m }
}
export function untilText(k) {
  const days = daysBetween(new Date(), keyToDate(k))
  if (days === 0) return '今日'
  if (days < 0) return `${-days}日前`
  const { y, m } = ymDiff(new Date(), keyToDate(k))
  if (y === 0 && m === 0) return `あと${days}日`
  return `あと${y ? y + '年' : ''}${m ? m + 'ヶ月' : ''}`
}

const ERAS = [[2019, '令和'], [1989, '平成'], [1926, '昭和']]
export function wareki(y) { for (const [s, n] of ERAS) if (y >= s) return `${n}${y - s + 1 === 1 ? '元' : y - s + 1}` ; return '' }

/* ---------- 数値 ---------- */
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export const sum = a => a.reduce((s, x) => s + (Number(x) || 0), 0)
export const avg = a => (a.length ? sum(a) / a.length : 0)
export const round = (v, d = 0) => { const p = 10 ** d; return Math.round(v * p) / p }
// 気持ち・満足度（−5〜+5）の表示：プラスには + を付ける
export const sgn = v => (v > 0 ? '+' : '') + v
export const num = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v))
// 万円の表示（1億以上は「億」）
export function man(v, { sign = false, unit = true } = {}) {
  if (v == null || isNaN(v)) return '—'
  const s = sign && v > 0 ? '+' : ''
  const a = Math.abs(v)
  if (a >= 10000) return `${s}${v < 0 ? '-' : ''}${(a / 10000).toFixed(a >= 100000 ? 1 : 2).replace(/\.?0+$/, '')}${unit ? '億円' : '億'}`
  return `${s}${Math.round(v).toLocaleString('ja-JP')}${unit ? '万円' : ''}`
}
export const pct = (v, d = 0) => (v == null || isNaN(v) ? '—' : `${round(v * 100, d)}%`)
export const hours = mins => { if (!mins) return '0h'; const h = mins / 60; return h >= 10 ? `${Math.round(h)}h` : `${round(h, 1)}h` }

/* ---------- その他 ---------- */
export const isEnter = e => e.key === 'Enter' && !e.isComposing && e.keyCode !== 229
export const cls = (...a) => a.filter(Boolean).join(' ')
export const by = (k, dir = 1) => (a, b) => (a[k] > b[k] ? dir : a[k] < b[k] ? -dir : 0)
export const groupBy = (arr, f) => arr.reduce((m, x) => { const k = f(x); (m[k] ||= []).push(x); return m }, {})
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
// 再現性のある乱数（シミュレーションが描画のたびに揺れないように）
export function rng(seed = 1) {
  let a = seed >>> 0
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
export function gauss(rand) { let u = 0, v = 0; while (u === 0) u = rand(); while (v === 0) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }
export const debounce = (f, ms = 400) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms) } }
