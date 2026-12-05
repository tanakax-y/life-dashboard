// 本・心得・名言：読みたい本／読書記録、自分の心得、名言集
import { html, useState, useMemo, todayKey, fmtDate, cls, groupBy, hours } from '../lib.js'
import { useStore, api, useLifelog } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, Stars, useLocal, go, QuickAdd, InlineText } from '../ui.js'
import { Icon } from '../icons.js'
import { Columns, Meter } from '../charts.js'
import { QUOTES, QUOTE_CATS, quoteOfDay } from '../quotes.js'
import { useSpMaterials } from '../studyplus.js'
import { isbnDigits, toIsbn13, toIsbn10, spBooks, spOfBook, READING_DAYS, llColumn, bookOfLifelog, cleanTitle } from '../links.js'

export function Library({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('lib.tab', 'book')
  const t = sub || tab
  return html`<div class="page">
    <${PageHead} title="本・心得・名言" sub="読んだもの・学んだこと・大切にしている言葉を、自分の書棚に" />
    <${Tabs} tabs=${[['book', '本'], ['principle', '心得'], ['quote', '名言集']]} value=${t} onChange=${k => { setTab(k); if (sub) go('library') }} />
    ${t === 'book' && html`<${Books} s=${s} />`}
    ${t === 'principle' && html`<${Principles} s=${s} />`}
    ${t === 'quote' && html`<${Quotes} s=${s} />`}
  </div>`
}

function Books({ s }) {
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
  const [q, setQ] = useState('')
  const sorter = BOOK_SORTS.find(x => x[0] === sortKey) || BOOK_SORTS[0]
  const list = books.filter(b => (st === 'all' || b.status === st) && (!q || (b.title + b.subtitle + b.category + b.note).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => sortKey === 'auto' ? (st === 'done' ? cmpStr(b.done_at, a.done_at) : a.priority - b.priority || a.position - b.position) : sorter[2](a, b, desc ? -1 : 1) || cmpStr(a.title, b.title))
  const counts = { todo: books.filter(b => b.status === 'todo').length, doing: books.filter(b => b.status === 'doing').length, done: books.filter(b => b.status === 'done').length }
  const setStatus = (b, status) => api.update('ld_list_items', b.id, { status, done_at: status === 'done' ? (b.done_at || todayKey()) : null })
  const actions = b => html`
    ${b.status === 'todo' && html`<button class="btn small soft" onClick=${() => setStatus(b, 'doing')}>読みはじめる</button>`}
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
      <${Tabs} small tabs=${[['doing', `読書中 ${counts.doing}`], ['todo', `読みたい ${counts.todo}`], ['done', `読了 ${counts.done}`], ['all', 'すべて']]} value=${st} onChange=${setSt} />
      <span style="flex:1"></span><button class="btn" onClick=${() => setEdit({ status: st === 'all' ? 'todo' : st, priority: 2 })}><${Icon} name="plus" size="15" /> 本を追加</button>
    </div>
    <div class="toolbar bk-tools">
      <div class="search"><input placeholder="書名・著者・ジャンルで絞り込み" value=${q} onInput=${e => setQ(e.target.value)} /></div>
      <label class="bk-sort">並べ替え
        <select value=${sortKey} onChange=${e => { const k = e.target.value; setSortKey(k); setDesc(!!(BOOK_SORTS.find(x => x[0] === k) || [])[3]) }}>${BOOK_SORTS.map(([k, l]) => html`<option value=${k} selected=${k === sortKey}>${l}</option>`)}</select>
        ${sortKey !== 'auto' && html`<button class="btn small ghost" onClick=${() => setDesc(!desc)} title="昇順・降順を切りかえ">${desc ? '↓ 降順' : '↑ 昇順'}</button>`}
      </label>
      <span style="flex:1"></span>
      <${Tabs} small tabs=${[['card', '▦ カード'], ['shelf', '▥ 本棚'], ['list', '☰ 一覧']]} value=${view} onChange=${setView} />
    </div>
    ${!list.length ? html`<${Empty} icon="📚" text=${q ? '条件に合う本はありません' : st === 'doing' ? '読書中の本はありません' : '本を追加しましょう。タイトルで検索すると、著者や表紙を自動で入れられます。'} />`
    : view === 'shelf' ? html`<div class="bk-shelf">${list.map(b => html`<div class="bk-sh" onClick=${() => setEdit(b)} title=${`${b.title}${b.subtitle ? '／' + b.subtitle : ''}`}>
        <div class="cover"><${Cover} srcs=${bookCovers(b)} title=${b.title} key=${bookCovers(b).join()} /></div>
        <b>${b.title}</b><small class="muted">${b.subtitle}</small>
        ${b.status === 'done' && b.rating ? html`<small class="bk-stars">${'★'.repeat(b.rating)}</small>` : ''}
      </div>`)}</div>`
    : view === 'list' ? html`<div class="card bk-table-wrap"><table class="bk-table">
        <thead><tr><th></th><th>タイトル</th><th>著者</th><th>ジャンル</th><th>状態</th><th>優先度</th><th>評価</th><th>読了日</th><th></th></tr></thead>
        <tbody>${list.map(b => html`<tr onClick=${() => setEdit(b)}>
          <td><div class="cover xs"><${Cover} srcs=${bookCovers(b)} title=${b.title} key=${bookCovers(b).join()} /></div></td>
          <td class="bk-t"><b>${b.title}</b></td><td class="muted">${b.subtitle}</td><td class="muted">${b.category}</td>
          <td>${STATUS_L[b.status] || ''}</td><td class="muted">${['', '高', '中', '低'][b.priority] || ''}</td>
          <td onClick=${e => e.stopPropagation()}>${b.status === 'done' && html`<${Stars} value=${b.rating} onChange=${r => api.update('ld_list_items', b.id, { rating: r })} />`}</td>
          <td class="muted nowrap">${b.done_at ? fmtDate(b.done_at) : ''}</td>
          <td class="nowrap" onClick=${e => e.stopPropagation()}>${actions(b)} ${amz(b)}</td>
        </tr>`)}</tbody></table></div>`
    : html`
    <div class="books">${list.map(b => html`<div class="card book" onClick=${() => setEdit(b)}>
      <div class="cover"><${Cover} srcs=${bookCovers(b)} title=${b.title} key=${bookCovers(b).join()} /></div>
      <div class="bk-b">
        <b>${b.title}</b><small class="muted">${b.subtitle}${b.category && `・${b.category}`}</small>
        ${b.status === 'done' && html`<div class="bk-r"><${Stars} value=${b.rating} onChange=${r => api.update('ld_list_items', b.id, { rating: r })} /><small class="muted">${b.done_at ? fmtDate(b.done_at) : ''}</small></div>`}
        ${b.note && html`<p class="small bk-n">${b.note}</p>`}
        <${SpLine} m=${spOfBook(b, spList)} />
        <div class="bk-a" onClick=${e => e.stopPropagation()}>
          ${actions(b)}
          ${b.priority === 1 && b.status === 'todo' && html`<${Pill}>優先<//>`}
          ${amz(b)}
        </div>
      </div>
    </div>`)}</div>`}
    ${edit && html`<${BookModal} value=${edit} onClose=${() => setEdit(null)} />`}`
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
const cmpStr = (a, b) => (a || '').localeCompare(b || '', 'ja')
const STATUS_L = { todo: '読みたい', doing: '読書中', done: '読了', dropped: '中断' }
// [キー, 表示名, 比較(a, b, 向き 1/-1), 既定で降順か]　空の値はいつも後ろに回す
const last = (x, y, f) => (!x && !y ? 0 : !x ? 1 : !y ? -1 : f())
const BOOK_SORTS = [
  ['auto', 'おすすめ（優先度・読了日）', () => 0],
  ['added', '追加した日', (a, b, d) => d * cmpStr(a.created_at, b.created_at), true],
  ['title', 'タイトル', (a, b, d) => d * cmpStr(a.title, b.title)],
  ['author', '著者', (a, b, d) => last(a.subtitle, b.subtitle, () => d * cmpStr(a.subtitle, b.subtitle))],
  ['category', 'ジャンル', (a, b, d) => last(a.category, b.category, () => d * cmpStr(a.category, b.category))],
  ['done', '読了日', (a, b, d) => last(a.done_at, b.done_at, () => d * cmpStr(a.done_at, b.done_at)), true],
  ['rating', '評価', (a, b, d) => last(a.rating, b.rating, () => d * (a.rating - b.rating)), true],
  ['priority', '優先度', (a, b, d) => d * (a.priority - b.priority)],
]

// ---- 書誌検索・表紙・Amazon リンク ----
// 検索は国立国会図書館サーチ（キー不要・日本語の本に強い）を主に、見つからなければ Google Books。
// 表紙は openBD（ISBN から）→ Google Books の画像。Amazon は ISBN-10 の商品ページ、なければ書名検索。
// openBD（版元提供、新しめの本）→ Google Books（ISBN 指定の表紙）の順に試す
export const coverUrls = isbn => { const i = toIsbn13(isbn); return i ? [`https://cover.openbd.jp/${i}.jpg`, `https://books.google.com/books/content?vid=ISBN${i}&printsec=frontcover&img=1&zoom=1`] : [] }
export const bookCovers = b => [b.data?.thumb, ...coverUrls(b.data?.isbn)].filter(Boolean)
export function amazonUrl(b) {
  const i10 = toIsbn10(b.data?.isbn)
  if (i10) return `https://www.amazon.co.jp/dp/${i10}`
  return `https://www.amazon.co.jp/s?i=stripbooks&k=${encodeURIComponent([b.title, (b.subtitle || '').split(/[ ,、;]/)[0]].filter(Boolean).join(' '))}`
}
const bookLink = b => b.data?.amazon || amazonUrl(b)

// 候補の画像を順に試し、全部読めなければ（表紙なし）頭文字にする
function Cover({ srcs, title }) {
  const [i, setI] = useState(0)
  const src = (srcs || [])[i]
  return src ? html`<img src=${src} alt="" loading="lazy" referrerpolicy="no-referrer" onError=${() => setI(i + 1)} />` : html`<span>${(title || '').slice(0, 1)}</span>`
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
// 古い本は openBD の著者が「Akerlof,GeorgeA,1940- ほか」の形なので、生年を落として読める形に
const who = a => /[ぁ-んァ-ン一-龥]{2}/.test(a.replace(/ほか/g, '')) ? a.replace(/／/g, ' ') : a.replace(/,\s*\d{4}-(\d{4})?/g, '').split(/\s+/).filter(Boolean).join('、').replace(/,/g, ' ')
// たくさんの ISBN の著者・表紙をまとめて openBD から（Studyplus の本を本棚に入れるとき）。読めなくても止めない
async function openbdMeta(isbns) {
  const out = new Map()
  for (let i = 0; i < isbns.length; i += 100) {
    const part = isbns.slice(i, i + 100)
    try {
      const r = await fetch(`https://api.openbd.jp/v1/get?isbn=${part.join(',')}`, { signal: AbortSignal.timeout(20000) }).then(r => r.json())
      ;(r || []).forEach((x, j) => { if (x?.summary) out.set(part[j], { author: who(x.summary.author || ''), thumb: x.summary.cover || '' }) })
    } catch (e) { console.warn('openBD', e) }
  }
  return out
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

function BookModal({ value, onClose }) {
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const isNew = !value.id
  const init = { ...value, _isbn: value.data?.isbn || '', _thumb: value.data?.thumb || '', _amazon: value.data?.amazon || '' }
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
    const b = { title: v.title, subtitle: v.subtitle, data: { isbn: v._isbn, thumb: (v._thumb || '').trim() } }
    const srcs = bookCovers(b)
    const link = v._amazon || (v.title ? amazonUrl(b) : '')
    return html`<div class="bk-prev"><div class="cover"><${Cover} srcs=${srcs} title=${v.title} key=${srcs.join()} /></div>
      <div class="bk-prev-t">${!srcs.length && html`<small class="muted">ISBN か表紙画像の URL を入れると表紙が出ます</small>`}
      ${link && html`<a class="btn small soft" href=${link} target="_blank" rel="noopener noreferrer">Amazon で見る ↗</a>`}</div></div>`
  }
  const fields = [
    { key: 'title', label: 'タイトル', full: true },
    { label: '', type: 'custom', full: true, render: finder },
    { key: 'subtitle', label: '著者' }, { key: 'category', label: 'ジャンル', placeholder: '例：お金・キャリア・教養' },
    { key: 'status', label: '状態', type: 'select', options: [['todo', '読みたい'], ['doing', '読書中'], ['done', '読了'], ['dropped', '中断']] },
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
      const { _isbn, _thumb, _amazon, ...rest } = row
      const isbn = toIsbn13(_isbn) || isbnDigits(_isbn)
      const data = { ...(value.data || {}), isbn, thumb: (_thumb || '').trim(), amazon: (_amazon || '').trim() }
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

function Principles({ s }) {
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

function Quotes({ s }) {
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
