// お金：確定拠出年金（DC）。月ごとの評価額・掛金の累計（元本）は ld_asset_book の bucket 'dc'（万円）。実績のあとは月ごとに試算する
import { html, useState, useMemo, useEffect, useRef, cls, round, ageAt } from '../lib.js'
import { Ref, ChangeAt } from './money-ref.js'
import { api } from '../store.js'
import { Card, Stat, Tabs, Modal, Empty, useLocal } from '../ui.js'
import { LineChart, Columns, manTick } from '../charts.js'
import { man1, ymAdd, ymLabel, thisYm, finSettings, saveFinSettings } from '../fin.js'
import { twr } from './money-book.js'

const n = v => (v == null || v === '' ? 0 : Number(v))
const num = v => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v))
const ymTs = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).getTime()
const r1 = v => (v == null || isNaN(v) ? '' : round(v, 1))
const pctS = v => (v == null || !isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${round(v * 100, 1)}%`)

export function dcRows(s) {
  return (s.ld_asset_book || []).filter(r => r.bucket === 'dc').map(r => ({ ...r, ym: r.ym.slice(0, 7), value: num(r.value), cost: num(r.cost), flow: num(r.flow) })).sort((a, b) => (a.ym < b.ym ? -1 : 1))
}
export function dcConfig(rows) {
  const saved = finSettings().asset_plan?.dc_sim || {}
  const last = [...rows].reverse().find(r => r.flow != null)
  return { monthly: last?.flow ?? 2.75, ret: 3, until: 60, years: 10, ...saved }
}
// 試算：毎月 評価額 ×(1+年率)^(1/12) ＋ 掛金（何歳まで）
export function projectDc(rows, cfg, birthday) {
  const last = [...rows].reverse().find(r => r.value != null)
  if (!last) return []
  const g = (1 + n(cfg.ret) / 100) ** (1 / 12)
  const by = birthday ? Number(birthday.slice(0, 4)) : null, bm = birthday ? Number(birthday.slice(5, 7)) : 1
  let v = last.value, c = last.cost ?? 0
  const out = []
  for (let i = 1; i <= Math.round(n(cfg.years) * 12); i++) {
    const ym = ymAdd(last.ym, i)
    const age = by ? Number(ym.slice(0, 4)) - by - (Number(ym.slice(5)) < bm ? 1 : 0) : null
    const flow = age == null || age < n(cfg.until) ? n(cfg.monthly) : 0
    const gain = v * (g - 1)
    v = v + gain + flow; c += flow
    out.push({ ym, forecast: true, value: v, cost: c, flow, gainM: gain, age })
  }
  return out
}

export function Dc({ s }) {
  const rows = useMemo(() => dcRows(s), [s.ld_asset_book])
  const cfg = dcConfig(rows)
  const fc = useMemo(() => projectDc(rows, cfg, s.profile.birthday), [rows, JSON.stringify(cfg), s.profile.birthday])
  const [range, setRange] = useLocal('dc.range', 'all')
  const [edit, setEdit] = useState(null)
  const [open, setOpen] = useState(false)
  const cur = thisYm()
  if (!rows.length) return html`<${Empty} icon="🏦" title="確定拠出年金（DC）" text="毎月の評価額と、掛金の累計（元本）を記録します。運用益＝評価額 − 掛金の累計。" action=${html`<button class="btn" onClick=${() => setEdit({ ym: cur })}>今月を記録</button>`} />
    ${edit && html`<${DcModal} rows=${rows} init=${edit} onClose=${() => setEdit(null)} />`}`
  const last = rows[rows.length - 1]
  const all = [...rows.map((r, i) => { const p = rows[i - 1]; return { ...r, gainM: p && r.value != null && p.value != null ? r.value - p.value - n(r.flow) : null } }), ...fc]
  const gain = last.value != null && last.cost != null ? last.value - last.cost : null
  const t1 = twr(rows, 12), t3 = twr(rows, 36), tAll = twr(rows, 9999)
  const age = ageAt(s.profile.birthday)
  const from = range === 'all' ? '0000-00' : ymAdd(cur, range === '3y' ? -36 : -60)
  const view = all.filter(r => r.ym >= from)
  const actV = view.filter(r => !r.forecast), fcV = view.filter(r => r.forecast)
  const join = actV.length && fcV.length ? [actV[actV.length - 1]] : []
  const fcEnd = fc[fc.length - 1]
  // 年ごとの運用益（実績＋試算）
  const byYear = {}
  for (const r of all) { if (r.gainM == null) continue; const y = r.ym.slice(0, 4); const o = (byYear[y] ||= { gain: 0, flow: 0, fc: false }); o.gain += r.gainM; o.flow += n(r.flow); if (r.forecast) o.fc = true }
  const years = Object.entries(byYear).filter(([y]) => Number(y) <= Number(cur.slice(0, 4)) + 5)
  return html`
    <div class="stats">
      <${Stat} label=${`評価額（${ymLabel(last.ym)}末）`} value=${man1(last.value)} />
      <${Stat} label="掛金の累計（元本）" value=${man1(last.cost)} sub=${`毎月 ${man1(cfg.monthly)}・${cfg.until}歳まで（前提）`} />
      <${Stat} label="運用益" value=${man1(gain, { sign: true })} good=${gain != null ? gain >= 0 : null} delta=${gain != null && last.cost ? `${round(gain / last.cost * 100, 1)}%` : null} sub="評価額 − 掛金の累計" />
      <${Stat} label="利回り（年率・時間加重）" value=${pctS(tAll)} sub=${`1年 ${pctS(t1)}・3年 ${pctS(t3)}（掛金の入金を除いて計算）`} />
      ${fcEnd && html`<${Stat} label=${`${ymLabel(fcEnd.ym)}の試算`} value=${man1(fcEnd.value)} sub=${`年 ${cfg.ret}% で運用・元本 ${man1(fcEnd.cost)}${fcEnd.age != null ? `・${fcEnd.age}歳` : ''}`} />`}
    </div>
    <div class="grid g-2-1">
      <${Card} title="評価額と掛金の累計" sub=${`濃い面＝掛金の累計（元本）、その上の薄い帯＝運用益${fcEnd ? `。点線の先は試算（${ymLabel(fcEnd.ym)}まで）` : ''}`} right=${html`<${Tabs} small tabs=${[['3y', '3年'], ['5y', '5年'], ['all', 'すべて']]} value=${range} onChange=${setRange} />`}>
        <${LineChart} height=${260} xFmt=${v => { const d = new Date(v); return `${d.getFullYear() % 100}/${d.getMonth() + 1}` }} yFmt=${manTick} refX=${fcV.length ? [{ x: ymTs(fcV[0].ym), label: '試算' }] : []}
          areas=${[{ name: '掛金の累計（元本）', color: 'var(--s7)', opacity: 0.3, points: view.filter(r => r.cost != null).map(r => ({ x: ymTs(r.ym), lo: 0, hi: r.cost })) }, { name: '運用益', color: 'var(--s7)', opacity: 0.12, points: view.filter(r => r.value != null && r.cost != null).map(r => ({ x: ymTs(r.ym), lo: Math.min(r.cost, r.value), hi: Math.max(r.cost, r.value) })) }]}
          series=${[{ name: '評価額', color: 'var(--s7)', points: actV.filter(r => r.value != null).map(r => ({ x: ymTs(r.ym), y: r.value })) }, { name: '評価額（試算）', color: 'var(--s7)', dash: '5 4', points: [...join, ...fcV].map(r => ({ x: ymTs(r.ym), y: r.value })) }, { name: '掛金の累計', color: 'var(--s7)', dash: '2 3', width: 1.2, points: view.filter(r => r.cost != null).map(r => ({ x: ymTs(r.ym), y: r.cost })) }]}
          tipFmt=${x => { const r = view.find(q => ymTs(q.ym) === x); return r && html`<b>${ymLabel(r.ym)}${r.forecast ? '（試算）' : ''}</b><div>評価額 ${man1(r.value)}</div><div>掛金の累計 ${man1(r.cost)}</div><div>運用益 ${man1(r.value - r.cost, { sign: true })}</div>` }} />
      <//>
      <${Card} title="年ごとの運用益" sub=${html`評価額の増加 − 掛金・万円。薄い棒は試算を含む年。持株会・証券口座の年ごとの運用益は${Ref('book')}に`}>
        <${Columns} height=${240} data=${years.map(([y, o]) => ({ x: Number(y), label: y.slice(2), value: o.gain, color: o.fc ? 'color-mix(in srgb, var(--s7) 45%, transparent)' : undefined, o }))} yFmt=${v => round(v, 0)} color="var(--s7)"
          tipFmt=${d => html`<b>${d.x}年${d.o.fc ? '（試算を含む）' : ''}</b><div>運用益 ${man1(d.o.gain, { sign: true })}</div><div>掛金 ${man1(d.o.flow)}</div>`} />
      <//>
    </div>
    <${Card} title="試算の前提" sub=${`毎月 ${cfg.monthly}万円を ${cfg.until}歳まで${age != null ? `（いま ${age}歳）` : ''}・年 ${cfg.ret}% で運用・${cfg.years}年分。利回りは実績を見て自分で決めてください`} right=${html`<button class="btn small ghost" onClick=${() => setOpen(!open)}>${open ? '閉じる' : '前提を変える'}</button>`}>
      ${open && html`<${DcCfg} cfg=${cfg} />`}
    <//>
    <${DcTable} all=${all} cur=${cur} onEdit=${r => !r.forecast && setEdit(r)} onAdd=${() => setEdit({ ym: rows.some(r => r.ym === cur) ? ymAdd(cur, 1) : cur })} />
    ${edit && html`<${DcModal} rows=${rows} init=${edit} onClose=${() => setEdit(null)} />`}`
}

function DcCfg({ cfg }) {
  const [v, setV] = useState(cfg)
  const f = (k, label, unit, step = 'any') => html`<div class="field"><label>${label}</label><div class="inp-u"><input type="number" step=${step} value=${v[k] ?? ''} onInput=${e => setV({ ...v, [k]: e.target.value === '' ? null : Number(e.target.value) })} /><span>${unit}</span></div></div>`
  return html`<div class="form">${f('monthly', '毎月の掛金', '万円')}${f('until', '何歳まで拠出するか', '歳', 1)}${f('ret', '想定の利回り', '%/年')}${f('years', '試算の長さ', '年', 1)}</div>
    <div class="row-end"><button class="btn small" onClick=${async () => { const ap = finSettings().asset_plan || {}; await saveFinSettings({ asset_plan: { ...ap, dc_sim: v } }) }}>保存</button></div>`
}

function DcTable({ all, cur, onEdit, onAdd }) {
  const [span, setSpan] = useLocal('dc.span', '3y')
  const ref = useRef(null)
  const lastAct = [...all].reverse().find(r => !r.forecast)
  const from = span === 'all' ? '0000-00' : ymAdd(lastAct?.ym || cur, span === '1y' ? -12 : span === '3y' ? -36 : -60)
  const to = span === 'all' ? '9999-99' : ymAdd(lastAct?.ym || cur, span === '1y' ? 24 : span === '3y' ? 36 : 60)
  const view = all.filter(r => r.ym >= from && r.ym <= to)
  useEffect(() => { const el = ref.current?.querySelector('tr.fc'); if (el && ref.current) ref.current.scrollTop = Math.max(0, el.offsetTop - 200) }, [span])
  return html`<${Card} title="月ごとの記録と試算" sub="万円。白い行が実績（押すと直せます）、斜体の行が試算" pad=${false}
    right=${html`<${Tabs} small tabs=${[['1y', '前後1〜2年'], ['3y', '前後3年'], ['5y', '前後5年'], ['all', 'すべて']]} value=${span} onChange=${setSpan} /><button class="btn small" onClick=${onAdd}>今月を記録</button>`}>
    <div class="tbl-wrap" style="max-height:520px" ref=${ref}><table class="tbl small cf espp">
      <thead><tr><th class="sticky-c">年月</th><th class="num">掛金</th><th class="num">掛金の累計</th><th class="num">評価額</th><th class="num">その月の運用益</th><th class="num">運用益の累計</th><th class="num">損益率</th></tr></thead>
      <tbody>${view.map(r => { const g = r.value != null && r.cost != null ? r.value - r.cost : null; return html`<tr class=${cls(!r.forecast && 'click', r.forecast && 'fc', r.ym === cur && 'now', r.ym.endsWith('-12') && 'yend')} onClick=${() => onEdit(r)}>
        <td class="sticky-c nowrap">${r.ym.replace('-', '/')}${r.forecast ? html` <small class="muted">試算${r.age != null ? `・${r.age}歳` : ''}</small>` : ''}</td>
        <td class="num">${r1(r.flow)}</td><td class="num muted">${r1(r.cost)}</td><td class="num b">${r1(r.value)}</td>
        <td class=${cls('num', r.gainM < 0 && 'neg')}>${r.gainM != null ? r1(r.gainM) : ''}</td><td class=${cls('num', g < 0 && 'neg')}>${r1(g)}</td><td class="num muted">${g != null && r.cost ? `${round(g / r.cost * 100, 1)}%` : ''}</td></tr>` })}</tbody>
    </table></div>
  <//>`
}

function DcModal({ rows, init, onClose }) {
  const ex = init.id ? init : null
  const [ym, setYm] = useState(init.ym)
  const prev = [...rows].reverse().find(r => r.ym < ym)
  const [v, setV] = useState(() => ({ value: ex?.value ?? '', flow: ex?.flow ?? prev?.flow ?? '', cost: ex?.cost ?? '' }))
  const autoCost = prev?.cost != null ? round(prev.cost + n(v.flow), 4) : null
  const save = () => {
    const row = { ym: `${ym}-01`, bucket: 'dc', value: num(v.value), flow: num(v.flow), cost: v.cost !== '' ? num(v.cost) : autoCost, source: ex?.source || 'manual' }
    if (ex) api.update('ld_asset_book', ex.id, row); else api.upsert('ld_asset_book', [row], 'user_id,ym,bucket')
    onClose()
  }
  const f = (k, label, ph) => html`<div class="field"><label>${label}</label><div class="inp-u"><input type="number" step="any" placeholder=${ph || ''} value=${v[k]} onInput=${e => setV({ ...v, [k]: e.target.value })} /><span>万円</span></div></div>`
  return html`<${Modal} title=${ex ? `DC・${ymLabel(ym)}` : 'DC を記録'} onClose=${onClose} footer=${html`${ex && html`<button class="btn ghost small" onClick=${() => { if (confirm('この月の記録を消しますか？')) { api.remove('ld_asset_book', ex.id); onClose() } }}>消す</button>`}<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>保存</button>`}>
    <div class="form">
      <div class="field"><label>年月</label><input type="month" value=${ym} disabled=${!!ex} onInput=${e => e.target.value && setYm(e.target.value)} /></div>
      ${f('value', '月末の評価額')}${f('flow', 'その月の掛金')}${f('cost', '掛金の累計（元本）', autoCost != null ? `空欄なら ${autoCost}` : '')}
    </div>
  <//>`
}
