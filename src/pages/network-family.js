// 人脈 → 家系図。1行＝1人（ld_family_tree）。世代（gen：自分が0、親 -1、子 1）ごとに横に並べ、
// 配偶者は横の線、親子は親（2人なら2人の間）から子へ下りる線でつなぐ。
// 設定の家族（ld_people）からの下書き、人脈（ld_contacts）とのつなぎもここで
import { html, useState, useMemo, uuid, todayKey } from '../lib.js'
import { api, toast } from '../store.js'
import { Card, FormModal, Empty, Stat } from '../ui.js'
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
const parentsOf = p => (Array.isArray(p.parent_ids) ? p.parent_ids : []).filter(Boolean)

/* ---------- 並べ方 ---------- */
const BOX = { w: 132, h: 54, gap: 18, pgap: 26, row: 96, pad: 24, top: 30 }
// 何回か並べ直す：1回目の子の位置を手がかりに、親のいない夫婦（婿・嫁の実家など）を子の真上に寄せる
function layout(rows) {
  const kidsOf = new Map()
  for (const r of rows) for (const p of parentsOf(r)) { if (!kidsOf.has(p)) kidsOf.set(p, []); kidsOf.get(p).push(r.id) }
  let L = layoutOnce(rows, null)
  for (let i = 0; i < 3; i++) {
    const hint = id => { const xs = (kidsOf.get(id) || []).map(k => L.pos.get(k)).filter(Boolean).map(q => q.x + BOX.w / 2); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null }
    L = layoutOnce(rows, hint)
  }
  return L
}
function layoutOnce(rows, hint) {
  const byId = new Map(rows.map(r => [r.id, r]))
  const gens = [...new Set(rows.map(r => Number(r.gen) || 0))].sort((a, b) => a - b)
  const pos = new Map() // id → { x（左端）, y }
  let maxX = 0
  gens.forEach((g, gi) => {
    const y = BOX.top + gi * BOX.row
    const ppl = rows.filter(r => (Number(r.gen) || 0) === g)
    // 親の真ん中（親が上に置けていれば）
    const want = r => {
      const xs = parentsOf(r).map(id => pos.get(id)).filter(Boolean).map(q => q.x + BOX.w / 2)
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null
    }
    // 単位：本人＋同じ世代の配偶者
    const seen = new Set(), units = []
    for (const r of ppl) {
      if (seen.has(r.id)) continue
      // 配偶者でつながる人をまとめる（再婚なら3人以上。前の配偶者は配偶者の欄がこの人を指している）
      const comp = [r]; seen.add(r.id)
      for (let i = 0; i < comp.length && comp.length < 5; i++) {
        const m = comp[i]
        for (const o of ppl) {
          if (seen.has(o.id)) continue
          if (o.id === m.partner_id || o.partner_id === m.id) { comp.push(o); seen.add(o.id) }
        }
      }
      let u
      if (comp.length <= 2) {
        u = comp
        // 親が上にいる人を左に（婿・嫁は右に並ぶ。自分は左）
        u.sort((a, b) => (a.is_self ? -1 : b.is_self ? 1 : 0) || (want(a) == null) - (want(b) == null) || (want(a) ?? 0) - (want(b) ?? 0))
      } else {
        // 再婚：いちばん多くつながる人を真ん中に、前の配偶者を左、今の配偶者を右に
        const deg = x => comp.filter(o => o !== x && (o.partner_id === x.id || x.partner_id === o.id)).length
        const hub = comp.slice().sort((a, b) => deg(b) - deg(a))[0]
        const rest = comp.filter(x => x !== hub)
        const cur = rest.filter(x => hub.partner_id === x.id), prev = rest.filter(x => hub.partner_id !== x.id)
        u = [...prev, hub, ...cur]
      }
      const ws = u.map(want).filter(x => x != null)
      // 親が上にいなければ、前の回の子の真ん中の上に
      const hs = hint ? u.map(x => hint(x.id)).filter(x => x != null) : []
      const hk = hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : null
      units.push({ u, key: ws.length ? Math.min(...ws) : hk, pkey: parentsOf(u.find(x => parentsOf(x).length) || u[0]).slice().sort().join(','), pos: Math.min(...u.map(x => x.position || 0)) })
    }
    units.sort((a, b) => (a.key == null) - (b.key == null) || (a.key ?? 0) - (b.key ?? 0) || a.pos - b.pos)
    // 同じ親のきょうだいをまとめて、親の真ん中の下に寄せる（重なるときは右へ押す）
    const groups = []
    for (const u of units) { const last = groups[groups.length - 1]; if (last && u.pkey && last.pkey === u.pkey) last.units.push(u); else groups.push({ pkey: u.pkey, units: [u], key: u.key }) }
    const uw = u => u.u.length * BOX.w + (u.u.length - 1) * BOX.pgap
    let cur = BOX.pad
    for (const gr of groups) {
      const width = gr.units.reduce((s, u) => s + uw(u), 0) + (gr.units.length - 1) * BOX.gap
      let x = gr.key != null ? Math.max(cur, gr.key - width / 2) : cur
      for (const u of gr.units) {
        u.u.forEach((p, i) => pos.set(p.id, { x: x + i * (BOX.w + BOX.pgap), y }))
        x += uw(u) + BOX.gap
      }
      cur = x + BOX.gap
      maxX = Math.max(maxX, x)
    }
  })
  // 親がまだ置けていない（下の世代に親がいる）ときのため、はみ出しを左に詰める
  const minX = Math.min(...[...pos.values()].map(p => p.x), BOX.pad)
  for (const p of pos.values()) p.x += BOX.pad - minX
  const W = Math.max(...[...pos.values()].map(p => p.x + BOX.w), 300) + BOX.pad
  const H = BOX.top + gens.length * BOX.row - (BOX.row - BOX.h) + BOX.pad
  return { pos, gens, W, H }
}

function lines(rows, pos) {
  const out = []
  const done = new Set()
  // 配偶者
  for (const r of rows) {
    const p = r.partner_id && pos.get(r.partner_id), a = pos.get(r.id)
    if (!p || !a || Math.abs(p.y - a.y) > 1) continue
    const k = [r.id, r.partner_id].sort().join('|'); if (done.has(k)) continue; done.add(k)
    const [l, rr] = a.x < p.x ? [a, p] : [p, a]
    out.push({ k: 'm' + k, d: `M${l.x + BOX.w} ${l.y + BOX.h / 2 - 3}H${rr.x}M${l.x + BOX.w} ${l.y + BOX.h / 2 + 3}H${rr.x}`, cls: 'ft-mar' })
  }
  // 親子：同じ親の組ごとに、親（2人なら間）から下りて横の線、子へ
  const fam = new Map()
  for (const r of rows) {
    const ps = parentsOf(r).filter(id => pos.get(id)); if (!ps.length || !pos.get(r.id)) continue
    const k = ps.slice().sort().join(','); if (!fam.has(k)) fam.set(k, { ps, kids: [] }); fam.get(k).kids.push(r.id)
  }
  for (const [k, f] of fam) {
    const pp = f.ps.map(id => pos.get(id))
    const sx = pp.reduce((s, p) => s + p.x + BOX.w / 2, 0) / pp.length
    const sy = pp.length === 2 && Math.abs(pp[0].y - pp[1].y) < 1 ? pp[0].y + BOX.h / 2 + 3 : Math.max(...pp.map(p => p.y)) + BOX.h
    const kids = f.kids.map(id => pos.get(id))
    const ky = Math.min(...kids.map(c => c.y))
    const bus = ky - 18
    const xs = kids.map(c => c.x + BOX.w / 2)
    const lo = Math.min(sx, ...xs), hi = Math.max(sx, ...xs)
    out.push({ k: 'f' + k, d: `M${sx} ${sy}V${bus}M${lo} ${bus}H${hi}${kids.map(c => `M${c.x + BOX.w / 2} ${bus}V${c.y}`).join('')}`, cls: 'ft-kid' })
  }
  return out
}

/* ---------- 画面 ---------- */
export function FamilyTab({ s, onEditContact }) {
  const rows = s[T] || []
  const [edit, setEdit] = useState(null) // { value, link: { kind, of } }
  const [sel, setSel] = useState(null)
  const [fit, setFit] = useState(false)
  const L = useMemo(() => (rows.length ? layout(rows) : null), [rows])
  const ln = useMemo(() => (L ? lines(rows, L.pos) : []), [rows, L])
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
  const add = (kind, of) => setEdit({ value: preset(kind, of, rows), link: { kind, of } })
  return html`
    <div class="stats">
      <${Stat} label="家系図の人" value=${`${rows.length}人`} sub=${`${L.gens.length}世代（${genLabel(L.gens[0])}〜${genLabel(L.gens[L.gens.length - 1])}）`} />
      <${Stat} label="存命" value=${`${alive}人`} sub=${`亡くなった人 ${rows.length - alive}人`} />
      ${elder && html`<${Stat} label="いちばん年上" value=${elder.name} sub=${lifeText(elder)} onClick=${() => setSel(elder.id)} />`}
      <${Stat} label="人脈とつながっている" value=${`${rows.filter(r => r.contact_id).length}人`} sub="押すと最後の連絡や誕生日が見られる" />
    </div>
    <${Card} class="ft-card" title="家系図" sub="二重線は夫婦、下りる線は親子。人を押すと、その人のことと、親・配偶者・子・きょうだいを足すボタンが出ます"
      right=${html`<button class="btn ghost small" aria-pressed=${fit} onClick=${() => setFit(!fit)}>${fit ? '元の大きさ' : '全体を表示'}</button>`}>
      <div class="ft-body">
        <div class=${'ft-wrap' + (fit ? ' fit' : '')}><svg class="ft" viewBox=${`0 0 ${L.W} ${L.H}`} width=${fit ? '100%' : L.W} height=${fit ? null : L.H} role="img" aria-label="家系図">
          ${L.gens.map((g, i) => html`<text class="ft-gen" x="4" y=${BOX.top + i * BOX.row - 8}>${genLabel(g)}</text>`)}
          ${ln.map(l => html`<path key=${l.k} class=${l.cls} d=${l.d} />`)}
          ${rows.map(r => { const p = L.pos.get(r.id); if (!p) return null; const lt = lifeText(r)
            return html`<g key=${r.id} class=${['ft-n', r.is_self && 'me', r.death && 'dead', r.sex === 'm' && 'm', r.sex === 'f' && 'f', sel === r.id && 'on'].filter(Boolean).join(' ')}
              transform=${`translate(${p.x},${p.y})`} tabindex="0" role="button" aria-label=${`${r.name} ${lt}`}
              onClick=${() => setSel(r.id)} onKeyDown=${e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(r.id) } }}>
              <rect width=${BOX.w} height=${BOX.h} rx="8" />
              <text class="nm" x=${BOX.w / 2} y=${lt ? 22 : 32}>${r.death ? '故 ' : ''}${r.name.length > 9 ? r.name.slice(0, 9) + '…' : r.name}</text>
              ${lt && html`<text class="lf" x=${BOX.w / 2} y="40">${lt}</text>`}
              ${r.contact_id && html`<circle class="ct" cx=${BOX.w - 9} cy="9" r="3.5"><title>人脈とつながっている</title></circle>`}
            </g>` })}
        </svg></div>
        ${cur && html`<aside class="ft-side" aria-label=${`${cur.name}のこと`}>
          <div class="ft-side-h"><div><b>${cur.name}</b><div class="muted small">${genLabel(Number(cur.gen) || 0)}${cur.is_self ? '・自分' : ''}</div></div>
            <button class="icon-btn" aria-label="閉じる" onClick=${() => setSel(null)}>✕</button></div>
          <${Detail} p=${cur} rows=${rows} s=${s} onEdit=${() => setEdit({ value: cur })} onAdd=${k => add(k, cur)} onPick=${setSel} onEditContact=${onEditContact} />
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
