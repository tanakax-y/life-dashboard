// 複数の画面で使う編集ダイアログ（出来事・人など）
import { html, useState, todayKey, uuid } from '../lib.js'
import { api, S } from '../store.js'
import { FormModal } from '../ui.js'
import { EVENT_CATS, RELATIONS } from '../sim.js'

export function EventModal({ value, onClose, future }) {
  const isNew = !value?.id || String(value.id).startsWith('auto:')
  const v = { title: '', date: todayKey(), category: 'life', person_id: '', score: null, cost: null, note: '', prep: [], ...value }
  const isFuture = d => (d || '') >= todayKey()
  const fields = [
    { key: 'title', label: '出来事', placeholder: future ? '例：家族でハワイ旅行／長女の受験' : '例：転職／結婚／挫折した経験', full: true },
    { key: 'date', label: '日付', type: 'date', hint: '時期がはっきりしなければ、その年の1月1日などで' },
    { key: 'category', label: 'カテゴリ', type: 'select', options: Object.entries(EVENT_CATS).map(([k, c]) => [k, c.label]) },
    { key: 'person_id', label: '関係する人', type: 'select', nullable: true, options: [['', '（自分）'], ...S.ld_people.map(p => [p.id, p.name])] },
    { key: 'cost', label: '費用の見込み', type: 'number', unit: '万円', hint: 'お金の「キャッシュフロー」にこの年の支出として入ります', show: x => isFuture(x.date) },
    { key: 'score', label: 'そのときの気持ち（人生曲線）', type: 'range', min: -5, max: 5, hint: '−5（どん底）〜 +5（最高）。振り返りの「人生曲線」に使います', show: x => !isFuture(x.date) },
    { key: 'note', label: 'メモ', type: 'textarea', full: true, placeholder: isFuture(v.date) ? 'なぜ大事か・どんな状態になっていたいか' : '何があったか・何を学んだか' },
  ]
  const extra = (x, set) => isFuture(x.date) && html`<${PrepEditor} prep=${x.prep || []} onChange=${p => set('prep', p)} />`
  return html`<${FormModal} title=${isNew ? '出来事を追加' : '出来事を編集'} fields=${fields} value=${v} onClose=${onClose} extra=${extra}
    onSave=${(out, all) => { const row = { ...out, prep: all.prep || [], score: isFuture(out.date) ? null : out.score, cost: isFuture(out.date) ? out.cost : null }; isNew ? api.add('ld_events', row) : api.update('ld_events', v.id, row) }}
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
    { key: 'birthday', label: '誕生日', type: 'date', hint: '子どもは入学年度などの計算、親は「あと何回会えるか」に使います' },
    { key: 'visits', label: '1年に会う回数', type: 'number', unit: '回/年', show: x => x.relation !== 'child' && x.relation !== 'partner', hint: '離れて暮らす家族の「あと何回会えるか」に使います' },
    { key: 'color', label: '色', type: 'color' },
  ]
  return html`<${FormModal} title=${isNew ? '家族・大切な人を追加' : '編集'} fields=${fields} value=${{ ...v, visits: v.data?.visits_per_year ?? '' }} onClose=${onClose}
    onSave=${out => { const { visits, ...row } = out; row.data = { ...(v.data || {}), visits_per_year: visits ?? null }; isNew ? api.add('ld_people', row) : api.update('ld_people', v.id, row) }}
    onDelete=${!isNew ? () => api.remove('ld_people', v.id) : null} />`
}
