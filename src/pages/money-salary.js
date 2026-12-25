// お金：年収シート。年ごとに月給（1〜3月・4〜6月・7〜12月。昇給の時期に合わせて）・賞与（夏に示される年額、夏のベースと加算、冬の実績）・
// 源泉徴収票・退職金の提示額を入れ、年収と手取り（社会保険料・所得税・住民税）を年ごとに出す。空いている年は、最後に入れた年から昇給率で伸ばした見込み。
// 保存すると、将来の見通しの給与（月の額面・年ごとの賞与）、年金の見込みに使う給与の記録、退職金の表に入る
import { html, useState, useMemo, cls } from '../lib.js'
import { Ref, ChangeAt } from './money-ref.js'
import { Card, Stat, Tabs, useLocal } from '../ui.js'
import { StackedColumns } from '../charts.js'
import { salaryEndYm } from '../income.js'
import { chainRows, syncSalary, pensionHistory, sheetYears, GENSEN } from '../salarysheet.js'
import { savePlan } from './money-income.js'
import { Impact } from './money-impact.js'
import { computeSim } from '../derived.js'

const num = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v))
const fx = (v, d = 1) => (v == null || isNaN(v) ? '' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('ja-JP', { maximumFractionDigits: d }))
const sgn = (v, d = 1) => (v == null || Math.abs(v) < 0.05 ? '' : `${v > 0 ? '+' : ''}${fx(v, d)}`)
const man = v => (v == null ? '' : fx(v / 10000, 1)) // 円 → 万円
const yen = v => (v == null ? '' : Math.round(v).toLocaleString('ja-JP'))
const pc = (v, d = 1) => (v == null ? '' : `${fx(v * 100, d)}%`)

// シートがまだないとき：前からある記録（年金の給与の記録・源泉徴収票の実績）から下書き
function seedRows(plan) {
  const m = {}
  for (const h of plan.pension?.history || []) m[h.year] = { year: Number(h.year), m1: num(h.pay) != null ? Math.round(num(h.pay) / 12 * 100) / 100 : null, bonusYear: num(h.bonus) }
  for (const h of plan.salary?.history || []) { const r = (m[h.year] ||= { year: Number(h.year) }); r.g = { pay: num(h.pay), social: num(h.social), withheld: num(h.withheld) } }
  return Object.values(m).sort((a, b) => a.year - b.year)
}
const clean = rows => rows.map(r => {
  const o = { year: r.year }
  for (const [k, v] of Object.entries(r)) if (k !== 'year' && k !== 'g' && v != null && v !== '') o[k] = v
  if (r.g) { const g = Object.fromEntries(Object.entries(r.g).filter(([, v]) => v != null && v !== '')); if (Object.keys(g).length) o.g = g }
  return o
}).filter(r => Object.keys(r).length > 1).sort((a, b) => a.year - b.year)

export function SalarySheet({ s, sim }) {
  const plan = sim.plan, ctx = sim.ctx
  const Y = new Date().getFullYear()
  const init = () => JSON.parse(JSON.stringify(plan.salary?.sheet?.rows || seedRows(plan)))
  const [rows, setRows] = useState(init)
  const [ret, setRet] = useState(() => JSON.parse(JSON.stringify(plan.retirement?.table || [])))
  const [growth, setGrowth] = useState(plan.salary?.growth ?? 1)
  const [dirty, setDirty] = useState(false)
  const [view, setView] = useLocal('sal.view', 'pay')
  const [span, setSpan] = useLocal('sal.span', 'all')
  const R = plan.retirement || {}
  const joinY = Number(String(R.joinYm || plan.pension?.joinYm || '').slice(0, 4)) || null
  const endYm = salaryEndYm(plan, s.profile), endY = endYm ? Number(endYm.slice(0, 4)) : Y + 20
  const rYears = rows.map(r => r.year)
  const y0 = Math.min(joinY || Y, ...rYears, Y), y1 = Math.max(endY, ...rYears, Y + 1)
  const allYears = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i)
  const years = span === 'all' ? allYears : allYears.filter(y => y >= Y - 10 && y <= Y + 10)
  const draft = useMemo(() => {
    const p = { ...plan, salary: { ...(plan.salary || {}), growth: num(growth) ?? 0 }, retirement: { ...R, table: ret } }
    p.salary = syncSalary(p, rows)
    return p
  }, [plan, rows, ret, growth])
  const list = useMemo(() => sheetYears(draft, ctx, rows, allYears), [draft, ctx, allYears.join()])
  const byY = Object.fromEntries(list.map(r => [r.year, r]))
  const minRetAge = ret.length ? Math.min(...ret.map(t => Number(t.age))) : null

  const upRow = (year, f) => { setRows(rs => { const n = JSON.parse(JSON.stringify(rs)); let r = n.find(x => x.year === year); if (!r) { r = { year }; n.push(r) } f(r); return n }); setDirty(true) }
  const setCell = (year, k, v) => upRow(year, r => { r[k] = v === '' ? null : isNaN(Number(v)) ? v : Number(v) })
  const setG = (year, k, v) => upRow(year, r => { r.g = { ...(r.g || {}), [k]: num(v) } })
  const setRetCell = (age, k, v) => {
    setRet(t => { const n = t.map(x => ({ ...x })); let e = n.find(x => Number(x.age) === age); if (!e) { e = { age }; n.push(e) } e[k] = num(v); delete e.est; return n.filter(x => num(x.total) != null || num(x.annuity) != null).sort((a, b) => a.age - b.age) })
    setDirty(true)
  }
  const save = () => {
    savePlan(sim, p => {
      p.salary = { ...syncSalary({ ...p, salary: { ...(p.salary || {}), growth: num(growth) ?? 0 } }, rows), sheet: { rows: clean(rows) } }
      p.retirement = { ...(p.retirement || {}), table: ret.filter(t => num(t.total) != null).map(t => ({ age: Number(t.age), total: num(t.total), annuity: num(t.annuity) ?? 0, ...(t.est ? { est: true } : {}) })) }
      p.pension = { ...(p.pension || {}), history: pensionHistory(p.pension?.history || [], rows) }
    })
    setDirty(false)
  }
  // 保存していない変更で、将来の見通しがどう変わるか（保存と同じ形の前提で計算）
  const trial = useMemo(() => {
    if (!dirty) return null
    const p = JSON.parse(JSON.stringify(plan))
    p.salary = { ...syncSalary({ ...p, salary: { ...(p.salary || {}), growth: num(growth) ?? 0 } }, rows), sheet: { rows: clean(rows) } }
    p.retirement = { ...(p.retirement || {}), table: ret.filter(t => num(t.total) != null).map(t => ({ age: Number(t.age), total: num(t.total), annuity: num(t.annuity) ?? 0, ...(t.est ? { est: true } : {}) })) }
    p.pension = { ...(p.pension || {}), history: pensionHistory(p.pension?.history || [], rows) }
    return computeSim(s, p, { mc: false })
  }, [dirty, rows, ret, growth, plan])
  const reset = () => { setRows(init()); setRet(JSON.parse(JSON.stringify(plan.retirement?.table || []))); setGrowth(plan.salary?.growth ?? 1); setDirty(false) }

  // 入力欄（黄色）。空のときは、計算した値・見込みを薄く出す
  const inp = (year, k, val, ph, w = 70, d = 2) => html`<input class=${cls('cell-in num sal-in', val != null && val !== '' && 'has')} type="number" step="any" style=${{ width: `${w}px` }} value=${val ?? ''} placeholder=${ph != null && ph !== '' ? fx(ph, d) : ''} onInput=${e => setCell(year, k, e.target.value)} />`
  const ginp = (year, k, val, w = 96) => html`<input class=${cls('cell-in num sal-in', val != null && 'has')} type="number" step="1" style=${{ width: `${w}px` }} value=${val ?? ''} onInput=${e => setG(year, k, e.target.value)} />`

  const chMap = Object.fromEntries(chainRows(rows).map(c => [c.year, c]))
  const cur = byY[Y], nxt = byY[Y + 1]
  const retCur = cur?.ret
  return html`
    <div class="toolbar">
      <${Tabs} small tabs=${[['pay', '年収と手取り'], ['gensen', '源泉徴収票'], ['chart', 'グラフ']]} value=${view} onChange=${setView} />
      <${Tabs} small tabs=${[['all', 'すべての年'], ['near', '前後10年']]} value=${span} onChange=${setSpan} />
      <span style="flex:1"></span>
      <label class="small">これからの昇給率 <input class="cell-in num" type="number" step="0.1" style="width:56px" value=${growth} onInput=${e => { setGrowth(e.target.value === '' ? '' : Number(e.target.value)); setDirty(true) }} /> %/年</label>
      ${dirty && html`<button class="btn small ghost" onClick=${reset}>元に戻す</button>`}
      <button class="btn small" disabled=${!dirty} onClick=${save}>${dirty ? '保存する' : '保存済み'}</button>
    </div>
    ${cur && html`<div class="stats">
      <${Stat} label=${`${Y}年の年収`} value=${`${fx(cur.gross)}万円`} sub=${`給与 ${fx(cur.pay)}万・賞与 ${fx(cur.bonus)}万${cur.dGross != null ? `・前年 ${sgn(cur.dGross)}万` : ''}`} />
      <${Stat} label=${`${Y}年の手取り（目安）`} value=${cur.net != null ? `${man(cur.net)}万円` : '—'} sub=${cur.tax ? `年収の ${pc(cur.netRate)}・社保 ${man(cur.tax.social)}・所得税 ${man(cur.tax.incomeTax)}・住民税 ${man(cur.tax.resident)}` : ''} />
      ${nxt && html`<${Stat} label=${`${Y + 1}年の見込み`} value=${`${fx(nxt.gross)}万円`} sub=${`${nxt.proj ? `${Y}年から昇給率 ${growth}%/年で` : '入れた額'}・手取り ${man(nxt.net)}万（${pc(nxt.netRate)}）`} />`}
      ${retCur && html`<${Stat} label=${`退職金（${cur.age}歳で辞めた場合）`} value=${`${man(retCur.total)}万円`} sub=${`${retCur.shown ? '提示額' : '表からの見込み'}・うち年金 ${man(retCur.annuity)}万・一時金 ${man(retCur.lump)}万`} />`}
    </div>`}
    ${trial && html`<${Impact} aLabel="保存済みの年収シート" bLabel="いま直している年収シート" a=${sim.det} b=${trial.det} retire=${s.profile.retire_age || 65} title="保存していない変更で、将来の見通しがどう変わるか" note="「保存する」で「後」が見通しになります" />`}
    ${cur?.needsReturn && html`<div class="card setup"><div><b>${Y}年は給与が2,000万円を超えるので、年末調整はありません</b><p class="sub">${Y + 1}年3月15日までに確定申告をして、所得税の差額を納めるか還付を受けます（ふるさと納税・住宅ローン控除も申告で）。下の所得税は、年の税額の見積もりです。</p></div></div>`}

    ${view === 'pay' && html`<${Card} title="年収と手取り" sub="万円。黄色が入れるところ（空のときの薄い数字は、計算した値・見込み）。斜体の年は、最後に入れた年から昇給率で伸ばした見込み。手取りは、源泉徴収票のある年は票の数字（住民税は見積もり）、ない年は計算です（ふるさと納税は入れていません）" pad=${false}>
      <div class="tbl-wrap sal-wrap"><table class="tbl small sal-tbl">
        <thead>
          <tr><th class="sticky-c"></th><th colspan="5"></th><th colspan="4" class="grp">月給（DC を除く）</th><th colspan="8" class="grp">賞与</th><th colspan="3" class="grp">年収</th><th colspan="6" class="grp">手取りの試算</th><th colspan="3" class="grp">退職金（提示額）</th><th></th></tr>
          <tr><th class="sticky-c">年</th><th>和暦</th><th class="num">勤続</th><th class="num">年齢</th><th>所属・役職</th><th>等級</th>
            <th class="num">1〜3月</th><th class="num">4〜6月</th><th class="num">7〜12月</th><th class="num">年計</th>
            <th class="num" title="夏に示される1年分の賞与">年額</th><th class="num">夏 ベース</th><th class="num">夏 加算</th><th class="num" title="空ならベース＋加算">夏 合計</th><th class="num" title="年額の半分">冬 見込</th><th class="num">冬 実績</th><th class="num">冬 差</th><th class="num">賞与 計</th>
            <th class="num">年収</th><th class="num">前年差</th><th class="num">前年比</th>
            <th class="num">社会保険料</th><th class="num">所得税</th><th class="num">住民税</th><th class="num">手取り</th><th class="num">手取り率</th><th class="num" title="所得税（復興税込み）＋住民税の、次の1円にかかる率">税率</th>
            <th class="num" title="その年齢で辞めた場合の退職金。夏の賞与のときに示される額">退職金</th><th class="num">うち年金</th><th class="num">うち一時金</th><th>メモ</th></tr>
        </thead>
        <tbody>${years.map(y => {
          const r = byY[y]; if (!r) return null
          const row = r.row, past = y < Y, t = r.tax
          const showRet = r.age != null && minRetAge != null && r.age >= minRetAge
          const te = showRet ? ret.find(x => Number(x.age) === r.age) : null
          const ch = chMap[y]
          return html`<tr key=${y} class=${cls(y === Y && 'now', r.proj && 'proj', y === endY && 'retire')}>
            <td class="sticky-c b">${y}</td><td class="muted">${r.wareki}</td><td class="num muted">${r.yrs > 0 ? r.yrs : ''}</td><td class="num">${r.age}</td>
            <td><input class="cell-in sal-memo sal-pos" title=${row.pos || ''} value=${row.pos || ''} onInput=${e => setCell(y, 'pos', e.target.value)} /></td><td><input class="cell-in sal-memo sal-grade" title=${row.grade || ''} value=${row.grade || ''} onInput=${e => setCell(y, 'grade', e.target.value)} /></td>
            ${['m1', 'm4', 'm7'].map((k, i) => html`<td>${inp(y, k, row[k], r.proj ? (r.gross > 0 ? r.m[i] : null) : ch?.m?.[i])}</td>`)}
            <td class="num b">${r.pay ? fx(r.pay) : ''}</td>
            <td>${inp(y, 'bonusYear', row.bonusYear, null)}</td><td>${inp(y, 'sBase', row.sBase, null)}</td><td>${inp(y, 'sAdd', row.sAdd, null)}</td>
            <td>${inp(y, 'sTot', row.sTot, r.summer || null, 76)}</td>
            <td class="num muted">${fx(r.winterEst, 2)}</td>
            <td>${inp(y, 'wAct', row.wAct, r.winter || null)}</td>
            <td class=${cls('num small', r.winterDiff < 0 && 'neg')}>${sgn(r.winterDiff)}</td>
            <td class="num b">${r.bonus ? fx(r.bonus) : ''}</td>
            <td class="num b sal-gross">${r.gross ? fx(r.gross) : ''}</td><td class=${cls('num small', r.dGross < 0 && 'neg')}>${sgn(r.dGross)}</td><td class=${cls('num small muted', r.gRate < 0 && 'neg')}>${r.gRate != null && r.gross ? pc(r.gRate) : ''}</td>
            <td class=${cls('num', !t?.actual && 'muted')}>${t ? man(t.social) : ''}</td>
            <td class=${cls('num', !t?.actual && 'muted', t?.itDiff && Math.abs(t.itDiff) >= 1000 && 'warn-i')} title=${t?.actual ? (t.itDiff && Math.abs(t.itDiff) >= 1000 ? `源泉徴収票 ${yen(t.incomeTax)}円。計算では ${yen(t.itCalc)}円（「源泉徴収票」で確かめてください）` : '源泉徴収票の源泉徴収税額') : r.needsReturn ? '2,000万円超：年末調整がなく確定申告' : '計算'}>${t ? man(t.incomeTax) : ''}${t?.itDiff && Math.abs(t.itDiff) >= 1000 ? ' ⚠' : ''}${r.needsReturn && !t?.actual ? html`<sup class="muted">申告</sup>` : ''}</td>
            <td class="num muted" title="住民税はその年の所得の分（払うのは翌年6月から）。源泉徴収票の年も見積もり">${t ? man(t.resident) : ''}</td>
            <td class=${cls('num b', !t?.actual && 'muted')} title=${t?.actual ? '源泉徴収票の支払金額 − 社会保険料 − 源泉徴収税額 − 住民税（見積もり）' : '年収 − 社会保険料 − 所得税 − 住民税（計算）'}>${r.net != null ? man(r.net) : ''}</td>
            <td class="num small">${r.netRate != null ? pc(r.netRate) : ''}</td>
            <td class="num small muted">${t && r.gross ? pc(t.marginal * (y >= 2013 ? 1.021 : 1) + 0.1, 0) : ''}</td>
            <td>${showRet ? html`<input class=${cls('cell-in num sal-in', te?.total != null && 'has', te?.est && 'est')} title=${te?.est ? 'エクセルで見込み（斜体）だった額' : ''} type="number" step="any" style="width:64px" value=${te?.total ?? ''} placeholder=${fx(r.ret.total / 10000, 0)} onInput=${e => setRetCell(r.age, 'total', e.target.value)} />` : ''}</td>
            <td>${showRet ? html`<input class=${cls('cell-in num sal-in', te?.annuity != null && 'has', te?.est && 'est')} type="number" step="any" style="width:58px" value=${te?.annuity ?? ''} placeholder=${fx(r.ret.annuity / 10000, 0)} onInput=${e => setRetCell(r.age, 'annuity', e.target.value)} />` : ''}</td>
            <td class=${cls('num', !r.ret?.shown && 'muted', r.ret?.est && 'i')}>${showRet ? fx(r.ret.lump / 10000, 0) : ''}</td>
            <td><input class="cell-in sal-memo" value=${row.memo || ''} placeholder=${past ? '' : ''} onInput=${e => setCell(y, 'memo', e.target.value)} /></td>
          </tr>`
        })}</tbody>
      </table></div>
      <div class="hint" style="padding:0 16px 12px">
        <p>月給は昇給の時期（1月・4月・7月）ごとに。空欄は前の期間と同じ額（1〜3月が空なら前の年の7〜12月）。夏の賞与は「ベース＋加算」、合計を入れればそちらを使います。冬は年額の半分を見込みとし、実績を入れると置き換わります。</p>
        <p>退職金の表は${Ref('payout')}と同じもので、どちらで変えても同じ表が変わります。提示額のない年齢は、最後の提示額から1年に 一時金 +${R.growLump ?? 0}万・年金 +${R.growAnnuity ?? 0}万 で伸ばした見込み（薄い数字）。補填金などの別の一時金 ${R.extraLump ?? 0}万は${Ref('payout')}の前提から（${ChangeAt('payout')}）。</p>
        <p>保存すると、将来の見通しの給与（月の額面・年ごとの賞与・昇給率）、公的年金の見込みに使う給与の記録、退職金の表、源泉徴収票の実績（${Ref('income')}の検算）が、このシートの値に置き換わります。</p>
      </div>
    <//>`}

    ${view === 'gensen' && html`<${Card} title="源泉徴収票" sub="円。票に書いてあるとおりに。右の「計算」は、給与所得控除後の金額と所得控除の合計から計算した源泉徴収税額（住宅ローン控除・2024年の定額減税を引き、2013年分からは復興税 2.1%）。票と合わない年は ⚠" pad=${false}>
      <div class="tbl-wrap sal-wrap"><table class="tbl small sal-tbl">
        <thead><tr><th class="sticky-c">年</th>${GENSEN.map(([, l]) => html`<th class="num gs-h">${l}</th>`)}<th class="num gs-h">源泉徴収税額（計算）</th><th class="num">差</th><th class="num gs-h">住民税（見積もり）</th><th class="num gs-h" title="支払金額とシートの年収の差（手当など）">支払金額 − 年収</th></tr></thead>
        <tbody>${years.filter(y => y <= Y).map(y => {
          const r = byY[y]; if (!r) return null
          const g = r.row.g || {}, t = r.tax?.actual ? r.tax : null
          const bad = t?.itDiff != null && Math.abs(t.itDiff) >= 1000
          return html`<tr key=${y} class=${cls(y === Y && 'now')}>
            <td class="sticky-c b">${y}</td>${GENSEN.map(([k]) => html`<td>${ginp(y, k, g[k], k === 'pay' || k === 'after' ? 104 : 90)}</td>`)}
            <td class=${cls('num', bad && 'warn-i b')}>${t ? yen(t.itCalc) : ''}${bad ? ' ⚠' : ''}</td><td class=${cls('num small', bad && 'neg')}>${t?.itDiff ? `${t.itDiff > 0 ? '+' : ''}${yen(t.itDiff)}` : t ? '0' : ''}</td>
            <td class="num muted">${t ? yen(t.resident) : ''}</td><td class="num small">${r.gensenGap != null ? `${sgn(r.gensenGap)}万` : ''}</td></tr>`
        })}</tbody>
      </table></div>
      <div class="hint" style="padding:0 16px 12px">
        <p>「計算」が票と合わない年は、票の写し間違いか、その年の制度（2012年までは復興税なし、2006年までは定率減税と旧税率）のどちらかです。差が大きい年の源泉徴収税額は、票と見比べてください。</p>
        <p>住民税は、票の所得控除を住民税の額（基礎控除43万・生命保険料控除の住民税の上限7万など）に直して見積もったもので、ふるさと納税は入っていません。「支払金額 − 年収」は、月給・賞与のほかに課税される手当など（${Ref('income')}の「そのほかの課税される手当」の目安）。</p>
      </div>
    <//>`}

    ${view === 'chart' && html`<${Card} title="年収の使われ方" sub="万円。年収を、手取り・社会保険料・所得税・住民税に分けて積み上げ。斜体の年（見込み）も含みます">
      <${StackedColumns} height=${300} keys=${[{ key: 'net', label: '手取り', color: 'var(--s3)' }, { key: 'si', label: '社会保険料', color: 'var(--s1)' }, { key: 'it', label: '所得税', color: 'var(--s8)' }, { key: 'rs', label: '住民税', color: 'var(--s5)' }]}
        rows=${years.map(y => byY[y]).filter(r => r?.tax && r.base > 0).map(r => ({ label: String(r.year).slice(2), y: r.year, r, values: { net: Math.max(0, r.net) / 10000, si: r.tax.social / 10000, it: r.tax.incomeTax / 10000, rs: r.tax.resident / 10000 } }))}
        yFmt=${v => `${Math.round(v).toLocaleString()}万`} tipTitle=${q => `${q.y}年（${q.r.age}歳）年収 ${fx(q.r.gross)}万・手取り率 ${pc(q.r.netRate)}${q.r.proj ? '・見込み' : ''}`} />
    <//>`}`
}
