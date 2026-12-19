// 週次レビュー（夢・目標 → 週次レビュー）：GTD の週次レビューと『7つの習慣』の週ごとの計画を1つの手順に。
// 1行＝1週（ld_weekly_reviews。week_start は月曜）。LifeLog（メモ・TODO）は読むだけで、直すのは LifeLog 側
import { html, useMemo, todayKey, dayKey, keyToDate, addDays, startOfWeek, daysBetween, fmtDate, nowIso, cls, round } from '../lib.js'
import { api, useLifelog } from '../store.js'
import { llColumn } from '../links.js'
import { Card, Empty, Stat, InlineText, QuickAdd, Stars, go } from '../ui.js'
import { worldItems } from './world.js'
import { Q2Card } from './q2.js'

const T = 'ld_weekly_reviews'
export const weekOf = (d = new Date()) => dayKey(startOfWeek(d))
const prevWeek = k => dayKey(addDays(keyToDate(k), -7))
const SELF = '自分自身（刃を研ぐ）'

// 手順（GTD：収集 → 見直し → 次の行動、7つの習慣：役割ごとの大きな石 → ふり返り）
const STEPS = [
  { key: 'collect', label: '頭の中を空にする', tag: 'GTD 収集', aim: '気になっていること・やりかけのこと・思いついたことを、全部 LifeLog の TODO かメモに書き出します。頭の中に置いておかないのが GTD の出発点です。' },
  { key: 'todo', label: 'TODO を見直す', tag: 'GTD 見直し', aim: '終わったものは LifeLog で完了に、やらないものは消し、残すものは「次に何をするか」が分かる言葉に直します。' },
  { key: 'calendar', label: '予定を見る', tag: 'GTD 見直し', aim: 'これからの2週間の予定を見て、準備が要るもの（買う・調べる・連絡する）を TODO に足します。' },
  { key: 'goals', label: '目標の次の一歩', tag: 'GTD プロジェクト', aim: '取り組み中の目標ごとに、今週できる具体的な「次の一歩」を1つ決めます。次の一歩がない目標は止まっている目標です。' },
  { key: 'someday', label: 'いつかやるを見直す', tag: 'GTD いつか／多分', aim: 'やりたいこと・欲しいもの・学ぶものを眺めて、今やるものは目標や TODO へ、もう要らないものは外します。' },
  { key: 'rocks', label: '役割ごとの大きな石', tag: '7つの習慣　第2・第3', aim: '先週の大きな石をふり返ってから、役割ごとに次の1週間でいちばん大切なこと（第2領域）を1〜2個決めます。先に大きな石を入れると、小石（急ぎの用事）は隙間に収まります。' },
  { key: 'reflect', label: 'ふり返る', tag: '7つの習慣　第7', aim: 'よかったこと・学んだこと・次に変えることを短く書き、この1週間がミッションに沿えていたかを5段階で付けます。' },
]

// 終えた週の集まりから、続いた週の数（今週がまだなら先週から数える）
export function reviewStats(rows, today = new Date()) {
  const done = rows.filter(r => r.done_at)
  const set = new Set(done.map(r => r.week_start))
  const thisW = weekOf(today)
  let w = set.has(thisW) ? thisW : prevWeek(thisW), streak = 0
  while (set.has(w)) { streak++; w = prevWeek(w) }
  const last = done.reduce((m, r) => (r.done_at > (m?.done_at || '') ? r : m), null)
  const since = last ? daysBetween(new Date(last.done_at), today) : null
  const from12 = dayKey(addDays(keyToDate(thisW), -7 * 11))
  const in12 = done.filter(r => r.week_start >= from12).length
  // 大きな石は、この8週に決めたもの（今週決めたばかりのものは、まだ評価しない）
  const from8 = dayKey(addDays(keyToDate(thisW), -7 * 8))
  const rocks = rows.filter(r => r.week_start >= from8 && r.week_start < thisW).flatMap(r => r.rocks || []).filter(x => (x.text || '').trim())
  const byRole = {}
  for (const x of rocks) { const k = x.role || SELF; (byRole[k] ||= { n: 0, done: 0 }).n++; if (x.done) byRole[k].done++ }
  return { streak, last, since, in12, rocksN: rocks.length, rocksDone: rocks.filter(x => x.done).length, byRole, thisDone: set.has(thisW) }
}
// いまの「大きな石」：今週か、なければいちばん新しい週に決めたもの
export const currentRocks = rows => [...rows].sort((a, b) => (a.week_start < b.week_start ? 1 : -1)).find(r => (r.rocks || []).some(x => (x.text || '').trim())) || null

const setRock = (row, i, patch) => api.update(T, row.id, { rocks: row.rocks.map((x, j) => (j === i ? { ...x, ...patch } : x)), updated_at: nowIso() })

export function WeeklyReview({ s }) {
  const ll = useLifelog()
  const rows = s[T] || []
  const thisW = weekOf()
  const row = rows.find(r => r.week_start === thisW)
  const prev = [...rows].filter(r => r.week_start < thisW).sort((a, b) => (a.week_start < b.week_start ? 1 : -1))[0] || null
  const st = useMemo(() => reviewStats(rows), [rows])
  const patch = p => api.update(T, row.id, { ...p, updated_at: nowIso() })
  const check = (k, v) => patch({ checks: { ...(row.checks || {}), [k]: v } })
  const start = () => api.add(T, { week_start: thisW, checks: {}, rocks: [], notes: {}, score: null, done_at: null })
  const nDone = row ? STEPS.filter(x => row.checks?.[x.key]).length : 0

  return html`<div class="wr">
    <div class="stats tight">
      <${Stat} label="続いた週" value=${`${st.streak}週`} sub=${st.thisDone ? '今週も済み' : st.streak ? '今週やると続く' : 'ここから始める'} />
      <${Stat} label="最後のレビュー" value=${st.since == null ? '—' : st.since === 0 ? '今日' : `${st.since}日前`} sub=${st.last ? fmtDate(st.last.done_at.slice(0, 10)) : 'まだありません'} />
      <${Stat} label="この12週" value=${`${st.in12}回`} sub=${`12週のうち ${round((st.in12 / 12) * 100)}%`} />
      <${Stat} label="大きな石の達成" value=${st.rocksN ? `${round((st.rocksDone / st.rocksN) * 100)}%` : '—'} sub=${st.rocksN ? `この8週 ${st.rocksDone}/${st.rocksN}個` : '決めた石がまだありません'} />
    </div>
    ${!row ? html`<${Card} title=${`今週（${fmtDate(thisW, false)}〜）の週次レビュー`}>
        <${Empty} icon="🗓️" title="週に一度、30分のふり返りと計画"
          text="GTD の週次レビュー（頭を空にする・TODO と予定と目標を見直す）と、『7つの習慣』の週ごとの計画（役割ごとに大きな石を決める）を、7つの手順で進めます。週末か月曜の朝がおすすめです。"
          action=${html`<button class="btn" onClick=${start}>今週のレビューを始める</button>`} />
      <//>`
    : html`<${Card} title=${`今週（${fmtDate(thisW, false)}〜）の週次レビュー`} sub=${row.done_at ? `${fmtDate(row.done_at.slice(0, 10))} に終えました` : `${nDone}/${STEPS.length} の手順が済み`}
        right=${row.done_at ? html`<button class="link" onClick=${() => patch({ done_at: null })}>やり直す</button>` : html`<button class="btn" onClick=${() => patch({ done_at: nowIso() })}>レビューを終える</button>`}>
      <ol class="wr-steps">${STEPS.map((x, i) => {
        const ok = !!row.checks?.[x.key]
        return html`<li class=${cls('wr-step', ok && 'ok')}>
          <div class="wr-step-h">
            <label class="check"><input type="checkbox" checked=${ok} onChange=${e => check(x.key, e.target.checked)} /> <b>${i + 1}. ${x.label}</b></label>
            <span class="muted small">${x.tag}</span>
          </div>
          <p class="hint">${x.aim}</p>
          <${StepBody} k=${x.key} s=${s} ll=${ll} row=${row} prev=${prev} patch=${patch} />
        </li>`
      })}</ol>
    <//>`}
    <${Q2Card} s=${s} />
    <${RoleChart} st=${st} />
    <${History} rows=${rows} thisW=${thisW} />
  </div>`
}

function StepBody({ k, s, ll, row, prev, patch }) {
  const today = todayKey()
  if (k === 'collect') {
    const from = dayKey(addDays(new Date(), -7))
    const memos = (ll?.memos || []).filter(m => (m.created_at || '').slice(0, 10) >= from)
    return html`<div class="wr-b">${ll?.error ? html`<span class="muted small">LifeLog を読めませんでした</span>`
      : memos.length ? html`<span class="muted small">この1週間の LifeLog のメモ ${memos.length}件。TODO にするものはありますか</span>
        <ul class="wr-list">${memos.slice(0, 6).map(m => html`<li><span>${m.content}</span><small class="muted">${fmtDate(m.created_at.slice(0, 10), false)}</small></li>`)}</ul>`
      : html`<span class="muted small">この1週間の LifeLog のメモはありません</span>`}</div>`
  }
  if (k === 'todo') {
    const cols = new Map((ll?.columns || []).map(c => [c.id, c.title]))
    const items = llColumn(ll, 'todo').filter(i => !i.done).map(i => ({ ...i, age: daysBetween(new Date(i.created_at), new Date()) })).sort((a, b) => b.age - a.age)
    if (!items.length) return html`<div class="wr-b"><span class="muted small">LifeLog の TODO・NICE TO DO に未完了のものはありません</span></div>`
    return html`<div class="wr-b"><span class="muted small">未完了 ${items.length}件（古い順）。30日を過ぎたものは、続けるか・やめるかを決める</span>
      <ul class="wr-list">${items.slice(0, 10).map(i => html`<li class=${i.age > 30 ? 'old' : ''}><span>${i.content}</span><small class="muted">${cols.get(i.column_id) || ''}・${i.age}日前${i.due ? `・期限 ${fmtDate(i.due.slice(0, 10), false)}` : ''}</small></li>`)}</ul></div>`
  }
  if (k === 'calendar') {
    const to = dayKey(addDays(new Date(), 14))
    const ev = worldItems(s, { from: today, to }).filter(e => ['mine', 'people', 'learn'].includes(e.category) || e.countdown)
    const life = (s.ld_events || []).filter(e => e.date >= today && e.date <= to)
    const all = [...life.map(e => ({ id: e.id, date: e.date, title: e.title })), ...ev].sort((a, b) => (a.date > b.date ? 1 : -1))
    return html`<div class="wr-b">${all.length ? html`<ul class="wr-list">${all.slice(0, 12).map(e => html`<li><span>${e.title}</span><small class="muted">${fmtDate(e.date, false)}（${daysBetween(keyToDate(today), keyToDate(e.date)) === 0 ? '今日' : `${daysBetween(keyToDate(today), keyToDate(e.date))}日後`}）</small></li>`)}</ul>`
      : html`<span class="muted small">これからの2週間に、登録した予定はありません</span>`}
      <button class="link small" onClick=${() => go('world', 'cal')}>世の中の予定のカレンダー →</button></div>`
  }
  if (k === 'goals') {
    const gs = (s.ld_goals || []).filter(g => g.status === 'active')
    if (!gs.length) return html`<div class="wr-b"><span class="muted small">取り組み中の目標はありません。</span> <button class="link small" onClick=${() => go('vision', 'goals')}>目標を立てる →</button></div>`
    const none = gs.filter(g => !(g.next_action || '').trim()).length
    return html`<div class="wr-b">${none ? html`<span class="muted small">次の一歩がない目標が ${none}個あります</span>` : null}
      <ul class="wr-goals">${gs.map(g => html`<li class=${!(g.next_action || '').trim() && 'none'}>
        <div class="wr-g-t"><b>${g.title}</b><small class="muted">進捗 ${g.progress || 0}%</small></div>
        <${InlineText} multiline=${false} value=${g.next_action} onSave=${v => api.update('ld_goals', g.id, { next_action: v.trim(), updated_at: nowIso() })} placeholder="次の一歩（クリックして書く）" />
      </li>`)}</ul></div>`
  }
  if (k === 'someday') {
    const bucket = (s.ld_list_items || []).filter(i => i.list === 'bucket' && i.status !== 'done' && i.status !== 'dropped')
    const wants = llColumn(ll, 'wants').filter(i => !i.done), learn = llColumn(ll, 'learn').filter(i => !i.done)
    return html`<div class="wr-b wr-some">
      <button class="chip" onClick=${() => go('vision', 'bucket')}>やりたいこと ${bucket.length}</button>
      <span class="chip">欲しいもの ${wants.length}（LifeLog）</span>
      <span class="chip">学ぶもの・調べるもの ${learn.length}（LifeLog）</span>
    </div>`
  }
  if (k === 'rocks') return html`<${Rocks} s=${s} row=${row} prev=${prev} patch=${patch} />`
  if (k === 'reflect') {
    const n = row.notes || {}
    const setN = (key, v) => patch({ notes: { ...n, [key]: v } })
    return html`<div class="wr-b">
      ${s.profile.mission ? html`<p class="wr-mission">ミッション：${s.profile.mission}</p>` : null}
      <div class="wr-score"><span>この1週間は、ミッションに沿えていたか</span><${Stars} value=${row.score || 0} onChange=${v => patch({ score: v })} /></div>
      <div class="wr-notes">
        ${[['good', 'よかったこと'], ['learn', '学んだこと・気づいたこと'], ['next', '次の週に変えること']].map(([key, l]) => html`<div><small class="muted">${l}</small><${InlineText} value=${n[key]} onSave=${v => setN(key, v)} placeholder="クリックして書く" /></div>`)}
      </div></div>`
  }
  return null
}

// 役割ごとの大きな石：先週の石をふり返り、次の1週間の石を決める
function Rocks({ s, row, prev, patch }) {
  // 役割（価値観ワーク ⑥）。「自分自身」がなければ、刃を研ぐための役割として足す
  const mineRoles = [...new Set((s.ld_value_work || []).filter(r => r.kind === 'role').map(r => (r.title || '').trim()).filter(Boolean))]
  const roles = mineRoles.some(r => r.startsWith('自分')) ? mineRoles : [...mineRoles, SELF]
  const rocks = row.rocks || []
  const prevRocks = (prev?.rocks || []).map((x, i) => ({ ...x, i })).filter(x => (x.text || '').trim())
  const add = (role, text) => patch({ rocks: [...rocks, { role, text, done: false }] })
  const del = i => patch({ rocks: rocks.filter((_, j) => j !== i) })
  return html`<div class="wr-b">
    ${prevRocks.length ? html`<div class="wr-prev"><small class="muted">先週（${fmtDate(prev.week_start, false)}〜）に決めた大きな石　${prevRocks.filter(x => x.done).length}/${prevRocks.length} できた</small>
      <ul class="wr-list">${prevRocks.map(x => html`<li><label class="check"><input type="checkbox" checked=${!!x.done} onChange=${e => setRock(prev, x.i, { done: e.target.checked })} /> ${x.text}</label><small class="muted">${x.role}</small></li>`)}</ul></div>` : null}
    ${!mineRoles.length ? html`<p class="hint">役割は「価値観ワーク → ⑥ 役割と目標」で決めると、ここに並びます。<button class="link small" onClick=${() => go('vision', 'values')}>役割を決める →</button></p>` : null}
    <div class="wr-roles">${roles.map(role => {
      const mine = rocks.map((x, i) => ({ ...x, i })).filter(x => x.role === role)
      return html`<div class="wr-role"><b>${role}</b>
        ${mine.map(x => html`<div class="wr-rock"><label class="check"><input type="checkbox" checked=${!!x.done} onChange=${e => setRock(row, x.i, { done: e.target.checked })} /> ${x.text}</label><button class="icon-btn sm" aria-label="消す" onClick=${() => del(x.i)}>✕</button></div>`)}
        ${mine.length < 3 ? html`<${QuickAdd} placeholder="次の1週間の大きな石" onAdd=${t => add(role, t)} />` : null}
      </div>`
    })}</div></div>`
}

// 役割ごとの大きな石の達成（この8週）
function RoleChart({ st }) {
  const list = Object.entries(st.byRole).sort((a, b) => b[1].n - a[1].n)
  if (!list.length) return null
  return html`<${Card} title="役割ごとの大きな石（この8週）" sub="石を決めていない役割・できなかった役割に、時間の偏りが表れます">
    <ul class="wr-bars">${list.map(([role, v]) => html`<li><span>${role}</span><div class="wr-bar"><i style=${{ width: `${(v.done / v.n) * 100}%` }}></i></div><b>${v.done}/${v.n}</b></li>`)}</ul>
  <//>`
}

function History({ rows, thisW }) {
  const past = [...rows].filter(r => r.week_start < thisW).sort((a, b) => (a.week_start < b.week_start ? 1 : -1)).slice(0, 12)
  if (!past.length) return null
  return html`<${Card} title="これまでのレビュー" sub="新しい順に12週まで">
    <ul class="wr-hist">${past.map(r => {
      const rk = (r.rocks || []).filter(x => (x.text || '').trim())
      return html`<li class=${!r.done_at && 'dim'}>
        <b>${fmtDate(r.week_start, false)}〜</b>
        <span class="muted small">${r.done_at ? `済み` : '途中'}${rk.length ? `・石 ${rk.filter(x => x.done).length}/${rk.length}` : ''}</span>
        ${r.score ? html`<${Stars} value=${r.score} size="12px" />` : null}
        ${r.notes?.good ? html`<span class="wr-h-n">${r.notes.good}</span>` : null}
      </li>`
    })}</ul>
  <//>`
}
