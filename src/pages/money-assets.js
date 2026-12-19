// お金：資産の計画と実績（月次・万円）。月末の残高は ld_balances、計画・拠出・分配金は ld_asset_months
import { html, useState, useMemo, cls, ageAt, round } from '../lib.js'
import { api } from '../store.js'
import { Card, Empty, Modal, Stat, Tabs, useLocal } from '../ui.js'
import { LineChart, StackedColumns, manTick } from '../charts.js'
import { man1, ymAdd, ymLabel, ymStart, ymEnd, thisYm, finSettings, saveFinSettings, LINES, BUCKETS, BUCKET_COLOR, bucketOf, monthlyActuals, genPlan, planSummary, investByMonth } from '../fin.js'
import { KIND_LABEL } from '../analysis.js'

const ymTs = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).getTime()
const tsYm = v => { const d = new Date(v); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const n = v => (v == null || v === '' ? 0 : Number(v))

// 月ごとの行：計画（ld_asset_months）と実績（ld_balances）を合わせる
const SHORT = { invest: '証券', dc: 'DC', espp: '持株会' }
export function useAssetRows(s, line) {
  return useMemo(() => {
    const set = finSettings(), map = set.bucket_map || {}
    const lines = line === 'all' ? Object.keys(LINES) : [line]
    const am = s.ld_asset_months.filter(r => lines.includes(r.bucket) || (line === 'invest' && LINES.invest.buckets.includes(r.bucket)))
    const yms = new Set(am.map(r => r.ym.slice(0, 7)))
    for (const b of s.ld_balances) yms.add(b.as_of.slice(0, 7))
    if (!yms.size) return { rows: [], buckets: [] }
    const sorted = [...yms].sort(), first = sorted[0], last = sorted[sorted.length - 1]
    const months = []; for (let ym = first; ym <= last; ym = ymAdd(ym, 1)) months.push(ym)
    const act = monthlyActuals(s.ld_accounts.filter(a => !a.archived), s.ld_balances, map, months)
    const buckets = lines.flatMap(l => LINES[l].buckets)
    const byYm = {}; for (const r of am) ((byYm[r.ym.slice(0, 7)] ||= {})[r.bucket] = r)
    // 運用の拠出の実績：記録（Excel・手入力）がない月は、カードの明細の証券会社への積立から
    const txInv = s.finReady === false ? {} : investByMonth(s.ld_fin_transactions)
    const lineAc = (l, r, ym) => (r && (r.contrib != null || r.bonus != null) ? n(r.contrib) + n(r.bonus) + n(r.incentive) : l === 'invest' && txInv[ym] != null ? round(txInv[ym], 2) : null)
    let cumPlan = 0, cumAct = 0
    const cumBy = {} // 線（運用・DC・持株会）ごとの累計拠出
    const rows = months.map((ym, i) => {
      const a = act[i], recs = byYm[ym] || {}
      const L = lines.map(l => recs[l]).filter(Boolean)
      const plan = L.some(r => r.plan_value != null) ? L.reduce((x, r) => x + n(r.plan_value), 0) : null
      const pc = L.reduce((x, r) => x + n(r.plan_contrib) + n(r.plan_bonus), 0)
      const acs = lines.map(l => lineAc(l, recs[l], ym))
      const ac = acs.reduce((x, v) => x + n(v), 0)
      const hasAc = acs.some(v => v != null)
      const fromTx = lines.includes('invest') && txInv[ym] != null && !(recs.invest && (recs.invest.contrib != null || recs.invest.bonus != null))
      cumPlan += pc; cumAct += hasAc ? ac : pc
      const value = a.total == null ? null : buckets.reduce((x, b) => x + n(a[b]), 0)
      const anyBucket = a.total != null && buckets.some(b => a[b] != null)
      // 計画との差・含み益は線ごとに出して足す（計画や証券会社の含み益がある線だけ、その数字を使う）
      let planVal = 0, planOk = true, gain = null, gainFromBroker = false, gainCalc = false
      const planLines = []
      for (const l of lines) {
        const r = recs[l], bs = LINES[l].buckets
        const lv = anyBucket && bs.some(b => a[b] != null) ? bs.reduce((x, b) => x + n(a[b]), 0) : null
        const la = lineAc(l, r, ym)
        cumBy[l] = (cumBy[l] || 0) + (la != null ? la : r ? n(r.plan_contrib) + n(r.plan_bonus) : 0)
        if (r?.plan_value != null) { planLines.push(l); planVal += n(lv); if (lv == null) planOk = false }
        const g = r?.gain != null ? n(r.gain) : lv != null ? lv - cumBy[l] : null
        if (r?.gain != null) gainFromBroker = true; else if (g != null) gainCalc = true
        if (g != null) gain = n(gain) + g
      }
      return {
        ym, by: Object.fromEntries(buckets.map(b => [b, a[b] ?? null])), value: anyBucket ? value : null, plan, diff: anyBucket && plan != null && planOk ? planVal - plan : null,
        planScope: planLines.length < lines.length ? planLines.map(l => SHORT[l]).join('・') : '',
        contrib: hasAc ? ac : null, contribFromTx: fromTx, planContrib: pc || null, cumPlan, cumAct,
        gainPlan: plan != null ? plan - cumPlan : null, gain: anyBucket ? gain : null, gainFromBroker,
        gainNote: gainFromBroker ? (gainCalc ? '証券会社の数字＋残高 − 累計拠出' : '証券会社の数字') : '残高 − 累計拠出',
        dist: L.some(r => r.dist != null) ? L.reduce((x, r) => x + n(r.dist), 0) : null, distNet: L.some(r => r.dist_net != null) ? L.reduce((x, r) => x + n(r.dist_net), 0) : null,
        planDist: L.some(r => r.plan_dist != null) ? L.reduce((x, r) => x + n(r.plan_dist), 0) : null,
        shares: recs.espp?.shares ?? null, incentive: recs.espp?.incentive ?? null, recs,
      }
    })
    return { rows, buckets }
  }, [s.ld_asset_months, s.ld_balances, s.ld_accounts, s.ld_fin_settings, s.ld_fin_transactions, line])
}

export function Assets({ s }) {
  const [line, setLine] = useLocal('fin.assetLine', 'all')
  const [range, setRange] = useLocal('fin.assetRange', '3y')
  const [month, setMonth] = useState(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [future, setFuture] = useState(false)
  // NISA・特定は証券（運用）の線の中の内訳。計画・拠出は線全体でしか記録がないので、残高だけを見せる
  const sub = line === 'nisa' || line === 'general'
  const base = useAssetRows(s, sub ? 'invest' : line in LINES || line === 'all' ? line : 'all')
  const buckets = sub ? [line] : base.buckets
  const rows = sub ? base.rows.map(r => ({ ...r, value: r.by[line], plan: null, diff: null, contrib: null, planContrib: null, cumAct: null, cumPlan: null, gain: null, gainPlan: null, dist: null, distNet: null, planDist: null })) : base.rows
  const lineKey = sub ? 'invest' : line
  const cur = thisYm()
  const mapped = s.ld_accounts.filter(a => !a.archived && bucketOf(a, finSettings().bucket_map || {}))
  if (!rows.length) return html`<${Empty} icon="📈" title="資産の計画と実績" text="NISA・一般・現金・確定拠出年金・持株会の月末残高（バランスシートの記録）と、計画・毎月の積立・分配金を並べて見ます。Excel の取り込みか「計画を作る」から始められます。"
    action=${html`<div class="row-c"><button class="btn" onClick=${() => setPlanOpen(true)}>計画を作る</button><button class="btn ghost" onClick=${() => setMapOpen(true)}>科目の対応を確認</button></div>`} />
    ${planOpen && html`<${PlanModal} s=${s} onClose=${() => setPlanOpen(false)} />`}${mapOpen && html`<${MapModal} s=${s} onClose=${() => setMapOpen(false)} />`}`
  const lastAct = [...rows].reverse().find(r => r.value != null)
  const yearStart = `${cur.slice(0, 4)}-01`
  const ytdDist = rows.filter(r => r.ym >= yearStart && r.ym <= cur).reduce((x, r) => x + n(r.distNet ?? r.dist), 0)
  const from = range === 'all' ? rows[0].ym : ymAdd(cur, range === '1y' ? -12 : range === '3y' ? -36 : -60)
  const to = range === 'all' ? rows[rows.length - 1].ym : ymAdd(cur, range === '1y' ? 12 : 24)
  const view = rows.filter(r => r.ym >= from && r.ym <= to)
  const actView = view.filter(r => r.value != null)
  // 積み上げ（実績の内訳）＋ 計画の線
  let areas = []
  { let base = actView.map(() => 0); for (const b of buckets) { const pts = actView.map((r, i) => { const lo = base[i], hi = lo + n(r.by[b]); base[i] = hi; return { x: ymTs(r.ym), lo, hi } }); if (pts.some(p => p.hi !== p.lo)) areas.push({ name: BUCKETS[b], color: BUCKET_COLOR[b], opacity: 0.55, points: pts }) } }
  const series = [{ name: '実績（合計）', color: 'var(--text2)', width: 1.5, points: actView.map(r => ({ x: ymTs(r.ym), y: r.value })) }, { name: '計画', color: 'var(--s2)', dash: '5 4', points: view.filter(r => r.plan != null).map(r => ({ x: ymTs(r.ym), y: r.plan })) }]
  const flows = view.filter(r => r.ym <= cur && r.ym !== rows[0].ym).slice(-24).map(r => ({ label: `${Number(r.ym.slice(5))}月`, ym: r.ym, values: { contrib: n(r.contrib ?? r.planContrib), dist: n(r.distNet ?? r.dist) } }))
  const bday = s.profile.birthday
  const showCols = { espp: line === 'all' || line === 'espp' }
  return html`
    <h3 class="sec-h">計画と実績</h3>
    <p class="muted small" style="margin:-4px 0 8px">上は「これまでの成績」、ここは「計画（運用.xlsx・計画を作る）に対して今どこにいるか」。実績の残高はどちらもバランスシートの記録です。</p>
    <div class="toolbar"><${Tabs} small tabs=${[['all', '全体'], ['invest', '証券（NISA＋特定）'], ['nisa', 'NISA'], ['general', '特定'], ['dc', 'DC'], ['espp', '持株会']]} value=${line} onChange=${setLine} />
      <${Tabs} small tabs=${[['1y', '1年'], ['3y', '3年'], ['5y', '5年'], ['all', 'すべて']]} value=${range} onChange=${setRange} /><span style="flex:1"></span>
      <button class="btn small ghost" onClick=${() => setMapOpen(true)}>科目の対応</button><button class="btn small ghost" onClick=${() => setPlanOpen(true)}>計画を作る</button></div>
    <div class="stats">
      <${Stat} label=${`資産（${lastAct ? ymLabel(lastAct.ym) + '末' : '—'}）`} value=${man1(lastAct?.value)} sub=${line === 'all' ? '証券＋DC＋持株会' : sub ? `${BUCKETS[line]}だけ（計画・拠出は証券全体で記録）` : LINES[line].label} />
      <${Stat} label="計画との差" value=${lastAct?.diff != null ? man1(lastAct.diff, { sign: true }) : '—'} good=${lastAct?.diff != null ? lastAct.diff >= 0 : null} delta=${lastAct?.diff != null ? (lastAct.diff >= 0 ? '計画以上' : '計画未満') : null} sub=${lastAct?.plan != null ? `計画 ${man1(lastAct.plan)}${lastAct.planScope ? `（${lastAct.planScope}だけで比較）` : ''}` : '計画が未登録'} />
      <${Stat} label="累計の拠出" value=${man1(lastAct?.cumAct)} sub="毎月＋賞与＋奨励金" />
      <${Stat} label="含み益" value=${man1(lastAct?.gain, { sign: true })} sub=${lastAct?.gainNote || '残高 − 累計拠出'} />
      <${Stat} label=${`${cur.slice(0, 4)}年の分配金・配当`} value=${man1(ytdDist)} sub="税引後（なければ税引前）" />
    </div>
    <${Card} title="計画の条件" sub="線ごとの計画の作り方。「計画を作る」で変えて書き込むと、ここも変わります" right=${html`<button class="btn small ghost" onClick=${() => setPlanOpen(true)}>計画を作る・変える</button>`}>
      <ul class="plan-conds">${(line === 'all' ? Object.keys(LINES) : [lineKey]).map(l => { const q = finSettings().asset_plan?.[l]; const has = s.ld_asset_months.some(r => r.bucket === l && r.plan_value != null); return html`<li><b>${LINES[l].label}</b><span>${q ? planSummary(q) : has ? 'Excel などから取り込んだ計画（作り方の条件は記録されていません）' : '計画なし'}</span></li>` })}</ul>
    <//>
    <div class="grid g-2-1">
      <${Card} title="資産の推移（実績の内訳と計画）" sub=${`積み上げ＝月末の残高（${buckets.map(b => BUCKETS[b]).join('・')}）、点線＝計画`}>
        <${LineChart} height=${260} areas=${areas} series=${series} xFmt=${v => { const d = new Date(v); return `${d.getFullYear() % 100}/${d.getMonth() + 1}` }} yFmt=${manTick} refX=${[{ x: ymTs(cur), label: '今月' }]}
          tipFmt=${x => { const r = rows.find(q => q.ym === tsYm(x)); if (!r) return ''; return html`<b>${ymLabel(r.ym)}</b>${buckets.map(b => (r.by[b] != null ? html`<div><i style=${{ background: BUCKET_COLOR[b] }}></i>${BUCKETS[b]} ${man1(r.by[b])}</div>` : ''))}<div>実績 <b>${man1(r.value)}</b></div><div class="muted">計画 ${man1(r.plan)}${r.diff != null ? `（${man1(r.diff, { sign: true })}）` : ''}</div>` }} />
      <//>
      <${Card} title="毎月の拠出と分配金" sub="直近24か月（万円）">
        <${StackedColumns} keys=${[{ key: 'contrib', label: '拠出', color: 'var(--s1)' }, { key: 'dist', label: '分配金・配当', color: 'var(--s4)' }]} rows=${flows} height=${260} yFmt=${v => `${round(v, 1)}`} tipTitle=${r => ymLabel(r.ym)} />
      <//>
    </div>
    <${Card} title="月ごとの計画と実績" sub="万円。新しい月が上。行を押すと、その月の計画・拠出・分配金・月末残高を直せます" pad=${false} right=${html`<label class="check"><input type="checkbox" checked=${future} onChange=${e => setFuture(e.target.checked)} /> これからの計画も</label>`}>
      <div class="tbl-wrap"><table class="tbl cf">
        <thead><tr><th class="sticky-c">年月</th>${bday && html`<th class="num">年齢</th>`}<th class="num">計画</th><th class="num">実績</th><th class="num">差</th>${buckets.map(b => html`<th class="num">${BUCKETS[b]}</th>`)}
          <th class="num">拠出</th><th class="num">累計拠出</th><th class="num">含み益(計画)</th><th class="num">含み益(実績)</th><th class="num">分配(計画)</th><th class="num">分配(実績)</th>${showCols.espp && html`<th class="num">持株数</th><th class="num">奨励金</th>`}</tr></thead>
        <tbody>${[...view].reverse().filter(r => future || r.ym <= cur).map(r => html`<tr class=${cls('click', r.ym === cur && 'now', r.ym > cur && 'dim')} onClick=${() => setMonth(r)}>
          <td class="sticky-c nowrap">${r.ym.replace('-', '/')}</td>${bday && html`<td class="num muted">${ageAt(bday, ymEnd(r.ym))}</td>`}
          <td class="num">${r.plan != null ? man1(r.plan).replace('万円', '') : ''}</td><td class="num b">${r.value != null ? man1(r.value).replace('万円', '') : ''}</td>
          <td class=${cls('num', r.diff < 0 && 'neg', r.diff > 0 && 'pos')}>${r.diff != null ? man1(r.diff, { sign: true }).replace('万円', '') : ''}</td>
          ${buckets.map(b => html`<td class="num">${r.by[b] != null ? man1(r.by[b]).replace('万円', '') : ''}</td>`)}
          <td class="num" title=${r.contribFromTx ? 'カードの明細の証券会社への積立から' : null}>${(r.contrib ?? r.planContrib) ? man1(r.contrib ?? r.planContrib).replace('万円', '') : ''}${r.contribFromTx ? html`<small class="muted">（明細）</small>` : ''}</td><td class="num muted">${r.cumAct ? man1(r.cumAct).replace('万円', '') : ''}</td>
          <td class="num muted">${r.gainPlan != null ? man1(r.gainPlan).replace('万円', '') : ''}</td><td class=${cls('num', r.gain < 0 && 'neg')}>${r.gain != null ? man1(r.gain).replace('万円', '') : ''}</td>
          <td class="num muted">${r.planDist != null ? man1(r.planDist).replace('万円', '') : ''}</td><td class="num">${(r.distNet ?? r.dist) != null ? man1(r.distNet ?? r.dist).replace('万円', '') : ''}</td>
          ${showCols.espp && html`<td class="num">${r.shares != null ? Math.round(r.shares).toLocaleString() : ''}</td><td class="num">${r.incentive != null ? man1(r.incentive).replace('万円', '') : ''}</td>`}</tr>`)}</tbody>
      </table></div>
    <//>
    ${!mapped.length && html`<p class="hint">⚠ バランスシートの科目が NISA・一般などに対応づいていません。「科目の対応」で決めると実績が出ます。</p>`}
    <p class="hint">実績の残高は、その月末までに記録した最新の残高です（バランスシート・SBI証券の CSV・Excel の取り込み）。含み益（実績）は証券会社の数字がなければ「残高 − 累計拠出」で出しています。拠出の実績を記録していない月は、家計の明細にあるカードの証券会社への積立（SBI証券・楽天証券の投信積立）を拠出にしています（「（明細）」の印）。</p>
    ${month && html`<${MonthModal} s=${s} row=${month} onClose=${() => setMonth(null)} />`}
    ${mapOpen && html`<${MapModal} s=${s} onClose=${() => setMapOpen(false)} />`}
    ${planOpen && html`<${PlanModal} s=${s} onClose=${() => setPlanOpen(false)} />`}`
}

// 科目 → bucket の対応
function MapModal({ s, onClose }) {
  const set = finSettings()
  const [map, setMap] = useState(() => Object.fromEntries(s.ld_accounts.map(a => [a.id, bucketOf(a, set.bucket_map || {}) || ''])))
  const save = () => { saveFinSettings({ bucket_map: Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v || null])) }); onClose() }
  return html`<${Modal} title="科目の対応（どの残高をどこに数えるか）" onClose=${onClose} footer=${html`<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <p class="hint">バランスシートの科目ごとに、資産の計画と実績のどこに入れるかを選びます。名前から推定していますが、違うものだけ直してください。</p>
    <table class="tbl small"><tbody>${s.ld_accounts.filter(a => !a.archived).map(a => html`<tr><td>${a.name}<small class="muted">　${KIND_LABEL[a.kind]}</small></td><td>
      <select value=${map[a.id]} onChange=${e => setMap({ ...map, [a.id]: e.target.value })}><option value="" selected=${!map[a.id]}>（入れない）</option>${Object.entries(BUCKETS).map(([k, l]) => html`<option value=${k} selected=${map[a.id] === k}>${l}</option>`)}</select></td></tr>`)}</tbody></table>
  <//>`
}

// 計画を作る（運用・DC・持株会ごとに、毎月の積立・賞与月の上乗せ・想定利回り）
function PlanModal({ s, onClose }) {
  const set = finSettings()
  const [line, setLine] = useState('invest')
  const init = l => ({ from: thisYm(), months: 120, start: 0, monthly: l === 'dc' ? 2.75 : l === 'espp' ? 1 : 5, bonus: 0, bonusMonths: '6,12', rate: 3, distYield: 0, reinvest: true, tax: l === 'invest' ? 0 : 20.315, ...(set.asset_plan?.[l] || {}) })
  const [p, setP] = useState(() => Object.fromEntries(Object.keys(LINES).map(l => [l, init(l)])))
  const q = p[line], up = (k, v) => setP({ ...p, [line]: { ...q, [k]: v } })
  const bm = String(q.bonusMonths).split(/[,、\s]+/).map(Number).filter(x => x >= 1 && x <= 12)
  const rows = genPlan({ ...q, months: Number(q.months) || 0, bonusMonths: bm, reinvest: q.reinvest !== false && q.reinvest !== 'false' })
  const distTotal = rows.reduce((a, r) => a + (r.plan_dist || 0), 0)
  const save = async () => {
    if (!rows.length || !confirm(`${LINES[line].label}の計画を ${ymLabel(rows[0].ym)}〜${ymLabel(rows[rows.length - 1].ym)} の ${rows.length}か月分 書き込みます（実績はそのまま）。よろしいですか？`)) return
    const ok = await api.upsert('ld_asset_months', rows.map(r => ({ ym: ymStart(r.ym), bucket: line, plan_value: r.plan_value, plan_contrib: r.plan_contrib, plan_bonus: r.plan_bonus, plan_dist: r.plan_dist })), 'user_id,ym,bucket')
    if (ok) { await saveFinSettings({ asset_plan: { ...(set.asset_plan || {}), [line]: { ...q, bonusMonths: bm.join(',') } } }); onClose() }
  }
  const F = (k, label, unit, step = 'any') => html`<div class="field"><label>${label}</label><div class="inp-u"><input type=${k === 'from' ? 'month' : 'number'} step=${step} value=${q[k]} onInput=${e => up(k, e.target.value)} />${unit && html`<span>${unit}</span>`}</div></div>`
  return html`<${Modal} title="計画を作る" onClose=${onClose} footer=${html`<span class="muted small" style="flex:1">${rows.length ? `${ymLabel(rows[rows.length - 1].ym)}の計画 ${man1(rows[rows.length - 1].plan_value)}` : ''}</span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save} disabled=${!rows.length}>書き込む</button>`}>
    <${Tabs} small tabs=${Object.entries(LINES).map(([k, v]) => [k, v.label])} value=${line} onChange=${setLine} />
    <div class="form" style="margin-top:12px">
      ${F('from', '始める月')}${F('months', '何か月分', 'か月', 1)}
      ${F('start', '始める月の残高', '万円')}${F('rate', '値上がり（年）', '%')}
      ${F('monthly', '毎月の積立', '万円')}${F('bonus', '賞与月の上乗せ', '万円')}
      <div class="field"><label>賞与月</label><input value=${q.bonusMonths} onInput=${e => up('bonusMonths', e.target.value)} placeholder="6,12" /></div>
      ${F('distYield', '分配金・配当の利回り（年）', '%')}${F('tax', '分配金にかかる税', '%')}
      <div class="field"><label>分配金の扱い</label><select value=${String(q.reinvest !== false && q.reinvest !== 'false')} onChange=${e => up('reinvest', e.target.value === 'true')}><option value="true">再投資する（残高に足す）</option><option value="false">受け取る（残高に足さない）</option></select></div>
    </div>
    ${distTotal > 0 && html`<p class="muted small">この計画の分配金（税引後）の合計 ${man1(distTotal)}・最初の年 ${man1(rows.slice(0, 12).reduce((a, r) => a + (r.plan_dist || 0), 0))}・最後の年 ${man1(rows.slice(-12).reduce((a, r) => a + (r.plan_dist || 0), 0))}</p>`}
    <p class="hint">毎月「前月の計画 ×（1＋値上がり率）^(1/12) ＋ 積立 ＋（再投資なら）分配金」で増やします。分配金は「前月の残高 × 利回り ÷ 12 ×（1 − 税）」。NISA なら税は 0%、特定口座・持株会の配当は 20.315%。始める月の残高は、最初の月の拠出として数えます（累計拠出・含み益の起点）。利回りは自分で決める前提の数字で、将来の成績を約束するものではありません。</p>
  <//>`
}

// その月の計画・実績を直す
function MonthModal({ s, row, onClose }) {
  const set = finSettings(), map = set.bucket_map || {}
  const accs = s.ld_accounts.filter(a => !a.archived && bucketOf(a, map))
  const lines = Object.keys(LINES)
  const F = ['plan_value', 'plan_contrib', 'plan_bonus', 'plan_dist', 'contrib', 'bonus', 'incentive', 'shares', 'dist', 'dist_net', 'gain']
  const LBL = { plan_value: '計画', plan_contrib: '計画の積立', plan_bonus: '計画の賞与', plan_dist: '計画の分配金', contrib: '積立（実績）', bonus: '賞与（実績）', incentive: '奨励金', shares: '株数', dist: '分配金・配当', dist_net: '同・税引後', gain: '含み益（証券会社）' }
  const [v, setV] = useState(() => Object.fromEntries(lines.map(l => [l, Object.fromEntries(F.map(k => [k, row.recs[l]?.[k] ?? '']))])))
  const lb = {}; for (const b of s.ld_balances) if (b.as_of <= ymEnd(row.ym) && b.as_of >= ymStart(row.ym)) if (!lb[b.account_id] || lb[b.account_id].as_of < b.as_of) lb[b.account_id] = b
  const [bal, setBal] = useState(() => Object.fromEntries(accs.map(a => [a.id, lb[a.id]?.amount ?? ''])))
  const save = async () => {
    const rows = lines.filter(l => F.some(k => v[l][k] !== '' || row.recs[l]?.[k] != null)).map(l => ({ ym: ymStart(row.ym), bucket: l, ...Object.fromEntries(F.map(k => [k, v[l][k] === '' ? null : Number(v[l][k])])) }))
    await api.upsert('ld_asset_months', rows, 'user_id,ym,bucket')
    const brows = accs.filter(a => bal[a.id] !== '' && bal[a.id] != null && Number(bal[a.id]) !== Number(lb[a.id]?.amount)).map(a => ({ account_id: a.id, as_of: lb[a.id]?.as_of || ymEnd(row.ym), amount: Number(bal[a.id]) }))
    if (brows.length) await api.upsertBalances(brows)
    onClose()
  }
  const show = (l, k) => !(l !== 'espp' && (k === 'shares' || k === 'incentive')) && !(l === 'dc' && /dist/.test(k))
  return html`<${Modal} wide title=${`${ymLabel(row.ym)}の計画と実績（万円）`} onClose=${onClose} footer=${html`<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <p class="hint">月末の残高（実績）はバランスシートの「残高を記録」で入れます（ここでは入れません）。この月の残高：${accs.map(a => `${a.name} ${lb[a.id] ? man1(lb[a.id].amount) : '—'}`).join('・')}</p>
    ${lines.map(l => html`<h4 class="sub-h">${LINES[l].label}</h4><div class="form f3">${F.filter(k => show(l, k)).map(k => html`<div class="field"><label>${LBL[k]}</label><input type="number" step="any" value=${v[l][k]} onInput=${e => setV({ ...v, [l]: { ...v[l], [k]: e.target.value } })} /></div>`)}</div>`)}
  <//>`
}
