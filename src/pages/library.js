// 本・心得・名言：読みたい本／読書記録、自分の心得、名言集
import { html, useState, useMemo, todayKey, fmtDate, cls, groupBy } from '../lib.js'
import { useStore, api } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, Stars, useLocal, go, QuickAdd, InlineText } from '../ui.js'
import { Icon } from '../icons.js'
import { Columns, Meter } from '../charts.js'
import { QUOTES, QUOTE_CATS, quoteOfDay } from '../quotes.js'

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
  const y = new Date().getFullYear()
  const readY = books.filter(b => b.status === 'done' && (b.done_at || '').startsWith(String(y)))
  const goal = Number(s.profile.settings?.bookGoal) || 24
  const months = Array.from({ length: 12 }, (_, m) => ({ x: m, label: `${m + 1}月`, value: readY.filter(b => Number(b.done_at.slice(5, 7)) === m + 1).length }))
  const list = books.filter(b => st === 'all' || b.status === st).sort((a, b) => (st === 'done' ? ((b.done_at || '') > (a.done_at || '') ? 1 : -1) : a.priority - b.priority || a.position - b.position))
  const counts = { todo: books.filter(b => b.status === 'todo').length, doing: books.filter(b => b.status === 'doing').length, done: books.filter(b => b.status === 'done').length }
  const setStatus = (b, status) => api.update('ld_list_items', b.id, { status, done_at: status === 'done' ? (b.done_at || todayKey()) : null })
  return html`
    <div class="grid g-3">
      <${Card} title=${`${y}年の読書`} class="center-card">
        <div class="big-n"><b>${readY.length}</b><span>/ ${goal}冊</span></div><${Meter} value=${readY.length} max=${goal} />
        <p class="muted small">目標冊数：<input class="mini-num" type="number" min="1" value=${goal} onChange=${e => api.setting('bookGoal', Number(e.target.value) || 24)} /> 冊</p>
      <//>
      <${Card} class="span2" title="月ごとの読了数"><${Columns} data=${months} height=${150} integer yFmt=${v => v} tipFmt=${d => html`<b>${d.label}</b><div>${d.value}冊</div>${readY.filter(b => Number(b.done_at.slice(5, 7)) === d.x + 1).map(b => html`<div class="muted">・${b.title}</div>`)}`} /><//>
    </div>
    <div class="toolbar">
      <${Tabs} small tabs=${[['doing', `読書中 ${counts.doing}`], ['todo', `読みたい ${counts.todo}`], ['done', `読了 ${counts.done}`], ['all', 'すべて']]} value=${st} onChange=${setSt} />
      <span style="flex:1"></span><button class="btn" onClick=${() => setEdit({ status: st === 'all' ? 'todo' : st, priority: 2 })}><${Icon} name="plus" size="15" /> 本を追加</button>
    </div>
    ${!list.length ? html`<${Empty} icon="📚" text=${st === 'doing' ? '読書中の本はありません' : '本を追加しましょう。タイトルで検索すると、著者や表紙を自動で入れられます。'} />` : html`
    <div class="books">${list.map(b => html`<div class="card book" onClick=${() => setEdit(b)}>
      <div class="cover">${b.data?.thumb ? html`<img src=${b.data.thumb} alt="" loading="lazy" />` : html`<span>${b.title.slice(0, 1)}</span>`}</div>
      <div class="bk-b">
        <b>${b.title}</b><small class="muted">${b.subtitle}${b.category && `・${b.category}`}</small>
        ${b.status === 'done' && html`<div class="bk-r"><${Stars} value=${b.rating} onChange=${r => api.update('ld_list_items', b.id, { rating: r })} /><small class="muted">${b.done_at ? fmtDate(b.done_at) : ''}</small></div>`}
        ${b.note && html`<p class="small bk-n">${b.note}</p>`}
        <div class="bk-a" onClick=${e => e.stopPropagation()}>
          ${b.status === 'todo' && html`<button class="btn small soft" onClick=${() => setStatus(b, 'doing')}>読みはじめる</button>`}
          ${b.status === 'doing' && html`<button class="btn small soft" onClick=${() => setStatus(b, 'done')}>読み終えた</button>`}
          ${b.priority === 1 && b.status === 'todo' && html`<${Pill}>優先<//>`}
        </div>
      </div>
    </div>`)}</div>`}
    ${edit && html`<${BookModal} value=${edit} onClose=${() => setEdit(null)} />`}`
}

function BookModal({ value, onClose }) {
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const isNew = !value.id
  const fields = [
    { key: 'title', label: 'タイトル', full: true }, { key: 'subtitle', label: '著者' }, { key: 'category', label: 'ジャンル', placeholder: '例：お金・キャリア・教養' },
    { key: 'status', label: '状態', type: 'select', options: [['todo', '読みたい'], ['doing', '読書中'], ['done', '読了'], ['dropped', '中断']] },
    { key: 'priority', label: '優先度', type: 'select', numeric: true, options: [[1, '高'], [2, '中'], [3, '低']] },
    { key: 'done_at', label: '読み終えた日', type: 'date', show: x => x.status === 'done' }, { key: 'rating', label: '評価', type: 'stars', show: x => x.status === 'done' },
    { key: 'note', label: '学び・ひとこと', type: 'textarea', full: true, placeholder: '一番の学び／明日から変えること' },
  ]
  const search = async (q, set) => {
    if (!q) return
    setBusy(true); setRes(null)
    try {
      const r = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=6&printType=books`).then(r => r.json())
      setRes((r.items || []).map(x => ({ title: x.volumeInfo.title + (x.volumeInfo.subtitle ? ' ' + x.volumeInfo.subtitle : ''), author: (x.volumeInfo.authors || []).join('、'), thumb: (x.volumeInfo.imageLinks?.thumbnail || '').replace('http://', 'https://'), year: (x.volumeInfo.publishedDate || '').slice(0, 4) })))
    } catch { setRes([]) }
    setBusy(false)
  }
  const extra = (v, set) => html`<div class="field full">
    <button type="button" class="btn small ghost" onClick=${() => search(v.title, set)} disabled=${!v.title || busy}>${busy ? '検索中…' : '🔎 タイトルで書誌を検索（Google Books）'}</button>
    ${res && (res.length ? html`<ul class="bk-search">${res.map(r => html`<li onClick=${() => { set('title', r.title); set('subtitle', r.author); set('data', { ...(v.data || {}), thumb: r.thumb }); setRes(null) }}>${r.thumb ? html`<img src=${r.thumb} alt="" />` : html`<span></span>`}<div><b>${r.title}</b><small class="muted">${r.author} ${r.year}</small></div></li>`)}</ul>` : html`<p class="muted small">見つかりませんでした</p>`)}
  </div>`
  return html`<${FormModal} title=${isNew ? '本を追加' : '本を編集'} value=${value} fields=${fields} onClose=${onClose} extra=${extra}
    onSave=${(row, all) => { const r = { ...row, list: 'book', data: all.data || value.data || {} }; if (r.status === 'done' && !r.done_at) r.done_at = todayKey(); if (r.status !== 'done') { r.done_at = null } isNew ? api.add('ld_list_items', r) : api.update('ld_list_items', value.id, r) }}
    onDelete=${!isNew ? () => api.remove('ld_list_items', value.id) : null} />`
}

function Principles({ s }) {
  const [edit, setEdit] = useState(null)
  const ps = s.ld_quotes.filter(q => q.kind === 'principle')
  const groups = groupBy(ps, p => p.category || 'その他')
  return html`
    <div class="toolbar"><span class="muted small">経験から得た自分のルール・教訓。ホームに毎日ひとつ表示されます（📌はよく表示）</span></div>
    <${QuickAdd} placeholder="例：迷ったら、10年後の自分が誇れるほうを選ぶ" onAdd=${text => api.add('ld_quotes', { kind: 'principle', text, author: '', source: '', category: '', pinned: false, note: '' })} button="心得を追加" />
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
