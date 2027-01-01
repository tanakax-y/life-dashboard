// 学び → 講座・サロン → 尾原サロン：講義・対談のアーカイブ（講義ライブラリ）
//   ・ld_learn_items（kind 'salon'）。data：no（T-123 など）・th（テーマ番号）・z（要点：問い・3つの要点・役立つ場面）・o（紹介している講義）・rec（おすすめ）・fav・later
//   ・視聴状態：未視聴＝todo／あとで観る＝todo＋later／視聴中＝doing／視聴済み＝done。メモは note
import { html, useState, useMemo, useEffect, useRef, cls } from '../lib.js'
import { api } from '../store.js'
import { T } from '../learnitems.js'

export const THEMES = ['AI実践・ツール', 'AI戦略・経営', 'マーケ・広告・顧客', '起業・新規事業', '事業の型・プラットフォーム', 'DX・産業変革', 'Web3・メタバース', '組織・リーダーシップ', '思考・学び・キャリア', '世界動向・未来予測', 'その他の対話']
const WST = [['', '未視聴'], ['later', 'あとで観る'], ['now', '視聴中'], ['done', '視聴済み']]
const stOf = x => (x.status === 'done' ? 'done' : x.status === 'doing' ? 'now' : x.data?.later ? 'later' : '')
const KINDS = ['講義', '対談', '特別対談']
const nz = s => String(s || '').normalize('NFKC').toLowerCase()
const guests = x => (x.subtitle ? x.subtitle.split('、').filter(Boolean) : [])
const dateText = x => (x.date ? x.date.replaceAll('-', '.') : '日付なし')
const idOf = x => (x.ext_id || '').replace(/^cf:/, '')
const PAGE = 40

function setWatch(x, v) {
  const data = { ...(x.data || {}) }
  if (v === 'later') data.later = true; else delete data.later
  return api.update(T, x.id, { status: v === 'done' ? 'done' : v === 'now' ? 'doing' : 'todo', data, ...(v === 'done' || v === 'now' ? { last_at: new Date().toISOString() } : {}) })
}
const toggleFav = x => api.update(T, x.id, { data: { ...(x.data || {}), fav: !x.data?.fav } })

const Kind = ({ c }) => html`<span class=${cls('sl-k', c === '講義' && 'lec', c === '特別対談' && 'sp')}>${c}</span>`
const Links = ({ x, big }) => html`<div class=${cls('sl-lk', big && 'big')}>
  ${(x.links || []).map(l => html`<a class=${cls(l.label === '動画' && 'v')} href=${l.url} target="_blank" rel="noopener noreferrer">${l.label}</a>`)}
  ${x.url && html`<a href=${x.url} target="_blank" rel="noopener noreferrer">${/camp-fire/.test(x.url) ? 'CAMPFIRE' : '元ページ'}</a>`}
</div>`
const WatchSel = ({ x }) => html`<select class=${cls('sl-st', 's-' + stOf(x))} value=${stOf(x)} onChange=${e => setWatch(x, e.target.value)} aria-label="視聴ステータス">
  ${WST.map(([v, l]) => html`<option value=${v} selected=${stOf(x) === v}>${l}</option>`)}</select>`

function Memo({ x, rows = 4 }) {
  const [v, setV] = useState(x.note || '')
  const t = useRef(0)
  useEffect(() => setV(x.note || ''), [x.id])
  const save = val => { clearTimeout(t.current); if (val !== (x.note || '')) api.update(T, x.id, { note: val }) }
  return html`<textarea class="sl-memo" rows=${rows} value=${v} placeholder="気づきや、使えそうな場面をメモ" aria-label="メモ"
    onInput=${e => { const val = e.target.value; setV(val); clearTimeout(t.current); t.current = setTimeout(() => save(val), 800) }} onBlur=${e => save(e.target.value)}></textarea>`
}

export function SalonLibrary({ list, right }) {
  const [q, setQ] = useState('')
  const [f, setF] = useState({ c: '', g: -1, y: '', x: '', w: '', v: '', o: 'new' })
  const [n, setN] = useState(PAGE)
  const [open, setOpen] = useState(null) // 開いている講義の id
  const [trail, setTrail] = useState([])
  const [memoOpen, setMemoOpen] = useState(null)
  const set = p => { setF(o => ({ ...o, ...p })); setN(PAGE) }
  // 検索用の文字と、近い講義を探すための語
  const idx = useMemo(() => {
    const by = new Map(), back = {}, tok = new Map(), df = {}
    for (const x of list) {
      by.set(idOf(x), x)
      const ts = new Set(nz(x.title).match(/[a-z0-9]{2,}|[ァ-ヶー]{3,}|[一-龠]{2,}/g) || [])
      tok.set(x.id, ts); ts.forEach(t => { df[t] = (df[t] || 0) + 1 })
    }
    for (const x of list) for (const o of x.data?.o || []) (back[o] ||= []).push(idOf(x))
    const hay = new Map(list.map(x => [x.id, nz([x.title, x.data?.no, x.category, x.subtitle, ...(x.data?.z || []), ...(x.data?.th || []).map(g => THEMES[g])].join(' '))]))
    return { by, back, tok, df, hay }
  }, [list])
  const years = useMemo(() => [...new Set(list.map(x => (x.date || '').slice(0, 4)).filter(Boolean))].sort().reverse(), [list])
  const hit = (x, skipGrid) => (!f.c || x.category === f.c)
    && (skipGrid || f.g < 0 || (x.data?.th || []).includes(f.g)) && (skipGrid || !f.y || (x.date || '').startsWith(f.y))
    && (!f.w || guests(x).includes(f.w))
    && (!f.x || (f.x === 's' ? x.data?.rec : f.x === 'l' ? (x.links || []).some(l => l.label === '動画') : f.x === 'f' ? x.data?.fav : !!x.note))
    && (!f.v || (stOf(x) || 'none') === f.v)
    && (!q || nz(q).split(/\s+/).every(t => idx.hay.get(x.id).includes(t) || nz(x.note).includes(t)))
  const rows = list.filter(x => hit(x)).sort((a, b) => (f.o === 'old' ? -1 : 1) * ((b.date || '').localeCompare(a.date || '')))
  const gridBase = list.filter(x => hit(x, true))
  const cnt = gridBase.reduce((m, x) => { for (const g of x.data?.th || []) { const k = `${g}:${(x.date || '').slice(0, 4)}`; m[k] = (m[k] || 0) + 1 } return m }, {})
  const mx = Math.max(1, ...Object.values(cnt))
  const guestN = list.reduce((m, x) => { guests(x).forEach(w => { m[w] = (m[w] || 0) + 1 }); return m }, {})
  const watched = v => list.filter(x => stOf(x) === v).length
  const any = q || f.c || f.g >= 0 || f.y || f.x || f.w || f.v
  const cond = [f.g >= 0 && THEMES[f.g], f.y && `${f.y}年`, f.w, f.v && (WST.find(w => (w[0] || 'none') === f.v) || [])[1]].filter(Boolean).join('、')
  const go = id => { setOpen(id); setTrail(t => { const at = t.indexOf(id); return at >= 0 ? t.slice(0, at + 1) : [...t, id].slice(-12) }); scrollTo({ top: 0 }) }
  const back = () => { setOpen(null); setTrail([]) }
  const cur = open && list.find(x => x.id === open)
  if (cur) return html`<${Detail} x=${cur} list=${list} idx=${idx} trail=${trail.map(id => list.find(x => x.id === id)).filter(Boolean)} go=${go} back=${back}
    onTheme=${g => { back(); setQ(''); setF({ c: '', g, y: '', x: '', w: '', v: '', o: 'new' }); setN(PAGE) }}
    onGuest=${w => { back(); setQ(''); setF({ c: '', g: -1, y: '', x: '', w, v: '', o: 'new' }); setN(PAGE) }} />`
  const btn = (k, v, l) => html`<button class="sl-f" aria-pressed=${f[k] === v} onClick=${() => set({ [k]: f[k] === v ? '' : v })}>${l}</button>`
  return html`<div class="sl">
    <p class="muted small sl-sum">${list.length}本を収録。視聴済み ${watched('done')}、視聴中 ${watched('now')}、あとで観る ${watched('later')}</p>
    <input class="sl-q" type="search" placeholder="タイトル、ゲスト、要点、メモから探す" value=${q} onInput=${e => { setQ(e.target.value.trim()); setN(PAGE) }} aria-label="講義を検索" />
    <div class="sl-fs">
      ${KINDS.map(c => btn('c', c, `${c} ${list.filter(x => x.category === c).length}`))}
      ${btn('x', 's', '尾原さんのおすすめ')}${btn('x', 'l', '動画リンクあり')}${btn('x', 'f', 'お気に入り')}${btn('x', 'n', 'メモあり')}
      <select class="sl-f" value=${f.w} onChange=${e => set({ w: e.target.value })} aria-label="ゲスト"><option value="">ゲストで選ぶ</option>
        ${Object.entries(guestN).filter(e => e[1] > 1).sort((a, b) => b[1] - a[1]).map(([w, k]) => html`<option value=${w} selected=${f.w === w}>${w} ${k}</option>`)}</select>
      <select class="sl-f" value=${f.v} onChange=${e => set({ v: e.target.value })} aria-label="視聴ステータス"><option value="">視聴ステータス</option>
        ${WST.map(([v, l]) => html`<option value=${v || 'none'} selected=${f.v === (v || 'none')}>${l}</option>`)}</select>
      <select class="sl-f" value=${f.o} onChange=${e => set({ o: e.target.value })} aria-label="並び順"><option value="new">新しい順</option><option value="old" selected=${f.o === 'old'}>古い順</option></select>
      <span style="flex:1"></span>${right}
    </div>
    <section class="sl-map"><h3>テーマと年から探す</h3><div class="sl-scroll"><div class="sl-grid" style=${`grid-template-columns:minmax(150px,1.5fr) repeat(${years.length},minmax(34px,1fr))`}>
      <span></span>${years.map(y => html`<button class="sl-y" aria-pressed=${f.y === y && f.g < 0} onClick=${() => set(f.y === y && f.g < 0 ? { y: '' } : { y, g: -1 })}>${y}</button>`)}
      ${THEMES.map((t, g) => html`<button class="sl-n" aria-pressed=${f.g === g && !f.y} onClick=${() => set(f.g === g && !f.y ? { g: -1 } : { g, y: '' })}>${t}</button>
        ${years.map(y => { const k = cnt[`${g}:${y}`] || 0; return k ? html`<button class=${cls('sl-c', k / mx > 0.5 && 'h')} style=${`--p:${Math.round(8 + 92 * k / mx)}`} aria-pressed=${f.g === g && f.y === y} onClick=${() => set(f.g === g && f.y === y ? { g: -1, y: '' } : { g, y })} aria-label=${`${t} ${y}年 ${k}件`}>${k}</button>` : html`<span></span>` })}`)}
    </div></div></section>
    <div class="sl-bar"><h3>${cond ? `${cond}：` : ''}${rows.length}件</h3>${any && html`<button class="link" onClick=${() => { setQ(''); setF({ c: '', g: -1, y: '', x: '', w: '', v: '', o: f.o }) }}>条件をすべて外す</button>`}</div>
    ${!rows.length && html`<p class="muted">条件に合う講義がありません。語句を短くするか、条件を外してください。</p>`}
    ${rows.slice(0, n).map(x => html`<div class="sl-r" key=${x.id}>
      <div class="sl-d">${dateText(x)}<${Kind} c=${x.category} /></div>
      <div class="sl-x">
        <button class=${cls('sl-o', stOf(x) === 'done' && 'seen')} onClick=${() => go(x.id)}>${x.title}</button>
        <p class="sl-m">${x.data?.z?.[0] && html`${x.data.z[0]}<br />`}${[x.data?.rec && html`<b>おすすめ</b>`, (x.data?.th || []).map(g => THEMES[g]).join('、')].filter(Boolean).map((p, i) => html`${i ? ' / ' : ''}${p}`)}</p>
        <${Links} x=${x} />
        <div class="sl-mine"><${WatchSel} x=${x} />
          <button class="link" onClick=${() => setMemoOpen(memoOpen === x.id ? null : x.id)}>${memoOpen === x.id ? 'メモを閉じる' : x.note ? 'メモを編集' : 'メモを書く'}</button>
          ${memoOpen === x.id ? html`<${Memo} x=${x} />` : x.note && html`<p class="sl-nt">${x.note}</p>`}</div>
      </div>
      <button class=${cls('sl-fav', x.data?.fav && 'on')} aria-pressed=${!!x.data?.fav} onClick=${() => toggleFav(x)} aria-label="お気に入り">${x.data?.fav ? '★' : '☆'}</button>
    </div>`)}
    ${rows.length > n && html`<button class="btn ghost sl-more" onClick=${() => setN(n + PAGE)}>続きを表示（残り${rows.length - n}件）</button>`}
    <p class="muted small sl-foot">要点は各講義ページの紹介文をもとに Claude が書き直したもので（一部は題名のみから）、動画や議事録そのものは確認していません。テーマはタイトルからの自動判定です。</p>
  </div>`
}

function Detail({ x, list, idx, trail, go, back, onTheme, onGuest }) {
  const used = new Set([x.id])
  const take = a => a.filter(y => y && !used.has(y.id)).map(y => (used.add(y.id), y))
  const out = take((x.data?.o || []).map(k => idx.by.get(k)))
  const inn = take((idx.back[idOf(x)] || []).map(k => idx.by.get(k)))
  const gs = guests(x)
  const who = take(list.filter(y => guests(y).some(w => gs.includes(w)))).slice(0, 10)
  const a = idx.tok.get(x.id), th = x.data?.th || []
  const sim = list.filter(y => !used.has(y.id)).map(y => {
    let sc = 0; for (const t of a) if (idx.tok.get(y.id).has(t)) sc += Math.log(list.length / idx.df[t])
    sc += (y.data?.th || []).filter(g => th.includes(g)).length * 0.8; return [sc, y]
  }).sort((p, q) => q[0] - p[0] || (q[1].date || '').localeCompare(p[1].date || '')).filter(e => e[0] > 1.5).slice(0, 8).map(e => e[1])
  const sec = (h, p, arr) => arr.length > 0 && html`<section><h4>${h}</h4><p class="muted small">${p}</p><ul>${arr.map(y => html`<li><button onClick=${() => go(y.id)}>${y.title}<small>${dateText(y)} ${y.category}${stOf(y) ? ' ' + WST.find(w => w[0] === stOf(y))[1] : ''}</small></button></li>`)}</ul></section>`
  const z = x.data?.z
  return html`<article class="sl-det">
    <button class="link" onClick=${back}>← 一覧に戻る</button>
    ${trail.length > 1 && html`<nav class="sl-trail" aria-label="たどった講義">${trail.map((y, i) => html`${i ? html`<i>→</i>` : ''}<button class=${cls(y.id === x.id && 'on')} onClick=${() => go(y.id)}>${y.title}</button>`)}</nav>`}
    <div class="sl-hd">
      <div class="sl-i"><${Kind} c=${x.category} /><span>${dateText(x)}</span><span>${x.data?.no}</span>${x.data?.rec && html`<b class="sl-red">尾原さんのおすすめ</b>`}</div>
      <h2>${x.title}</h2>
      <${Links} x=${x} big />
      <div class="sl-i">${th.map(g => html`<button class="link" onClick=${() => onTheme(g)}>${THEMES[g]}</button>`)}${gs.map(w => html`<button class="link" onClick=${() => onGuest(w)}>${w}</button>`)}</div>
    </div>
    ${z?.length ? html`<div class="sl-fig"><div class="a"><small>問い</small>${z[0]}</div><ol>${z.slice(1, 4).map(p => html`<li>${p}</li>`)}</ol><div class="u"><small>役立つ場面</small>${z[4]}</div></div>
      <p class="muted small">紹介文をもとにした要点図です。公式の総括インフォグラフィックは、CAMPFIRE のページに掲載されていれば上部で見られます。</p>`
    : html`<p class="muted small">この講義の要点はまだありません。動画や議事録は CAMPFIRE のページから開けます。</p>`}
    <div class="sl-my"><div><${WatchSel} x=${x} /><button class=${cls('btn ghost', x.data?.fav && 'on')} onClick=${() => toggleFav(x)}>${x.data?.fav ? '★ お気に入り' : '☆ お気に入り'}</button></div><${Memo} x=${x} /></div>
    <div class="sl-rel">${sec('このページで紹介されている講義', '元ページにリンクがある講義', out)}${sec('この講義を紹介している講義', 'ここから逆にたどれる講義', inn)}${sec('同じゲストの回', gs.join('、'), who)}${sec('内容が近い講義', 'タイトルの語とテーマの重なりから自動で選択', sim)}</div>
  </article>`
}
