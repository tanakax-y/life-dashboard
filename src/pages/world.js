// 世の中の予定：政治・地政学／AI 業界の発表／学べるイベント／友人・親族。毎朝4時の自動更新（Edge Function world-ingest）と手入力
import { html, useState, useEffect, useMemo, keyToDate, todayKey, dayKey, addDays, daysBetween, fmtDate, WD, pad, cls, birthdayIssue } from '../lib.js'
import { useStore, api, S, SUPABASE_URL, toast } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, Modal, useLocal } from '../ui.js'
import { Icon } from '../icons.js'
import { BirthdayImport, NO_YEAR } from './world-import.js'

export const WORLD_CATS = {
  politics: { label: '政治・地政学', short: '政治', color: '#e34948', icon: '🏛' },
  ai: { label: 'AI 業界の発表', short: 'AI', color: '#6250d6', icon: '🤖' },
  learn: { label: '学べるイベント', short: '学び', color: '#1baf7a', icon: '🎓' },
  people: { label: '友人・親族', short: '人', color: '#eb6834', icon: '🎂' },
  mine: { label: '自分の予定・ルーティン', short: '自分', color: '#2a78d6', icon: '🔁' },
}
export const RECURS = { '': 'なし', weekly: '毎週（同じ曜日）', monthly: '毎月（同じ日）', monthly_end: '毎月（月末）', yearly: '毎年（誕生日・記念日）' }
const RECUR_TAG = { weekly: '毎週', monthly: '毎月', monthly_end: '毎月末', yearly: '毎年' }
const T = 'ld_world_events'
const TOK = 'ld_world_ingest_tokens'
export const WORLD_ENDPOINT = `${SUPABASE_URL}/functions/v1/world-ingest`

// Google カレンダーの「予定を追加」画面を開く URL（終日は終了日の翌日まで、時刻は日本時間）
export function gcalUrl(e) {
  const d = k => k.replace(/-/g, '')
  const t = x => x.slice(0, 5).replace(':', '') + '00'
  let dates
  if (e.start_time) {
    const st = `${d(e.date)}T${t(e.start_time)}`
    let en
    if (e.end_time) en = `${d(e.end || e.date)}T${t(e.end_time)}`
    else { const [h, m] = e.start_time.split(':').map(Number); const x = new Date(keyToDate(e.date)); x.setHours(h + 1, m); en = `${d(dayKey(x))}T${pad(x.getHours())}${pad(x.getMinutes())}00` }
    dates = `${st}/${en}`
  } else dates = `${d(e.date)}/${d(dayKey(addDays(keyToDate(e.end || e.date), 1)))}`
  const details = [e.summary, e.url, `（LifeDashboard「世の中の予定」から追加）`].filter(Boolean).join('\n\n')
  // 毎年の予定は年齢を題名に入れない（来年も同じ題名で繰り返すため）
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.recurKind === 'yearly' && e.row ? e.row.title : e.title, dates, ctz: 'Asia/Tokyo', details })
  if (e.location) q.set('location', e.location)
  const rule = { weekly: `FREQ=WEEKLY;BYDAY=${['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][keyToDate(e.row?.start_date || e.date).getDay()]}`, yearly: 'FREQ=YEARLY', monthly: `FREQ=MONTHLY;BYMONTHDAY=${Number((e.row?.start_date || e.date).slice(8))}`, monthly_end: 'FREQ=MONTHLY;BYMONTHDAY=-1' }[e.recurKind]
  if (rule) q.set('recur', 'RRULE:' + rule)
  return 'https://calendar.google.com/calendar/render?' + q.toString()
}

// 繰り返しの予定の、from〜to の日付（to がなければ from 以降の最初の1回）。始まりの日より前には出さない
function occurrences(kind, start, from, to) {
  const out = [], f = keyToDate(from > start ? from : start)
  const last = n => new Date(f.getFullYear(), n + 1, 0).getDate()
  const dd = Number(start.slice(8)), mm = Number(start.slice(5, 7)) - 1
  const lim = to || dayKey(addDays(f, kind === 'yearly' ? 400 : 40))
  // 毎週：始まりの日の曜日に合わせた、f 以降の最初の日から7日おき
  const w0 = kind === 'weekly' ? addDays(f, (keyToDate(start).getDay() - f.getDay() + 7) % 7) : null
  for (let i = 0; i < 200; i++) {
    let x
    if (kind === 'weekly') x = addDays(w0, i * 7)
    else if (kind === 'yearly') { const y = f.getFullYear() + i; x = new Date(y, mm, Math.min(dd, new Date(y, mm + 1, 0).getDate())) }
    else { const m = f.getMonth() + i; x = new Date(f.getFullYear(), m, kind === 'monthly_end' ? last(m) : Math.min(dd, last(m))) }
    const k = dayKey(x)
    if (k > lim) break
    if (k < from || k < start) continue
    out.push(k)
    if (!to) break
  }
  return out
}

// 画面に並べる予定（家族の誕生日・毎月・毎年の予定は、期間の中の日に広げる）
export function worldItems(s, { from = todayKey(), to, showHidden = false } = {}) {
  const out = []
  for (const r of s[T] || []) {
    if (r.hidden && !showHidden) continue
    if (RECUR_TAG[r.recur]) {
      const y0 = Number(r.start_date.slice(0, 4)), bday = r.external_key?.startsWith('bday:')
      for (const date of occurrences(r.recur, r.start_date, from, to)) {
        // 取り込んだ誕生日：生まれた年がわかれば年齢を題名に、わからなければ（1604年）何も出さない
        const years = r.recur === 'yearly' && y0 !== NO_YEAR ? Number(date.slice(0, 4)) - y0 : null
        out.push({ ...r, row: r, id: `${r.id}:${date}`, date, end: null, recurKind: r.recur, title: bday && years ? `${r.title}（${years}歳）` : r.title, years: bday ? null : years })
      }
      continue
    }
    const end = r.end_date || r.start_date
    if (end < from) continue
    out.push({ ...r, row: r, date: r.start_date, end: r.end_date })
  }
  // 家族（設定 → 家族）の誕生日
  for (const p of s.ld_people || []) {
    if (!p.birthday || birthdayIssue(p.birthday) || p.birthday > from) continue
    for (const date of occurrences('yearly', p.birthday, from, to)) {
      const years = Number(date.slice(0, 4)) - Number(p.birthday.slice(0, 4))
      out.push({ id: `bd:${p.id}:${date}`, category: 'people', title: `${p.name}の誕生日（${years}歳）`, date, recurKind: 'yearly', auto: 'family', importance: 2, summary: '', location: '', url: '', org: '', certainty: 'confirmed', source: 'family', color: p.color })
    }
  }
  return out.filter(e => !to || e.date <= to).sort((a, b) => (a.date + (a.start_time || '') > b.date + (b.start_time || '') ? 1 : -1))
}

// カウントダウン：⏳ をつけた予定・毎月のルーティン（⏳つき）・重要度3（days 日以内）の、次の1回
export function countdownItems(s, { important = true, days = 90 } = {}) {
  const today = todayKey(), lim = dayKey(addDays(new Date(), days)), now = Date.now()
  const out = []
  for (const e of worldItems(s, { from: today })) {
    if (!e.row || !(e.countdown || (important && e.importance === 3 && e.date <= lim))) continue
    // 今日の時刻つきの予定で、その時刻を過ぎたもの：繰り返しなら次の回、そうでなければ出さない
    if (e.date === today && e.start_time && eventTime(e) <= now) {
      if (e.recurKind) { const nx = worldItems({ [T]: [e.row] }, { from: dayKey(addDays(new Date(), 1)) })[0]; if (nx) out.push(nx) }
      continue
    }
    out.push(e)
  }
  return out.sort((a, b) => eventTime(a) - eventTime(b))
}

// 予定の時刻（時刻がなければその日の0時）
export function eventTime(e) {
  const d = keyToDate(e.date)
  if (e.start_time) { const [h, m] = e.start_time.split(':').map(Number); d.setHours(h, m, 0, 0) }
  return d.getTime()
}

// 「あと◯日」。時刻つきで48時間を切ったら「あと◯時間◯分」
export function untilParts(e, now = Date.now()) {
  if (e.start_time) {
    const ms = eventTime(e) - now
    if (ms <= 0) return { big: 'まもなく' }
    if (ms < 48 * 3600e3) { const m = Math.ceil(ms / 60e3); return { pre: 'あと', big: m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}` : `${m}分`, post: '' } }
  }
  const days = daysBetween(new Date(now), keyToDate(e.date))
  return days === 0 ? { big: '今日' } : { pre: 'あと', big: days.toLocaleString(), post: '日' }
}

// 1分ごとに描き直す（カウントダウンの時間・分を進める）
export function useMinuteTick() {
  const [t, setT] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => setT(Date.now()), 30e3); return () => clearInterval(id) }, [])
  return t
}

const VIEWS = [['list', '一覧'], ['cal', 'カレンダー'], ['cat', 'カテゴリー'], ['cd', 'カウントダウン'], ['auto', '自動更新']]
export function World({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('world.tab', 'list')
  const [edit, setEdit] = useState(null)
  const [open, setOpen] = useState(null) // カレンダーで開いた日 { date, items }
  const [bdImport, setBdImport] = useState(false)
  const t = VIEWS.some(v => v[0] === (sub || tab)) ? sub || tab : 'list'
  const last = useMemo(() => (s[T] || []).filter(r => r.source === 'auto').reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''), [s[T]])
  const f = useFilters()
  const onEdit = r => { setOpen(null); setEdit(r) }
  return html`<div class="page">
    <${PageHead} title="世の中の予定" sub="政治・地政学、AI 業界の発表、学べるイベント、友人・親族の予定。毎朝4時に自動で更新し、気になるものは Google カレンダーへ"
      right=${html`<button class="btn ghost" onClick=${() => api.reload(T).then(() => toast('最新の予定を読み込みました'))} title="Supabase から読み直す"><${Icon} name="refresh" size="16" /> 読み直す</button>
        <button class="btn ghost" onClick=${() => setBdImport(true)} title="Outlook・Google の連絡先やカレンダーのファイルから">🎂 誕生日を取り込む</button>
        <button class="btn" onClick=${() => setEdit({ category: 'people', start_date: todayKey() })}><${Icon} name="plus" size="16" /> 予定を追加</button>`} />
    <${Tabs} tabs=${VIEWS} value=${t} onChange=${setTab} />
    ${t !== 'auto' && t !== 'cd' && html`<${Filters} s=${s} f=${f} span=${t !== 'cal'} />
      <p class="hint">${last ? `自動更新：${fmtDate(last.slice(0, 10))} ${new Date(last).toTimeString().slice(0, 5)}` : 'まだ自動更新されていません（「自動更新」タブ）'}。「見込み」は過去の開催時期などからの予想で、日付が変わることがあります。</p>`}
    ${t === 'list' && html`<${List} s=${s} f=${f} onEdit=${onEdit} />`}
    ${t === 'cal' && html`<${Calendar} s=${s} f=${f} onOpen=${setOpen} onAdd=${d => setEdit({ category: 'people', start_date: d })} />`}
    ${t === 'cat' && html`<${ByCategory} s=${s} f=${f} onEdit=${onEdit} />`}
    ${t === 'cd' && html`<${Countdowns} s=${s} onEdit=${onEdit} onAdd=${() => setEdit({ category: 'mine', recur: 'monthly', countdown: true, start_date: todayKey() })} />`}
    ${t === 'auto' && html`<${AutoUpdate} s=${s} last=${last} />`}
    ${open && html`<${Modal} title=${`${fmtDate(open.date)}（${WD[keyToDate(open.date).getDay()]}）の予定`} onClose=${() => setOpen(null)}>
      <div class="wv-list wv-pop">${open.items.map(e => html`<${Row} e=${e} today=${todayKey()} onEdit=${onEdit} />`)}</div>
      <div class="row-end" style="margin-top:10px"><button class="btn small soft" onClick=${() => { setOpen(null); setEdit({ category: 'people', start_date: open.date }) }}><${Icon} name="plus" size="14" /> この日に予定を追加</button></div>
    <//>`}
    ${edit && html`<${WorldModal} value=${edit} onClose=${() => setEdit(null)} />`}
    ${bdImport && html`<${BirthdayImport} onClose=${() => setBdImport(false)} />`}
  </div>`
}

// 一覧・カレンダー・カテゴリーで共通の絞り込み（種類・期間・重要度・非表示）
function useFilters() {
  // 外した種類を覚える（あとから増えた種類は最初から表示される）
  const [off, setOff] = useLocal('world.catsOff', [])
  const cats = Object.keys(WORLD_CATS).filter(k => !off.includes(k))
  const setCats = next => setOff(Object.keys(WORLD_CATS).filter(k => !next.includes(k)))
  const [span, setSpan] = useLocal('world.span', 90)
  const [minImp, setMinImp] = useLocal('world.imp', 1)
  const [showHidden, setShowHidden] = useState(false)
  const pass = e => cats.includes(e.category) && (e.importance || 2) >= minImp
  return { cats, setCats, span: Number(span), setSpan, minImp, setMinImp, showHidden, setShowHidden, pass }
}
function useUpcoming(s, f) {
  const today = todayKey(), to = dayKey(addDays(new Date(), f.span))
  return useMemo(() => worldItems(s, { from: today, to, showHidden: f.showHidden }), [s[T], s.ld_people, today, to, f.showHidden])
}
function Filters({ s, f, span }) {
  const all = useUpcoming(s, f)
  const toggle = k => f.setCats(f.cats.includes(k) ? f.cats.filter(x => x !== k) : [...f.cats, k])
  return html`<div class="toolbar">
    <div class="chips">${Object.entries(WORLD_CATS).map(([k, c]) => html`<button class=${cls('chip', f.cats.includes(k) && 'on')} onClick=${() => toggle(k)}>${c.icon} ${c.label}${span && html` <small class="muted">${all.filter(e => e.category === k).length}</small>`}</button>`)}</div>
    <span style="flex:1"></span>
    ${span && html`<${Tabs} small tabs=${[[30, '1ヶ月'], [90, '3ヶ月'], [180, '半年'], [365, '1年']]} value=${f.span} onChange=${f.setSpan} />`}
    <${Tabs} small tabs=${[[1, 'すべて'], [2, '★2〜'], [3, '★3']]} value=${f.minImp} onChange=${f.setMinImp} />
    <label class="check"><input type="checkbox" checked=${f.showHidden} onChange=${e => f.setShowHidden(e.target.checked)} /> 非表示にしたものも</label>
  </div>`
}
const empty = () => html`<${Empty} icon="🗓" title="この期間の予定はありません" text="期間を広げるか、「予定を追加」で友人・親族の誕生日やイベントを入れてください。家族の誕生日は 設定 → 家族 から自動で並びます。" />`

function List({ s, f, onEdit }) {
  const list = useUpcoming(s, f).filter(f.pass), today = todayKey()
  if (!list.length) return empty()
  const byMonth = {}; for (const e of list) (byMonth[e.date.slice(0, 7)] ||= []).push(e)
  return Object.entries(byMonth).map(([ym, evs]) => html`<section class="wv-month">
    <h3 class="wv-mh">${Number(ym.slice(0, 4))}年${Number(ym.slice(5))}月 <small class="muted">${evs.length}件</small></h3>
    <div class="card wv-list">${evs.map(e => html`<${Row} e=${e} today=${today} onEdit=${onEdit} />`)}</div>
  </section>`)
}

// カテゴリー：種類ごとの列に、これからの予定を日付順で
function ByCategory({ s, f, onEdit }) {
  const list = useUpcoming(s, f).filter(f.pass), today = todayKey()
  const cats = Object.keys(WORLD_CATS).filter(k => f.cats.includes(k))
  if (!cats.length) return empty()
  return html`<div class="wv-cols">${cats.map(k => {
    const c = WORLD_CATS[k], evs = list.filter(e => e.category === k)
    return html`<section class="card wv-col" style=${{ '--c': c.color }}>
      <header class="wv-col-h"><span>${c.icon} ${c.label}</span><small class="muted">${evs.length}件</small></header>
      <div class="wv-list">${!evs.length ? html`<p class="muted small" style="padding:12px 14px">この期間はありません</p>` : evs.map(e => html`<${Row} e=${e} today=${today} onEdit=${onEdit} compact />`)}</div>
    </section>`
  })}</div>`
}

// カウントダウン：毎月のルーティンと、⏳ をつけた予定・重要度3の予定を「あと何日」で
function Countdowns({ s, onEdit, onAdd }) {
  const [important, setImportant] = useLocal('world.cdImp', true)
  const tick = useMinuteTick()
  const items = useMemo(() => countdownItems(s, { important }), [s[T], important, Math.floor(tick / 300e3)])
  const routine = items.filter(e => ['weekly', 'monthly', 'monthly_end'].includes(e.recurKind))
  const other = items.filter(e => !routine.includes(e))
  const card = e => {
    const c = WORLD_CATS[e.category], days = daysBetween(new Date(), keyToDate(e.date)), d = keyToDate(e.date), u = untilParts(e, tick)
    return html`<div class=${cls('card wv-cd-card', days <= (e.recurKind === 'weekly' ? 1 : 3) && 'soon')} style=${{ '--c': e.color || c.color }}>
      <div class="wv-cd-top"><${Pill} color=${c.color}>${c.short}<//>${RECUR_TAG[e.recurKind] && html`<${Pill}>${RECUR_TAG[e.recurKind]}<//>`}${e.importance === 3 && html`<span class="wv-imp">★★★</span>`}
        <span style="flex:1"></span>
        <button class="icon-btn" onClick=${() => onEdit(e.row)} aria-label="編集"><${Icon} name="edit" size="15" /></button></div>
      <div class="wv-cd-title">${e.url ? html`<a href=${e.url} target="_blank" rel="noopener">${e.title}</a>` : e.title}</div>
      <div class="wv-cd-big">${u.pre && html`<span>${u.pre}</span>`}${String(u.big).split(/(時間|分)/).filter(Boolean).map(x => (x === '時間' || x === '分' ? html`<span>${x}</span>` : html`<b>${x}</b>`))}${u.post && html`<span>${u.post}</span>`}</div>
      <div class="small muted">${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '/' : ''}${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})${e.start_time ? ' ' + e.start_time.slice(0, 5) : ''}${e.years ? `・${e.years}年目` : ''}</div>
      <div class="row-c" style="margin-top:8px"><a class="btn small soft" href=${gcalUrl(e)} target="_blank" rel="noopener"><${Icon} name="plus" size="14" /> Google カレンダー</a>
        ${e.countdown && html`<button class="link small" onClick=${() => api.update(T, e.row.id, { countdown: false })}>外す</button>`}</div>
    </div>`
  }
  return html`
    <div class="toolbar">
      <label class="check"><input type="checkbox" checked=${important} onChange=${x => setImportant(x.target.checked)} /> 重要度★3の予定も（90日以内）</label>
      <span style="flex:1"></span>
      <button class="btn soft" onClick=${onAdd}><${Icon} name="plus" size="16" /> 毎週・毎月のルーティンを追加</button>
    </div>
    <p class="hint">一覧・カレンダーの予定の ⏳ を押すと、ここ（とホームのカウントダウン）に出ます。毎週・毎月の予定は「繰り返し」で一度入れれば、次の回を数えます。時刻を入れた予定は、48時間を切ると「あと◯時間◯分」で出ます（例：Claude の利用枠のリセット）。</p>
    <h3 class="wv-mh">🔁 毎週・毎月のルーティン</h3>
    ${routine.length ? html`<div class="grid g-cd wv-cd-grid">${routine.map(card)}</div>` : html`<${Empty} icon="🔁" text="給料日・カードの引き落とし・週次の振り返り・Claude の利用枠のリセットなど、毎週・毎月の予定を入れると、次の回まであとどれくらいかが出ます。" action=${html`<button class="btn soft" onClick=${onAdd}>ルーティンを追加</button>`} />`}
    <h3 class="wv-mh" style="margin-top:18px">⏳ 大事な予定</h3>
    ${other.length ? html`<div class="grid g-cd wv-cd-grid">${other.map(card)}</div>` : html`<${Empty} icon="⏳" text="一覧やカレンダーで、気になる予定の ⏳ を押してください。" />`}`
}

// カレンダー：月曜はじまりの月表示。何日も続く予定は毎日に出す
function Calendar({ s, f, onOpen, onAdd }) {
  // 今日の週（月曜はじまり）を1行目にして、5週間（35日）を表示。‹ › は4週ずつ動く
  const today = todayKey()
  const thisWeek = dayKey(addDays(keyToDate(today), -((keyToDate(today).getDay() + 6) % 7)))
  const [start, setStart] = useState(thisWeek)
  const days = Array.from({ length: 35 }, (_, i) => dayKey(addDays(keyToDate(start), i)))
  const from = days[0], to = days[34]
  const evs = useMemo(() => worldItems(s, { from, to, showHidden: f.showHidden }), [s[T], s.ld_people, from, to, f.showHidden]).filter(f.pass)
  const on = d => evs.filter(e => e.date <= d && d <= (e.end || e.date))
  const move = n => setStart(dayKey(addDays(keyToDate(start), n * 28)))
  const a = keyToDate(from), b = keyToDate(to)
  const label = `${a.getFullYear()}年${a.getMonth() + 1}月${a.getDate()}日 〜 ${b.getFullYear() !== a.getFullYear() ? b.getFullYear() + '年' : ''}${b.getMonth() + 1}月${b.getDate()}日`
  return html`<div class="card wv-cal">
    <div class="wv-cal-h">
      <button class="icon-btn" onClick=${() => move(-1)} aria-label="前の4週間"><${Icon} name="chevl" /></button>
      <b>${label}</b>
      <button class="icon-btn" onClick=${() => move(1)} aria-label="次の4週間"><${Icon} name="chev" /></button>
      <button class="btn small ghost" onClick=${() => setStart(thisWeek)} disabled=${start === thisWeek}>今日</button>
      <span style="flex:1"></span>
      <span class="wv-legend">${Object.entries(WORLD_CATS).filter(([k]) => f.cats.includes(k)).map(([k, c]) => html`<span><i style=${{ background: c.color }}></i>${c.short}</span>`)}</span>
    </div>
    <div class="wv-grid">
      ${['月', '火', '水', '木', '金', '土', '日'].map((w, i) => html`<div class=${cls('wv-wd', i === 5 && 'sat', i === 6 && 'sun')}>${w}</div>`)}
      ${days.map((d, i) => {
        const x = on(d)
        const dd = keyToDate(d)
        return html`<div class=${cls('wv-day', d < today && 'out', d === today && 'today', i % 7 === 5 && 'sat', i % 7 === 6 && 'sun')} onDblClick=${() => onAdd(d)}>
          <button class="wv-dn" onClick=${() => onOpen({ date: d, items: x })} aria-label=${`${fmtDate(d)}の予定`}>${i === 0 || dd.getDate() === 1 ? `${dd.getMonth() + 1}/${dd.getDate()}` : dd.getDate()}</button>
          ${x.slice(0, 3).map(e => html`<button class=${cls('wv-ev', e.certainty === 'expected' && 'exp', e.importance === 3 && 'imp')} style=${{ '--c': e.color || WORLD_CATS[e.category].color }} onClick=${() => onOpen({ date: d, items: [e] })} title=${e.title}>${e.start_time && e.date === d ? html`<small>${e.start_time.slice(0, 5)}</small> ` : ''}${e.title}</button>`)}
          ${x.length > 3 && html`<button class="wv-more" onClick=${() => onOpen({ date: d, items: x })}>ほか${x.length - 3}件</button>`}
        </div>`
      })}
    </div>
    <p class="hint" style="padding:0 14px 10px">予定をクリックすると詳しく見られます（Google カレンダーに追加・編集も）。日付の数字でその日の予定をまとめて表示、ダブルクリックで予定を追加。点線の枠は「見込み」、太字は重要度3。</p>
  </div>`
}

function Row({ e, today, onEdit, compact }) {
  const c = WORLD_CATS[e.category]
  const d = keyToDate(e.date), days = daysBetween(new Date(), d)
  const range = e.end && e.end !== e.date ? `〜${fmtDate(e.end, false)}` : ''
  const time = e.start_time ? `${e.start_time.slice(0, 5)}${e.end_time ? '–' + e.end_time.slice(0, 5) : ''}` : ''
  const row = e.row
  const hide = () => api.update(T, row.id, { hidden: !row.hidden })
  return html`<div class=${cls('wv-row', e.hidden && 'hidden', compact && 'compact')} style=${{ '--c': e.color || c.color }}>
    <div class="wv-date"><b>${d.getMonth() + 1}/${d.getDate()}</b><small>(${WD[d.getDay()]})${range && html`<br />${range}`}</small>${time && html`<small class="muted">${time}</small>`}</div>
    <div class="wv-body">
      <div class="wv-top"><${Pill} color=${c.color}>${c.short}<//>${e.importance === 3 && html`<span class="wv-imp" title="重要度 3">★★★</span>`}${e.importance === 2 && html`<span class="wv-imp" title="重要度 2">★★</span>`}
        ${e.certainty === 'expected' && html`<${Pill} title="過去の開催時期などからの見込み">見込み<//>`}${RECUR_TAG[e.recurKind] && html`<${Pill}>${RECUR_TAG[e.recurKind]}<//>`}${e.countdown && html`<span class="small" title="カウントダウンに出しています">⏳</span>`}${e.source === 'auto' && html`<span class="muted small" title="毎朝の自動更新で入った予定">自動</span>`}
        <span class="muted small">${days === 0 ? '今日' : days > 0 ? `あと${days}日` : '開催中'}</span></div>
      <div class="wv-title">${e.url ? html`<a href=${e.url} target="_blank" rel="noopener">${e.title}</a>` : e.title}</div>
      ${(e.org || e.location) && html`<div class="small muted">${[e.org, e.location].filter(Boolean).join('・')}</div>`}
      ${e.summary && html`<p class="small wv-sum">${e.summary}</p>`}
    </div>
    <div class="wv-act">
      <a class="btn small soft" href=${gcalUrl(e)} target="_blank" rel="noopener" title="Google カレンダーの「予定を追加」を開きます"><${Icon} name="plus" size="14" /> Google カレンダー</a>
      ${row && html`<button class=${cls('icon-btn', 'wv-cd', row.countdown && 'on')} onClick=${() => api.update(T, row.id, { countdown: !row.countdown })} title=${row.countdown ? 'カウントダウンから外す' : 'カウントダウンに出す（ホームにも）'} aria-pressed=${!!row.countdown}>⏳</button>`}
      ${row && html`<button class="icon-btn" onClick=${() => onEdit(row)} aria-label="編集"><${Icon} name="edit" size="16" /></button>`}
      ${row?.source === 'auto' && html`<button class="link small" onClick=${hide}>${row.hidden ? '表示する' : '非表示'}</button>`}
    </div>
  </div>`
}

export function WorldModal({ value, onClose }) {
  const isNew = !value?.id
  const v = { category: 'people', title: '', start_date: todayKey(), end_date: null, start_time: '', end_time: '', location: '', url: '', org: '', summary: '', importance: 2, certainty: 'confirmed', recur: '', countdown: false, ...value }
  v.start_time = (v.start_time || '').slice(0, 5); v.end_time = (v.end_time || '').slice(0, 5)
  const dateHint = x => (x.recur === 'weekly' ? `最初の日。毎週この曜日（${x.start_date ? WD[keyToDate(x.start_date).getDay()] + '曜' : '—'}）に繰り返します。時刻も入れると、直前は「あと◯時間◯分」で数えます` : x.recur === 'yearly' ? '誕生日は生まれた日（年齢も出ます。年がわからなければ今年で）' : x.recur === 'monthly' ? '最初の日。毎月この日（ない月は月末）に繰り返します' : x.recur === 'monthly_end' ? '最初の月の月末。毎月の月末に繰り返します' : '')
  const fields = [
    { key: 'category', label: '種類', type: 'select', options: Object.entries(WORLD_CATS).map(([k, c]) => [k, c.label]) },
    { key: 'recur', label: '繰り返し', type: 'select', options: Object.entries(RECURS) },
    { key: 'title', label: '予定', full: true, placeholder: '例：給料日／Claude の利用枠リセット／週次の振り返り／いとこの結婚式', check: x => (!String(x || '').trim() ? '予定を入れてください' : null) },
    { key: 'start_date', label: '日付', type: 'date', check: x => (!x ? '日付を入れてください' : null) },
    { key: '', type: 'custom', full: true, show: x => !!dateHint(x), render: (_, __, all) => html`<div class="hint" style="margin:0">${dateHint(all)}</div>` },
    { key: 'countdown', type: 'check', text: '⏳ カウントダウンに出す（ホームにも）', full: true },
    { key: 'end_date', label: '終わりの日', type: 'date', hint: '何日か続くときだけ', show: x => !x.recur, check: (x, a) => (x && x < a.start_date ? '始まりより前です' : null) },
    { key: 'start_time', label: '開始（日本時間）', type: 'time', hint: '空なら終日' },
    { key: 'end_time', label: '終了', type: 'time' },
    { key: 'location', label: '場所', placeholder: '会場・オンライン' },
    { key: 'org', label: '主催・関係', placeholder: '例：Google／親戚' },
    { key: 'url', label: 'URL', full: true, placeholder: 'https://', check: x => (x && !/^https?:\/\//.test(x) ? 'http(s):// から入れてください' : null) },
    { key: 'importance', label: '重要度', type: 'select', numeric: true, options: [[1, '★ 参考'], [2, '★★ ふつう'], [3, '★★★ 重要']] },
    { key: 'summary', label: 'メモ', type: 'textarea', full: true, placeholder: 'なぜ気になるか・準備すること' },
  ]
  const auto = value?.source === 'auto'
  return html`<${FormModal} title=${isNew ? '予定を追加' : '予定を編集'} fields=${fields} value=${v} onClose=${onClose}
    extra=${() => auto && html`<p class="hint full">自動更新で入った予定です。保存すると手で直した予定になり、毎朝の自動更新では上書きされなくなります。</p>`}
    onSave=${out => {
      const row = { ...out, title: out.title.trim(), start_time: out.start_time || null, end_time: out.end_time || null, end_date: out.recur ? null : out.end_date || null, importance: out.importance || 2 }
      if (isNew) api.add(T, { ...row, source: 'manual', certainty: 'confirmed', hidden: false })
      else api.update(T, v.id, { ...row, source: 'manual' })
    }}
    onDelete=${!isNew ? () => { if (auto) api.update(T, v.id, { hidden: true }); else api.remove(T, v.id) } : null} />`
}

async function sha256(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') }
function AutoUpdate({ s, last }) {
  const [tokens, setTokens] = useState(null)
  const [fresh, setFresh] = useState(null)
  const load = () => S.backend.listTokens(TOK).then(setTokens).catch(() => setTokens([]))
  useEffect(() => { load() }, [])
  const create = async () => {
    const raw = crypto.getRandomValues(new Uint8Array(24)); const token = 'ldw_' + btoa(String.fromCharCode(...raw)).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]))
    await S.backend.addToken(await sha256(token), '自動更新', TOK); setFresh(token); load()
  }
  const autoN = (s[T] || []).filter(r => r.source === 'auto').length
  const example = JSON.stringify({ events: [{ key: 'ai:example-conf-2027', category: 'ai', title: '（例）Example Conference 2027', start_date: '2027-05-18', end_date: '2027-05-19', start_time: '02:00', location: 'オンライン', url: 'https://example.com/', org: 'Example', summary: '新モデルの発表が見込まれる', importance: 3, certainty: 'expected' }], removed: [] }, null, 2)
  return html`<div class="grid g-2-1">
    <${Card} title="毎朝4時の自動更新" sub="クラウドの Claude（ルーティン）が毎朝4時（日本時間）にウェブで調べ、予定を Supabase に書き込みます。LifeDashboard は開いたとき・「読み直す」で最新を表示します">
      <ol class="steps">
        <li><b>自動更新のキーを発行する</b>
          <div class="row-c"><button class="btn small" onClick=${create}>キーを発行</button><span class="muted small">キーは発行したときに一度だけ表示されます（保存されるのはハッシュだけ）</span></div>
          ${fresh && html`<div class="secret"><code>${fresh}</code><button class="btn small soft" onClick=${() => { navigator.clipboard?.writeText(fresh); toast('コピーしました') }}>コピー</button></div>`}
          ${tokens?.length > 0 && html`<ul class="tokens">${tokens.map(t => html`<li><span>${t.label}</span><small class="muted">発行 ${fmtDate(t.created_at.slice(0, 10))}${t.last_used_at ? `・最終受信 ${fmtDate(t.last_used_at.slice(0, 10))}` : '・まだ受信なし'}</small><button class="link" onClick=${async () => { if (confirm('このキーを無効にしますか？（自動更新が止まります）')) { await S.backend.removeToken(t.token_hash, TOK); load() } }}>無効にする</button></li>`)}</ul>`}
        </li>
        <li><b>ルーティンにキーを渡す</b>
          <p class="small">claude.ai の Routines（<a href="https://claude.ai/code/routines" target="_blank" rel="noopener">claude.ai/code/routines</a>）にある「LifeDashboard 世の中の予定」の指示文の <code>WORLD_INGEST_TOKEN</code> を、発行したキーに置き換えます。手順は <a href="https://github.com/tanakax-y/life-dashboard/blob/main/docs/world-events.md" target="_blank" rel="noopener">docs/world-events.md</a>。</p>
        </li>
        <li><b>中身</b>
          <ul class="small muted">
            <li>政治・地政学：選挙、国会、首脳会議（G7・G20・APEC など）、中央銀行の会合、主要な国際会議</li>
            <li>AI 業界：Microsoft・Google・AWS・NVIDIA・Apple・Meta・OpenAI・Anthropic・中国勢（Alibaba・Baidu・Tencent・DeepSeek など）の大きなイベント・決算</li>
            <li>学べるイベント：AI・デジタル・IT・宇宙のカンファレンス、セミナー、展示会（日本中心、オンラインも）</li>
            <li>友人・親族：自動では集めません。「予定を追加」で入れるか、家族の誕生日は 設定 → 家族 から</li>
          </ul>
        </li>
      </ol>
      <div class="code"><div class="muted small">送信先</div><code>${WORLD_ENDPOINT}</code></div>
      <div class="code"><div class="muted small">本文の例（ヘッダ <code>x-ingest-token</code>）</div><pre>${example}</pre></div>
    <//>
    <${Card} title="いまの状態">
      <ul class="remain">
        <li><b>${autoN}</b><span>件</span><p>自動で入った予定</p></li>
        <li><b>${(s[T] || []).filter(r => r.source === 'manual').length}</b><span>件</span><p>手で入れた・直した予定</p></li>
      </ul>
      <p class="hint">最終更新：${last ? `${fmtDate(last.slice(0, 10))} ${new Date(last).toTimeString().slice(0, 5)}` : 'まだ'}。同じ予定は key で上書きされます。非表示にした予定・手で直した予定は自動更新でも変わりません。終わって90日たった自動の予定は片づけます。</p>
    <//>
  </div>`
}
