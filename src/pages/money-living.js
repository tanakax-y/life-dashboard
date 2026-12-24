// お金・前提：生活費・ゆとり費を家計の実績（直近12か月）から作る
import { html, useState, useMemo, uuid, cls } from '../lib.js'
import { Ref, ChangeAt } from './money-ref.js'
import { Card, Stat } from '../ui.js'
import { bookByCategory, defaultDest, linesFromBook, LIVING_DEST } from '../living.js'

const thisYm = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const M = v => (Math.round(v / 1000) / 10).toLocaleString('ja-JP', { maximumFractionDigits: 1 })

export function LivingFromBook({ s, p, upd, age }) {
  const [months, setMonths] = useState(12)
  const book = useMemo(() => bookByCategory(s.ld_fin_transactions || [], s.ld_fin_categories || [], months, thisYm()), [s.ld_fin_transactions, s.ld_fin_categories, months])
  const map = p.livingBook?.map || {}
  const destOf = r => map[r.id] || defaultDest(r.cat)
  const setDest = (id, v) => upd(n => { n.livingBook = { ...(n.livingBook || {}), map: { ...(n.livingBook?.map || {}), [id]: v } } })
  const by = s.profile.birthday ? Number(s.profile.birthday.slice(0, 4)) : null
  const kids = (s.ld_people || []).filter(x => x.relation === 'child' && x.birthday)
  const kidsUntilAge = by && kids.length ? Math.max(...kids.map(k => Number(k.birthday.slice(0, 4)) + 22)) - by : age + 20
  const scale = 12 / months
  const rows = book.rows.map(r => ({ ...r, total: r.total * scale }))
  const lines = linesFromBook(rows, map, { age, endAge: p.endAge ?? 95, kidsUntilAge })
  const sum = d => rows.filter(r => destOf(r) === d).reduce((x, r) => x + r.total, 0)
  const cur = (p.expenses || []).filter(e => e.type === 'living' || e.type === 'leisure').reduce((x, e) => x + Number(e.amount || 0), 0)
  const apply = () => upd(n => {
    // 前に手で直した額（override）は、同じ名前の行に引き継ぐ。手入力の行（book でない）の生活費・ゆとり費は残す
    const old = Object.fromEntries((n.expenses || []).filter(e => e.book && e.override != null).map(e => [e.name, e.override]))
    // はじめて作るときは、もとの生活費・ゆとり費の行（ひとまとめの見積もり）を置き換える。2回目からは手入力の行を残す
    const hasBook = (n.expenses || []).some(e => e.book)
    const keep = (n.expenses || []).filter(e => !((e.type === 'living' || e.type === 'leisure') && (e.book || !hasBook)))
    n.expenses = [...keep, ...lines.map(l => { const ov = old[l.name] ?? null; return { id: uuid(), ...l, auto: l.amount, override: ov, amount: ov ?? l.amount } })]
    n.livingBook = { ...(n.livingBook || {}), from: book.from, to: book.to, months, appliedAt: thisYm() }
  })
  const hasBook = (p.expenses || []).some(e => e.book)
  const manual = hasBook ? (p.expenses || []).filter(e => (e.type === 'living' || e.type === 'leisure') && !e.book) : []
  const [open, setOpen] = useState(!p.livingBook?.appliedAt)
  const T = '家計の実績から、生活費・ゆとり費の行を作る'
  if (!book.rows.length) return html`<${Card} title=${T}><p class="muted small">家計の明細がまだありません（${Ref('kakei')}・${Ref('import')}で入れると、ここから生活費を作れます）。</p><//>`
  return html`<${Card} title=${T} sub=${`家計の明細の ${book.from}〜${book.to}（${months}か月${months !== 12 ? '・年額に換算' : ''}）を分類ごとに合計して、上の支出の表に「生活費：食費」のような行として入れます。${p.livingBook?.appliedAt ? `最後に入れたのは ${p.livingBook.appliedAt}（${p.livingBook.from}〜${p.livingBook.to} の実績）。` : 'まだ入れていません。'}`} pad=${false}
    right=${html`<select class="small" value=${months} onChange=${e => setMonths(Number(e.target.value))}>${[6, 12, 24].map(m => html`<option value=${m} selected=${m === months}>直近${m}か月</option>`)}</select><button class="btn small ghost" onClick=${() => setOpen(!open)}>${open ? '分類の表を閉じる' : '分類の表を開く'}</button>`}>
    <div class="stats" style="padding:0 16px 8px">
      <${Stat} label="実績の生活費（年）" value=${`${M(sum('living') + sum('kids'))}万`} sub=${html`うち子ども ${M(sum('kids'))}万（本人が${kidsUntilAge}歳まで）`} />
      <${Stat} label="実績のゆとり費（年）" value=${`${M(sum('leisure'))}万`} />
      <${Stat} label="ほかの表で入るので除く" value=${`${M(['housing', 'insurance', 'edu', 'tax'].reduce((x, d) => x + sum(d), 0))}万`} sub=${html`住宅・保険・教育・税。入れない ${M(sum('skip'))}万`} />
      <${Stat} label="いまの支出の表（生活費＋ゆとり費）" value=${`${Math.round(cur)}万`} sub=${html`実績で作り直すと ${Math.round(lines.reduce((x, l) => x + l.amount, 0) + manual.reduce((x, e) => x + Number(e.amount || 0), 0))}万`} />
    </div>
    ${open && html`<div class="tbl-wrap" style="max-height:420px"><table class="tbl small edit">
      <thead><tr><th>グループ</th><th>分類</th><th class="num">年額（万円）</th><th class="num">月平均</th><th class="num">記録のある月</th><th>見通しのどこに入れるか（変えられる）</th></tr></thead>
      <tbody>${rows.map(r => { const d = destOf(r); return html`<tr class=${cls(!['living', 'leisure', 'kids'].includes(d) && 'muted')}>
        <td class="small">${r.grp}</td><td>${r.name}</td><td class="num">${M(r.total)}</td><td class="num muted">${M(r.total / 12)}</td><td class="num muted">${r.months}</td>
        <td><select class="cell-in" value=${d} onChange=${e => setDest(r.id, e.target.value)}>${Object.entries(LIVING_DEST).map(([k, l]) => html`<option value=${k} selected=${d === k}>${l}</option>`)}</select></td></tr>` })}</tbody>
    </table></div>`}
    <div class="card-f"><span class="small muted">押すと、上の支出の表のうち「家計の実績」から作った行だけを、いまの実績で作り直します。${hasBook ? '手入力の行と、手で直した額（同じ名前の行）はそのまま残ります。' : 'はじめてなので、いまの生活費・ゆとり費の行は置き換わります。'}子どもの分は末の子が22歳になる年まで。そのあと「保存」</span><span style="flex:1"></span>
      <button class="btn small" onClick=${apply}>実績で支出の表を作り直す</button></div>
  <//>`
}
