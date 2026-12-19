// 学び（学習ロードマップ）の計算：月の扱い・LifeLog の対応づけと月ごとの集計・Excel / CSV の読み取り
import { pad, keyToDate, uuid } from './lib.js'

export const KINDS = {
  plan: { label: '予定・学習', icon: '' },
  exam: { label: '受験・試験', icon: '🎯' },
  book: { label: '本・教材', icon: '📖' },
  result: { label: '結果・節目', icon: '🏁' },
  note: { label: 'メモ', icon: '💬' },
}
export const STATUS = { planned: '予定', done: '済み', skipped: '見送り' }
export const SUBJECT_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948', '#52514e']
// ユーザーの Excel（月次シート）と同じ列で始めるとき。キーワードは LifeLog の項目名を自動で拾うための初期値
export const PRESET_SUBJECTS = ['Life', '資格', 'TOEIC', '語学', '仕事', '物理・数学']
export const PRESET_KEYWORDS = { TOEIC: ['TOEIC'], 語学: ['英語', '単語', 'リスニング', 'オーバーラッピング', 'シャドーイング', '漢字', '漢検'], '物理・数学': ['数学', '物理'], 資格: ['資格', '簿記', 'CFA', 'CMA'] }

/* ---------- 月（'YYYY-MM-01'） ---------- */
export const monthOf = k => `${String(k).slice(0, 7)}-01`
export const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`
export const thisMonth = () => monthKey(new Date())
export const addMonths = (m, n) => { const d = keyToDate(m); return monthKey(new Date(d.getFullYear(), d.getMonth() + n, 1)) }
export function monthRange(from, to) { const out = []; for (let m = from; m <= to && out.length < 1200; m = addMonths(m, 1)) out.push(m); return out }
export const ymText = m => `${Number(m.slice(0, 4))}年${Number(m.slice(5, 7))}月`
// <input type="month"> の値（'2026-11'）や「2026/11」を月初に。読めなければ null
export function parseYm(v) {
  const x = /^\s*(\d{4})\s*[-/年.]\s*(\d{1,2})/.exec(String(v || ''))
  if (!x || +x[2] < 1 || +x[2] > 12) return null
  return `${x[1]}-${pad(+x[2])}-01`
}
export const toYm = m => (m ? m.slice(0, 7) : '')

/* ---------- 並び・表示 ---------- */
export const sortEntries = xs => [...xs].sort((a, b) => (a.day || a.month).localeCompare(b.day || b.month) || (a.position || 0) - (b.position || 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')))
export const md = k => (k ? `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}` : '')
export const passText = p => (p === true ? '合格' : p === false ? '不合格' : '')

// 受験の記録を試験名ごとにまとめる（スコアの推移・資格の一覧）
export function examGroups(entries, subjects) {
  const sub = Object.fromEntries(subjects.map(s => [s.id, s]))
  const g = {}
  for (const e of entries) {
    if (e.kind !== 'exam') continue
    const name = (e.title || '').trim() || sub[e.subject_id]?.name || '試験'
    const k = name.toLowerCase()
    ;(g[k] ||= { name, subject: sub[e.subject_id], list: [] }).list.push(e)
  }
  return Object.values(g).map(x => {
    const list = sortEntries(x.list)
    const scored = list.filter(e => e.score != null && e.status !== 'skipped')
    const taken = list.filter(e => e.status === 'done')
    const passed = list.filter(e => e.passed === true)
    const now = thisMonth()
    const next = list.find(e => e.status === 'planned' && monthOf(e.day || e.month) >= now)
    return { ...x, list, scored, taken, passed, next, best: scored.length ? Math.max(...scored.map(e => Number(e.score))) : null, last: scored[scored.length - 1] || null }
  }).sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name))
}

/* ---------- LifeLog → テーマ ---------- */
// 名前にテーマのキーワードが入っていれば自動で対応づける（設定 learnMap で上書き。'none' は対象外）。
// テーマ名では合わせない：「仕事」の列が LifeLog の「仕事」（勤務時間）を拾ってしまうため
export function guessSubject(name, subjects) {
  const n = String(name || '').toLowerCase()
  for (const s of subjects) {
    const words = (s.keywords || []).map(w => String(w || '').trim().toLowerCase()).filter(w => w && (w.length >= 2 || /[^\x00-\x7f]/.test(w)))
    if (words.some(w => n.includes(w))) return s.id
  }
  return null
}
export const mapKey = (type, id) => `${type}:${id}`
export function subjectOf(type, obj, subjects, map = {}) {
  const k = map[mapKey(type, obj.id)]
  if (k === 'none') return null
  if (k && subjects.some(s => s.id === k)) return k
  return guessSubject(obj.name, subjects)
}

// デイリーの値が「やった」か（習慣 '1'／数値は0以外／文字は「なし」以外。'-' は休み）
const NONE = /^(なし|無し|none|n\/a|×|✕|x|－|-)$/i
export function dailyDone(item, v) {
  if (v == null) return false
  const t = String(v).trim()
  if (!t || NONE.test(t)) return false
  if (!isNaN(Number(t))) return Number(t) !== 0
  return true
}

// Studyplus の教材（日別×教材の集計の行）→ テーマ。キーは 's:教材コード'（コードがなければ教材名）
export const spKey = r => r.material_code || r.material_title || '（教材なし）'
export const spSubject = (r, subjects, map) => subjectOf('s', { id: spKey(r), name: r.material_title }, subjects, map)

// テーマごと・月ごとの実績：やった日数（デイリー項目・時間の記録・Studyplus のどれか）と時間（LifeLog の「時間」＋ Studyplus）
export function learnRollup(ll, sum, subjects, map, sp, manual) {
  if (!subjects.length || ((!ll || ll.error) && !sp?.length && !manual?.length)) return null
  if (!ll || ll.error) ll = { dailyItems: [], dailyValues: [], actions: [] }
  const items = ll.dailyItems.filter(i => !i.hidden)
  const itemById = Object.fromEntries(items.map(i => [i.id, i]))
  const itemSub = {}, actSub = {}
  for (const i of items) { const s = subjectOf('i', i, subjects, map); if (s) itemSub[i.id] = s }
  for (const a of ll.actions) { const s = subjectOf('a', a, subjects, map); if (s) actSub[a.id] = s }
  const byMonth = {}
  const cell = (day, s) => ((byMonth[monthOf(day)] ||= {})[s] ||= { days: 0, mins: 0, set: new Set() })
  for (const v of ll.dailyValues) {
    const s = itemSub[v.item_id]
    if (s && dailyDone(itemById[v.item_id], v.value)) cell(v.day, s).set.add(v.day)
  }
  for (const [day, acts] of Object.entries(sum?.byDay || {})) {
    for (const [aid, m] of Object.entries(acts)) { const s = actSub[aid]; if (!s || m < 1) continue; const c = cell(day, s); c.mins += m; c.set.add(day) }
  }
  const spSub = {}
  for (const r of sp || []) {
    const k = spKey(r)
    if (!(k in spSub)) spSub[k] = spSubject(r, subjects, map)
    const s = spSub[k]
    if (!s || !(r.duration_sec > 0 || r.records > 0)) continue
    const c = cell(r.date, s); c.mins += r.duration_sec / 60; c.spMins = (c.spMins || 0) + r.duration_sec / 60; c.set.add(r.date)
  }
  // 毎日の記録の手入力（ld_learn_logs）
  const manualSubs = new Set()
  for (const r of manual || []) {
    if (!r.subject_id || !subjects.some(x => x.id === r.subject_id)) continue
    const c = cell(r.day, r.subject_id); const m = Number(r.minutes) || 0
    c.mins += m; c.manMins = (c.manMins || 0) + m; c.set.add(r.day); manualSubs.add(r.subject_id)
  }
  for (const m of Object.values(byMonth)) for (const c of Object.values(m)) c.days = c.set.size
  const firsts = [ll.dailyValues[0]?.day, sum?.firstDay, sp?.[0]?.date, ...(manual || []).map(r => r.day)].filter(Boolean).sort()
  return { byMonth, itemSub, actSub, spSub, from: firsts[0] ? monthOf(firsts[0]) : null, mapped: new Set([...Object.values(itemSub), ...Object.values(actSub), ...Object.values(spSub).filter(Boolean), ...manualSubs]) }
}

/* =================== 取り込み（Excel の月次シート / CSV / 貼り付け） =================== */
// マス = { t: 文字, fill: 塗りつぶし色（'FFFF00' など／なし は ''）, spanTo?: 結合セルの最後の行 }
function parseDelimited(text, d) {
  const rows = []; let row = [], cur = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c; continue }
    if (c === '"' && cur === '') { q = true; continue }
    if (c === d) { row.push(cur); cur = ''; continue }
    if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; continue }
    cur += c
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row) }
  return rows.map(r => r.map(t => ({ t: t.trim(), fill: '' })))
}
// Excel からコピーした範囲（タブ区切り）か CSV。区切りは1行目（見出し）で決める：本文のコメントにタブが入っていても CSV のまま読む
export function gridFromText(text, delim) {
  const s = String(text || '').replace(/^﻿/, '')
  if (!delim) { const first = s.split(/\r?\n/).find(l => l.trim()) || ''; delim = (first.match(/\t/g) || []).length >= (first.match(/,/g) || []).length && first.includes('\t') ? '\t' : ',' }
  return parseDelimited(s, delim)
}

// .xlsx は SheetJS（公式 CDN）をそのときだけ読み込む
const SHEETJS = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs'
export async function readWorkbook(buf) {
  const XLSX = await import(SHEETJS)
  const wb = XLSX.read(buf, { cellStyles: true })
  return { names: wb.SheetNames, grid: name => sheetGrid(XLSX, wb.Sheets[name]) }
}
function sheetGrid(XLSX, ws) {
  if (!ws || !ws['!ref']) return []
  const r = XLSX.utils.decode_range(ws['!ref'])
  const rows = []
  for (let R = r.s.r; R <= Math.min(r.e.r, r.s.r + 3000); R++) {
    const row = []
    for (let C = 0; C <= Math.min(r.e.c, 80); C++) {
      const c = ws[XLSX.utils.encode_cell({ r: R, c: C })]
      row.push({ t: c ? String(c.w ?? c.v ?? '').trim() : '', fill: c ? fillOf(c.s) : '' })
    }
    rows.push(row)
  }
  // 結合セルは左上にだけ値がある。方針メモの期間に使うので最後の行を覚えておく
  for (const m of ws['!merges'] || []) { const top = rows[m.s.r - r.s.r]?.[m.s.c]; if (top) top.spanTo = m.e.r - r.s.r }
  return rows
}
function fillOf(s) {
  if (!s || !s.patternType || s.patternType === 'none') return ''
  const rgb = String(s.fgColor?.rgb || '').slice(-6).toUpperCase()
  return rgb && rgb !== 'FFFFFF' ? rgb : s.fgColor ? 'THEME' : ''
}
// 黄色系の塗り = 重要（Excel の黄色いマス）
export function isYellow(rgb) {
  if (!/^[0-9A-F]{6}$/.test(rgb || '')) return false
  const [R, G, B] = [0, 2, 4].map(i => parseInt(rgb.slice(i, i + 2), 16))
  return R >= 0xE0 && G >= 0xD0 && B <= 0xB0
}

const YEAR = t => (/^(19|20)\d{2}(年)?$/.test(t) ? parseInt(t) : null)
const MON = t => (/^(1[0-2]|0?[1-9])(月)?$/.test(t) ? parseInt(t) : null)
const YM = t => { const x = /^((?:19|20)\d{2})\s*[/\-.年]\s*(1[0-2]|0?[1-9])(?:月)?(?:[/\-.]\d{1,2}(?:日)?)?$/.exec(t); return x ? [+x[1], +x[2]] : null }
export const colName = c => (c < 26 ? String.fromCharCode(65 + c) : String.fromCharCode(64 + Math.floor(c / 26)) + String.fromCharCode(65 + (c % 26)))

// 年・月の列、見出しの行、データの行を見つける
export function detectLayout(grid) {
  const ncol = Math.max(0, ...grid.map(r => r.length))
  const tx = (r, c) => r[c]?.t || ''
  let yCol = -1, mCol = -1, ymCol = -1
  for (let c = 0; c < Math.min(ncol - 1, 8) && yCol < 0; c++) {
    const ys = grid.filter(r => YEAR(tx(r, c))).length, ms = grid.filter(r => MON(tx(r, c + 1))).length
    if (ys >= 1 && ms >= 3) { yCol = c; mCol = c + 1 }
  }
  if (yCol < 0) for (let c = 0; c < Math.min(ncol, 8) && ymCol < 0; c++) if (grid.filter(r => YM(tx(r, c))).length >= 3) ymCol = c
  if (yCol < 0 && ymCol < 0) return { ok: false, error: '年と月の列が見つかりませんでした。左の列に「2018」「3」（または「2018/3」）が並ぶ表にしてください' }
  const rows = []
  let year = null
  grid.forEach((r, i) => {
    let y, m
    if (ymCol >= 0) { const v = YM(tx(r, ymCol)); if (v) [y, m] = v } else {
      const yy = YEAR(tx(r, yCol)); if (yy) year = yy
      m = MON(tx(r, mCol)); y = year
    }
    if (y && m) rows.push({ r: i, month: `${y}-${pad(m)}-01` })
  })
  if (!rows.length) return { ok: false, error: '年月の行がありませんでした' }
  const skip = new Set([yCol, mCol, ymCol].filter(c => c >= 0))
  // 見出し：最初のデータ行より上で、文字が2つ以上ある一番下の行
  const header = {}
  for (let i = rows[0].r - 1; i >= 0; i--) {
    const cells = (grid[i] || []).map((x, c) => ({ c, t: x?.t || '' })).filter(x => x.t && !skip.has(x.c) && isNaN(Number(x.t)))
    if (cells.length >= 2) { for (const x of cells) header[x.c] = x.t; break }
  }
  const cols = []
  for (let c = 0; c < ncol; c++) if (!skip.has(c) && rows.some(x => grid[x.r][c]?.t)) cols.push(c)
  return { ok: true, rows, cols, header, yCol, mCol, ymCol }
}

const norm = s => String(s || '').trim().toLowerCase()
// 列ごとの取り込み先の初期値：見出し → 同じ名前のテーマ（なければ新しく作る）、見出しのない列 → 左の列と同じ、右端の離れた列 → 方針メモ
export function defaultColumns(layout, subjects) {
  const headed = layout.cols.filter(c => layout.header[c])
  const lastHeaded = headed.length ? Math.max(...headed) : -1
  let last = null
  return layout.cols.map(c => {
    const h = layout.header[c]
    if (h) {
      const ex = subjects.find(s => norm(s.name) === norm(h))
      last = { target: ex ? 'subj:' + ex.id : 'new:' + h, kind: /life|ライフ|人生|生活|イベント/i.test(h) ? 'note' : 'plan' }
      return { col: c, label: h, ...last }
    }
    if (!last || c > lastHeaded + 1) return { col: c, label: `${colName(c)}列`, target: 'memo', kind: 'note' }
    return { col: c, label: `${colName(c)}列（見出しなし）`, ...last }
  })
}

const EXAM = /TOEIC|TOEFL|IELTS|英検|漢検|簿記|検定|試験|CFA|CMA|CPA|FP\d|宅建|模試|受験|技術者|基本情報|応用情報|G検定|E資格|iパス|ITパス/i
// マスの文字を項目に（1行 = 1項目）。例「10/28 #236: 735」→ 受験・スコア735、「6/3 CMA2→〇」→ 受験・合格
export function parseCell(text, month, kind, subjName, today) {
  const out = []
  const y = +month.slice(0, 4), mo = +month.slice(5, 7)
  for (const raw of String(text).split(/\r?\n/)) {
    let t = raw.trim()
    if (!t || /^\d{1,3}歳$/.test(t)) continue
    const e = { month, kind, title: t, day: null, score: null, passed: null, detail: '', important: false }
    const dm = /^(\d{1,2})\s*[/／]\s*(\d{1,2})?\s*\*?\s*/.exec(t)
    if (dm && dm[2] && +dm[1] >= 1 && +dm[1] <= 12 && +dm[2] >= 1 && +dm[2] <= 31) {
      const M = +dm[1]; const yy = mo === 12 && M === 1 ? y + 1 : mo === 1 && M === 12 ? y - 1 : y
      e.day = `${yy}-${pad(M)}-${pad(+dm[2])}`; t = t.slice(dm[0].length).trim()
    } else if (dm && !dm[2] && +dm[1] === mo) t = t.slice(dm[0].length).trim() // 「6/ 漢検」（日が未定）
    e.title = t
    const no = /#\s*(\d+)/.exec(t)
    const sc = /[:：]\s*(\d{2,4})(?!\d)/.exec(t) || /(\d{2,4})\s*点/.exec(t)
    const passed = /不合格|→\s*[×✕xX]/.test(t) ? false : /合格|→\s*[○〇◯oO]/.test(t) ? true : null
    const isExam = sc || no || passed != null || (kind !== 'book' && EXAM.test(t))
    if (isExam) {
      e.kind = 'exam'
      if (sc) e.score = +sc[1]
      e.passed = passed
      const paren = [...t.matchAll(/[（(]([^）)]*)[）)]?/g)].map(x => x[1].trim()).filter(Boolean)
      let rest = t.replace(/#\s*\d+/, '').replace(/[:：]\s*\d{0,4}/, '').replace(/\d{2,4}\s*点/, '').replace(/[（(][^）)]*[）)]?/g, '').replace(/→\s*\S*/, '').replace(/不?合格/, '')
        .replace(/^[\s/／・:：、,]+|[\s/／・:：、,]+$/g, '')
      const detail = [no && `#${no[1]}`, ...paren]
      if (rest && !EXAM.test(rest) && EXAM.test(subjName || '')) { detail.unshift(rest); rest = '' }
      e.title = rest || subjName || '試験'
      e.detail = detail.filter(Boolean).join(' ')
    } else {
      e.title = t
      if (kind === 'plan' && t.length > 40) e.kind = 'note'
    }
    e.status = (e.day || month).slice(0, 7) < today.slice(0, 7) ? 'done' : 'planned'
    out.push(e)
  }
  return out
}

// 取り込む内容をつくる（まだ書き込まない）。既にあるものと同じ（テーマ・月・内容・日付）は飛ばす
export function buildImport(grid, layout, conf, existing, today) {
  const subjects = existing.subjects
  const newSubjects = new Map()
  let pos = subjects.reduce((m, s) => Math.max(m, s.position || 0), 0)
  const target = t => {
    if (t.startsWith('subj:')) { const s = subjects.find(x => x.id === t.slice(5)); return s ? { id: s.id, name: s.name } : null }
    const name = t.slice(4)
    const ex = subjects.find(s => norm(s.name) === norm(name))
    if (ex) return { id: ex.id, name: ex.name }
    if (!newSubjects.has(norm(name))) newSubjects.set(norm(name), { id: uuid(), name, color: SUBJECT_COLORS[(subjects.length + newSubjects.size) % SUBJECT_COLORS.length], keywords: PRESET_KEYWORDS[name] || [], archived: false, note: '', position: ++pos })
    const s = newSubjects.get(norm(name)); return { id: s.id, name: s.name }
  }
  const key = e => `${e.subject_id}|${e.month}|${norm(e.title)}|${e.day || ''}|${e.score ?? ''}`
  const seen = new Set(existing.entries.map(key))
  const seenMemo = new Set(existing.memos.map(m => `${m.start_month}|${norm(m.body)}`))
  const entries = [], memos = []
  let dup = 0
  for (const c of conf) {
    if (c.target === 'skip') continue
    if (c.target === 'memo') {
      let cur = null, prevIdx = -2
      layout.rows.forEach((row, idx) => {
        const cell = grid[row.r]?.[c.col]
        if (!cell?.t) return
        if (cur && idx === prevIdx + 1) { cur.lines.push(cell.t); cur.end = row.month; cur.yellow ||= isYellow(cell.fill) }
        else { if (cur) memos.push(cur); cur = { start: row.month, end: row.month, lines: [cell.t], yellow: isYellow(cell.fill) } }
        if (cell.spanTo != null) { const last = layout.rows.filter(x => x.r <= cell.spanTo).pop(); if (last && last.month > cur.end) cur.end = last.month }
        prevIdx = idx
      })
      if (cur) memos.push(cur)
      continue
    }
    const sb = target(c.target)
    if (!sb) continue
    for (const row of layout.rows) {
      const cell = grid[row.r]?.[c.col]
      if (!cell?.t) continue
      for (const e of parseCell(cell.t, row.month, c.kind, sb.name, today)) {
        const r = { ...e, subject_id: sb.id, important: isYellow(cell.fill), note: '', position: entries.length, _subject: sb.name }
        if (seen.has(key(r))) { dup++; continue }
        seen.add(key(r)); entries.push(r)
      }
    }
  }
  const memoRows = []
  for (const m of memos) {
    const body = m.lines.join('\n')
    if (seenMemo.has(`${m.start}|${norm(body)}`)) { dup++; continue }
    memoRows.push({ start_month: m.start, end_month: m.end > m.start ? m.end : null, subject_id: null, title: '', body, important: m.yellow })
  }
  return { subjects: [...newSubjects.values()], entries, memos: memoRows, dup }
}

/* =================== LifeLog のデイリーの項目の置き場所 =================== */
// 学び（毎日の記録）・健康（健康の毎日の記録）・日記（日記の「食事など」）・出さない。設定（llPlace）で項目ごとに変えられる。決めていない項目は名前から推測
export const PLACES = [['learn', '学び'], ['health', '健康'], ['diary', '日記'], ['hide', '出さない']]
export const EX_RE = /ウォーキング|散歩|ジョギング|ランニング|筋トレ|スクワット|腹筋|腕立て|階段|ジム|ストレッチ|ヨガ|運動|🚶|💪|🏃/
export const MEAL_RE = /朝食|昼食|夕食|夕飯|朝ご飯|昼ご飯|夜ご飯|ランチ|あすけん|食事|🍴|🍳|🍽/
export const guessPlace = i => { const t = `${i.name} ${i.icon || ''}`; return MEAL_RE.test(t) ? 'diary' : EX_RE.test(t) ? 'health' : 'learn' }
export const placeOf = (i, places) => places?.[i.id] || guessPlace(i)
