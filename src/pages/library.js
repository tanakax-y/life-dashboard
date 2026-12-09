// 本棚（学び → 本棚）と、心得・名言（言葉のボード pages/words.js）の部品
import { html, useState, useMemo, useEffect, todayKey, fmtDate, cls, groupBy, hours } from '../lib.js'
import { useStore, api, useLifelog, toast } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, Modal, Stars, useLocal, go, QuickAdd, InlineText } from '../ui.js'
import { GENRES, guessGenre, itemsFromAmazon, planImport, importItems, openbdMeta, who } from '../bookimport.js'
import { Icon } from '../icons.js'
import { Columns, Meter } from '../charts.js'
import { QUOTES, QUOTE_CATS, quoteOfDay } from '../quotes.js'
import { useSpMaterials } from '../studyplus.js'
import { isbnDigits, toIsbn13, toIsbn10, spBooks, spOfBook, READING_DAYS, llColumn, bookOfLifelog, cleanTitle } from '../links.js'

export function Books({ s }) {
  const [st, setSt] = useLocal('lib.bookSt', 'doing')
  const [edit, setEdit] = useState(null)
  const books = s.ld_list_items.filter(i => i.list === 'book')
  const sp = useSpMaterials()
  const spList = useMemo(() => (sp.list ? spBooks(sp.list, books) : null), [sp.list, s.ld_list_items])
  const y = new Date().getFullYear()
  const readY = books.filter(b => b.status === 'done' && (b.done_at || '').startsWith(String(y)))
  const goal = Number(s.profile.settings?.bookGoal) || 24
  const months = Array.from({ length: 12 }, (_, m) => ({ x: m, label: `${m + 1}月`, value: readY.filter(b => Number(b.done_at.slice(5, 7)) === m + 1).length }))
  const [sortKey, setSortKey] = useLocal('lib.bookSort', 'auto')
  const [desc, setDesc] = useLocal('lib.bookDesc', false)
  const [view, setView] = useLocal('lib.bookView', 'card')
  const [fmt, setFmt] = useLocal('lib.bookFmt', 'all')
  const [cat, setCat] = useLocal('lib.bookCat', 'all')
  const [store, setStore] = useLocal('lib.bookStore', 'all')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [sel, setSel] = useState(() => new Set())
  const [picking, setPicking] = useState(false) // 「まとめて変える」：本を押すと選ぶ
  const [importing, setImporting] = useState(false)
  const sorter = BOOK_SORTS.find(x => x[0] === sortKey) || BOOK_SORTS[0]
  // 状態（読書中・読みたい…）で絞った本。形態・ジャンル・購入元の数はこの中で数える
  const base = books.filter(b => st === 'all' || b.status === st)
  const ql = q.toLowerCase()
  const list = base.filter(b => (fmt === 'all' || (b.data?.format || '') === fmt) && (cat === 'all' || (b.category || '') === cat) && (store === 'all' || (b.data?.store || '') === store)
      && (!q || (b.title + b.subtitle + b.category + b.note).toLowerCase().includes(ql)))
    .sort((a, b) => sortKey === 'auto' ? (st === 'done' ? cmpStr(b.done_at, a.done_at) : a.priority - b.priority || a.position - b.position) : sorter[2](a, b, desc ? -1 : 1) || cmpStr(a.title, b.title))
  const counts = books.reduce((m, b) => { m[b.status] = (m[b.status] || 0) + 1; return m }, {})
  const countBy = f => base.reduce((m, b) => { const k = f(b) || ''; m[k] = (m[k] || 0) + 1; return m }, {})
  const fmtN = countBy(b => b.data?.format), catN = countBy(b => b.category), storeN = countBy(b => b.data?.store)
  const allCats = [...new Set([...GENRES, ...books.map(b => b.category).filter(Boolean)])]
  const uncategorized = books.filter(b => !b.category)
  // 絞り込みが変わったら、表示数を戻す。選択は「まとめて変える」の間は残す（検索を変えながら選び足せるように）
  const [from, setFrom] = useState(0) // 区切りへ飛んだときの、表示を始める位置
  useEffect(() => { setLimit(PAGE); setFrom(0); if (!picking) setSel(new Set()) }, [st, fmt, cat, store, q, sortKey, desc, view])
  const shown = list.slice(from, from + limit)
  // 区切り：買った日なら年ごと、タイトルなら あ行・A… ごと
  const groupOf = sortKey === 'auto' ? (st === 'done' ? BOOK_GROUPS.done : null) : BOOK_GROUPS[sortKey]
  const sections = groupOf ? sectionsOf(list, groupOf) : []
  const secAt = new Map(sections.map(x => [x.start, x]))
  const jump = x => {
    setFrom(x.start); setLimit(Math.max(PAGE, x.n))
    setTimeout(() => document.getElementById('bk-sec-' + x.start)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30)
  }
  // 本を描く間に、区切りの見出しをはさむ
  const withHeads = (render, head) => shown.flatMap((b, i) => { const x = secAt.get(from + i); return x ? [head(x), render(b)] : [render(b)] })
  const headLabel = x => html`<b>${x.label}</b><small class="muted">${x.n}冊</small>`
  const gridHead = x => html`<div class="bk-head" id=${'bk-sec-' + x.start} key=${'h' + x.start}>${headLabel(x)}</div>`
  const toggle = id => setSel(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  const open = b => (picking ? toggle(b.id) : setEdit(b))
  const stopPicking = () => { setPicking(false); setSel(new Set()) }
  const chk = b => picking && html`<span class=${cls('bk-chk', sel.has(b.id) && 'on')}>✓</span>`
  const autoGenre = async () => {
    const groups = new Map()
    for (const b of uncategorized) { const g = guessGenre(b.title, b.data?.cc, b.data?.kind); if (g) groups.set(g, [...(groups.get(g) || []), b.id]) }
    const n = [...groups.values()].reduce((a, x) => a + x.length, 0)
    if (!n) { toast('書名から分けられる本はありませんでした'); return }
    if (!confirm(`未分類の ${uncategorized.length}冊のうち ${n}冊に、書名と Cコードから推定したジャンルを付けます（あとから変えられます）。\n残りの ${uncategorized.length - n}冊は未分類のままです。`)) return
    for (const [g, ids] of groups) await api.updateMany('ld_list_items', ids, { category: g })
    toast(`${n}冊にジャンルを付けました`)
  }
  const setStatus = (b, status) => api.update('ld_list_items', b.id, { status, done_at: status === 'done' ? (b.done_at || todayKey()) : null })
  const actions = b => html`
    ${(b.status === 'todo' || b.status === 'unread') && html`<button class="btn small soft" onClick=${() => setStatus(b, 'doing')}>読みはじめる</button>`}
    ${b.status === 'unread' && html`<button class="btn small ghost" onClick=${() => setStatus(b, 'todo')} title="これから読む本として「読みたい」に移します">読みたいへ</button>`}
    ${b.status === 'doing' && html`<button class="btn small soft" onClick=${() => setStatus(b, 'done')}>読み終えた</button>`}`
  const amz = b => html`<a class="bk-amz small" href=${bookLink(b)} target="_blank" rel="noopener noreferrer" title="Amazon で見る" onClick=${e => e.stopPropagation()}>Amazon ↗</a>`
  return html`
    <div class="grid g-3">
      <${Card} title=${`${y}年の読書`} class="center-card">
        <div class="big-n"><b>${readY.length}</b><span>/ ${goal}冊</span></div><${Meter} value=${readY.length} max=${goal} />
        <p class="muted small">目標冊数：<input class="mini-num" type="number" min="1" value=${goal} onChange=${e => api.setting('bookGoal', Number(e.target.value) || 24)} /> 冊</p>
      <//>
      <${Card} class="span2" title="月ごとの読了数"><${Columns} data=${months} height=${150} integer yFmt=${v => v} tipFmt=${d => html`<b>${d.label}</b><div>${d.value}冊</div>${readY.filter(b => Number(b.done_at.slice(5, 7)) === d.x + 1).map(b => html`<div class="muted">・${b.title}</div>`)}`} /><//>
    </div>
    <${SpShelf} list=${spList} error=${sp.error} />
    <${LifelogShelf} s=${s} books=${books} onAdd=${setEdit} />
    <div class="toolbar">
      <${Tabs} small tabs=${[['doing', `読書中 ${counts.doing || 0}`], ['todo', `読みたい ${counts.todo || 0}`], ['unread', `未読 ${counts.unread || 0}`], ['done', `読了 ${counts.done || 0}`], ['all', 'すべて']]} value=${st} onChange=${setSt} />
      <span style="flex:1"></span>
      <button class="btn ghost" onClick=${() => setImporting(true)} title="Amazon の購入履歴（データのリクエストで届く CSV）から本を取り込みます">購入履歴から取り込む</button>
      <button class="btn" onClick=${() => setEdit({ status: st === 'all' ? 'todo' : st, priority: 2 })}><${Icon} name="plus" size="15" /> 本を追加</button>
    </div>
    <div class="toolbar bk-tools">
      <${Tabs} small tabs=${[['all', `すべて ${base.length}`], ['paper', `紙 ${fmtN.paper || 0}`], ['ebook', `電子 ${fmtN.ebook || 0}`], ...(fmtN.audio ? [['audio', `オーディオ ${fmtN.audio}`]] : [])]} value=${fmt} onChange=${setFmt} />
      <label class="bk-sort">ジャンル
        <select value=${cat} onChange=${e => setCat(e.target.value)}>
          <option value="all" selected=${cat === 'all'}>すべて</option>
          <option value="" selected=${cat === ''}>未分類（${catN[''] || 0}）</option>
          ${Object.keys(catN).filter(Boolean).sort((a, b) => catN[b] - catN[a]).map(c => html`<option value=${c} selected=${c === cat}>${c}（${catN[c]}）</option>`)}
        </select>
      </label>
      ${Object.keys(storeN).filter(Boolean).length > 0 && html`<label class="bk-sort">購入
        <select value=${store} onChange=${e => setStore(e.target.value)}>
          <option value="all" selected=${store === 'all'}>すべて</option>
          ${Object.keys(storeN).sort((a, b) => storeN[b] - storeN[a]).map(k => html`<option value=${k} selected=${k === store}>${k || '不明'}（${storeN[k]}）</option>`)}
        </select>
      </label>`}
      ${uncategorized.length > 0 && html`<button class="btn small ghost" onClick=${autoGenre} title="書名と Cコードからジャンルを推定して付けます">未分類 ${uncategorized.length}冊を自動で分ける</button>`}
    </div>
    <div class="toolbar bk-tools">
      <div class="search"><input placeholder="書名・著者・ジャンルで絞り込み" value=${q} onInput=${e => setQ(e.target.value)} /></div>
      <label class="bk-sort">並べ替え
        <select value=${sortKey} onChange=${e => { const k = e.target.value; setSortKey(k); setDesc(!!(BOOK_SORTS.find(x => x[0] === k) || [])[3]) }}>${BOOK_SORTS.map(([k, l]) => html`<option value=${k} selected=${k === sortKey}>${l}</option>`)}</select>
        ${sortKey !== 'auto' && html`<button class="btn small ghost" onClick=${() => setDesc(!desc)} title="昇順・降順を切りかえ">${desc ? '↓ 降順' : '↑ 昇順'}</button>`}
      </label>
      <span style="flex:1"></span>
      <button class=${cls('btn small', picking ? '' : 'ghost')} onClick=${() => (picking ? stopPicking() : setPicking(true))} title="本を選んで、ジャンル・状態をまとめて変えます">☑ まとめて変える</button>
      <${Tabs} small tabs=${[['card', '▦ カード'], ['shelf', '▥ 本棚'], ['list', '☰ 一覧']]} value=${view} onChange=${setView} />
    </div>
    ${sections.length > 1 && html`<div class="bk-index">${sections.map(x => html`<button class=${cls('bk-ix', x.start >= from && x.start < from + limit && 'on')} onClick=${() => jump(x)} title=${`${x.label}へ`}>${x.label}<small>${x.n}</small></button>`)}</div>`}
    ${from > 0 && html`<div class="bk-more"><span class="muted small">${list.length}冊のうち ${from + 1}冊目から表示</span><button class="btn ghost" onClick=${() => { setLimit(limit + from); setFrom(0) }}>前の本も表示</button></div>`}
    ${(picking || sel.size > 0) && html`<${BulkBar} ids=${[...sel]} cats=${allCats} shown=${shown} list=${list} books=${books} setSel=${setSel} onDone=${() => setSel(new Set())} onClose=${stopPicking} />`}
    ${!list.length ? html`<${Empty} icon="📚" text=${q || fmt !== 'all' || cat !== 'all' || store !== 'all' ? '条件に合う本はありません' : st === 'doing' ? '読書中の本はありません' : '本を追加しましょう。タイトルで検索すると、著者や表紙を自動で入れられます。'} />`
    : view === 'shelf' ? html`<div class="bk-shelf">${withHeads(b => html`<div class=${cls('bk-sh', picking && sel.has(b.id) && 'picked')} onClick=${() => open(b)} title=${`${b.title}${b.subtitle ? '／' + b.subtitle : ''}`}>
        <div class="cover"><${Cover} srcs=${bookCovers(b)} title=${b.title} key=${bookCovers(b).join()} /><${FmtBadge} b=${b} />${chk(b)}</div>
        <b>${b.title}</b><small class="muted">${b.subtitle}</small>
        ${b.status === 'done' && b.rating ? html`<small class="bk-stars">${'★'.repeat(b.rating)}</small>` : ''}
      </div>`, gridHead)}</div>`
    : view === 'list' ? html`<div class="card bk-table-wrap"><table class="bk-table">
        <thead><tr>
          <th onClick=${e => e.stopPropagation()}><input type="checkbox" title="表示中の本をすべて選ぶ" checked=${shown.length > 0 && shown.every(b => sel.has(b.id))} onChange=${e => setSel(e.target.checked ? new Set([...sel, ...shown.map(b => b.id)]) : new Set())} /></th>
          <th></th><th>タイトル</th><th>著者</th><th>ジャンル</th><th>形態</th><th>状態</th><th>評価</th><th>買った日</th><th>読了日</th><th></th></tr></thead>
        <tbody>${withHeads(b => html`<tr class=${cls(sel.has(b.id) && 'on')} onClick=${() => open(b)}>
          <td onClick=${e => e.stopPropagation()}><input type="checkbox" checked=${sel.has(b.id)} onChange=${() => toggle(b.id)} /></td>
          <td><div class="cover xs"><${Cover} srcs=${bookCovers(b)} title=${b.title} key=${bookCovers(b).join()} /></div></td>
          <td class="bk-t"><b>${b.title}</b></td><td class="muted bk-au">${b.subtitle}</td><td class="muted">${b.category}</td>
          <td class="muted">${FMT_L[b.data?.format] || ''}${b.data?.store ? html`<small>・${b.data.store}</small>` : ''}</td>
          <td>${STATUS_L[b.status] || ''}</td>
          <td onClick=${e => e.stopPropagation()}>${b.status === 'done' && html`<${Stars} value=${b.rating} onChange=${r => api.update('ld_list_items', b.id, { rating: r })} />`}</td>
          <td class="muted nowrap">${b.data?.bought_at ? fmtDate(b.data.bought_at) : ''}</td>
          <td class="muted nowrap">${b.done_at ? fmtDate(b.done_at) : ''}</td>
          <td class="nowrap" onClick=${e => e.stopPropagation()}>${actions(b)} ${amz(b)}</td>
        </tr>`, x => html`<tr class="bk-head-row" id=${'bk-sec-' + x.start} key=${'h' + x.start}><td colspan="11">${headLabel(x)}</td></tr>`)}</tbody></table>
      </div>`
    : html`
    <div class="books">${withHeads(b => html`<div class=${cls('card book', picking && sel.has(b.id) && 'picked')} onClick=${() => open(b)}>
      <div class="cover"><${Cover} srcs=${bookCovers(b)} title=${b.title} key=${bookCovers(b).join()} /><${FmtBadge} b=${b} />${chk(b)}</div>
      <div class="bk-b">
        <b>${b.title}</b><small class="muted">${[b.subtitle, b.category, b.data?.bought_at && `${b.data.store || ''}で${fmtDate(b.data.bought_at)}に購入`].filter(Boolean).join('・')}</small>
        ${b.status === 'done' && html`<div class="bk-r"><${Stars} value=${b.rating} onChange=${r => api.update('ld_list_items', b.id, { rating: r })} /><small class="muted">${b.done_at ? fmtDate(b.done_at) : ''}</small></div>`}
        ${b.note && html`<p class="small bk-n">${b.note}</p>`}
        <${SpLine} m=${spOfBook(b, spList)} />
        <div class="bk-a" onClick=${e => e.stopPropagation()}>
          ${actions(b)}
          ${b.priority === 1 && b.status === 'todo' && html`<${Pill}>優先<//>`}
          ${amz(b)}
        </div>
      </div>
    </div>`, gridHead)}</div>`}
    ${list.length > from + shown.length && html`<div class="bk-more"><span class="muted small">${list.length}冊のうち ${shown.length}冊を表示</span>
      <button class="btn ghost" onClick=${() => setLimit(limit + PAGE * 2)}>もっと見る</button>
      <button class="link small" onClick=${() => { setLimit(list.length); setFrom(0) }}>すべて表示</button></div>`}
    ${edit && html`<${BookModal} value=${edit} cats=${allCats} onClose=${() => setEdit(null)} />`}
    ${importing && html`<${ImportModal} books=${books} onClose=${() => setImporting(false)} />`}`
}

const PAGE = 120 // 一度に描く冊数（数千冊でも重くならないように）
const FMT_L = { paper: '紙', ebook: '電子', audio: 'オーディオ' }
function FmtBadge({ b }) {
  const f = b.data?.format
  return f ? html`<span class=${cls('bk-fmt', f)}>${FMT_L[f] || f}</span>` : null
}

// 選んだ本に、まとめてジャンル・状態を付ける（ジャンルの移動・付け直しもこれで）
function BulkBar({ ids, cats, shown, list, books, setSel, onDone, onClose }) {
  const [g, setG] = useState('')
  const [busy, setBusy] = useState(false)
  const n = ids.length, none = busy || !n
  const run = async (patch, msg) => { setBusy(true); try { await api.updateMany('ld_list_items', ids, patch); toast(msg) } finally { setBusy(false); onDone() } }
  // 読了にするとき、もう読了日のある本はその日のまま、ない本は今日にする
  const setStatus = async v => {
    setBusy(true)
    try {
      if (v === 'done') {
        const s = new Set(ids), had = books.filter(b => s.has(b.id) && b.done_at).map(b => b.id), hs = new Set(had)
        if (had.length) await api.updateMany('ld_list_items', had, { status: 'done' })
        const rest = ids.filter(id => !hs.has(id))
        if (rest.length) await api.updateMany('ld_list_items', rest, { status: 'done', done_at: todayKey() })
      } else await api.updateMany('ld_list_items', ids, { status: v, done_at: null })
      toast(`${n}冊を「${STATUS_L[v]}」にしました`)
    } finally { setBusy(false); onDone() }
  }
  const allShown = shown.length > 0 && shown.every(b => ids.includes(b.id))
  return html`<div class="card bk-bulk">
    <b>${n ? `${n}冊を選択中` : '本を押して選んでください'}</b>
    <button class="link small" onClick=${() => setSel(p => (allShown ? new Set([...p].filter(id => !shown.some(b => b.id === id))) : new Set([...p, ...shown.map(b => b.id)])))}>${allShown ? '表示中の選択を外す' : `表示中の ${shown.length}冊を選ぶ`}</button>
    ${list.length > shown.length && html`<button class="link small" onClick=${() => setSel(new Set(list.map(b => b.id)))}>条件に合う ${list.length}冊をすべて選ぶ</button>`}
    <span class="bk-bulk-sep"></span>
    <input list="bk-bulk-genres" placeholder="ジャンル（選ぶか入力）" value=${g} onInput=${e => setG(e.target.value)} />
    <datalist id="bk-bulk-genres">${cats.map(c => html`<option value=${c} />`)}</datalist>
    <button class="btn small" disabled=${none || !g.trim()} onClick=${() => run({ category: g.trim() }, `${n}冊を「${g.trim()}」に移しました`)}>このジャンルへ移す</button>
    <button class="btn small ghost" disabled=${none} onClick=${() => run({ category: '' }, `${n}冊を未分類に戻しました`)}>未分類に戻す</button>
    <select disabled=${none} onChange=${e => { const v = e.target.value; e.target.value = ''; if (v) setStatus(v) }}>
      <option value="">状態を変える…</option>${Object.entries(STATUS_L).map(([k, l]) => html`<option value=${k}>${l}</option>`)}
    </select>
    <span style="flex:1"></span>
    <button class="btn small danger ghost" disabled=${none} onClick=${async () => { if (!confirm(`${n}冊を本棚から外します（元に戻せません）。`)) return; setBusy(true); try { await api.removeMany('ld_list_items', ids); toast(`${n}冊を外しました`) } finally { setBusy(false); onDone() } }}>本棚から外す</button>
    ${n > 0 && html`<button class="link small" onClick=${onDone}>選択を解除</button>`}
    <button class="btn small ghost" onClick=${onClose}>終わる</button>
  </div>`
}

// Amazon の購入履歴（データのリクエストで届く Your Orders の CSV）から本を取り込む
function ImportModal({ books, onClose }) {
  const [items, setItems] = useState(null)
  const [names, setNames] = useState([])
  const [status, setStatus] = useState('unread') // 買った本は、まず「未読」に
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null)
  const pick = async e => {
    const fs = [...e.target.files]
    const files = await Promise.all(fs.map(async f => ({ name: f.name, text: await f.text() })))
    const json = files.filter(f => /\.json$/i.test(f.name)).flatMap(f => { try { return JSON.parse(f.text) } catch { return [] } })
    setNames(fs.map(f => f.name)); setItems([...itemsFromAmazon(files.filter(f => /\.csv$/i.test(f.name))), ...json]); setResult(null)
  }
  const plan = useMemo(() => items && planImport(items, books), [items])
  const n = (xs, f) => xs.filter(x => x.f === f).length
  const go = async () => {
    setBusy('入れています…')
    try { setResult(await importItems(items, { status, tag: 'amazon-' + todayKey(), onStep: (d, all) => setBusy(`入れています… ${d} / ${all}冊`) })) } finally { setBusy('') }
  }
  return html`<${Modal} title="購入履歴から本を取り込む" onClose=${onClose} wide footer=${html`
    <span style="flex:1"></span>
    <button class="btn ghost" onClick=${onClose}>${result ? '閉じる' : 'キャンセル'}</button>
    ${!result && html`<button class="btn" disabled=${!plan?.fresh.length || !!busy} onClick=${go}>${busy || `${plan?.fresh.length || 0}冊を本棚に入れる`}</button>`}`}>
    <div class="form">
      <p class="field full small">Amazon の「データのリクエスト」で届く <b>Your Orders</b> の中の <b>Order History.csv</b>（紙の本）と <b>Digital Content Orders.csv</b>（Kindle）、あれば <b>Digital Returns.csv</b> を選んでください（まとめて選べます）。本だけを取り出し、すでに本棚にある本は入れません。住所などほかの項目は読みません。</p>
      <div class="field full"><input type="file" multiple accept=".csv,.json" onChange=${pick} /></div>
      ${plan && html`<div class="field full bk-plan">
        <p><b>${items.length}冊</b>（紙 ${n(items, 'paper')}・電子 ${n(items, 'ebook')}）が見つかりました。うち <b>${plan.fresh.length}冊</b>を入れます（すでに本棚にある ${plan.dup.length}冊は入れません）。</p>
        <p class="muted small">読んだファイル：${names.join('、')}</p>
        <label class="bk-sort">入れるときの状態
          <select value=${status} onChange=${e => setStatus(e.target.value)}>${Object.entries(STATUS_L).map(([k, l]) => html`<option value=${k} selected=${k === status}>${l}</option>`)}</select>
        </label>
        <p class="muted small">ジャンルは書名と Cコードから推定して付けます（推定できない本は未分類）。著者は紙の本だけ openBD から補います。</p>
      </div>`}
      ${result && html`<p class="field full"><b>${result.added}冊</b>を本棚に入れました${result.failed ? `（${result.failed}冊は保存に失敗しました）` : ''}。</p>`}
    </div>
  <//>`
}

// ---- Studyplus の書籍（つなぎ 1）：教材コード ASIN… ＝ ISBN-10 で本棚の本とつなぐ ----
const md = k => (k ? `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}` : '')
const ymd = k => (k ? `${k.slice(0, 4)}/${md(k)}` : '')
const spText = m => `${hours(m.minutes)}${m.pages ? `・${Math.round(m.pages).toLocaleString()}ページ` : ''}・${m.days}日・${ymd(m.first_date)}〜${m.first_date === m.last_date ? '' : ymd(m.last_date)}`
function SpLine({ m }) {
  if (!m) return null
  return html`<small class="muted bk-sp" title="Studyplus の記録">📊 ${spText(m)}${m.book?.status === 'doing' && !m.reading ? '・記録が止まっています' : ''}</small>`
}
// 本棚に入れる：表紙・著者は openBD から。読了は Studyplus の最後の記録の日を読み終えた日にする
async function addSpBooks(ms, status) {
  const meta = await openbdMeta(ms.map(m => m.isbn13).filter(Boolean))
  await api.addMany('ld_list_items', ms.map(m => {
    const x = meta.get(m.isbn13) || {}
    return { list: 'book', title: String(m.material_title || '').normalize('NFKC'), subtitle: x.author || '', category: '', status, priority: 2, done_at: status === 'done' ? m.last_date : null, note: '', data: { isbn: m.isbn13, thumb: x.thumb || '', sp: m.material_key } }
  }))
}
function SpShelf({ list, error }) {
  const [open, setOpen] = useLocal('lib.spOpen', true)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState('')
  if (error) return html`<p class="neg small">Studyplus の記録を読めませんでした：${error}</p>`
  if (!list?.length) return null
  const reading = list.filter(m => m.reading && !m.book)
  // 記録が止まった本：本棚にない本と、本棚では「読書中」のままの本（読了の候補。決めるのは自分）
  const stopped = list.filter(m => !m.reading && (!m.book || m.book.status === 'doing'))
  const inShelf = list.filter(m => m.book).length
  const run = async (key, f) => { setBusy(key); try { await f() } finally { setBusy('') } }
  const finish = m => (m.book ? api.update('ld_list_items', m.book.id, { status: 'done', done_at: m.last_date }) : run(m.material_key, () => addSpBooks([m], 'done')))
  const row = (m, act) => html`<li class="sp-bk">
    <div class="cover xs"><${Cover} srcs=${coverUrls(m.isbn13)} title=${m.material_title} key=${m.isbn13} /></div>
    <div class="sp-bk-b"><b>${String(m.material_title).normalize('NFKC')}</b><small class="muted">${spText(m)}（${m.idle === 0 ? '今日' : `${m.idle}日前`}）${m.book ? '・本棚では読書中' : ''}</small></div>
    <div class="sp-bk-a">${act}</div></li>`
  const shown = more ? stopped : stopped.slice(0, 6)
  const newStopped = stopped.filter(m => !m.book)
  return html`<${Card} title="Studyplus の本" sub=${`Studyplus に記録した書籍 ${list.length}冊（本棚に入っているのは ${inShelf}冊）。本棚に入れると、本のカードに読書時間・ページ・読んだ期間が出ます`}
    right=${html`<button class="btn small ghost" onClick=${() => setOpen(!open)}>${open ? 'たたむ' : 'ひらく'}</button>`}>
    ${open && html`
      ${reading.length > 0 && html`<h4 class="sub-h">読書中（最後の記録から${READING_DAYS}日以内）</h4>
        <ul class="sp-bks">${reading.map(m => row(m, html`<button class="btn small soft" disabled=${!!busy} onClick=${() => run(m.material_key, () => addSpBooks([m], 'doing'))}>${busy === m.material_key ? '…' : '本棚に入れる'}</button>`))}</ul>`}
      ${stopped.length > 0 && html`<h4 class="sub-h">記録が止まった本（読了の候補）${stopped.length}冊</h4>
        <p class="hint">最後の記録から${READING_DAYS}日以上たった本です。読み終えたものは「読了」にしてください（読み終えた日は最後の記録の日）。</p>
        <ul class="sp-bks">${shown.map(m => row(m, html`<button class="btn small soft" disabled=${!!busy} onClick=${() => finish(m)}>${busy === m.material_key ? '…' : '読了にする'}</button>`))}</ul>
        <div class="row-end">
          ${stopped.length > 6 && html`<button class="link small" onClick=${() => setMore(!more)}>${more ? '少なく表示' : `ほか ${stopped.length - 6}冊も見る`}</button>`}
          <span style="flex:1"></span>
          ${newStopped.length > 1 && html`<button class="btn small ghost" disabled=${!!busy} onClick=${() => { if (confirm(`本棚にない ${newStopped.length}冊を「読了」で本棚に入れます。読み終えた日は、それぞれ Studyplus の最後の記録の日にします。`)) run('all', () => addSpBooks(newStopped, 'done')) }}>${busy === 'all' ? '入れています…' : `本棚にない${newStopped.length}冊をまとめて読了で入れる`}</button>`}
        </div>`}
      ${!reading.length && !stopped.length && html`<p class="muted small">Studyplus の本は、すべて本棚に入っています。</p>`}`}
  <//>`
}
// ---- LifeLog の「📕本棚」の列（つなぎ 2）：書名で本棚の本と照らし、まだない本は候補に ----
function LifelogShelf({ s, books, onAdd }) {
  const ll = useLifelog()
  const skip = new Set(s.profile.settings?.linkSkip || [])
  const todo = llColumn(ll, 'books').filter(i => !skip.has('ll:' + i.id) && !bookOfLifelog(i, books))
  if (!todo.length) return null
  return html`<${Card} title="LifeLog の本棚から" sub="LifeLog のタスクボード「📕本棚」にあって、まだこの本棚にない本です（LifeLog 側は変えません）">
    <ul class="sp-bks">${todo.map(i => html`<li class="sp-bk">
      <div class="sp-bk-b"><b>${cleanTitle(i.content)}</b><small class="muted">LifeLog に ${fmtDate(i.created_at.slice(0, 10))} 追加${i.done ? '・完了' : ''}</small></div>
      <div class="sp-bk-a">
        <button class="btn small soft" onClick=${() => onAdd({ title: cleanTitle(i.content), status: i.done ? 'done' : 'todo', priority: 2, data: { lifelog: i.id } })}>本棚に入れる</button>
        <button class="link small" onClick=${() => api.setting('linkSkip', [...skip, 'll:' + i.id])}>入れない</button>
      </div></li>`)}</ul>
  <//>`
}

// ---- 並べ替え ----
const coll = new Intl.Collator('ja') // 数千冊を並べても速いように、比較の準備は1回だけ
const cmpStr = (a, b) => coll.compare(a || '', b || '')
// 未読＝買ってまだ読んでいない本（購入履歴から入れた本など）。読みたい＝これから読もうと決めた本
const STATUS_L = { doing: '読書中', todo: '読みたい', unread: '未読', done: '読了', dropped: '中断' }
// [キー, 表示名, 比較(a, b, 向き 1/-1), 既定で降順か]　空の値はいつも後ろに回す
const last = (x, y, f) => (!x && !y ? 0 : !x ? 1 : !y ? -1 : f())
const BOOK_SORTS = [
  ['auto', 'おすすめ（優先度・読了日）', () => 0],
  ['added', '追加した日', (a, b, d) => d * cmpStr(a.created_at, b.created_at), true],
  ['title', 'タイトル', (a, b, d) => d * cmpStr(a.title, b.title)],
  ['author', '著者', (a, b, d) => last(a.subtitle, b.subtitle, () => d * cmpStr(a.subtitle, b.subtitle))],
  ['category', 'ジャンル', (a, b, d) => last(a.category, b.category, () => d * cmpStr(a.category, b.category))],
  ['done', '読了日', (a, b, d) => last(a.done_at, b.done_at, () => d * cmpStr(a.done_at, b.done_at)), true],
  ['bought', '買った日', (a, b, d) => last(a.data?.bought_at, b.data?.bought_at, () => d * cmpStr(a.data.bought_at, b.data.bought_at)), true],
  ['rating', '評価', (a, b, d) => last(a.rating, b.rating, () => d * (a.rating - b.rating)), true],
  ['priority', '優先度', (a, b, d) => d * (a.priority - b.priority)],
]
// 並べ替えごとの区切り（見出し）。日付は年、名前は頭の文字（あ行・A…）、ジャンル・評価・優先度はその値
const yearOf = v => (v ? `${String(v).slice(0, 4)}年` : '日付なし')
const KANA_ROWS = [[0x3041, 'あ'], [0x304B, 'か'], [0x3055, 'さ'], [0x305F, 'た'], [0x306A, 'な'], [0x306F, 'は'], [0x307E, 'ま'], [0x3083, 'や'], [0x3089, 'ら'], [0x308E, 'わ'], [0x3094, 'あ'], [0x3095, 'か'], [0x3097, '']] // ゔ（ヴ）は う と並ぶ
const headOf = s => {
  const c = String(s || '').normalize('NFKC').trim()[0]
  if (!c) return 'なし'
  if (/[0-9]/.test(c)) return '0–9'
  if (/[a-z]/i.test(c)) return c.toUpperCase()
  let n = c.charCodeAt(0)
  if (n >= 0x30A1 && n <= 0x30F6) n -= 0x60 // カタカナはひらがなと同じ行に
  const r = KANA_ROWS.findIndex(([x], i) => n >= x && n < KANA_ROWS[i + 1]?.[0])
  if (r >= 0) return `${KANA_ROWS[r][1]}行`
  return /\p{Script=Han}/u.test(c) ? '漢字' : '記号・その他'
}
const BOOK_GROUPS = {
  added: b => yearOf(b.created_at),
  done: b => yearOf(b.done_at),
  bought: b => yearOf(b.data?.bought_at),
  title: b => headOf(b.title),
  author: b => headOf(b.subtitle),
  category: b => b.category || '未分類',
  rating: b => (b.rating ? '★'.repeat(b.rating) : '評価なし'),
  priority: b => `優先度 ${({ 1: '高', 2: '中', 3: '低' })[b.priority] || '—'}`,
}
// 並んだ順に、同じ見出しが続く所をひとまとまりにする（start は list の中の位置）
const sectionsOf = (list, f) => {
  const out = []
  list.forEach((b, i) => { const k = f(b); if (!out.length || out[out.length - 1].label !== k) out.push({ label: k, start: i, n: 0 }); out[out.length - 1].n++ })
  return out
}

// ---- 書誌検索・表紙・Amazon リンク ----
// 検索は国立国会図書館サーチ（キー不要・日本語の本に強い）を主に、見つからなければ Google Books。
// 表紙は openBD（ISBN から）→ Google Books の画像。Amazon は ISBN-10 の商品ページ、なければ書名検索。
// openBD（版元提供、新しめの本）→ Google Books（ISBN 指定の表紙）の順に試す
// Amazon の商品画像（ASIN か ISBN-10 で引ける。Kindle 本も ASIN で出る）。画像がない商品は 1×1 の透明 GIF が返る
const amazonImg = a => `https://m.media-amazon.com/images/P/${a}.09.MZZZZZZZ.jpg`
export const coverUrls = (isbn, asin) => {
  const i = toIsbn13(isbn), a = asin || toIsbn10(isbn)
  return [i && `https://cover.openbd.jp/${i}.jpg`, a && amazonImg(a), i && `https://books.google.com/books/content?vid=ISBN${i}&printsec=frontcover&img=1&zoom=1`].filter(Boolean)
}
export const bookCovers = b => [b.data?.thumb, ...coverUrls(b.data?.isbn, b.data?.asin)].filter(Boolean)
export function amazonUrl(b) {
  const a = b.data?.asin || toIsbn10(b.data?.isbn)
  if (a) return `https://www.amazon.co.jp/dp/${a}`
  const i = b.data?.format === 'ebook' ? 'digital-text' : 'stripbooks'
  return `https://www.amazon.co.jp/s?i=${i}&k=${encodeURIComponent([b.title, (b.subtitle || '').split(/[ ,、;]/)[0]].filter(Boolean).join(' '))}`
}
const bookLink = b => b.data?.amazon || amazonUrl(b)

// 候補の画像を順に試し、全部読めなければ（表紙なし）頭文字にする。1×1 の「画像なし」も次へ
function Cover({ srcs, title }) {
  const [i, setI] = useState(0)
  const src = (srcs || [])[i]
  return src ? html`<img src=${src} alt="" loading="lazy" referrerpolicy="no-referrer" onError=${() => setI(i + 1)} onLoad=${e => { if (e.currentTarget.naturalWidth <= 1) setI(i + 1) }} />` : html`<span>${(title || '').slice(0, 1)}</span>`
}

async function searchNdl(q) {
  const isbn = isbnDigits(q)
  const param = isbn.length === 10 || isbn.length === 13 ? `isbn=${isbn}` : `title=${encodeURIComponent(q)}`
  // dpid=iss-ndl-opac：国会図書館の所蔵目録だけを引く（横断検索より速い。それでも混雑時は数十秒かかる）
  const txt = await fetch(`https://ndlsearch.ndl.go.jp/api/opensearch?${param}&cnt=20&dpid=iss-ndl-opac`, { signal: AbortSignal.timeout(45000) }).then(r => { if (!r.ok) throw new Error(r.status); return r.text() })
  const doc = new DOMParser().parseFromString(txt, 'application/xml')
  const out = [], seen = new Set()
  for (const it of doc.getElementsByTagName('item')) {
    const one = n => it.getElementsByTagName(n)[0]?.textContent?.trim() || ''
    const all = n => [...it.getElementsByTagName(n)]
    const isbnEl = all('dc:identifier').find(e => /ISBN/.test(e.getAttribute('xsi:type') || ''))
    const i13 = toIsbn13(isbnEl?.textContent)
    const title = (one('dc:title') || one('title')).replace(/\s*:\s*/, '　')
    const year = (one('dc:date') || '').slice(0, 4)
    const key = i13 || title + year
    if (!title || seen.has(key)) continue
    seen.add(key)
    const resp = (one('description').match(/責任表示：([^<]+)/) || [])[1]
    const author = resp || all('dc:creator').map(e => e.textContent.split(',').slice(0, 2).map(x => x.trim()).filter(x => !/^\d/.test(x)).join(/[ぁ-んァ-ン一-龥]/.test(e.textContent) ? '' : ' ')).join('、')
    out.push({ title, author: author.replace(/\s*[,;]\s*/g, '、').trim(), year, publisher: one('dc:publisher'), isbn: i13, thumb: '' })
  }
  return out.sort((a, b) => !!b.isbn - !!a.isbn).slice(0, 10)
}
// ISBN なら openBD（速い・版元の書誌）
async function searchOpenbd(q) {
  const i = toIsbn13(q)
  if (!i) return []
  const r = await fetch(`https://api.openbd.jp/v1/get?isbn=${i}`, { signal: AbortSignal.timeout(15000) }).then(r => r.json())
  return (r || []).filter(Boolean).map(x => ({ title: x.summary.title.replace(/\s*:\s*/, '　'), author: who(x.summary.author || ''),year: (x.summary.pubdate || '').slice(0, 4), publisher: x.summary.publisher || '', isbn: i, thumb: x.summary.cover || '' }))
}
async function searchGoogle(q) {
  const r = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(toIsbn13(q) ? 'isbn:' + toIsbn13(q) : q)}&maxResults=8&printType=books`, { signal: AbortSignal.timeout(15000) }).then(r => r.json())
  return (r.items || []).map(x => {
    const v = x.volumeInfo, ids = v.industryIdentifiers || []
    const isbn = toIsbn13((ids.find(i => i.type === 'ISBN_13') || ids.find(i => i.type === 'ISBN_10'))?.identifier)
    return { title: v.title + (v.subtitle ? '　' + v.subtitle : ''), author: (v.authors || []).join('、'), year: (v.publishedDate || '').slice(0, 4), publisher: v.publisher || '', isbn, thumb: (v.imageLinks?.thumbnail || '').replace('http://', 'https://') }
  })
}

function BookModal({ value, cats = [], onClose }) {
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const isNew = !value.id
  const d = value.data || {}
  const init = { ...value, _isbn: d.isbn || '', _thumb: d.thumb || '', _amazon: d.amazon || '', _format: d.format || '', _store: d.store || '', _bought: d.bought_at || '' }
  const search = async q => {
    q = (q || '').trim()
    if (!q) return
    setBusy(true); setRes(null); setErr('')
    // いくつかの検索先に同時に問い合わせ、最初に結果を返したものを出す
    const ps = (toIsbn13(q) ? [searchOpenbd, searchNdl, searchGoogle] : [searchNdl, searchGoogle]).map(f => f(q))
    const list = await new Promise(done => {
      let left = ps.length, sent = false
      ps.forEach(p => p.then(l => { if (!sent && l.length) { sent = true; done(l) } }, () => { }).finally(() => { if (--left === 0 && !sent) done([]) }))
    })
    const failed = !list.length && (await Promise.allSettled(ps)).every(r => r.status === 'rejected')
    if (failed) setErr('検索先が応答しませんでした（混雑しています。時間をおいて再度お試しください）')
    setRes(list); setBusy(false)
  }
  const pick = (r, set) => {
    set('title', r.title); set('subtitle', r.author); set('_isbn', r.isbn || ''); set('_thumb', r.thumb || ''); setErr(''); setRes(null)
  }
  const finder = (_, __, v, set) => html`<div class="bk-find">
      <button type="button" class="btn small ghost" onClick=${() => search(v.title)} disabled=${!v.title || busy}>${busy ? '検索中…（混雑時は30秒ほどかかります）' : '🔎 タイトル・ISBN で書誌を検索'}</button>
      <small class="muted">国立国会図書館・openBD・Google Books</small>
    </div>
    ${err && html`<p class="err small">${err}</p>`}
    ${res && (res.length ? html`<ul class="bk-search">${res.map(r => html`<li onClick=${() => pick(r, set)}><${Cover} srcs=${[r.thumb, ...coverUrls(r.isbn)].filter(Boolean)} title=${r.title} key=${r.isbn || r.title} /><div><b>${r.title}</b><small class="muted">${r.author}${r.publisher && `・${r.publisher}`} ${r.year}</small></div></li>`)}</ul>` : html`<p class="muted small">見つかりませんでした。言葉を短くするか、ISBN で探してください。</p>`)}`
  const preview = (_, __, v) => {
    const b = { title: v.title, subtitle: v.subtitle, data: { isbn: v._isbn, asin: d.asin, format: v._format, thumb: (v._thumb || '').trim() } }
    const srcs = bookCovers(b)
    const link = v._amazon || (v.title ? amazonUrl(b) : '')
    return html`<div class="bk-prev"><div class="cover"><${Cover} srcs=${srcs} title=${v.title} key=${srcs.join()} /></div>
      <div class="bk-prev-t">${!srcs.length && html`<small class="muted">ISBN か表紙画像の URL を入れると表紙が出ます</small>`}
      ${link && html`<a class="btn small soft" href=${link} target="_blank" rel="noopener noreferrer">Amazon で見る ↗</a>`}</div></div>`
  }
  const fields = [
    { key: 'title', label: 'タイトル', full: true },
    { label: '', type: 'custom', full: true, render: finder },
    { key: 'subtitle', label: '著者' }, { key: 'category', label: 'ジャンル', placeholder: '一覧から選ぶか、自由に入力', list: [...new Set([...cats, ...GENRES])] },
    { key: '_format', label: '形態', type: 'select', options: [['', '—'], ['paper', '紙の本'], ['ebook', '電子書籍'], ['audio', 'オーディオブック']] },
    { key: '_store', label: '買った店', placeholder: '例：Amazon・Kindle・楽天ブックス', list: ['Amazon', 'Kindle', '楽天ブックス', '楽天Kobo', '書店', '図書館'] },
    { key: '_bought', label: '買った日', type: 'date' },
    { key: 'status', label: '状態', type: 'select', options: [['doing', '読書中'], ['todo', '読みたい'], ['unread', '未読'], ['done', '読了'], ['dropped', '中断']] },
    { key: 'priority', label: '優先度', type: 'select', numeric: true, options: [[1, '高'], [2, '中'], [3, '低']] },
    { key: 'done_at', label: '読み終えた日', type: 'date', show: x => x.status === 'done' }, { key: 'rating', label: '評価', type: 'stars', show: x => x.status === 'done' },
    { key: 'note', label: '学び・ひとこと', type: 'textarea', full: true, placeholder: '一番の学び／明日から変えること' },
    { label: '表紙・Amazon', type: 'custom', full: true, render: preview },
    { key: '_isbn', label: 'ISBN', placeholder: '978-4-…（表紙と Amazon リンクに使います）' },
    { key: '_thumb', label: '表紙画像の URL（任意）', placeholder: '空欄なら ISBN から自動で探します' },
    { key: '_amazon', label: 'Amazon のリンク（任意）', full: true, placeholder: '空欄なら ISBN（なければ書名）から自動' },
  ]
  return html`<${FormModal} title=${isNew ? '本を追加' : '本を編集'} value=${init} fields=${fields} onClose=${onClose}
    onSave=${(row, all) => {
      const { _isbn, _thumb, _amazon, _format, _store, _bought, ...rest } = row
      const isbn = toIsbn13(_isbn) || isbnDigits(_isbn)
      const data = { ...d, isbn, thumb: (_thumb || '').trim(), amazon: (_amazon || '').trim(), format: _format || '', store: (_store || '').trim(), bought_at: _bought || '' }
      const r = { ...rest, list: 'book', data }
      if (r.status === 'done' && !r.done_at) r.done_at = todayKey(); if (r.status !== 'done') { r.done_at = null }
      isNew ? api.add('ld_list_items', r) : api.update('ld_list_items', value.id, r)
    }}
    onDelete=${!isNew ? () => api.remove('ld_list_items', value.id) : null} />`
}

// ---- LifeLog の「心構え・名言」の列（つなぎ 3）：読むだけ。残したいものは、ここの心得・名言にも保存できる ----
function LifelogWords({ s, kind }) {
  const ll = useLifelog()
  const saved = new Set(s.ld_quotes.map(q => q.text.trim()))
  const items = llColumn(ll, 'words').filter(i => !saved.has(i.content.trim()))
  if (!items.length) return null
  const label = kind === 'principle' ? '心得' : '名言'
  return html`<${Card} title="LifeLog の「心構え・名言」" sub=${`LifeLog のタスクボードにある言葉です（LifeLog 側は変えません）。「${label}に保存」で、ここにも残せます`}>
    <ul class="sp-bks">${items.map(i => html`<li class="sp-bk"><div class="sp-bk-b"><b>${i.content}</b><small class="muted">LifeLog に ${fmtDate(i.created_at.slice(0, 10))} 追加</small></div>
      <div class="sp-bk-a"><button class="btn small soft" onClick=${() => api.add('ld_quotes', { kind, text: i.content.trim(), author: '', source: 'LifeLog', category: '', pinned: false, note: '' })}>${label}に保存</button></div></li>`)}</ul>
  <//>`
}

export function Principles({ s }) {
  const [edit, setEdit] = useState(null)
  const ps = s.ld_quotes.filter(q => q.kind === 'principle')
  const groups = groupBy(ps, p => p.category || 'その他')
  return html`
    <div class="toolbar"><span class="muted small">経験から得た自分のルール・教訓。ホームに毎日ひとつ表示されます（📌はよく表示）</span></div>
    <${QuickAdd} placeholder="例：迷ったら、10年後の自分が誇れるほうを選ぶ" onAdd=${text => api.add('ld_quotes', { kind: 'principle', text, author: '', source: '', category: '', pinned: false, note: '' })} button="心得を追加" />
    <${LifelogWords} s=${s} kind="principle" />
    ${!ps.length ? html`<${Empty} icon="🧭" text="仕事・家族・お金・健康・生き方について、自分が大切にしているルールを書いてみましょう。" />` : html`
    <div class="grid g-2" style="margin-top:14px">${Object.entries(groups).map(([c, xs]) => html`<${Card} title=${c}>
      <ul class="pr-list">${xs.map(p => html`<li>
        <button class=${cls('pin', p.pinned && 'on')} onClick=${() => api.update('ld_quotes', p.id, { pinned: !p.pinned })} title="ホームでよく表示する">📌</button>
        <div onClick=${() => setEdit(p)}><p>${p.text}</p>${p.note && html`<small class="muted">${p.note}</small>`}</div>
      </li>`)}</ul>
    <//>`)}</div>`}
    ${edit && html`<${FormModal} title="心得を編集" value=${edit} onClose=${() => setEdit(null)}
      fields=${[{ key: 'text', label: '心得', type: 'textarea', full: true }, { key: 'category', label: '分類', placeholder: '例：仕事・家族・お金・健康・生き方' }, { key: 'pinned', label: 'ホーム', type: 'check', text: 'よく表示する' }, { key: 'note', label: 'きっかけ・背景', type: 'textarea', full: true }]}
      onSave=${row => api.update('ld_quotes', edit.id, row)} onDelete=${() => api.remove('ld_quotes', edit.id)} />`}`
}

export function Quotes({ s }) {
  const [view, setView] = useLocal('lib.qview', 'mine')
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState(null)
  const mine = s.ld_quotes.filter(x => x.kind === 'quote')
  const savedTexts = new Set(mine.map(m => m.text))
  const today = quoteOfDay()
  const pool = (view === 'mine' ? mine : QUOTES).filter(x => (cat === 'all' || (view === 'mine' ? x.category === cat : x.category === cat)) && (!q || (x.text + x.author).includes(q)))
  const save = x => api.add('ld_quotes', { kind: 'quote', text: x.text, author: x.author, source: x.source || '', category: QUOTE_CATS[x.category] || '', pinned: false, note: '' })
  const cats = view === 'mine' ? [...new Set(mine.map(m => m.category).filter(Boolean))].map(c => [c, c]) : Object.entries(QUOTE_CATS)
  return html`
    <div class="toolbar">
      <${Tabs} small tabs=${[['mine', `保存した言葉 ${mine.length}`], ['all', `名言コレクション ${QUOTES.length}`]]} value=${view} onChange=${v => { setView(v); setCat('all') }} />
      <div class="search"><input placeholder="言葉・人物で探す" value=${q} onInput=${e => setQ(e.target.value)} /></div>
      <span style="flex:1"></span>
      <button class="btn" onClick=${() => setEdit({ kind: 'quote' })}><${Icon} name="plus" size="15" /> 言葉を追加</button>
    </div>
    <div class="chips">${[['all', 'すべて'], ...cats].map(([k, l]) => html`<button class=${cls('chip', cat === k && 'on')} onClick=${() => setCat(k)}>${l}</button>`)}</div>
    ${view === 'mine' && html`<${LifelogWords} s=${s} kind="quote" />`}
    ${view === 'mine' && !mine.length && html`<${Empty} icon="💬" text="心に響いた言葉を保存しましょう。ホームの「今日の言葉」や名言コレクションから♡で保存できます。" />`}
    <div class="quotes">${pool.map(x => html`<div class=${cls('card qcard', x.id === today.id && 'today')}>
      <p>${x.text}</p><footer>— ${x.author}${x.source && html`<span class="muted">　${x.source}</span>`}</footer>
      <div class="q-a">${x.id === today.id && html`<${Pill}>今日の言葉<//>`}<span style="flex:1"></span>
        ${x.builtin ? html`<button class=${cls('icon-btn', savedTexts.has(x.text) && 'on')} onClick=${() => !savedTexts.has(x.text) && save(x)} title=${savedTexts.has(x.text) ? '保存済み' : '保存'}><${Icon} name="heart" size="16" /></button>`
          : html`<button class="icon-btn" onClick=${() => setEdit(x)} aria-label="編集"><${Icon} name="edit" size="16" /></button>`}</div>
    </div>`)}</div>
    ${edit && html`<${FormModal} title=${edit.id ? '言葉を編集' : '言葉を追加'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[{ key: 'text', label: '言葉', type: 'textarea', full: true }, { key: 'author', label: '人物' }, { key: 'source', label: '出典（本・映画など）' }, { key: 'category', label: '分類' }, { key: 'note', label: 'なぜ響いたか', type: 'textarea', full: true }]}
      onSave=${row => (edit.id ? api.update('ld_quotes', edit.id, row) : api.add('ld_quotes', { ...row, kind: 'quote', pinned: false }))}
      onDelete=${edit.id ? () => api.remove('ld_quotes', edit.id) : null} />`}`
}
