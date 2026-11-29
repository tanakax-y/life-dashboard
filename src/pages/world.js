// 世の中の予定：政治・地政学／AI 業界の発表／学べるイベント／友人・親族。毎朝4時の自動更新（Edge Function world-ingest）と手入力
import { html, useState, useEffect, useMemo, keyToDate, todayKey, dayKey, addDays, daysBetween, fmtDate, WD, pad, cls, birthdayIssue } from '../lib.js'
import { useStore, api, S, SUPABASE_URL, toast } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, useLocal } from '../ui.js'
import { Icon } from '../icons.js'

export const WORLD_CATS = {
  politics: { label: '政治・地政学', short: '政治', color: '#e34948', icon: '🏛' },
  ai: { label: 'AI 業界の発表', short: 'AI', color: '#6250d6', icon: '🤖' },
  learn: { label: '学べるイベント', short: '学び', color: '#1baf7a', icon: '🎓' },
  people: { label: '友人・親族', short: '人', color: '#eb6834', icon: '🎂' },
}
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
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates, ctz: 'Asia/Tokyo', details })
  if (e.location) q.set('location', e.location)
  if (e.yearly) q.set('recur', 'RRULE:FREQ=YEARLY')
  return 'https://calendar.google.com/calendar/render?' + q.toString()
}

// 毎年の予定（誕生日など）の、from 以降でいちばん近い日
function nextYearly(k, from) {
  const [, m, dd] = k.split('-').map(Number)
  const f = keyToDate(from)
  for (let y = f.getFullYear(); y <= f.getFullYear() + 1; y++) {
    const x = new Date(y, m - 1, Math.min(dd, new Date(y, m, 0).getDate()))
    if (dayKey(x) >= from) return { date: dayKey(x), years: y - Number(k.slice(0, 4)) }
  }
}

// 画面に並べる予定（家族の誕生日・毎年の予定は次の日に広げる）
export function worldItems(s, { from = todayKey(), to, showHidden = false } = {}) {
  const out = []
  for (const r of s[T] || []) {
    if (r.hidden && !showHidden) continue
    if (r.recur === 'yearly') { const n = nextYearly(r.start_date, from); if (n) out.push({ ...r, row: r, date: n.date, end: null, yearly: true }) ; continue }
    const end = r.end_date || r.start_date
    if (end < from) continue
    out.push({ ...r, row: r, date: r.start_date, end: r.end_date })
  }
  // 家族（設定 → 家族）の誕生日
  for (const p of s.ld_people || []) {
    if (!p.birthday || birthdayIssue(p.birthday) || p.birthday > from) continue
    const n = nextYearly(p.birthday, from)
    if (n) out.push({ id: 'bd:' + p.id, category: 'people', title: `${p.name}の誕生日（${n.years}歳）`, date: n.date, yearly: true, auto: 'family', importance: 2, summary: '', location: '', url: '', org: '', certainty: 'confirmed', source: 'family', color: p.color })
  }
  return out.filter(e => !to || e.date <= to).sort((a, b) => (a.date + (a.start_time || '') > b.date + (b.start_time || '') ? 1 : -1))
}

export function World({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('world.tab', 'list')
  const [edit, setEdit] = useState(null)
  const t = sub || tab
  const last = useMemo(() => (s[T] || []).filter(r => r.source === 'auto').reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''), [s[T]])
  return html`<div class="page">
    <${PageHead} title="世の中の予定" sub="政治・地政学、AI 業界の発表、学べるイベント、友人・親族の予定。毎朝4時に自動で更新し、気になるものは Google カレンダーへ"
      right=${html`<button class="btn ghost" onClick=${() => api.reload(T).then(() => toast('最新の予定を読み込みました'))} title="Supabase から読み直す"><${Icon} name="refresh" size="16" /> 読み直す</button>
        <button class="btn" onClick=${() => setEdit({ category: 'people', start_date: todayKey() })}><${Icon} name="plus" size="16" /> 予定を追加</button>`} />
    <${Tabs} tabs=${[['list', 'これから'], ['auto', '自動更新']]} value=${t} onChange=${setTab} />
    ${t === 'list' && html`<${List} s=${s} onEdit=${setEdit} last=${last} />`}
    ${t === 'auto' && html`<${AutoUpdate} s=${s} last=${last} />`}
    ${edit && html`<${WorldModal} value=${edit} onClose=${() => setEdit(null)} />`}
  </div>`
}

function List({ s, onEdit, last }) {
  const [cats, setCats] = useLocal('world.cats', Object.keys(WORLD_CATS))
  const [span, setSpan] = useLocal('world.span', 90)
  const [minImp, setMinImp] = useLocal('world.imp', 1)
  const [showHidden, setShowHidden] = useState(false)
  const today = todayKey()
  const to = dayKey(addDays(new Date(), Number(span)))
  const all = useMemo(() => worldItems(s, { from: today, to, showHidden }), [s[T], s.ld_people, today, to, showHidden])
  const list = all.filter(e => cats.includes(e.category) && (e.importance || 2) >= minImp)
  const toggle = k => setCats(cats.includes(k) ? cats.filter(x => x !== k) : [...cats, k])
  const byMonth = {}; for (const e of list) (byMonth[e.date.slice(0, 7)] ||= []).push(e)
  const counts = Object.fromEntries(Object.keys(WORLD_CATS).map(k => [k, all.filter(e => e.category === k).length]))
  return html`
    <div class="toolbar">
      <div class="chips">${Object.entries(WORLD_CATS).map(([k, c]) => html`<button class=${cls('chip', cats.includes(k) && 'on')} onClick=${() => toggle(k)} style=${{ '--pc': c.color }}>${c.icon} ${c.label} <small class="muted">${counts[k]}</small></button>`)}</div>
      <span style="flex:1"></span>
      <${Tabs} small tabs=${[[30, '1ヶ月'], [90, '3ヶ月'], [365, '1年']]} value=${Number(span)} onChange=${setSpan} />
      <${Tabs} small tabs=${[[1, 'すべて'], [2, '★2〜'], [3, '★3']]} value=${minImp} onChange=${setMinImp} />
      <label class="check"><input type="checkbox" checked=${showHidden} onChange=${e => setShowHidden(e.target.checked)} /> 非表示にしたものも</label>
    </div>
    <p class="hint">${last ? `自動更新：${fmtDate(last.slice(0, 10))} ${new Date(last).toTimeString().slice(0, 5)}` : 'まだ自動更新されていません（「自動更新」タブ）'}。「見込み」は過去の開催時期などからの予想で、日付が変わることがあります。</p>
    ${!list.length ? html`<${Empty} icon="🗓" title="この期間の予定はありません" text="期間を広げるか、「予定を追加」で友人・親族の誕生日やイベントを入れてください。家族の誕生日は 設定 → 家族 から自動で並びます。" />`
      : Object.entries(byMonth).map(([ym, evs]) => html`<section class="wv-month">
        <h3 class="wv-mh">${Number(ym.slice(0, 4))}年${Number(ym.slice(5))}月 <small class="muted">${evs.length}件</small></h3>
        <div class="card wv-list">${evs.map(e => html`<${Row} e=${e} today=${today} onEdit=${onEdit} />`)}</div>
      </section>`)}`
}

function Row({ e, today, onEdit }) {
  const c = WORLD_CATS[e.category]
  const d = keyToDate(e.date), days = daysBetween(new Date(), d)
  const range = e.end && e.end !== e.date ? `〜${fmtDate(e.end, false)}` : ''
  const time = e.start_time ? `${e.start_time.slice(0, 5)}${e.end_time ? '–' + e.end_time.slice(0, 5) : ''}` : ''
  const row = e.row
  const hide = () => api.update(T, row.id, { hidden: !row.hidden })
  return html`<div class=${cls('wv-row', e.hidden && 'hidden')} style=${{ '--c': e.color || c.color }}>
    <div class="wv-date"><b>${d.getMonth() + 1}/${d.getDate()}</b><small>(${WD[d.getDay()]})${range && html`<br />${range}`}</small>${time && html`<small class="muted">${time}</small>`}</div>
    <div class="wv-body">
      <div class="wv-top"><${Pill} color=${c.color}>${c.short}<//>${e.importance === 3 && html`<span class="wv-imp" title="重要度 3">★★★</span>`}${e.importance === 2 && html`<span class="wv-imp" title="重要度 2">★★</span>`}
        ${e.certainty === 'expected' && html`<${Pill} title="過去の開催時期などからの見込み">見込み<//>`}${e.yearly && html`<${Pill}>毎年<//>`}${e.source === 'auto' && html`<span class="muted small" title="毎朝の自動更新で入った予定">自動</span>`}
        <span class="muted small">${days === 0 ? '今日' : days > 0 ? `あと${days}日` : '開催中'}</span></div>
      <div class="wv-title">${e.url ? html`<a href=${e.url} target="_blank" rel="noopener">${e.title}</a>` : e.title}</div>
      ${(e.org || e.location) && html`<div class="small muted">${[e.org, e.location].filter(Boolean).join('・')}</div>`}
      ${e.summary && html`<p class="small wv-sum">${e.summary}</p>`}
    </div>
    <div class="wv-act">
      <a class="btn small soft" href=${gcalUrl(e)} target="_blank" rel="noopener" title="Google カレンダーの「予定を追加」を開きます"><${Icon} name="plus" size="14" /> Google カレンダー</a>
      ${row && html`<button class="icon-btn" onClick=${() => onEdit(row)} aria-label="編集"><${Icon} name="edit" size="16" /></button>`}
      ${row?.source === 'auto' && html`<button class="link small" onClick=${hide}>${row.hidden ? '表示する' : '非表示'}</button>`}
    </div>
  </div>`
}

export function WorldModal({ value, onClose }) {
  const isNew = !value?.id
  const v = { category: 'people', title: '', start_date: todayKey(), end_date: null, start_time: '', end_time: '', location: '', url: '', org: '', summary: '', importance: 2, certainty: 'confirmed', recur: '', ...value }
  v.start_time = (v.start_time || '').slice(0, 5); v.end_time = (v.end_time || '').slice(0, 5)
  const fields = [
    { key: 'category', label: '種類', type: 'select', options: Object.entries(WORLD_CATS).map(([k, c]) => [k, c.label]) },
    { key: 'recur', label: '繰り返し', type: 'select', options: [['', 'なし'], ['yearly', '毎年（誕生日・記念日）']] },
    { key: 'title', label: '予定', full: true, placeholder: '例：〇〇さんの誕生日／いとこの結婚式／AWS Summit', check: x => (!String(x || '').trim() ? '予定を入れてください' : null) },
    { key: 'start_date', label: '日付', type: 'date', hint: '誕生日は生まれた日（年齢も出ます。年がわからなければ今年で）', check: x => (!x ? '日付を入れてください' : null) },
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
