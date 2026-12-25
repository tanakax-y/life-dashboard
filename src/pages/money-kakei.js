// お金：家計（分類 × 年・月）と毎日の支出（1日の目標と残り）。明細は円で、支出はマイナスで保存し、画面では支出を正の数で見せる
import { html, useState, useMemo, todayKey, fmtDateW, keyToDate, cls, pct, WD, isEnter } from '../lib.js'
import { api, S } from '../store.js'
import { Card, Empty, Pill, FormModal, Modal, Stat, Tabs, useLocal } from '../ui.js'
import { Icon } from '../icons.js'
import { Columns, StackedColumns, LineChart, Legend } from '../charts.js'
import { yen, ymKey, ymAdd, ymLabel, thisYm, buildMatrix, dailyTable, isDaily, finSettings, saveFinSettings, targetFor, seedCategories, catColor, applyRules, groupOf, ledger } from '../fin.js'

const SRC = { manual: '手入力', gmail: 'Gmail', mf_csv: 'MoneyForward', excel: 'Excel', sbi_csv: 'SBI', lifelog: 'LifeLog' }
const sp = v => (v ? -v : 0) // 支出を正に
const yenTick = v => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000) / 10}万` : Math.round(v).toLocaleString('ja-JP'))

export function MonthNav({ ym, onChange }) {
  return html`<div class="month-nav"><button class="icon-btn" onClick=${() => onChange(ymAdd(ym, -1))} aria-label="前の月"><${Icon} name="chevl" /></button><b>${ymLabel(ym)}</b><button class="icon-btn" onClick=${() => onChange(ymAdd(ym, 1))} aria-label="次の月"><${Icon} name="chev" /></button>${ym !== thisYm() && html`<button class="btn small ghost" onClick=${() => onChange(thisYm())}>今月</button>`}</div>`
}

function NeedCategories() {
  return html`<${Empty} icon="🧾" title="家計の分類を作りましょう" text="住宅・食費・外食などの分類（番号つき）と、毎日の支出の項目（珈琲・昼食・夕飯…）を、よく使う形でまとめて作ります。あとから名前・番号・予算を変えられます。"
    action=${html`<button class="btn" onClick=${seedCategories}>分類と項目をまとめて作る</button>`} />`
}

/* ================= 家計 ================= */
export function Kakei({ s }) {
  const cats = s.ld_fin_categories, tx = s.ld_fin_transactions
  const years = useMemo(() => [...new Set([new Date().getFullYear(), ...tx.map(t => Number(t.date.slice(0, 4)))])].sort((a, b) => b - a), [tx])
  const [year, setYear] = useState(new Date().getFullYear())
  const [drill, setDrill] = useState(null)
  const [edit, setEdit] = useState(null)
  const [catEdit, setCatEdit] = useState(false)
  const [sort, setSort] = useState({})
  const [dayMo, setDayMo] = useState(0)
  const m = useMemo(() => buildMatrix(tx, cats, year), [tx, cats, year])
  if (!cats.length) return html`<${NeedCategories} />`
  const showYears = m.years.filter(y => y <= year).slice(-5)
  const exp = m.rows.filter(r => r.cat?.kind !== 'income'), inc = m.rows.filter(r => r.cat?.kind === 'income')
  const totY = m.totals.years[year] || 0, prevY = m.totals.years[year - 1] != null ? m.totals.prev : null
  const prevLbl = m.partial ? `前年の1〜${m.partial}月比` : '前年比'
  const income = inc.reduce((a, r) => a + r.total, 0)
  // 件数は家計の集計に入る明細だけ（毎日の支出だけに出す明細は「集計外」）
  const yearTx = ledger(tx, cats).filter(t => t.date.startsWith(String(year)))
  const outN = tx.filter(t => t.date.startsWith(String(year))).length - yearTx.length
  // 月ごとの積み上げ（支出の多い6分類 + その他）
  const top = [...exp].sort((a, b) => a.total - b.total).slice(0, 6)
  const keys = [...top.map((r, i) => ({ key: r.id, label: r.cat?.name || '未分類', color: catColor(r.cat, i) })), { key: 'other', label: 'その他', color: 'var(--muted2)' }]
  const stackRows = Array.from({ length: 12 }, (_, i) => { const mo = i + 1, values = {}; for (const r of exp) { const v = sp(r.months[mo]); if (!v) continue; const k = top.includes(r) ? r.id : 'other'; values[k] = (values[k] || 0) + v } return { label: `${mo}月`, values } })
  // 年ごとの積み上げ（日・月と同じ分類で色をそろえる）
  const yearRows = m.years.map(y => { const values = {}; for (const r of exp) { const v = sp(r.years[y] || 0); if (!v) continue; const k = top.includes(r) ? r.id : 'other'; values[k] = (values[k] || 0) + v } return { label: `${String(y).slice(2)}年`, y, values } })
  // 日ごとの積み上げ（選んだ月。家計の集計に入る明細を、その日の分類ごとに）
  // 日ごと：「毎日の支出」の明細（珈琲・昼食など、日付のある明細）を項目ごとに。家計の分類は月の合計で入っているので日に分けられない
  const fset = finSettings()
  const cm = Object.fromEntries(cats.map(c => [c.id, c])), ymsDaily = new Set(tx.filter(t => t.date.startsWith(String(year)) && isDaily(t, cm)).map(t => Number(t.date.slice(5, 7))))
  const monthsIn = Array.from({ length: 12 }, (_, i) => i + 1).filter(mo => ymsDaily.has(mo))
  const dMo = monthsIn.includes(dayMo) ? dayMo : monthsIn[monthsIn.length - 1] || Number(todayKey().slice(5, 7))
  const dYm = `${year}-${String(dMo).padStart(2, '0')}`
  const dt = dailyTable(tx, cats, fset, dYm)
  const dItems = [...dt.items].sort((a, b) => (dt.colTotals[b] || 0) - (dt.colTotals[a] || 0))
  const dTop = dItems.slice(0, 6), DCOL = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s7)']
  const dKeys = [...dTop.map((k, i) => ({ key: k, label: k, color: DCOL[i] })), ...(dItems.length > 6 ? [{ key: '他の項目', label: '他の項目', color: 'var(--muted2)' }] : [])]
  const dayRows = dt.days.map((d, i) => { const values = {}; for (const [k, v] of Object.entries(d.by)) { if (v <= 0) continue; const kk = dTop.includes(k) ? k : '他の項目'; values[kk] = (values[kk] || 0) + v } return { label: `${i + 1}`, d: i + 1, values } })
  const dayTot = dt.days.map(d => d.total)
  const dayN = Math.max(1, dt.elapsed)
  const dayMed = [...dayTot.slice(0, dayN)].sort((a, b) => a - b)[Math.floor(dayN / 2)] || 0
  const chartM = { l: 34, r: 4, t: 6, b: 22 }
  // 表の並べ替え：列の見出しを押すたびに 多い順 → 少ない順 → 元の順
  const sortVal = (r, k) => { if (k === 'avg') return sp(r.avg || 0); if (k === 'diff') return r.diff == null ? -Infinity : sp(r.diff); if (k[0] === 'y') return sp(r.years[Number(k.slice(1))] || 0); return sp(r.months[Number(k.slice(1))] || 0) }
  const sorted = rows => (sort.key ? [...rows].sort((a, b) => (sortVal(b, sort.key) - sortVal(a, sort.key)) * (sort.dir === 'asc' ? -1 : 1)) : rows)
  const sortBy = k => setSort(sort.key !== k ? { key: k, dir: 'desc' } : sort.dir === 'desc' ? { key: k, dir: 'asc' } : {})
  const sh = (k, label, title) => html`<th class="num sortable" title=${title || '押すと 多い順 → 少ない順 → 元の順'} onClick=${() => sortBy(k)}>${label}${sort.key === k ? (sort.dir === 'desc' ? ' ▼' : ' ▲') : ''}</th>`
  const cell = (r, mo) => { const v = r.months[mo]; if (!v) return html`<td class="num muted">·</td>`; const over = r.cat?.budget && sp(v) > r.cat.budget; return html`<td class=${cls('num click', over && 'neg')} title=${over ? `予算 ${yen(r.cat.budget)} を超えています` : ''} onClick=${() => setDrill({ cat: r.cat, id: r.id, ym: `${year}-${String(mo).padStart(2, '0')}` })}>${yen(r.cat?.kind === 'income' ? v : sp(v), { unit: false })}</td>` }
  const row = r => html`<tr>
    <td class="sticky-c"><i class="sw" style=${{ background: catColor(r.cat) }}></i><button class="link" onClick=${() => setDrill({ cat: r.cat, id: r.id, year })}>${r.cat?.name || '未分類'}</button></td>
    ${showYears.map(y => html`<td class=${cls('num', y === year && 'b')}>${r.years[y] ? yen(r.cat?.kind === 'income' ? r.years[y] : sp(r.years[y]), { unit: false }) : ''}</td>`)}
    <td class="num">${r.avg ? yen(r.cat?.kind === 'income' ? r.avg : sp(r.avg), { unit: false }) : ''}</td>
    <td class=${cls('num', r.diff != null && r.cat?.kind !== 'income' && sp(r.diff) > 0 && 'neg')}>${r.diff == null ? '' : yen(r.cat?.kind === 'income' ? r.diff : sp(r.diff), { unit: false, sign: true })}</td>
    <td class="num muted small">${r.ratio == null ? '' : pct(r.cat?.kind === 'income' ? r.ratio : -r.ratio)}</td>
    ${Array.from({ length: 12 }, (_, i) => cell(r, i + 1))}</tr>`
  return html`
    <div class="toolbar"><${Tabs} small tabs=${years.slice(0, 8).map(y => [y, `${y}年`])} value=${year} onChange=${setYear} /><span style="flex:1"></span>
      <button class="btn small ghost" onClick=${() => setCatEdit(true)}>分類を編集</button><button class="btn small" onClick=${() => setEdit({ date: todayKey(), dir: 'out' })}><${Icon} name="plus" size="14" /> 明細</button></div>
    <div class="stats">
      <${Stat} label=${`${year}年の支出`} value=${yen(sp(totY))} delta=${prevY ? yen(sp(totY - prevY), { sign: true }) : null} good=${prevY ? sp(totY) <= sp(prevY) : null} sub=${prevY ? prevLbl : ''} />
      <${Stat} label="月平均" value=${yen(sp(totY / m.nMonths))} sub=${`${m.nMonths}か月で平均`} />
      <${Stat} label=${`${year}年の収入`} value=${income ? yen(income) : '—'} sub=${income ? `収支 ${yen(income + totY, { sign: true })}` : '給与などを入れると収支が出ます'} />
      <${Stat} label="明細の件数" value=${`${yearTx.length.toLocaleString()}件`} sub=${`未分類 ${yearTx.filter(t => !t.category_id).length}件${outN ? `・集計外 ${outN}件` : ''}`} />
    </div>
    <${Card} title="支出：日・月・年" sub=${`左：毎日の支出（珈琲・昼食など日付のある明細を項目ごとに。家計の分類は月の合計で入っているため日には分けられません）。中・右：${year}年に多い分類から6つと、その他（同じ色）`}
      right=${html`<div class="month-nav small"><button class="icon-btn" disabled=${monthsIn.indexOf(dMo) <= 0} onClick=${() => setDayMo(monthsIn[monthsIn.indexOf(dMo) - 1])} aria-label="前の月"><${Icon} name="chevl" /></button><b>${dMo}月の毎日</b><button class="icon-btn" disabled=${monthsIn.indexOf(dMo) >= monthsIn.length - 1} onClick=${() => setDayMo(monthsIn[monthsIn.indexOf(dMo) + 1])} aria-label="次の月"><${Icon} name="chev" /></button></div>`}>
      <div class="spend3">
        <div><h4 class="sub-h">${dMo}月の毎日の支出 <small class="muted">合計 ${yen(dt.spent ?? 0)}・1日の中央値 ${yen(dayMed)}${dt.target ? `・目標 1日 ${yen(dt.target)}` : ''}</small></h4>
          ${dKeys.length ? html`<${StackedColumns} legend=${false} keys=${dKeys} rows=${dayRows} height=${170} yFmt=${yenTick} margin=${chartM} every=${5} tipTitle=${r => `${dMo}月${r.d}日（${WD[new Date(year, dMo - 1, r.d).getDay()]}）`} />` : html`<div class="empty-chart">この月の毎日の支出はまだありません</div>`}
          <${Legend} items=${dKeys.map(k => ({ label: k.label, color: k.color }))} /></div>
        <div><h4 class="sub-h">${year}年の月ごと <small class="muted">月平均 ${yen(sp(totY / m.nMonths))}</small></h4>
          <${StackedColumns} legend=${false} keys=${keys} rows=${stackRows.map(r => ({ ...r, label: r.label.replace('月', '') }))} height=${170} yFmt=${yenTick} margin=${chartM} every=${1} tipTitle=${r => `${year}年${r.label}月`} />
          <${Legend} items=${keys.map(k => ({ label: k.label, color: k.color }))} /></div>
        <div><h4 class="sub-h">年ごと <small class="muted">${m.years[0]}〜${m.years[m.years.length - 1]}年</small></h4>
          <${StackedColumns} legend=${false} keys=${keys} rows=${yearRows} height=${170} yFmt=${yenTick} margin=${chartM} every=${1} tipTitle=${r => `${r.y}年`} /><div class="muted small">色は月ごとと同じ</div></div>
      </div>
    <//>
    <${Card} title="分類 × 年・月" sub="支出は正の数で表示（円）。列の見出しを押すと大きい順・小さい順に並べ替え。セルを押すと明細、分類名を押すとその年の明細。赤は月の予算超え・前年より増えた分" pad=${false}>
      <div class="tbl-wrap"><table class="tbl cf mtx">
        <thead><tr><th class="sticky-c sortable" onClick=${() => setSort({})} title="押すと元の順">分類</th>${showYears.map(y => sh('y' + y, `${y}年`))}${sh('avg', '月平均')}${sh('diff', m.partial ? '前年同期差' : '前年差', m.partial ? `今年はまだ途中なので、前年の1〜${m.partial}月と比べています（押すと並べ替え）` : '')}<th class="num">増減</th>${Array.from({ length: 12 }, (_, i) => sh('m' + (i + 1), `${i + 1}月`))}</tr></thead>
        <tbody>
          ${sorted(exp).map(row)}
          <tr class="sum"><td class="sticky-c b">支出の合計</td>${showYears.map(y => html`<td class="num b">${yen(sp(m.totals.years[y] || 0), { unit: false })}</td>`)}<td class="num b">${yen(sp(totY / m.nMonths), { unit: false })}</td><td class="num b">${prevY ? yen(sp(totY - prevY), { unit: false, sign: true }) : ''}</td><td></td>${Array.from({ length: 12 }, (_, i) => html`<td class="num b">${m.totals.months[i + 1] ? yen(sp(m.totals.months[i + 1]), { unit: false }) : ''}</td>`)}</tr>
          ${inc.length > 0 && html`<tr class="detail"><td class="sticky-c muted small" colspan=${4 + showYears.length + 12}>収入</td></tr>${sorted(inc).map(row)}`}
        </tbody>
      </table></div>
    <//>
    ${drill && html`<${DrillModal} s=${s} drill=${drill} onClose=${() => setDrill(null)} onEdit=${setEdit} />`}
    ${edit && html`<${TxModal} s=${s} value=${edit} onClose=${() => setEdit(null)} />`}
    ${catEdit && html`<${CategoriesModal} s=${s} onClose=${() => setCatEdit(false)} />`}`
}

/* ================= 明細（日付ごと・取引ごと） ================= */
export function TxBrowser({ s }) {
  const cats = s.ld_fin_categories
  const months = useMemo(() => [...new Set(s.ld_fin_transactions.map(t => t.date.slice(0, 7)))].sort().reverse(), [s.ld_fin_transactions])
  const [ym, setYm] = useState(() => months[0] || todayKey().slice(0, 7))
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [src, setSrc] = useState('')
  const [scope, setScope] = useState('all') // all | ledger | out
  const [max, setMax] = useState(300)
  const [edit, setEdit] = useState(null)
  const norm = x => String(x || '').normalize('NFKC').toLowerCase()
  const list = useMemo(() => {
    const qq = norm(q)
    return s.ld_fin_transactions.filter(t => (!ym || t.date.startsWith(ym)) && (!cat || (cat === '_none' ? !t.category_id : t.category_id === cat)) && (!src || t.source === src)
      && (scope === 'all' || (scope === 'ledger' ? !t.excluded : t.excluded))
      && (!qq || norm(`${t.merchant} ${t.memo} ${t.item} ${t.account}`).includes(qq))).sort((a, b) => (a.date === b.date ? Number(a.amount) - Number(b.amount) : a.date < b.date ? 1 : -1))
  }, [s.ld_fin_transactions, ym, q, cat, src, scope])
  const out = list.filter(t => !t.excluded && Number(t.amount) < 0).reduce((a, t) => a + Number(t.amount), 0)
  const inn = list.filter(t => !t.excluded && Number(t.amount) > 0).reduce((a, t) => a + Number(t.amount), 0)
  const srcs = [...new Set(s.ld_fin_transactions.map(t => t.source))]
  return html`
    <div class="toolbar wrap">
      <select value=${ym} onChange=${e => { setYm(e.target.value); setMax(300) }}><option value="">すべての期間</option>${months.map(m => html`<option value=${m} selected=${m === ym}>${ymLabel(m)}</option>`)}</select>
      <select value=${cat} onChange=${e => setCat(e.target.value)}><option value="">すべての分類</option><option value="_none">未分類</option>${cats.map(c => html`<option value=${c.id} selected=${c.id === cat}>${c.name}</option>`)}</select>
      <select value=${src} onChange=${e => setSrc(e.target.value)}><option value="">すべての取り込み元</option>${srcs.map(x => html`<option value=${x} selected=${x === src}>${SRC[x] || x}</option>`)}</select>
      <${Tabs} small tabs=${[['all', 'すべて'], ['ledger', '家計に入る'], ['out', '集計外']]} value=${scope} onChange=${setScope} />
      <input type="search" placeholder="店名・メモ・項目で探す" value=${q} onInput=${e => setQ(e.target.value)} style="min-width:180px" />
      <span style="flex:1"></span><button class="btn small" onClick=${() => setEdit({ date: todayKey(), dir: 'out' })}><${Icon} name="plus" size="14" /> 明細</button>
    </div>
    <div class="stats">
      <${Stat} label="件数" value=${`${list.length.toLocaleString()}件`} sub=${`集計外 ${list.filter(t => t.excluded).length}件を含む`} />
      <${Stat} label="支出（家計に入る分）" value=${yen(-out)} />
      <${Stat} label="収入・返金（家計に入る分）" value=${yen(inn)} />
    </div>
    <${Card} title=${ym ? `${ymLabel(ym)}の明細` : 'すべての明細'} sub="新しい日付から。行を押すと編集。薄い行は家計の集計に入らない明細（毎日の支出だけ・振替など）" pad=${false}>
      <${TxList} s=${s} list=${list} onEdit=${setEdit} max=${max} />
      ${list.length > max && html`<div class="row-c" style="padding:10px"><button class="btn small ghost" onClick=${() => setMax(max + 500)}>さらに 500件</button></div>`}
    <//>
    ${edit && html`<${TxModal} s=${s} value=${edit} onClose=${() => setEdit(null)} />`}`
}

function DrillModal({ s, drill, onClose, onEdit }) {
  const list = s.ld_fin_transactions.filter(t => (t.category_id || '') === (drill.id || '') && (drill.ym ? t.date.startsWith(drill.ym) : t.date.startsWith(String(drill.year)))).sort((a, b) => (a.date < b.date ? 1 : -1))
  const total = list.filter(t => !t.excluded).reduce((a, t) => a + Number(t.amount), 0)
  return html`<${Modal} wide title=${`${drill.cat?.name || '未分類'}・${drill.ym ? ymLabel(drill.ym) : drill.year + '年'}`} onClose=${onClose}>
    <p class="muted small">${list.length}件・合計 ${yen(total)}${drill.cat?.budget && drill.ym ? `（月の予算 ${yen(drill.cat.budget)}）` : ''}</p>
    <${TxList} s=${s} list=${list} onEdit=${t => { onClose(); onEdit(t) }} />
  <//>`
}
export function TxList({ s, list, onEdit, max = 300 }) {
  const catMap = Object.fromEntries(s.ld_fin_categories.map(c => [c.id, c]))
  if (!list.length) return html`<p class="muted small">明細がありません</p>`
  return html`<div class="tbl-wrap"><table class="tbl small">
    <thead><tr><th>日付</th><th>内容</th><th>分類・項目</th><th class="num">金額</th><th></th></tr></thead>
    <tbody>${list.slice(0, max).map(t => html`<tr class=${cls('click', t.excluded && 'dim')} onClick=${() => onEdit(t)}>
      <td class="nowrap">${fmtDateW(t.date)}</td><td>${t.merchant || t.memo || '—'}${t.merchant && t.memo ? html`<small class="muted"> ${t.memo}</small>` : ''}</td>
      <td class="small">${catMap[t.category_id]?.name || html`<span class="muted">未分類</span>`}${t.item ? html` <${Pill}>${t.item}<//>` : ''}</td>
      <td class=${cls('num', Number(t.amount) > 0 && 'pos')}>${yen(t.amount, { sign: true })}</td>
      <td><span class="muted small">${SRC[t.source] || t.source}${t.excluded ? '・集計外' : ''}</span></td></tr>`)}</tbody>
  </table>${list.length > max ? html`<p class="muted small">ほか ${list.length - max}件</p>` : ''}</div>`
}

export function TxModal({ s, value, onClose }) {
  const set = finSettings()
  const cats = s.ld_fin_categories.filter(c => !c.archived || c.id === value.category_id)
  const items = (set.items || []).map(i => i.name)
  const init = { ...value, amt: value.amount != null ? Math.abs(Number(value.amount)) : '', dir: value.dir || (Number(value.amount) > 0 ? 'in' : 'out') }
  return html`<${FormModal} title=${value.id ? '明細を編集' : '明細を追加'} value=${init} onClose=${onClose}
    fields=${[
      { key: 'date', label: '日付', type: 'date', check: v => (!v ? '日付を入れてください' : null) },
      { key: 'dir', label: '種類', type: 'select', options: [['out', '支出'], ['in', '収入']] },
      { key: 'amt', label: '金額', type: 'number', unit: '円', min: 0, check: v => (v === '' || v == null || Number(v) <= 0 ? '金額を入れてください' : null) },
      { key: 'category_id', label: '分類', type: 'select', nullable: true, options: [['', '未分類'], ...cats.map(c => [c.id, `${c.code ? c.code + ' ' : ''}${c.name}`])] },
      { key: 'item', label: '毎日の支出の項目', type: 'select', options: [['', '（入れない）'], ...[...new Set([...items, value.item].filter(Boolean))].map(x => [x, x])] },
      { key: 'merchant', label: '内容・店名' },
      { key: 'account', label: '支払い（カード・口座）' },
      { key: 'memo', label: 'メモ' },
      { key: 'excluded', type: 'check', text: '家計の集計に入れない（振替・立替など）', full: true },
      ...(value.source && value.source !== 'manual' ? [{ key: '_src', type: 'info', text: `取り込み元：${SRC[value.source] || value.source}` }] : []),
    ]}
    onSave=${(o, v) => { const row = { date: o.date, amount: (v.dir === 'in' ? 1 : -1) * Math.abs(Number(o.amt)), category_id: o.category_id || null, item: o.item || '', merchant: o.merchant, account: o.account, memo: o.memo, excluded: !!o.excluded }; if (value.id) api.update('ld_fin_transactions', value.id, row); else api.add('ld_fin_transactions', { ...row, source: 'manual', external_id: null }) }}
    onDelete=${value.id ? () => api.remove('ld_fin_transactions', value.id) : null} />`
}

function CategoriesModal({ s, onClose }) {
  const [edit, setEdit] = useState(null)
  const cats = s.ld_fin_categories
  const used = useMemo(() => { const m = {}; for (const t of s.ld_fin_transactions) m[t.category_id] = (m[t.category_id] || 0) + 1; return m }, [s.ld_fin_transactions])
  return html`<${Modal} wide title="家計の分類" onClose=${onClose} footer=${html`<span class="muted small" style="flex:1">番号（0001 など）は重複してもかまいません。並びは番号順ではなく作った順です</span><button class="btn small" onClick=${() => setEdit({ kind: 'expense', code: '', daily: false })}><${Icon} name="plus" size="14" /> 分類</button>`}>
    <div class="tbl-wrap"><table class="tbl small">
      <thead><tr><th>番号</th><th>名前</th><th>大分類</th><th>種類</th><th>毎日の支出</th><th class="num">月の予算</th><th class="num">明細</th></tr></thead>
      <tbody>${cats.map(c => html`<tr class=${cls('click', c.archived && 'dim')} onClick=${() => setEdit(c)}><td>${c.code}</td><td><i class="sw" style=${{ background: catColor(c) }}></i>${c.name}</td><td class="muted">${c.grp}</td><td class="muted">${{ expense: '支出', income: '収入', transfer: '振替' }[c.kind]}</td><td>${c.daily ? '✓' : ''}</td><td class="num">${c.budget ? yen(c.budget) : ''}</td><td class="num muted">${used[c.id] || ''}</td></tr>`)}</tbody>
    </table></div>
    ${edit && html`<${FormModal} title=${edit.id ? '分類を編集' : '分類を追加'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[{ key: 'code', label: '番号', placeholder: '例：0011' }, { key: 'name', label: '名前', check: v => (!String(v || '').trim() ? '名前を入れてください' : null) }, { key: 'grp', label: '大分類', placeholder: '空欄なら番号から（00=住まい・暮らし…）' },
        { key: 'kind', label: '種類', type: 'select', options: [['expense', '支出'], ['income', '収入'], ['transfer', '振替（集計しない）']] }, { key: 'budget', label: '月の予算', type: 'number', unit: '円' }, { key: 'color', label: '色', type: 'color' },
        { key: 'daily', type: 'check', text: '毎日の支出に入れる（項目をつけなくても）' }, { key: 'archived', type: 'check', text: '使わなくなった（新しい明細の選択肢から外す）' }]}
      onSave=${row => { const r = { ...row, grp: row.grp || (row.kind === 'income' ? '収入' : groupOf(row.code)) }; if (edit.id) api.update('ld_fin_categories', edit.id, r); else api.add('ld_fin_categories', r) }}
      onDelete=${edit.id ? () => api.remove('ld_fin_categories', edit.id) : null} />`}
  <//>`
}

/* ================= 毎日の支出 ================= */
// 日ごとの残り：直近30日（今日まで、月をまたぐ）か、選んだ月か
function DailyChart({ s, set, d, ym }) {
  const [mode, setMode] = useLocal('fin.dailyChart', '30d')
  const today = todayKey()
  const last30 = useMemo(() => {
    if (mode !== '30d') return []
    const cur = thisYm(), prev = ymAdd(cur, -1)
    const days = [prev, cur].flatMap(m => dailyTable(s.ld_fin_transactions, s.ld_fin_categories, set, m).days).filter(x => x.day <= today).slice(-30)
    let acc = 0
    return days.map(x => { acc += x.remain; return { ...x, acc } })
  }, [mode, s.ld_fin_transactions, s.ld_fin_categories, s.ld_fin_settings])
  const rows = mode === '30d' ? last30 : d.days.filter(x => !x.future)
  const lineKey = mode === '30d' ? 'acc' : 'monthRemain'
  const spent = rows.reduce((a, x) => a + x.total, 0), target = rows.reduce((a, x) => a + x.target, 0)
  return html`<${Card} title="日ごとの残り" sub=${mode === '30d' ? `直近30日（${rows[0] ? fmtDateW(rows[0].day) : ''}〜今日）。使った額 ${yen(spent)}／目標 ${yen(target)}・残り ${yen(target - spent, { sign: true })}` : '棒＝その日の残り（目標 − 使った額）、線＝月残（その日までの残りの累計）'}
    right=${html`<${Tabs} small tabs=${[['30d', '直近30日'], ['month', `${ymLabel(ym)}`]]} value=${mode} onChange=${setMode} />`}>
    <${Columns} data=${rows.map(x => ({ x: x.day, label: mode === '30d' ? `${Number(x.day.slice(5, 7))}/${Number(x.day.slice(8))}` : String(Number(x.day.slice(8))), value: x.remain, x0: x }))} height=${200} yFmt=${yenTick} color="var(--s3)" negColor="var(--s8)"
      tipFmt=${p => html`<b>${fmtDateW(p.x)}</b><div>使った額 ${yen(p.x0.total)}</div><div>日残 ${yen(p.x0.remain, { sign: true })}</div><div>${mode === '30d' ? '30日の残りの累計' : '月残'} ${yen(p.x0[lineKey], { sign: true })}</div>`} />
    <${LineChart} height=${120} legend=${false} xFmt=${v => { const t = new Date(v); return mode === '30d' ? `${t.getMonth() + 1}/${t.getDate()}` : `${t.getDate()}日` }} yFmt=${yenTick} refY=${[{ y: 0, label: '' }]}
      series=${[{ name: mode === '30d' ? '残りの累計' : '月残', color: 'var(--s1)', points: rows.map(x => ({ x: keyToDate(x.day).getTime(), y: x[lineKey] })) }]} />
  <//>`
}

export function Daily({ s }) {
  const [ym, setYm] = useLocal('fin.dailyYm', thisYm())
  const [day, setDay] = useState(null)
  const [edit, setEdit] = useState(null)
  const [conf, setConf] = useState(false)
  const set = finSettings()
  const d = useMemo(() => dailyTable(s.ld_fin_transactions, s.ld_fin_categories, set, ym), [s.ld_fin_transactions, s.ld_fin_categories, s.ld_fin_settings, ym])
  if (!s.ld_fin_categories.length) return html`<${NeedCategories} />`
  const today = todayKey(), td = d.days.find(x => x.day === today)
  const isCur = ym === thisYm()
  return html`
    <div class="toolbar"><${MonthNav} ym=${ym} onChange=${setYm} /><span style="flex:1"></span><button class="btn small ghost" onClick=${() => setConf(true)}>目標・項目・自動分類</button></div>
    <div class="stats">
      <${Stat} label="1日の目標" value=${yen(d.target)} sub=${`月 ${yen(d.budget)}（${d.days.length}日）`} />
      <${Stat} label=${isCur ? '今日までの残り（月残）' : '月残'} value=${yen(d.remainToDate, { sign: true })} good=${d.remainToDate >= 0} delta=${d.remainToDate >= 0 ? '目標内' : '使いすぎ'} sub=${`${d.elapsed}日分の目標 ${yen(d.budgetToDate)}`} />
      <${Stat} label="使った額（支出累計）" value=${yen(d.spent)} sub=${`1日平均 ${yen(d.elapsed ? d.spent / d.elapsed : 0)}`} />
      ${isCur && td && html`<${Stat} label="今日の残り（日残）" value=${yen(td.remain, { sign: true })} good=${td.remain >= 0} delta=${td.remain >= 0 ? 'OK' : '超過'} sub=${`今日 ${yen(td.total)} 使用`} />`}
      ${d.perDayLeft != null && html`<${Stat} label="残りの日に使える額" value=${`${yen(Math.max(0, d.perDayLeft))}/日`} sub=${`あと${d.days.length - d.elapsed}日`} />`}
    </div>
    <div class="grid g-1-2">
      <${QuickEntry} s=${s} set=${set} defaultDate=${isCur ? today : `${ym}-01`} />
      <${DailyChart} s=${s} set=${set} d=${d} ym=${ym} />
    </div>
    <${Card} title=${`${ymLabel(ym)}の毎日の支出`} sub="行を押すとその日の明細。列は項目（設定の「項目」と、明細の項目）" pad=${false}>
      <div class="tbl-wrap"><table class="tbl cf daily">
        <thead><tr><th class="sticky-c">日付</th><th class="num">目標</th>${d.items.map(k => html`<th class="num">${k}</th>`)}<th class="num">合計</th><th class="num">日残</th><th class="num">月残</th><th class="num">支出累計</th></tr></thead>
        <tbody>${d.days.map(x => { const wd = keyToDate(x.day).getDay(); return html`<tr class=${cls('click', x.day === today && 'now', x.future && 'dim')} onClick=${() => setDay(x)}>
          <td class=${cls('sticky-c nowrap', wd === 0 && 'neg', wd === 6 && 'sat')}>${Number(x.day.slice(8))}日(${WD[wd]})</td><td class="num muted">${yen(x.target, { unit: false })}</td>
          ${d.items.map(k => html`<td class="num">${x.by[k] ? yen(x.by[k], { unit: false }) : ''}</td>`)}
          <td class="num b">${x.total ? yen(x.total, { unit: false }) : ''}</td>
          <td class=${cls('num', !x.future && x.remain < 0 && 'neg')}>${x.future ? '' : yen(x.remain, { unit: false })}</td>
          <td class=${cls('num b', x.monthRemain < 0 && 'neg')}>${x.monthRemain == null ? '' : yen(x.monthRemain, { unit: false })}</td>
          <td class="num muted">${x.spent == null ? '' : yen(x.spent, { unit: false })}</td></tr>` })}
          <tr class="sum"><td class="sticky-c b">合計</td><td class="num muted">${yen(d.budget, { unit: false })}</td>${d.items.map(k => html`<td class="num b">${d.colTotals[k] ? yen(d.colTotals[k], { unit: false }) : ''}</td>`)}<td class="num b">${yen(d.spent, { unit: false })}</td><td></td><td class=${cls('num b', d.remainToDate < 0 && 'neg')}>${yen(d.remainToDate, { unit: false })}</td><td></td></tr>
        </tbody>
      </table></div>
    <//>
    ${day && html`<${Modal} wide title=${fmtDateW(day.day)} onClose=${() => setDay(null)} footer=${html`<span style="flex:1"></span><button class="btn small" onClick=${() => { const k = day.day; setDay(null); setEdit({ date: k, dir: 'out' }) }}><${Icon} name="plus" size="14" /> 明細</button>`}>
      <p class="muted small">目標 ${yen(day.target)}・使った額 ${yen(day.total)}・日残 ${yen(day.remain, { sign: true })}</p>
      <${TxList} s=${s} list=${day.list} onEdit=${t => { setDay(null); setEdit(t) }} /><//>`}
    ${edit && html`<${TxModal} s=${s} value=${edit} onClose=${() => setEdit(null)} />`}
    ${conf && html`<${DailySettings} s=${s} ym=${ym} onClose=${() => setConf(false)} />`}`
}

function QuickEntry({ s, set, defaultDate }) {
  const items = set.items || []
  const [it, setIt] = useState(items[0]?.name || '')
  const [amt, setAmt] = useState('')
  const [date, setDate] = useState(defaultDate)
  const [memo, setMemo] = useState('')
  const add = () => {
    const v = Number(amt); if (!v || v <= 0) return
    const item = items.find(x => x.name === it)
    const rule = memo ? applyRules(memo, set.rules) : null
    api.add('ld_fin_transactions', { date, amount: -Math.round(v), category_id: item?.category_id || rule?.category_id || null, item: it, merchant: memo, memo: '', account: '', source: 'manual', external_id: null, excluded: false })
    setAmt(''); setMemo('')
  }
  return html`<${Card} title="すばやく記録" sub="項目を選んで金額を入れ、Enter">
    <div class="chips">${items.map(x => html`<button class=${cls('chip', it === x.name && 'on')} onClick=${() => setIt(x.name)}>${x.name}</button>`)}</div>
    <div class="qe">
      <input type="date" value=${date} onInput=${e => setDate(e.target.value)} aria-label="日付" />
      <div class="inp-u"><input type="number" inputmode="numeric" min="0" placeholder="金額" value=${amt} onInput=${e => setAmt(e.target.value)} onKeyDown=${e => isEnter(e) && add()} aria-label="金額" /><span>円</span></div>
      <input placeholder="店名・メモ（任意）" value=${memo} onInput=${e => setMemo(e.target.value)} onKeyDown=${e => isEnter(e) && add()} aria-label="店名・メモ" />
      <button class="btn" disabled=${!Number(amt) || !it} onClick=${add}>記録</button>
    </div>
    ${!items.length && html`<p class="hint">「目標・項目・自動分類」で項目（珈琲・昼食など）を作ると、ここに並びます。</p>`}
    <p class="hint">LifeLog からも同じ表（ld_fin_transactions）に記録できるようにする予定です。</p>
  <//>`
}

function DailySettings({ s, ym, onClose }) {
  const set = finSettings()
  const cats = s.ld_fin_categories
  const [target, setTarget] = useState(set.daily_target ?? 10000)
  const [monthT, setMonthT] = useState(set.target_by_month?.[ym] ?? '')
  const [items, setItems] = useState(() => (set.items || []).map(x => ({ ...x })))
  const [rules, setRules] = useState(() => (set.rules || []).map(x => ({ ...x })))
  const catSel = (v, on) => html`<select class="cell-in" value=${v || ''} onChange=${e => on(e.target.value || null)}><option value="" selected=${!v}>未分類</option>${cats.map(c => html`<option value=${c.id} selected=${v === c.id}>${c.code ? c.code + ' ' : ''}${c.name}</option>`)}</select>`
  const save = () => {
    const tbm = { ...(set.target_by_month || {}) }; if (monthT === '' || monthT == null) delete tbm[ym]; else tbm[ym] = Number(monthT)
    saveFinSettings({ daily_target: Number(target) || 0, target_by_month: tbm, items: items.filter(x => x.name.trim()).map(x => ({ name: x.name.trim(), category_id: x.category_id || null })), rules: rules.filter(r => r.match.trim()).map(r => ({ match: r.match.trim(), category_id: r.category_id || null, item: r.item || '', regex: !!r.regex })) })
    onClose()
  }
  return html`<${Modal} wide title="毎日の支出の設定" onClose=${onClose} footer=${html`<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <div class="form">
      <div class="field"><label>1日の目標</label><div class="inp-u"><input type="number" value=${target} onInput=${e => setTarget(e.target.value)} /><span>円</span></div></div>
      <div class="field"><label>${ymLabel(ym)}だけの目標（空欄なら上と同じ）</label><div class="inp-u"><input type="number" value=${monthT} onInput=${e => setMonthT(e.target.value)} /><span>円</span></div></div>
    </div>
    <h4 class="sub-h">項目（表の列・すばやく記録のボタン）</h4>
    <table class="tbl edit"><thead><tr><th>項目</th><th>分類（家計の集計先）</th><th></th></tr></thead><tbody>
      ${items.map((x, i) => html`<tr><td><input class="cell-in" value=${x.name} onInput=${e => setItems(items.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} /></td><td>${catSel(x.category_id, v => setItems(items.map((y, j) => (j === i ? { ...y, category_id: v } : y))))}</td>
        <td class="nowrap"><button class="icon-btn" disabled=${i === 0} onClick=${() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setItems(n) }} aria-label="上へ">↑</button><button class="icon-btn" onClick=${() => setItems(items.filter((_, j) => j !== i))} aria-label="削除">✕</button></td></tr>`)}
    </tbody></table>
    <button class="btn small soft" onClick=${() => setItems([...items, { name: '', category_id: null }])}><${Icon} name="plus" size="14" /> 項目</button>
    <h4 class="sub-h">自動分類（店名に含まれる文字 → 分類・項目）</h4>
    <p class="hint">Gmail・MoneyForward から取り込むときと、すばやく記録で店名を入れたときに使います。上から順に最初に合ったものを使います。</p>
    <table class="tbl edit"><thead><tr><th>店名に含まれる文字</th><th>分類</th><th>項目</th><th>正規表現</th><th></th></tr></thead><tbody>
      ${rules.map((r, i) => html`<tr><td><input class="cell-in" value=${r.match} placeholder="例：AMAZON" onInput=${e => setRules(rules.map((y, j) => (j === i ? { ...y, match: e.target.value } : y)))} /></td><td>${catSel(r.category_id, v => setRules(rules.map((y, j) => (j === i ? { ...y, category_id: v } : y))))}</td>
        <td><select class="cell-in" value=${r.item || ''} onChange=${e => setRules(rules.map((y, j) => (j === i ? { ...y, item: e.target.value } : y)))}><option value="">（なし）</option>${items.map(x => html`<option value=${x.name} selected=${r.item === x.name}>${x.name}</option>`)}</select></td>
        <td><input type="checkbox" checked=${!!r.regex} onChange=${e => setRules(rules.map((y, j) => (j === i ? { ...y, regex: e.target.checked } : y)))} /></td>
        <td><button class="icon-btn" onClick=${() => setRules(rules.filter((_, j) => j !== i))} aria-label="削除">✕</button></td></tr>`)}
    </tbody></table>
    <button class="btn small soft" onClick=${() => setRules([...rules, { match: '', category_id: null, item: '' }])}><${Icon} name="plus" size="14" /> ルール</button>
  <//>`
}
