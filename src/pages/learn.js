// 学び：資格・語学・読書を「年月 × テーマ」で計画するロードマップ（Excel の月次シートの置き換え）と、LifeLog の毎日の記録の振り返り
import { html, useState, useMemo, useEffect, useRef, cls, fmtDate, keyToDate, todayKey, dayKey, round, WD, untilText, clamp } from '../lib.js'
import { useStore, api, reloadLifelog, useLifelog } from '../store.js'
import { Tabs, PageHead, Empty, Pill, FormModal, useLocal, go, Stat, Card } from '../ui.js'
import { Icon } from '../icons.js'
import { LineChart, Meter } from '../charts.js'
import { useLogSummary, useLearnWeek } from '../derived.js'
import { learnEvidence } from '../analysis.js'
import { KINDS, STATUS, SUBJECT_COLORS, PRESET_SUBJECTS, PRESET_KEYWORDS, monthOf, thisMonth, addMonths, monthRange, ymText, parseYm, toYm, sortEntries, md, passText, examGroups, learnRollup, guessSubject, mapKey, dailyDone, spKey } from '../learn.js'
import { ImportModal } from './learn-import.js'
import { GartnerTab } from './learn-gartner.js'
import { ExamModal } from './learn-exam.js'
import { StudyplusTab } from './learn-studyplus.js'
import { useStudyplus } from '../studyplus.js'
import { llColumn } from '../links.js'
import { Books } from './library.js'
import { UdemyTab, CourseTab, MediaTab } from './learn-shelf.js'
import { LearnStockTab } from './learn-stock.js'
import { cellView, itemsAt, visibleItems, monthDays, dayCls, DayHead, MonthNav, PlaceModal, LogModal } from './daily-matrix.js'

const TABS = [['map', 'ロードマップ'], ['books', '本棚'], ['udemy', 'Udemy'], ['courses', '講座・サロン'], ['gartner', 'Gartner'], ['media', '番組'], ['daily', '毎日の記録'], ['studyplus', 'Studyplus'], ['stock', 'LearnStock'], ['scores', 'スコア・資格'], ['subjects', 'テーマと連携']]
const NOMAP = {}

export function Learn({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('learn.tab', 'map')
  const t = TABS.some(x => x[0] === sub) ? sub : tab
  useLifelog()
  const sum = useLogSummary(s)
  const subjects = useMemo(() => s.ld_learn_subjects.filter(x => !x.archived), [s.ld_learn_subjects])
  const map = s.profile.settings?.learnMap || NOMAP
  const sp = useStudyplus()
  const roll = useMemo(() => learnRollup(s.lifelog, sum, subjects, map, sp.daily, s.ld_learn_logs), [s.lifelog, sum, subjects, map, sp.daily, s.ld_learn_logs])
  const [edit, setEdit] = useState(null) // { type: 'entry' | 'memo' | 'subject', value }
  const [imp, setImp] = useState(false)
  const ctx = { s, subjects, roll, sum, map, sp, setEdit, setImp }
  return html`<div class="page">
    <${PageHead} title="学び" sub="資格・語学・読書を月ごとに計画し（ロードマップ）、LifeLog の毎日の記録と並べて振り返る"
      right=${html`<button class="btn ghost small" onClick=${() => setImp(true)}>Excel・CSV から取り込む</button><button class="icon-btn" onClick=${reloadLifelog} title="LifeLog から読み直す"><${Icon} name="refresh" /></button>`} />
    <${Tabs} tabs=${TABS} value=${t} onChange=${k => { setTab(k); if (sub) go('learn') }} />
    ${t === 'map' && html`<${Roadmap} ...${ctx} />`}
    ${t === 'books' && html`<${Books} s=${s} />`}
    ${t === 'udemy' && html`<${UdemyTab} s=${s} />`}
    ${t === 'courses' && html`<${CourseTab} s=${s} />`}
    ${t === 'gartner' && html`<${GartnerTab} s=${s} />`}
    ${t === 'media' && html`<${MediaTab} s=${s} />`}
    ${t === 'daily' && html`<${Daily} ...${ctx} />`}
    ${t === 'studyplus' && html`<${StudyplusTab} ...${ctx} />`}
    ${t === 'stock' && html`<${LearnStockTab} />`}
    ${t === 'scores' && html`<${Scores} ...${ctx} />`}
    ${t === 'subjects' && html`<${Subjects} ...${ctx} />`}
    ${edit?.type === 'entry' && html`<${EntryModal} value=${edit.value} s=${s} subjects=${subjects} onClose=${() => setEdit(null)} />`}
    ${edit?.type === 'exam' && html`<${ExamModal} s=${s} subjects=${subjects} preset=${edit.value || {}} onClose=${() => setEdit(null)} />`}
    ${edit?.type === 'memo' && html`<${MemoModal} value=${edit.value} subjects=${subjects} onClose=${() => setEdit(null)} />`}
    ${edit?.type === 'subject' && html`<${SubjectModal} value=${edit.value} s=${s} onClose=${() => setEdit(null)} />`}
    ${imp && html`<${ImportModal} s=${s} onClose=${() => setImp(false)} />`}
  </div>`
}

/* ================= ロードマップ（年月 × テーマ） ================= */
function Roadmap({ s, subjects, roll, setEdit, setImp }) {
  const narrow = matchMedia('(max-width: 700px)').matches
  const [view, setView] = useLocal('learn.view', narrow ? 'list' : 'table')
  const [span, setSpan] = useLocal('learn.span', 'near')
  const [overlay, setOverlay] = useLocal('learn.overlay', true)
  const [showMemo, setShowMemo] = useLocal('learn.memo', true)
  const cur = thisMonth(), Y = +cur.slice(0, 4)
  const entries = s.ld_learn_entries, memos = s.ld_learn_memos
  const years = useMemo(() => [...new Set([...entries.map(e => e.month.slice(0, 4)), ...memos.map(m => m.start_month.slice(0, 4)), String(Y)])].sort().reverse(), [entries, memos])
  const months = useMemo(() => {
    if (span === 'near') return monthRange(`${Y - 1}-01-01`, `${Y + 1}-12-01`)
    if (span !== 'all') return monthRange(`${span}-01-01`, `${span}-12-01`)
    const ks = [...entries.map(e => e.month), ...memos.map(m => m.start_month), ...memos.map(m => m.end_month).filter(Boolean), `${Y}-01-01`, `${Y}-12-01`].sort()
    return monthRange(ks[0], ks[ks.length - 1])
  }, [entries, memos, span])
  const cells = useMemo(() => { const m = {}; for (const e of sortEntries(entries)) (m[`${e.month}|${e.subject_id}`] ||= []).push(e); return m }, [entries])
  const wrap = useRef(null)
  useEffect(() => {
    const w = wrap.current, el = w?.querySelector('.now')
    if (!el) return
    if (view === 'table') w.scrollTop += el.getBoundingClientRect().top - w.getBoundingClientRect().top - 90
    else if (el.getBoundingClientRect().top > innerHeight * 0.7) scrollTo({ top: scrollY + el.getBoundingClientRect().top - 70 })
  }, [view, span, s.ld_learn_subjects.length > 0])

  if (!s.ld_learn_subjects.length) return html`<${Empty} icon="🎓" title="学びのロードマップ"
    text="縦に年月、横にテーマ（資格・TOEIC・語学・仕事・物理・数学…）を並べて、受験・読む本・やることを月ごとに置いていきます。LifeLog の毎日の記録も、テーマごとに月の実績として重ねて見られます。"
    action=${html`<div class="row-c"><button class="btn" onClick=${() => addPresets(s)}>Excel と同じ列で始める</button><button class="btn soft" onClick=${() => setImp(true)}>Excel・CSV から取り込む</button><button class="btn ghost" onClick=${() => setEdit({ type: 'subject', value: {} })}>テーマを1つ追加</button></div>`} />`

  const bd = s.profile.birthday
  const ageMark = m => (bd && +bd.slice(5, 7) === +m.slice(5, 7) ? `${+m.slice(0, 4) - +bd.slice(0, 4)}歳` : '')
  const color = id => subjects.find(x => x.id === id)?.color || 'var(--s7)'
  const ov = (m, sb) => overlay && roll && roll.from && roll.mapped.has(sb.id) && m >= roll.from && m <= cur
  const addEntry = (m, sid) => setEdit({ type: 'entry', value: { subject_id: sid || subjects[0]?.id, month: m, kind: 'plan', status: m < cur ? 'done' : 'planned' } })
  const addMemo = m => setEdit({ type: 'memo', value: { start_month: m || cur } })
  const editE = e => setEdit({ type: 'entry', value: e })
  const editM = x => setEdit({ type: 'memo', value: x })
  const memoAt = m => memos.filter(x => x.start_month <= m && (x.end_month || x.start_month) >= m)

  return html`
    <${Summary} s=${s} subjects=${subjects} roll=${roll} editE=${editE} />
    <div class="toolbar">
      <${Tabs} small tabs=${[['table', '表'], ['list', 'リスト']]} value=${view} onChange=${setView} />
      <select class="sel-s" value=${span} onChange=${e => setSpan(e.target.value)} aria-label="期間">
        <option value="near" selected=${span === 'near'}>去年〜来年</option><option value="all" selected=${span === 'all'}>全期間</option>
        ${years.map(y => html`<option value=${y} selected=${span === y}>${y}年</option>`)}
      </select>
      <label class="check"><input type="checkbox" checked=${overlay} onChange=${e => setOverlay(e.target.checked)} /> LifeLog の実績</label>
      ${view === 'table' && html`<label class="check"><input type="checkbox" checked=${showMemo} onChange=${e => setShowMemo(e.target.checked)} /> 方針メモ</label>`}
      <span style="flex:1"></span>
      <button class="btn ghost small" onClick=${() => addMemo(cur)}>方針メモ</button>
      <button class="btn small" disabled=${!subjects.length} onClick=${() => addEntry(cur)}><${Icon} name="plus" size="14" /> 追加</button>
    </div>
    ${!subjects.length && html`<p class="hint">表示するテーマがありません（すべて「使わない」になっています）。<button class="link" onClick=${() => go('learn', 'subjects')}>テーマと連携</button>で戻せます。</p>`}
    ${view === 'table' ? html`
    <div class="tl-wrap lr-wrap card" ref=${wrap}><table class="tl lr">
      <thead><tr><th class="sticky">年月</th>
        ${subjects.map(sb => html`<th class="lr-s" style=${{ '--c': sb.color }}><button class="lr-sh" onClick=${() => setEdit({ type: 'subject', value: sb })} title="テーマを編集"><i class="sw" style=${{ background: sb.color }}></i>${sb.name}</button></th>`)}
        ${showMemo && html`<th class="lr-mh">方針メモ</th>`}</tr></thead>
      <tbody>${months.map((m, i) => html`<tr class=${cls(m === cur && 'now', m.slice(5, 7) === '01' && i > 0 && 'ny', m < cur && 'past')}>
        <td class="sticky lr-ym">${(m.slice(5, 7) === '01' || i === 0) ? html`<b>${m.slice(0, 4)}</b>` : html`<span class="lr-y">${m.slice(0, 4)}</span>`}<span class="lr-mo">${+m.slice(5, 7)}月</span>${ageMark(m) && html`<small>${ageMark(m)}</small>`}</td>
        ${subjects.map(sb => { const list = cells[`${m}|${sb.id}`] || []; return html`<td class="lr-c">
          <div class="lr-cell">${list.map(e => html`<${Chip} e=${e} s=${s} onClick=${() => editE(e)} />`)}
            ${ov(m, sb) && html`<${Roll} c=${roll.byMonth[m]?.[sb.id]} sb=${sb} />`}</div>
          <button class="evadd lr-add" onClick=${() => addEntry(m, sb.id)} aria-label=${`${ymText(m)}の${sb.name}に追加`}>＋</button></td>` })}
        ${showMemo && html`<td class="lr-c lr-mc">${memoAt(m).map(x => (x.start_month === m || i === 0)
          ? html`<${MemoBox} x=${x} c=${color(x.subject_id)} onClick=${() => editM(x)} />`
          : html`<button class="lr-cont" style=${{ '--c': color(x.subject_id) }} title=${x.body} onClick=${() => editM(x)}>${x.title || x.body.split('\n')[0]}</button>`)}
          <button class="evadd lr-add" onClick=${() => addMemo(m)} aria-label=${`${ymText(m)}から方針メモ`}>＋</button></td>`}
      </tr>`)}</tbody>
    </table></div>` : html`
    <div class="lr-list" ref=${wrap}>${months.filter(m => m === cur || subjects.some(sb => cells[`${m}|${sb.id}`] || (ov(m, sb) && roll.byMonth[m]?.[sb.id])) || memos.some(x => x.start_month === m)).map(m => html`
      <div class=${cls('card lr-m', m === cur && 'now')}>
        <div class="lr-mt"><b>${ymText(m)}</b>${ageMark(m) && html`<small class="muted">${ageMark(m)}</small>`}${m === cur && html`<${Pill}>今月<//>`}<span style="flex:1"></span>
          <button class="icon-btn" onClick=${() => addEntry(m)} aria-label=${`${ymText(m)}に追加`}><${Icon} name="plus" size="16" /></button></div>
        ${memos.filter(x => x.start_month === m).map(x => html`<${MemoBox} x=${x} c=${color(x.subject_id)} onClick=${() => editM(x)} />`)}
        ${subjects.map(sb => { const list = cells[`${m}|${sb.id}`] || []; const o = ov(m, sb) && roll.byMonth[m]?.[sb.id]; if (!list.length && !o) return null; return html`<div class="lr-sg">
          <span class="lr-sn"><i class="dot" style=${{ background: sb.color }}></i>${sb.name}</span>
          <div class="lr-cell">${list.map(e => html`<${Chip} e=${e} s=${s} onClick=${() => editE(e)} />`)}${o && html`<${Roll} c=${o} sb=${sb} />`}</div></div>` })}
        ${!subjects.some(sb => cells[`${m}|${sb.id}`]) && !memos.some(x => x.start_month === m) && html`<p class="muted small">まだ予定がありません</p>`}
      </div>`)}</div>`}
    <p class="hint">マスの色：<span class="le imp">重要</span> <span class="le s-planned">予定</span> <span class="le">済み</span> <span class="le s-skipped">見送り</span>　🎯 受験・📖 本・🏁 結果・💬 メモ。○日・h は LifeLog で記録した日数・時間（テーマの月の目標と比べた棒）</p>`
}

function addPresets(s) {
  const have = new Set(s.ld_learn_subjects.map(x => x.name))
  const base = s.ld_learn_subjects.reduce((m, x) => Math.max(m, x.position || 0), 0)
  api.addMany('ld_learn_subjects', PRESET_SUBJECTS.filter(n => !have.has(n)).map((name, i) => ({ name, color: SUBJECT_COLORS[i % SUBJECT_COLORS.length], keywords: PRESET_KEYWORDS[name] || [], archived: false, note: '', position: base + i + 1 })))
}

function Summary({ s, subjects, roll, editE }) {
  const learn = useLearnWeek(s)
  const cur = thisMonth(), y = cur.slice(0, 4)
  const es = s.ld_learn_entries
  const now = es.filter(e => e.month === cur)
  const next = sortEntries(es.filter(e => e.kind === 'exam' && e.status === 'planned' && (e.day ? e.day >= todayKey() : e.month >= cur)))[0]
  const yearEx = es.filter(e => e.kind === 'exam' && e.status === 'done' && e.month.startsWith(y))
  const mc = roll?.byMonth[cur] || {}
  const days = new Set(Object.values(mc).flatMap(c => [...c.set])).size
  const mins = Object.values(mc).reduce((t, c) => t + c.mins, 0)
  return html`<div class="stats">
    <${Stat} label="今月の予定" value=${`${now.length}件`} sub=${`済み ${now.filter(e => e.status === 'done').length}・重要 ${now.filter(e => e.important).length}`} />
    <${Stat} label="次の試験" value=${next ? next.title : '—'} sub=${next ? `${fmtDate(next.day || next.month)}・${untilText(next.day || next.month)}` : '予定はまだありません'} onClick=${next ? () => editE(next) : null} />
    <${Stat} label=${`${y}年の受験`} value=${`${yearEx.length}回`} sub=${`合格 ${yearEx.filter(e => e.passed).length}・スコア ${yearEx.filter(e => e.score != null).map(e => e.score).join('→') || '—'}`} />
    <${Stat} label="今月 学んだ日（LifeLog・Studyplus）" value=${roll ? `${days}日` : '—'} sub=${roll ? `テーマにつながった時間 ${round(mins / 60, 1)}h` : subjects.length ? '読み込み中…' : ''} onClick=${() => go('learn', 'daily')} />
    <${Stat} label="自己投資の時間（直近4週）" value=${learn?.days ? `${round(learn.h, 1)}h/週` : learn ? '—' : '…'} sub=${learn?.days ? `${[learn.spOn && `Studyplus ${round(learn.sp, 1)}h`, learn.ll >= 0.05 && `LifeLog ${round(learn.ll, 1)}h`].filter(Boolean).join('＋')}${learn.overlap >= 0.05 ? `・重なり ${round(learn.overlap, 1)}h を除く` : ''}` : learn ? '記録なし' : '読み込み中…'} title=${learn?.days ? `${learnEvidence(learn)}。移動中・休憩中・運動中の「ながら学習」も入ります。ホームとリスク・ライフDD の「自己投資」もこの数字です` : ''} />
  </div>`
}

function Chip({ e, s, onClick }) {
  const book = e.list_item_id && s.ld_list_items.find(b => b.id === e.list_item_id)
  const goal = e.goal_id && s.ld_goals.find(g => g.id === e.goal_id)
  const tip = [e.title, e.detail, e.day && fmtDate(e.day), STATUS[e.status], e.score != null && `スコア ${e.score}`, passText(e.passed), book && `本：${book.title}`, goal && `目標：${goal.title}`, e.note].filter(Boolean).join('\n')
  return html`<button type="button" class=${cls('le', 'k-' + e.kind, 's-' + e.status, e.important && 'imp')} onClick=${onClick} title=${tip}>
    ${KINDS[e.kind]?.icon && html`<span class="le-i">${KINDS[e.kind].icon}</span>`}${e.day && html`<span class="d">${md(e.day)}</span>`}<span class="le-t">${e.title}</span>${e.detail && e.kind === 'exam' && html`<span class="d">${e.detail}</span>`}${e.score != null && html`<b class="sc">${e.score}</b>`}${e.passed != null && html`<em class=${e.passed ? 'ok' : 'ng'}>${passText(e.passed)}</em>`}${book?.status === 'done' && html`<em class="ok">読了</em>`}${goal && html`<span class="d" title=${`目標：${goal.title}`}>🚩</span>`}
  </button>`
}
const MemoBox = ({ x, c, onClick }) => html`<button type="button" class=${cls('lr-memo', x.important && 'imp')} style=${{ '--c': c }} onClick=${onClick} title=${x.body}>
  ${x.title && html`<b>${x.title}</b>`}<span>${x.body}</span>${x.end_month && html`<small>〜${ymText(x.end_month)}</small>`}</button>`

function Roll({ c, sb }) {
  const d = c?.days || 0, h = (c?.mins || 0) / 60, tg = sb.target_days, th = Number(sb.target_hours) || null
  const v = tg ? d / tg : th ? h / th : null
  return html`<div class="lr-roll" title=${`LifeLog・Studyplus の記録：${d}日${h ? `・${round(h, 1)}時間` : ''}${c?.spMins ? `（うち Studyplus ${round(c.spMins / 60, 1)}時間）` : ''}${c?.manMins ? `（うち手入力 ${round(c.manMins / 60, 1)}時間）` : ''}${tg ? `（月の目標 ${tg}日）` : ''}${th ? `（月の目標 ${th}時間）` : ''}`}>
    <span>○${d}${tg ? `/${tg}` : ''}日${h || th ? `・${round(h, 1)}${th && !tg ? `/${th}` : ''}h` : ''}</span>
    ${v != null && html`<${Meter} value=${v} max=${1} thin color=${v >= 1 ? 'var(--good)' : sb.color} />`}
  </div>`
}

/* ================= 毎日の記録（LifeLog のデイリー＋Studyplus＋手入力） ================= */
const NOPLACE = {}
function Daily({ s, subjects, roll, sum, sp }) {
  const ll = s.lifelog
  const [m, setM] = useState(thisMonth())
  const [all, setAll] = useLocal('learn.dailyAll', false)
  const [log, setLog] = useState(null) // 手入力：開く日
  const [place, setPlace] = useState(false)
  const places = s.profile.settings?.llPlace || NOPLACE
  const llOk = ll && !ll.error
  const items = llOk ? itemsAt(ll, places, 'learn') : []
  const ym = m.slice(0, 7)
  // Studyplus：この月の テーマ → 日 → 分、と 日 → 合計・教材
  const spDay = {}, spAll = {}
  for (const r of sp?.daily || []) {
    if (!r.date.startsWith(ym) || !(r.duration_sec > 0 || r.records > 0)) continue
    const mins = r.duration_sec / 60
    const a = (spAll[r.date] ||= { mins: 0, mats: {} }); a.mins += mins; const nm = r.material_title || '（教材なし）'; a.mats[nm] = (a.mats[nm] || 0) + mins
    const sid = roll?.spSub[spKey(r)]; if (!sid) continue
    const x = (spDay[sid] ||= {}); x[r.date] = (x[r.date] || 0) + mins
  }
  // 手入力：日 → 記録
  const man = {}
  for (const r of s.ld_learn_logs || []) if (r.day.startsWith(ym)) (man[r.day] ||= []).push(r)
  const groups = []
  for (const sb of subjects) {
    const its = items.filter(i => roll?.itemSub[i.id] === sb.id), acts = llOk ? ll.actions.filter(a => roll?.actSub[a.id] === sb.id) : []
    if (its.length || acts.length || spDay[sb.id]) groups.push({ key: sb.id, name: sb.name, color: sb.color, items: its, acts, sp: spDay[sb.id], sb })
  }
  const unmapped = items.filter(i => !roll?.itemSub[i.id])
  if ((all || !groups.length) && unmapped.length) groups.push({ key: 'none', name: subjects.length ? 'テーマなし' : 'デイリーの項目', color: 'var(--muted2)', items: unmapped, acts: [] })
  const days = monthDays(m)
  const today = todayKey()
  const vals = sum?.vals || {}
  const minsOf = (g, d) => g.acts.reduce((t, a) => t + (sum?.byDay[d]?.[a.id] || 0), 0)
  const ncol = g => g.items.length + (g.acts.length ? 1 : 0) + (g.sp ? 1 : 0)
  const spTot = g => Object.values(g.sp || {}).reduce((a, b) => a + b, 0)
  const spMonth = Object.values(spAll).reduce((t, x) => t + x.mins, 0)
  const manMins = d => (man[d] || []).reduce((t, r) => t + (Number(r.minutes) || 0), 0)
  const manMonth = days.reduce((t, d) => t + manMins(d), 0)
  const sbName = id => subjects.find(x => x.id === id)?.name || 'テーマなし'
  const mc = roll?.byMonth[m] || {}
  const first = llOk ? ll.dailyValues[0]?.day : null
  const hidden = llOk ? visibleItems(ll).length - items.length : 0
  return html`
    <div class="toolbar">
      <${MonthNav} m=${m} setM=${setM} />
      ${subjects.length > 0 && html`<label class="check"><input type="checkbox" checked=${all} onChange=${e => setAll(e.target.checked)} /> テーマにつながっていない項目も表示</label>`}
      <span style="flex:1"></span>
      ${llOk && html`<button class="btn ghost small" onClick=${() => setPlace(true)} title="食事は日記、ウォーキングは健康…のように、LifeLog の項目を出す場所を決める">項目の置き場所${hidden ? `（ほかへ ${hidden}）` : ''}</button>`}
      <button class="btn small" onClick=${() => setLog(today)}>＋ 記録する</button>
    </div>
    ${!ll ? html`<div class="loading">LifeLog を読み込み中…</div>` : ll.error ? html`<div class="card errbox"><b>LifeLog のデータを読めませんでした</b><p>${ll.error}</p></div>` : null}
    ${subjects.length > 0 && html`<div class="dm-sum">${subjects.filter(sb => roll?.mapped.has(sb.id)).map(sb => { const c = mc[sb.id]; return html`<div class="dm-s"><span><i class="dot" style=${{ background: sb.color }}></i>${sb.name}</span><${Roll} c=${c} sb=${sb} /></div>` })}
      ${!roll?.mapped.size && html`<p class="hint">まだ LifeLog の項目がどのテーマにもつながっていません。<button class="link" onClick=${() => go('learn', 'subjects')}>テーマと連携</button>でキーワードか対応づけを設定してください。</p>`}</div>`}
    <div class="tl-wrap card dm-wrap"><table class="tl dm">
      <thead><tr><th class="sticky dm-d" rowspan="2">日付</th>${groups.map(g => html`<th class="dm-g" colspan=${ncol(g)} style=${{ '--c': g.color }}>${g.name}</th>`)}
        <th class="dm-g" colspan="2" style=${{ '--c': 'var(--s3)' }}>📗 Studyplus</th><th class="dm-g" rowspan="2" style=${{ '--c': 'var(--accent)' }} title="ここで直接入れた記録（マスを押すと入力）">✍ 手入力</th></tr>
        <tr>${groups.map(g => [...g.items.map(i => html`<th class="dm-i" title=${i.name}>${i.icon} ${i.name}</th>`), g.acts.length ? html`<th class="dm-i" title=${'LifeLog の時間：' + g.acts.map(a => a.name).join('・')}>⏱ 時間</th>` : null,
          g.sp ? html`<th class="dm-i" title="この テーマにつないだ教材の Studyplus の時間（分）">📗 分</th>` : null])}
          <th class="dm-i" title="Studyplus に記録した時間の合計（全教材）">合計</th><th class="dm-i dm-mat">教材</th></tr></thead>
      <tbody>${days.map(d => { const a = spAll[d], mn = man[d]; return html`<tr class=${dayCls(d, today)}>
        <${DayHead} d=${d} />
        ${groups.map(g => [...g.items.map(i => { const v = vals[i.id]?.[d]; const x = cellView(i, v); return html`<td class=${cls('dm-v', x.c)} title=${v != null && x.c === 'tx' ? v : null}>${x.t}</td>` }),
          g.acts.length ? (mm => html`<td class="dm-v num">${mm >= 1 ? round(mm / 60, 1) : ''}</td>`)(minsOf(g, d)) : null,
          g.sp ? html`<td class="dm-v num sp">${g.sp[d] ? `${Math.round(g.sp[d])}分` : ''}</td>` : null])}
        <td class="dm-v num sp">${a ? `${Math.round(a.mins)}分` : ''}</td>
        <td class="dm-v tx dm-mat" title=${a ? Object.entries(a.mats).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${Math.round(v)}分`).join('\n') : null}>${a ? Object.entries(a.mats).sort((x, y) => y[1] - x[1]).map(([k]) => k).join('・') : ''}</td>
        <td class=${cls('dm-v dm-man', mn && 'has')} onClick=${() => d <= today && setLog(d)} title=${mn ? mn.map(r => `${sbName(r.subject_id)}${r.minutes ? ` ${r.minutes}分` : ''}${r.title ? `：${r.title}` : ''}`).join('\n') : d <= today ? 'この日の学びを入力' : null}>
          ${mn ? html`${manMins(d) ? `${Math.round(manMins(d))}分 ` : ''}<small>${mn.map(r => r.title || sbName(r.subject_id)).join('・')}</small>` : d <= today ? html`<span class="dm-plus">＋</span>` : ''}</td>
      </tr>` })}</tbody>
      <tfoot><tr><td class="sticky dm-d">計</td>${groups.map(g => [...g.items.map(i => html`<td class="dm-v num">${days.filter(d => dailyDone(i, vals[i.id]?.[d])).length || ''}</td>`),
        g.acts.length ? html`<td class="dm-v num">${round(days.reduce((t, d) => t + minsOf(g, d), 0) / 60, 1) || ''}</td>` : null,
        g.sp ? html`<td class="dm-v num">${round(spTot(g) / 60, 1)}h</td>` : null])}
        <td class="dm-v num">${spMonth ? `${round(spMonth / 60, 1)}h` : ''}</td><td class="dm-v">${Object.keys(spAll).length ? `${Object.keys(spAll).length}日` : ''}</td>
        <td class="dm-v num">${manMonth ? `${round(manMonth / 60, 1)}h` : Object.keys(man).length ? `${Object.keys(man).length}日` : ''}</td></tr></tfoot>
    </table></div>
    <p class="hint">○＝やった・－＝休み・数字や文字は LifeLog に入れた値。📗 は Studyplus の時間（テーマ別の列は教材をテーマにつないだもの、右の「合計」は全教材）。✍ はここで直接入れた記録で、マスを押すと入力・修正できます。食事は日記、ウォーキングや筋トレは健康に出しています（「項目の置き場所」で変えられます）。下の「計」はその月にやった日数（時間は合計）。${first ? `LifeLog のデイリーは ${fmtDate(first)} から読み込んでいます（約13か月分）。` : ''}</p>
    ${log && html`<${LogModal} day=${log} s=${s} subjects=${subjects} onClose=${() => setLog(null)} />`}
    ${place && html`<${PlaceModal} ll=${ll} places=${places} onClose=${() => setPlace(false)} />`}`
}

/* ================= スコア・資格 ================= */
function Scores({ s, setEdit }) {
  const groups = useMemo(() => examGroups(s.ld_learn_entries, s.ld_learn_subjects), [s.ld_learn_entries, s.ld_learn_subjects])
  const scored = groups.filter(g => g.scored.length)
  const [sel, setSel] = useLocal('learn.scoreSel', null)
  const on = g => (sel?.length ? sel.includes(g.name) : g === scored[0])
  const toggle = g => { const now = scored.filter(on).map(x => x.name); setSel(now.includes(g.name) ? now.filter(n => n !== g.name) : [...now, g.name]) }
  const shown = scored.filter(on)
  const series = shown.map((g, i) => ({ name: g.name, color: `var(--s${(scored.indexOf(g) % 8) + 1})`, dots: true, points: g.scored.map(e => ({ x: keyToDate(e.day || e.month).getTime(), y: Number(e.score), e })) }))
  const ys = series.flatMap(x => x.points.map(p => p.y))
  const certs = groups.filter(g => g.passed.length)
  const upcoming = sortEntries(s.ld_learn_entries.filter(e => e.kind === 'exam' && e.status === 'planned' && (e.day ? e.day >= todayKey() : e.month >= thisMonth())))
  const edit = e => setEdit({ type: 'entry', value: e })
  const record = (preset = {}) => setEdit({ type: 'exam', value: preset })
  if (!groups.length) return html`<${Empty} icon="🎯" title="受験の記録がまだありません" text="過去に受けた試験・取った資格を、受験日・点数・合否といっしょに記録できます。日付がわからなければ月だけでも大丈夫です。記録はロードマップの「受験・試験」にも出ます。"
    action=${html`<button class="btn" onClick=${() => record()}><${Icon} name="plus" size="15" /> 受験・資格を記録</button>`} />`
  return html`
    <div class="toolbar"><span class="muted small">過去の受験もここから記録できます（日がわからなければ月だけでも）</span><span style="flex:1"></span>
      <button class="btn small" onClick=${() => record()}><${Icon} name="plus" size="14" /> 受験・資格を記録</button></div>
    <div class="grid g-2-1">
      <${Card} title="スコアの推移" sub=${shown.length ? `${shown.map(g => `${g.name} 最高 ${g.best}`).join('・')}` : 'スコアのある試験がありません'}>
        ${scored.length > 1 && html`<div class="chips" style="margin-bottom:8px">${scored.map(g => html`<button class=${cls('chip', on(g) && 'on')} onClick=${() => toggle(g)}>${g.name}（${g.scored.length}）</button>`)}</div>`}
        ${shown.length ? html`<${LineChart} height=${240} series=${series} yZero=${false} minY=${Math.min(...ys) - 20} maxY=${Math.max(...ys) + 20}
          xFmt=${v => { const d = new Date(v); return `${d.getFullYear() % 100}/${d.getMonth() + 1}` }} yFmt=${v => Math.round(v)}
          tipFmt=${x => html`<b>${fmtDate(dayKey(new Date(x)))}</b>${series.map(sr => sr.points.filter(p => p.x === x).map(p => html`<div><i class="ln" style=${{ background: sr.color }}></i>${sr.name} ${p.y}${p.e.detail ? `（${p.e.detail}）` : ''}</div>`))}`} />` : html`<div class="empty-chart">スコアを入れると折れ線で出ます</div>`}
      <//>
      <div class="stack">
        <${Card} title="取得した資格・合格">
          ${certs.length ? html`<ul class="mini-list cert">${certs.map(g => html`<li onClick=${() => edit(g.passed[g.passed.length - 1])}><span class="dot" style=${{ background: g.subject?.color || 'var(--good)' }}></span><b>${g.name}</b><small class="muted">${fmtDate(g.passed[g.passed.length - 1].day || g.passed[g.passed.length - 1].month)}</small></li>`)}</ul>` : html`<p class="muted small">合否を「合格」にした試験がここに並びます</p>`}
        <//>
        <${Card} title="これからの試験">
          ${upcoming.length ? html`<ul class="mini-list cert">${upcoming.slice(0, 8).map(e => html`<li onClick=${() => edit(e)}><span class="dot" style=${{ background: s.ld_learn_subjects.find(x => x.id === e.subject_id)?.color }}></span><b>${e.title}</b><small class="muted">${fmtDate(e.day || e.month)}・${untilText(e.day || e.month)}</small></li>`)}</ul>` : html`<p class="muted small">予定の試験はありません</p>`}
        <//>
      </div>
    </div>
    <${Card} title="試験・資格の一覧" sub="受験の記録（種類が「受験・試験」）を試験名ごとにまとめています" pad=${false}>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>試験・資格</th><th>テーマ</th><th class="num">受験</th><th class="num">最高</th><th>最新のスコア</th><th>結果</th><th>次の予定</th></tr></thead>
        <tbody>${groups.map(g => { const lastE = g.list[g.list.length - 1]; const res = g.passed.length ? true : g.list.some(e => e.passed === false) ? false : null; return html`<tr class="click" onClick=${() => edit(g.last || lastE)}>
          <td><button class="icon-btn ex-add" onClick=${e => { e.stopPropagation(); record({ title: g.name, subject_id: g.subject?.id }) }} title=${`${g.name} の別の回を記録`} aria-label=${`${g.name} の別の回を記録`}><${Icon} name="plus" size="14" /></button><b>${g.name}</b></td><td>${g.subject && html`<span class="dot" style=${{ background: g.subject.color }}></span>${g.subject.name}`}</td>
          <td class="num">${g.taken.length}回</td><td class="num b">${g.best ?? '—'}</td>
          <td>${g.last ? `${fmtDate(g.last.day || g.last.month)}　${g.last.score}` : '—'}</td>
          <td>${res === true ? html`<${Pill} color="var(--good)">合格<//>` : res === false ? html`<${Pill} color="var(--critical)">不合格<//>` : '—'}</td>
          <td>${g.next ? `${fmtDate(g.next.day || g.next.month)}（${untilText(g.next.day || g.next.month)}）` : ''}</td></tr>` })}</tbody>
      </table></div>
    <//>`
}

/* ================= テーマと LifeLog の対応づけ ================= */
// LifeLog のタスクボード「🔍学ぶもの・調べるもの」（つなぎ 4）：読むだけ。テーマのキーワードに合えば、そのテーマを添える
function LifelogLearn({ ll, subjects }) {
  const items = llColumn(ll, 'learn').filter(i => !i.done)
  if (!items.length) return null
  const name = id => subjects.find(x => x.id === id)
  return html`<${Card} title="LifeLog の「学ぶもの・調べるもの」" sub="LifeLog のタスクボードにある、これから学びたいこと・調べたいことです（LifeLog 側は変えません）。テーマのキーワードに合うものは、そのテーマを添えています">
    <div class="tags">${items.map(i => { const sb = name(guessSubject(i.content, subjects)); return html`<span class="ll-learn">${i.content}${sb && html` <${Pill} color=${sb.color}>${sb.name}<//>`}</span>` })}</div>
  <//>`
}

function Subjects({ s, subjects, map, setEdit }) {
  const all = s.ld_learn_subjects
  const count = id => s.ld_learn_entries.filter(e => e.subject_id === id).length
  const move = (sb, dir) => {
    const i = all.indexOf(sb), o = all[i + dir]; if (!o) return
    const a = sb.position || 0, b = o.position || 0
    if (a === b) api.update('ld_learn_subjects', sb.id, { position: b + dir * 0.5 })
    else { api.update('ld_learn_subjects', sb.id, { position: b }); api.update('ld_learn_subjects', o.id, { position: a }) }
  }
  const ll = s.lifelog
  const name = id => subjects.find(x => x.id === id)?.name
  const setMap = (k, v) => api.setting('learnMap', { ...map, [k]: v || undefined })
  const sel = (type, obj) => { const k = mapKey(type, obj.id), cur = map[k] || '', g = guessSubject(obj.name, subjects); return html`<select class="sel-s" value=${cur} onChange=${e => setMap(k, e.target.value)} aria-label=${obj.name + 'のテーマ'}>
    <option value="" selected=${!cur}>自動（${g ? name(g) : 'なし'}）</option>
    ${subjects.map(sb => html`<option value=${sb.id} selected=${cur === sb.id}>${sb.name}</option>`)}
    <option value="none" selected=${cur === 'none'}>対象外</option></select>` }
  return html`<${LifelogLearn} ll=${ll} subjects=${subjects} />
  <div class="grid g-2">
    <${Card} title="テーマ（ロードマップの列）" sub="左から順に並びます。キーワードに合う LifeLog の項目は自動でこのテーマの実績になります"
      right=${html`<button class="btn small soft" onClick=${() => setEdit({ type: 'subject', value: {} })}><${Icon} name="plus" size="14" /> 追加</button>`}>
      ${!all.length ? html`<${Empty} icon="🎓" text="まだテーマがありません" action=${html`<button class="btn" onClick=${() => addPresets(s)}>Excel と同じ列で始める（${PRESET_SUBJECTS.join('・')}）</button>`} />` : html`
      <ul class="subj">${all.map((sb, i) => html`<li class=${cls(sb.archived && 'dim')}>
        <span class="dot big" style=${{ background: sb.color }}></span>
        <div class="click" onClick=${() => setEdit({ type: 'subject', value: sb })}><b>${sb.name}</b>${sb.archived && html` <${Pill}>使わない<//>`}
          <small class="muted">${[`${count(sb.id)}件`, sb.target_days && `月${sb.target_days}日`, sb.target_hours && `月${sb.target_hours}時間`, sb.keywords?.length && `キーワード：${sb.keywords.join('、')}`].filter(Boolean).join('・')}</small></div>
        <span class="subj-mv"><button class="icon-btn" disabled=${i === 0} onClick=${() => move(sb, -1)} aria-label="左へ">↑</button><button class="icon-btn" disabled=${i === all.length - 1} onClick=${() => move(sb, 1)} aria-label="右へ">↓</button></span>
      </li>`)}</ul>`}
    <//>
    <${Card} title="LifeLog との対応づけ" sub="デイリーの項目と「時間」のアクションを、どのテーマの実績として数えるか。自動はテーマのキーワードが名前に入っているかで決めています">
      ${!ll ? html`<div class="loading small">読み込み中…</div>` : ll.error ? html`<p class="neg">${ll.error}</p>` : !subjects.length ? html`<p class="muted small">先にテーマを作ってください</p>` : html`
      <h4 class="sub-h" style="margin-top:0">デイリーの項目</h4>
      <div class="tbl-wrap map-tbl"><table class="tbl small"><tbody>${ll.dailyItems.filter(i => !i.hidden).map(i => html`<tr><td>${i.icon} ${i.name}<small class="muted">　${KIND_JA[i.kind] || i.kind}${i.is_habit ? '・習慣' : ''}</small></td><td style="width:42%">${sel('i', i)}</td></tr>`)}</tbody></table></div>
      <h4 class="sub-h">時間のアクション</h4>
      <div class="tbl-wrap map-tbl"><table class="tbl small"><tbody>${ll.actions.filter(a => !a.archived).map(a => html`<tr><td>${a.icon} ${a.name}</td><td style="width:42%">${sel('a', a)}</td></tr>`)}</tbody></table></div>`}
      <p class="hint">Studyplus の教材は <button class="link" onClick=${() => go('learn', 'studyplus')}>Studyplus</button> タブの「教材ごと」で、同じようにテーマにつなげます。</p>
    <//>
  </div>`
}
const KIND_JA = { check: 'チェック', habit: '習慣', number: '数値', time: '時刻', text: '文字' }

/* ================= 入力 ================= */
function EntryModal({ value, s, subjects, onClose }) {
  const isNew = !value.id
  const books = s.ld_list_items.filter(i => i.list === 'book')
  const goals = s.ld_goals.filter(g => g.status !== 'dropped' || g.id === value.goal_id)
  const v0 = { kind: 'plan', status: 'planned', important: false, ...value, subject_id: value.subject_id || subjects[0]?.id, ym: toYm(value.month || thisMonth()), passed: value.passed == null ? '' : String(value.passed) }
  const fields = [
    { key: 'title', label: '内容', full: true, placeholder: '例：TOEIC 公開テスト／『金融の基本』を読む／過去問1年分' },
    { key: 'subject_id', label: 'テーマ', type: 'select', options: subjects.map(x => [x.id, x.name]) },
    { key: 'kind', label: '種類', type: 'select', options: Object.entries(KINDS).map(([k, x]) => [k, `${x.icon} ${x.label}`.trim()]) },
    { key: 'ym', label: '月', type: 'month' },
    { key: 'day', label: '日付（受験日など・任意）', type: 'date', hint: '日付を入れると、その月に置かれます' },
    { key: 'status', label: '状態', type: 'select', options: Object.entries(STATUS) },
    { key: 'important', label: '強調', type: 'check', text: '重要（黄色で目立たせる）' },
    { key: 'score', label: 'スコア・点数', type: 'number', show: v => v.kind === 'exam', placeholder: '例：645' },
    { key: 'passed', label: '合否', type: 'select', options: [['', '—'], ['true', '合格'], ['false', '不合格']], show: v => v.kind === 'exam' },
    { key: 'detail', label: '詳細', placeholder: '例：#241・L405 R395／第3回', show: v => v.kind === 'exam' || v.kind === 'book', full: true },
    { key: 'list_item_id', label: '本（「本・心得・名言」の本）', type: 'select', nullable: true, full: true, options: [['', 'つなげない'], ...books.map(b => [b.id, `${b.title}${b.status === 'done' ? '（読了）' : ''}`])], show: v => v.kind === 'book' },
    { key: 'addBook', label: '', type: 'check', text: '「本」の一覧にも追加する', show: v => v.kind === 'book' && !v.list_item_id && isNew },
    { key: 'goal_id', label: 'つながる目標（夢・目標）', type: 'select', nullable: true, full: true, options: [['', 'なし'], ...goals.map(g => [g.id, g.title])] },
    { key: 'note', label: 'メモ', type: 'textarea', full: true },
  ]
  const save = async row => {
    const kind = row.kind
    const r = {
      subject_id: row.subject_id, kind, title: (row.title || '').trim() || KINDS[kind].label,
      month: row.day ? monthOf(row.day) : parseYm(row.ym) || value.month || thisMonth(), day: row.day || null,
      status: row.status, important: !!row.important,
      score: kind === 'exam' ? row.score : null, passed: kind === 'exam' ? (row.passed === 'true' ? true : row.passed === 'false' ? false : null) : null,
      detail: kind === 'exam' || kind === 'book' ? (row.detail || '').trim() : '', list_item_id: kind === 'book' ? row.list_item_id || null : null,
      goal_id: row.goal_id || null, note: row.note || '',
    }
    if (kind === 'book' && !r.list_item_id && row.addBook) {
      const b = await api.add('ld_list_items', { list: 'book', title: r.title, subtitle: '', category: subjects.find(x => x.id === r.subject_id)?.name || '', status: r.status === 'done' ? 'done' : 'todo', priority: 2, done_at: r.status === 'done' ? (r.day || todayKey()) : null, note: '', url: '', data: {} })
      r.list_item_id = b.id
    }
    if (isNew) api.add('ld_learn_entries', { ...r, position: Date.now() }); else api.update('ld_learn_entries', value.id, r)
  }
  return html`<${FormModal} title=${isNew ? 'ロードマップに追加' : 'ロードマップの項目'} value=${v0} fields=${fields} onClose=${onClose} onSave=${save}
    onDelete=${!isNew ? () => api.remove('ld_learn_entries', value.id) : null} />`
}

function MemoModal({ value, subjects, onClose }) {
  const isNew = !value.id
  const v0 = { important: false, ...value, start: toYm(value.start_month || thisMonth()), end: toYm(value.end_month), subject_id: value.subject_id || '' }
  const fields = [
    { key: 'title', label: '見出し（任意）', full: true, placeholder: '例：平日は英語・漢字、週末は学習＋カードづくり' },
    { key: 'body', label: '方針・戦略', type: 'textarea', rows: 5, full: true, placeholder: 'なぜやるのか・どう進めるか・気づき' },
    { key: 'start', label: 'いつから', type: 'month' }, { key: 'end', label: 'いつまで（任意）', type: 'month' },
    { key: 'subject_id', label: 'テーマ', type: 'select', nullable: true, options: [['', '全体'], ...subjects.map(x => [x.id, x.name])] },
    { key: 'important', label: '強調', type: 'check', text: '重要（黄色）' },
  ]
  const save = row => {
    let a = parseYm(row.start) || thisMonth(), b = parseYm(row.end)
    if (b && b < a) [a, b] = [b, a]
    const r = { title: (row.title || '').trim(), body: row.body || '', start_month: a, end_month: b && b > a ? b : null, subject_id: row.subject_id || null, important: !!row.important }
    if (!r.title && !r.body.trim()) return
    isNew ? api.add('ld_learn_memos', r) : api.update('ld_learn_memos', value.id, r)
  }
  return html`<${FormModal} title=${isNew ? '方針メモを追加' : '方針メモ'} value=${v0} fields=${fields} onClose=${onClose} onSave=${save}
    onDelete=${!isNew ? () => api.remove('ld_learn_memos', value.id) : null} />`
}

function SubjectModal({ value, s, onClose }) {
  const isNew = !value.id
  const n = isNew ? 0 : s.ld_learn_entries.filter(e => e.subject_id === value.id).length
  const v0 = { color: SUBJECT_COLORS[s.ld_learn_subjects.length % SUBJECT_COLORS.length], keywords: [], archived: false, ...value }
  const fields = [
    { key: 'name', label: 'テーマ名', full: true, placeholder: '例：TOEIC・資格・語学・物理・数学' },
    { key: 'color', label: '色', type: 'color', full: true },
    { key: 'keywords', label: 'LifeLog のキーワード', type: 'tags', full: true, placeholder: '例：英語、単語、リスニング', hint: 'LifeLog のデイリー項目・アクションの名前にこの語が入っていれば、このテーマの実績として数えます（1つずつは「テーマと連携」で直せます）' },
    { key: 'target_days', label: '月の目標（日数）', type: 'number', min: 0, max: 31, unit: '日' },
    { key: 'target_hours', label: '月の目標（時間）', type: 'number', min: 0, unit: '時間' },
    { key: 'note', label: 'メモ', type: 'textarea', full: true },
    { key: 'archived', label: '表示', type: 'check', text: '使わない（ロードマップに出さない）' },
    ...(n ? [{ key: '_info', type: 'info', full: true, text: `このテーマには ${n}件の項目があります。削除すると一緒に消えます。残したいときは「使わない」にしてください。` }] : []),
  ]
  const save = row => {
    const r = { ...row, name: (row.name || '').trim() || 'テーマ', target_days: row.target_days == null ? null : clamp(Math.round(row.target_days), 0, 31), target_hours: row.target_hours == null ? null : Math.max(0, row.target_hours) }
    isNew ? api.add('ld_learn_subjects', r) : api.update('ld_learn_subjects', value.id, r)
  }
  return html`<${FormModal} title=${isNew ? 'テーマを追加' : 'テーマを編集'} value=${v0} fields=${fields} onClose=${onClose} onSave=${save}
    onDelete=${!isNew ? () => api.remove('ld_learn_subjects', value.id) : null} />`
}
