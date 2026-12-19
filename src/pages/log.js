// ログ分析：LifeLog（時間・習慣・タスク・メモ）を俯瞰する（ヘルスケアは「健康」、スマホは「デジタル」へ）
import { html, useState, useMemo, useEffect, dayKey, keyToDate, addDays, startOfWeek, round, avg, cls, fmtDate, WD, hours, pct, daysBetween } from '../lib.js'
import { useStore, api, useLifelog, useHealth, reloadLifelog } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, useLocal, go, Stat, openDay, RangeTabs } from '../ui.js'
import { Icon } from '../icons.js'
import { StackedColumns, LineChart, Columns, CellGrid, Meter, Donut, compact } from '../charts.js'
import { DIMS, dimOf, weekList, dimHoursPerWeek, healthOk } from '../analysis.js'
import { useLogSummary } from '../derived.js'
import { refineCfg } from '../refine.js'
import { Q2Card } from './q2.js'
import { useStudyplusWindow } from '../studyplus.js'
import { subjectOf, spSubject } from '../learn.js'

// ヘルスケアの指標。名前は iPhone のショートカットが送る名前（docs/iphone-health.md）。
// g = 表示する見出し、d = 小数の桁、z = 0 を軸に含めない（体重・心拍など）、pct = 0〜1 で届いたら % に直す
// bar = 1日の合計なので棒グラフ（食事はすべて棒）、lo = 目標は「これ以下」（体重など。ほかは「これ以上」）
export const HEALTH_GROUPS = [['act', '活動'], ['heart', '心臓・呼吸'], ['walk', '歩き方'], ['sleep', '睡眠'], ['body', '体の測定値'], ['meal', '食事・栄養'], ['mind', '心']]
const mk = (g, label, unit, d, color, o = {}) => ({ g, label, unit, color, fmt: v => d ? round(v, d) : Math.round(v).toLocaleString(), noZero: !!o.z, pct: !!o.pct, meal: g === 'meal', bar: !!o.bar || g === 'meal', lo: !!o.lo })
export const METRICS = {
  steps: mk('act', '歩数', '歩', 0, 'var(--s6)', { bar: 1 }),
  walking_km: mk('act', 'ウォーキング＋ランニングの距離', 'km', 1, 'var(--s6)', { bar: 1 }),
  active_kcal: mk('act', 'アクティブエネルギー', 'kcal', 0, 'var(--s2)', { bar: 1 }),
  basal_kcal: mk('act', '安静時消費エネルギー', 'kcal', 0, 'var(--s2)', { z: 1 }),
  flights: mk('act', '上った階数', '階', 0, 'var(--s3)', { bar: 1 }),
  exercise_min: mk('act', 'エクササイズ時間', '分', 0, 'var(--s3)', { bar: 1 }),
  stand_min: mk('act', 'スタンド時間', '分', 0, 'var(--s3)', { bar: 1 }),
  heart_rate: mk('heart', '心拍数（1日の平均）', 'bpm', 0, 'var(--s8)', { z: 1 }),
  resting_hr: mk('heart', '安静時心拍数', 'bpm', 0, 'var(--s8)', { z: 1, lo: 1 }),
  walking_hr: mk('heart', '歩行時平均心拍数', 'bpm', 0, 'var(--s8)', { z: 1 }),
  hrv_ms: mk('heart', '心拍変動（HRV）', 'ms', 0, 'var(--s5)', { z: 1 }),
  blood_pressure_sys: mk('heart', '血圧（上）', 'mmHg', 0, 'var(--s8)', { z: 1, lo: 1 }),
  blood_pressure_dia: mk('heart', '血圧（下）', 'mmHg', 0, 'var(--s5)', { z: 1, lo: 1 }),
  spo2_pct: mk('heart', '血中酸素', '%', 1, 'var(--s5)', { z: 1, pct: 1 }),
  respiratory_rate: mk('heart', '呼吸数', '回/分', 1, 'var(--s5)', { z: 1 }),
  vo2max: mk('heart', '心肺機能（VO2max）', 'ml/kg/分', 1, 'var(--s5)', { z: 1 }),
  walking_speed_kmh: mk('walk', '歩行速度', 'km/h', 1, 'var(--s4)', { z: 1 }),
  step_length_cm: mk('walk', '歩幅', 'cm', 0, 'var(--s4)', { z: 1 }),
  double_support_pct: mk('walk', '歩行両脚支持時間', '%', 1, 'var(--s4)', { z: 1, pct: 1 }),
  walking_asymmetry_pct: mk('walk', '歩行非対称性', '%', 1, 'var(--s4)', { pct: 1 }),
  sleep_hours: mk('sleep', '睡眠時間', 'h', 1, 'var(--s7)', { bar: 1 }),
  weight_kg: mk('body', '体重', 'kg', 1, 'var(--s1)', { z: 1, lo: 1 }),
  body_fat_pct: mk('body', '体脂肪率', '%', 1, 'var(--s1)', { z: 1, pct: 1, lo: 1 }),
  bmi: mk('body', 'BMI', '', 1, 'var(--s1)', { z: 1, lo: 1 }),
  lean_mass_kg: mk('body', '除脂肪体重', 'kg', 1, 'var(--s1)', { z: 1 }),
  height_cm: mk('body', '身長', 'cm', 1, 'var(--s1)', { z: 1 }),
  // 食事：あすけん などの食事記録アプリがヘルスケアに書き込んだ栄養素（1日の合計）
  diet_kcal: mk('meal', '摂取エネルギー', 'kcal', 0, 'var(--s4)', { lo: 1 }),
  protein_g: mk('meal', 'たんぱく質', 'g', 0, 'var(--s1)'),
  fat_g: mk('meal', '脂質', 'g', 0, 'var(--s2)', { lo: 1 }),
  sat_fat_g: mk('meal', '飽和脂肪酸', 'g', 1, 'var(--s2)', { lo: 1 }),
  carbs_g: mk('meal', '炭水化物', 'g', 0, 'var(--s3)'),
  sugar_g: mk('meal', '糖分', 'g', 0, 'var(--s3)', { lo: 1 }),
  fiber_g: mk('meal', '食物繊維', 'g', 1, 'var(--s6)'),
  water_ml: mk('meal', '水分', 'mL', 0, 'var(--s5)'),
  sodium_mg: mk('meal', 'ナトリウム', 'mg', 0, 'var(--s8)', { lo: 1 }),
  calcium_mg: mk('meal', 'カルシウム', 'mg', 0, 'var(--s7)'),
  iron_mg: mk('meal', '鉄分', 'mg', 1, 'var(--s8)'),
  vitamin_a_ug: mk('meal', 'ビタミンA', 'µg', 0, 'var(--s2)'),
  thiamin_mg: mk('meal', 'ビタミンB1（チアミン）', 'mg', 2, 'var(--s3)'),
  riboflavin_mg: mk('meal', 'ビタミンB2', 'mg', 2, 'var(--s3)'),
  vitamin_c_mg: mk('meal', 'ビタミンC', 'mg', 0, 'var(--s2)'),
  vitamin_e_mg: mk('meal', 'ビタミンE', 'mg', 1, 'var(--s2)'),
  mindful_min: mk('mind', 'マインドフル時間', '分', 0, 'var(--s5)', { bar: 1 }),
}
// 目標値（設定の healthGoals に { 指標: 値 } で持つ）。達成は lo の指標なら「以下」、ほかは「以上」
export const healthGoals = s => s?.profile?.settings?.healthGoals || {}
export const goalMet = (k, y, g) => g == null || y == null ? null : METRICS[k]?.lo ? y <= g : y >= g
export const saveHealthGoal = (s, k, v) => { const o = { ...healthGoals(s) }; if (v == null) delete o[k]; else o[k] = v; return api.setting('healthGoals', o) }
// ショートカットの単位の違いをならす：% が 0〜1 で届いた、睡眠が分や秒で届いた
export function healthNorm(k, ys) {
  const M = METRICS[k], mx = Math.max(...ys)
  if (M?.pct && mx <= 1) return y => y * 100
  // 睡眠の単位（時間・分・秒）は真ん中の値で決める。24を超えるおかしな日が1つあっても、全部を分とみなさない
  if (k === 'sleep_hours') {
    const s = [...ys].sort((a, b) => a - b), md = s[Math.floor(s.length / 2)]
    if (md > 1440) return y => y / 3600
    if (md > 24) return y => y / 60
  }
  return y => y
}

export function LogPage({ sub }) {
  const s = useStore()
  const ll = useLifelog()
  const sum = useLogSummary(s)
  const [tab, setTab] = useLocal('log.tab', 'time')
  // ヘルスケアは「健康」、スマホは「デジタル」ボードに移った。古いリンク（#/log/health・#/log/phone）や前回のタブはそちらへ
  const t0 = sub || tab, t = t0 === 'health' || t0 === 'phone' ? 'time' : t0
  useEffect(() => { if (sub === 'health') go('health'); if (sub === 'phone') go('digital', 'phone') }, [sub])
  const [range, setRange] = useLocal('log.range', 12)
  return html`<div class="page">
    <${PageHead} title="ログ分析" sub="LifeLog で毎日つけている記録を、週・月・年の単位で振り返る（ヘルスケアは「健康」へ）"
      right=${html`<${RangeTabs} value=${range} onChange=${setRange} /><button class="icon-btn" onClick=${reloadLifelog} title="LifeLog から読み直す"><${Icon} name="refresh" /></button>`} />
    <${Tabs} tabs=${[['time', '時間の使い方'], ['habit', '習慣'], ['task', 'タスク・メモ']]} value=${t} onChange=${k => { setTab(k); if (sub) go('log') }} />

    ${ll?.error && html`<div class="card errbox"><b>LifeLog のデータを読めませんでした</b><p>${ll.error}</p></div>`}
    ${!ll && html`<div class="loading">LifeLog を読み込み中…</div>`}
    ${sum && t === 'time' && html`<${RefineCard} s=${s} sum=${sum} />`}
    ${sum && t === 'time' && html`<${Time} s=${s} sum=${sum} range=${range} />`}
    ${sum && t === 'time' && html`<${Q2Card} s=${s} weeks=${Math.max(4, range)} />`}
    ${sum && t === 'habit' && html`<${Habits} s=${s} sum=${sum} range=${range} />`}
    ${sum && t === 'task' && html`<${Tasks} s=${s} sum=${sum} range=${range} />`}
  </div>`
}

// 記録の補正（refine.js）：何を何時間分け直したか・補正の前後・調整
function RefineCard({ s, sum }) {
  const cfg = refineCfg(s.profile.settings)
  const [open, setOpen] = useLocal('log.refine.open', false)
  const set = (k, v) => api.setting('refine', { ...(s.profile.settings?.refine || {}), [k]: v })
  const map = s.profile.settings?.actionMap || {}
  const R = sum.refine
  const after = dimHoursPerWeek(sum, map, 28), before = sum.raw ? dimHoursPerWeek(sum.raw, map, 28) : null
  const wk = m => m / 60 / Math.max(1, after.covered) * 7
  const moves = Object.entries(R?.moves || {}).filter(([, m]) => wk(m) >= 0.05)
  const dims = Object.keys(DIMS).filter(k => (before?.perWeek[k] || 0) + (after.perWeek[k] || 0) >= 0.05 && Math.abs((before?.perWeek[k] || 0) - (after.perWeek[k] || 0)) >= 0.05)
  return html`<${Card} title="記録の補正" sub=${cfg.on ? 'LifeLog の荒い記録を分け直してから集計しています（LifeLog のデータは変えません）' : '補正はオフです（LifeLog の記録どおりに集計）'}
    right=${html`<label class="check small"><input type="checkbox" checked=${cfg.on} onChange=${e => set('on', e.target.checked)} /> 補正する</label><button class="link" onClick=${() => setOpen(!open)}>${open ? '閉じる' : '調整'}</button>`}>
    ${cfg.on && R && html`<div class="grid g-2">
      <div><b class="small">分け直した時間（直近4週・1週あたり）</b>
        ${moves.length ? html`<table class="tbl"><tbody>${moves.map(([k, m]) => html`<tr><td>${k}</td><td class="num b">${round(wk(m), 1)}h</td></tr>`)}</tbody></table>` : html`<p class="muted small">分け直すところはありませんでした。</p>`}</div>
      <div><b class="small">補正の前 → 後（h/週）</b>
        <table class="tbl"><tbody>${dims.map(k => html`<tr><td><i class="sw" style=${{ background: DIMS[k].color }}></i>${DIMS[k].label}</td><td class="num">${round(before?.perWeek[k] || 0, 1)}</td><td class="num">→</td><td class="num b">${round(after.perWeek[k] || 0, 1)}</td></tr>`)}</tbody></table></div>
    </div>
    <p class="hint">${R.devLast ? `アプリ制作の時間帯はブラウザの履歴（${fmtDate(R.devLast)}まで）から。それより後のたばこの延長は「内容不明」になります。デジタル → 取り込みで履歴を足すと分け直します。` : 'ブラウザの履歴がないため、たばこの延長はアプリ制作に分けられず「内容不明」になります（デジタル → 取り込み）。'}</p>`}
    ${open && html`<div class="form" style="margin-top:6px">
      <div class="field"><label>たばこ1回として数える長さ</label><div class="inp-u"><input type="number" min="3" max="60" value=${cfg.smokeMax} onChange=${e => set('smokeMax', Number(e.target.value) || 15)} /><span>分まで</span></div><div class="hint">超えた分は、制作の時間帯ならアプリ制作、ほかは内容不明</div></div>
      <div class="field"><label>準備・家事として数える長さ</label><div class="inp-u"><input type="number" min="5" max="240" value=${cfg.choresMax} onChange=${e => set('choresMax', Number(e.target.value) || 30)} /><span>分まで</span></div><div class="hint">超えた分のうち、制作の時間帯と重なるところはアプリ制作</div></div>
      <div class="field"><label>寝る時刻（家族の記録はここから睡眠）</label><div class="inp-u"><input type="number" min="18" max="27" value=${cfg.bedtime} onChange=${e => set('bedtime', Number(e.target.value) || 22)} /><span>時</span></div></div>
      <div class="field"><label>起きる時刻</label><div class="inp-u"><input type="number" min="3" max="11" value=${cfg.wake} onChange=${e => set('wake', Number(e.target.value) || 6)} /><span>時</span></div></div>
      <div class="field full"><label class="check"><input type="checkbox" checked=${cfg.nightGap} onChange=${e => set('nightGap', e.target.checked)} /> 夜（寝る〜起きる時刻）の90分以上の記録なしを睡眠にする</label></div>
      <div class="field full"><label class="check"><input type="checkbox" checked=${cfg.devAsLearn} onChange=${e => set('devAsLearn', e.target.checked)} /> アプリ制作を学び（自己投資）として数える（ツインの成長・第2領域・ライフDD にも入る）</label></div>
    </div>`}
  <//>`
}

function Time({ s, sum, range }) {
  const map = s.profile.settings?.actionMap || {}
  const weeks = weekList(range)
  const dimsUsed = Object.keys(DIMS).filter(k => weeks.some(w => sum.weeks[w]?.dims[k]))
  const keys = dimsUsed.map(k => ({ key: k, label: DIMS[k].label, color: DIMS[k].color }))
  // 4週は日ごと（最初の週の月曜から今日まで）、それより長い期間は週ごと
  const daily = range <= 4
  const today = dayKey(new Date())
  const rows = daily
    ? Array.from({ length: 28 }, (_, i) => dayKey(addDays(keyToDate(weeks[0]), i))).filter(k => k <= today).map(k => {
        const v = {}
        for (const [id, m] of Object.entries(sum.byDay[k] || {})) { const d = dimOf(sum.actions[id], map); v[d] = (v[d] || 0) + m / 60 }
        const dt = keyToDate(k)
        return { label: `${dt.getMonth() + 1}/${dt.getDate()}`, d: k, values: v }
      })
    : weeks.map(w => ({ label: `${keyToDate(w).getMonth() + 1}/${keyToDate(w).getDate()}`, w, values: Object.fromEntries(dimsUsed.map(k => [k, (sum.weeks[w]?.dims[k] || 0) / 60])) }))
  const { perWeek, covered } = dimHoursPerWeek(sum, map, range * 7)
  const targets = s.profile.settings?.timeTargets || {}
  const setTarget = (k, v) => api.setting('timeTargets', { ...targets, [k]: v === '' ? null : Number(v) })
  const tot = Object.values(perWeek).reduce((a, b) => a + b, 0)
  // アクション別
  const byAction = {}
  for (const w of weeks) for (const [id, m] of Object.entries(sum.weeks[w]?.actions || {})) byAction[id] = (byAction[id] || 0) + m
  const nDays = Math.max(1, covered)
  const acts = Object.entries(byAction).map(([id, m]) => ({ a: sum.actions[id], m })).filter(x => x.a).sort((a, b) => b.m - a.m)
  // 睡眠
  const days = Array.from({ length: Math.min(range * 7, 90) }, (_, i) => dayKey(addDays(new Date(), -(Math.min(range * 7, 90) - 1 - i))))
  const sleep = days.map(k => ({ x: k, label: `${keyToDate(k).getMonth() + 1}/${keyToDate(k).getDate()}`, value: sum.sleepByDay[k] ? sum.sleepByDay[k] / 60 : 0 }))
  if (!sum.firstDay) return html`<${Empty} icon="⏱" text="LifeLog の「時間」で記録を始めると、ここに集計が出ます。" />`
  return html`
    <div class="hint">記録のある日：${covered}日（${fmtDate(sum.firstDay)} から）。アクションの分類は<button class="link" onClick=${() => go('settings', 'lifelog')}>設定</button>で変えられます。</div>
    <${Card} title=${daily ? '日ごとの時間の使い方' : '週ごとの時間の使い方'}>
      <${StackedColumns} keys=${keys} rows=${rows} every=${daily ? 7 : undefined} tipTitle=${r => daily ? `${fmtDate(r.d)}（${WD[keyToDate(r.d).getDay()]}）` : `${fmtDate(r.w)} の週`} />
    <//>
    <div class="grid g-2">
      <${Card} title="1週間あたりの平均" sub=${`直近${range}週・記録のある日で平均。目標を入れると比べられます`}>
        <table class="tbl"><thead><tr><th>分類</th><th class="num">h/週</th><th class="num">h/日</th><th class="num">目標 h/週</th><th></th></tr></thead>
        <tbody>${Object.entries(perWeek).sort((a, b) => b[1] - a[1]).map(([k, h]) => { const tg = targets[k]; return html`<tr>
          <td><i class="sw" style=${{ background: DIMS[k]?.color }}></i>${DIMS[k]?.label || k}</td><td class="num b">${round(h, 1)}</td><td class="num">${round(h / 7, 1)}</td>
          <td class="num"><input class="mini-num" type="number" value=${tg ?? ''} placeholder="—" onChange=${e => setTarget(k, e.target.value)} /></td>
          <td style="width:30%">${tg ? html`<${Meter} value=${h} max=${tg} thin color=${h >= tg ? 'var(--good)' : 'var(--s1)'} />` : ''}</td></tr>` })}</tbody></table>
      <//>
      <${Card} title="アクション別（合計）">
        <ul class="act-list">${acts.map(({ a, m }) => html`<li><span>${a.icon} ${a.name}</span><small class="muted">${DIMS[dimOf(a, map)]?.label}</small><${Meter} value=${m} max=${acts[0].m} thin color=${DIMS[dimOf(a, map)]?.color} /><b>${hours(m)}</b><small class="muted">${round(m / 60 / nDays, 1)}h/日</small></li>`)}</ul>
      <//>
    </div>
    <${Card} title="睡眠時間（日ごと）" sub="LifeLog の睡眠アクションを、起きた日に集計（7時間に線）">
      <${Columns} data=${sleep} height=${180} onPick=${d => openDay(d.x)} yFmt=${v => v + 'h'} color="var(--s7)" tipFmt=${d => html`<b>${d.label}</b><div>${d.value ? round(d.value, 1) + '時間' : '記録なし'}</div>`} />
    <//>`
}

function Habits({ s, sum, range }) {
  const items = sum.habitItems
  const [wk, setWk] = useState(Math.min(range, 8))
  if (!items.length) return html`<${Empty} icon="✅" text="LifeLog のデイリーで項目を「習慣」にすると、ここに達成状況が出ます。" />`
  const nDays = wk * 7
  const end = new Date()
  const days = Array.from({ length: nDays }, (_, i) => dayKey(addDays(end, -(nDays - 1 - i))))
  const st = v => (v == null ? null : v === '-' ? 'rest' : sum.isDone(v) ? 'done' : 'miss')
  const rows = items.map(h => {
    const hv = sum.vals[h.id] || {}
    const cells = days.map(k => ({ key: k, v: st(hv[k]), title: `${fmtDate(k)}（${WD[keyToDate(k).getDay()]}）${hv[k] == null ? '未入力' : hv[k] === '-' ? '休み' : sum.isDone(hv[k]) ? '達成' : '未達成'}` }))
    const last4 = weekList(4).map(w => sum.habitWeeks[w]?.[h.id]).filter(Boolean)
    const rate = last4.length ? avg(last4.map(x => Math.min(1, x.done / Math.max(1, (h.target || 7) - x.rest)))) : null
    return { label: `${h.icon} ${h.name}`, cells, right: rate != null ? pct(rate) : '—' }
  })
  const weeks = weekList(range)
  const rateSeries = weeks.map(w => ({ x: keyToDate(w).getTime(), y: sum.habitRate(w) == null ? null : Math.round(sum.habitRate(w) * 100), w }))
  // 1年カレンダー（全習慣の達成割合）
  const yWeeks = weekList(53)
  const cal = [0, 1, 2, 3, 4, 5, 6].map(d => ({ label: '月火水木金土日'[d], cells: yWeeks.map(w => { const k = dayKey(addDays(keyToDate(w), d)); const vs = items.map(h => sum.vals[h.id]?.[k]).filter(v => v != null && v !== '-'); const r = vs.length ? vs.filter(sum.isDone).length / vs.length : null; return { key: k, v: k > dayKey(new Date()) ? null : r, title: `${fmtDate(k)} ${r == null ? '記録なし' : Math.round(r * 100) + '%'}` } }) }))
  return html`
    <${SpEvidence} s=${s} sum=${sum} />
    <${Card} title="習慣の記録" sub="緑＝達成・灰＝未達成・斜線＝休み。右端は直近4週の達成率（目標回数に対して）" right=${html`<${Tabs} small tabs=${[[4, '4週'], [8, '8週'], [12, '12週']]} value=${wk} onChange=${setWk} />`}>
      <div class="tbl-wrap"><${CellGrid} rows=${rows} cols=${days} colLabel=${(k, i) => (keyToDate(k).getDay() === 1 ? `${keyToDate(k).getMonth() + 1}/${keyToDate(k).getDate()}` : '')} cell=${wk > 8 ? 11 : 14} /></div>
    <//>
    <${Card} title="週ごとの達成率（全習慣の平均）">
      <${LineChart} height=${200} series=${[{ name: '', color: 'var(--s3)', points: rateSeries, dots: rateSeries.length <= 16 }]} xFmt=${v => { const d = new Date(v); return `${d.getMonth() + 1}/${d.getDate()}` }} yFmt=${v => v + '%'} yTicks=${[0, 25, 50, 75, 100]} />
    <//>
    <${Card} title="1年のカレンダー" sub="その日の習慣の達成割合（濃いほど多く達成）">
      <div class="tbl-wrap"><${CellGrid} rows=${cal} cols=${yWeeks} colLabel=${k => (keyToDate(k).getDate() <= 7 ? `${keyToDate(k).getMonth() + 1}月` : '')} cell=${13} /></div>
    <//>`
}

function Tasks({ s, sum, range }) {
  const [q, setQ] = useState('')
  const weeks = weekList(range)
  const created = weeks.map(w => ({ x: keyToDate(w).getTime(), y: sum.tasksNewByWeek[w] || 0 }))
  const done = weeks.map(w => ({ x: keyToDate(w).getTime(), y: sum.tasksDoneByWeek[w] || 0 }))
  const memos = sum.memos.filter(m => !q || m.content.includes(q))
  return html`
    <div class="stats">
      <${Stat} label="未完了のタスク" value=${`${sum.open.length}件`} />
      <${Stat} label="期限切れ" value=${`${sum.overdue.length}件`} good=${sum.overdue.length === 0} />
      <${Stat} label=${`${range}週で完了`} value=${`${done.reduce((a, b) => a + b.y, 0)}件`} sub=${`追加 ${created.reduce((a, b) => a + b.y, 0)}件`} />
      <${Stat} label=${`${range}週のメモ`} value=${`${sum.memos.filter(m => m.created_at >= addDays(new Date(), -range * 7).toISOString()).length}件`} />
    </div>
    <div class="grid g-2">
      <${Card} title="タスクの流れ（週ごと）">
        <${LineChart} height=${220} series=${[{ name: '追加', color: 'var(--s2)', points: created }, { name: '完了', color: 'var(--s1)', points: done }]} xFmt=${v => { const d = new Date(v); return `${d.getMonth() + 1}/${d.getDate()}` }} yFmt=${v => v} />
      <//>
      <${Card} title="期限切れのタスク">
        ${sum.overdue.length ? html`<ul class="mini-list">${sum.overdue.slice(0, 12).map(t => html`<li>☐ ${t.content}<small class="neg">　${fmtDate(t.due)}</small></li>`)}</ul>` : html`<p class="muted">ありません 👍</p>`}
      <//>
    </div>
    <${Card} title="メモ（気づきの流れ）" right=${html`<div class="search"><input placeholder="メモを検索" value=${q} onInput=${e => setQ(e.target.value)} /></div>`}>
      ${!memos.length ? html`<p class="muted">メモはありません</p>` : html`<ul class="memos">${memos.slice(0, 60).map(m => html`<li><small class="muted">${fmtDate(dayKey(new Date(m.created_at)))} ${new Date(m.created_at).toTimeString().slice(0, 5)}</small><p>${m.content}</p></li>`)}</ul>`}
    <//>`
}

export function Health({ health, range }) {
  const from = dayKey(addDays(new Date(), -range * 7))
  const data = (health || []).filter(h => h.day >= from && healthOk(h))
  const has = k => data.some(h => h.metric === k)
  const keysOf = g => Object.keys(METRICS).filter(k => METRICS[k].g === g && has(k))
  const other = [...new Set(data.map(h => h.metric))].filter(k => !METRICS[k])
  if (!data.length) return html`<${Empty} icon="❤️" title="iPhone のヘルスケアとつなぐ準備ができています" text="歩数・睡眠・体重・心拍、あすけん などの食事の記録を毎日取り込むと、ここに推移が出て、ツインやライフDDにも反映されます。設定の「ヘルスケア連携」から始められます。" action=${html`<button class="btn" onClick=${() => go('settings', 'health')}>連携の設定へ</button>`} />`
  const chart = k => html`<${HealthChart} k=${k} raw=${data.filter(h => h.metric === k)} range=${range} />`
  const latest = data.reduce((m, h) => h.day > m ? h.day : m, '')
  const kinds = new Set(data.map(h => h.metric)).size
  return html`
    <p class="small muted">${kinds}項目を表示中・最新 ${fmtDate(latest)}。データのない項目は出ません</p>
    ${HEALTH_GROUPS.map(([g, title]) => {
      const ks = keysOf(g)
      if (!ks.length) return null
      return html`<div class="section-h"><h2>${title}</h2>${g === 'meal' && html`<span class="muted small">あすけん などがヘルスケアに書き込んだ栄養素。記録のない日は数えません</span>`}</div>
        <div class="grid g-2">${g === 'meal' && html`<${MealBalance} data=${data} />`}${ks.map(chart)}</div>`
    })}
    ${other.length > 0 && html`<div class="section-h"><h2>そのほか</h2></div><div class="grid g-2">${other.map(chart)}</div>`}`
}

/* 1つの指標のグラフ。1日の合計（歩数など）は棒、測った値（体重・心拍など）は線。
   棒は 12週までは1日ごと、半年・1年は週の平均。目標があれば点線を引き、棒は届かなかった日を薄くする */
function HealthChart({ k, raw, range }) {
  const s = useStore()
  const [edit, setEdit] = useState(false)
  const M = METRICS[k] || { label: k, unit: '', fmt: v => round(v, 1), color: 'var(--s1)' }
  const goal = healthGoals(s)[k]
  const n = healthNorm(k, raw.map(h => Number(h.value)))
  const pts = raw.map(h => ({ x: keyToDate(h.day).getTime(), y: n(Number(h.value)), d: h.day }))
  const a = avg(pts.slice(-7).map(p => p.y)), b = avg(pts.slice(-28, -7).map(p => p.y))
  const met7 = goal != null ? pts.slice(-7).filter(p => goalMet(k, p.y, goal)).length : null
  const yFmt = v => Math.abs(v) >= 10000 ? `${round(v / 10000, 1)}万` : compact(v)
  const refY = goal != null ? [{ y: goal, label: `目標 ${M.fmt(goal)}${M.unit}` }] : []
  const sub = `直近7日平均 ${M.fmt(a)}${M.unit}${pts.length > 14 ? `（その前3週 ${M.fmt(b)}${M.unit}）` : ''}${met7 != null ? `・目標に届いた日 ${met7}/${Math.min(7, pts.length)}` : ''}`
  const save = v => { saveHealthGoal(s, k, v); setEdit(false) }
  const right = edit
    ? html`<form style="display:flex;align-items:center;gap:6px" onSubmit=${e => { e.preventDefault(); const v = parseFloat(e.target.g.value); save(isFinite(v) && v > 0 ? v : null) }}>
        <input name="g" type="number" step="any" inputmode="decimal" value=${goal ?? ''} placeholder=${M.lo ? '以下' : '以上'} style="width:84px" autofocus />
        <button class="btn small">保存</button>${goal != null && html`<button type="button" class="link" onClick=${() => save(null)}>消す</button>`}
        <button type="button" class="link" onClick=${() => setEdit(false)}>やめる</button></form>`
    : html`<button class="link" onClick=${() => setEdit(true)} title=${`目標（${M.lo ? 'これ以下' : 'これ以上'}）を決める`}>${goal != null ? `目標 ${M.fmt(goal)}${M.unit}` : '目標を決める'}</button>`
  let body
  if (M.bar) {
    const weekly = range > 12
    let rows = pts.map(p => ({ x: p.d, label: `${Number(p.d.slice(5, 7))}/${Number(p.d.slice(8))}`, value: p.y }))
    if (weekly) {
      const m = new Map(); for (const p of pts) { const w = dayKey(startOfWeek(keyToDate(p.d))); (m.get(w) || m.set(w, []).get(w)).push(p.y) }
      rows = [...m].map(([w, ys]) => ({ x: w, label: `${Number(w.slice(5, 7))}/${Number(w.slice(8))}`, value: avg(ys), n: ys.length }))
    }
    const faint = `color-mix(in srgb, ${M.color} 35%, transparent)`
    if (goal != null) rows = rows.map(r => ({ ...r, color: goalMet(k, r.value, goal) ? M.color : faint }))
    body = html`<${Columns} data=${rows} height=${170} color=${M.color} yFmt=${yFmt} refY=${refY} onPick=${r => openDay(r.x)}
      tipFmt=${r => html`<b>${weekly ? `${fmtDate(r.x)}の週（${r.n}日の平均）` : fmtDate(r.x)}</b><div>${M.fmt(r.value)} ${M.unit}</div>${goal != null && html`<div class="muted">${goalMet(k, r.value, goal) ? '目標に届いた' : '目標まで'}${goalMet(k, r.value, goal) ? '' : ` ${M.fmt(Math.abs(goal - r.value))}${M.unit}`}</div>`}`} />`
  } else {
    body = html`<${LineChart} height=${170} yZero=${!M.noZero} series=${[{ name: '', color: M.color, points: pts }]} refY=${refY} minY=${goal} maxY=${goal} onPoint=${x => openDay(pts.find(q => q.x === x)?.d)}
      xFmt=${v => { const d = new Date(v); return `${d.getMonth() + 1}/${d.getDate()}` }} yFmt=${yFmt}
      tipFmt=${x => { const p = pts.find(q => q.x === x); return html`<b>${fmtDate(p.d)}</b><div>${M.fmt(p.y)} ${M.unit}</div>${goal != null && html`<div class="muted">目標との差 ${p.y - goal >= 0 ? '+' : '−'}${M.fmt(Math.abs(p.y - goal))}${M.unit}</div>`}` }} />`
  }
  return html`<${Card} id=${'hm-' + k} title=${M.label} sub=${sub} right=${right}>${body}<//>`
}

// PFC バランス（エネルギーに占める割合）。目安は「日本人の食事摂取基準（2025年版）」の 18〜49歳
const PFC = [['protein_g', 'たんぱく質', 4, [13, 20], 'var(--s1)'], ['fat_g', '脂質', 9, [20, 30], 'var(--s2)'], ['carbs_g', '炭水化物', 4, [50, 65], 'var(--s3)']]
function MealBalance({ data }) {
  const days = [...new Set(data.filter(h => PFC.some(p => p[0] === h.metric)).map(h => h.day))].sort().slice(-7)
  if (!days.length) return null
  const val = (m, d) => Number(data.find(h => h.metric === m && h.day === d)?.value || 0)
  const parts = PFC.map(([m, label, perG, range, color]) => { const g = avg(days.map(d => val(m, d))); return { label, g, kcal: g * perG, range, color } })
  const total = parts.reduce((x, p) => x + p.kcal, 0)
  const sameDays = m => data.filter(h => h.metric === m && days.includes(h.day)).map(h => Number(h.value))
  const intake = sameDays('diet_kcal'), act = sameDays('active_kcal')
  return html`<${Card} title="PFC バランス" sub=${`記録のある直近${days.length}日の平均。目安は日本人の食事摂取基準（18〜49歳）`}>
    <div style="display:grid;place-items:center"><${Donut} parts=${parts.map(p => ({ label: p.label, value: Math.round(p.kcal), color: p.color }))}
      center=${Math.round(intake.length ? avg(intake) : total).toLocaleString()} sub="kcal／日" size=${150} fmt=${v => `${v.toLocaleString()}kcal`} /></div>
    <ul class="legend-list">${parts.map(p => {
      const r = total ? p.kcal / total * 100 : 0, ok = r >= p.range[0] && r <= p.range[1]
      return html`<li><i style=${{ background: p.color }}></i><span>${p.label} ${Math.round(p.g)}g<small class="muted">　目安 ${p.range[0]}〜${p.range[1]}%</small></span><b>${Math.round(r)}%</b><small class=${ok ? 'muted' : ''} style=${ok ? '' : 'font-weight:700'}>${ok ? '目安内' : r < p.range[0] ? '少なめ' : '多め'}</small></li>`
    })}</ul>
    ${act.length > 0 && html`<p class="small muted" style="margin-top:10px">同じ日の活動エネルギー 平均 ${Math.round(avg(act)).toLocaleString()}kcal</p>`}
  <//>`
}

/* ---------- 習慣の裏付け（つなぎ 9）：LifeLog のデイリーと Studyplus の教材を学びのテーマでつなぐ。直近4週 ---------- */
function SpEvidence({ s, sum }) {
  const w = useStudyplusWindow()
  const subjects = s.ld_learn_subjects.filter(x => !x.archived), map = s.profile.settings?.learnMap || {}
  const ll = s.lifelog
  const rows = useMemo(() => {
    if (!w.recs || !ll || ll.error || !subjects.length) return null
    const days = Array.from({ length: 28 }, (_, i) => dayKey(addDays(new Date(), i - 27))), from = days[0]
    const sp = {}
    for (const r of w.recs) { if (r.date < from || !(r.duration_sec > 0)) continue; const sb = spSubject(r, subjects, map); if (sb) (sp[sb] ||= new Set()).add(r.date) }
    const items = (ll.dailyItems || []).filter(i => !i.hidden && (i.kind === 'check' || i.kind === 'habit' || i.is_habit))
    const by = {}
    for (const i of items) { const sb = subjectOf('i', i, subjects, map); if (sb && sp[sb]) (by[sb] ||= []).push(i) }
    return Object.entries(by).map(([sb, its]) => {
      const did = new Set(days.filter(k => its.some(i => sum.isDone((sum.vals[i.id] || {})[k]))))
      const rest = k => its.every(i => (sum.vals[i.id] || {})[k] === '-')
      const spd = sp[sb]
      return { sb: subjects.find(x => x.id === sb), its, did: did.size, sp: spd.size, both: [...spd].filter(k => did.has(k)).length, spOnly: [...spd].filter(k => !did.has(k) && !rest(k)).sort(), llOnly: [...did].filter(k => !spd.has(k)).length }
    }).sort((a, b) => b.sp - a.sp)
  }, [w.recs, ll, subjects, map, sum])
  if (!rows || !rows.length) return null
  const md = k => `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`
  return html`<${Card} title="習慣の裏付け（Studyplus）" sub="LifeLog の習慣と Studyplus の教材を、学びのテーマでつなぎます（直近4週）。テーマの対応は 学び → テーマと連携 で変えられます">
    <div class="tbl-wrap"><table class="tbl small"><thead><tr><th>テーマ</th><th>LifeLog の習慣</th><th class="num">チェックした日</th><th class="num">Studyplus の日</th><th class="num">両方</th><th class="num">Studyplus だけ</th></tr></thead>
      <tbody>${rows.map(r => html`<tr><td><${Pill} color=${r.sb.color}>${r.sb.name}<//></td><td>${r.its.map(i => i.name).join('・')}</td><td class="num">${r.did}日</td><td class="num">${r.sp}日</td><td class="num">${r.both}日</td><td class="num">${r.spOnly.length}日</td></tr>`)}</tbody></table></div>
    ${rows.filter(r => r.spOnly.length).map(r => html`<p class="small">${r.sb.name}：${r.spOnly.slice(-6).map(md).join('・')}${r.spOnly.length > 6 ? ` ほか${r.spOnly.length - 6}日` : ''} は Studyplus に記録がありますが、LifeLog の習慣（${r.its.map(i => i.name).join('・')}）にチェックがありません。<span class="muted">つけ忘れかもしれません</span></p>`)}
  <//>`
}
