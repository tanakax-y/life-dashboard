// ログ分析 → スマホ：iPhone のスクリーンタイムとモバイル通信量
// iOS ではどちらもショートカットやほかのアプリから自動では読めないので、3つの取り方を組み合わせる
//   ・スクリーンタイムの週の値（週1回の手入力）… いちばん確実なので、あれば優先して見せる
//   ・アプリの開閉の記録（ショートカットの個人用オートメーション → Edge Function phone-ingest）… 主なアプリだけの近い値
//   ・モバイル通信量（月1回の手入力。使った GB と契約の容量）
import { html, useState, useMemo, dayKey, keyToDate, addDays, startOfWeek, round, avg, fmtDate, todayKey, daysBetween, WD } from '../lib.js'
import { api, usePhone, SUPABASE_URL } from '../store.js'
import { Card, Stat, Empty, Modal, FormModal, Pill, go } from '../ui.js'
import { Columns, LineChart, StackedColumns, Meter, Legend } from '../charts.js'
import { DIMS, weekList } from '../analysis.js'
import { Icon } from '../icons.js'

const GUIDE = 'https://github.com/tanakax-y/life-dashboard/blob/main/docs/iphone-screen-time.md'
const ENDPOINT = `${SUPABASE_URL}/functions/v1/phone-ingest`
const MANUAL = 'var(--s1)', EST = 'var(--s2)', DATA = 'var(--s6)', OVER = 'var(--s8)'
const APP_COLORS = ['var(--s1)', 'var(--s3)', 'var(--s5)', 'var(--s4)', 'var(--s7)', 'var(--s6)']

// 分 → 「4時間35分」
export const hm = m => { if (m == null || !isFinite(m)) return '—'; const t = Math.round(m), h = Math.floor(t / 60), r = t % 60; return h ? `${h}時間${r ? `${r}分` : ''}` : `${r}分` }
const hShort = m => `${round(m / 60, 1)}h`
// スクリーンタイムの週（日曜はじまりでも月曜はじまりでも）を、ダッシュボードの週（月曜はじまり）に合わせる
export const weekKeyOf = ws => dayKey(startOfWeek(addDays(keyToDate(ws), 1)))
const md = k => fmtDate(k, false)
const ymOf = k => String(k).slice(0, 7)
const monthLabel = k => `${Number(String(k).slice(5, 7))}月`
const ymText = k => `${String(k).slice(0, 4)}年${Number(String(k).slice(5, 7))}月`
const wLabel = w => `${keyToDate(w).getMonth() + 1}/${keyToDate(w).getDate()}`
const gb = v => `${round(Number(v), 1)}GB`
const toMin = (h, m) => (Number(h) || 0) * 60 + (Number(m) || 0)
const split = min => { if (min == null || !isFinite(min)) return { h: '', m: '' }; const t = Math.round(min); return { h: Math.floor(t / 60), m: t % 60 } }
const numOrNull = x => (x === '' || x == null || isNaN(Number(x)) ? null : Number(x))

// 開閉の記録（日 × アプリ）を週（月曜はじまり）ごとにまとめる。今日はまだ途中なので入れない
function summarizeEvents(daily, today) {
  const rows = daily.filter(r => r.day < today)
  let first = null
  for (const r of rows) if (!first || r.day < first) first = r.day
  const weeks = {}
  for (const r of rows) {
    const w = dayKey(startOfWeek(keyToDate(r.day))), m = Number(r.minutes) || 0
    const W = (weeks[w] ||= { min: 0, opens: 0, apps: {} })
    W.min += m; W.opens += r.opens || 0; W.apps[r.app] = (W.apps[r.app] || 0) + m
  }
  // 記録を始めてから昨日までのうち、その週に入る日数（使わなかった日も0分として数える）
  const days = w => { if (!first) return 0; let n = 0; for (let i = 0; i < 7; i++) { const k = dayKey(addDays(keyToDate(w), i)); if (k >= first && k < today) n++ } return n }
  // 直近 n 日のアプリ別（1日あたり）
  const apps = n => {
    if (!first) return { list: [], days: 0 }
    const from = dayKey(addDays(keyToDate(today), -n)), start = from > first ? from : first
    const days = daysBetween(keyToDate(start), keyToDate(today)), by = {}
    for (const r of rows) if (r.day >= start) { const x = (by[r.app] ||= { app: r.app, min: 0, opens: 0 }); x.min += Number(r.minutes) || 0; x.opens += r.opens || 0 }
    return { list: Object.values(by).sort((a, b) => b.min - a.min), days }
  }
  return { weeks, first, days, apps }
}

export function Phone({ s, sum, range }) {
  const ph = usePhone()
  const [edit, setEdit] = useState(null)
  const today = todayKey()
  const set = s.profile.settings?.phone || {}
  const manualRows = s.ld_screen_time_weeks
  const dataRows = s.ld_mobile_data_months
  const ev = useMemo(() => summarizeEvents(ph?.daily || [], today), [ph, today])
  const weeks = weekList(range)
  const manualByW = {}
  for (const r of manualRows) manualByW[weekKeyOf(r.week_start)] = r
  // 週ごとの値（1日あたり・分）。手入力があればそれ、なければ開閉の記録
  const vals = weeks.map(w => {
    const m = manualByW[w], d = ev.days(w)
    const est = d ? (ev.weeks[w]?.min || 0) / d : null
    return m ? { w, perDay: Number(m.total_min) / 7, src: 'manual', row: m, est } : { w, perDay: est, src: est != null ? 'est' : null, est }
  })
  const hasAny = manualRows.length || ev.first || dataRows.length
  const last = vals[vals.length - 2], prev = vals[vals.length - 3]
  const recent4 = vals.slice(-5, -1).filter(v => v.perDay != null)
  const apps7 = ev.apps(7)
  const tot7 = apps7.list.reduce((a, x) => a + x.min, 0), opens7 = apps7.list.reduce((a, x) => a + x.opens, 0)
  const prevYm = ymOf(dayKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)))
  const lastMonth = dataRows.find(r => ymOf(r.month) === prevYm)
  const dataAvg = dataRows.length ? avg(dataRows.slice(-12).map(r => Number(r.used_gb))) : null
  const srcText = v => (v?.src === 'manual' ? 'スクリーンタイム（手入力）' : v?.src === 'est' ? '開閉の記録（主なアプリだけ）' : '')
  const diff = last?.perDay != null && prev?.perDay != null ? last.perDay - prev.perDay : null

  return html`
    <div class="toolbar ph-bar">
      <button class="btn small" onClick=${() => setEdit({ kind: 'week' })}><${Icon} name="plus" size="14" /> スクリーンタイムを入れる</button>
      <button class="btn small soft" onClick=${() => setEdit({ kind: 'month' })}><${Icon} name="plus" size="14" /> 通信量を入れる</button>
      <span style="flex:1"></span>
      <button class="btn small ghost" onClick=${() => setEdit({ kind: 'set' })}>目標・プラン</button>
    </div>
    <p class="hint">スクリーンタイムは、週1回入れた値（スクリーンタイムの画面の数字）があればそれを、なければアプリを開いた・閉じた時刻の記録から出します。開閉の記録は<b>ショートカットで送っている主なアプリだけ</b>の<b>近い値</b>です（送り損ねた回は数えられません）。</p>
    ${ph?.error && html`<div class="card errbox"><b>アプリの開閉の記録を読めませんでした</b><p>${ph.error}</p></div>`}
    ${!hasAny ? html`<${Empty} icon="📱" title="スマホの使い方を記録する準備ができています" text="週に1回スクリーンタイムの数字を、月に1回モバイル通信量を入れると、ここに推移が出ます。ショートカットで主なアプリの開閉を自動で送ることもできます（下の「記録のしかた」）。" />` : html`
    <div class="stats">
      <${Stat} label="先週のスマホ（1日あたり）" value=${hm(last?.perDay)} sub=${srcText(last)}
        delta=${diff != null ? `${diff > 0 ? '+' : '−'}${hm(Math.abs(diff))}` : null} good=${diff != null ? diff <= 0 : null} />
      <${Stat} label="直近4週の平均（1日）" value=${recent4.length ? hm(avg(recent4.map(v => v.perDay))) : '—'} sub=${set.target ? `目標 ${set.target}時間` : ''} />
      <${Stat} label="主なアプリ（直近7日・1日）" value=${apps7.days ? hm(tot7 / apps7.days) : '—'} sub=${apps7.days ? `開いた回数 ${round(opens7 / apps7.days)}回/日` : '開閉の記録なし'} />
      <${Stat} label=${`${monthLabel(prevYm + '-01')}の通信量`} value=${lastMonth ? gb(lastMonth.used_gb) : '—'}
        sub=${lastMonth?.cap_gb ? `契約 ${gb(lastMonth.cap_gb)} の ${Math.round(lastMonth.used_gb / lastMonth.cap_gb * 100)}%` : dataAvg != null ? `平均 ${gb(dataAvg)}` : 'まだ入れていません'} />
    </div>
    <${Card} title="週ごとのスマホ時間（1日あたり）" sub="月曜はじまりの週。スクリーンタイムの週は1日ずれて重なることがあります">
      <${Legend} items=${[{ label: 'スクリーンタイム（手入力）', color: MANUAL }, { label: '開閉の記録（主なアプリだけ）', color: EST }]} />
      <${Columns} height=${200} yFmt=${v => `${round(v, 1)}h`}
        data=${vals.map(v => ({ x: v.w, label: wLabel(v.w), value: v.perDay != null ? v.perDay / 60 : 0, color: v.src === 'manual' ? MANUAL : EST, v }))}
        refY=${set.target ? [{ y: Number(set.target), label: `目標 ${set.target}h` }] : []}
        tipFmt=${d => { const v = d.v; return html`<b>${fmtDate(v.w)} の週</b>
          ${v.src === 'manual' && html`<div>スクリーンタイム 1日 ${hm(v.perDay)}</div><div class="muted">${md(v.row.week_start)}〜${md(dayKey(addDays(keyToDate(v.row.week_start), 6)))}（手入力）</div>`}
          ${v.est != null && html`<div>主なアプリ 1日 ${hm(v.est)}<span class="muted">（開閉の記録）</span></div>`}
          ${v.src == null && html`<div class="muted">記録なし</div>`}` }} />
    <//>
    <div class="grid g-2">
      <${TopApps} rows=${manualRows} onAdd=${() => setEdit({ kind: 'week' })} />
      <${EventApps} ev=${ev} range=${range} />
    </div>
    ${ev.first && html`<${AppTrend} ev=${ev} weeks=${weeks} />`}
    ${sum && html`<${WithTime} sum=${sum} vals=${vals} weeks=${weeks} />`}
    <${DataUsage} rows=${dataRows} set=${set} onEdit=${r => setEdit({ kind: 'month', row: r })} />
    <${Entries} weeksRows=${manualRows} dataRows=${dataRows} onWeek=${r => setEdit({ kind: 'week', row: r })} onMonth=${r => setEdit({ kind: 'month', row: r })} />`}
    <${Guide} ph=${ph} open0=${!!ph && !ev.first && !manualRows.length} />
    ${edit?.kind === 'week' && html`<${WeekModal} rows=${manualRows} value=${edit.row} onClose=${() => setEdit(null)} />`}
    ${edit?.kind === 'month' && html`<${MonthModal} rows=${dataRows} value=${edit.row} onClose=${() => setEdit(null)} />`}
    ${edit?.kind === 'set' && html`<${PhoneSettings} set=${set} onClose=${() => setEdit(null)} />`}`
}

// よく使ったアプリ（いちばん新しい週のスクリーンタイム）
function TopApps({ rows, onAdd }) {
  const r = rows[rows.length - 1]
  if (!r) return html`<${Card} title="よく使ったアプリ（スクリーンタイム）"><${Empty} icon="⌛" text="スクリーンタイムの「週」の画面で、よく使ったアプリの時間を入れると、ここに出ます。" action=${html`<button class="btn small" onClick=${onAdd}>スクリーンタイムを入れる</button>`} /><//>`
  const apps = [...(r.apps || [])].sort((a, b) => b.min - a.min)
  const top = apps[0]?.min || 1
  return html`<${Card} title="よく使ったアプリ（スクリーンタイム）" sub=${`${fmtDate(r.week_start)}〜の週・1日あたり（手入力）`}>
    ${apps.length ? html`<ul class="act-list ph-list">${apps.map(a => html`<li><span>${a.name}</span><small class="muted">${Math.round(a.min / Math.max(1, r.total_min) * 100)}%</small><${Meter} value=${a.min} max=${top} thin color=${MANUAL} /><b>${hShort(a.min / 7)}</b><small class="muted">/日</small></li>`)}</ul>` : html`<p class="muted small">アプリの時間は入っていません（合計 1日 ${hm(r.total_min / 7)}）</p>`}
    <p class="small muted" style="margin-top:10px">合計 1日 ${hm(r.total_min / 7)}${r.pickups != null ? `・持ち上げ 1日 ${Math.round(r.pickups)}回` : ''}${r.notifications != null ? `・通知 1日 ${Math.round(r.notifications)}件` : ''}</p>
  <//>`
}

// 主なアプリ（開閉の記録）
function EventApps({ ev, range }) {
  const { list, days } = ev.apps(range * 7)
  if (!days) return html`<${Card} title="主なアプリ（開閉の記録）"><${Empty} icon="⏱" text="ショートカットでアプリを開いた・閉じた時刻を送ると、アプリごとの時間と開いた回数が出ます（下の「記録のしかた」）。" /><//>`
  const top = list[0]?.min || 1
  return html`<${Card} title="主なアプリ（開閉の記録）" sub=${`直近${days}日・1日あたり。ショートカットで送っているアプリだけの近い値`}>
    ${list.length ? html`<ul class="act-list ph-list">${list.map(a => html`<li><span>${a.app}</span><small class="muted">${round(a.opens / days, 1)}回/日</small><${Meter} value=${a.min} max=${top} thin color=${EST} /><b>${hShort(a.min / days)}</b><small class="muted">${a.opens ? `${round(a.min / a.opens, 1)}分/回` : ''}</small></li>`)}</ul>` : html`<p class="muted small">この期間の記録はありません</p>`}
  <//>`
}

// アプリ別の推移（開閉の記録）
function AppTrend({ ev, weeks }) {
  const total = {}
  for (const w of weeks) for (const [a, m] of Object.entries(ev.weeks[w]?.apps || {})) total[a] = (total[a] || 0) + m
  const names = Object.keys(total).sort((a, b) => total[b] - total[a])
  if (!names.length) return null
  const top = names.slice(0, 5)
  const keys = [...top.map((a, i) => ({ key: a, label: a, color: APP_COLORS[i] })), ...(names.length > 5 ? [{ key: '__other', label: 'その他', color: 'var(--muted2)' }] : [])]
  const rows = weeks.map(w => {
    const d = ev.days(w), A = ev.weeks[w]?.apps || {}, values = {}
    for (const [a, m] of Object.entries(A)) { const k = top.includes(a) ? a : '__other'; values[k] = (values[k] || 0) + (d ? m / d / 60 : 0) }
    return { label: wLabel(w), w, values }
  })
  return html`<${Card} title="アプリ別の推移（開閉の記録）" sub="週ごとの1日あたり。主なアプリだけ">
    <${StackedColumns} keys=${keys} rows=${rows} height=${200} tipTitle=${r => `${fmtDate(r.w)} の週（1日あたり）`} />
  <//>`
}

// 時間の使い方（LifeLog）と並べる
const SIDE_DIMS = ['sleep', 'growth', 'family', 'leisure', 'health']
function WithTime({ sum, vals, weeks }) {
  const llDays = w => { let n = 0; for (let i = 0; i < 7; i++) if (sum.byDay[dayKey(addDays(keyToDate(w), i))]) n++; return n }
  const x = w => keyToDate(w).getTime()
  const dimH = (k, w) => { const n = llDays(w); return n ? round((sum.weeks[w]?.dims[k] || 0) / n / 60, 2) : null }
  const dims = SIDE_DIMS.filter(k => weeks.some(w => sum.weeks[w]?.dims[k]))
  const series = [
    { name: 'スマホ', color: MANUAL, width: 3, dots: weeks.length <= 16, points: vals.map(v => ({ x: x(v.w), y: v.perDay != null ? round(v.perDay / 60, 2) : null })) },
    ...dims.map(k => ({ name: DIMS[k].label, color: DIMS[k].color, dash: '4 3', points: weeks.map(w => ({ x: x(w), y: dimH(k, w) })) })),
  ]
  if (!series[0].points.some(p => p.y != null)) return null
  const lw = weeks[weeks.length - 2], lv = vals[vals.length - 2]
  return html`<${Card} title="時間の使い方と並べる" sub="週ごとの1日あたりの時間。スマホは上のグラフと同じ値、ほかは LifeLog の時間の記録（記録のある日で平均）">
    <${LineChart} height=${220} series=${series} xFmt=${v => { const d = new Date(v); return `${d.getMonth() + 1}/${d.getDate()}` }} yFmt=${v => `${v}h`} />
    ${lv?.perDay != null && html`<div class="tags" style="margin-top:10px"><span class="muted small">先週：</span>
      <${Pill} color=${MANUAL}>スマホ ${hm(lv.perDay)}<//>
      ${dims.map(k => { const h = dimH(k, lw); return h != null ? html`<${Pill} color=${DIMS[k].color}>${DIMS[k].label} ${hm(h * 60)}<//>` : null })}</div>`}
  <//>`
}

// モバイル通信量（月ごと）
function DataUsage({ rows, set, onEdit }) {
  const now = new Date(), cur = ymOf(todayKey())
  const by = Object.fromEntries(rows.map(r => [ymOf(r.month), r]))
  const yms = Array.from({ length: 12 }, (_, i) => ymOf(dayKey(new Date(now.getFullYear(), now.getMonth() - 12 + i, 1))))
  if (by[cur]) yms.push(cur)
  if (!rows.length) return html`<${Card} title="モバイル通信量（月ごと）"><${Empty} icon="📶" text="携帯会社のアプリ（マイページ）で先月のデータ利用量を見て、月に1回入れると、契約の容量と並べて推移が出ます。" action=${html`<button class="btn small" onClick=${() => onEdit(null)}>通信量を入れる</button>`} /><//>`
  const capRow = [...rows].reverse().find(r => r.cap_gb)
  const cap = capRow ? Number(capRow.cap_gb) : null
  const tiers = (set.tiers || []).map(Number).filter(t => t > 0 && t !== cap)
  const data = yms.map(ym => { const r = by[ym], cap1 = r?.cap_gb ? Number(r.cap_gb) : cap; return { x: ym, label: monthLabel(ym), value: r ? Number(r.used_gb) : 0, color: r && cap1 && Number(r.used_gb) > cap1 ? OVER : DATA, r } })
  const used = rows.slice(-12).map(r => Number(r.used_gb))
  const maxRow = rows.slice(-12).reduce((m, r) => (!m || Number(r.used_gb) > Number(m.used_gb) ? r : m), null)
  return html`<${Card} title="モバイル通信量（月ごと）" sub=${[set.plan, cap ? `契約 ${gb(cap)}` : '', tiers.length ? `料金が変わる境目 ${tiers.map(gb).join('・')}` : ''].filter(Boolean).join('・') || '契約の容量を入れると線が出ます'}>
    <div class="stats tight">
      <${Stat} label="12か月の平均" value=${gb(avg(used))} />
      <${Stat} label="いちばん多い月" value=${maxRow ? gb(maxRow.used_gb) : '—'} sub=${maxRow ? ymText(maxRow.month) : ''} />
      ${cap && html`<${Stat} label="契約に対して（平均）" value=${`${Math.round(avg(used) / cap * 100)}%`} sub=${avg(used) < cap * 0.5 ? '小さいプランでも足りるかも' : ''} />`}
    </div>
    <${Columns} height=${200} data=${data} yFmt=${v => `${round(v, 1)}`}
      refY=${[...(cap ? [{ y: cap, label: `契約 ${gb(cap)}` }] : []), ...tiers.map(t => ({ y: t, label: gb(t) }))]}
      tipFmt=${d => html`<b>${ymText(d.x)}</b>${d.r ? html`<div>${gb(d.r.used_gb)}${d.r.cap_gb ? ` ／ 契約 ${gb(d.r.cap_gb)}` : ''}</div>${d.r.memo && html`<div class="muted">${d.r.memo}</div>`}` : html`<div class="muted">未入力</div>`}`} />
    <p class="small muted">縦の目盛りは GB。契約の容量を超えた月は色を変えています</p>
  <//>`
}

// 入力した記録（タップで直す）
function Entries({ weeksRows, dataRows, onWeek, onMonth }) {
  const ws = [...weeksRows].reverse().slice(0, 6), ms = [...dataRows].reverse().slice(0, 6)
  return html`<${Card} title="入力した記録" sub="タップすると直せます">
    <div class="grid g-2 ph-entries">
      <div><h4 class="sub-h">スクリーンタイム（週）</h4>
        ${ws.length ? html`<ul class="mini-list">${ws.map(r => html`<li><button class="link" onClick=${() => onWeek(r)}>${fmtDate(r.week_start)}〜</button>　1日 ${hm(r.total_min / 7)}<small class="muted">${r.apps?.length ? `　${r.apps.slice(0, 2).map(a => a.name).join('・')}…` : ''}</small></li>`)}</ul>` : html`<p class="muted small">まだありません</p>`}</div>
      <div><h4 class="sub-h">通信量（月）</h4>
        ${ms.length ? html`<ul class="mini-list">${ms.map(r => html`<li><button class="link" onClick=${() => onMonth(r)}>${ymText(r.month)}</button>　${gb(r.used_gb)}${r.cap_gb ? html`<small class="muted"> ／ ${gb(r.cap_gb)}</small>` : ''}</li>`)}</ul>` : html`<p class="muted small">まだありません</p>`}</div>
    </div>
  <//>`
}

// 記録のしかた（週1回・月1回の手入力と、ショートカットのオートメーション）
function Guide({ ph, open0 }) {
  const [o, setOpen] = useState(null)
  const open = o ?? open0
  const recent = ph?.recent || []
  return html`<${Card} title="記録のしかた" sub="週1回・月1回の手入力と、iPhone のショートカットで主なアプリの開閉を自動で送るしくみ"
    right=${html`<button class="btn small ghost" onClick=${() => setOpen(!open)}>${open ? '閉じる' : '開く'}</button>`}>
    ${open ? html`<ol class="steps">
      <li><b>週に1回：スクリーンタイムの数字を入れる（いちばん確実）</b>
        <p class="small">iPhone の「設定」→「スクリーンタイム」→「すべてのアクティビティを確認」→ 上の「週」→ 左右にスワイプして先週を出します。「1日の平均」（または週の合計）と、よく使ったアプリの時間を、上の「スクリーンタイムを入れる」から入れます。週の最初の日は、スクリーンタイムの画面に出る日付に合わせてください。</p></li>
      <li><b>月に1回：モバイル通信量を入れる</b>
        <p class="small">携帯会社のアプリ（マイページ）で先月のデータ利用量を見て、「通信量を入れる」から入れます。iPhone の「設定」→「モバイル通信」の数字は、リセットしてからの合計なので、月ごとの量にはなりません。</p></li>
      <li><b>（任意）アプリを開いた・閉じた時刻を自動で送る</b>
        <p class="small">ショートカットの個人用オートメーションで、主なアプリ（SNS・YouTube など）を開いた・閉じたときに記録を送ります。開いてから閉じるまでを使用時間として数えるので<b>近い値</b>です（電波がないとき・送り損ねた回は数えられません。閉じたが届かないときは30分で打ち切ります）。
          1つずつの作り方は <a href=${GUIDE} target="_blank" rel="noopener">スクリーンタイムを送るショートカットの作り方</a>。あらまし：</p>
        <ul class="small muted">
          <li>キーはヘルスケア連携と同じもの（<code>ldh_</code> で始まる）。<button class="link" onClick=${() => go('settings', 'health')}>設定 → iPhone ヘルスケア連携</button>で発行します</li>
          <li>送るショートカット「スマホの記録」を1つ作る：「URLの内容を取得」で下の送信先へ POST、ヘッダ <code>x-ingest-token</code> にキー、本文は JSON で <code>text</code> に「ショートカットの入力」（青い字を<b>長押し</b>して選ぶ）</li>
          <li>「オートメーション」→「＋」→「アプリ」→ アプリを選ぶ →「開いている」→「すぐに実行」→「次へ」→ アクション「テキスト」に <code>YouTube 開いた</code>、続けて「ショートカットを実行」で「スマホの記録」</li>
          <li>閉じたときも同じように「閉じている」と <code>YouTube 閉じた</code> で作る（アプリごとに2つ。まずは1〜2個のアプリから）</li>
        </ul>
        <div class="code"><div class="muted small">送信先</div><code>${ENDPOINT}</code></div>
        <div class="code"><div class="muted small">本文の例</div><pre>${'{ "text": "YouTube 開いた" }'}</pre></div>
        <h4 class="sub-h">最近受け取った記録</h4>
        ${ph?.error ? html`<p class="small neg">${ph.error}</p>` : !ph ? html`<p class="small muted">読み込み中…</p>` : recent.length ? html`<ul class="mini-list ph-recent">${recent.map(e => { const d = new Date(e.at); return html`<li><small class="muted">${md(dayKey(d))}（${WD[d.getDay()]}）${d.toTimeString().slice(0, 5)}</small><span>${e.app}</span><b class=${e.event === 'open' ? 'ph-open' : 'ph-close'}>${e.event === 'open' ? '開いた' : '閉じた'}</b></li>` })}</ul>` : html`<p class="small muted">まだ受け取っていません。ショートカットを ▶ で動かすと、ここに出ます（右上の ↻ で読み直し）。</p>`}
      </li>
    </ol>` : html`<p class="small muted">週1回：スクリーンタイムの「週」の数字／月1回：携帯会社のアプリの先月の利用量／自動：ショートカットでアプリの開閉を送る（近い値）。${recent[0] ? ` 最後に受け取った記録：${md(dayKey(new Date(recent[0].at)))} ${new Date(recent[0].at).toTimeString().slice(0, 5)} ${recent[0].app}` : ''}</p>`}
  <//>`
}

// 時間・分の入力（モーダルの外で定義する。中で定義すると入力のたびに作り直されて、文字を打てなくなる）
const HM = ({ h, m, onH, onM }) => html`<div class="inp-u ph-hm"><input type="number" min="0" inputmode="numeric" value=${h} onInput=${e => onH(e.target.value)} /><span>時間</span><input type="number" min="0" max="59" inputmode="numeric" value=${m} onInput=${e => onM(e.target.value)} /><span>分</span></div>`

// スクリーンタイムの週の値を入れる
function WeekModal({ rows, value, onClose }) {
  const lastRow = rows[rows.length - 1]
  // 週の始まりは、前に入れた週にそろえる（はじめては日曜。スクリーンタイムの週は日曜はじまり）
  const wd = lastRow ? keyToDate(lastRow.week_start).getDay() : 0
  const defStart = () => { const t = keyToDate(todayKey()); return dayKey(addDays(t, -((t.getDay() - wd + 7) % 7) - 7)) }
  const names = (lastRow?.apps || []).map(a => a.name)
  const fromRow = (r, ws) => ({
    ws, id: r?.id || null, basis: 'avg', ...split(r ? Number(r.total_min) / 7 : null),
    apps: Array.from({ length: 5 }, (_, i) => { const a = r?.apps?.[i]; return a ? { name: a.name, ...split(a.min) } : { name: r ? '' : names[i] || '', h: '', m: '' } }),
    pickups: r?.pickups ?? '', notifications: r?.notifications ?? '', memo: r?.memo || '',
  })
  const [v, setV] = useState(() => (value ? fromRow(value, value.week_start) : (ws => fromRow(rows.find(r => r.week_start === ws), ws))(defStart())))
  const up = patch => setV(o => ({ ...o, ...patch }))
  const pickWeek = ws => { const r = rows.find(x => x.week_start === ws); setV(o => (r ? fromRow(r, ws) : { ...o, ws, id: null })) }
  const setApp = (i, patch) => setV(o => ({ ...o, apps: o.apps.map((a, j) => (j === i ? { ...a, ...patch } : a)) }))
  const tot = toMin(v.h, v.m), perDay = v.basis === 'avg' ? tot : tot / 7
  const err = !v.ws ? '週の最初の日を選んでください' : tot <= 0 ? 'スクリーンタイムの時間を入れてください' : perDay > 24 * 60 ? '1日24時間を超えています' : null
  const save = () => {
    if (err) return
    const apps = v.apps.filter(a => a.name.trim() && toMin(a.h, a.m) > 0).map(a => ({ name: a.name.trim(), min: toMin(a.h, a.m) }))
    api.upsert('ld_screen_time_weeks', [{ week_start: v.ws, total_min: v.basis === 'avg' ? tot * 7 : tot, apps, pickups: numOrNull(v.pickups), notifications: numOrNull(v.notifications), memo: v.memo.trim() }], 'user_id,week_start')
    if (value && value.week_start !== v.ws && !v.id) api.remove('ld_screen_time_weeks', value.id)
    onClose()
  }
  const end = v.ws ? dayKey(addDays(keyToDate(v.ws), 6)) : null
  return html`<${Modal} title=${v.id ? 'スクリーンタイム（週）を直す' : 'スクリーンタイムを入れる'} onClose=${onClose} footer=${html`
    ${v.id && html`<button class="btn danger ghost" onClick=${() => { if (confirm('この週の記録を削除しますか？')) { api.remove('ld_screen_time_weeks', v.id); onClose() } }}>削除</button>`}
    <span style="flex:1"></span>
    ${err && html`<span class="err small">${err}</span>`}
    <button class="btn ghost" onClick=${onClose}>キャンセル</button>
    <button class="btn" disabled=${!!err} onClick=${save}>保存</button>`}>
    <div class="form">
      <div class="field"><label>週の最初の日</label><input type="date" value=${v.ws} max=${todayKey()} onInput=${e => pickWeek(e.target.value)} />
        ${v.ws && html`<div class="hint">${WD[keyToDate(v.ws).getDay()]}曜はじまり：${md(v.ws)}〜${md(end)}${v.id ? '（入力済みの週。上書きします）' : ''}</div>`}</div>
      <div class="field"><label>入れ方</label><select value=${v.basis} onChange=${e => up({ basis: e.target.value })}><option value="avg" selected=${v.basis === 'avg'}>1日の平均</option><option value="total" selected=${v.basis === 'total'}>週の合計</option></select></div>
      <div class="field full"><label>スクリーンタイム（${v.basis === 'avg' ? '1日の平均' : '週の合計'}）</label>
        <${HM} h=${v.h} m=${v.m} onH=${x => up({ h: x })} onM=${x => up({ m: x })} />
        ${tot > 0 && html`<div class="hint">${v.basis === 'avg' ? `週の合計 ${hm(tot * 7)}` : `1日の平均 ${hm(tot / 7)}`}</div>`}</div>
      <div class="field full"><label>よく使ったアプリ（週の合計・任意）</label>
        <div class="hint" style="margin-top:0">「週」の画面のアプリの時間は1週間の合計です。上から5つまで</div>
        ${v.apps.map((a, i) => html`<div class="ph-app"><input value=${a.name} placeholder=${`アプリ ${i + 1}`} onInput=${e => setApp(i, { name: e.target.value })} />
          <${HM} h=${a.h} m=${a.m} onH=${x => setApp(i, { h: x })} onM=${x => setApp(i, { m: x })} /></div>`)}</div>
      <div class="field"><label>持ち上げ（1日の平均・任意）</label><div class="inp-u"><input type="number" min="0" inputmode="numeric" value=${v.pickups} onInput=${e => up({ pickups: e.target.value })} /><span>回</span></div></div>
      <div class="field"><label>通知（1日の平均・任意）</label><div class="inp-u"><input type="number" min="0" inputmode="numeric" value=${v.notifications} onInput=${e => up({ notifications: e.target.value })} /><span>件</span></div></div>
      <div class="field full"><label>メモ</label><input value=${v.memo} placeholder="出張で移動が多かった など" onInput=${e => up({ memo: e.target.value })} /></div>
    </div>
  <//>`
}

// モバイル通信量（月）を入れる
function MonthModal({ rows, value, onClose }) {
  const last = rows[rows.length - 1], now = new Date()
  const prev = ymOf(dayKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)))
  const init = value ? { ym: ymOf(value.month), used_gb: value.used_gb, cap_gb: value.cap_gb ?? '', memo: value.memo || '' } : { ym: prev, used_gb: '', cap_gb: last?.cap_gb ?? '', memo: '' }
  const save = o => {
    const month = `${o.ym}-01`
    api.upsert('ld_mobile_data_months', [{ month, used_gb: o.used_gb, cap_gb: o.cap_gb > 0 ? o.cap_gb : null, memo: o.memo || '' }], 'user_id,month')
    if (value && value.month !== month) api.remove('ld_mobile_data_months', value.id)
  }
  return html`<${FormModal} title=${value ? `${ymText(value.month)}の通信量を直す` : 'モバイル通信量を入れる'} value=${init} onClose=${onClose} onSave=${save}
    onDelete=${value ? () => api.remove('ld_mobile_data_months', value.id) : null}
    fields=${[
      { key: 'ym', label: '月', type: 'month', check: x => (/^\d{4}-\d{2}$/.test(x || '') ? null : '月を選んでください'), hint: '携帯会社のアプリ（マイページ）で、その月のデータ利用量を見て入れます' },
      { key: 'used_gb', label: '使ったデータ量', type: 'number', unit: 'GB', step: 'any', min: 0, check: x => (x === '' || x == null || isNaN(Number(x)) || Number(x) < 0 ? '使った量を入れてください' : null) },
      { key: 'cap_gb', label: '契約の容量', type: 'number', unit: 'GB', step: 'any', min: 0, hint: '空欄は無制限・段階制のプラン（料金が変わる境目は「目標・プラン」で）' },
      { key: 'memo', label: 'メモ', full: true, placeholder: '旅行でテザリング など' },
    ]} />`
}

// 目標・プラン（どの端末でも同じになるよう、プロフィールの設定に保存）
function PhoneSettings({ set, onClose }) {
  const init = { target: set.target ?? '', plan: set.plan || '', tiers: (set.tiers || []).join(', ') }
  const save = o => api.setting('phone', { ...set, target: o.target > 0 ? o.target : null, plan: (o.plan || '').trim(), tiers: String(o.tiers || '').split(/[,、，\s]+/).map(Number).filter(x => x > 0).sort((a, b) => a - b) })
  return html`<${FormModal} title="スマホの目標・プラン" value=${init} onClose=${onClose} onSave=${save}
    fields=${[
      { key: 'target', label: 'スマホの1日の目標', type: 'number', unit: '時間', step: 'any', min: 0, hint: '週ごとのグラフに線が出ます。空欄なら出しません' },
      { key: 'plan', label: '携帯会社・プランのメモ', placeholder: '会社名・プラン名など（自分だけが見られます）' },
      { key: 'tiers', label: '料金が変わる境目（GB）', full: true, placeholder: '例：3, 20', hint: '段階制のプランなら、料金が変わる量をカンマで区切って入れると、通信量のグラフに線が出ます' },
    ]} />`
}
