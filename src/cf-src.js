// 見通しの内訳の「列」と「出どころ」「仮の前提」：年ごとの明細・月ごとのCF で同じ分け方・同じ説明を使う
import { html } from './lib.js'
import { Ref } from './pages/money-ref.js'

// 列：収入は現金で入るものだけ。会社の DC 掛金・持株会の奨励金は現金を通らないので別（積立の列）
export const CF_COLS = [
  { k: 'salary', l: '給与（額面）', g: 'in', t: '本人の給与の額面（賞与を含む）。年収シートの月給・賞与から' },
  { k: 'pension', l: '年金', g: 'in', t: '公的年金（本人・パートナー）・退職金の年金・DC の年金・保険の年金。「老後の受け取り」で選んだ受け取り方から' },
  { k: 'benefit', l: '給付', g: 'in', t: '児童手当・018サポート（子どもの誕生日から。月ごとは入金の月）' },
  { k: 'lump', l: '一時金', g: 'in', t: '退職金・DC の一時金（税を引いたあと）' },
  { k: 'inOther', l: 'その他の収入', g: 'in', other: true },
  { k: 'tax', l: '税・社保', g: 'out', t: '給与の社会保険料・所得税・住民税（額面から計算）、ふるさと納税、退職後の国民健康保険・年金にかかる税' },
  { k: 'housing', l: '住宅', g: 'out', t: '住宅ローンの返済（返済予定表）と、住宅関連費の表（管理費・修繕積立金・固定資産税など）' },
  { k: 'living', l: '生活費', g: 'out', t: '家計の実績（分類ごと）から作った生活費。子どもの分は子どもが22歳になるまで' },
  { k: 'leisure', l: 'ゆとり費', g: 'out', t: '家計の実績のうち、外食・趣味・本・タバコなど減らせる支出' },
  { k: 'insurance', l: '保険', g: 'out', t: '「リスク・保険」に登録した契約の保険料（月払いは毎月、年払いは払う月）' },
  { k: 'edu', l: '教育', g: 'out', t: '子どもの進路の設定と学費の統計から。無償化・助成で減る分は引いたあと' },
  { k: 'outOther', l: 'その他の支出', g: 'out', other: true },
]
export const cfCol = it => {
  if (it.into) return null // 会社の掛金・奨励金（現金を通らない）
  if (it.k === 'in') return it.oneoff ? 'lump' : it.self ? 'salary' : it.c === 'pension' ? 'pension' : it.benefit || it.c === 'benefit' ? 'benefit' : 'inOther'
  if (it.c === 'edu' || it.k === 'edu') return 'edu'
  return ['housing', 'living', 'leisure', 'insurance', 'tax'].includes(it.c) ? it.c : 'outOther'
}

// その他の列は、入っている項目の名前を見出しの下に出す（「その他」が何か分かるように）
export function otherNames(itemLists, k) {
  const names = new Set()
  for (const items of itemLists) for (const it of items || []) if (cfCol(it) === k) names.add(it.name.replace(/（.*$/, ''))
  return [...names]
}

const ym = s => (s || '').replace('-', '/')
// 出どころと、仮の前提（自分で確かめていない想定）なら kari に理由
export function srcOf(it, plan, { year, monthly } = {}) {
  const lb = plan.livingBook
  const y0 = plan.salary?.bonusYear || new Date().getFullYear()
  if (it.into) return { src: '会社の掛金・奨励金（現金を通らず、DC・持株会に入る）' }
  if (it.self) return { src: '年収シートの月給・賞与', kari: year > y0 && Number(plan.salary?.growth) ? `昇給 年${plan.salary.growth}%の仮定` : null }
  if (it.selfTax) return { src: '額面から計算（今の税制・料率）' }
  if (/^ふるさと納税/.test(it.name)) return { src: `前提の寄附額 年${plan.tax?.furusatoDefault ?? '—'}万（翌年の住民税で戻る）` }
  if (it.src === 'payout') return { src: '「老後の受け取り」で選んだ受け取り方' }
  if (it.src === 'policy') return { src: '「リスク・保険」の契約の年金・満期金' }
  if (it.policy) {
    const p = it.policy, known = Number(p.payMonth) || Number((p.startYm || '').slice(5, 7))
    return { src: `「リスク・保険」の契約（${p.mode === 'year' ? '年払い' : '月払い'}）`, kari: monthly && p.mode === 'year' && !known ? '払う月が分からないので1月に。「老後の受け取り」の保険の表（年払いの月）で直せます' : null }
  }
  if (it.benefit || it.c === 'benefit') return { src: '制度の額（子どもの誕生日から）' }
  if (it.c === 'edu' && it.v < 0) return { src: '無償化・助成の制度' }
  if (it.src === 'edu') return { src: '進路の設定（学費は文部科学省の調査の平均）', kari: '学費は統計の平均' }
  if (it.loan) return { src: '住宅ローンの返済予定表' }
  if (it.src === 'housing') return { src: '住宅関連費の表' }
  if (it.src === 'book') return { src: `家計の実績（${ym(lb?.from)}〜${ym(lb?.to)}）の年額${it.inflate && year > y0 ? `・物価 年${plan.inflation ?? 0}%で増やす` : ''}` }
  if (it.check === 'partnerNenkin') return { src: '制度の額（本人の退職後、パートナーが60歳になるまで）' }
  if (it.check) return { src: '見落としの一覧', kari: '一般的な目安額' }
  if (it.src === 'incomes') return { src: '「前提」の収入', kari: '前提に入れた仮の値（記録とつながっていない）' }
  if (it.src === 'expenses') return { src: '「前提」の支出', kari: '前提に入れた仮の値' }
  if (it.src === 'oneoffs') return { src: '「前提」の一時的な収支', kari: '前提に入れた仮の値' }
  if (it.src === 'event') return { src: '予定（旅・出来事）の費用' }
  if (/^もしも/.test(it.name)) return { src: 'もしもの出来事' }
  return { src: '' }
}

const N = v => (Math.round(v * 10) / 10).toLocaleString('ja-JP', { maximumFractionDigits: 1 })
// 内訳：列ごとにまとめ、項目ごとに出どころと「仮」の印
export function ItemsByCol({ items, plan, year, monthly, a = 1, extra }) {
  const by = {}
  for (const it of items || []) { const k = cfCol(it) ?? 'company'; (by[k] ||= []).push(it) }
  const cols = [...CF_COLS, { k: 'company', l: '会社から（現金を通らない）', g: 'co' }].filter(c => by[c.k]?.length)
  return html`<div class="cf-groups">${cols.map(c => {
    const list = by[c.k].sort((x, y) => Math.abs(y.v) - Math.abs(x.v))
    const tot = list.reduce((x, i) => x + i.v, 0) * a
    const sign = c.g === 'out' ? -1 : 1
    return html`<div class="cf-g"><h4><span>${c.l}</span><span class=${sign < 0 ? 'neg' : c.g === 'in' ? 'pos' : 'muted'}>${sign < 0 ? '−' : c.g === 'in' ? '+' : ''}${N(tot)}</span></h4>
      ${list.map(i => { const s = srcOf(i, plan, { year, monthly }); const v = i.v * a; return html`<div class="cf-li"><span>${i.name}${s.kari && html` <b class="kari" title=${s.kari}>仮</b>`}<small class="muted">${s.src}${s.kari ? `。${s.kari}` : ''}</small></span><span class=${cls2(c.g, v)}>${c.g === 'out' ? (v < 0 ? '+' : '−') : v < 0 ? '−' : '+'}${N(Math.abs(v))}</span></div>` })}</div>`
  })}${extra || ''}</div>`
}
const cls2 = (g, v) => (g === 'out' ? (v < 0 ? 'pos' : 'neg') : g === 'in' ? 'pos' : 'muted')

// この見通しの仮の前提（自分で確かめていない想定）の一覧
export function assumptionsOf(plan, ctx = {}) {
  const out = []
  const { profile } = ctx
  if (Number(plan.salary?.growth)) out.push({ l: `昇給 年${plan.salary.growth}%`, where: '年収シート', to: 'salary', d: `${plan.salary?.bonusYear || '今'}年の月給・賞与から毎年この率で増える` })
  const ra = profile?.retire_age
  if (ra) out.push({ l: `給与は${ra - 1}歳まで今の額のまま`, where: '設定（リタイア年齢）', to: 'settings', d: `${plan.retirement?.age ? `退職金は${plan.retirement.age}歳で受け取り、` : ''}再雇用などで給与が下がる分は入っていない` })
  if (Number(plan.inflation)) out.push({ l: `物価 年${plan.inflation}%`, where: '前提', to: 'plan', d: '生活費・ゆとり費・管理費などが毎年この率で増える' })
  for (const s of plan.incomes || []) if (s.who === 'partner' && Number(s.amount)) out.push({ l: `${s.name} 年${s.amount}万（${s.from}〜${s.to}歳）`, where: '前提（収入）', to: 'plan', d: '記録とつながっていない仮の値' })
  const keep = plan.buckets?.cash?.keep
  if (keep != null && keep !== '') out.push({ l: `手元に残す現預金 ${keep}万`, where: '前提（区分ごとの前提）', to: 'plan', d: '超えた分は毎年投信に移す（「余りを投信へ」の列）' })
  const pols = (plan.policies || []).filter(p => p.mode === 'year' && !Number(p.payMonth) && !Number((p.startYm || '').slice(5, 7)))
  if (pols.length) out.push({ l: `年払いの保険で払う月が分からないもの ${pols.length}件は1月に`, where: '老後の受け取り（保険の表）', to: 'payout', d: pols.map(p => p.name).join('・') })
  if (plan.education?.enabled) out.push({ l: '教育費は学費の統計の平均', where: '前提（教育費）', to: 'plan', d: '進路（私立・公立・塾など）は設定どおり、額は文部科学省の調査の平均' })
  return out
}
export function Assumptions({ plan, ctx }) {
  const list = assumptionsOf(plan, ctx)
  if (!list.length) return null
  return html`<details class="assume"><summary><b>仮の前提 ${list.length}件</b>：${list.map(x => x.l).join('・')}</summary>
    <table class="tbl small"><tbody>${list.map(x => html`<tr><td class="nowrap"><b class="kari">仮</b> ${x.l}</td><td class="muted">${x.d}</td><td class="nowrap muted">直す場所：${x.to ? Ref(x.to, x.where) : x.where}</td></tr>`)}</tbody></table></details>`
}

// 列の内訳を開く：開いた列を、入っている項目（名前ごと）の列に置き換える。値は行の items から足す
const baseName = n => (n || '').replace(/（.*$/, '').trim()
export function expandCols(cols, itemLists, open) {
  const out = []
  for (const c of cols) {
    if (!open[c.k] || !CF_COLS.some(x => x.k === c.k)) { out.push(c); continue }
    const tot = {}
    for (const items of itemLists) for (const it of items || []) if (cfCol(it) === c.k) { const nm = baseName(it.name); tot[nm] = (tot[nm] || 0) + Math.abs(it.v) }
    const names = Object.keys(tot).sort((a, b) => tot[b] - tot[a])
    if (!names.length) { out.push(c); continue }
    names.forEach((nm, i) => out.push({ ...c, k: `${c.k}::${nm}`, l: nm, parent: c.k, first: i === 0, nSub: names.length, other: false, t: `${c.l}の内訳：${nm}` }))
  }
  return out
}
export const subValue = (items, col) => { let v = 0; for (const it of items || []) if (cfCol(it) === col.parent && baseName(it.name) === col.l) v += it.v; return v }
// 見出し：押すと内訳を開く・閉じる。「その他」は名前を並べず「◯項目」
export function colHead(c, itemLists, open, toggle, x = '') {
  if (c.parent) return html`<th class=${cls0('num sub-col', x)} title=${c.t}>${c.first ? html`<button class="link tiny sub-close" onClick=${e => { e.stopPropagation(); toggle(c.parent) }} title="内訳を閉じる">◂ ${(CF_COLS.find(q => q.k === c.parent) || {}).l || '閉じる'}</button><br />` : ''}<span>${c.l}</span></th>`
  const canOpen = CF_COLS.some(x => x.k === c.k)
  const nm = c.other ? otherNames(itemLists, c.k) : null
  return html`<th class=${cls0('num', canOpen && 'can-open', x)} title=${(c.t || (nm || []).join('・')) + (canOpen ? '（押すと内訳の列を開く）' : '')} onClick=${canOpen ? () => toggle(c.k) : null}>${c.l}${canOpen ? html` <small class="muted">▸</small>` : ''}${nm?.length ? html`<br /><small class="muted">${nm.length}項目</small>` : ''}</th>`
}
const cls0 = (...a) => a.filter(Boolean).join(' ')
