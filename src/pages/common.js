// 複数の画面で使う編集ダイアログ（出来事・人など）
import { html, useState, todayKey, uuid, birthdayIssue, dateIssue, BIRTHDAY_MIN, birthdayMax } from '../lib.js'
import { api, S } from '../store.js'
import { FormModal, go } from '../ui.js'
import { EVENT_CATS, RELATIONS } from '../sim.js'
import { metField, metInit, saveMet } from './met-people.js'

export function EventModal({ value, onClose, future }) {
  const isNew = !value?.id || String(value.id).startsWith('auto:')
  const [met0] = useState(() => metInit('event', isNew ? null : value.id))
  const v = { title: '', date: todayKey(), category: 'life', person_id: '', score: null, cost: null, note: '', prep: [], ...value, met: met0 }
  const isFuture = d => (d || '') >= todayKey()
  const fields = [
    { key: 'title', label: '出来事', placeholder: future ? '例：家族でハワイ旅行／長女の受験' : '例：転職／結婚／挫折した経験', full: true },
    { key: 'date', label: '日付', type: 'date', hint: '時期がはっきりしなければ、その年の1月1日などで', check: x => (!x ? '日付を入れてください' : dateIssue(x)) },
    { key: 'category', label: 'カテゴリ', type: 'select', options: Object.entries(EVENT_CATS).map(([k, c]) => [k, c.label]) },
    { key: 'person_id', label: '関係する人', type: 'select', nullable: true, options: [['', '（自分）'], ...S.ld_people.map(p => [p.id, p.name])] },
    { key: 'cost', label: '費用の見込み', type: 'number', unit: '万円', hint: 'お金の「キャッシュフロー」にこの年の支出として入ります', show: x => isFuture(x.date) },
    { key: 'score', label: 'そのときの気持ち（人生曲線）', type: 'range', min: -5, max: 5, hint: '−5（どん底）〜 +5（最高）。振り返りの「人生曲線」に使います', show: x => !isFuture(x.date) },
    { key: 'note', label: 'メモ', type: 'textarea', full: true, placeholder: isFuture(v.date) ? 'なぜ大事か・どんな状態になっていたいか' : '何があったか・何を学んだか' },
    { ...metField('出会った人・一緒にいた人'), show: x => !isFuture(x.date) },
  ]
  const extra = (x, set) => isFuture(x.date) && html`<${PrepEditor} prep=${x.prep || []} onChange=${p => set('prep', p)} />`
  return html`<${FormModal} title=${isNew ? '出来事を追加' : '出来事を編集'} fields=${fields} value=${v} onClose=${onClose} extra=${extra}
    onSave=${({ met, ...out }, all) => { const row = { ...out, prep: all.prep || [], score: isFuture(out.date) ? null : out.score, cost: isFuture(out.date) ? out.cost : null }; const id = isNew ? uuid() : v.id; isNew ? api.add('ld_events', { ...row, id }) : api.update('ld_events', id, row); if (!isFuture(out.date)) saveMet('event', { ...row, id }, met) }}
    onDelete=${!isNew ? () => api.remove('ld_events', v.id) : null} />`
}

export function PrepEditor({ prep, onChange }) {
  const [t, setT] = useState('')
  const add = () => { if (!t.trim()) return; onChange([...prep, { text: t.trim(), done: false }]); setT('') }
  return html`<div class="field full"><label>それまでに必要なこと（準備リスト）</label>
    <ul class="prep-edit">${prep.map((p, i) => html`<li><input type="checkbox" checked=${p.done} onChange=${() => onChange(prep.map((q, j) => (j === i ? { ...q, done: !q.done } : q)))} /><span class=${p.done ? 'done' : ''}>${p.text}</span><button type="button" class="icon-btn" onClick=${() => onChange(prep.filter((_, j) => j !== i))} aria-label="削除">✕</button></li>`)}</ul>
    <div class="quick"><input value=${t} placeholder="例：パスポート更新・資金を積み立てる" onInput=${e => setT(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add() } }} /><button type="button" class="btn soft" onClick=${add}>追加</button></div>
  </div>`
}

export function PersonModal({ value, onClose }) {
  const isNew = !value?.id
  const v = { name: '', relation: 'child', birthday: null, color: '#eb6834', data: {}, ...value }
  const fields = [
    { key: 'name', label: '名前・呼び名', placeholder: '例：長女・母' },
    { key: 'relation', label: '関係', type: 'select', options: Object.entries(RELATIONS) },
    { key: 'birthday', label: '誕生日', type: 'date', min: BIRTHDAY_MIN, max: birthdayMax(), check: birthdayIssue, hint: '子どもは入学年度などの計算、親は「あと何回会えるか」に使います。出産予定日も1年先まで入れられます' },
    { key: 'visits', label: '1年に会う回数', type: 'number', unit: '回/年', show: x => x.relation !== 'child' && x.relation !== 'partner', hint: '離れて暮らす家族の「あと何回会えるか」に使います' },
    { key: 'color', label: '色', type: 'color' },
  ]
  return html`<${FormModal} title=${isNew ? '家族・大切な人を追加' : '編集'} fields=${fields} value=${{ ...v, visits: v.data?.visits_per_year ?? '' }} onClose=${onClose}
    onSave=${out => { const { visits, ...row } = out; row.data = { ...(v.data || {}), visits_per_year: visits ?? null }; isNew ? api.add('ld_people', row) : api.update('ld_people', v.id, row) }}
    onDelete=${!isNew ? () => api.remove('ld_people', v.id) : null} />`
}

// 誕生日の打ち間違い（2121年など）を知らせる。その人は年齢・学年・教育費の計算から外している
export function PeopleIssues({ s }) {
  const [edit, setEdit] = useState(null)
  const bad = s.ld_people.filter(p => birthdayIssue(p.birthday))
  const me = birthdayIssue(s.profile.birthday)
  if (!bad.length && !me) return null
  return html`<div class="card setup warn" role="alert">
    <div><b>⚠ 誕生日を確認してください</b>
      <ul class="issue-list">
        ${me && html`<li>あなた：${me}</li>`}
        ${bad.map(p => html`<li>${p.name}：${birthdayIssue(p.birthday)}</li>`)}
      </ul>
      <p class="sub">直すまでは、この人の年齢・学年・節目・教育費を年表やキャッシュフローの計算から外しています。</p></div>
    <div class="issue-btns">
      ${me && html`<button class="btn soft" onClick=${() => go('settings')}>自分の誕生日を直す</button>`}
      ${bad.map(p => html`<button class="btn soft" onClick=${() => setEdit(p)}>${p.name}を直す</button>`)}
    </div>
    ${edit && html`<${PersonModal} value=${edit} onClose=${() => setEdit(null)} />`}
  </div>`
}
