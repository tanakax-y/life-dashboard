// お金：バランスシートの残高の記録と科目の設定
// 科目ごとに通貨（円・USD・HKD）・入れ方（金額／株数×株価）・内訳（証券口座の NISA・特定、保険の円建て・米ドル建てなど）を持てる。
// ld_balances.amount は今までどおり円換算の合計（万円）。内訳・換算レート・株数は detail に残す
import { html, useState, useMemo, todayKey, fmtDate, keyToDate, round, uuid, cls } from '../lib.js'
import { api } from '../store.js'
import { Modal } from '../ui.js'
import { latestBalances } from '../sim.js'
import { KIND_LABEL } from '../analysis.js'

export const CCYS = [['JPY', '円'], ['USD', '米ドル'], ['HKD', '香港ドル']]
const CCY_UNIT = { JPY: '万円', USD: 'USD', HKD: 'HKD' }
export const metaOf = a => a?.meta || {}
const n = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v))
const daysBetween = (a, b) => Math.round((keyToDate(b) - keyToDate(a)) / 86400000)

// 1つの入力（科目そのもの、または内訳の1行）の円換算（万円）
export function yenOf(u, x, fx) {
  const ccy = u.ccy || 'JPY', rate = ccy === 'JPY' ? 1 : n(fx?.[ccy])
  if (u.unit === 'shares') { const sh = n(x.shares), pr = n(x.price); if (sh == null || pr == null || rate == null) return null; return (sh * pr * rate) / 10000 }
  // 自宅：面積（㎡）× ㎡あたりの価格（万円）
  if (u.unit === 'area') { const ar = n(x.area) ?? n(u.area), pr = n(x.price); if (ar == null || pr == null) return null; return ar * pr }
  const v = n(x.value); if (v == null) return null
  if (ccy === 'JPY') return v
  return rate == null ? null : (v * rate) / 10000
}
// 内訳の1行がいつの値か（行ごとに日付があればそれ、なければ記録の日付）
export const lineAsOf = (b, l) => l?.as_of || b?.as_of
// 科目の単位（内訳がなければ科目そのものを1行とみなす）
export const unitsOf = a => { const m = metaOf(a); return m.lines?.length ? m.lines : [{ id: '_', name: a.name, ccy: m.ccy || 'JPY', unit: m.unit || 'amount', ...(m.area != null ? { area: m.area } : {}) }] }
export const usesFx = a => unitsOf(a).some(u => (u.ccy || 'JPY') !== 'JPY')

// 残高の記録で、内訳の数字を読む（detail がない古い記録は合計だけ）
export function detailLines(a, b) {
  if (!b?.detail) return null
  const units = unitsOf(a), d = b.detail
  return units.map(u => { const x = u.id === '_' ? d : (d.lines || []).find(l => l.id === u.id) || {}; return { ...u, ...x, yen: x.yen ?? yenOf(u, x, d.fx) } })
}
const fmtNum = (v, d = 2) => (v == null ? '' : Number(v).toLocaleString('ja-JP', { maximumFractionDigits: d }))
export function unitText(u, x) {
  const ccy = u.ccy || 'JPY'
  if (u.unit === 'shares') return `${fmtNum(x.shares, 2)}株 × ${fmtNum(x.price, 2)}${ccy === 'JPY' ? '円' : ccy}`
  if (u.unit === 'area') return `${fmtNum(x.area ?? u.area, 2)}㎡ × ${fmtNum(x.price, 2)}万円/㎡`
  if (ccy !== 'JPY') return `${fmtNum(x.value, 2)} ${ccy}`
  return ''
}

export function RecordModal({ s, onClose }) {
  const accounts = s.ld_accounts.filter(a => !a.archived)
  const lb = latestBalances(s.ld_accounts, s.ld_balances)
  const [day, setDay] = useState(todayKey())
  // 内訳・株数・レートの下書きは、科目ごとに detail のあるいちばん新しい記録から
  const lastDet = useMemo(() => { const m = {}; for (const b of s.ld_balances) if (b.detail && (!m[b.account_id] || m[b.account_id].as_of < b.as_of)) m[b.account_id] = b; return m }, [s.ld_balances])
  const lastFx = useMemo(() => { let best = null; for (const b of s.ld_balances) if (b.detail?.fx && Object.keys(b.detail.fx).length && (!best || best.as_of < b.as_of)) best = b; return best }, [s.ld_balances])
  const espp = useMemo(() => [...(s.ld_espp_months || [])].sort((a, b) => (a.ym < b.ym ? 1 : -1)).find(r => r.shares_total != null && r.price != null), [s.ld_espp_months])
  const fxNeeded = [...new Set(accounts.flatMap(a => unitsOf(a).map(u => u.ccy || 'JPY')))].filter(c => c !== 'JPY')
  const [fx, setFx] = useState(() => Object.fromEntries(fxNeeded.map(c => [c, lastFx?.detail.fx[c] ?? ''])))
  const [fxNote, setFxNote] = useState(lastFx ? `前回 ${fmtDate(lastFx.as_of)} のレート` : 'レートの記録はまだありません')
  const init = () => Object.fromEntries(accounts.map(a => {
    const units = unitsOf(a), last = lb[a.id], det = lastDet[a.id]
    const x = {}
    for (const u of units) {
      const prev = u.id === '_' ? det?.detail : (det?.detail?.lines || []).find(l => l.id === u.id)
      if (u.unit === 'shares') {
        const fromEspp = /持株/.test(a.name) && espp
        x[u.id] = { shares: prev?.shares ?? (fromEspp ? Number(espp.shares_total) : ''), price: prev?.price ?? (fromEspp ? Number(espp.price) : '') }
      } else if (u.unit === 'area') {
        const ar = prev?.area ?? u.area
        x[u.id] = { area: ar ?? '', price: prev?.price ?? (last?.amount && ar ? round(Number(last.amount) / ar, 2) : '') }
      } else if (u.id === '_' && (u.ccy || 'JPY') === 'JPY') x[u.id] = { value: last?.amount ?? '' }
      else x[u.id] = { value: prev?.value ?? '' }
    }
    return [a.id, x]
  }))
  const [v, setV] = useState(init)
  const [touched, setTouched] = useState({})
  const set = (aid, uid, patch) => { setV(o => ({ ...o, [aid]: { ...o[aid], [uid]: { ...o[aid][uid], ...patch } } })); setTouched(t => ({ ...t, [`${aid}/${uid}`]: true })) }
  const totalOf = a => { const ys = unitsOf(a).map(u => yenOf(u, v[a.id][u.id] || {}, fx)); return ys.every(y => y == null) ? null : ys.reduce((s, y) => s + (y || 0), 0) }
  // 為替：Frankfurter（欧州中央銀行の参照レート）の新しい API → 旧 API → 最新だけなら open.er-api.com の順に試す
  const rateOf = async (c, d) => {
    const latest = d >= todayKey()
    const tries = [
      [`https://api.frankfurter.dev/v1/${latest ? 'latest' : d}?base=${c}&symbols=JPY`, j => [j.rates?.JPY, j.date, '欧州中央銀行の参照レート（Frankfurter）']],
      [`https://api.frankfurter.app/${latest ? 'latest' : d}?from=${c}&to=JPY`, j => [j.rates?.JPY, j.date, '欧州中央銀行の参照レート（Frankfurter）']],
      ...(latest ? [[`https://open.er-api.com/v6/latest/${c}`, j => [j.rates?.JPY, (j.time_last_update_utc ? new Date(j.time_last_update_utc).toISOString().slice(0, 10) : todayKey()), 'ExchangeRate-API の最新レート']]] : []),
    ]
    for (const [url, pick] of tries) {
      try { const r = await fetch(url); if (!r.ok) continue; const [v, dt, src] = pick(await r.json()); if (v) return { v, dt, src } } catch (e) { /* 次を試す */ }
    }
    return null
  }
  const getFx = async () => {
    setFxNote('取得中…')
    const out = {}, miss = []
    let info = null
    for (const c of fxNeeded) { const q = await rateOf(c, day); if (q) { out[c] = round(q.v, 3); info = q } else miss.push(c) }
    if (Object.keys(out).length) setFx(f => ({ ...f, ...out }))
    setFxNote(info ? `${fmtDate(info.dt)} の${info.src}。${info.dt !== day ? '休日などでその日のレートがないため、直前の営業日の値です。' : ''}${miss.length ? `${miss.join('・')} は取得できませんでした。` : ''}直してもかまいません` : '取得できませんでした（為替のサイトにつながりません）。手で入れてください')
  }
  const save = () => {
    if (day > todayKey()) { alert('未来の日付には記録できません。記録日を直してください'); return }
    const fxUsed = Object.fromEntries(Object.entries(fx).filter(([, r]) => n(r) != null).map(([c, r]) => [c, Number(r)]))
    const rows = []
    // 数字を変えた科目だけを、この日の記録にする（変えていない科目は前回の記録のまま）
    const tAcc = a => Object.keys(touched).some(k => k.startsWith(a.id + '/'))
    for (const a of accounts) {
      if (!tAcc(a)) continue
      const total = totalOf(a); if (total == null) continue
      const units = unitsOf(a), m = metaOf(a), det = lastDet[a.id]
      const plain = !m.lines?.length && (m.ccy || 'JPY') === 'JPY' && (m.unit || 'amount') === 'amount'
      let detail = null
      if (!plain) {
        const one = u => { const x = v[a.id][u.id] || {}; return { ...(u.unit === 'shares' ? { shares: n(x.shares), price: n(x.price) } : u.unit === 'area' ? { area: n(x.area), price: n(x.price) } : { value: n(x.value) }), yen: yenOf(u, x, fx) } }
        // 内訳の行ごとの日付：変えた行はこの日、変えていない行は前回の値の日付のまま
        const asOfLine = u => { if (touched[`${a.id}/${u.id}`]) return day; const pl = (det?.detail?.lines || []).find(l => l.id === u.id); return pl && (pl.value != null || pl.shares != null || pl.area != null || pl.yen != null) ? lineAsOf(det, pl) : null }
        detail = m.lines?.length ? { lines: units.map(u => ({ id: u.id, name: u.name, ccy: u.ccy || 'JPY', unit: u.unit || 'amount', ...one(u), as_of: asOfLine(u) })) } : one(units[0])
        if (units.some(u => (u.ccy || 'JPY') !== 'JPY')) detail.fx = Object.fromEntries(units.filter(u => (u.ccy || 'JPY') !== 'JPY').map(u => [u.ccy, fxUsed[u.ccy]]))
      }
      rows.push({ account_id: a.id, as_of: day, amount: round(total, 4), ...(detail ? { detail } : {}) })
    }
    if (rows.length) api.upsertBalances(rows)
    onClose()
  }
  const age = a => { const b = lb[a.id]; if (!b) return html`<small class="muted">記録なし</small>`; const d = daysBetween(b.as_of, day); return html`<small class=${cls('rec-when', d > 35 && 'warn')} title=${d > 35 ? '1か月より前の値です。今の値に直してください' : ''}>${fmtDate(b.as_of)} の値${d > 0 ? `（${d}日前）` : ''}${b.detail ? '' : ''}</small>` }
  const lineAge = (a, u) => {
    const det = lastDet[a.id], pl = (det?.detail?.lines || []).find(l => l.id === u.id)
    if (touched[`${a.id}/${u.id}`]) return html`<small class="rec-when">${fmtDate(day)} の値にします</small>`
    if (!pl || (pl.value == null && pl.shares == null && pl.area == null)) return html`<small class="muted">記録なし</small>`
    const d0 = lineAsOf(det, pl), d = daysBetween(d0, day)
    return html`<small class=${cls('rec-when', d > 35 && 'warn')}>${fmtDate(d0)} の値${d > 0 ? `（${d}日前）` : ''}</small>`
  }
  const input = (a, u) => {
    const x = v[a.id][u.id] || {}, ccy = u.ccy || 'JPY', key = `${a.id}/${u.id}`, ed = touched[key]
    if (u.unit === 'shares') return html`<div class="rec-shares">
      <div class="inp-u"><input class=${cls(ed && 'edited')} type="number" step="any" inputmode="decimal" value=${x.shares} onInput=${e => set(a.id, u.id, { shares: e.target.value })} /><span>株</span></div>
      <div class="inp-u"><span>×</span><input class=${cls(ed && 'edited')} type="number" step="any" inputmode="decimal" value=${x.price} onInput=${e => set(a.id, u.id, { price: e.target.value })} /><span>${ccy === 'JPY' ? '円' : ccy}</span></div></div>`
    if (u.unit === 'area') return html`<div class="rec-shares">
      <div class="inp-u"><input class=${cls(ed && 'edited')} type="number" step="any" inputmode="decimal" value=${x.price} onInput=${e => set(a.id, u.id, { price: e.target.value })} /><span>万円/㎡</span></div>
      <div class="inp-u"><span>×</span><input class=${cls(ed && 'edited')} type="number" step="any" inputmode="decimal" value=${x.area} onInput=${e => set(a.id, u.id, { area: e.target.value })} /><span>㎡</span></div></div>`
    return html`<div class="inp-u"><input class=${cls(ed && 'edited')} type="number" step="any" inputmode="decimal" value=${x.value} onInput=${e => set(a.id, u.id, { value: e.target.value })} /><span>${CCY_UNIT[ccy]}</span></div>`
  }
  const yenCell = (y, a) => html`<span class="rec-yen">${y != null ? `${fmtNum(round(y, 2))}万円` : a && lb[a.id] ? html`<small class="muted" title="前回の記録（円換算の合計）">前回 ${fmtNum(round(Number(lb[a.id].amount), 2))}万円</small>` : ''}</span>`
  const grand = accounts.reduce((o, a) => { const t = totalOf(a); if (t == null) return o; if (a.kind === 'loan' || a.kind === 'debt') o.debt += t; else o.asset += t; return o }, { asset: 0, debt: 0 })
  return html`<${Modal} wide title="残高を記録" onClose=${onClose} footer=${html`<span class="muted small">資産 ${fmtNum(round(grand.asset))}万円・負債 ${fmtNum(round(grand.debt))}万円・純資産 <b>${fmtNum(round(grand.asset - grand.debt))}万円</b></span><span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>記録する</button>`}>
    <div class="rec-top">
      <div class="field"><label>記録日（この日の残高として残します）</label><input type="date" max=${todayKey()} value=${day} onInput=${e => setDay(e.target.value)} />${day > todayKey() && html`<small class="warn-t">未来の日付です。今日以前にしてください</small>`}</div>
      ${fxNeeded.length > 0 && html`<div class="field"><label>換算レート（1通貨＝何円）</label><div class="row-c" style="gap:8px;justify-content:flex-start;flex-wrap:wrap">
        ${fxNeeded.map(c => html`<div class="inp-u"><span>${c}</span><input type="number" step="any" style="width:90px" value=${fx[c]} onInput=${e => setFx({ ...fx, [c]: e.target.value })} /><span>円</span></div>`)}
        <button class="btn small ghost" onClick=${getFx}>この日のレートを取得</button></div><small class="muted">${fxNote}</small></div>`}
    </div>
    <p class="hint">各科目の下の日付が、入れてある数字がいつの値か（前回の記録）です。1か月より前のものは黄色。変えたところは色がつきます。記録されるのは数字を変えた科目だけで、変えていない科目は前回の日付のまま残ります。内訳（BEA・HSBC など）も行ごとに日付を持ちます。ローンは残高をプラスの数字で。内訳・通貨・株数×株価の入れ方は、バランスシートの科目を押して設定します。</p>
    <div class="rec-list">${accounts.map(a => {
      const units = unitsOf(a), m = metaOf(a), multi = m.lines?.length > 0, t = totalOf(a)
      return html`<div class=${cls('rec-acc', multi && 'multi')}>
        <div class="rec-row">
          <div class="rec-name"><span><i class="sw" style=${{ background: `var(--${KIND_SW[a.kind] || 's6'})` }}></i>${a.name}</span>${age(a)}</div>
          ${multi ? html`<div class="rec-sub muted small">内訳の合計</div>` : input(a, units[0])}
          ${multi || (units[0].ccy || 'JPY') !== 'JPY' || units[0].unit === 'shares' || units[0].unit === 'area' ? yenCell(t, a) : html`<span class="rec-yen"></span>`}
        </div>
        ${multi && units.map(u => html`<div class="rec-row line"><div class="rec-name"><span>${u.name}</span>${lineAge(a, u)}</div>${input(a, u)}${yenCell(yenOf(u, v[a.id][u.id] || {}, fx))}</div>`)}
      </div>`
    })}</div>
  <//>`
}
const KIND_SW = { cash: 's1', fx: 's2', invest: 's3', pension: 's7', realestate: 's4', insurance: 's5', other: 's6', loan: 's8', debt: 's2' }

// 科目の設定：名前・種類・通貨・入れ方・内訳
export function AccountModal({ value, balances = [], onClose }) {
  const m0 = metaOf(value)
  const [v, setV] = useState(() => ({ name: value.name || '', kind: value.kind || 'cash', archived: !!value.archived, ccy: m0.ccy || 'JPY', unit: m0.unit || 'amount', area: m0.area ?? '', lines: (m0.lines || []).map(l => ({ ...l })) }))
  const set = p => setV(o => ({ ...o, ...p }))
  const setLine = (i, p) => setV(o => ({ ...o, lines: o.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) }))
  const save = () => {
    const meta = { ...m0, ccy: v.ccy, unit: v.unit, lines: v.lines.filter(l => l.name.trim()) }
    if (v.unit === 'area' && n(v.area) != null) meta.area = Number(v.area); else delete meta.area
    if (!meta.lines.length) delete meta.lines
    const row = { name: v.name.trim() || '科目', kind: v.kind, archived: v.archived, meta }
    value.id ? api.update('ld_accounts', value.id, row) : api.add('ld_accounts', row)
    onClose()
  }
  const sel = (val, opts, on) => html`<select value=${val} onChange=${e => on(e.target.value)}>${opts.map(([k, l]) => html`<option value=${k} selected=${val === k}>${l}</option>`)}</select>`
  const UNITS = [['amount', '金額'], ['shares', '株数 × 株価'], ['area', '㎡ × ㎡あたりの価格']]
  return html`<${Modal} wide=${!!value.id} title=${value.id ? '科目を編集' : '科目を追加'} onClose=${onClose} footer=${html`
    ${value.id && html`<button class="btn danger ghost" onClick=${() => { if (confirm('この科目と残高の記録を削除しますか？')) { api.remove('ld_accounts', value.id); onClose() } }}>削除</button>`}
    <span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <div class="form">
      <div class="field full"><label>名前</label><input value=${v.name} placeholder="例：SBI証券" onInput=${e => set({ name: e.target.value })} /></div>
      <div class="field"><label>種類</label>${sel(v.kind, Object.entries(KIND_LABEL), k => set({ kind: k }))}</div>
      ${!v.lines.length && html`<div class="field"><label>通貨</label>${sel(v.ccy, CCYS.map(([k, l]) => [k, `${l}（${k}）`]), k => set({ ccy: k }))}</div>
        <div class="field"><label>入れ方</label>${sel(v.unit, UNITS, k => set({ unit: k, ...(k === 'area' ? { ccy: 'JPY' } : {}) }))}</div>
        ${v.unit === 'area' && html`<div class="field"><label>面積（㎡）</label><input type="number" step="any" value=${v.area} onInput=${e => set({ area: e.target.value })} /></div>`}`}
      <div class="field full"><label>内訳（任意）</label>
        <p class="muted small" style="margin:0 0 6px">口座が複数ある・円建てと米ドル建てがある、などのときに。記録の画面で内訳ごとに入れると、合計を円に直して科目の残高にします。</p>
        ${v.lines.length > 0 && html`<table class="tbl small edit"><thead><tr><th>内訳の名前</th><th>通貨</th><th>入れ方</th><th></th></tr></thead><tbody>
          ${v.lines.map((l, i) => html`<tr><td><input class="cell-in" value=${l.name} placeholder="例：NISA つみたて投資枠" onInput=${e => setLine(i, { name: e.target.value })} /></td>
            <td>${sel(l.ccy || 'JPY', CCYS, k => setLine(i, { ccy: k }))}</td><td>${sel(l.unit || 'amount', UNITS, k => setLine(i, { unit: k }))}</td>
            <td><button class="icon-btn" aria-label="削除" onClick=${() => set({ lines: v.lines.filter((_, j) => j !== i) })}>✕</button></td></tr>`)}
        </tbody></table>`}
        <button class="btn small soft" style="margin-top:6px" onClick=${() => set({ lines: [...v.lines, { id: uuid().slice(0, 8), name: '', ccy: 'JPY', unit: 'amount' }] })}>＋ 内訳を足す</button>
        ${v.lines.length > 0 && html`<small class="muted" style="display:block;margin-top:4px">内訳の名前を空にして保存すると、その行は消えます（過去の記録の内訳は残ります）</small>`}
      </div>
      <div class="field full"><label class="check"><input type="checkbox" checked=${v.archived} onChange=${e => set({ archived: e.target.checked })} /> 使わなくなった（非表示）</label></div>
    </div>
    ${value.id && html`<${BalanceHistory} a=${value} balances=${balances} />`}
  <//>`
}

// 過去の明細：この科目の残高の記録を新しい順に。日付の付け替え・金額の修正・削除ができる
function BalanceHistory({ a, balances }) {
  const [all, setAll] = useState(false)
  const rows = balances.filter(b => b.account_id === a.id).sort((x, y) => (x.as_of < y.as_of ? 1 : -1))
  if (!rows.length) return html`<h4 class="sub-h">過去の明細</h4><p class="muted small">まだ記録がありません</p>`
  const shown = all ? rows : rows.slice(0, 12)
  const moveDate = (b, d) => {
    if (!d || d === b.as_of) return
    if (d > todayKey()) { alert('未来の日付にはできません'); return }
    if (rows.some(r => r.as_of === d)) { alert(`${fmtDate(d)} にはすでに記録があります。先にそちらを削除してください`); return }
    const patch = { as_of: d }
    // 内訳で、記録日と同じ日付を持つ行はいっしょに付け替える
    if (b.detail?.lines) patch.detail = { ...b.detail, lines: b.detail.lines.map(l => (l.as_of === b.as_of ? { ...l, as_of: d } : l)) }
    api.update('ld_balances', b.id, patch)
  }
  const setAmount = (b, val) => { const x = n(val); if (x == null || x === Number(b.amount)) return; api.update('ld_balances', b.id, { amount: x }) }
  const del = b => { if (confirm(`${fmtDate(b.as_of)} の記録（${fmtNum(round(Number(b.amount), 2))}万円）を削除しますか？`)) api.remove('ld_balances', b.id) }
  return html`<h4 class="sub-h">過去の明細 <small class="muted">${rows.length}件</small></h4>
    <p class="muted small" style="margin:0 0 6px">日付・金額はその場で直せます（内訳のある記録は、記録の画面から入れ直してください）。内訳の行で日付が記録日と違うものは、その日に入れた値を引き継いでいます。</p>
    <table class="tbl small bal-hist"><thead><tr><th>記録日</th><th class="num">円換算（万円）</th><th>内訳</th><th></th></tr></thead><tbody>
      ${shown.map((b, i) => {
        const dl = b.detail ? detailLines(a, b) : null, prev = rows[i + 1]
        const dv = prev ? Number(b.amount) - Number(prev.amount) : null
        return html`<tr key=${b.id}>
          <td><input class="cell-in" type="date" max=${todayKey()} value=${b.as_of} onChange=${e => moveDate(b, e.target.value)} /></td>
          <td class="num">${b.detail ? fmtNum(round(Number(b.amount), 2)) : html`<input class="cell-in num" type="number" step="any" style="width:100px" value=${b.amount} onChange=${e => setAmount(b, e.target.value)} />`}
            ${dv != null && Math.abs(dv) >= 0.005 ? html`<br /><small class=${dv > 0 ? 'pos' : 'neg'}>${dv > 0 ? '+' : ''}${fmtNum(round(dv, 2))}</small>` : ''}</td>
          <td>${dl ? html`<div class="bh-lines">${dl.map(l => {
            const has = l.value != null || l.shares != null || l.area != null || (l.id === '_' && l.yen != null)
            const ld = l.id === '_' ? b.as_of : lineAsOf(b, (b.detail.lines || []).find(x => x.id === l.id))
            return html`<div><span>${l.id === '_' ? '' : `${l.name}：`}</span>${has ? html`${unitText(l, l)}${unitText(l, l) ? ' → ' : ''}<b>${fmtNum(round(l.yen, 2))}万円</b>${ld && ld !== b.as_of ? html` <small class="muted">（${fmtDate(ld)} の値）</small>` : ''}` : html`<small class="warn-i">記録なし（合計に入っていません）</small>`}</div>`
          })}${b.detail.fx ? html`<small class="muted">レート ${Object.entries(b.detail.fx).map(([c, r]) => `${c} ${r}円`).join('・')}</small>` : ''}</div>` : html`<small class="muted">—</small>`}</td>
          <td><button class="icon-btn" aria-label="削除" title="この記録を削除" onClick=${() => del(b)}>✕</button></td>
        </tr>`
      })}
    </tbody></table>
    ${rows.length > 12 && html`<button class="btn small ghost" style="margin-top:6px" onClick=${() => setAll(!all)}>${all ? '新しい12件だけ' : `すべて表示（${rows.length}件）`}</button>`}`
}
