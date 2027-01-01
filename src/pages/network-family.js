// 人脈 → 家系図。1行＝1人（ld_family_tree）。世代（gen：自分が0、親 -1、子 1）ごとに横に並べ、
// 配偶者は横の線、親子は親（2人なら2人の間）から子へ下りる線でつなぐ。
// 並べ方は「系統で分ける」（祖父の家・祖母の家などを列に分ける）と「まとめて」を選べ、系統を1つに絞れる（計算は src/familytree.js）。
// 設定の家族（ld_people）からの下書き、人脈（ld_contacts）とのつなぎもここで
import { html, useState, useMemo, useRef, useLayoutEffect, cls, uuid, todayKey } from '../lib.js'
import { api, toast } from '../store.js'
import { Card, FormModal, Empty, Stat, Tabs, useLocal } from '../ui.js'
import { BOX, parentsOf, classify, only, layout, layoutSplit, lines } from '../familytree.js'
import { Icon } from '../icons.js'

const T = 'ld_family_tree'
const GEN_LABEL = { '-4': '高祖父母の世代', '-3': '曾祖父母の世代', '-2': '祖父母の世代', '-1': '親の世代', 0: '自分の世代', 1: '子の世代', 2: '孫の世代', 3: 'ひ孫の世代' }
const genLabel = g => GEN_LABEL[g] || (g < 0 ? `${-g}代前` : `${g}代あと`)
const GENS = [-10, -9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3]

// 生年・没年（YYYY か YYYY-MM-DD）から年と年齢
const yearOf = x => { const m = String(x || '').match(/^(\d{4})/); return m ? Number(m[1]) : null }
function ageOf(birth, until) {
  const b = String(birth || ''), u = until || todayKey()
  const by = yearOf(b), uy = yearOf(u)
  if (by == null || uy == null) return null
  let a = uy - by
  if (/^\d{4}-\d{2}-\d{2}$/.test(b) && /^\d{4}-\d{2}-\d{2}$/.test(u) && u.slice(5) < b.slice(5)) a--
  return a
}
function lifeText(p) {
  const by = yearOf(p.birth), dy = yearOf(p.death)
  // 没年がわからない故人は death を「没」にしておく
  if (p.death && dy == null) return by != null ? `${by}年生・故人` : '故人'
  if (p.death && by == null) return `${dy}年没`
  if (p.death) return `${by ?? '?'}–${dy ?? '?'}${ageOf(p.birth, p.death) != null ? `（${ageOf(p.birth, p.death)}歳）` : ''}`
  // 没年が書かれていなくても、110歳を超える人は年齢を出さない（古い系図で没年が抜けている人）
  if (by != null) return ageOf(p.birth) > 110 ? `${by}年生` : `${by}年生・${ageOf(p.birth)}歳`
  return ''
}
/* ---------- 画面 ---------- */
export function FamilyTab({ s, onEditContact }) {
  const rows = s[T] || []
  const [edit, setEdit] = useState(null) // { value, link: { kind, of } }
  const [sel, setSel] = useState(null)
  const [fit, setFit] = useState(false)
  const [mode, setMode] = useLocal('network.ftMode', 'split') // split 系統で分ける・pack まとめて
  const [pickRaw, setPick] = useState('') // 1つに絞った系統
  const C = useMemo(() => { const c = classify(rows); return c && c.list.length > 1 ? c : null }, [rows])
  const pick = C?.list.some(x => x.k === pickRaw) ? pickRaw : ''
  const split = !!C && mode === 'split'
  const shown = useMemo(() => (pick ? only(rows, C, pick) : rows), [rows, C, pick])
  const L = useMemo(() => (shown.length ? (split ? layoutSplit(shown, C) : { ...layout(shown), top: BOX.top }) : null), [shown, C, split])
  const ln = useMemo(() => (L ? lines(shown, L.pos, C) : []), [shown, L, C])
  const wrap = useRef(null)
  // 横に長いので、開いたとき・並べ方を変えたときは、自分の近くから見せる
  const meId = rows.find(r => r.is_self)?.id
  useLayoutEffect(() => {
    const el = wrap.current, p = pick && C.head[pick] ? L?.pos.get(C.head[pick]) : L?.pos.get(meId)
    if (!el || !p || fit) return
    el.scrollLeft = p.x + BOX.w / 2 - el.clientWidth / 2; el.scrollTop = p.y + BOX.h / 2 - el.clientHeight / 2
  }, [split, pick, fit, !!L])
  const cur = sel && rows.find(r => r.id === sel)
  if (!rows.length) return html`<${Card}>
    <${Empty} icon="🌳" title="家系図はまだありません"
      text="自分から始めて、親・祖父母・きょうだい・配偶者・子どもを足していきます。亡くなった人や会ったことのない祖先も入れられます。設定に家族を登録していれば、そこから下書きを作れます。" />
    <div class="row-end net-start">
      ${(s.ld_people || []).length > 0 && html`<button class="btn" onClick=${() => seed(s)}>自分と設定の家族（${s.ld_people.length}人）から作る</button>`}
      <button class="btn soft" onClick=${() => setEdit({ value: { name: s.profile?.display_name || '自分', is_self: true, gen: 0, birth: s.profile?.birthday || '' } })}><${Icon} name="plus" size="16" /> 自分から始める</button>
    </div>
  <//>`
  const alive = rows.filter(r => !r.death && !(ageOf(r.birth) > 110)).length
  const self = rows.find(r => r.is_self)
  const elder = rows.filter(r => !r.death && yearOf(r.birth) != null && ageOf(r.birth) <= 110).sort((a, b) => String(a.birth).localeCompare(String(b.birth)))[0]
  const gens = [...new Set(rows.map(r => Number(r.gen) || 0))].sort((a, b) => a - b)
  const catOf = id => C?.list.find(x => x.k === C.cat.get(id))
  const catName = x => x.label + (x.who ? `（${x.who}）` : '')
  const add = (kind, of) => setEdit({ value: preset(kind, of, rows), link: { kind, of } })
  return html`
    <div class="stats">
      <${Stat} label="家系図の人" value=${`${rows.length}人`} sub=${`${gens.length}世代（${genLabel(gens[0])}〜${genLabel(gens[gens.length - 1])}）`} />
      <${Stat} label="存命" value=${`${alive}人`} sub=${`亡くなった人 ${rows.length - alive}人`} />
      ${elder && html`<${Stat} label="いちばん年上" value=${elder.name} sub=${lifeText(elder)} onClick=${() => { setSel(elder.id); setPick('') }} />`}
      <${Stat} label="人脈とつながっている" value=${`${rows.filter(r => r.contact_id).length}人`} sub="押すと最後の連絡や誕生日が見られる" />
    </div>
    <${Card} class="ft-card" title="家系図" sub="二重線は夫婦、下りる線は親子。人を押すと、その人のことと、親・配偶者・子・きょうだいを足すボタンが出ます"
      right=${html`${C && html`<${Tabs} small tabs=${[['split', '系統で分ける'], ['pack', 'まとめて']]} value=${split ? 'split' : 'pack'} onChange=${setMode} />`}
        <button class="btn ghost small" aria-pressed=${fit} onClick=${() => setFit(!fit)}>${fit ? '元の大きさ' : '全体を表示'}</button>`}>
      ${C && html`<div class="chips ft-pick" role="group" aria-label="表示する系統">
        <button class=${cls('chip', !pick && 'on')} aria-pressed=${!pick} onClick=${() => setPick('')}>すべて</button>
        ${C.list.map(x => html`<button key=${x.k} class=${cls('chip', 'ft-c-' + x.k, pick === x.k && 'on')} aria-pressed=${pick === x.k} title=${catName(x)} onClick=${() => setPick(pick === x.k ? '' : x.k)}><span class="ft-sw"></span>${x.label} <small>${x.n}人</small></button>`)}
      </div>`}
      <div class=${cls('ft-body', cur && 'open')}>
        <div ref=${wrap} class=${'ft-wrap' + (fit ? ' fit' : '')}>
          ${L.lanes && html`<div class="ft-lanes" style=${{ width: fit ? '100%' : L.W + 'px' }}>${L.lanes.map(l => { const x = C.list.find(c => c.k === l.k) || C.list.find(c => C.lane(c.k) === l.k); const t = l.k === 'S' || l.k[1] !== 'c' ? catName(x) : x.label + (C.lane('S') === l.k ? '・自分の家' : '')
            return html`<span key=${l.k} class=${'ft-c-' + l.k} title=${t} style=${{ left: l.x / L.W * 100 + '%', width: l.w / L.W * 100 + '%' }}><b>${t}</b></span>` })}</div>`}
          <svg class="ft" viewBox=${`0 0 ${L.W} ${L.H}`} width=${fit ? '100%' : L.W} height=${fit ? null : L.H} role="img" aria-label="家系図">
          ${L.lanes && L.lanes.map(l => html`<rect key=${'l' + l.k} class=${'ft-lane ft-c-' + l.k} x=${l.x} y="0" width=${l.w} height=${L.H} />`)}
          ${L.gens.flatMap((g, i) => (L.lanes ? L.lanes.filter(l => l.gens.has(g)).map(l => l.x + 8) : [4]).map(x => html`<text class="ft-gen" x=${x} y=${L.top + i * BOX.row - 8}>${genLabel(g)}</text>`))}
          ${ln.map(l => html`<path key=${l.k} class=${cls(l.cls, l.cat && 'ft-c-' + l.cat)} d=${l.d} />`)}
          ${shown.map(r => { const p = L.pos.get(r.id); if (!p) return null; const lt = lifeText(r), k = C?.cat.get(r.id)
            return html`<g key=${r.id} class=${['ft-n', r.is_self && 'me', r.death && 'dead', r.sex === 'm' && 'm', r.sex === 'f' && 'f', sel === r.id && 'on', k && 'ft-c-' + k].filter(Boolean).join(' ')}
              transform=${`translate(${p.x},${p.y})`} tabindex="0" role="button" aria-label=${`${r.name} ${lt}${k ? ' ' + catOf(r.id).label : ''}`}
              onClick=${() => setSel(r.id)} onKeyDown=${e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(r.id) } }}>
              <rect width=${BOX.w} height=${BOX.h} rx="8" />
              ${k && html`<path class="bd" d=${`M6 9V${BOX.h / 2}`} /><path class="bd b2" d=${`M6 ${BOX.h / 2}V${BOX.h - 9}`} />`}
              <text class="nm" x=${BOX.w / 2} y=${lt ? 22 : 32}>${r.death ? '故 ' : ''}${r.name.length > 9 ? r.name.slice(0, 9) + '…' : r.name}</text>
              ${lt && html`<text class="lf" x=${BOX.w / 2} y="40">${lt}</text>`}
              ${r.contact_id && html`<circle class="ct" cx=${BOX.w - 9} cy="9" r="3.5"><title>人脈とつながっている</title></circle>`}
            </g>` })}
        </svg></div>
        ${cur && html`<aside class="ft-side" aria-label=${`${cur.name}のこと`}>
          <div class="ft-side-h"><div><b>${cur.name}</b><div class="muted small">${genLabel(Number(cur.gen) || 0)}${cur.is_self ? '・自分' : ''}</div>${C && html`<div class=${'small ft-cat ft-c-' + C.cat.get(cur.id)}><span class="ft-sw"></span>${catName(catOf(cur.id))}</div>`}</div>
            <button class="icon-btn" aria-label="閉じる" onClick=${() => setSel(null)}>✕</button></div>
          <${Detail} p=${cur} rows=${rows} s=${s} onEdit=${() => setEdit({ value: cur })} onAdd=${k => add(k, cur)} onPick=${id => { setSel(id); if (!shown.some(r => r.id === id)) setPick('') }} onEditContact=${onEditContact} />
        </aside>`}
      </div>
      ${!self && html`<div class="row-end"><button class="btn soft small" onClick=${() => setEdit({ value: { name: s.profile?.display_name || '自分', is_self: true, gen: 0, birth: s.profile?.birthday || '' } })}>自分を追加</button></div>`}
    <//>
    ${edit && html`<${PersonModal} value=${edit.value} link=${edit.link} rows=${rows} s=${s} onClose=${() => setEdit(null)} onSaved=${id => setSel(id)} />`}`
}

function Detail({ p, rows, s, onEdit, onAdd, onPick, onEditContact }) {
  const name = id => rows.find(r => r.id === id)
  const ps = parentsOf(p).map(name).filter(Boolean)
  const pt = p.partner_id && name(p.partner_id)
  const kids = rows.filter(r => parentsOf(r).includes(p.id))
  const sibs = parentsOf(p).length ? rows.filter(r => r.id !== p.id && parentsOf(r).some(id => parentsOf(p).includes(id))) : []
  const c = p.contact_id && (s.ld_contacts || []).find(x => x.id === p.contact_id)
  const chips = (l) => l.map(r => html`<button class="chip" onClick=${() => onPick(r.id)}>${r.name}</button>`)
  return html`<div class="ft-detail">
    <dl class="ft-dl">
      ${lifeText(p) && html`<dt>生没</dt><dd>${lifeText(p)}</dd>`}
      ${ps.length > 0 && html`<dt>親</dt><dd class="chips">${chips(ps)}</dd>`}
      ${pt && html`<dt>配偶者</dt><dd class="chips">${chips([pt])}</dd>`}
      ${sibs.length > 0 && html`<dt>きょうだい</dt><dd class="chips">${chips(sibs)}</dd>`}
      ${kids.length > 0 && html`<dt>子</dt><dd class="chips">${chips(kids)}</dd>`}
      ${p.note && html`<dt>メモ</dt><dd class="pre">${p.note}</dd>`}
    </dl>
    <div class="ft-add">
      ${ps.length < 2 && html`<button class="btn soft small" onClick=${() => onAdd('parent')}>＋ 親</button>`}
      ${!pt && html`<button class="btn soft small" onClick=${() => onAdd('partner')}>＋ 配偶者</button>`}
      <button class="btn soft small" onClick=${() => onAdd('child')}>＋ 子</button>
      <button class="btn soft small" onClick=${() => onAdd('sibling')}>＋ きょうだい</button>
    </div>
    <div class="row-end">
      ${c && html`<button class="btn ghost small" onClick=${() => onEditContact(c)}>人脈のカードを開く</button>`}
      <button class="btn small" onClick=${onEdit}>編集</button>
    </div>
  </div>`
}

// 足す人の初めの値（続柄から世代と親を決める）
function preset(kind, of, rows) {
  const g = Number(of.gen) || 0
  if (kind === 'parent') return { gen: g - 1, partner_id: parentsOf(of)[0] || null, parent_ids: [] }
  if (kind === 'partner') return { gen: g, partner_id: of.id, parent_ids: [] }
  if (kind === 'child') return { gen: g + 1, parent_ids: [of.id, of.partner_id].filter(Boolean) }
  if (kind === 'sibling') return { gen: g, parent_ids: parentsOf(of) }
  return { gen: g, parent_ids: [] }
}

/* ---------- 追加・編集 ---------- */
function PersonModal({ value, link, rows, s, onClose, onSaved }) {
  const isNew = !value?.id
  const ps = parentsOf(value)
  const v = { name: '', sex: '', gen: 0, birth: '', death: '', partner_id: '', contact_id: '', person_id: '', note: '', is_self: false, ...value, p1: ps[0] || '', p2: ps[1] || '' }
  v.partner_id ||= ''; v.contact_id ||= ''; v.person_id ||= ''; v.sex ||= ''
  const others = rows.filter(r => r.id !== v.id)
  const opt = (l, empty = '—') => [['', empty], ...l.map(r => [r.id, `${r.name}${lifeText(r) ? `（${lifeText(r)}）` : ''}`])]
  const byGen = (x, d) => others.filter(r => (Number(r.gen) || 0) === (Number(x.gen) || 0) + d)
  const dateCheck = x => (x && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(String(x).trim()) ? '1950 か 1950-04-01 の形で' : null)
  const title = isNew ? { parent: `${link?.of?.name}の親を追加`, partner: `${link?.of?.name}の配偶者を追加`, child: `${link?.of?.name}の子を追加`, sibling: `${link?.of?.name}のきょうだいを追加` }[link?.kind] || '家系図に人を追加' : v.name
  const fields = [
    { key: 'name', label: '名前', placeholder: '例：田中 一郎／父方の祖母', check: x => (!String(x || '').trim() ? '名前を入れてください' : null) },
    { key: 'sex', label: '性別', type: 'select', options: [['', '—'], ['m', '男性'], ['f', '女性']] },
    { key: 'birth', label: '生年（年だけでも）', placeholder: '例：1950／1950-04-01', check: dateCheck },
    { key: 'death', label: '没年（存命なら空）', placeholder: '例：2020（年がわからなければ「没」）', check: x => (String(x || '').trim() === '没' ? null : dateCheck(x)) },
    { key: 'gen', label: '世代', type: 'select', numeric: true, options: GENS.map(g => [g, genLabel(g)]), hint: '自分の世代を基準に。家系図の段になります' },
    { key: 'partner_id', label: '配偶者', type: 'select', options: x => opt(byGen(x, 0)) },
    { key: 'p1', label: '親（1人目）', type: 'select', options: x => opt(byGen(x, -1)) },
    { key: 'p2', label: '親（2人目）', type: 'select', options: x => opt(byGen(x, -1).filter(r => r.id !== x.p1)) },
    { key: 'contact_id', label: '人脈の人とつなぐ', type: 'select', options: opt((s.ld_contacts || []).filter(c => !c.ended), 'つながない'), hint: 'つなぐと、人脈のカード（最後の連絡・誕生日）を開けます' },
    { key: 'person_id', label: '設定の家族とつなぐ', type: 'select', options: opt(s.ld_people || [], 'つながない') },
    { key: 'note', label: 'メモ', type: 'textarea', full: true, placeholder: '出身地・仕事・思い出・本家／分家など' },
    { key: 'is_self', type: 'check', text: 'これは自分', full: true },
  ]
  const save = async out => {
    const id = v.id || uuid()
    const row = {
      name: String(out.name).trim(), sex: out.sex || null, gen: Number(out.gen) || 0, birth: String(out.birth || '').trim(), death: String(out.death || '').trim(),
      partner_id: out.partner_id || null, parent_ids: [out.p1, out.p2].filter(Boolean), contact_id: out.contact_id || null, person_id: out.person_id || null,
      note: out.note || '', is_self: !!out.is_self,
    }
    if (isNew) await api.add(T, { id, ...row }); else await api.update(T, id, row)
    // 配偶者は両方向に
    const oldP = value.partner_id || null
    if (oldP && oldP !== row.partner_id) { const o = rows.find(r => r.id === oldP); if (o?.partner_id === id) await api.update(T, oldP, { partner_id: null }) }
    if (row.partner_id) { const o = rows.find(r => r.id === row.partner_id); if (o && o.partner_id !== id) await api.update(T, o.id, { partner_id: id }) }
    // 親を足したときは、その人の親に入れる
    if (isNew && link?.kind === 'parent') { const of = rows.find(r => r.id === link.of.id); if (of) await api.update(T, of.id, { parent_ids: [...parentsOf(of), id].slice(0, 2) }) }
    if (row.is_self) for (const r of rows) if (r.is_self && r.id !== id) await api.update(T, r.id, { is_self: false })
    onSaved?.(id)
    toast(isNew ? `${row.name}を家系図に追加しました` : '保存しました')
  }
  const remove = async () => {
    await api.remove(T, v.id)
    for (const r of rows) {
      if (r.id === v.id) continue
      const patch = {}
      if (r.partner_id === v.id) patch.partner_id = null
      if (parentsOf(r).includes(v.id)) patch.parent_ids = parentsOf(r).filter(x => x !== v.id)
      if (Object.keys(patch).length) await api.update(T, r.id, patch)
    }
  }
  return html`<${FormModal} wide title=${title} fields=${fields} value=${v} onClose=${onClose} onSave=${save} onDelete=${!isNew ? remove : null} />`
}

/* ---------- 設定の家族から下書き ---------- */
async function seed(s) {
  const people = s.ld_people || []
  const contactOf = pid => (s.ld_contacts || []).find(c => c.data?.person_id === pid)?.id || null
  const base = { sex: null, birth: '', death: '', note: '', is_self: false, partner_id: null, parent_ids: [], person_id: null, contact_id: null }
  const self = { ...base, id: uuid(), name: s.profile?.display_name || '自分', gen: 0, is_self: true, birth: s.profile?.birthday || '' }
  const mk = (p, gen) => ({ ...base, id: uuid(), name: p.name, gen, birth: p.birthday || '', person_id: p.id, contact_id: contactOf(p.id) })
  const parents = people.filter(p => p.relation === 'parent').slice(0, 2).map(p => mk(p, -1))
  if (parents.length === 2) { parents[0].partner_id = parents[1].id; parents[1].partner_id = parents[0].id }
  self.parent_ids = parents.map(p => p.id)
  const partner = people.filter(p => p.relation === 'partner').slice(0, 1).map(p => mk(p, 0))[0]
  if (partner) { self.partner_id = partner.id; partner.partner_id = self.id }
  const sibs = people.filter(p => p.relation === 'sibling').map(p => ({ ...mk(p, 0), parent_ids: self.parent_ids }))
  const kids = people.filter(p => p.relation === 'child').map(p => ({ ...mk(p, 1), parent_ids: [self.id, partner?.id].filter(Boolean) }))
  const others = people.filter(p => p.relation === 'other').map(p => mk(p, 0))
  const all = [...parents, self, ...(partner ? [partner] : []), ...sibs, ...kids, ...others].map((r, i) => ({ ...r, position: i + 1 }))
  const ok = await api.addMany(T, all)
  if (ok) toast(`${all.length}人で家系図を作りました。人を押して祖父母などを足せます`)
}
