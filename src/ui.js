// 共通の UI 部品（カード・ダイアログ・汎用フォームなど）
import { html, useState, useEffect, useRef, cls, isEnter, sgn } from './lib.js'

export const go = (id, sub) => { location.hash = `#/${id}${sub ? '/' + sub : ''}` }
// グラフの点・マスを押したら、日記の「その日のページ」を開く（docs/redesign-2026-12.md 6-1）
export const openDay = k => { if (/^\d{4}-\d{2}-\d{2}$/.test(k || '')) go('diary', k) }

export function useLocal(key, init) {
  const [v, setV] = useState(() => { try { const x = localStorage.getItem('ld:' + key); return x == null ? init : JSON.parse(x) } catch { return init } })
  return [v, x => { setV(x); try { localStorage.setItem('ld:' + key, JSON.stringify(x)) } catch {} }]
}

export const Card = ({ title, sub, right, children, class: c, id, pad = true, onTitle }) => html`<section class=${cls('card', c)} id=${id}>
  ${(title || right) && html`<header class="card-h"><div><h3 onClick=${onTitle} style=${onTitle ? 'cursor:pointer' : ''}>${title}</h3>${sub && html`<p class="sub">${sub}</p>`}</div>${right && html`<div class="card-r">${right}</div>`}</header>`}
  <div class=${pad ? 'card-b' : ''}>${children}</div>
</section>`

export const Empty = ({ icon = '🌱', title, text, action }) => html`<div class="empty"><div class="empty-i">${icon}</div>${title && html`<b>${title}</b>`}${text && html`<p>${text}</p>`}${action}</div>`

export const Stat = ({ label, value, sub, delta, good, spark, onClick, title }) => html`<div class=${cls('stat', onClick && 'click')} onClick=${onClick} title=${title || undefined}>
  <span class="stat-l">${label}</span>
  <span class="stat-v">${value}</span>
  ${(sub || delta != null) && html`<span class="stat-s">${delta != null && html`<em class=${good == null ? '' : good ? 'up' : 'down'}>${delta}</em>`} ${sub}</span>`}
  ${spark}
</div>`

// 期間の切り替え（docs/redesign-2026-12.md 6-1）：週の数。健康・時間と習慣・デジタルのスマホで同じものを使う
export const WEEK_RANGES = [[4, '4週'], [12, '12週'], [26, '半年'], [52, '1年']]
export const RangeTabs = ({ value, onChange }) => html`<${Tabs} small tabs=${WEEK_RANGES} value=${value} onChange=${onChange} />`
export const Tabs = ({ tabs, value, onChange, small }) => html`<div class=${cls('seg', small && 'small')} role="tablist">
  ${tabs.map(([k, label]) => html`<button role="tab" aria-selected=${value === k} class=${value === k ? 'on' : ''} onClick=${() => onChange(k)}>${label}</button>`)}
</div>`

export const PageHead = ({ title, sub, right, quote }) => html`<div class="page-h">
  <div><h1>${title}</h1>${sub && html`<p class="sub">${sub}</p>`}</div>
  ${right && html`<div class="page-r">${right}</div>`}
</div>`

export const Pill = ({ children, color, title }) => html`<span class="pill" title=${title} style=${color ? { '--pc': color } : null}>${color && html`<i></i>`}${children}</span>`

export const Stars = ({ value = 0, onChange, size }) => html`<span class="stars" style=${size ? { fontSize: size } : null}>
  ${[1, 2, 3, 4, 5].map(i => html`<button type="button" class=${i <= value ? 'on' : ''} onClick=${e => { e.stopPropagation(); onChange && onChange(i === value ? null : i) }} aria-label=${`${i}`} disabled=${!onChange}>★</button>`)}
</span>`

export function Modal({ title, onClose, children, footer, wide }) {
  const ref = useRef(null)
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', k)
    const el = ref.current?.querySelector('input:not([type=checkbox]):not([type=range]),textarea,select')
    if (el && matchMedia('(pointer:fine)').matches) setTimeout(() => el.focus(), 30)
    return () => removeEventListener('keydown', k)
  }, [])
  return html`<div class="overlay" onMouseDown=${e => { if (e.target === e.currentTarget) onClose() }}>
    <div class=${cls('modal', wide && 'wide')} ref=${ref} role="dialog" aria-label=${title}>
      <header class="modal-h"><h3>${title}</h3><button class="icon-btn" onClick=${onClose} aria-label="閉じる">✕</button></header>
      <div class="modal-b">${children}</div>
      ${footer && html`<footer class="modal-f">${footer}</footer>`}
    </div>
  </div>`
}

/* ---------- 汎用フォーム ----------
   fields: [{ key, label, type, options, placeholder, hint, min, max, step, unit, full, show(v), check(value, all) → エラー文 }]
   type: 'custom' は render(value, set, all, setAll(key, value)) で自前の入力欄を描く */
export function FormModal({ title, fields, value = {}, onSave, onDelete, onClose, wide, extra, saveLabel = '保存' }) {
  const [v, setV] = useState(() => ({ ...value }))
  const set = (k, x) => setV(o => ({ ...o, [k]: x }))
  const visible = fields.filter(f => !f.show || f.show(v))
  const errs = {}
  for (const f of visible) { const m = f.check?.(v[f.key], v); if (m) errs[f.key] = m }
  const blocked = Object.keys(errs).length > 0
  const submit = e => {
    e?.preventDefault()
    if (blocked) return
    const out = {}; for (const f of fields) if (f.key && f.type !== 'info') out[f.key] = normalize(f, v[f.key]); onSave(out, v); onClose()
  }
  return html`<${Modal} title=${title} onClose=${onClose} wide=${wide} footer=${html`
    ${onDelete && html`<button class="btn danger ghost" onClick=${() => { if (confirm('削除しますか？')) { onDelete(); onClose() } }}>削除</button>`}
    <span style="flex:1"></span>
    ${blocked && html`<span class="err small">入力を確認してください</span>`}
    <button class="btn ghost" onClick=${onClose}>キャンセル</button>
    <button class="btn" disabled=${blocked} onClick=${submit}>${saveLabel}</button>`}>
    <form class="form" onSubmit=${submit}>
      ${visible.map(f => html`<${FieldInput} f=${f} v=${v[f.key]} set=${x => set(f.key, x)} all=${v} setAll=${set} err=${errs[f.key]} />`)}
      ${extra && extra(v, set)}
      <button type="submit" hidden></button>
    </form>
  <//>`
}
function normalize(f, x) {
  if (f.type === 'custom') return x
  if (f.type === 'stars') return x == null || x === '' ? null : Number(x)
  if (f.type === 'number' || f.type === 'range') return x === '' || x == null ? (f.nullable === false ? 0 : null) : Number(x)
  if (f.type === 'date') return x || null
  if (f.type === 'tags') return Array.isArray(x) ? x : String(x || '').split(/[,、，\n]/).map(s => s.trim()).filter(Boolean)
  if (f.type === 'check') return !!x
  if (f.type === 'select' && f.numeric) return x === '' || x == null ? null : Number(x)
  if (f.type === 'select' && f.nullable) return x === '' ? null : x
  return x ?? ''
}
// 候補つきの入力：入力欄の datalist は、入っている値に合う候補しか出さないので、
// いつも全部の候補から選べる一覧にし、最後の「新しく入力…」で自由に書けるようにする
const NEW_ITEM = '\u0000new'
function ListInput({ id, f, v, set }) {
  const val = v ?? ''
  const opts = [...new Set(f.list.filter(Boolean))]
  const [typing, setTyping] = useState(false)
  const custom = typing || (val !== '' && !opts.includes(val))
  return html`<div class="list-inp">
    <select id=${custom ? undefined : id} value=${custom ? NEW_ITEM : val} onChange=${e => { const x = e.target.value; if (x === NEW_ITEM) { setTyping(true); set('') } else { setTyping(false); set(x) } }}>
      <option value="" selected=${!custom && val === ''}>（なし）</option>
      ${opts.map(x => html`<option value=${x} selected=${!custom && x === val}>${x}</option>`)}
      <option value=${NEW_ITEM} selected=${custom}>＋ 新しく入力…</option>
    </select>
    ${custom && html`<input id=${id} value=${val} placeholder=${f.placeholder || '新しい名前'} autofocus onInput=${e => set(e.target.value)} />`}
  </div>`
}

export function FieldInput({ f, v, set, all, setAll, err }) {
  const id = 'f_' + f.key
  let input
  switch (f.type) {
    case 'custom': input = f.render(v, set, all, setAll); break
    case 'textarea': input = html`<textarea id=${id} rows=${f.rows || 3} value=${v ?? ''} placeholder=${f.placeholder} onInput=${e => set(e.target.value)}></textarea>`; break
    case 'select': input = html`<select id=${id} value=${v ?? ''} onChange=${e => set(e.target.value)}>${(typeof f.options === 'function' ? f.options(all) : f.options).map(([k, l]) => html`<option value=${k ?? ''} selected=${String(v ?? '') === String(k ?? '')}>${l}</option>`)}</select>`; break
    // 未入力のつまみは初めから 0（または最小）の位置にあり、動かさないと入らないので、そのまま押しても入るようにする
    case 'range': input = html`<div class="range"><input id=${id} type="range" min=${f.min ?? 0} max=${f.max ?? 10} step=${f.step || 1} value=${v ?? ((f.min ?? 0) < 0 ? 0 : f.min ?? 0)} onInput=${e => set(Number(e.target.value))} onClick=${e => v == null && set(Number(e.target.value))} /><b>${v == null ? '—' : f.min < 0 ? sgn(v) : v}${f.unit || ''}</b></div>`; break
    case 'check': input = html`<label class="check"><input id=${id} type="checkbox" checked=${!!v} onChange=${e => set(e.target.checked)} /> ${f.text || ''}</label>`; break
    case 'stars': input = html`<${Stars} value=${v} onChange=${set} size="22px" />`; break
    case 'tags': input = html`<input id=${id} value=${Array.isArray(v) ? v.join('、') : v ?? ''} placeholder=${f.placeholder || '読点（、）やカンマで区切る'} onInput=${e => set(e.target.value)} />`; break
    case 'color': input = html`<div class="swatches">${SWATCHES.map(c => html`<button type="button" class=${v === c ? 'on' : ''} style=${{ background: c }} onClick=${() => set(c)} aria-label=${c}></button>`)}</div>`; break
    case 'info': input = html`<div class="hint">${f.text}</div>`; break
    default: input = f.list && !f.type ? html`<${ListInput} id=${id} f=${f} v=${v} set=${set} />` : html`<div class="inp-u"><input id=${id} type=${f.type || 'text'} value=${v ?? ''} min=${f.min} max=${f.max} step=${f.step} placeholder=${f.placeholder} inputmode=${f.type === 'number' ? 'decimal' : undefined} list=${f.list ? id + '_list' : undefined} onInput=${e => set(e.target.value)} />${f.unit && html`<span>${f.unit}</span>`}
      ${f.list && html`<datalist id=${id + '_list'}>${f.list.map(x => html`<option value=${x} />`)}</datalist>`}</div>`
  }
  return html`<div class=${cls('field', f.full && 'full', f.half && 'half', err && 'has-err')}>
    ${f.label && html`<label for=${id}>${f.label}</label>`}
    ${input}
    ${err && html`<div class="hint err" role="alert">⚠ ${err}</div>`}
    ${f.hint && html`<div class="hint">${f.hint}</div>`}
  </div>`
}
export const SWATCHES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948', '#52514e']

// その場で編集できる長文（ビジョンなど）
export function InlineText({ value, onSave, placeholder, multiline = true, class: c }) {
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(value || '')
  useEffect(() => { if (!edit) setV(value || '') }, [value, edit])
  if (!edit) return html`<div class=${cls('inline-text', c, !value && 'ph')} onClick=${() => setEdit(true)} title="クリックして編集">${value || placeholder}</div>`
  const done = () => { setEdit(false); if (v !== (value || '')) onSave(v) }
  return multiline
    ? html`<textarea class=${cls('inline-edit', c)} rows="3" value=${v} onInput=${e => setV(e.target.value)} onBlur=${done} ref=${el => el && !el.dataset.f && (el.dataset.f = 1, el.focus())}></textarea>`
    : html`<input class=${cls('inline-edit', c)} value=${v} onInput=${e => setV(e.target.value)} onBlur=${done} onKeyDown=${e => isEnter(e) && done()} ref=${el => el && !el.dataset.f && (el.dataset.f = 1, el.focus())} />`
}

export function Toast({ t }) {
  if (!t) return null
  return html`<div class=${cls('toast', t.kind)} role="status">${t.msg}</div>`
}

export const Section = ({ title, right, children }) => html`<div class="section"><div class="section-h"><h2>${title}</h2>${right}</div>${children}</div>`

// クイック追加（1行入力 + Enter）
export function QuickAdd({ placeholder, onAdd, button = '追加' }) {
  const [v, setV] = useState('')
  const go = () => { const s = v.trim(); if (!s) return; onAdd(s); setV('') }
  return html`<div class="quick"><input value=${v} placeholder=${placeholder} onInput=${e => setV(e.target.value)} onKeyDown=${e => isEnter(e) && go()} /><button class="btn" onClick=${go} disabled=${!v.trim()}>${button}</button></div>`
}
