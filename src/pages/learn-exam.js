// 学び → スコア・資格：過去の受験・資格を1件ずつ記録する（ロードマップの「受験・試験」と同じ ld_learn_entries に入る）
// 「保存して続けて入力」で、試験名とテーマはそのままに、次の回をすぐ入れられる
import { html, useState, useMemo, todayKey, fmtDate, cls } from '../lib.js'
import { api } from '../store.js'
import { Modal } from '../ui.js'
import { guessSubject, monthOf, parseYm, toYm } from '../learn.js'

const COMMON = ['TOEIC', 'TOEFL', 'IELTS', '英検', '漢検', '日商簿記', 'FP', 'CFA', 'CMA', '証券アナリスト', '基本情報技術者', '応用情報技術者', 'G検定', '宅建', '中小企業診断士', '統計検定']

export function ExamModal({ s, subjects, preset = {}, onClose }) {
  const names = useMemo(() => [...new Set([...s.ld_learn_entries.filter(e => e.kind === 'exam').map(e => e.title.trim()).filter(Boolean), ...COMMON])], [s.ld_learn_entries])
  // テーマの初期値：指定 → 同じ試験名の前回 → 「資格」 → キーワード → 先頭
  const defaultSubject = name => {
    if (preset.subject_id && name === preset.title) return preset.subject_id
    const prev = [...s.ld_learn_entries].reverse().find(e => e.kind === 'exam' && e.title.trim() === name.trim())
    if (prev && subjects.some(x => x.id === prev.subject_id)) return prev.subject_id
    return guessSubject(name, subjects) || subjects.find(x => x.name === '資格')?.id || subjects[0]?.id || ''
  }
  const blank = (name = preset.title || '') => ({ title: name, subject_id: defaultSubject(name), dateMode: 'day', day: '', ym: '', score: '', passed: '', detail: '', important: false, note: '' })
  const [v, setV] = useState(() => blank())
  const [saved, setSaved] = useState([])
  const [touchedSubject, setTouchedSubject] = useState(!!preset.subject_id)
  const set = (k, x) => setV(o => ({ ...o, [k]: x }))
  const setName = x => setV(o => ({ ...o, title: x, subject_id: touchedSubject ? o.subject_id : defaultSubject(x) }))
  const month = v.dateMode === 'day' ? (v.day ? monthOf(v.day) : null) : parseYm(v.ym)
  const err = !v.title.trim() ? '試験・資格の名前を入れてください' : !month ? (v.dateMode === 'day' ? '受験日を入れてください（日がわからなければ「月だけ」に）' : '受験した月を入れてください') : v.score !== '' && isNaN(Number(v.score)) ? '点数は数字で入れてください' : null

  const save = async next => {
    if (err) return
    let sid = v.subject_id
    // テーマがひとつもないときは「資格」を作ってそこに入れる
    if (!sid) { const sb = await api.add('ld_learn_subjects', { name: '資格', color: '#eb6834', keywords: ['資格', '検定', '試験'], archived: false, note: '' }); sid = sb.id }
    const day = v.dateMode === 'day' ? v.day : null
    const when = day || `${month.slice(0, 7)}-28`
    const row = {
      subject_id: sid, kind: 'exam', title: v.title.trim(), month, day, status: when < todayKey() ? 'done' : 'planned',
      important: !!v.important, score: v.score === '' ? null : Number(v.score), passed: v.passed === 'true' ? true : v.passed === 'false' ? false : null,
      detail: v.detail.trim(), note: v.note.trim(), goal_id: null, list_item_id: null, position: Date.now(),
    }
    await api.add('ld_learn_entries', row)
    setSaved(x => [row, ...x])
    if (next) setV(o => ({ ...blank(o.title), subject_id: sid, dateMode: o.dateMode })); else onClose()
  }

  const passBtn = (val, label) => html`<button type="button" class=${cls('chip', v.passed === val && 'on')} onClick=${() => set('passed', v.passed === val ? '' : val)}>${label}</button>`
  return html`<${Modal} title=${preset.title ? `${preset.title} の受験を記録` : '受験・資格を記録'} onClose=${onClose} footer=${html`
    ${err && html`<span class="small muted">${err}</span>`}<span style="flex:1"></span>
    <button class="btn ghost" onClick=${onClose}>${saved.length ? '閉じる' : 'キャンセル'}</button>
    <button class="btn soft" disabled=${!!err} onClick=${() => save(true)}>保存して続けて入力</button>
    <button class="btn" disabled=${!!err} onClick=${() => save(false)}>保存</button>`}>
    <form class="form" onSubmit=${e => { e.preventDefault(); save(true) }}>
      <div class="field full"><label for="ex-name">試験・資格</label>
        <input id="ex-name" list="ex-names" value=${v.title} placeholder="例：TOEIC／日商簿記2級／CFA Level I" onInput=${e => setName(e.target.value)} />
        <datalist id="ex-names">${names.map(n => html`<option value=${n} />`)}</datalist></div>
      <div class="field"><label>受験日</label>
        ${v.dateMode === 'day' ? html`<input type="date" value=${v.day} max="2100-12-31" onInput=${e => set('day', e.target.value)} />` : html`<input type="month" value=${v.ym} onInput=${e => set('ym', e.target.value)} />`}
        <label class="check small"><input type="checkbox" checked=${v.dateMode === 'month'} onChange=${e => setV(o => ({ ...o, dateMode: e.target.checked ? 'month' : 'day', ym: o.ym || toYm(o.day ? monthOf(o.day) : '') }))} /> 日がわからない（月だけ）</label></div>
      <div class="field"><label>テーマ</label>
        <select value=${v.subject_id} onChange=${e => { setTouchedSubject(true); set('subject_id', e.target.value) }}>
          ${!subjects.length && html`<option value="">（新しく「資格」を作る）</option>`}
          ${subjects.map(x => html`<option value=${x.id} selected=${v.subject_id === x.id}>${x.name}</option>`)}</select></div>
      <div class="field"><label>点数・スコア</label><input type="number" inputmode="decimal" value=${v.score} placeholder="例：645" onInput=${e => set('score', e.target.value)} /></div>
      <div class="field"><label>合否</label><div class="chips">${passBtn('true', '合格')}${passBtn('false', '不合格')}</div></div>
      <div class="field full"><label>詳細</label><input value=${v.detail} placeholder="例：#241・L320 R325／2級／Level I" onInput=${e => set('detail', e.target.value)} /></div>
      <div class="field full"><label>メモ</label><input value=${v.note} placeholder="例：リーディングの時間が足りなかった" onInput=${e => set('note', e.target.value)} /></div>
      <label class="check full"><input type="checkbox" checked=${v.important} onChange=${e => set('important', e.target.checked)} /> 重要（ロードマップで黄色にする）</label>
      <button type="submit" hidden></button>
    </form>
    ${saved.length > 0 && html`<div class="ex-saved"><b class="small">この画面で記録した ${saved.length}件</b>
      <ul>${saved.map(r => html`<li><span>${r.day ? fmtDate(r.day) : `${+r.month.slice(0, 4)}年${+r.month.slice(5, 7)}月`}</span><b>${r.title}</b><span>${[r.score ?? '', r.passed === true ? '合格' : r.passed === false ? '不合格' : ''].filter(x => x !== '').join('・')}</span><small class="muted">${subjects.find(x => x.id === r.subject_id)?.name || '資格'}</small></li>`)}</ul></div>`}
    <p class="hint">記録はロードマップの「受験・試験」としてその月に置かれ、スコアの推移・資格の一覧にも出ます。日付が今日より前なら「済み」になります。</p>
  <//>`
}
