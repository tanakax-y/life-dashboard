// 旅の記録：行った・行く予定・いつか行きたい旅を、世界地図・都道府県マップ・一覧で振り返る
import { html, useState, useEffect, useMemo, useRef, keyToDate, todayKey, fmtDate, daysBetween, man, cls, clamp, dateIssue, isEnter, uuid } from '../lib.js'
import { api, S } from '../store.js'
import { Tabs, Empty, FormModal, useLocal, Stat } from '../ui.js'
import { Icon } from '../icons.js'
import { useWidth } from '../charts.js'
import { tripTitle } from '../derived.js'
import { MetPeople, metField, metInit, saveMet } from './met-people.js'
import { searchPlaces, countryName, countryOptions, PREFS, prefName, loadWorld, loadJapan } from '../geo.js'

export const TRIP_STATUS = {
  done: { label: '行った', color: 'var(--s1)' },
  plan: { label: '行く予定', color: 'var(--s2)' },
  wish: { label: 'いつか行きたい', color: 'var(--s7)' },
}
export const TRIP_KINDS = [['family', '家族旅行'], ['partner', '夫婦・パートナー'], ['solo', 'ひとり旅'], ['friends', '友人と'], ['work', '出張・仕事'], ['other', 'その他']]
const KIND_LABEL = Object.fromEntries(TRIP_KINDS)
const RANK = { done: 3, plan: 2, wish: 1 }

// 時期の表示（精度に合わせて「2019年8月頃」「2019/8/10〜8/15（5泊6日）」など）
export function tripPeriod(t) {
  if (!t.start_date) return '時期は未定'
  const d = keyToDate(t.start_date)
  if (t.date_precision === 'year') return `${d.getFullYear()}年頃`
  if (t.date_precision === 'month') return `${d.getFullYear()}年${d.getMonth() + 1}月頃`
  if (!t.end_date || t.end_date === t.start_date) return `${fmtDate(t.start_date)}${t.end_date ? '（日帰り）' : ''}`
  const e = keyToDate(t.end_date), n = daysBetween(d, e)
  return `${fmtDate(t.start_date)}〜${e.getFullYear() === d.getFullYear() ? `${e.getMonth() + 1}/${e.getDate()}` : fmtDate(t.end_date)}（${n}泊${n + 1}日）`
}
const placeSub = p => (p.country === 'JP' ? (p.pref && prefName(p.pref) !== p.name ? prefName(p.pref) : '日本') : countryName(p.country))
const placeKey = p => (p.lat != null && p.lng != null ? `${Number(p.lat).toFixed(2)},${Number(p.lng).toFixed(2)}` : p.country ? `c:${p.country}${p.pref ? ':' + p.pref : ''}` : null)
const level = n => (n >= 4 ? 3 : n >= 2 ? 2 : n >= 1 ? 1 : 0)

// 国・都道府県・地点ごとに、その旅を引けるようにする
function buildIndex(trips) {
  const country = {}, pref = {}, place = {}
  for (const t of trips) {
    const cs = new Set(), ps = new Set()
    for (const p of t.places || []) {
      if (p.country) cs.add(p.country)
      if (p.country === 'JP' && p.pref) ps.add(p.pref)
      const k = placeKey(p); if (!k) continue
      const m = (place[k] ||= { key: k, name: p.name, lat: p.lat, lng: p.lng, country: p.country, trips: [], status: 'wish' })
      if (!m.trips.includes(t)) m.trips.push(t)
      if (RANK[t.status] > RANK[m.status]) m.status = t.status
    }
    cs.forEach(c => (country[c] ||= []).push(t))
    ps.forEach(c => (pref[c] ||= []).push(t))
  }
  const doneCount = list => (list || []).filter(t => t.status === 'done').length
  const best = list => (list || []).reduce((b, t) => (!b || RANK[t.status] > RANK[b] ? t.status : b), null)
  return { country, pref, place, doneCount, best }
}

export function Travel({ s, onTrip }) {
  const [filter, setFilter] = useLocal('travel.filter', 'all')
  const [mapTab, setMapTab] = useLocal('travel.map', 'world')
  const [q, setQ] = useState('')
  const [focus, setFocus] = useState(null)
  const trips = s.ld_trips
  const idx = useMemo(() => buildIndex(trips), [trips])
  const today = todayKey()
  const done = trips.filter(t => t.status === 'done')
  const visitedC = Object.keys(idx.country).filter(c => idx.doneCount(idx.country[c]) > 0)
  const visitedP = Object.keys(idx.pref).filter(c => idx.doneCount(idx.pref[c]) > 0)
  const last = done.filter(t => t.start_date && t.start_date <= today).sort((a, b) => (a.start_date < b.start_date ? 1 : -1))[0]
  const next = trips.filter(t => t.status === 'plan' && t.start_date && t.start_date >= today).sort((a, b) => (a.start_date > b.start_date ? 1 : -1))[0]
  const ql = q.trim().toLowerCase()
  const shown = trips.filter(t => (filter === 'all' || t.status === filter)
    && (!focus || (focus.type === 'country' ? (t.places || []).some(p => p.country === focus.code) : focus.type === 'pref' ? (t.places || []).some(p => p.pref === focus.code) : (t.places || []).some(p => placeKey(p) === focus.code)))
    && (!ql || [tripTitle(t), t.impression, t.note, t.companions, ...(t.places || []).flatMap(p => [p.name, placeSub(p)])].join(' ').toLowerCase().includes(ql)))
  const add = () => onTrip({ status: filter === 'all' ? 'done' : filter })
  if (!trips.length) return html`<${Empty} icon="🧭" title="旅の記録をはじめましょう" text="行った旅・行く予定の旅・いつか行きたい場所を登録すると、世界地図と都道府県マップに印がつきます。時期・誰と・感想・コメントも残せます。" action=${html`<button class="btn" onClick=${add}>旅を追加</button>`} />`
  return html`
    <div class="stats tight">
      <${Stat} label="行った旅" value=${`${done.length}回`} sub=${last ? `最近：${tripTitle(last)}（${tripPeriod(last)}）` : ''} />
      <${Stat} label="訪れた国・地域" value=${`${visitedC.length}`} sub=${`海外 ${visitedC.filter(c => c !== 'JP').length}か国・地域`} onClick=${() => setMapTab('world')} />
      <${Stat} label="訪れた都道府県" value=${`${visitedP.length} / 47`} sub=${visitedP.length >= 47 ? '全国制覇！' : `あと ${47 - visitedP.length}`} onClick=${() => setMapTab('japan')} />
      <${Stat} label="次の旅" value=${next ? `あと${daysBetween(new Date(), keyToDate(next.start_date))}日` : '—'} sub=${next ? tripTitle(next) : '予定を入れると出ます'} onClick=${next ? () => onTrip(next) : null} />
      <${Stat} label="いつか行きたい" value=${`${trips.filter(t => t.status === 'wish').length}か所`} onClick=${() => setFilter('wish')} />
    </div>
    <section class="card map-card">
      <header class="card-h"><div><h3>${MAP_TITLE[mapTab] || MAP_TITLE.world}</h3><p class="sub">${mapTab === 'world' ? '国の濃さは行った回数。点は行き先（クリックで一覧を絞り込み）。ホイールで拡大・縮小、左右にドラッグで地図をスライド'
          : mapTab === 'globe' ? '国の濃さは行った回数。ドラッグで地球儀を回す・ホイールで拡大・縮小。点は行き先（クリックで一覧を絞り込み）'
          : `行った都道府県 ${visitedP.length} / 47。濃さは行った回数。ホイールで拡大・縮小、拡大中はドラッグで動かせる`}</p></div>
        <div class="card-r"><${Tabs} small tabs=${[['world', '世界'], ['globe', '地球儀'], ['japan', '日本']]} value=${mapTab} onChange=${k => { setMapTab(k); setFocus(null) }} /></div></header>
      <div class="card-b">
        ${mapTab === 'japan' ? html`<${JapanMap} idx=${idx} focus=${focus} onFocus=${setFocus} />`
          : mapTab === 'globe' ? html`<${GlobeMap} idx=${idx} focus=${focus} onFocus=${setFocus} />`
          : html`<${WorldMap} idx=${idx} focus=${focus} onFocus=${setFocus} />`}
        <${MapLegend} world=${mapTab !== 'japan'} />
      </div>
    </section>
    <div class="toolbar">
      <div class="chips">${[['all', 'すべて'], ...Object.entries(TRIP_STATUS).map(([k, x]) => [k, x.label])].map(([k, l]) => html`<button class=${cls('chip', filter === k && 'on')} onClick=${() => setFilter(k)}>${l}</button>`)}</div>
      ${focus && html`<button class="chip on" onClick=${() => setFocus(null)} title="絞り込みを解除">${focus.label} ✕</button>`}
      <div class="search"><input type="search" value=${q} placeholder="旅・場所・感想を検索" aria-label="旅を検索" onInput=${e => setQ(e.target.value)} /></div>
      <span style="flex:1"></span>
      <button class="btn" onClick=${add}><${Icon} name="plus" size="16" /> 旅を追加</button>
    </div>
    ${!shown.length ? html`<${Empty} icon="🔎" text="条件に合う旅はありません" />` : html`<${TripList} trips=${shown} onTrip=${onTrip} />`}`
}

const MAP_TITLE = { world: '世界地図', globe: '地球儀', japan: '都道府県マップ' }
function MapLegend({ world }) {
  return html`<div class="legend map-legend">
    <span><i class="lv1"></i>1回</span><span><i class="lv2"></i>2〜3回</span><span><i class="lv3"></i>4回以上</span>
    <span><i class="lg-plan"></i>行く予定</span><span><i class="lg-wish"></i>いつか行きたい</span>
    ${world && html`<span><b class="mk-dot done"></b>行った場所</span>`}
  </div>`
}

function MapTip({ tip }) {
  if (!tip) return null
  const pos = tip.x > tip.w - 300 ? { right: tip.w - tip.x + 14, top: tip.y + 10 } : { left: tip.x + 14, top: tip.y + 10 }
  return html`<div class="tip" style=${pos}><b>${tip.title}</b>
    ${tip.trips.length ? tip.trips.slice(0, 5).map(t => html`<div><i style=${{ background: TRIP_STATUS[t.status].color }}></i>${tripTitle(t)}<span class="muted">${t.start_date ? keyToDate(t.start_date).getFullYear() : ''}</span></div>`) : html`<div class="muted">まだ行っていません</div>`}
    ${tip.trips.length > 5 && html`<div class="muted">ほか ${tip.trips.length - 5}件</div>`}</div>`
}

function useLoad(loader) {
  const [st, setSt] = useState({ data: null, err: null, n: 0 })
  useEffect(() => { let on = true; loader().then(d => on && setSt(o => ({ ...o, data: d, err: null }))).catch(e => on && setSt(o => ({ ...o, err: e.message || String(e) }))); return () => { on = false } }, [st.n])
  return [st.data, st.err, () => setSt(o => ({ ...o, err: null, n: o.n + 1 }))]
}

// ドラッグ（地図を動かす・回す）。少しでも動いたらクリック扱いにしない
function useDrag(onMove) {
  const drag = useRef(null)
  const down = (e, start) => {
    if (e.button !== 0) return
    drag.current = { sx: e.clientX, sy: e.clientY, start, moved: false }
    const move = ev => { const d = drag.current; if (!d) return; if (Math.abs(ev.clientX - d.sx) + Math.abs(ev.clientY - d.sy) > 4) d.moved = true; if (d.moved) onMove(ev.clientX - d.sx, ev.clientY - d.sy, d.start) }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTimeout(() => { drag.current = null }, 0) }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const click = f => () => { if (!drag.current?.moved) f() }
  return [down, click]
}
// ホイールで拡大縮小。いちばん引いた状態で下に回したときだけ、ページのスクロールに回す
function useWheel(svgRef, zoomed, onZoom) {
  useEffect(() => {
    const el = svgRef.current; if (!el) return
    const f = e => { if (!e.ctrlKey && !zoomed && e.deltaY > 0) return; e.preventDefault(); onZoom(e.deltaY < 0 ? 1.25 : 1 / 1.25, e) }
    el.addEventListener('wheel', f, { passive: false })
    return () => el.removeEventListener('wheel', f)
  })
}
const normLng = x => ((x + 180) % 360 + 360) % 360 - 180

function CountryPaths({ countries, idx, focus, onFocus, hover, click, upp }) {
  return countries.map(c => {
    if (!c.d) return null
    const list = c.a2 ? idx.country[c.a2] : null, best = idx.best(list), on = focus?.type === 'country' && focus.code === c.a2
    return html`<path d=${c.d} class=${cls('ct', 'lv' + level(idx.doneCount(list)), best === 'plan' && 'plan', best === 'wish' && 'wish', on && 'on')} style=${{ strokeWidth: (on ? 1.8 : 0.6) * upp }}
      onMouseMove=${hover(c.name, list || [])} onClick=${click(() => c.a2 && list && onFocus({ type: 'country', code: c.a2, label: c.name }))} />`
  })
}
function Markers({ markers, focus, onFocus, hover, click, upp }) {
  return markers.map(m => html`<circle cx=${m.xy[0]} cy=${m.xy[1]} r=${(m.status === 'wish' ? 4 : 4.5) * upp} class=${cls('mk', m.status, focus?.type === 'place' && focus.code === m.key && 'on')} style=${{ strokeWidth: (m.status === 'wish' ? 2 : 1.5) * upp }}
    onMouseMove=${hover(`📍 ${m.name}`, m.trips)} onClick=${click(() => onFocus({ type: 'place', code: m.key, label: m.name }))} />`)
}
// 印を置く場所（[経度, 緯度]）。座標のない行き先は国の中心に
const markerLngLat = (geo, m) => (m.lat != null && m.lng != null ? [Number(m.lng), Number(m.lat)] : geo.centroid[m.country] || null)
const MapError = ({ err, retry }) => html`<div class="map-msg"><p>地図を読み込めませんでした（${err}）</p><button class="btn soft" onClick=${retry}>もう一度</button></div>`

// 平面の世界地図：ホイールで拡大縮小、左右のドラッグで地球を回すように横にスライド（どこまでも続く）、拡大中は上下にも動かせる
function WorldMap({ idx, focus, onFocus }) {
  const [geo, err, retry] = useLoad(loadWorld)
  const [ref, width] = useWidth(800)
  const [view, setView] = useState(null)
  const [lng0, setLng0] = useLocal('travel.lng0', 0)
  const [tip, setTip] = useState(null)
  const svgRef = useRef(null)
  const W = geo?.W || 960, H = geo?.H || 480
  const v = view || { x: 0, y: 0, w: W, h: H }
  const k = W / v.w, upp = v.w / Math.max(1, width) // 1px あたりの地図の単位
  const fit = n => { const w = clamp(n.w, W / 16, W), h = w * H / W; return { w, h, x: clamp(n.x, 0, W - w), y: clamp(n.y, 0, H - h) } }
  const zoomAt = (f, cx = v.x + v.w / 2, cy = v.y + v.h / 2) => { const w = clamp(v.w / f, W / 16, W); const n = fit({ w, x: cx - (cx - v.x) * (w / v.w), y: cy - (cy - v.y) * ((w * H / W) / v.h) }); setView(n.w >= W ? null : n) }
  const toMap = e => { const r = svgRef.current.getBoundingClientRect(); return { x: v.x + (e.clientX - r.left) / r.width * v.w, y: v.y + (e.clientY - r.top) / r.height * v.h } }
  useWheel(svgRef, k > 1.001, (f, e) => { const p = toMap(e); zoomAt(f, p.x, p.y) })
  // 左右に動かした分だけ経度を回す（赤道で 1 単位 ≒ 360/952 度）。上下は拡大中だけ動かす
  const [down, click] = useDrag((dx, dy, s) => {
    const r = svgRef.current.getBoundingClientRect()
    setLng0(Math.round(normLng(s.lng0 + dx / r.width * s.v.w * 360 / (W - 8)) * 10) / 10)
    if (s.view) setView(fit({ ...s.v, y: s.v.y - dy / r.height * s.v.h }))
  })
  const hover = (title, trips) => e => { const r = ref.current.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, title, trips }) }
  const g = useMemo(() => geo && geo.flatAt(lng0), [geo, lng0])
  const markers = useMemo(() => {
    if (!g) return []
    return Object.values(idx.place).map(m => { const ll = markerLngLat(geo, m); return { ...m, xy: ll && g.project(ll[0], ll[1]) } }).filter(m => m.xy)
      .sort((a, b) => RANK[a.status] - RANK[b.status])
  }, [g, idx])
  return html`<div class="map-wrap" ref=${ref} onMouseLeave=${() => setTip(null)}>
    ${err ? html`<${MapError} err=${err} retry=${retry} />`
    : !g ? html`<div class="map-msg loading small">世界地図を読み込み中…</div>` : html`
    <svg ref=${svgRef} class=${cls('map world', k > 1.001 && 'zoomed')} viewBox=${`${v.x} ${v.y} ${v.w} ${v.h}`} role="img" aria-label="旅の世界地図" onPointerDown=${e => down(e, { v, view, lng0 })}>
      <path class="grat" d=${g.graticule} style=${{ strokeWidth: 0.6 * upp }} />
      <${CountryPaths} countries=${g.countries} idx=${idx} focus=${focus} onFocus=${onFocus} hover=${hover} click=${click} upp=${upp} />
      <${Markers} markers=${markers} focus=${focus} onFocus=${onFocus} hover=${hover} click=${click} upp=${upp} />
    </svg>
    <div class="map-ctl">
      <button type="button" onClick=${() => zoomAt(1.6)} aria-label="拡大" title="拡大">＋</button>
      <button type="button" onClick=${() => zoomAt(1 / 1.6)} aria-label="縮小" title="縮小" disabled=${k <= 1.001}>−</button>
      <button type="button" onClick=${() => { setView(null); setLng0(0) }} aria-label="もとに戻す" title="もとに戻す" disabled=${k <= 1.001 && !lng0}>⟲</button>
    </div>
    <${MapTip} tip=${tip} />`}
  </div>`
}

// 地球儀：ドラッグで回す、ホイールで拡大縮小。はじめは日本が正面
const GLOBE_HOME = [-138, -30]
function GlobeMap({ idx, focus, onFocus }) {
  const [geo, err, retry] = useLoad(loadWorld)
  const [ref, width] = useWidth(800)
  const [rot, setRot] = useState(GLOBE_HOME)
  const [k, setK] = useState(1)
  const [tip, setTip] = useState(null)
  const svgRef = useRef(null)
  const W = geo?.W || 960, H = geo?.H || 480
  const upp = W / Math.max(1, width)
  const zoom = f => setK(z => clamp(z * f, 1, 12))
  useWheel(svgRef, k > 1.001, f => zoom(f))
  // 動かした長さ ÷ 半径 ＝ 回す角度。指の下の場所がだいたい指についてくる
  const [down, click] = useDrag((dx, dy, s) => {
    const r = svgRef.current.getBoundingClientRect(), u = W / r.width, deg = 180 / Math.PI / (geo.R * s.k)
    setRot([normLng(s.rot[0] + dx * u * deg), clamp(s.rot[1] - dy * u * deg, -90, 90)])
  })
  const hover = (title, trips) => e => { const r = ref.current.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, title, trips }) }
  const g = useMemo(() => geo && geo.globeAt(rot, k), [geo, rot[0], rot[1], k])
  const markers = useMemo(() => {
    if (!g) return []
    return Object.values(idx.place).map(m => { const ll = markerLngLat(geo, m); return { ...m, xy: ll && g.visible(ll[0], ll[1]) ? g.project(ll[0], ll[1]) : null } }).filter(m => m.xy)
      .sort((a, b) => RANK[a.status] - RANK[b.status])
  }, [g, idx])
  const home = k <= 1.001 && rot[0] === GLOBE_HOME[0] && rot[1] === GLOBE_HOME[1]
  return html`<div class="map-wrap" ref=${ref} onMouseLeave=${() => setTip(null)}>
    ${err ? html`<${MapError} err=${err} retry=${retry} />`
    : !g ? html`<div class="map-msg loading small">地球儀を読み込み中…</div>` : html`
    <svg ref=${svgRef} class=${cls('map globe', k > 1.001 && 'zoomed')} viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="旅の地球儀" onPointerDown=${e => down(e, { rot, k })}>
      <path class="ocean" d=${g.sphere} style=${{ strokeWidth: upp }} />
      <path class="grat" d=${g.graticule} style=${{ strokeWidth: 0.6 * upp }} />
      <${CountryPaths} countries=${g.countries} idx=${idx} focus=${focus} onFocus=${onFocus} hover=${hover} click=${click} upp=${upp} />
      <${Markers} markers=${markers} focus=${focus} onFocus=${onFocus} hover=${hover} click=${click} upp=${upp} />
    </svg>
    <div class="map-ctl">
      <button type="button" onClick=${() => zoom(1.6)} aria-label="拡大" title="拡大">＋</button>
      <button type="button" onClick=${() => zoom(1 / 1.6)} aria-label="縮小" title="縮小" disabled=${k <= 1.001}>−</button>
      <button type="button" onClick=${() => { setRot(GLOBE_HOME); setK(1) }} aria-label="日本を正面に戻す" title="日本を正面に戻す" disabled=${home}>⟲</button>
    </div>
    <${MapTip} tip=${tip} />`}
  </div>`
}

// 都道府県マップ：ホイールで拡大縮小、拡大中はドラッグで動かせる
function JapanMap({ idx, focus, onFocus }) {
  const [geo, err, retry] = useLoad(loadJapan)
  const [ref] = useWidth(800)
  const [view, setView] = useState(null)
  const [tip, setTip] = useState(null)
  const svgRef = useRef(null)
  const [bx, by, bw, bh] = geo?.box || [0, 0, 1, 1]
  const v = view || { x: bx, y: by, w: bw, h: bh }
  const k = bw / v.w
  const fit = n => { const w = clamp(n.w, bw / 12, bw), h = w * bh / bw; return { w, h, x: clamp(n.x, bx, bx + bw - w), y: clamp(n.y, by, by + bh - h) } }
  const zoomAt = (f, cx = v.x + v.w / 2, cy = v.y + v.h / 2) => { const w = clamp(v.w / f, bw / 12, bw); const n = fit({ w, x: cx - (cx - v.x) * (w / v.w), y: cy - (cy - v.y) * (w / v.w) }); setView(n.w >= bw ? null : n) }
  const toMap = e => { const r = svgRef.current.getBoundingClientRect(); return { x: v.x + (e.clientX - r.left) / r.width * v.w, y: v.y + (e.clientY - r.top) / r.height * v.h } }
  useWheel(svgRef, k > 1.001, (f, e) => { const p = toMap(e); zoomAt(f, p.x, p.y) })
  const [down, click] = useDrag((dx, dy, s) => {
    if (!s.view) return
    const r = svgRef.current.getBoundingClientRect()
    setView(fit({ ...s.v, x: s.v.x - dx / r.width * s.v.w, y: s.v.y - dy / r.height * s.v.h }))
  })
  const hover = (title, trips) => e => { const r = ref.current.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, title, trips }) }
  const isOn = code => focus?.type === 'pref' && focus.code === code
  const cl = code => { const list = idx.pref[code], best = idx.best(list); return cls('lv' + level(idx.doneCount(list)), best === 'plan' && 'plan', best === 'wish' && 'wish', isOn(code) && 'on') }
  const pick = code => () => idx.pref[code] && onFocus({ type: 'pref', code, label: prefName(code) })
  return html`<div class="japan-layout">
    <div class="map-wrap japan" ref=${ref} onMouseLeave=${() => setTip(null)}>
    ${err ? html`<div class="map-msg"><p>地図を読み込めませんでした（${err}）</p><button class="btn soft" onClick=${retry}>もう一度</button></div>`
    : !geo ? html`<div class="map-msg loading small">日本地図を読み込み中…（はじめてのときは少し時間がかかります）</div>` : html`
    <svg ref=${svgRef} class=${cls('map japan', k > 1.001 && 'zoomed')} viewBox=${`${v.x} ${v.y} ${v.w} ${v.h}`} role="img" aria-label="都道府県マップ" onPointerDown=${e => down(e, { v, view })}>
      ${geo.prefs.map(p => html`<path d=${p.d} class=${cls('ct', cl(p.code))} style=${k > 1.001 ? { strokeWidth: (isOn(p.code) ? 2 : 0.8) / k } : null} onMouseMove=${hover(prefName(p.code), idx.pref[p.code] || [])} onClick=${click(pick(p.code))} />`)}
    </svg>
    <div class="map-ctl">
      <button type="button" onClick=${() => zoomAt(1.6)} aria-label="拡大" title="拡大">＋</button>
      <button type="button" onClick=${() => zoomAt(1 / 1.6)} aria-label="縮小" title="縮小" disabled=${k <= 1.001}>−</button>
      <button type="button" onClick=${() => setView(null)} aria-label="もとに戻す" title="もとに戻す" disabled=${k <= 1.001}>⟲</button>
    </div>
    <${MapTip} tip=${tip} />`}
    </div>
    <div class="pref-grid" aria-label="都道府県の一覧">
      ${REGIONS.map(([name, from, to]) => html`<div class="pref-r"><span class="pref-rn">${name}</span><div>
        ${PREFS.slice(from - 1, to).map((n, i) => { const code = String(from + i).padStart(2, '0'), list = idx.pref[code]
          return html`<button type="button" class=${cls('pref-c', cl(code))} onClick=${pick(code)} disabled=${!list} title=${`${n}${list ? `：${list.length}件` : ''}`}>${n === '北海道' ? n : n.replace(/[都府県]$/, '')}</button>` })}
      </div></div>`)}
    </div>
  </div>`
}
const REGIONS = [['北海道・東北', 1, 7], ['関東', 8, 14], ['中部', 15, 23], ['近畿', 24, 30], ['中国', 31, 35], ['四国', 36, 39], ['九州・沖縄', 40, 47]]

function TripList({ trips, onTrip }) {
  const sorted = [...trips].sort((a, b) => ((a.start_date || '0') < (b.start_date || '0') ? 1 : -1))
  const groups = []
  for (const t of sorted) { const y = t.start_date ? `${keyToDate(t.start_date).getFullYear()}年` : '時期未定'; let g = groups[groups.length - 1]; if (!g || g.y !== y) groups.push(g = { y, items: [] }); g.items.push(t) }
  return html`<div class="trips">${groups.map(g => html`<div class="trip-g"><h4>${g.y}</h4>
    <div class="grid g-trips">${g.items.map(t => {
      const st = TRIP_STATUS[t.status] || TRIP_STATUS.done
      const people = (t.people_ids || []).map(id => S.ld_people.find(p => p.id === id)).filter(Boolean)
      return html`<article class="card trip" style=${{ '--c': st.color }} onClick=${() => onTrip(t)} tabindex="0" onKeyDown=${e => isEnter(e) && onTrip(t)}>
        <div class="trip-h"><span class="pill" style=${{ '--pc': st.color }}><i></i>${st.label}</span>${t.rating ? html`<span class="stars-ro" aria-label=${`満足度 ${t.rating}`}>${'★'.repeat(t.rating)}<span>${'★'.repeat(5 - t.rating)}</span></span>` : ''}</div>
        <h3>${tripTitle(t)}</h3>
        <div class="muted small">${tripPeriod(t)}・${KIND_LABEL[t.kind] || 'その他'}${people.length ? html`・${people.map(p => html`<span class="who"><span class="dot" style=${{ background: p.color }}></span>${p.name}</span>`)}` : ''}${t.companions ? `・${t.companions}` : ''}</div>
        ${(t.places || []).length > 0 && html`<div class="place-chips">${t.places.map(p => html`<span>📍${p.name}<small>${placeSub(p)}</small></span>`)}</div>`}
        ${t.impression && html`<p class="trip-imp">${t.impression}</p>`}
        ${t.note && html`<p class="small muted trip-note">💬 ${t.note}</p>`}
        <${MetPeople} s=${S} t="trip" id=${t.id} />
        ${(t.photo_url || t.cost) && html`<div class="trip-f">${t.photo_url && html`<a class="link" href=${t.photo_url} target="_blank" rel="noopener noreferrer" onClick=${e => e.stopPropagation()}>写真・アルバム ↗</a>`}${t.cost ? html`<span class="muted small">費用 ${man(t.cost)}</span>` : ''}</div>`}
      </article>`
    })}</div></div>`)}</div>`
}

/* ---------- 編集 ---------- */
function PlacesEditor({ value, onChange }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const add = p => onChange([...value, { name: p.name, country: p.country || null, pref: p.pref || null, lat: p.lat ?? null, lng: p.lng ?? null }])
  const search = async () => { if (!q.trim() || busy) return; setBusy(true); try { setRes(await searchPlaces(q)) } finally { setBusy(false) } }
  return html`<div class="places-ed">
    ${value.length > 0 && html`<ul class="place-list">${value.map((p, i) => html`<li><span>📍 <b>${p.name}</b> <small class="muted">${placeSub(p)}${p.lat == null ? '（国・都道府県のみ）' : ''}</small></span>
      <button type="button" class="icon-btn" aria-label=${`${p.name}を外す`} onClick=${() => onChange(value.filter((_, j) => j !== i))}>✕</button></li>`)}</ul>`}
    <div class="quick"><input value=${q} placeholder="地名で検索（例：京都、箱根、パリ、ハワイ）" onInput=${e => setQ(e.target.value)} onKeyDown=${e => { if (isEnter(e)) { e.preventDefault(); search() } }} />
      <button type="button" class="btn soft" disabled=${busy} onClick=${search}>${busy ? '検索中…' : '検索'}</button></div>
    ${res && html`<ul class="geo-res">${res.length ? res.map(r => html`<li><button type="button" onClick=${() => { add(r); setRes(null); setQ('') }}><b>${r.name}</b><small class="muted">${r.label}</small></button></li>`)
      : html`<li class="muted small">見つかりませんでした。下の「国だけ」「都道府県だけ」でも追加できます</li>`}</ul>`}
    <div class="place-quick">
      <select aria-label="国だけ追加" onChange=${e => { const a = e.target.value; if (a) { add({ name: countryName(a), country: a }); e.target.value = '' } }}><option value="">国・地域だけ追加…</option>${countryOptions().map(([a, n]) => html`<option value=${a}>${n}</option>`)}</select>
      <select aria-label="都道府県だけ追加" onChange=${e => { const c = e.target.value; if (c) { add({ name: prefName(c), country: 'JP', pref: c }); e.target.value = '' } }}><option value="">都道府県だけ追加…</option>${PREFS.map((n, i) => html`<option value=${String(i + 1).padStart(2, '0')}>${n}</option>`)}</select>
    </div>
    <div class="hint">地名検索：© OpenStreetMap contributors（Nominatim）。検索ボタンを押したときだけ問い合わせます</div>
  </div>`
}

export function TripModal({ value, onClose }) {
  const isNew = !value?.id
  const [met0] = useState(() => metInit('trip', value?.id))
  const v = { title: '', status: 'done', kind: 'family', start_date: null, end_date: null, date_precision: 'day', places: [], people_ids: [], companions: '', rating: null, impression: '', note: '', cost: null, photo_url: '', ...value, met: met0 }
  const fields = [
    { key: 'title', label: '旅の名前', placeholder: '例：家族でハワイ／京都 紅葉めぐり（空欄なら行き先の名前）', full: true },
    { key: 'status', label: '状態', type: 'select', options: Object.entries(TRIP_STATUS).map(([k, x]) => [k, x.label]) },
    { key: 'kind', label: '旅の種類', type: 'select', options: TRIP_KINDS },
    { key: 'start_date', label: '出発日（いつ頃）', type: 'date', check: dateIssue, hint: 'うろ覚えなら、だいたいの日付＋「時期の細かさ」で' },
    { key: 'date_precision', label: '時期の細かさ', type: 'select', options: [['day', '日付まで'], ['month', '月まで（◯年◯月頃）'], ['year', '年まで（◯年頃）']] },
    { key: 'end_date', label: '帰った日', type: 'date', show: x => (x.date_precision || 'day') === 'day', check: (x, all) => dateIssue(x) || (x && all.start_date && x < all.start_date ? '出発日より前になっています' : null) },
    { key: 'places', label: '行き先', type: 'custom', full: true, render: (val, set) => html`<${PlacesEditor} value=${val || []} onChange=${set} />` },
    { key: 'people_ids', label: '一緒に行った家族', type: 'custom', full: true, show: () => S.ld_people.length > 0,
      render: (val, set) => html`<div class="chips">${S.ld_people.map(p => { const on = (val || []).includes(p.id); return html`<button type="button" class=${cls('chip', on && 'on')} aria-pressed=${on} onClick=${() => set(on ? (val || []).filter(x => x !== p.id) : [...(val || []), p.id])}><span class="dot" style=${{ background: p.color }}></span>${p.name}</button>` })}</div>` },
    { key: 'companions', label: 'ほかに一緒に行った人', placeholder: '例：大学の友人3人', full: true },
    { ...metField('旅で出会った人・人脈に入れたい同行者'), show: x => x.status === 'done' },
    { key: 'rating', label: '満足度', type: 'stars', show: x => x.status === 'done' },
    { key: 'impression', label: '感想', type: 'textarea', rows: 4, full: true, placeholder: '心に残った景色・食べ物・出来事、また行きたいか' },
    { key: 'note', label: 'コメント・メモ', type: 'textarea', full: true, placeholder: '宿・ルート・持ち物・次に行くならこうする など' },
    { key: 'cost', label: '費用', type: 'number', unit: '万円', hint: '「行く予定」の旅は、お金のキャッシュフローにその年の支出として入ります' },
    { key: 'photo_url', label: '写真・アルバムのリンク', placeholder: 'https://…（Google フォトの共有リンクなど）', check: x => (x && !/^https?:\/\//.test(x) ? 'http:// か https:// から始まるリンクを入れてください' : null) },
  ]
  return html`<${FormModal} wide title=${isNew ? '旅を追加' : '旅を編集'} fields=${fields} value=${v} onClose=${onClose}
    onSave=${({ met, ...out }) => {
      const row = { ...out, places: out.places || [], people_ids: out.people_ids || [], end_date: out.date_precision === 'day' ? out.end_date : null, rating: out.status === 'done' ? out.rating : null }
      const id = v.id || uuid()
      if (isNew) api.add('ld_trips', { ...row, id }); else api.update('ld_trips', id, row)
      if (row.status === 'done') saveMet('trip', { ...row, id }, met)
    }}
    onDelete=${!isNew ? () => api.remove('ld_trips', v.id) : null} />`
}
