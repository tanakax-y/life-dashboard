// 世の中の予定：誕生日の取り込み（Outlook・Google コンタクトの CSV、vCard .vcf、カレンダーの .ics）
// ファイルはブラウザの中で読むだけ。取り込むと 友人・親族 の「毎年」の予定になる（同じ名前は二重に入れない）
import { html, useState, useMemo, pad, cls } from '../lib.js'
import { useStore, api, toast } from '../store.js'
import { Modal } from '../ui.js'
import { decodeText, parseCSV } from '../fin.js'

const T = 'ld_world_events'
export const NO_YEAR = 1604 // 生まれた年がわからない誕生日（Apple の連絡先と同じ決まり）。年齢は出さない
export const bdayKey = name => 'bday:' + name.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase()

const readFile = f => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ng(r.error); r.readAsArrayBuffer(f) })

// 誕生日の文字から { year, md }。年がない・0年・1604年は year=null
function parseBday(v) {
  const s = String(v || '').normalize('NFKC').trim()
  if (!s || /^0+\/0+\/0+$/.test(s)) return null
  let y, m, d, x
  if ((x = s.match(/^--(\d{2})-?(\d{2})/))) [m, d] = [x[1], x[2]]
  else if ((x = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/))) [y, m, d] = [x[1], x[2], x[3]]
  else if ((x = s.match(/^(\d{4})[\/年.](\d{1,2})[\/月.](\d{1,2})/))) [y, m, d] = [x[1], x[2], x[3]]
  else if ((x = s.match(/^(\d{1,2})[\/月](\d{1,2})日?(?:[\/,]\s*(\d{2,4}))?$/))) [m, d, y] = [x[1], x[2], x[3]] // Outlook（英語）は 月/日/年
  else return null
  m = Number(m); d = Number(d); y = y ? Number(y) : null
  if (y != null && y < 100) y += y > new Date().getFullYear() % 100 ? 1900 : 2000
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= new Date(2004, m, 0).getDate())) return null
  if (!y || y <= NO_YEAR || y > new Date().getFullYear()) y = null
  return { year: y, md: `${pad(m)}-${pad(d)}` }
}

const cleanName = t => String(t || '').normalize('NFKC')
  .replace(/(さん|様|ちゃん|くん)?の?(お?誕生日|バースデー)(です。?)?/g, '').replace(/'s\s+birthday/i, '').replace(/^birthday\s*[:：-]?\s*/i, '').replace(/\bbirthday\b/i, '')
  .replace(/[🎂🎉🎁]/gu, '').replace(/\s+/g, ' ').trim()

function fromCSV(text) {
  const rows = parseCSV(text).filter(r => r.some(Boolean))
  if (rows.length < 2) return []
  const h = rows[0].map(c => c.replace(/^﻿/, '').trim())
  const find = re => h.findIndex(c => re.test(c))
  const bi = find(/^(birthday|誕生日|生年月日)$/i) >= 0 ? find(/^(birthday|誕生日|生年月日)$/i) : find(/birthday|誕生日/i)
  if (bi < 0) throw new Error('「誕生日（Birthday）」の列が見つかりません')
  const full = find(/^(name|表示名|名前|氏名|フルネーム|display name)$/i)
  const first = find(/^(first name|given name|名)$/i), last = find(/^(last name|family name|姓)$/i)
  const jp = last >= 0 && /[姓]/.test(h[last])
  return rows.slice(1).map(r => {
    const name = full >= 0 && r[full] ? r[full] : jp ? `${r[last] || ''}${r[first] || ''}` : [r[first], r[last]].filter(Boolean).join(' ')
    return { name: cleanName(name), b: parseBday(r[bi]) }
  })
}

// .vcf と .ics の行（折り返しをつなぐ）
const lines = text => text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n')
const val = l => l.slice(l.indexOf(':') + 1).replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/gi, ' ').trim()
const prop = l => l.slice(0, l.indexOf(':')).split(';')[0].replace(/^item\d+\./i, '').toUpperCase()

function fromVCF(text) {
  const out = []; let cur = null
  for (const l of lines(text)) {
    if (/^BEGIN:VCARD/i.test(l)) cur = {}
    else if (/^END:VCARD/i.test(l)) { if (cur) out.push({ name: cleanName(cur.fn || cur.n || ''), b: parseBday(cur.bday) }); cur = null }
    else if (cur) {
      const p = prop(l)
      if (p === 'FN') cur.fn = val(l)
      else if (p === 'N' && !cur.n) { const [fam, giv] = val(l).split(';'); cur.n = /[^\x00-\x7f]/.test(fam + giv) ? `${fam}${giv}` : [giv, fam].filter(Boolean).join(' ') }
      else if (p === 'BDAY') cur.bday = val(l)
    }
  }
  return out
}

// カレンダー：誕生日らしい予定（題名に誕生日・birthday、または毎年の繰り返し）。年は予定の年なので、生まれた年とはみなさない
function fromICS(text) {
  const out = []; let cur = null
  for (const l of lines(text)) {
    if (/^BEGIN:VEVENT/i.test(l)) cur = {}
    else if (/^END:VEVENT/i.test(l)) {
      if (cur && (/誕生日|birthday|バースデー/i.test(cur.sum || '') || /FREQ=YEARLY/i.test(cur.rrule || '') || /BIRTHDAY/i.test(cur.type || ''))) {
        const b = parseBday(cur.start)
        out.push({ name: cleanName(cur.sum), b: b && { year: null, md: b.md } })
      }
      cur = null
    } else if (cur) {
      const p = prop(l)
      if (p === 'SUMMARY') cur.sum = val(l)
      else if (p === 'DTSTART') cur.start = val(l)
      else if (p === 'RRULE') cur.rrule = val(l)
      else if (p === 'X-GOOGLE-EVENT-TYPE' || p === 'X-MICROSOFT-CDO-EVENTTYPE') cur.type = val(l)
    }
  }
  return out
}

export function parseBirthdays(text, fileName = '') {
  const kind = /\.vcf$/i.test(fileName) || /BEGIN:VCARD/i.test(text) ? 'vcf' : /\.ics$/i.test(fileName) || /BEGIN:VCALENDAR/i.test(text) ? 'ics' : 'csv'
  const raw = kind === 'vcf' ? fromVCF(text) : kind === 'ics' ? fromICS(text) : fromCSV(text)
  const seen = new Map()
  for (const r of raw) {
    if (!r.name || !r.b) continue
    const k = bdayKey(r.name), prev = seen.get(k)
    if (!prev || (!prev.year && r.b.year)) seen.set(k, { name: r.name, ...r.b, key: k })
  }
  return { kind, items: [...seen.values()].sort((a, b) => (a.md > b.md ? 1 : -1)) }
}

export function BirthdayImport({ onClose }) {
  const s = useStore()
  const [res, setRes] = useState(null)
  const [off, setOff] = useState(new Set())
  const [err, setErr] = useState(null)
  const [file, setFile] = useState('')
  // すでにある誕生日：取り込み済み（同じ名前）と、設定 → 家族
  const have = useMemo(() => {
    const m = new Map()
    for (const r of s[T] || []) if (r.external_key?.startsWith('bday:')) m.set(r.external_key, '取り込み済み')
    for (const p of s.ld_people || []) if (p.birthday) m.set(bdayKey(p.name), '家族に登録あり')
    return m
  }, [s[T], s.ld_people])
  const open = async f => {
    setErr(null); setFile(f.name)
    try {
      const r = parseBirthdays(decodeText(await readFile(f)), f.name)
      if (!r.items.length) throw new Error('誕生日の入った連絡先・予定が見つかりませんでした')
      setRes(r); setOff(new Set(r.items.filter(x => have.has(x.key)).map(x => x.key)))
    } catch (e) { setRes(null); setErr(e.message || String(e)) }
  }
  const pick = res ? res.items.filter(x => !off.has(x.key) && !have.has(x.key)) : []
  const run = async () => {
    const src = { csv: 'CSV', vcf: '連絡先（vCard）', ics: 'カレンダー（.ics）' }[res.kind]
    const ok = await api.upsert(T, pick.map(x => ({
      category: 'people', title: `${x.name}さんの誕生日`, start_date: `${x.year || NO_YEAR}-${x.md}`, recur: 'yearly',
      importance: 2, certainty: 'confirmed', source: 'manual', hidden: false, countdown: false,
      external_key: x.key, summary: `誕生日の取り込み（${src}）から`,
    })), 'user_id,external_key', { ignore: true })
    if (ok) { toast(`${pick.length}人の誕生日を取り込みました`); onClose() }
  }
  const toggle = k => { const n = new Set(off); n.has(k) ? n.delete(k) : n.add(k); setOff(n) }
  return html`<${Modal} title="誕生日を取り込む" onClose=${onClose} wide>
    <p class="small">連絡先やカレンダーを書き出したファイルを選ぶと、誕生日を「友人・親族」の毎年の予定として入れます。ファイルはこのブラウザの中で読むだけで、どこにも送りません。</p>
    <details class="small"><summary>ファイルの書き出し方</summary>
      <ul style="margin:6px 0;padding-left:1.2em">
        <li><b>Outlook（新しい Outlook・Outlook.com）</b>：連絡先（People）→ 連絡先を管理 → 連絡先のエクスポート → CSV</li>
        <li><b>Outlook（クラシック）</b>：ファイル → 開く/エクスポート → インポート/エクスポート → ファイルにエクスポート → CSV → 連絡先</li>
        <li><b>Google コンタクト</b>：contacts.google.com → エクスポート → Google CSV または vCard</li>
        <li><b>iPhone の連絡先</b>：iCloud.com の連絡先で選んで vCard を書き出し</li>
        <li><b>カレンダー</b>：Google カレンダーや Outlook の .ics（題名に「誕生日」「birthday」があるか、毎年の繰り返しの予定を拾います。生まれた年はわからないので年齢は出しません）</li>
      </ul></details>
    <div class="row-c" style="margin:10px 0"><label class="btn soft file-pick">${file ? '別のファイルを選ぶ' : 'ファイルを選ぶ'}<input type="file" accept=".csv,.vcf,.ics,.txt" hidden onChange=${e => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = '' }} /></label>
      ${file && html`<span class="muted small">${file}</span>`}</div>
    ${err && html`<p class="err">${err}</p>`}
    ${res && html`<div class="tbl-wrap" style="max-height:340px"><table class="tbl small">
      <thead><tr><th></th><th>名前</th><th>誕生日</th><th></th></tr></thead>
      <tbody>${res.items.map(x => { const h = have.get(x.key); return html`<tr class=${cls(h && 'muted')}>
        <td><input type="checkbox" checked=${!h && !off.has(x.key)} disabled=${!!h} onChange=${() => toggle(x.key)} /></td>
        <td>${x.name}</td><td class="nowrap">${x.year ? `${x.year}/` : ''}${Number(x.md.slice(0, 2))}/${Number(x.md.slice(3))}</td>
        <td class="small">${h || ''}</td></tr>` })}</tbody></table></div>
      <div class="row-end" style="margin-top:12px"><span class="muted small">${res.items.length}人のうち ${pick.length}人を取り込みます</span>
        <button class="btn" disabled=${!pick.length} onClick=${run}>取り込む</button></div>`}
  <//>`
}
