// お金：子育ての給付（国・東京都・江東区）を子どもの誕生日から月ごとに出し、家計の明細の入金と照らす。保険の契約の表（保険料・年金・満期金）は老後の受け取りのタブに
import { html, useState, useMemo, uuid, cls } from '../lib.js'
import { Ref, ChangeAt } from './money-ref.js'
import { Card, Stat, Tabs, useLocal, go } from '../ui.js'
import { StackedColumns } from '../charts.js'
import { BENEFITS, benefitCfg, benefitFlows, benefitsByYear } from '../benefits.js'
import { DED_LABEL, policyFlows, lifeInsFromPolicies, EXTRA_KEYS, RECORD_KEYS } from '../policies.js'
import { useFin } from '../store.js'
import { W, savePlan } from './money-income.js'
import { Impact } from './money-impact.js'
import { computeSim } from '../derived.js'

const ymNow = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const ymAdd = (s, n) => { const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)) - 1 + n; return `${y + Math.floor(m / 12)}-${String(((m % 12) + 12) % 12 + 1).padStart(2, '0')}` }
const yen = v => `${Math.round(v).toLocaleString('ja-JP')}円`

export function Benefits({ s, sim }) {
  // 制度の設定は下書き（保存するまで見通しは変わらない）。保存前に、見通しがどう変わるかをパネルで出す
  const [cfg, setCfg0] = useState(() => JSON.parse(JSON.stringify(sim.plan.benefits || {})))
  const [dirty, setDirty] = useState(false)
  const plan = useMemo(() => ({ ...sim.plan, benefits: cfg }), [sim.plan, cfg])
  const trial = useMemo(() => (dirty ? computeSim(s, plan, { mc: false }) : null), [dirty, plan, s.ld_people, s.ld_accounts, s.ld_balances, s.ld_loans])
  const saveCfg = () => { savePlan(sim, p => { p.benefits = cfg }); setDirty(false) }
  const resetCfg = () => { setCfg0(JSON.parse(JSON.stringify(sim.plan.benefits || {}))); setDirty(false) }
  const cur = ymNow(), Y = Number(cur.slice(0, 4))
  const finReady = useFin()
  const flows = useMemo(() => benefitFlows(plan, s.ld_people, ymAdd(cur, -12), ymAdd(cur, 24)), [plan, s.ld_people])
  const byYear = useMemo(() => benefitsByYear(plan, s.ld_people, Y, Y + 20), [plan, s.ld_people])
  // 家計の明細の入金と照らす（同じ月・制度の名前に合う入金）
  const tx = finReady ? (s.ld_fin_transactions || []) : []
  const got = p => { const b = BENEFITS.find(x => x.id === p.id); if (!b?.match) return null; return tx.find(t => Number(t.amount) > 0 && t.date?.slice(0, 7) === p.ym && b.match.test(`${t.merchant || ''}${t.item || ''}${t.memo || ''}`)) }
  // 同じ月・同じ制度は子どもをまとめて1行に
  const grouped = Object.values(flows.pays.reduce((o, p) => { const k = `${p.ym}|${p.id}`; const g = (o[k] ||= { ...p, amount: 0, child: [] }); g.amount += p.amount; g.child.push(p.child); return o }, {})).map(g => ({ ...g, child: g.child.join('・') }))
  const past = grouped.filter(p => p.ym < cur && p.ym >= ymAdd(cur, -12)), next = grouped.filter(p => p.ym >= cur)
  const yrs = Object.keys(byYear).map(Number).sort((a, b) => a - b)
  const setCfg = (id, patch) => { setCfg0(c => ({ ...c, [id]: { ...(c[id] || {}), ...patch } })); setDirty(true) }
  const total12 = next.filter(p => p.ym < ymAdd(cur, 12)).reduce((x, p) => x + p.amount, 0)
  if (!flows.kids.length) return html`<${Card} title="子育ての給付">${html`<p class="small">家族に子ども（誕生日つき）を登録すると、児童手当・018サポートなどが月ごとに出ます。</p>`}<//>`
  return html`
    <div class="stats">
      <${Stat} label="これから12か月の給付" value=${`${W(total12, 1)}万円`} sub=${`児童手当・018サポートなど（${flows.kids.map(k => k.name).join('・')}）`} />
      <${Stat} label=${`${Y}年の給付（入金＋払わずに済む額）`} value=${`${W((byYear[Y]?.income || 0) + (byYear[Y]?.saving || 0), 1)}万円`} sub=${`入金 ${W(byYear[Y]?.income || 0, 1)}万・無償化や助成で払わずに済む額 ${W(byYear[Y]?.saving || 0, 1)}万`} />
      <${Stat} label="18歳までの合計（これから）" value=${`${W(yrs.reduce((x, y) => x + byYear[y].income + byYear[y].saving, 0), 0)}万円`} sub="制度が今のまま続いた場合" />
    </div>
    ${dirty ? html`<div class="savebar on"><span>保存していない変更があります</span><span style="flex:1"></span><button class="btn ghost small" onClick=${resetCfg}>元に戻す</button><button class="btn small" onClick=${saveCfg}>保存</button></div>
      <${Impact} aLabel="保存済みの制度の設定" bLabel="いま画面で直している設定" a=${sim.det} b=${trial.det} retire=${s.profile.retire_age || 65} title="保存していない変更で、将来のお金がどう変わるか" note="入金は収入の「給付」に、無償化・助成で払わずに済む額は「教育」の支出を減らす形で効きます。「保存」で「後」が見通しになります" />`
      : html`<div class="note-line">制度のチェックや額を変えると、保存する前に、将来のお金（年ごとの収支・金融資産）がどう変わるかがここに出ます。入金は${Ref('future')}の収入の「給付」の列に、払わずに済む額は「教育」の支出から引いて入っています。</div>`}
    <div class="grid g-2">
      <${Card} title="制度の一覧" sub="使う制度にチェック。額は1人あたり（月ごとの制度は月額、年ごとの制度は年額）。種類は2つ：「入金」はお金が振り込まれる制度、「払わずに済む」は無償化・助成で、本来払うはずの教育費・医療費が減る制度（お金は入らないが、出ていくお金が減る）" pad=${false}>
        <div class="tbl-wrap"><table class="tbl small edit">
          <thead><tr><th></th><th>制度</th><th>どこ</th><th class="num">額（円）</th><th>内容</th></tr></thead>
          <tbody>${BENEFITS.map(b => { const c = benefitCfg(plan, b); return html`<tr class=${cls(!c.on && 'muted')}>
            <td><input type="checkbox" checked=${c.on} onChange=${e => setCfg(b.id, { on: e.target.checked })} /></td>
            <td><b>${b.name}</b><div class="muted">${b.kind === 'income' ? '入金' : '払わずに済む'}・${b.unit === 'month' ? '月' : '年'}</div></td><td class="small">${b.level}</td>
            <td class="num"><input class="cell-in num" type="number" style="width:84px" value=${cfg[b.id]?.amount ?? ''} placeholder=${String(b.amount)} onInput=${e => setCfg(b.id, { amount: e.target.value === '' ? null : Number(e.target.value) })} /></td>
            <td class="small">${b.note} <a href=${b.url} target="_blank" rel="noopener">出典</a></td></tr>` })}</tbody>
        </table></div>
        <p class="hint" style="padding:0 16px">確かめた日：2026年12月。制度は年度ごとに変わるため、4月に見直してください。扶養控除（16歳から）は${Ref('income')}で計算しています。</p>
      <//>
      <${Card} title="入金の予定と記録" sub=${finReady ? '過去12か月は家計の明細の入金と照らしています（同じ月に名前の合う入金があれば「入金あり」）' : '家計の明細を読み込むと、入金の記録と照らします'} pad=${false}>
        <div class="tbl-wrap" style="max-height:460px"><table class="tbl small">
          <thead><tr><th>月</th><th>制度</th><th>子ども</th><th class="num">額</th><th>対象の月</th><th></th></tr></thead>
          <tbody>${[...past, ...next].map(p => { const g = p.ym < cur ? got(p) : null; return html`<tr class=${cls(p.ym < cur && 'muted', p.ym === cur && 'now')}>
            <td>${p.ym.replace('-', '/')}</td><td>${p.name}</td><td>${p.child}</td><td class="num">${yen(p.amount)}</td><td class="small muted">${p.months[0].slice(5).replace(/^0/, '')}〜${p.months[p.months.length - 1].slice(5).replace(/^0/, '')}月分</td>
            <td class="small">${p.ym < cur ? (g ? html`<span class="pos">入金あり（${yen(g.amount)}）</span>` : finReady ? html`<span class="neg">記録なし</span>` : '') : '予定'}</td></tr>` })}</tbody>
        </table></div>
      <//>
    </div>
    <${Card} title="年ごとの給付" sub="万円。入金（児童手当・018サポート）と、無償化・助成で払わずに済む額（給食費・授業料など）。払わずに済む額は、将来の見通しでは教育費から引いています（医療費助成は家計の実績にすでに含まれるので数えません）">
      <${StackedColumns} height=${200} keys=${[{ key: "income", label: "入金", color: "var(--s3)" }, { key: "saving", label: "払わずに済む額", color: "var(--s4)" }]} rows=${yrs.map(y => ({ label: `${String(y).slice(2)}年`, values: { income: byYear[y].income / 10000, saving: byYear[y].saving / 10000 } }))} yFmt=${v => `${Math.round(v)}万`} />
    <//>
    <p class="hint">保険（保険料・年金・満期金）の表は${Ref('payout')}のタブにあります。</p>`
}

/* 保険の契約の表（老後の受け取りのタブに置く）。
   「リスク・保険」につないでいるときは、記録にある項目（名前・保険料・年金の額と開始年齢と年数・払込が終わる日）はここでは直さない。
   ここで決めるのは記録にない見通しの前提だけ（年払いの月・控除の区分・満期金・入れる/入れない） */
export function Policies({ s, sim }) {
  const plan = sim.plan
  const linked = !!plan._linkedPolicies
  const by = s.profile.birthday ? Number(s.profile.birthday.slice(0, 4)) : new Date().getFullYear() - 40
  const Y = new Date().getFullYear(), age = Y - by
  const [P, setP] = useState(() => JSON.parse(JSON.stringify(plan.policies || [])))
  const [fx, setFx] = useState(plan.fx ?? 150)
  const [dirty, setDirty] = useState(false)
  const up = (i, k, v) => { setP(ps => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p))); setDirty(true) }
  const pl = { ...plan, policies: P.filter(p => !p.off), fx }
  const now = policyFlows(pl, by, age)
  const ded = lifeInsFromPolicies(pl, by, Y)
  // 記録から決まる項目は保存しない（記録が空で仮の値のときだけ、ここでの値を残す）
  const keep = (p, k) => p[k] !== undefined && !(RECORD_KEYS.includes(k) && isRec(p, k))
  const extraOf = () => Object.fromEntries(P.map(p => [p.id, Object.fromEntries(EXTRA_KEYS.filter(k => keep(p, k)).map(k => [k, p[k]]))]))
  const write = p => { if (linked) p.policyExtra = extraOf(); else p.policies = P; p.fx = fx }
  const save = () => { savePlan(sim, write); setDirty(false) }
  const trial = useMemo(() => (dirty ? computeSim(s, pl, { mc: false }) : null), [dirty, P, fx, plan])
  const toTax = () => savePlan(sim, p => { write(p); p.tax = { ...(p.tax || {}), lifeIns: ded } })
  const ni = (v, on, w = 76, step = 'any', ph) => html`<input class="cell-in num" type="number" step=${step} placeholder=${ph ?? ''} style=${{ width: `${w}px` }} value=${v ?? ''} onInput=${e => on(e.target.value === '' ? null : Number(e.target.value))} />`
  const sel = (v, on, opts) => html`<select class="cell-in" style="width:auto" value=${v || ''} onChange=${e => on(e.target.value)}>${Object.entries(opts).map(([k, l]) => html`<option value=${k} selected=${v === k}>${l}</option>`)}</select>`
  const yearly = p => (Number(p.premium) || 0) * (p.mode === 'year' ? 1 : 12) * (p.currency === 'USD' ? fx : 1)
  // 記録の値（読むだけ）か、ここで入れる値か
  const recCell = (p, k, txt, input) => (linked && isRec(p, k) ? html`<span class="auto-v" title="リスク・保険の記録から">${txt}</span>${p.overridden?.[k] != null ? html`<div class="muted small" title="前の版でここに入れていた値。いまは記録の値を使っています">（前の入力 ${p.overridden[k]} は使っていません）</div>` : ''}` : input)
  const where = p => [p.premium ? '保険料→見通しの「保険」の列' : '', p.annAmount ? '年金→「年金」の列（雑所得で税）' : '', p.lumpAmount ? '満期金→その年の収入（一時所得で税）' : ''].filter(Boolean)
  return html`${trial && html`<${Impact} aLabel="保存済みの保険の表" bLabel="いま直している保険の表" a=${sim.det} b=${trial.det} retire=${s.profile.retire_age || 65} title="保険の表の保存していない変更で、将来のお金がどう変わるか" note="保険料は支出の「保険」、年金・満期金は収入に入ります。「保存」で「後」が見通しになります" />`}<${Card} title="保険（保険料・年金・満期金）" sub=${linked
      ? html`<b>契約は${Ref('risk')}の記録から</b>（名前・保険料・年金の額・受け取り始める年齢と年数・払込が終わる日。白地の値）。${ChangeAt('risk')}　黄色い欄は、記録にない見通しの前提（何歳まで払うか〈記録に払込の終わりがないとき〉・年払いの月・控除の区分・満期金・見通しに入れるか）。団体保険・共済会・企業年金は退職（${s.profile.retire_age || 65}歳）で払い終わる前提。今年の保険料 ${W(now.premium, 1)}万円`
      : html`保険料は将来の見通しの支出に、年金・満期金は収入に入ります。${Ref('risk')}に契約を登録すると、そちらを使います。今年の保険料 ${W(now.premium, 1)}万円`} pad=${false}
    right=${html`${!linked && html`<span class="small muted">1ドル</span>${ni(fx, v => { setFx(v); setDirty(true) }, 60)}<span class="small muted">円</span>`}${dirty && html`<button class="btn small" onClick=${save}>保存</button>`}${!linked && html`<button class="btn small ghost" onClick=${() => { setP(ps => [...ps, { id: uuid(), name: '', kind: 'annuity', currency: 'JPY', premium: null, mode: 'month', startYm: null, payUntil: 60, ded: 'pensionNew' }]); setDirty(true) }}>契約を足す</button>`}`}>
    <div class="tbl-wrap"><table class="tbl small edit">
      <thead><tr>${linked && html`<th>入れる</th>`}<th>契約</th><th class="num">保険料</th><th class="num">年あたり</th><th class="num">何歳まで払う<br /><small>（本人の年齢）</small></th><th class="num">年払いの月</th><th>控除の区分</th><th class="num">年金：何歳から</th><th class="num">何年</th><th class="num">年額（円）</th><th class="num">満期金：何歳</th><th class="num">額（円）</th><th>見通しのどこに入るか</th>${!linked && html`<th></th>`}</tr></thead>
      <tbody>${P.map((p, i) => html`<tr class=${cls(p.off && 'muted')}>
        ${linked && html`<td><input type="checkbox" checked=${!p.off} onChange=${e => up(i, 'off', !e.target.checked)} /></td>`}
        <td class="pol-name">${linked ? html`<b>${p.name}</b><div class="muted small">${p.insurer || ''}${p.holder === 'partner' ? '・パートナー' : ''}${p.group ? '・団体/会社' : ''}</div>` : html`<input class="cell-in" style="width:150px" value=${p.name || ''} placeholder="会社・商品" onInput=${e => up(i, 'name', e.target.value)} />`}</td>
        <td class="num">${linked ? `${(Number(p.premium) || 0).toLocaleString()}円/${p.mode === 'year' ? '年' : '月'}` : html`${ni(p.premium, v => up(i, 'premium', v), 84)}${sel(p.mode, v => up(i, 'mode', v), { month: '月', year: '年' })}`}</td>
        <td class="num muted">${W(yearly(p), 1)}万</td>
        <td class="num">${recCell(p, 'payUntil', `${p.payUntil}歳まで`, html`${ni(p.payUntil, v => up(i, 'payUntil', v), 50, 1, '一生')}${linked && p.rec?.payUntilSrc === 'name' ? html`<div class="muted small">名前から</div>` : ''}`)}</td>
        <td>${p.mode === 'year' ? ni(p.payMonth, v => up(i, 'payMonth', v), 44, 1, '1') : html`<span class="muted small">毎月</span>`}</td>
        <td>${sel(p.ded, v => up(i, 'ded', v), DED_LABEL)}</td>
        <td class="num">${recCell(p, 'annStart', p.annStart != null ? `${p.annStart}歳` : '—', ni(p.annStart, v => up(i, 'annStart', v), 50, 1))}</td>
        <td class="num">${recCell(p, 'annYears', p.annYears != null ? `${p.annYears}年` : '—', html`${ni(p.annYears, v => up(i, 'annYears', v), 44, 1)}${p.rec?.annYearsAssumed ? html`<div class="src-chip src-tmp" title="「リスク・保険」の記録に受け取る年数がありません。10年と仮に置いています。終身なら、終身として何年分見るかを入れてください">仮：記録に年数なし</div>` : ''}`)}</td>
        <td class="num">${recCell(p, 'annAmount', p.annAmount != null ? Number(p.annAmount).toLocaleString() : '—', ni(p.annAmount, v => up(i, 'annAmount', v), 90))}</td>
        <td>${ni(p.lumpAge, v => up(i, 'lumpAge', v), 50, 1)}</td><td>${ni(p.lumpAmount, v => up(i, 'lumpAmount', v), 90)}</td>
        <td class="small muted">${where(p).join('・') || '—'}</td>
        ${!linked && html`<td><button class="icon-btn" onClick=${() => { setP(ps => ps.filter((_, j) => j !== i)); setDirty(true) }}>✕</button></td>`}</tr>`)}</tbody>
    </table></div>
    <div class="row-end" style="padding:8px 16px"><span class="small muted">今年の生命保険料（控除の区分ごと）：${Object.entries(ded).map(([k, v]) => `${DED_LABEL[k]} ${v.toLocaleString()}円`).join('・') || '区分を選ぶと出ます'}</span><span style="flex:1"></span>
      <button class="btn small ghost" disabled=${!Object.keys(ded).length} onClick=${toTax}>「収入と税」の生命保険料に入れる</button></div>
  <//>`
}
// その項目が「リスク・保険」の記録から決まっているか
function isRec(p, k) {
  if (!p.linked || !p.rec) return false
  if (k === 'payUntil') return p.rec.payUntilSrc === 'record'
  if (k === 'annYears') return p.rec.annYears != null && !p.rec.annYearsAssumed
  return p.rec[k] != null
}
