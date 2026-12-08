// お金：老後の受け取り。公的年金（繰上げ・繰下げ・加給・在職老齢）・退職金（一時金／年金）・DC（一時金／年金）・年金型保険を、
// 受け取り方のパターンごとに年ごとの手取りにして比べる。選んだパターンを将来の見通しで使う
import { html, useState, useMemo, round, uuid, cls } from '../lib.js'
import { Card, Stat, Tabs, Modal, useLocal } from '../ui.js'
import { LineChart } from '../charts.js'
import { estimatePension, retirementAt, patternList, comparePatterns, startFactor, KAKYU_DEFAULT, BASIC_FULL } from '../pension.js'
import { W, savePlan } from './money-income.js'

const Wu = (v, d = 0) => `${W(v, d)}万円`
const COLORS = ['var(--text)', 'var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s5)', 'var(--s7)', 'var(--s4)']
const ageTxt = a => { const y = Math.floor(a), m = Math.round((a - y) * 12); return m ? `${y}歳${m}か月` : `${y}歳` }
const fTxt = a => { const f = startFactor(a); return f === 1 ? '' : `${f > 1 ? '+' : ''}${round((f - 1) * 100, 1)}%` }

// DC の残高（円）：将来の見通しの区分ごとの計算（by.dc＋その年の受け取り）から
export const dcValueFrom = sim => age => { const r = sim.det?.rows?.find(x => x.age === age); return r?.by ? ((r.by.dc || 0) + (r.dcPay || 0)) * 10000 : 0 }

export function Payout({ s, sim }) {
  const plan = sim.plan, ctx = sim.ctx
  const [pats, setPats] = useState(() => JSON.parse(JSON.stringify(patternList(plan))))
  const [dirty, setDirty] = useState(false)
  const [open, setOpen] = useState(false)
  const [selId, setSelId] = useLocal('payout.sel', 'base')
  const [view, setView] = useLocal('payout.view', 'ahead')
  const dcValueAt = useMemo(() => dcValueFrom(sim), [sim])
  const res = useMemo(() => comparePatterns(plan, ctx, pats, { dcValueAt }), [plan, ctx, pats, dcValueAt])
  const pen = res[0].pen, R = plan.retirement || {}
  const useId = plan.payout?.use || null
  const sel = res.find(r => r.pat.id === selId) || res[0]
  const upd = (i, k, v) => { setPats(ps => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p))); setDirty(true) }
  const save = () => { savePlan(sim, p => { p.payout = { ...(p.payout || {}), patterns: pats } }); setDirty(false) }
  const setUse = id => savePlan(sim, p => { p.payout = { ...(p.payout || {}), patterns: pats, use: id } })
  const best = [...res].sort((a, b) => b.total.net - a.total.net)[0]
  const end = plan.endAge ?? 95
  if (!R.table?.length && !plan.pension) return html`<${Card} title="老後の受け取り" sub="公的年金・退職金・DC・年金型保険を、いつ・どう受け取ると手取りがどう変わるかを比べます">
    <p class="small">退職金の見込み（年齢ごとの額と、うち年金部分）と、公的年金の前提を入れると始められます。公的年金は給与の記録から推計し、ねんきん定期便の額で上書きできます。</p>
    <div class="row-end"><button class="btn" onClick=${() => setOpen(true)}>前提を入れる</button></div>
    ${open && html`<${PayoutModal} sim=${sim} s=${s} onClose=${() => setOpen(false)} />`}<//>`
  const num = (v, on, { step = 1, w = 56 } = {}) => html`<input class="cell-in num" type="number" step=${step} style=${{ width: `${w}px` }} value=${v ?? ''} onInput=${e => on(e.target.value === '' ? null : Number(e.target.value))} />`
  return html`
    <div class="toolbar"><span class="muted small">${end}歳までの合計で比べます（前提の「何歳まで」）。金額は名目（インフレで割り引かない）</span><span style="flex:1"></span><button class="btn small" onClick=${() => setOpen(true)}>前提を直す</button></div>
    <div class="stats">
      <${Stat} label="公的年金（本人・65歳から）" value=${Wu(pen.basic + pen.kosei)} sub=${`基礎 ${W(pen.basic)}・厚生 ${W(pen.kosei)}${plan.pension?.override?.kosei != null && plan.pension.override.kosei !== '' ? '（定期便）' : `（推計・加入 ${Math.round(pen.months / 12)}年）`}`} />
      <${Stat} label=${`退職金（${sel.leave}歳）`} value=${Wu(sel.ret.total + sel.extra)} sub=${`一時金 ${W(sel.ret.lump)}・年金部分 ${W(sel.ret.annuity)}${sel.extra ? `・補填金 ${W(sel.extra)}` : ''}`} />
      <${Stat} label=${`DC（${sel.dcAge}歳）`} value=${Wu(sel.dcVal)} sub=${sel.dcVal ? '将来の見通しの DC の試算から' : '「前提」の区分ごとの前提で DC を入れると出ます'} />
      <${Stat} label=${`手取りがいちばん多い受け取り方（${end}歳まで）`} value=${best !== res[0] ? `+${Wu(best.diff)}` : Wu(best.total.net)} sub=${`${best.pat.name}${best !== res[0] ? `（基準との差。合計 ${Wu(best.total.net)}）` : ''}`} />
    </div>
    <${Card} title="受け取り方を比べる" sub="セルを直すとすぐ計算し直します（保存で残ります）。公的年金の開始は 60〜75歳（0.5 で6か月）。退職金の年金部分・DC は一時金か年金かと年数" pad=${false}
      right=${html`${dirty && html`<button class="btn small" onClick=${save}>保存</button>`}<button class="btn small ghost" onClick=${() => { setPats(ps => [...ps, { ...ps[0], id: uuid(), name: `自分のパターン${ps.length - 3}` }]); setDirty(true) }}>パターンを足す</button>`}>
      <div class="tbl-wrap"><table class="tbl small edit">
        <thead><tr><th>パターン</th><th class="num">基礎年金</th><th class="num">厚生年金</th><th class="num">パートナー</th><th>退職金の年金部分</th><th>DC</th>
          <th class="num">受け取りの合計</th><th class="num">税</th><th class="num">社会保険料</th><th class="num">手取り</th><th class="num">基準との差</th><th>基準に追いつく</th><th>見通しに使う</th><th></th></tr></thead>
        <tbody>${res.map((r, i) => { const p = r.pat; return html`<tr class=${cls(p.id === selId && 'now')} onClick=${() => setSelId(p.id)}>
          <td><i class="sw" style=${{ background: COLORS[i % COLORS.length] }}></i><input class="cell-in" style="width:200px" value=${p.name} onInput=${e => upd(i, 'name', e.target.value)} /></td>
          <td class="num">${num(p.selfBasic, v => upd(i, 'selfBasic', v), { step: 0.5 })}<div class="muted">${fTxt(p.selfBasic)}</div></td>
          <td class="num">${num(p.selfKosei, v => upd(i, 'selfKosei', v), { step: 0.5 })}<div class="muted">${fTxt(p.selfKosei)}</div></td>
          <td class="num">${num(p.partnerStart, v => upd(i, 'partnerStart', v), { step: 0.5 })}</td>
          <td><select class="cell-in" value=${p.db} onChange=${e => upd(i, 'db', e.target.value)}><option value="lump" selected=${p.db === 'lump'}>一時金</option><option value="annuity" selected=${p.db === 'annuity'}>年金</option></select>${p.db === 'annuity' && html` ${num(p.dbYears, v => upd(i, 'dbYears', v), { w: 44 })}年`}</td>
          <td><select class="cell-in" value=${p.dc} onChange=${e => upd(i, 'dc', e.target.value)}><option value="lump" selected=${p.dc === 'lump'}>一時金</option><option value="annuity" selected=${p.dc === 'annuity'}>年金</option></select> ${num(p.dcAge, v => upd(i, 'dcAge', v), { w: 44 })}歳${p.dc === 'annuity' && html`・${num(p.dcYears, v => upd(i, 'dcYears', v), { w: 44 })}年`}</td>
          <td class="num">${W(r.total.gross, 0)}</td><td class="num muted">${W(r.total.tax, 0)}</td><td class="num muted">${W(r.total.premium, 0)}</td><td class="num b">${W(r.total.net, 0)}</td>
          <td class=${cls('num', r.diff > 0 ? 'pos' : r.diff < 0 && 'neg')}>${i ? `${r.diff >= 0 ? '+' : '−'}${W(Math.abs(r.diff), 0)}` : '基準'}</td>
          <td class="small">${i ? (r.cross != null ? `${r.cross}歳から` : r.diff < 0 ? 'なし' : '—') : ''}</td>
          <td><input type="radio" name="payout-use" checked=${useId === p.id} onChange=${() => setUse(p.id)} title="将来の見通しで、この受け取り方を使う" /></td>
          <td>${i > 0 && html`<button class="icon-btn" onClick=${e => { e.stopPropagation(); setPats(ps => ps.filter((_, j) => j !== i)); setDirty(true) }}>✕</button>`}</td></tr>` })}</tbody>
      </table></div>
      <p class="hint" style="padding:0 16px">税・社会保険料は受け取りにかかる分（給与のある年は増えた税だけ、給与のない年は国民健康保険・介護保険料も）。一時金は退職所得（勤続年数の控除・1/2課税）で、同じ年はまとめて、DC の一時金のあと10年以内の退職金・退職金のあと20年以内の DC は控除を調整します。</p>
    <//>
    <div class="grid g-2-1">
      <${Card} title=${view === 'ahead' ? '基準との差（累計の手取り）' : '累計の手取り'} sub="本人の年齢ごと。線が0を上に越えた年齢から、そのパターンのほうが得" right=${html`<${Tabs} small tabs=${[['ahead', '基準との差'], ['cum', '累計']]} value=${view} onChange=${setView} />`}>
        <${LineChart} height=${260} xFmt=${v => `${v}歳`} yFmt=${v => `${Math.round(v / 10000)}万`} yZero=${view === 'ahead'}
          series=${res.map((r, i) => ({ name: r.pat.name, color: COLORS[i % COLORS.length], dash: r.pat.id === selId ? null : '5 3', points: r.rows.map((x, k) => ({ x: x.age, y: view === 'ahead' ? (i ? r.ahead[k] : 0) : r.cum[k] })) }))}
          tipFmt=${x => html`<b>${x}歳</b>${res.map((r, i) => { const k = r.rows.findIndex(q => q.age === x); return k >= 0 && html`<div><i class="sw" style=${{ background: COLORS[i % COLORS.length] }}></i>${r.pat.name}：${view === 'ahead' ? (i ? `${r.ahead[k] >= 0 ? '+' : ''}${W(r.ahead[k], 0)}万` : '基準') : `${W(r.cum[k], 0)}万`}</div>` })}`} />
      <//>
      <${Card} title="一時金の税" sub=${`${sel.pat.name}`} pad=${false}>
        <div class="tbl-wrap"><table class="tbl small">
          <thead><tr><th>年</th><th class="num">額</th><th class="num">勤続</th><th class="num">控除</th><th class="num">税</th><th class="num">手取り</th></tr></thead>
          <tbody>${sel.lumps.map(l => html`<tr><td>${l.year}<div class="muted">${l.kinds.map(k => (k === 'dc' ? 'DC' : '退職金')).join('＋')}</div></td><td class="num">${W(l.amount, 0)}</td><td class="num">${l.svc}年</td>
            <td class="num">${W(l.kojo, 0)}${l.reduced ? html`<div class="neg small">−${W(l.reduced, 0)}（重複）</div>` : ''}</td><td class="num">${W(l.tax, 1)}</td><td class="num b">${W(l.net, 0)}</td></tr>`)}</tbody>
        </table></div>
      <//>
    </div>
    <${Card} title=${`年ごとの受け取り：${sel.pat.name}`} sub="万円。行を選ぶには上の表のパターンを押す" pad=${false}>
      <div class="tbl-wrap" style="max-height:520px"><table class="tbl small">
        <thead><tr><th>年齢</th><th class="num">基礎年金</th><th class="num">厚生年金</th><th class="num">加給</th><th class="num">パートナー</th><th class="num">退職金（年金）</th><th class="num">DC（年金）</th><th class="num">保険</th><th class="num">一時金</th><th class="num">税</th><th class="num">社会保険料</th><th class="num">手取り</th></tr></thead>
        <tbody>${sel.rows.map(x => html`<tr class=${cls(x.lumpGross && 'b')}><td class="nowrap">${x.age}歳 <small class="muted">${x.year}${x.salary ? '・給与あり' : ''}</small></td>
          <td class="num">${W(x.basic)}</td><td class="num">${W(x.kosei)}</td><td class="num">${x.kakyu ? W(x.kakyu) : ''}</td><td class="num">${x.partner ? W(x.partner) : ''}</td>
          <td class="num">${x.db ? W(x.db) : ''}</td><td class="num">${x.dc ? W(x.dc) : ''}</td><td class="num">${x.ins ? W(x.ins) : ''}</td><td class="num">${x.lumpGross ? W(x.lumpGross, 0) : ''}</td>
          <td class="num muted">${W(x.tax)}</td><td class="num muted">${x.premium ? W(x.premium) : ''}</td><td class="num b">${W(x.net)}</td></tr>`)}</tbody>
      </table></div>
    <//>
    <p class="hint">公的年金は2026年度の額（基礎年金の満額 ${W(BASIC_FULL, 1)}万円）で、今後の改定（物価・賃金・マクロ経済スライド）は入れていません。繰上げは1か月 −0.4%、繰下げは +0.7%（75歳まで）。加給年金は厚生年金を繰り下げている間は止まります。在職中は、給与と厚生年金の月額の合計が65万円を超えた分の半分が止まります（在職老齢年金）。国民健康保険・介護保険料は江東区の料率を参考にした目安です。</p>
    ${open && html`<${PayoutModal} sim=${sim} s=${s} onClose=${() => setOpen(false)} />`}`
}

/* 前提：公的年金・退職金 */
function PayoutModal({ sim, s, onClose }) {
  const [P, setP] = useState(() => JSON.parse(JSON.stringify(sim.plan.pension || {})))
  const [R, setR] = useState(() => JSON.parse(JSON.stringify(sim.plan.retirement || { table: [], age: 60, rate: 1.5 })))
  const est = useMemo(() => estimatePension({ ...sim.plan, pension: { ...P, override: {} } }, s.profile), [P])
  const ni = (val, on, { step = 'any', w = 90, ph = '' } = {}) => html`<input class="cell-in num" type="number" step=${step} style=${{ width: `${w}px` }} placeholder=${ph} value=${val ?? ''} onInput=${e => on(e.target.value === '' ? null : Number(e.target.value))} />`
  const up = (set, f) => set(o => { const n = JSON.parse(JSON.stringify(o)); f(n); return n })
  const row = (label, input, hint) => html`<div class="field"><label>${label}</label>${input}${hint && html`<div class="hint">${hint}</div>`}</div>`
  const save = () => { savePlan(sim, p => { p.pension = P; p.retirement = R }); onClose() }
  const ra = retirementAt(R, Number(R.age) || 60)
  return html`<${Modal} title="老後の受け取りの前提" wide onClose=${onClose} footer=${html`<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <div class="form">
      <div class="field full"><b>公的年金（本人）</b><div class="hint">推計：基礎 ${W(est.est.basic, 1)}万・厚生 ${W(est.est.kosei, 1)}万（65歳からの年額）。ねんきん定期便の額を入れると、そちらを使います。</div></div>
      ${row('厚生年金に入った月', html`<input type="month" value=${P.joinYm || ''} onInput=${e => up(setP, n => { n.joinYm = e.target.value || null })} />`)}
      ${row('国民年金の納付月数', ni(P.basicMonths, v => up(setP, n => { n.basicMonths = v }), { step: 1, ph: '480' }), '20〜60歳の40年で480か月。学生の納付猶予などで足りない月があれば減らす')}
      ${row('定期便：老齢基礎年金（万円/年）', ni(P.override?.basic, v => up(setP, n => { n.override = { ...(n.override || {}), basic: v } }), { ph: W(est.est.basic, 1) }))}
      ${row('定期便：老齢厚生年金（万円/年）', ni(P.override?.kosei, v => up(setP, n => { n.override = { ...(n.override || {}), kosei: v } }), { ph: W(est.est.kosei, 1) }), '定期便の「これまでの加入実績」ではなく、60歳まで（または退職まで）働いた見込みの額')}
      ${row('加給年金（万円/年）', html`<label class="check"><input type="checkbox" checked=${P.kakyuOn !== false} onChange=${e => up(setP, n => { n.kakyuOn = e.target.checked })} /> つける</label> ${ni(P.kakyu, v => up(setP, n => { n.kakyu = v }), { ph: String(KAKYU_DEFAULT) })}`, '厚生年金20年以上・パートナーが65歳になるまで')}
      <div class="field full"><b>公的年金（パートナー）</b></div>
      ${row('老齢基礎年金（万円/年）', ni(P.partner?.basic, v => up(setP, n => { n.partner = { ...(n.partner || {}), basic: v } }), { ph: W(BASIC_FULL, 1) }))}
      ${row('老齢厚生年金（万円/年）', ni(P.partner?.kosei, v => up(setP, n => { n.partner = { ...(n.partner || {}), kosei: v } }), { ph: '0' }))}
      <div class="field full"><label>給与の記録（厚生年金の推計に使う・万円/年）</label>
        <table class="tbl edit small"><thead><tr><th>年</th><th class="num">給与</th><th class="num">賞与</th><th></th></tr></thead><tbody>
          ${(P.history || []).map((h, i) => html`<tr><td>${ni(h.year, v => up(setP, n => { n.history[i].year = v }), { step: 1, w: 64 })}</td><td>${ni(h.pay, v => up(setP, n => { n.history[i].pay = v }))}</td><td>${ni(h.bonus, v => up(setP, n => { n.history[i].bonus = v }))}</td><td><button class="icon-btn" onClick=${() => up(setP, n => { n.history.splice(i, 1) })}>✕</button></td></tr>`)}
        </tbody></table><button class="link small" onClick=${() => up(setP, n => { (n.history ||= []).push({ year: new Date().getFullYear() - 1 }) })}>＋ 年を足す</button>
        <div class="hint">記録のない年は「収入と税」の額面を使います。</div></div>
      <div class="field full"><b>退職金</b><div class="hint">${Number(R.age) || 60}歳で ${W(ra.total, 0)}万（一時金 ${W(ra.lump, 0)}・年金部分 ${W(ra.annuity, 0)}）${R.extraLump ? `＋補填金 ${R.extraLump}万` : ''}</div></div>
      ${row('受け取る年齢', ni(R.age, v => up(setR, n => { n.age = v }), { step: 1, ph: '60' }))}
      ${row('勤続の始まり', html`<input type="month" value=${R.joinYm || ''} onInput=${e => up(setR, n => { n.joinYm = e.target.value || null })} />`)}
      ${row('DC に入った月', html`<input type="month" value=${R.dcJoinYm || ''} onInput=${e => up(setR, n => { n.dcJoinYm = e.target.value || null })} />`, 'DC の一時金の勤続年数（加入期間）')}
      ${row('補填金などの別の一時金（万円）', ni(R.extraLump, v => up(setR, n => { n.extraLump = v })), '退職のときに受け取り、退職所得に含める')}
      ${row('年金部分の予定利率（%）', ni(R.rate, v => up(setR, n => { n.rate = v }), { step: 0.1, ph: '1.5' }), '年金で受け取るときの利率（規程で確かめる）')}
      ${row('DC を年金で受け取るときの利回り（%）', ni(R.dcRate, v => up(setR, n => { n.dcRate = v }), { step: 0.1, ph: '0' }))}
      <div class="field full"><label>年齢ごとの退職金の見込み（万円）</label>
        <table class="tbl edit small"><thead><tr><th>年齢</th><th class="num">退職金</th><th class="num">うち年金部分</th><th></th></tr></thead><tbody>
          ${(R.table || []).map((t, i) => html`<tr><td>${ni(t.age, v => up(setR, n => { n.table[i].age = v }), { step: 1, w: 56 })}</td><td>${ni(t.total, v => up(setR, n => { n.table[i].total = v }))}</td><td>${ni(t.annuity, v => up(setR, n => { n.table[i].annuity = v }))}</td><td><button class="icon-btn" onClick=${() => up(setR, n => { n.table.splice(i, 1) })}>✕</button></td></tr>`)}
        </tbody></table><button class="link small" onClick=${() => up(setR, n => { const l = n.table?.[n.table.length - 1]; (n.table ||= []).push({ age: (l?.age ?? 44) + 1, total: l?.total ?? 0, annuity: l?.annuity ?? 0 }) })}>＋ 年齢を足す</button>
        <div class="hint">表の最後の年齢より後は、1年に 一時金 ${ni(R.growLump, v => up(setR, n => { n.growLump = v }), { w: 60 })}万・年金部分 ${ni(R.growAnnuity, v => up(setR, n => { n.growAnnuity = v }), { w: 60 })}万 ずつ増えるとみなします。</div></div>
    </div>
  <//>`
}
