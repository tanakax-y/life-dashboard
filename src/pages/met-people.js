// 出会った人：経歴・出来事・旅の記入画面で人を書き、人脈（ld_contacts）とつなぐ
// つながりは人脈の側だけに持つ（data.met = [{ t: 'career'|'event'|'trip', id }]）。記入した側は、それをそのつど読む
import { html, useState, fmtYM, cls, uuid, isEnter } from '../lib.js'
import { api, S, toast } from '../store.js'
import { go } from '../ui.js'
import { DOMAINS, normName } from '../network.js'
import { kindOf, roleName } from '../career.js'
import { tripTitle } from '../derived.js'

const TABLE = { career: 'ld_career', event: 'ld_events', trip: 'ld_trips' }
export const metOf = (s, t, id) => (id ? (s.ld_contacts || []).filter(c => (c.data?.met || []).some(m => m.t === t && m.id === id)) : [])
// その人と出会ったところ（消した経歴・出来事へのつながりは出さない）
export function metPlaces(s, c) {
  return (c.data?.met || []).map(m => {
    const r = (s[TABLE[m.t]] || []).find(x => x.id === m.id)
    return r && { ...m, row: r, label: m.t === 'career' ? roleName(r) : m.t === 'trip' ? tripTitle(r) : r.title }
  }).filter(Boolean)
}
export const openContact = name => { sessionStorage.setItem('ld:net.q', name); go('network', 'list') }

// つながりの既定：仕事は今の職場／前の職場、学歴は学校の仲間
const domainFor = (t, row) => (t === 'career' ? (kindOf(row) === 'edu' ? 'school' : kindOf(row) === 'other' ? 'other' : row.end_date ? 'exwork' : 'work') : t === 'trip' ? (row.kind === 'work' ? 'biz' : 'hobby') : 'friend')
const domainOfPerson = (p, t, row) => p.domain || domainFor(t, row)
// 読点・カンマ・改行で、何人かをまとめて書ける
const namesIn = x => String(x || '').split(/[、,，\n]/).map(n => n.trim().slice(0, 80)).filter(Boolean)
function withDraft(v) {
  const list = [...v.list]
  for (const name of namesIn(v.draft)) {
    if (list.some(p => normName(p.name) === normName(name))) continue
    const c = (S.ld_contacts || []).find(x => normName(x.name) === normName(name))
    list.push(c ? { id: c.id, name: c.name, org: c.org, typed: true } : { name, domain: v.domain || '' })
  }
  return { ...v, list, draft: '' }
}
export const metInit = (t, id) => ({ list: metOf(S, t, id).map(c => ({ id: c.id, name: c.name, org: c.org })), draft: '', domain: '' })
export const metField = (label = '出会った人・お世話になった人') => ({ key: 'met', label, type: 'custom', full: true, render: (v, set) => html`<${MetInput} v=${v} set=${set} />`,
  hint: '人脈に入ります。すでにいる人はつなぐだけ、いない人は新しく足します。ここから外しても、人脈からは消えません' })

function MetInput({ v, set }) {
  const [lid] = useState(() => 'met-' + uuid())
  const add = () => set(withDraft(v))
  const off = i => set({ ...v, list: v.list.filter((_, j) => j !== i) })
  const other = (p, i) => set({ ...v, list: v.list.map((x, j) => (j === i ? { name: p.name, domain: v.domain || '' } : x)) })
  const was = new Set(v.list.filter(p => p.id).map(p => p.id))
  return html`<div class="met">
    ${v.list.length > 0 && html`<ul class="met-l">${v.list.map((p, i) => html`<li class=${cls(!p.id && 'new')}><b>${p.name}</b><small class="muted">${p.id ? p.org || '人脈にいる人' : `新しく追加${p.domain ? `・${DOMAINS.find(d => d.key === p.domain)?.label}` : ''}`}</small>
      ${p.typed && html`<button type="button" class="link tiny" title="同じ名前の別の人として、新しく足す" onClick=${() => other(p, i)}>別の人</button>`}
      <button type="button" class="icon-btn sm" aria-label=${`${p.name}を外す`} onClick=${() => off(i)}>✕</button></li>`)}</ul>`}
    <div class="met-a">
      <input list=${lid} value=${v.draft} placeholder="名前（、で区切って何人でも）" aria-label="出会った人の名前" onInput=${e => set({ ...v, draft: e.target.value })} onKeyDown=${e => { if (isEnter(e)) { e.preventDefault(); add() } }} />
      <datalist id=${lid}>${(S.ld_contacts || []).filter(c => !was.has(c.id)).map(c => html`<option value=${c.name}>${c.org}</option>`)}</datalist>
      <select value=${v.domain} aria-label="どこでのつながり" onChange=${e => set({ ...v, domain: e.target.value })}><option value="">分野はおまかせ</option>${DOMAINS.map(d => html`<option value=${d.key} selected=${v.domain === d.key}>${d.label}</option>`)}</select>
      <button type="button" class="btn soft small" disabled=${!v.draft.trim()} onClick=${add}>足す</button>
    </div></div>`
}

// 記入を保存したあとに、人脈へ反映する。row は保存した経歴・出来事・旅（id つき）
export async function saveMet(t, row, value) {
  const { list } = withDraft(value), link = { t, id: row.id }
  const was = metOf(S, t, row.id), keep = new Set(list.map(p => p.id).filter(Boolean)), on = new Set(was.map(c => c.id))
  const setMet = (c, met) => api.update('ld_contacts', c.id, { data: { ...c.data, met } })
  for (const c of was) if (!keep.has(c.id)) setMet(c, c.data.met.filter(m => !(m.t === t && m.id === row.id)))
  for (const c of S.ld_contacts || []) if (keep.has(c.id) && !on.has(c.id)) setMet(c, [...(c.data?.met || []), link])
  const fresh = list.filter(p => !p.id)
  if (!fresh.length) return
  const day = t === 'event' ? row.date : t === 'trip' ? row.end_date || row.start_date : null
  const y0 = (row.start_date || row.date || '').slice(0, 4), y1 = (row.end_date || '').slice(0, 4)
  const how = t === 'career' ? `${roleName(row)}（${fmtYM(row.start_date)}〜${row.end_date ? fmtYM(row.end_date) : ''}）` : t === 'trip' ? `旅「${tripTitle(row)}」` : row.title
  const ok = await api.addMany('ld_contacts', fresh.map(p => {
    const domain = domainOfPerson(p, t, row)
    return {
      name: p.name, domain, layer: 4, roles: [], tags: [], intent: 'keep',
      // 所属は、その会社・学校の人だとわかるときだけ入れる
      org: t === 'career' && ['work', 'exwork', 'school'].includes(domain) ? row.org || '' : '',
      how_met: how,
      // 何年もの在籍では知り合った年がわからないので、1年に決まるときだけ入れる
      met_year: y0 && (t !== 'career' || y0 === y1) ? Number(y0) : null,
      last_contact: day || null, data: { met: [link] },
    }
  }))
  if (ok) toast(`人脈に${fresh.length}人を追加しました（近さは「友人・知人」で仮に入れています）`)
}

// 記入した側に出す、出会った人の一覧
export function MetPeople({ s, t, id, label = '出会い' }) {
  const ps = metOf(s, t, id)
  if (!ps.length) return null
  return html`<div class="car-k"><span>${label}</span><div class="met-n">${ps.map(c => html`<button class="link small" title="人脈で見る" onClick=${e => { e.stopPropagation(); openContact(c.name) }}>${c.name}</button>`)}</div></div>`
}
// 人脈の編集画面に出す、出会ったところ。経歴は、ここからもつなげる（その場で保存）
export function MetPlaces({ s, id }) {
  const c = (s.ld_contacts || []).find(x => x.id === id)
  if (!c) return null
  const xs = metPlaces(s, c), on = new Set(xs.map(x => x.id))
  const put = met => api.update('ld_contacts', c.id, { data: { ...c.data, met } })
  const rest = [...s.ld_career].reverse().filter(r => !on.has(r.id))
  if (!xs.length && !rest.length) return null
  return html`<div class="field full"><label>出会ったところ（経歴・出来事・旅）</label>
    ${xs.length > 0 && html`<ul class="met-l">${xs.map(x => html`<li><button type="button" class="link" onClick=${() => (x.t === 'career' ? go('career', 'history') : x.t === 'trip' ? go('travel', 'trips') : go('years', 'history'))}>${x.t === 'career' ? '💼' : x.t === 'trip' ? '✈' : '📜'} ${x.label}</button><button type="button" class="icon-btn sm" aria-label=${`${x.label}とのつながりを外す`} onClick=${() => put(c.data.met.filter(m => !(m.t === x.t && m.id === x.id)))}>✕</button></li>`)}</ul>`}
    ${rest.length > 0 && html`<select value="" aria-label="経歴とつなぐ" onChange=${e => { if (e.target.value) put([...(c.data?.met || []), { t: 'career', id: e.target.value }]); e.target.value = '' }}><option value="">＋ 経歴とつなぐ…</option>${rest.map(r => html`<option value=${r.id}>${roleName(r)}</option>`)}</select>`}</div>`
}
