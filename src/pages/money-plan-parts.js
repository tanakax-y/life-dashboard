// お金・前提：前提の地図（どの数字がどこから来て、見通しのどこに効くか）と、支出の表（自動の値と手で直す値を分ける）
import { html, useState, useMemo, uuid, man, lockIf, cls } from '../lib.js'
import { bookByCategory, defaultDest } from '../living.js'
import { Ref } from './money-ref.js'
import { Card, go } from '../ui.js'
import { Icon } from '../icons.js'
import { BalanceBars, manTick } from '../charts.js'
import { EXPENSE_TYPES } from '../sim.js'
import { CF_COLS, cfCol } from '../cf-src.js'

// 見通しの計算で、どの数字をどこで入れるか。where の tab はお金ボードのタブ
const MAP = [
  { what: '本人の給与', where: [['salary', '年収シート'], ['income', '収入と税']], how: '額面から社会保険料・所得税・住民税を計算して引く。この前提の「収入」の表の「本人・勤労」の行は使わない', key: 'salary' },
  { what: 'リタイア年齢（給与が止まる年齢）', where: [['#/settings', '設定'], ['future', '将来の見通し：もしも']], how: 'この年齢の誕生月で給与が止まる。将来の見通しのスライダーで試して「この条件で保存」すると設定に入る' },
  { what: '退職金（いくら・何歳で受け取るか）', where: [['salary', '年収シート'], ['payout', '老後の受け取り']], how: '提示額の表は年収シートと老後の受け取りで共通。会社を辞める年齢は老後の受け取りの「受け取る年齢」。リタイア年齢がそれより早ければ、リタイア年齢で受け取る' },
  { what: 'パートナー・その他の収入', where: [['plan', 'この前提：収入']], how: '手取りの年額。伸び率で毎年増える' },
  { what: '年金・退職金・DC の受け取り', where: [['payout', '老後の受け取り']], how: '受け取り方（一時金・年金・何歳から）を選ぶと、年ごとに入る' },
  { what: '生活費・ゆとり費', where: [['plan', 'この前提：支出']], how: '年額。インフレ連動の行はインフレ率で毎年増える。年齢で額を変えるなら行を分ける（「分ける」ボタン）。家計の実績から行を作ることもできる', key: 'living' },
  { what: '住宅', where: [['loan', '住宅ローン'], ['plan', 'この前提：住宅関連費']], how: 'ローンの返済予定表と、管理費・固定資産税などの表' },
  { what: '保険', where: [['#/risk/ins', 'リスク・保険'], ['payout', '老後の受け取り：保険の表']], how: 'リスク・保険に登録した契約の保険料と受け取り。見通しの前提（年払いの月・満期金など）は老後の受け取りの保険の表で' },
  { what: '子育ての給付', where: [['benefits', '子育ての給付']], how: '児童手当などの入金は収入の「給付」、無償化・助成は教育費から引く' },
  { what: '教育費', where: [['plan', 'この前提：教育費']], how: '子どもの進路から、学年ごとに自動で入る' },
  { what: '運用（利回り・積立）', where: [['plan', 'この前提：区分ごとの前提']], how: '現預金・投信・持株会・DC を別々の利回りで伸ばす' },
  { what: 'もしもの出来事', where: [['future', '将来の見通し']], how: '失業・病気・相続など。将来の見通しの下で足す' },
]

export function PlanMap({ salOn }) {
  return html`<details class="card plan-map">
    <summary><b>この前提と、ほかのタブとの関係</b><span class="muted small">　前提は、将来の見通しの計算のもとになる「保存された数字」です。開くと、どの数字をどこで入れるかの一覧</span></summary>
    <div class="plan-map-b">
      <ol class="plan-flow">
        <li><b>前提（このタブ）</b>：収入・支出・運用の数字を入れて「保存」。保存した数字で、将来の見通しを計算します。</li>
        <li><b>将来の見通しの「もしも…」</b>：前提の上に一時的に上乗せして試すだけ（例：生活費・ゆとり費 +10% は、下の支出の表の生活費・ゆとり費の行を全部まとめて1.1倍）。前提は変わりません。</li>
        <li>「この条件を前提に保存」を押したときだけ、スライダーの分が前提の数字に書き込まれ、スライダーは0に戻ります。</li>
      </ol>
      <table class="tbl small"><thead><tr><th>何の数字</th><th>どこで入れる</th><th>見通しでの使われ方</th></tr></thead>
        <tbody>${MAP.map(m => html`<tr><td><b>${m.what}</b></td>
          <td>${m.where.map(([t, l]) => (t === 'plan' ? html`<span class="tag-here">${l}</span>` : html`<a href=${t.startsWith('#') ? t : `#/money/${t}`}>${l} →</a>`))}</td>
          <td class="small">${m.how}${m.key === 'salary' && !salOn ? html` <span class="muted">（いまは月給・賞与が入っていないので、収入の表の手取りを使っています）</span>` : ''}</td></tr>`)}</tbody></table>
    </div>
  </details>`
}

// 生活費・ゆとり費の年齢ごとの形（保存前の前提で計算）
export function LivingShape({ rows, retire }) {
  const keys = [{ key: 'living', label: '生活費', color: '#e8a58c' }, { key: 'leisure', label: 'ゆとり費', color: '#f3cdb3' }]
  const brows = rows.map(r => { const v = { living: 0, leisure: 0 }; for (const i of r.items || []) { const k = cfCol(i); if (k === 'living' || k === 'leisure') v[k] += i.v } return { label: `${r.age}歳`, title: `${r.age}歳（${r.year}年）${r.age === retire ? '・リタイア' : ''}`, values: v } })
  return html`<div class="liv-shape"><div class="imp-h">この表から計算した、年齢ごとの生活費・ゆとり費（インフレ込み・万円/年）</div><${BalanceBars} keys=${keys} rows=${brows} height=${170} yFmt=${manTick} /></div>`
}

const num = v => (v === '' || v == null ? null : Number(v))
const autoOf = e => (e.book ? Number(e.auto ?? e.amount) : null)
// 万円の表示：小数第1位まで（計算の端数 21.849999… を出さない）
const f1 = v => (v == null || isNaN(v) ? '' : String(Math.round(Number(v) * 10) / 10))
// 別の表から入るので、この行は使わない：住宅ローンの住宅関連費の表・子育ての給付の保険の表
const offOf = (p, x) => (x.type === 'housing' && Array.isArray(p.housing) ? 'loan' : x.type === 'insurance' && p.policies?.length ? 'benefits' : null)

export function ExpenseTable({ s, p, upd, age, rows, retire }) {
  const [hint, setHint] = useState(false)
  // 家計の実績（直近の月・万円/年）：住宅・保険など「ほかの表で計上」に振り分けた分類も、手入力の行の参考に出す
  const months = p.livingBook?.months || 12
  const bookAct = useMemo(() => {
    if (!s) return {}
    const d = new Date(), ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const b = bookByCategory(s.ld_fin_transactions || [], s.ld_fin_categories || [], months, ym)
    const map = p.livingBook?.map || {}, o = {}
    for (const r of b.rows) { const k = map[r.id] || defaultDest(r.cat); o[k] = (o[k] || 0) + r.total * 12 / months / 10000 }
    return o
  }, [s?.ld_fin_transactions, s?.ld_fin_categories, months, p.livingBook?.map])
  // その行の実績：家計から作った行は作ったときの額、住居・保険の手入力の行は家計の「住宅」「保険」の分類の合計
  const actOf = x => (x.book ? autoOf(x) : (x.type === 'housing' || x.type === 'insurance') && bookAct[x.type] > 0.05 ? bookAct[x.type] : null)
  const usesAct = x => (x.book ? x.override == null : false)
  const set = (i, f) => upd(n => f(n.expenses[i]))
  const NI = (v, on, { w = 72, ph = '', step = 1 } = {}) => html`<input class="cell-in num" type="number" step=${step} style=${{ width: `${w}px` }} placeholder=${ph} value=${v ?? ''} onInput=${e => on(num(e.target.value))} />`
  const split = i => {
    const e = p.expenses[i]
    const a = num(prompt(`「${e.name}」を年齢で2行に分けます。何歳から別の金額にしますか？（${e.from}〜${e.to}歳のあいだ）`, String(Math.min(e.to, Math.max(e.from + 1, retire || e.from + 10)))))
    if (a == null || !(a > e.from && a <= e.to)) return
    upd(n => { const x = n.expenses[i]; const c = { ...JSON.parse(JSON.stringify(x)), id: uuid(), from: a }; x.to = a - 1; n.expenses.splice(i + 1, 0, c) })
  }
  const total = p.expenses.filter(e => (e.type === 'living' || e.type === 'leisure') && age >= e.from && age <= e.to).reduce((s, e) => s + Number(e.amount || 0), 0)
  return html`<${Card} title="支出（万円/年・いまのお金の価値で）" sub=${`いまの年齢 ${age}歳で入っている生活費・ゆとり費 ${Math.round(total)}万円/年。インフレ連動の行は、この額からインフレ率で毎年増えます。教育費・住宅ローン・保険・未来年表の出来事の費用は別の表から自動で入るので、ここには入れない`} pad=${false}
      right=${html`<button class="btn small ghost" onClick=${() => setHint(!hint)}>${hint ? '閉じる' : '使い方'}</button>`}>
    ${hint && html`<div class="hint-box">
      <p><b>黄色い欄が入力欄</b>、白い数字は自動で入った値です。<b>白い欄</b>は、ほかのタブの表から入るのでこの行は使わず、入力もできません（「〇〇より」のリンク先で変えます）。<b>「実績から」</b>は家計の明細の額（万円/年）です。家計から作った行は、「使う額」が空欄なら実績を使い、数字を入れるとそちらを使って実績に取り消し線が付きます（「↺ 実績に戻す」か空欄に戻すと実績へ）。手入力の住居・保険の行にも、家計の「住宅」「保険」の分類の実績を参考に出します（「↺ 実績の額にする」で入れられます）。実績のない手入力の行は「—」。</p>
      <p><b>年齢で額を変える</b>：行の「分ける」で同じ項目を2行にして、何歳から何歳までを分けます。例：子どもが独立したら食費を減らす → 「生活費：食費」を分けて、独立後の行の額を下げる。</p>
      <p><b>将来の見通しの「生活費・ゆとり費を増減」</b>は、この表の生活費・ゆとり費の行を全部まとめて同じ割合で増減して試すものです（毎年の伸び率ではなく、額の水準）。</p>
    </div>`}
    <${LivingShape} rows=${rows} retire=${retire} />
    <div class="tbl-wrap"><table class="tbl edit exp-tbl">
      <thead><tr><th>名前</th><th>種類</th><th class="num">実績から<br /><small>（自動）</small></th><th class="num">使う額<br /><small>（入力・直す）</small></th><th class="num">何歳から</th><th class="num">何歳まで</th><th style="text-align:center">インフレ<br />連動</th><th>出どころ</th><th></th></tr></thead>
      <tbody>${p.expenses.map((x, i) => { const au = autoOf(x), over = x.book && x.override != null, off = offOf(p, x); return html`<tr class=${cls(age > x.to && 'muted', off && 'row-from')}>${lockIf(off, html`
        <td><input class="cell-in" value=${x.name} onInput=${e => set(i, o => { o.name = e.target.value })} />${off && html`<div class="from-note">${off === 'loan' ? html`${Ref('loan')}の「住宅関連費」の表より` : html`${Ref('benefits')}の保険の表より`}（この行は使っていません）</div>`}</td>
        <td><select class="cell-in" value=${x.type} onChange=${e => set(i, o => { o.type = e.target.value })}>${Object.entries(EXPENSE_TYPES).map(([k, l]) => html`<option value=${k} selected=${x.type === k}>${l}</option>`)}</select></td>
        <td class="num">${(() => { const a = actOf(x); return a == null ? html`<span class="muted" title="家計の明細に、この行にあたる分類がありません（手入力の行）">—</span>` : html`<span class=${cls('auto-v', !usesAct(x) && 'struck')} title=${usesAct(x) ? 'この実績の額を使っています' : '右の「使う額」を使っています（実績は参考）'}>${f1(a)}</span>${!x.book && html`<div class="muted tiny">家計の${x.type === 'housing' ? '住宅' : '保険'}</div>`}` })()}</td>
        <td class="num">${x.book
          ? html`${NI(x.override, v => set(i, o => { o.auto = autoOf(o); o.override = v; o.amount = v ?? o.auto }), { ph: f1(au) })}${over && html`<button class="link tiny back-act" title="入れた額を消して、実績の額に戻す" onClick=${() => set(i, o => { o.auto = autoOf(o); o.override = null; o.amount = o.auto })}>↺ 実績に戻す</button>`}`
          : html`${NI(x.amount, v => set(i, o => { o.amount = v ?? 0 }))}${!off && actOf(x) != null && Math.abs(Number(x.amount || 0) - actOf(x)) >= 0.05 && html`<button class="link tiny back-act" title="家計の実績の額を入れる" onClick=${() => set(i, o => { o.amount = Math.round(actOf(x) * 10) / 10 })}>↺ 実績の額にする</button>`}`}</td>
        <td class="num">${NI(x.from, v => set(i, o => { o.from = v ?? 0 }), { w: 56 })}</td>
        <td class="num">${NI(x.to, v => set(i, o => { o.to = v ?? 0 }), { w: 56 })}</td>
        <td style="text-align:center"><input type="checkbox" checked=${x.inflate} onChange=${e => set(i, o => { o.inflate = e.target.checked })} /></td>
        <td class="small muted src-c" title=${x.note || ''}>${off ? '—' : x.book ? `家計の実績${x.note ? `（${x.note}）` : ''}` : '手入力'}</td>`)}
        <td class="nowrap"><button class="btn tiny ghost" title="同じ項目を年齢で2行に分ける" onClick=${() => split(i)}>分ける</button><button class="icon-btn" onClick=${() => upd(n => { n.expenses.splice(i, 1) })} aria-label="削除">✕</button></td></tr>` })}</tbody>
    </table></div>
    <div class="card-f"><button class="btn small soft" onClick=${() => upd(n => { n.expenses.push({ id: uuid(), name: '支出', type: 'other', amount: 0, from: age, to: age + 10, inflate: true }) })}><${Icon} name="plus" size="14" /> 支出を追加</button>
      <span class="muted small">年齢は本人の年齢。終わった行（いまの年齢より前）は薄く表示</span></div>
  <//>`
}

export { CF_COLS, man }
