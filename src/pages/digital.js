// デジタル：ネット・動画・スマホでの過ごし方を振り返る
//   まとめ（推移・気づき・曜日 × 時間帯）／YouTube／検索／サイト（Chrome）／スマホ（スクリーンタイム・通信量）／取り込み
// YouTube と Chrome は Google データエクスポート（Takeout）の書き出しから（src/webhist.js）。どれも「回数」で、見た長さ・滞在時間はわからない
import { html, useState, useMemo, round, pad, WD, keyToDate, addDays, dayKey, fmtDate, fmtDateW } from '../lib.js'
import { useStore, api, useLifelog, toast } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, useLocal, go, Stat, RangeTabs } from '../ui.js'
import { Icon } from '../icons.js'
import { Columns, GroupedColumns, StackedColumns, LineChart, Meter, Legend } from '../charts.js'
import { useLogSummary } from '../derived.js'
import { useWebHistory, readFiles, saveParsed, jstDay, jstHour, jstWd, normHost } from '../webhist.js'
import { Phone } from './log-phone.js'

const DAY = 864e5
const C_YT = 'var(--s8)', C_GO = 'var(--s1)', C_WEB = 'var(--s6)', C_YS = 'var(--s2)'
const RANGES = [[30, '1か月'], [90, '3か月'], [365, '1年'], [0, '全期間']]
const num = n => Math.round(n).toLocaleString('ja-JP')
const ym = ms => jstDay(ms).slice(0, 7)
const dt = ms => { const d = new Date(ms + 9 * 3600e3); return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` }
const since = days => (days ? Date.now() - days * DAY : -Infinity)
const rangeText = days => (days ? `直近${RANGES.find(r => r[0] === days)?.[1] || `${days}日`}` : '全期間')
const isNight = ms => { const h = jstHour(ms); return h >= 23 || h < 5 }
// 月の一覧（from〜to、YYYY-MM）
function monthList(fromYm, toYm) {
  const out = []; let [y, m] = fromYm.split('-').map(Number)
  const [ty, tm] = toYm.split('-').map(Number)
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${pad(m)}`); if (++m > 12) { m = 1; y++ } }
  return out
}
const pctText = (a, b) => (b ? `${a >= b ? '+' : '−'}${Math.abs(Math.round((a / b - 1) * 100))}%` : null)

/* ---------- サイトの分類（ドメインの規則。設定 digital.cats で1つずつ直せる） ---------- */
export const CATS = {
  shop: { label: '買い物', color: 'var(--s2)', re: /amazon\.|rakuten\.|yahoo\.co\.jp\/shopping|shopping\.yahoo|mercari|zozo|shein|yodobashi|biccamera|kakaku|monotaro|uniqlo|nitori|ikea|dmm\.com|qoo10|lohaco|askul/ },
  ai: { label: 'AI', color: 'var(--s5)', re: /claude\.ai|anthropic|chatgpt|openai|gemini\.google|notebooklm|perplexity|manus\.im|mapify|copilot|genspark|felo\.ai|grok|deepseek|huggingface|poe\.com/ },
  video: { label: '動画・音楽', color: 'var(--s8)', re: /youtube|youtu\.be|tver|netflix|primevideo|abema|unext|video\.unext|hulu|disneyplus|nicovideo|spotify|music\.apple|radiko|dazn|lemino/ },
  news: { label: 'ニュース・情報', color: 'var(--s3)', re: /newspicks|nikkei|yahoo\.co\.jp|news\.|asahi|yomiuri|mainichi|nhk|itmedia|impress|gigazine|toyokeizai|diamond\.jp|president\.jp|bloomberg|reuters|note\.com|wikipedia|zenn\.dev|qiita|gizmodo|wired/ },
  learn: { label: '学び・仕事', color: 'var(--s4)', re: /studyplus|udemy|coursera|schoo|github|stackoverflow|docs\.|developer|learn\.|microsoft|office|outlook|onedrive|sharepoint|teams|notion|slack|zoom|drive\.google|docs\.google|sheets|calendar\.google|mail\.google|supabase|vercel|cloudflare|linkedin/ },
  money: { label: 'お金', color: 'var(--s6)', re: /sbisec|rakuten-sec|moneytree|moneyforward|bank|nenkin|smbc|mufg|mizuho|paypay|nta\.go|e-tax|furusato|minkabu|kabutan|ideco/ },
  sns: { label: 'SNS', color: 'var(--s7)', re: /twitter|x\.com|facebook|instagram|threads|tiktok|line\.me|reddit|discord|pinterest/ },
  search: { label: '検索', color: 'var(--s1)', re: /^google\.[a-z.]+$|bing\.com|duckduckgo|search\.yahoo/ },
}
const OTHER = { label: 'その他', color: 'var(--muted2)' }
export const catOf = (host, over = {}) => over[host] || Object.keys(CATS).find(k => CATS[k].re.test(host)) || 'other'
const catInfo = k => CATS[k] || OTHER

/* ---------- 曜日 × 時間帯のヒートマップ ---------- */
function Heat({ list, color, unit = '回' }) {
  const g = Array.from({ length: 7 }, () => Array(24).fill(0))
  for (const ms of list) g[(jstWd(ms) + 6) % 7][jstHour(ms)]++
  const mx = Math.max(1, ...g.flat())
  if (!list.length) return html`<div class="empty-chart">データがまだありません</div>`
  return html`<div class="dg-heat">
    <div></div>${Array.from({ length: 24 }, (_, h) => html`<small class="muted">${h % 3 === 0 ? h : ''}</small>`)}
    ${g.map((row, i) => html`<small class="muted">${WD[(i + 1) % 7]}</small>${row.map((v, h) => html`<i title=${`${WD[(i + 1) % 7]}曜 ${h}時台：${v}${unit}`} style=${{ background: v ? color : 'var(--line)', opacity: v ? 0.15 + 0.85 * v / mx : 0.5 }}></i>`)}`)}
  </div>`
}

/* ---------- 期間の数え方 ---------- */
const realWatch = w => !w.is_ad
function useRanged(h, days) {
  return useMemo(() => {
    if (!h.watches) return null
    const from = since(days), fromDay = days ? jstDay(from) : ''
    return {
      watches: h.watches.filter(w => w.ms >= from),
      searches: h.searches.filter(x => x.ms >= from),
      days: h.days.filter(d => d.day >= fromDay),
    }
  }, [h.watches, h.searches, h.days, days])
}

export function Digital({ sub }) {
  const s = useStore()
  useLifelog()
  const sum = useLogSummary(s)
  const h = useWebHistory()
  const [tab, setTab] = useLocal('digital.tab', 'sum')
  const t = sub || tab
  const [days, setDays] = useLocal('digital.range', 365)
  const [prange, setPrange] = useLocal('digital.phoneRange', 12)
  const over = s.profile.settings?.digital?.cats || {}
  const r = useRanged(h, days)
  const ranged = ['yt', 'search', 'web'].includes(t)
  return html`<div class="page">
    <${PageHead} title="デジタル" sub="ネット・動画・スマホでの過ごし方を振り返る（YouTube・検索・よく行くサイト・スクリーンタイム）"
      right=${ranged ? html`<${Tabs} small tabs=${RANGES} value=${days} onChange=${setDays} />` : t === 'phone' ? html`<${RangeTabs} value=${prange} onChange=${setPrange} />` : null} />
    <${Tabs} tabs=${[['sum', 'まとめ'], ['yt', 'YouTube'], ['search', '検索'], ['web', 'サイト'], ['phone', 'スマホ'], ['import', '取り込み']]} value=${t} onChange=${k => { setTab(k); if (sub) go('digital') }} />
    ${h.error && html`<div class="card errbox"><b>ネット・動画の履歴を読めませんでした</b><p>${h.error}</p></div>`}
    ${t !== 'phone' && t !== 'import' && !h.watches && html`<div class="loading">履歴を読み込み中…</div>`}
    ${t !== 'phone' && t !== 'import' && h.watches && !h.watches.length && !h.days.length && !h.searches.length && html`<${Empty} icon="🖥" title="まだ履歴が入っていません"
      text="Google データエクスポート（Takeout）で書き出した YouTube の履歴と Chrome の履歴を取り込むと、ここに推移や傾向が出ます。"
      action=${html`<button class="btn small" onClick=${() => go('digital', 'import')}>取り込みへ</button>`} />`}
    ${h.watches && (h.watches.length || h.days.length || h.searches.length) ? html`
      ${t === 'sum' && html`<${Summary} h=${h} over=${over} />`}
      ${t === 'yt' && html`<${YouTube} r=${r} days=${days} />`}
      ${t === 'search' && html`<${Searches} r=${r} days=${days} />`}
      ${t === 'web' && html`<${Sites} r=${r} days=${days} over=${over} />`}` : null}
    ${t === 'phone' && html`<${Phone} s=${s} sum=${sum} range=${prange} />`}
    ${t === 'import' && html`<${Import} h=${h} />`}
  </div>`
}

/* ---------- まとめ ---------- */
function Summary({ h, over }) {
  const now = Date.now()
  const inWin = (list, a, b) => list.filter(x => x.ms >= now - a * DAY && x.ms < now - b * DAY)
  const w30 = inWin(h.watches.filter(realWatch), 30, 0), w30p = inWin(h.watches.filter(realWatch), 60, 30)
  const s30 = inWin(h.searches, 30, 0), s30p = inWin(h.searches, 60, 30)
  const d30k = jstDay(now - 30 * DAY), d60k = jstDay(now - 60 * DAY)
  const v30 = h.days.filter(d => d.day >= d30k), v30p = h.days.filter(d => d.day >= d60k && d.day < d30k)
  const vs = a => a.reduce((t, d) => t + d.visits, 0)
  const nDays = a => new Set(a.map(d => d.day)).size || 1
  // 月ごとの推移（直近24か月）
  const months = monthList(ym(now - 730 * DAY), ym(now))
  const by = (list, f = () => 1) => { const m = {}; for (const x of list) { const k = ym(x.ms); m[k] = (m[k] || 0) + f(x) } return m }
  const wM = by(h.watches.filter(realWatch)), sM = by(h.searches), vM = {}
  for (const d of h.days) { const k = d.day.slice(0, 7); vM[k] = (vM[k] || 0) + d.visits }
  const X = k => keyToDate(k + '-01').getTime()
  const series = [
    { name: 'YouTube の再生', color: C_YT, points: months.map(k => ({ x: X(k), y: wM[k] || 0 })) },
    { name: '検索', color: C_GO, points: months.map(k => ({ x: X(k), y: sM[k] || 0 })) },
    ...(h.days.length ? [{ name: 'サイトの閲覧（右の目盛り）', color: C_WEB, axis: 'r', dash: '4 3', points: months.map(k => ({ x: X(k), y: vM[k] ?? null })) }] : []),
  ]
  const heat = [...h.watches.filter(w => realWatch(w) && w.ms >= now - 365 * DAY).map(w => w.ms), ...h.searches.filter(x => x.ms >= now - 365 * DAY).map(x => x.ms)]
  const notes = insights(h, over)
  return html`
    <div class="stats">
      <${Stat} label="YouTube（直近30日）" value=${`${num(w30.length)}本`} sub=${`1日 ${round(w30.length / 30, 1)}本・広告を除く`} delta=${pctText(w30.length, w30p.length)} good=${w30p.length ? w30.length <= w30p.length : null} onClick=${() => go('digital', 'yt')} />
      <${Stat} label="検索（直近30日）" value=${`${num(s30.length)}回`} sub=${`YouTube ${s30.filter(x => x.engine === 'youtube').length}・Google ${s30.filter(x => x.engine === 'google').length}`} delta=${pctText(s30.length, s30p.length)} onClick=${() => go('digital', 'search')} />
      <${Stat} label="サイトの閲覧（直近30日・1日）" value=${v30.length ? `${num(vs(v30) / nDays(v30))}回` : '—'} sub=${v30.length ? `${new Set(v30.map(d => d.host)).size}サイト` : 'Chrome の履歴なし'} delta=${v30p.length ? pctText(vs(v30) / nDays(v30), vs(v30p) / nDays(v30p)) : null} onClick=${() => go('digital', 'web')} />
      <${Stat} label="夜（23〜5時）の YouTube" value=${w30.length ? `${Math.round(w30.filter(w => isNight(w.ms)).length / w30.length * 100)}%` : '—'} sub="直近30日の再生のうち" />
    </div>
    ${notes.length ? html`<${Card} title="気づき" sub="履歴から自動で拾ったもの">
      <ul class="dg-notes">${notes.map(n => html`<li><span class="dg-ic">${n.icon}</span><div><b>${n.title}</b><p class="muted small">${n.text}</p></div></li>`)}</ul>
    <//>` : null}
    <${Card} title="月ごとの推移" sub="直近2年。YouTube は広告を除いた再生の本数、検索は YouTube と Google の合計、サイトは Chrome で開いたページの数">
      <${LineChart} height=${230} series=${series} xFmt=${v => { const d = new Date(v); return d.getMonth() === 0 ? `${d.getFullYear()}` : `${d.getMonth() + 1}月` }} y2Fmt=${v => (v >= 1000 ? `${round(v / 1000, 1)}千` : v)} />
    <//>
    <div class="grid g-2">
      <${Card} title="いつ使っているか（曜日 × 時間帯）" sub="直近1年の YouTube の再生と検索の回数。色が濃いほど多い">
        <${Heat} list=${heat} color=${C_YT} />
      <//>
      <${Sources} h=${h} />
    </div>`
}

// 気づき：前と比べて目立つ変化を、多くて6つまで
function insights(h, over) {
  const now = Date.now(), out = []
  const W = h.watches.filter(realWatch)
  const win = (list, a, b) => list.filter(x => x.ms >= now - a * DAY && x.ms < now - b * DAY)
  // 1) YouTube のこのごろ vs この1年の平均
  const w30 = win(W, 30, 0).length, wYear = win(W, 395, 30).length / 12
  if (wYear >= 5 && Math.abs(w30 / wYear - 1) >= 0.3) out.push({ icon: w30 > wYear ? '📈' : '📉', title: `YouTube がこの1年の平均より${w30 > wYear ? '多め' : '少なめ'}です`, text: `直近30日は ${w30}本。その前の11か月は月平均 ${round(wYear, 0)}本でした（${pctText(w30, wYear)}）。` })
  // 2) 夜の視聴の割合
  const n90 = win(W, 90, 0), n90p = win(W, 180, 90)
  const night = a => (a.length ? a.filter(w => isNight(w.ms)).length / a.length : 0)
  if (n90.length >= 20 && night(n90) >= 0.25) out.push({ icon: '🌙', title: `夜（23〜5時）の視聴が ${Math.round(night(n90) * 100)}% あります`, text: `直近3か月の再生のうち。${n90p.length >= 20 ? `その前の3か月は ${Math.round(night(n90p) * 100)}% でした。` : ''}睡眠の時間と並べて見るなら「ログ分析」へ。` })
  // 3) 最近ふえたチャンネル
  const cnt = a => { const m = {}; for (const w of a) if (w.channel_name) m[w.channel_name] = (m[w.channel_name] || 0) + 1; return m }
  const c90 = cnt(n90), c90p = cnt(n90p)
  const up = Object.entries(c90).map(([k, v]) => ({ k, v, d: v - (c90p[k] || 0) })).sort((a, b) => b.d - a.d)[0]
  if (up && up.d >= 5) out.push({ icon: '📺', title: `「${up.k}」をよく見るようになりました`, text: `直近3か月で ${up.v}本（その前の3か月は ${c90p[up.k] || 0}本）。` })
  // 4) サイトの分類でいちばん多いもの
  const d90 = jstDay(now - 90 * DAY), cat = {}
  let tot = 0
  for (const d of h.days) if (d.day >= d90) { const k = catOf(d.host, over); cat[k] = (cat[k] || 0) + d.visits; tot += d.visits }
  const topCat = Object.entries(cat).filter(([k]) => k !== 'other').sort((a, b) => b[1] - a[1])[0]
  if (topCat && tot) out.push({ icon: '🧭', title: `ネットでは「${catInfo(topCat[0]).label}」がいちばん多い（${Math.round(topCat[1] / tot * 100)}%）`, text: `直近3か月の Chrome の閲覧のうち。分類は「サイト」のタブで直せます。` })
  // 5) このごろの検索の言葉
  const recentWords = topWords(win(h.searches, 30, 0), 3)
  if (recentWords.length) out.push({ icon: '🔎', title: `このごろよく検索している言葉：${recentWords.map(w => w.w).join('・')}`, text: '直近30日の検索から（YouTube と Google）。' })
  // 6) 記録が止まっていた時期
  const yrs = {}
  for (const w of h.watches) { const y = jstDay(w.ms).slice(0, 4); yrs[y] = (yrs[y] || 0) + 1 }
  const ys = Object.keys(yrs).sort(), avgY = ys.length ? Object.values(yrs).reduce((a, b) => a + b, 0) / ys.length : 0
  // 最初の年（途中から）と今年（途中まで）は比べない
  const gaps = ys.slice(1, -1).filter(y => yrs[y] < avgY * 0.15)
  if (gaps.length) out.push({ icon: '⏸', title: `${gaps.map(y => `${y}年`).join('・')}は YouTube の記録がほとんどありません`, text: 'その時期は再生履歴がオフだったか、別のアカウントで見ていた可能性があります。' })
  return out.slice(0, 6)
}

// 検索の言葉の集計（空白で区切った言葉。2文字以上）
const STOP = new Set(['とは', 'する', 'こと', 'もの', 'ため', 'から', 'まで', 'the', 'and', 'for', 'how', 'what'])
function topWords(list, n = 40) {
  const m = {}
  for (const x of list) {
    const seen = new Set()
    for (const w of x.query.toLowerCase().split(/[\s　、。,.!?！？「」『』()（）・/|:："'”“]+/)) if (w.length >= 2 && !STOP.has(w) && !seen.has(w)) { seen.add(w); m[w] = (m[w] || 0) + 1 }
  }
  return Object.entries(m).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, n).map(([w, c]) => ({ w, c }))
}

// どこまで入っているか
function Sources({ h }) {
  const range = (list, k) => (list.length ? `${fmtDate(jstDay(list[0].ms))}〜${fmtDate(jstDay(list[list.length - 1].ms))}` : '—')
  const ws = h.watches, ys = h.searches.filter(x => x.engine === 'youtube'), gs = h.searches.filter(x => x.engine === 'google')
  const dd = h.days.length ? `${fmtDate(h.days[0].day)}〜${fmtDate(h.days[h.days.length - 1].day)}` : '—'
  return html`<${Card} title="入っている履歴" right=${html`<button class="link" onClick=${() => go('digital', 'import')}>取り込む</button>`}>
    <table class="tbl small"><thead><tr><th>履歴</th><th class="num">件数</th><th>期間</th></tr></thead><tbody>
      <tr><td><${Pill} color=${C_YT}>YouTube の再生<//></td><td class="num">${num(ws.length)}</td><td>${range(ws)}</td></tr>
      <tr><td><${Pill} color=${C_YS}>YouTube の検索<//></td><td class="num">${num(ys.length)}</td><td>${range(ys)}</td></tr>
      <tr><td><${Pill} color=${C_GO}>Google 検索（Chrome）<//></td><td class="num">${num(gs.length)}</td><td>${range(gs)}</td></tr>
      <tr><td><${Pill} color=${C_WEB}>サイト（Chrome）<//></td><td class="num">${num(h.days.reduce((t, d) => t + d.visits, 0))}</td><td>${dd}</td></tr>
    </tbody></table>
    <p class="hint small">どれも回数だけで、見た長さ・滞在時間は書き出しに入っていません。Chrome の履歴は書き出しのたびに直近9か月ほどしか入らないので、2か月ごとに取り込むとつながります。</p>
  <//>`
}

/* ---------- 期間に合わせた棒グラフの区切り（1か月・3か月は日ごと、1年・全期間は週ごと（月曜はじまり）） ----------
   keys は日（YYYY-MM-DD。週はその週の月曜）、of(日) はその日が入る区切り、title(区切り) はツールチップの見出し */
function buckets(days, firstMs) {
  const now = Date.now(), today = keyToDate(jstDay(now))
  const md = k => `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`
  if (days && days <= 90) {
    const keys = []
    for (let d = keyToDate(jstDay(now - (days - 1) * DAY)); d <= today; d = addDays(d, 1)) keys.push(dayKey(d))
    return { keys, of: k => k, label: md, unit: '日', title: k => fmtDateW(k) }
  }
  const mon = d => addDays(d, -((d.getDay() + 6) % 7))
  const keys = []
  for (let d = mon(keyToDate(jstDay(days ? now - days * DAY : (firstMs ?? now)))); d <= today; d = addDays(d, 7)) keys.push(dayKey(d))
  // 全期間は何年にもわたるので、目盛りは「2014/1」のように年と月で
  return { keys, of: k => dayKey(mon(keyToDate(k))), label: days ? md : k => `${k.slice(0, 4)}/${Number(k.slice(5, 7))}`, unit: '週', title: k => `${fmtDate(k)} の週` }
}

/* ---------- YouTube ---------- */
function YouTube({ r, days }) {
  const [ch, setCh] = useState(null)
  const [q, setQ] = useState('')
  const all = r.watches, W = all.filter(realWatch), ads = all.length - W.length
  if (!all.length) return html`<${Empty} icon="📺" text=${`${rangeText(days)}の YouTube の再生はありません`} />`
  const b = buckets(days, W[0]?.ms)
  const cnt = {}; for (const w of W) { const k = b.of(jstDay(w.ms)); cnt[k] = (cnt[k] || 0) + 1 }
  const music = W.filter(w => w.product === 'music').length
  const chs = {}
  for (const w of W) { const k = w.channel_name || '（不明・削除された動画）'; const x = (chs[k] ||= { name: k, id: w.channel_id, n: 0, last: 0 }); x.n++; if (w.ms > x.last) x.last = w.ms }
  const top = Object.values(chs).sort((a, b) => b.n - a.n).slice(0, 20)
  const spanDays = days || Math.max(1, (Date.now() - W[0].ms) / DAY)
  const list = W.filter(w => (!ch || (w.channel_name || '（不明・削除された動画）') === ch) && (!q || (w.title + w.channel_name).toLowerCase().includes(q.toLowerCase()))).slice(-60).reverse()
  return html`
    <div class="stats">
      <${Stat} label=${`再生（${rangeText(days)}）`} value=${`${num(W.length)}本`} sub=${`1日 ${round(W.length / spanDays, 1)}本${music ? `・Music ${music}` : ''}`} />
      <${Stat} label="チャンネル" value=${`${num(Object.keys(chs).length)}`} sub=${top[0] ? `いちばん多い：${top[0].name}` : ''} />
      <${Stat} label="夜（23〜5時）" value=${W.length ? `${Math.round(W.filter(w => isNight(w.ms)).length / W.length * 100)}%` : '—'} sub="再生のうち" />
      <${Stat} label="広告" value=${`${num(ads)}本`} sub="「Google 広告から」の再生（数には入れない）" />
    </div>
    <${Card} title=${`${b.unit}ごとの再生`} sub="広告を除いた本数">
      <${Columns} height=${200} integer color=${C_YT} data=${b.keys.map(k => ({ x: k, label: b.label(k), value: cnt[k] || 0 }))} tipFmt=${d => html`<b>${b.title(d.x)}</b><div>${d.value}本</div>`} />
    <//>
    <div class="grid g-2">
      <${Card} title="よく見るチャンネル" sub="押すと下の一覧をそのチャンネルだけに">
        <ul class="act-list dg-list">${top.map(c => html`<li class=${ch === c.name ? 'on' : ''} onClick=${() => setCh(ch === c.name ? null : c.name)}>
          <span>${c.name}</span><small class="muted">${fmtDate(jstDay(c.last), false)}</small><${Meter} value=${c.n} max=${top[0].n} thin color=${C_YT} /><b>${c.n}</b><small class="muted">本</small></li>`)}</ul>
      <//>
      <${Card} title="いつ見ているか（曜日 × 時間帯）" sub=${`${rangeText(days)}の再生`}><${Heat} list=${W.map(w => w.ms)} color=${C_YT} unit="本" /><//>
    </div>
    <${Card} title="見た動画" sub=${ch ? `「${ch}」だけ（新しい順に60本まで）` : '新しい順に60本まで'} right=${html`<input class="dg-q" placeholder="タイトル・チャンネルで絞る" value=${q} onInput=${e => setQ(e.target.value)} />${ch ? html`<button class="link" onClick=${() => setCh(null)}>すべて</button>` : ''}`}>
      <div class="tbl-wrap"><table class="tbl small"><thead><tr><th>日時</th><th>動画</th><th>チャンネル</th></tr></thead><tbody>
        ${list.map(w => html`<tr><td class="nowrap">${dt(w.ms)}</td><td>${w.video_id ? html`<a href=${`https://www.youtube.com/watch?v=${w.video_id}`} target="_blank" rel="noopener">${w.title}</a>` : w.title}</td><td>${w.channel_name || html`<span class="muted">—</span>`}</td></tr>`)}
      </tbody></table></div>
    <//>`
}

/* ---------- 検索 ---------- */
const SKEYS = [{ key: 'youtube', label: 'YouTube', color: C_YS }, { key: 'google', label: 'Google', color: C_GO }]
function Searches({ r, days }) {
  const [q, setQ] = useState('')
  const [eng, setEng] = useState('all')
  const S = r.searches
  if (!S.length) return html`<${Empty} icon="🔎" text=${`${rangeText(days)}の検索はありません`} />`
  const b = buckets(days, S[0]?.ms)
  const rows = b.keys.map(k => ({ x: k, label: b.label(k), values: { youtube: 0, google: 0 } }))
  const idx = Object.fromEntries(rows.map((x, i) => [x.x, i]))
  for (const x of S) { const i = idx[b.of(jstDay(x.ms))]; if (i != null) rows[i].values[x.engine]++ }
  const words = topWords(S, 40)
  const yt = S.filter(x => x.engine === 'youtube').length, gg = S.length - yt
  const list = S.filter(x => (eng === 'all' || x.engine === eng) && (!q || x.query.toLowerCase().includes(q.toLowerCase()))).slice(-80).reverse()
  const link = x => (x.engine === 'youtube' ? `https://www.youtube.com/results?search_query=${encodeURIComponent(x.query)}` : `https://www.google.com/search?q=${encodeURIComponent(x.query)}`)
  return html`
    <div class="stats">
      <${Stat} label=${`検索（${rangeText(days)}）`} value=${`${num(S.length)}回`} sub=${`1日 ${round(S.length / (days || Math.max(1, (Date.now() - S[0].ms) / DAY)), 1)}回`} />
      <${Stat} label="YouTube" value=${`${num(yt)}回`} sub="YouTube の中の検索" />
      <${Stat} label="Google" value=${`${num(gg)}回`} sub="この PC などの Chrome から" />
      <${Stat} label="ちがう言葉" value=${num(new Set(S.map(x => x.query.toLowerCase())).size)} sub="同じ言葉の検索は1つに" />
    </div>
    <${Card} title=${`${b.unit}ごとの検索`} sub="30分以内に続いた同じ言葉（2ページ目・再読み込み）は1回に数える">
      <${GroupedColumns} height=${200} keys=${SKEYS} rows=${rows}
        tipFmt=${x => html`<b>${b.title(x.x)}</b>${SKEYS.map(k => html`<div><i style=${{ background: k.color }}></i>${k.label}: ${x.values[k.key]}回</div>`)}`} />
    <//>
    <${Card} title="よく出る言葉" sub="検索した言葉を空白で区切って数えたもの（2回以上）。押すと下の一覧で絞る">
      <div class="tags">${words.length ? words.map(w => html`<button class=${`pill click ${q === w.w ? 'on' : ''}`} onClick=${() => setQ(q === w.w ? '' : w.w)}>${w.w} <small class="muted">${w.c}</small></button>`) : html`<span class="muted small">まだ少ないので出せません</span>`}</div>
    <//>
    <${Card} title="検索した言葉" sub="新しい順に80件まで" right=${html`<${Tabs} small tabs=${[['all', 'すべて'], ['youtube', 'YouTube'], ['google', 'Google']]} value=${eng} onChange=${setEng} /><input class="dg-q" placeholder="言葉で絞る" value=${q} onInput=${e => setQ(e.target.value)} />`}>
      <div class="tbl-wrap"><table class="tbl small"><thead><tr><th>日時</th><th></th><th>言葉</th></tr></thead><tbody>
        ${list.map(x => html`<tr><td class="nowrap">${dt(x.ms)}</td><td><${Pill} color=${x.engine === 'youtube' ? C_YS : C_GO}>${x.engine === 'youtube' ? 'YouTube' : 'Google'}<//></td><td><a href=${link(x)} target="_blank" rel="noopener">${x.query}</a>${x.hits > 1 ? html` <small class="muted">×${x.hits}</small>` : ''}</td></tr>`)}
      </tbody></table></div>
    <//>`
}

/* ---------- サイト（Chrome） ---------- */
function Sites({ r, days, over }) {
  const s = useStore()
  const D = r.days
  if (!D.length) return html`<${Empty} icon="🧭" text=${`${rangeText(days)}の Chrome の履歴はありません。取り込みのタブで Chrome/履歴.json を選んでください。`} action=${html`<button class="btn small" onClick=${() => go('digital', 'import')}>取り込みへ</button>`} />`
  const b = buckets(days, keyToDate(D[0].day).getTime())
  const catKeys = [...Object.keys(CATS), 'other']
  const rowsM = {}
  for (const d of D) { const k = b.of(d.day), c = catOf(d.host, over); const x = (rowsM[k] ||= {}); x[c] = (x[c] || 0) + d.visits }
  const dayCount = {}; for (const d of D) dayCount[b.of(d.day)] = (dayCount[b.of(d.day)] || new Set()).add(d.day)
  const used = catKeys.filter(c => Object.values(rowsM).some(x => x[c]))
  const keys = used.map(c => ({ key: c, label: catInfo(c).label, color: catInfo(c).color }))
  // Chrome の履歴が始まった日（週）から。そのあとの閲覧のない日は 0 として並べる。週は記録のある日の1日あたり
  const firstK = b.of(D[0].day)
  const rows = b.keys.filter(k => k >= firstK).map(k => { const n = dayCount[k]?.size || 1, m = rowsM[k] || {}; return { label: b.label(k), k, values: Object.fromEntries(used.map(c => [c, (m[c] || 0) / n])) } })
  const hosts = {}
  for (const d of D) { const x = (hosts[d.host] ||= { host: d.host, v: 0, days: 0, last: '' }); x.v += d.visits; x.days++; if (d.day > x.last) x.last = d.day }
  const tot = D.reduce((t, d) => t + d.visits, 0), nDays = new Set(D.map(d => d.day)).size
  const top = Object.values(hosts).sort((a, b) => b.v - a.v).slice(0, 30)
  const catTot = {}; for (const h of Object.values(hosts)) { const c = catOf(h.host, over); catTot[c] = (catTot[c] || 0) + h.v }
  const setCat = (host, c) => { const cats = { ...over }; if (!c || c === catOf(host, {})) delete cats[host]; else cats[host] = c; api.setting('digital', { ...(s.profile.settings?.digital || {}), cats }) }
  // 1日の最初と最後に開いた時刻（日本時間）。1日の区切りは朝4時：0〜4時の閲覧は前の日の夜（24時より後）として数える
  //   行は 日 × サイト で最初と最後の時刻しかないので、翌日の0〜4時は「そのサイトを最初に開いた時刻」で近く見る
  const fl = {}
  for (const d of D) {
    const a = Date.parse(d.first_at), z = Date.parse(d.last_at)
    if (jstHour(a) >= 4) { const x = (fl[d.day] ||= { a: Infinity, z: -Infinity }); if (a < x.a) x.a = a; if (z > x.z) x.z = z }
    else { const prev = jstDay(a - DAY), x = (fl[prev] ||= { a: Infinity, z: -Infinity }); if (a > x.z) x.z = a }
  }
  const hourIn = (ms, day) => (ms - Date.parse(`${day}T00:00:00+09:00`)) / 3600e3
  const flDays = Object.keys(fl).filter(k => isFinite(fl[k].a)).sort().slice(-120)
  return html`
    <p class="hint">Chrome で開いたページの数を、日 × サイトにまとめたもの（URL・タイトルは残していません。TVer の回と NewsPicks の番組・記事だけは、学び → 番組 のためにページのタイトルを残します）。同じ Google アカウントで同期している端末の分も入ります。滞在時間はわかりません。</p>
    <div class="stats">
      <${Stat} label="1日の閲覧" value=${`${num(tot / Math.max(1, nDays))}回`} sub=${`${rangeText(days)}・記録のある${nDays}日の平均`} />
      <${Stat} label="サイトの数" value=${num(Object.keys(hosts).length)} sub=${`上位10で ${Math.round(top.slice(0, 10).reduce((t, h) => t + h.v, 0) / tot * 100)}%`} />
      <${Stat} label="いちばん多いサイト" value=${top[0]?.host || '—'} sub=${top[0] ? `${Math.round(top[0].v / tot * 100)}%・1日 ${round(top[0].v / nDays, 0)}回` : ''} />
      <${Stat} label="いちばん多い分類" value=${(() => { const t = Object.entries(catTot).sort((a, b) => b[1] - a[1])[0]; return t ? catInfo(t[0]).label : '—' })()} sub="下の表で分類を直せます" />
    </div>
    <${Card} title=${b.unit === '日' ? '分類ごとの閲覧（日ごと）' : '分類ごとの閲覧（週ごと・1日あたり）'}>
      <${StackedColumns} height=${220} keys=${keys} rows=${rows} yFmt=${v => num(v)} tipTitle=${x => (b.unit === '日' ? b.title(x.k) : `${b.title(x.k)}（1日あたり）`)} />
    <//>
    <div class="grid g-2">
      <${Card} title="よく行くサイト" sub="分類はドメインから自動で決めたもの。選び直すとそのサイトだけ変わる">
        <div class="tbl-wrap"><table class="tbl small"><thead><tr><th>サイト</th><th>分類</th><th class="num">回数</th><th class="num">日数</th><th style="width:22%"></th></tr></thead><tbody>
          ${top.map(h => { const c = catOf(h.host, over); return html`<tr><td><a href=${`https://${h.host}`} target="_blank" rel="noopener">${h.host}</a></td>
            <td><select class="dg-sel" value=${c} onChange=${e => setCat(h.host, e.target.value)} style=${{ borderColor: catInfo(c).color }}>${catKeys.map(k => html`<option value=${k}>${catInfo(k).label}</option>`)}</select></td>
            <td class="num">${num(h.v)}</td><td class="num">${h.days}</td><td><${Meter} value=${h.v} max=${top[0].v} thin color=${catInfo(c).color} /></td></tr>` })}
        </tbody></table></div>
      <//>
      <${Card} title="ネットを使う時間帯" sub="1日の最初と最後に Chrome でページを開いた時刻（直近120日まで）。24時より上は夜中の0時すぎ">
        <${LineChart} height=${240} yZero=${false} minY=${0} maxY=${28} yTicks=${[0, 6, 12, 18, 24, 28]} yFmt=${v => `${v}時`}
          series=${[{ name: '最初', color: 'var(--s3)', dots: true, points: flDays.map(k => ({ x: keyToDate(k).getTime(), y: round(hourIn(fl[k].a, k), 2) })) },
            { name: '最後', color: 'var(--s7)', dots: true, points: flDays.map(k => ({ x: keyToDate(k).getTime(), y: round(Math.min(28, hourIn(fl[k].z, k)), 2) })) }]}
          xFmt=${v => { const d = new Date(v); return `${d.getMonth() + 1}/${d.getDate()}` }} />
      <//>
    </div>`
}

/* ---------- 取り込み ---------- */
const KIND = { watch: 'YouTube の再生', ytsearch: 'YouTube の検索', chrome: 'Chrome の閲覧履歴' }
function Import({ h }) {
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(null)
  const [done, setDone] = useState(null)
  const pick = async e => {
    const files = [...e.target.files]; e.target.value = ''
    if (!files.length) return
    setRes(null); setDone(null); setBusy('ファイルを読んでいます…')
    try { setRes(await readFiles(files)) } catch (err) { console.error(err); toast('読めませんでした: ' + (err.message || err), 'error') }
    setBusy(null)
  }
  const save = async () => {
    setBusy('保存しています…')
    try { const n = await saveParsed(res, (t, i, all) => setBusy(`${t}を保存しています… ${num(i)} / ${num(all)}`)); setDone(n); setRes(null); toast('取り込みました') } catch (err) { console.error(err); toast('保存に失敗しました: ' + (err.message || err), 'error') }
    setBusy(null)
  }
  const span = list => { if (!list.length) return ''; const ms = list.map(x => Date.parse(x.watched_at || x.searched_at)); return `${fmtDate(jstDay(Math.min(...ms)))}〜${fmtDate(jstDay(Math.max(...ms)))}` }
  return html`
    <${Card} title="Takeout の書き出しを取り込む" sub="ファイルはこのブラウザの中で読むだけで、どこにも置きません。同じものを取り込み直しても重複しません">
      <label class="btn"><${Icon} name="plus" size="14" /> ファイルを選ぶ（.json・.zip、いくつでも）<input type="file" multiple accept=".json,.zip,application/json,application/zip" onChange=${pick} hidden /></label>
      ${busy && html`<p class="muted" style="margin-top:10px">${busy}</p>`}
      ${res && html`<div style="margin-top:12px">
        ${res.found.length ? html`<table class="tbl small"><thead><tr><th>ファイル</th><th>中身</th><th class="num">件数</th></tr></thead><tbody>
          ${res.found.map(f => html`<tr><td>${f.name.split('/').pop()}</td><td>${KIND[f.kind]}</td><td class="num">${num(f.n)}</td></tr>`)}</tbody></table>` : html`<p class="errbox">YouTube の履歴・Chrome の履歴が見つかりませんでした</p>`}
        <ul class="small" style="margin:10px 0">
          ${res.watches.length ? html`<li>YouTube の再生 ${num(res.watches.length)}本（広告 ${num(res.watches.filter(w => w.is_ad).length)}）・${span(res.watches)}</li>` : ''}
          ${res.ytSearches.length ? html`<li>YouTube の検索 ${num(res.ytSearches.length)}回・${span(res.ytSearches)}</li>` : ''}
          ${res.chrome ? html`<li>Chrome：${num(res.chrome.raw)}件の閲覧 → 日 × サイト ${num(res.chrome.days.length)}行、Google 検索 ${num(res.chrome.searches.length)}回・${fmtDate(jstDay(res.chrome.from))}〜${fmtDate(jstDay(res.chrome.to))}</li>` : ''}
          ${res.skipped.length ? html`<li class="muted">読まなかったファイル：${res.skipped.map(x => x.split('/').pop()).join('、')}</li>` : ''}
        </ul>
        ${res.found.length ? html`<button class="btn" disabled=${!!busy} onClick=${save}>保存する</button> <button class="btn ghost" onClick=${() => setRes(null)}>やめる</button>` : ''}
      </div>`}
      ${done && html`<p class="ok-msg" style="margin-top:10px">保存しました：YouTube の再生 ${num(done.watches)}・検索 ${num(done.searches)}・サイト ${num(done.days)}行${done.media ? `・番組のページ ${num(done.media)}行` : ''}。<button class="link" onClick=${() => go('digital', 'sum')}>まとめを見る</button></p>`}
    <//>
    <${Card} title="書き出しのしかた（Google データエクスポート）">
      <ol class="small dg-steps">
        <li><a href="https://takeout.google.com/" target="_blank" rel="noopener">takeout.google.com</a> で「選択をすべて解除」し、<b>YouTube と YouTube Music</b> と <b>Chrome</b> にチェックを入れる</li>
        <li>YouTube は「すべての YouTube データを含む」→ <b>履歴だけ</b>、「複数の形式」で履歴を <b>JSON</b> にする。Chrome は「履歴」だけでよい</li>
        <li>配信方法は「ドライブに追加」、頻度は <b>2か月ごとにエクスポート（1年間）</b>。Chrome の履歴は直近9か月ほどしか入らないので、2か月ごとならすき間なくつながる</li>
        <li>届いた zip（Drive の Takeout フォルダ）をダウンロードして、上の「ファイルを選ぶ」でそのまま選ぶ（展開しなくてよい）</li>
      </ol>
      <p class="hint small">Google の検索履歴（スマホ・ほかのアプリの検索も含む）は「マイアクティビティ」→「検索」で書き出せます（いまは未対応。Chrome の履歴の Google 検索だけを数えています）。</p>
    <//>
    ${h.watches && html`<${Sources} h=${h} />`}`
}
