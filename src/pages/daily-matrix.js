// 毎日の記録の部品：LifeLog のデイリーの値の見せ方、項目の置き場所（学び・健康・日記・出さない）、学びの手入力
//   ・LifeLog（tb_）は読むだけ。手入力は ld_learn_logs に残す
import { html, useState, cls, fmtDate, todayKey, round, keyToDate, WD } from '../lib.js'
import { api } from '../store.js'
import { Modal } from '../ui.js'
import { Icon } from '../icons.js'
import { PLACES, placeOf, guessPlace, md, addMonths, ymText, thisMonth } from '../learn.js'

export function cellView(i, v) {
  if (v == null || v === '') return { t: '', c: '' }
  const t = String(v).trim()
  if (t === '-') return { t: '－', c: 'rest' }
  if (i.kind === 'check' || i.kind === 'habit' || (i.is_habit && /^[01]$/.test(t))) return t === '0' ? { t: '', c: 'miss' } : { t: '○', c: 'ok' }
  if (i.kind === 'text' || i.kind === 'time') return { t, c: 'tx' }
  return { t, c: 'num' }
}
export const visibleItems = ll => (ll?.dailyItems || []).filter(i => !i.hidden)
export const itemsAt = (ll, places, place) => visibleItems(ll).filter(i => placeOf(i, places) === place)
export const monthDays = m => { const last = new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate(); return Array.from({ length: last }, (_, i) => `${m.slice(0, 8)}${String(i + 1).padStart(2, '0')}`) }
export const dayCls = (d, today) => { const wd = keyToDate(d).getDay(); return cls(wd === 6 && 'sat', wd === 0 && 'sun', d === today && 'today', d > today && 'fut') }
export const DayHead = ({ d }) => html`<td class="sticky dm-d">${md(d)}<small>${WD[keyToDate(d).getDay()]}</small></td>`

export function MonthNav({ m, setM }) {
  const cur = thisMonth()
  return html`<div class="mnav"><button class="icon-btn" onClick=${() => setM(addMonths(m, -1))} aria-label="前の月"><${Icon} name="chevl" /></button><b>${ymText(m)}</b>
    <button class="icon-btn" onClick=${() => setM(addMonths(m, 1))} disabled=${m >= cur} aria-label="次の月"><${Icon} name="chev" /></button>
    ${m !== cur && html`<button class="link" onClick=${() => setM(cur)}>今月</button>`}</div>`
}

/* ---------- 項目の置き場所 ---------- */
export function PlaceModal({ ll, places, onClose }) {
  const items = visibleItems(ll)
  const [v, setV] = useState(() => Object.fromEntries(items.map(i => [i.id, placeOf(i, places)])))
  const save = () => {
    // 推測と同じものは保存しない（あとで推測が良くなったら、それに従う）
    const out = {}; for (const i of items) if (v[i.id] !== guessPlace(i)) out[i.id] = v[i.id]
    api.setting('llPlace', out); onClose()
  }
  const n = k => items.filter(i => v[i.id] === k).length
  return html`<${Modal} title="LifeLog の項目をどこに出すか" wide onClose=${onClose} footer=${html`<span class="muted small">${PLACES.map(([k, l]) => `${l} ${n(k)}`).join('・')}</span><span style="flex:1"></span>
    <button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <p class="hint" style="margin-top:0">学び＝学び → 毎日の記録、健康＝健康 → 毎日の記録、日記＝日記の色「食事など」とその日の記録。最初は名前から推測しています（食事は日記、ウォーキング・筋トレは健康）。LifeLog 側は変えません。</p>
    <div class="tbl-wrap" style="max-height:60vh"><table class="tbl small"><tbody>${items.map(i => html`<tr>
      <td>${i.icon && !/^[a-z]+$/.test(i.icon) ? i.icon + ' ' : ''}${i.name}</td>
      <td><div class="seg small">${PLACES.map(([k, l]) => html`<button class=${cls(v[i.id] === k && 'on')} onClick=${() => setV(o => ({ ...o, [i.id]: k }))}>${l}</button>`)}</div></td></tr>`)}</tbody></table></div>
  <//>`
}

/* ---------- 学びの手入力（ld_learn_logs） ---------- */
export function LogModal({ day, s, subjects, onClose }) {
  const [d, setD] = useState(day || todayKey())
  const list = (s.ld_learn_logs || []).filter(x => x.day === d)
  // テーマは前回の手入力と同じものから
  const lastSub = () => { const xs = (s.ld_learn_logs || []).filter(x => x.subject_id && subjects.some(sb => sb.id === x.subject_id)); return xs.length ? xs.reduce((a, b) => ((b.updated_at || b.created_at || '') > (a.updated_at || a.created_at || '') ? b : a)).subject_id : subjects[0]?.id || '' }
  const [f, setF] = useState(() => ({ subject_id: lastSub(), minutes: '', title: '', note: '' }))
  const [edit, setEdit] = useState(null)
  const set = (k, x) => setF(o => ({ ...o, [k]: x }))
  const ok = f.title.trim() || Number(f.minutes) > 0
  const add = () => {
    if (!ok) return
    const row = { day: d, subject_id: f.subject_id || null, minutes: f.minutes === '' ? null : Number(f.minutes), title: f.title.trim(), note: f.note.trim() }
    if (edit) api.update('ld_learn_logs', edit, row); else api.add('ld_learn_logs', row)
    setF(o => ({ ...o, minutes: '', title: '', note: '' })); setEdit(null)
  }
  const name = id => subjects.find(x => x.id === id)?.name || 'テーマなし'
  return html`<${Modal} title="学びを記録" onClose=${onClose} footer=${html`<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>閉じる</button>`}>
    <div class="form">
      <label class="field"><span>日付</span><input type="date" value=${d} max=${todayKey()} onInput=${e => e.target.value && setD(e.target.value)} /></label>
      ${list.length > 0 && html`<ul class="ll-logs">${list.map(x => html`<li>
        <span><b>${name(x.subject_id)}</b>${x.minutes ? ` ${round(Number(x.minutes), 1)}分` : ''}${x.title && ` ・${x.title}`}${x.note && html`<small class="muted d-b">${x.note}</small>`}</span>
        <button class="link" onClick=${() => { setEdit(x.id); setF({ subject_id: x.subject_id || '', minutes: x.minutes ?? '', title: x.title, note: x.note }) }}>直す</button>
        <button class="link err" onClick=${() => { if (confirm('この記録を消しますか？')) api.remove('ld_learn_logs', x.id) }}>消す</button></li>`)}</ul>`}
      <label class="field"><span>テーマ</span><select value=${f.subject_id} onChange=${e => set('subject_id', e.target.value)}>
        ${subjects.map(sb => html`<option value=${sb.id} selected=${f.subject_id === sb.id}>${sb.name}</option>`)}<option value="" selected=${!f.subject_id}>テーマなし</option></select></label>
      <label class="field"><span>時間（分）</span><input type="number" min="0" step="5" inputmode="numeric" value=${f.minutes} onInput=${e => set('minutes', e.target.value)} placeholder="30" /></label>
      <label class="field full"><span>やったこと</span><input value=${f.title} onInput=${e => set('title', e.target.value)} placeholder="例：TOEIC 公式問題集 Part5・Udemy 2本" onKeyDown=${e => e.key === 'Enter' && !e.isComposing && add()} /></label>
      <label class="field full"><span>メモ（任意）</span><textarea rows="2" value=${f.note} onInput=${e => set('note', e.target.value)} placeholder="わかったこと・次にやること"></textarea></label>
      <div class="full" style="display:flex;gap:8px"><button class="btn" disabled=${!ok} onClick=${add}>${edit ? '直す' : '＋ 記録する'}</button>${edit && html`<button class="btn ghost" onClick=${() => { setEdit(null); setF(o => ({ ...o, minutes: '', title: '', note: '' })) }}>やめる</button>`}</div>
    </div>
  <//>`
}
export const fmtDay = d => fmtDate(d)
