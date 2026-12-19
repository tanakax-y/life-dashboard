// 日記：タテ＝日（1/1〜12/31）、ヨコ＝年のマトリックス。過去の今日、どこで何をしていたか
// 場所は写真の位置情報・Google タイムラインから取り込んだ「日別の居場所」。マスを押すとその日のメモを書ける
import { html, useState, useEffect, useMemo, useRef, useLayoutEffect, pad, WD, todayKey, keyToDate, dayKey, ageInYear, cls, groupBy, isEnter, hours, round } from '../lib.js'
import { useStore, useLifelog } from '../store.js'
import { Card, PageHead, Empty, Modal, Tabs, useLocal } from '../ui.js'
import { Icon } from '../icons.js'
import { tripTitle } from '../derived.js'
import { tripPeriod } from './travel.js'
import { DAY_METRICS, useDaySummary, metricMap } from '../metrics.js'
import { useDiary, saveMemo, shortPlace, shortRoute, dayKind, tripsByDay } from '../diary.js'
import { DiaryImport } from './diary-import.js'
import { holidayName } from '../holidays.js'
import { itemsAt, cellView } from './daily-matrix.js'

const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const ROW = 34, MH = 26 // 行の高さ（まだ描いていない月の高さに使う。styles.css の .dx と同じ）
const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
const validDay = (y, md) => md !== '02-29' || isLeap(y)
const KINDS = [['far', '遠出（自宅から30km超・旅）'], ['abroad', '海外'], ['near', '近場・自宅'], ['photo', '写真だけ（場所なし）']]
// 月日を1日ずらす（うるう年の 2/29 も通る）
const shiftMd = (md, n) => { const d = new Date(2024, +md.slice(0, 2) - 1, +md.slice(3, 5) + n); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const mdText = md => `${+md.slice(0, 2)}月${+md.slice(3, 5)}日`
const wdOf = k => WD[keyToDate(k).getDay()]
// 曜日の色：土曜は青、日曜・祝日は赤
const dayCls = k => { const w = keyToDate(k).getDay(); return holidayName(k) ? 'hol' : w === 0 ? 'sun' : w === 6 ? 'sat' : '' }
const ageText = (birthday, y) => { const a = ageInYear(birthday, y); return a != null && a >= 0 ? `${a}歳` : '' }

// そのマスの中身（場所・旅・出来事・メモ・LifeLog のメモ）
function dayInfo(ctx, k) {
  const r = ctx.days?.get(k), trips = ctx.trips.get(k), events = ctx.events[k], notes = ctx.notes?.get(k)
  const kind = dayKind(r, trips)
  const label = r?.place ? shortPlace(r.place) : trips ? shortPlace(trips[0].places?.[0]?.name || tripTitle(trips[0])) : r?.photos ? `📷 ${r.photos}` : ''
  const lld = ctx.lld?.get(k)
  return { r, trips, events, notes, lld, kind, label, memo: r?.memo || '', any: !!(r?.place || r?.photos || r?.memo || trips || events || notes) }
}

export function Diary({ sub }) {
  const s = useStore()
  const d = useDiary()
  const today = todayKey()
  const [open, setOpen] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(sub || '') && sub <= today ? sub : null))
  const [imp, setImp] = useState(false)
  const [order, setOrder] = useLocal('diary.order', 'desc')
  const [md, setMd] = useState(today.slice(5))
  const trips = useMemo(() => tripsByDay(s.ld_trips), [s.ld_trips])
  const events = useMemo(() => groupBy(s.ld_events.filter(e => e.date && e.date <= today), e => e.date), [s.ld_events, today])
  const [color, setColor] = useLocal('diary.color', 'place')
  // LifeLog のデイリー（日記のチェック・やったこと・その日の記録）を日付ごとに（つなぎ 14）。読むだけ・直近400日
  const ll = useLifelog()
  const lld = useMemo(() => {
    if (!ll || ll.error) return null
    const items = Object.fromEntries((ll.dailyItems || []).filter(i => !i.hidden).map(i => [i.id, i]))
    const m = new Map()
    for (const v of ll.dailyValues || []) { const it = items[v.item_id]; if (!it || v.value == null || v.value === '') continue; if (!m.has(v.day)) m.set(v.day, []); m.get(v.day).push({ it, value: v.value }) }
    for (const xs of m.values()) xs.sort((a, b) => (a.it.position ?? 0) - (b.it.position ?? 0))
    return m
  }, [ll])
  // 日記に置いた LifeLog の項目（食事・あすけんなど。学び → 毎日の記録の「項目の置き場所」で変えられる）
  const places = s.profile.settings?.llPlace
  const mealIds = useMemo(() => (ll && !ll.error ? new Set(itemsAt(ll, places, 'diary').map(i => i.id)) : null), [ll, places])
  const ctx = { days: d.days, notes: d.notes, lld, mealIds, trips, events, world: s.ld_world_events || [], setColor, birthday: s.profile.birthday, today }
  const nowY = +today.slice(0, 4)
  // 列にする年：記録（場所・メモ・旅）のいちばん古い年から今年まで
  const first = useMemo(() => {
    let f = nowY
    if (d.days) for (const k of d.days.keys()) f = Math.min(f, +k.slice(0, 4))
    for (const k of trips.keys()) f = Math.min(f, +k.slice(0, 4))
    return Math.max(f === nowY ? nowY - 9 : f, nowY - 80)
  }, [d.days, trips, nowY])
  const years = useMemo(() => { const ys = []; for (let y = nowY; y >= first; y--) ys.push(y); return order === 'asc' ? ys.reverse() : ys }, [first, nowY, order])
  const placed = useMemo(() => { let n = 0; if (d.days) for (const r of d.days.values()) if (r.place) n++; return n }, [d.days])
  const memos = useMemo(() => { let n = 0; if (d.days) for (const r of d.days.values()) if (r.memo) n++; return n }, [d.days])

  return html`<div class="page">
    <${PageHead} title="日記" sub="タテが日、ヨコが年。過去の今日、どこで何をしていたかを並べて見る"
      right=${html`<button class="btn soft" onClick=${() => setImp(true)}><${Icon} name="refresh" size="16" /> 場所を取り込む</button>
        <button class="btn" onClick=${() => setOpen(today)}><${Icon} name="edit" size="16" /> 今日のメモ</button>`} />
    ${d.error && html`<div class="card errbox"><b>日記を読み込めませんでした</b><p>${d.error}</p></div>`}
    ${!d.days && !d.error && html`<div class="loading">読み込み中…</div>`}
    ${d.days && !placed && html`<div class="card setup"><div><b>写真・タイムラインの場所がまだ入っていません</b>
      <p class="sub">写真の位置情報と Google タイムラインから作った「日別の居場所」の表（.xlsx / .csv）を取り込むと、各マスに場所が入ります。メモはいつでも書けます</p></div>
      <button class="btn" onClick=${() => setImp(true)}>表を取り込む</button></div>`}
    ${d.days && html`
      <${OnThisDay} ctx=${ctx} md=${md} setMd=${setMd} first=${first} onOpen=${setOpen} />
      ${(m => color === 'place' || color === 'memo' || color === 'meal' ? m(null) : html`<${MetricOf} color=${color} render=${m} />`)(metric => html`<${Matrix} ctx=${{ ...ctx, metric, memoMode: color === 'memo', mealMode: color === 'meal' }} years=${years} order=${order} setOrder=${setOrder} onOpen=${setOpen} onPickMd=${setMd}
        color=${color} setColor=${setColor} stat=${`場所 ${placed.toLocaleString()}日・メモ ${memos.toLocaleString()}日`} />`)}`}
    ${open && d.days && html`<${DayModal} date=${open} ctx=${ctx} onGo=${setOpen} onClose=${() => setOpen(null)} />`}
    ${imp && html`<${DiaryImport} onClose=${() => setImp(false)} />`}
  </div>`
}

/* ---------- 過去の今日（同じ月日を年ごとに） ---------- */
function OnThisDay({ ctx, md, setMd, first, onOpen }) {
  const [all, setAll] = useState(false)
  const nowY = +ctx.today.slice(0, 4), isToday = md === ctx.today.slice(5)
  const items = []
  for (let y = nowY; y >= first; y--) {
    if (!validDay(y, md)) continue
    const k = `${y}-${md}`
    if (k > ctx.today) continue
    const x = dayInfo(ctx, k)
    if (x.any || k === ctx.today) items.push({ y, k, ...x })
  }
  const LIMIT = matchMedia('(max-width: 900px)').matches ? 3 : 6, shown = all ? items : items.slice(0, LIMIT)
  return html`<${Card} title=${isToday ? `過去の今日（${mdText(md)}）` : `過去の${mdText(md)}`} sub="同じ日付のその年に、どこにいて何をしていたか"
    right=${html`<button class="icon-btn" aria-label="前の日" onClick=${() => setMd(shiftMd(md, -1))}><${Icon} name="chevl" /></button>
      ${!isToday && html`<button class="btn ghost small" onClick=${() => setMd(ctx.today.slice(5))}>今日</button>`}
      <button class="icon-btn" aria-label="次の日" onClick=${() => setMd(shiftMd(md, 1))}><${Icon} name="chev" /></button>`}>
    ${items.length ? html`<div class="dx-otd">${shown.map(x => html`<button class=${cls('dx-oc', 'k-' + (x.kind || 'none'), x.k === ctx.today && 'now')} onClick=${() => onOpen(x.k)}>
        <span class="dx-oc-h"><b>${x.y}年</b><span class=${cls('dx-w', dayCls(x.k))}>${wdOf(x.k)}曜${holidayName(x.k) && '・' + holidayName(x.k)}</span>${ageText(ctx.birthday, x.y) && html`<span>${ageText(ctx.birthday, x.y)}</span>`}${x.k === ctx.today && html`<span class="pill">今日</span>`}</span>
        ${x.r?.place ? html`<span class="dx-oc-p" title=${x.r.route || x.r.place}>${shortRoute(x.r.route) || shortPlace(x.r.place)}</span>`
          : x.label ? html`<span class="dx-oc-p">${x.label}</span>` : html`<span class="dx-oc-p muted">場所の記録なし</span>`}
        ${x.memo ? html`<span class="dx-oc-m">${x.memo}</span>` : x.k === ctx.today && html`<span class="dx-oc-m muted">押すと今日のメモを書けます</span>`}
        ${x.trips && html`<span class="dx-oc-x">✈ ${x.trips.map(tripTitle).join('、')}</span>`}
        ${x.events && html`<span class="dx-oc-x">★ ${x.events.map(e => e.title).join('、')}</span>`}
        ${x.notes && html`<span class="dx-oc-x">LifeLog のメモ ${x.notes.length}件</span>`}
      </button>`)}</div>
      ${items.length > LIMIT && html`<div style="margin-top:10px"><button class="link" onClick=${() => setAll(!all)}>${all ? '閉じる' : `ほかの年も見る（あと${items.length - LIMIT}年）`}</button></div>`}`
      : html`<${Empty} icon="📔" title="この日の記録はまだありません" />`}
  </${Card}>`
}

/* ---------- マトリックスの色の切り替え（つなぎ 15）：場所のかわりに、その日の数字の多い・少ないで塗る。数字は ld_day_summary（metrics.js）から ---------- */
const COLORS = {
  memo: { label: 'メモ', hint: '自分のメモを書いた日に、その文を出します。マスを押すと書けます' },
  place: { label: '場所' },
  meal: { label: '食事など', hint: 'LifeLog のデイリーのうち日記に置いた項目（食事・あすけんなど）を出します' },
  study: { ...DAY_METRICS.study_min, field: 'study_min' },
  spend: { ...DAY_METRICS.spend, field: 'spend' },
  steps: { ...DAY_METRICS.steps, field: 'steps' },
  sleep: { ...DAY_METRICS.sleep_h, field: 'sleep_h' },
}
// 0 より大きい日を4段階に（四分位）。map：日付 → 値
function levels(map, key) {
  if (!map) return { key, loading: true }
  const xs = [...map.values()].filter(v => v > 0).sort((a, b) => a - b)
  const q = p => xs[Math.min(xs.length - 1, Math.floor(xs.length * p))]
  const th = xs.length ? [q(0.25), q(0.5), q(0.75)] : []
  return { key, map, th, n: xs.length, lv: v => (!(v > 0) ? 0 : 1 + th.filter(t => v > t).length) }
}
function MetricOf({ color, render }) {
  const sum = useDaySummary(), f = COLORS[color]?.field
  const m = useMemo(() => metricMap(sum, f), [sum, f])
  return render(levels(m, color))
}

/* ---------- マトリックス（月ごとに、見えそうになったら描く） ---------- */
function Matrix({ ctx, years, order, setOrder, onOpen, onPickMd, stat, color, setColor }) {
  const M = ctx.metric, C = COLORS[color] || COLORS.place, MM = color === 'memo' || color === 'meal'
  const wrap = useRef(null)
  const todayMd = ctx.today.slice(5), curM = +todayMd.slice(0, 2), nowY = +ctx.today.slice(0, 4)
  const scrollToEl = (el, smooth, above = 0) => {
    const w = wrap.current; if (!w || !el) return
    const head = w.querySelector('thead')?.offsetHeight || 0
    const top = el.getBoundingClientRect().top - w.getBoundingClientRect().top + w.scrollTop - head - above
    w.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' })
  }
  const toToday = smooth => scrollToEl(wrap.current?.querySelector(`tr[data-md="${todayMd}"]`), smooth, ROW * 3)
  // 開いたときは今日の行を見せる（左端は今年）
  useLayoutEffect(() => { toToday(false) }, [])
  useEffect(() => { if (wrap.current) wrap.current.scrollLeft = order === 'asc' ? wrap.current.scrollWidth : 0 }, [order])
  const onClick = e => {
    const td = e.target.closest('td[data-d]'); if (td) return onOpen(td.dataset.d)
    const th = e.target.closest('tr[data-md] > th'); if (th) onPickMd(th.parentElement.dataset.md)
  }
  return html`<${Card} title="日記マトリックス" sub=${`マスを押すとメモを書けます・${stat}`}
    right=${html`<${Tabs} small tabs=${[['desc', '新しい年から'], ['asc', '古い年から']]} value=${order} onChange=${setOrder} />`}>
    <div class="dx-bar">
      <div class="chips">${MONTH_DAYS.map((_, i) => html`<button class=${cls('chip', i + 1 === curM && 'on')} onClick=${() => scrollToEl(wrap.current?.querySelector(`tbody[data-m="${i + 1}"]`), true)}>${i + 1}月</button>`)}
        <button class="btn ghost small" onClick=${() => toToday(true)}>今日へ</button></div>
      <div class="dx-legend">${MM ? html`<span><i class="dx-sw k-memo"></i>${color === 'meal' ? '記録のある日' : 'メモを書いた日'}</span>` : !M ? KINDS.map(([k, l]) => html`<span><i class=${cls('dx-sw', 'k-' + k)}></i>${l}</span>`)
        : M.loading ? html`<span>${C.label}を読み込み中…</span>`
        : !M.n ? html`<span>${C.label}の記録がありません</span>`
        : html`<span title=${C.hint}>${C.label}：少ない</span>${[1, 2, 3, 4].map(i => html`<span title=${i === 1 ? `〜${C.fmt(M.th[0])}` : i === 4 ? `${C.fmt(M.th[2])}〜` : `${C.fmt(M.th[i - 2])}〜${C.fmt(M.th[i - 1])}`}><i class=${cls('dx-sw', 'lv-' + i)} style=${{ '--mc': C.color }}></i></span>`)}<span>多い（${M.n.toLocaleString()}日）</span>`}
        ${!MM && html`<span><i class="dx-sw dot m"></i>メモあり</span>`}<span><i class="dx-sw dot e"></i>出来事</span>
        <span><b class="dx-wd sat">土</b>土曜</span><span><b class="dx-wd sun">日</b>日曜</span><span><b class="dx-wd hol">祝</b>祝日</span></div>
    </div>
    <div class="dx-colors"><span class="muted small">色</span><${Tabs} small tabs=${Object.entries(COLORS).map(([k, x]) => [k, x.label])} value=${color} onChange=${setColor} />
      ${MM && html`<span class="muted small">${C.hint}</span>`}
      ${M && C.hint && html`<span class="muted small">${C.hint}。マスの濃さは、記録のある日の中での多い・少ない（4段階）</span>`}</div>
    <div class="dx-wrap" ref=${wrap} onClick=${onClick}>
      <table class=${cls('dx', M && 'metric', MM && 'memo')} style=${M && C.color ? { '--mc': C.color } : null}>
        <thead><tr><th class="dx-d" title="日付を押すと、上の「過去の今日」がその日に変わります">日付</th>${years.map(y => html`<th class=${cls(y === nowY && 'now')}>${y}<small>${ageText(ctx.birthday, y) || ' '}</small></th>`)}</tr></thead>
        ${MONTH_DAYS.map((_, i) => html`<${MonthBody} key=${i} m=${i + 1} years=${years} ctx=${ctx} root=${wrap} eager=${Math.abs(i + 1 - curM) <= 1} rank=${Math.abs(i + 1 - curM)} />`)}
      </table>
    </div>
  </${Card}>`
}

// 今月とその前後は最初に描く。ほかの月は、見えそうになったとき（IntersectionObserver）か、手が空いたときに1か月ずつ描く
const idle = (f, ms) => { const t = setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1000 }) : f()), ms); return () => clearTimeout(t) }
function MonthBody({ m, years, ctx, root, eager, rank }) {
  const ref = useRef(null)
  const [on, setOn] = useState(eager)
  useEffect(() => {
    if (on) return
    const stop = idle(() => setOn(true), 600 + rank * 250)
    if (!ref.current || typeof IntersectionObserver === 'undefined') return stop
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { setOn(true); io.disconnect() } }, { root: root.current, rootMargin: '500px 0px' })
    io.observe(ref.current)
    return () => { stop(); io.disconnect() }
  }, [on])
  const n = MONTH_DAYS[m - 1], todayMd = ctx.today.slice(5)
  if (!on) return html`<tbody ref=${ref} data-m=${m} class="dx-ph"><tr style=${{ height: `${MH + n * ROW}px` }}><th class="dx-d">${m}月</th><td colspan=${years.length}></td></tr></tbody>`
  const rows = []
  for (let dd = 1; dd <= n; dd++) {
    const md = `${pad(m)}-${pad(dd)}`
    rows.push(html`<tr data-md=${md} class=${cls(md === todayMd && 'today')}><th class="dx-d" title="この日の「過去の今日」を見る">${m}/${dd}</th>${years.map(y => cell(ctx, y, md))}</tr>`)
  }
  return html`<tbody ref=${ref} data-m=${m}><tr class="dx-mh"><th class="dx-d">${m}月</th><td colspan=${years.length}></td></tr>${rows}</tbody>`
}

function cell(ctx, y, md) {
  if (!validDay(y, md)) return html`<td class="na"></td>`
  const k = `${y}-${md}`
  const hol = holidayName(k), dc = dayCls(k)
  // 曜日はマスの左に1文字（祝日は「祝」）。これからの日にも出す
  const wd = html`<b class=${cls('dx-wd', dc)}>${hol ? '祝' : wdOf(k)}</b>`
  if (k > ctx.today) return html`<td class="fut" title=${hol}>${wd}</td>`
  const x = dayInfo(ctx, k)
  const M = ctx.metric?.map ? ctx.metric : null, C = M && COLORS[M.key], mv = M ? M.map.get(k) : undefined, lv = M ? M.lv(mv) : 0
  const tip = [`${y}/${+md.slice(0, 2)}/${+md.slice(3, 5)}(${wdOf(k)})${hol ? ' ' + hol : ''}`, mv > 0 && `${C.label} ${C.fmt(mv)}`, x.r?.route || x.r?.place, x.trips && '✈ ' + x.trips.map(tripTitle).join('、'),
    x.events && '★ ' + x.events.map(e => e.title).join('、'), x.memo && '✎ ' + x.memo.slice(0, 120)].filter(Boolean).join('\n')
  if (ctx.mealMode) {
    const ms = (x.lld || []).filter(v => ctx.mealIds?.has(v.it.id)).map(v => ({ v, c: cellView(v.it, v.value) })).filter(o => o.c.t && o.c.c !== 'rest')
    const txt = ms.map(o => (o.c.c === 'ok' ? o.v.it.name : o.c.t)).join(' / ')
    return html`<td data-d=${k} class=${cls(ms.length && 'k-memo', k === ctx.today && 'td-today')} title=${[tip, ...ms.map(o => `${o.v.it.name}：${o.v.value}`)].join('\n')}>${wd}${txt && html`<span class="dx-p">${txt}</span>`}</td>`
  }
  if (ctx.memoMode) return html`<td data-d=${k} class=${cls(x.memo && 'k-memo', k === ctx.today && 'td-today')} title=${tip}>${wd}${x.memo && html`<span class="dx-p">${x.memo}</span>`}${x.events && html`<i class="dx-dot e"></i>`}</td>`
  const text = M && mv > 0 ? html`<span class="dx-p dx-v">${C.fmt(mv)}</span>` : x.label ? html`<span class="dx-p">${x.label}</span>` : x.memo ? html`<span class="dx-p dx-mt">${x.memo}</span>` : ''
  return html`<td data-d=${k} class=${cls(M ? lv && 'lv-' + lv : x.kind && 'k-' + x.kind, M && !lv && 'lv-0', k === ctx.today && 'td-today')} title=${tip}>${wd}${text}${(x.memo || x.events) && html`<i class=${cls('dx-dot', x.memo ? 'm' : 'e')}></i>`}</td>`
}

/* ---------- その日：場所の詳しい記録・旅・出来事・LifeLog のメモと、自分のメモ ---------- */
function DayModal({ date, ctx, onGo, onClose }) {
  const x = dayInfo(ctx, date), r = x.r
  const [text, setText] = useState(x.memo)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setText(ctx.days?.get(date)?.memo || '') }, [date])
  const dirty = text.replace(/\s+$/, '') !== x.memo
  const save = async () => { if (!dirty) return true; setBusy(true); const ok = await saveMemo(date, text); setBusy(false); return ok }
  const goTo = async k => { if (!k || k > ctx.today) return; if (await save()) onGo(k) }
  const close = () => { if (dirty && !confirm('書きかけのメモを保存せずに閉じますか？')) return; onClose() }
  // Esc キーはダイアログを開いたときの関数を呼ぶので、いつも最新の close を通す
  const closeRef = useRef(close); closeRef.current = close
  const y = +date.slice(0, 4), md = date.slice(5)
  const yearKey = n => { const yy = y + n, m2 = validDay(yy, md) ? md : '02-28'; return `${yy}-${m2}` }
  const prevDay = dayKey(new Date(y, +md.slice(0, 2) - 1, +md.slice(3, 5) - 1)), nextDay = dayKey(new Date(y, +md.slice(0, 2) - 1, +md.slice(3, 5) + 1))
  const age = ageText(ctx.birthday, y)
  const facts = r && [['自宅・職場', r.home_work], ['移動', r.transport], ['最遠', r.far_place ? `${shortPlace(r.far_place)}${r.far_km != null ? `（${Math.round(r.far_km).toLocaleString()}km）` : ''}` : r.far_km >= 1 ? `自宅から${Math.round(r.far_km).toLocaleString()}km` : ''],
    ['写真', r.photos ? `${r.photos}枚` : ''], ['根拠', r.source]].filter(f => f[1])
  const hol = holidayName(date)
  return html`<${Modal} title=${`${y}年${mdText(md)}（${wdOf(date)}${hol ? '・' + hol : ''}）${age ? '・' + age : ''}`} onClose=${() => closeRef.current()} footer=${html`
    ${date === ctx.today ? html`<span class="pill">今日</span>` : ''}
    <span style="flex:1"></span>
    <button class="btn ghost" onClick=${close}>閉じる</button>
    <button class="btn" disabled=${!dirty || busy} onClick=${async () => { if (await save()) onClose() }}>${busy ? '保存中…' : '保存'}</button>`}>
    <div class="dx-nav">
      <button class="btn ghost small" onClick=${() => goTo(yearKey(-1))}>‹ 1年前</button>
      <button class="btn ghost small" onClick=${() => goTo(prevDay)}>‹ 前の日</button>
      <button class="btn ghost small" disabled=${nextDay > ctx.today} onClick=${() => goTo(nextDay)}>次の日 ›</button>
      <button class="btn ghost small" disabled=${yearKey(1) > ctx.today} onClick=${() => goTo(yearKey(1))}>1年後 ›</button>
    </div>
    <div class=${cls('dx-info', x.kind && 'k-' + x.kind)}>
      ${r?.place ? html`<div class="dx-pl"><b>${r.place}</b></div>
        ${r.route && r.route !== r.place && html`<p class="small dx-route">${r.route}</p>`}`
        : html`<p class="muted small">${r?.photos ? `写真が${r.photos}枚ありますが、場所の情報はありません` : 'この日の場所の記録はありません'}</p>`}
      ${facts?.length > 0 && html`<dl class="dx-facts">${facts.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>`}
    </div>
    <${DayNumbers} date=${date} ctx=${ctx} onColor=${ctx.setColor} />
    ${x.trips && html`<div class="dx-x">${x.trips.map(t => html`<p>✈ <a class="link" href="#/travel">${tripTitle(t)}</a> <span class="muted small">${tripPeriod(t)}</span></p>`)}</div>`}
    ${x.events && html`<div class="dx-x">${x.events.map(e => html`<p>★ ${e.title}${e.note ? html` <span class="muted small">${e.note}</span>` : ''}</p>`)}</div>`}
    ${x.lld && html`<${LifelogDay} xs=${x.lld} memo=${x.memo} mealIds=${ctx.mealIds} />`}
    ${x.notes && html`<div class="dx-ll"><h4>LifeLog のメモ</h4>${x.notes.map(n => html`<p><span class="muted small">${new Date(n.created_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}</span> ${n.content}</p>`)}</div>`}
    <div class="field" style="margin-top:14px"><label for="dx-memo">自分のメモ</label>
      <textarea id="dx-memo" rows="6" value=${text} onInput=${e => setText(e.target.value)} placeholder="この日のこと（誰と・何をした・思ったこと。写真を見て思い出したことを書き足しても）"
        onKeyDown=${async e => { if (isEnter(e) && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (await save()) onClose() } }}></textarea>
      <span class="muted small">Ctrl + Enter でも保存できます。場所の記録（取り込み）を取り込み直しても、メモは消えません</span></div>
  </${Modal}>`
}

// その日の数字（ld_day_summary）と世の中の出来事。数字を押すと、その数字で塗ったマトリックスにする
function DayNumbers({ date, ctx, onColor }) {
  const sum = useDaySummary(), r = sum?.get(date)
  const keys = [['study_min', 'study'], ['spend', 'spend'], ['steps', 'steps'], ['sleep_h', 'sleep'], ['weight_kg'], ['income']]
  const xs = r ? keys.filter(([f]) => r[f] > 0) : []
  const world = ctx.world.filter(e => !e.recur && e.start_date <= date && (e.end_date || e.start_date) >= date)
  if (!xs.length && !world.length && !r?.book_min) return null
  return html`<div class="dx-num">
    ${xs.length > 0 && html`<div class="dx-num-tiles">${xs.map(([f, c]) => { const M = DAY_METRICS[f]; return html`<button class="dx-num-t" disabled=${!c} title=${c ? `${M.label}で塗る` : M.hint} onClick=${() => c && onColor(c)}>
      <span class="muted small">${M.label}</span><b style=${{ color: M.color }}>${M.fmt(r[f])}</b>${f === 'study_min' && r.book_min > 0 ? html`<span class="muted small">うち本 ${hours(r.book_min)}</span>` : ''}</button>` })}</div>`}
    ${world.length > 0 && html`<div class="dx-x">${world.slice(0, 5).map(e => html`<p>🌐 <a class="link" href="#/world">${e.title}</a></p>`)}${world.length > 5 ? html`<p class="muted small">ほか${world.length - 5}件</p>` : ''}</div>`}
  </div>`
}


// その日の LifeLog のデイリー（つなぎ 14）：チェックしたこと・時刻や文の記録。「日記」にチェックしてここにメモがない日は、書き足せることを伝える
const llDone = v => v != null && v !== '' && v !== '0' && v !== '-' && !(Number(v) === 0 && !isNaN(Number(v)))
function LifelogDay({ xs: all, memo, mealIds }) {
  const meals = all.filter(x => mealIds?.has(x.it.id) && x.value !== '-' && llDone(x.value)), xs = all.filter(x => !meals.includes(x))
  const checks = xs.filter(x => x.it.kind === 'check' || x.it.kind === 'habit')
  const done = checks.filter(x => llDone(x.value)), rest = xs.filter(x => !checks.includes(x) && x.value !== '-')
  const diary = checks.find(x => /日記/.test(x.it.name) && llDone(x.value))
  if (!done.length && !rest.length && !meals.length) return null
  return html`<div class="dx-ll"><h4>LifeLog のデイリー</h4>
    ${meals.length > 0 && html`<div class="dx-meal">${meals.map(x => html`<p><span class="muted small">${x.it.name}</span> ${x.it.kind === 'check' || x.it.kind === 'habit' ? '○' : x.value}${x.it.unit && x.it.kind !== 'check' ? x.it.unit : ''}</p>`)}</div>`}
    ${diary && !memo && html`<p class="small">LifeLog で「${diary.it.name}」にチェックしています。下の「自分のメモ」に書くと、このマトリックスに残ります</p>`}
    ${done.length > 0 && html`<p><span class="muted small">できたこと</span> ${done.map(x => x.it.name).join('・')}${checks.length > done.length ? html` <span class="muted small">（${done.length}/${checks.length}）</span>` : ''}</p>`}
    ${rest.map(x => html`<p><span class="muted small">${x.it.name}</span> ${x.value}${x.it.unit ? x.it.unit : ''}</p>`)}
  </div>`
}
