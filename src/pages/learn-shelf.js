// 学び → Udemy・講座・サロン・番組：講座やアーカイブを本棚のように並べ、ピン止めしたものに集中する
//   ・どれも ld_learn_items（kind で種類を分ける）。学習メモは note、フォーカスは pinned
//   ・Udemy は udemy.com でスクリプトを動かして取り込む。サロンは表をコピーして貼り付け
import { html, useState, useMemo, useEffect, cls, fmtDate, todayKey } from '../lib.js'
import { api, toast } from '../store.js'
import { Tabs, Empty, Pill, FormModal, Modal, Stat, Stars, useLocal } from '../ui.js'
import { Icon } from '../icons.js'
import { Meter } from '../charts.js'
import { useWebHistory } from '../webhist.js'
import { T, KEY, STATUS, STATUS_COLOR, statusOf, UDEMY_SNIPPET, UDEMY_BOOKMARKLET, udemyLink, parseUdemy, parseSalon, linksToText, textToLinks, linkLabel, cmp, dcmp, durationText } from '../learnitems.js'

const PAGE = 120
const items = (s, kind) => (s.ld_learn_items || []).filter(x => x.kind === kind)

// 種類ごとの並べ替え：[キー, 名前, 比べ方, 区切りの見出し]
const yearOf = x => (x.date ? `${x.date.slice(0, 4)}年` : '日付なし')
const SORTS = {
  udemy: [
    ['last', '最後に開いた日', (a, b) => dcmp(a.last_at, b.last_at), x => (x.last_at ? `${x.last_at.slice(0, 4)}年` : '未受講')],
    ['date', '購入日', (a, b) => dcmp(a.date, b.date), yearOf],
    ['category', 'カテゴリ', (a, b) => cmp(a.category, b.category) || dcmp(a.last_at, b.last_at), x => x.category || 'カテゴリなし'],
    ['progress', '進捗', (a, b) => (Number(b.progress) || 0) - (Number(a.progress) || 0), x => progressBand(x.progress)],
    ['title', 'タイトル', (a, b) => a.title.localeCompare(b.title, 'ja'), null],
  ],
  lecture: [
    ['date', '開催日', (a, b) => dcmp(a.date, b.date), yearOf],
    ['source', '主催', (a, b) => cmp(a.source, b.source) || dcmp(a.date, b.date), x => x.source || '主催なし'],
    ['category', 'カテゴリ', (a, b) => cmp(a.category, b.category) || dcmp(a.date, b.date), x => x.category || 'カテゴリなし'],
    ['title', 'タイトル', (a, b) => a.title.localeCompare(b.title, 'ja'), null],
  ],
  salon: [
    ['date', '投稿日', (a, b) => dcmp(a.date, b.date), yearOf],
    ['old', '古い順', (a, b) => cmp(a.date, b.date), yearOf],
    ['category', '種類', (a, b) => cmp(a.category, b.category) || dcmp(a.date, b.date), x => x.category || 'その他'],
    ['title', 'タイトル', (a, b) => a.title.localeCompare(b.title, 'ja'), null],
  ],
}
const progressBand = p => { p = Number(p) || 0; return p >= 100 ? '修了' : p >= 50 ? '50%以上' : p > 0 ? '始めた' : '未着手' }

/* ================= 棚（共通） ================= */
function Shelf({ s, kind, list, sources, right, onEdit, empty }) {
  const sorts = SORTS[kind]
  const [q, setQ] = useState('')
  const [st, setSt] = useLocal(`shelf.${kind}.st`, 'all')
  const [cat, setCat] = useLocal(`shelf.${kind}.cat`, 'all')
  const [src, setSrc] = useLocal(`shelf.${kind}.src`, 'all')
  const [sortKey, setSortKey] = useLocal(`shelf.${kind}.sort`, sorts[0][0])
  const [limit, setLimit] = useState(PAGE)
  const sorter = sorts.find(x => x[0] === sortKey) || sorts[0]
  useEffect(() => setLimit(PAGE), [q, st, cat, src, sortKey])
  const ql = q.toLowerCase()
  const base = list.filter(x => (src === 'all' || x.source === src))
  const cats = countBy(base, x => x.category)
  const stN = countBy(base, statusOf)
  const shown = base.filter(x => (st === 'all' || statusOf(x) === st) && (cat === 'all' || (x.category || '') === cat)
    && (!q || `${x.title} ${x.subtitle} ${x.category} ${x.note} ${x.source}`.toLowerCase().includes(ql)))
    .sort((a, b) => sorter[2](a, b) || a.title.localeCompare(b.title, 'ja'))
  const pinned = list.filter(x => x.pinned)
  const togglePin = x => api.update(T, x.id, { pinned: !x.pinned })
  const rows = []
  let last = null
  for (const x of shown.slice(0, limit)) {
    const g = sorter[3]?.(x)
    if (g != null && g !== last) { rows.push(html`<tr class="sh-g" key=${'g' + g}><td colspan="6">${g}<small class="muted">${shown.filter(y => sorter[3](y) === g).length}</small></td></tr>`); last = g }
    rows.push(html`<${Row} key=${x.id} x=${x} kind=${kind} onPin=${() => togglePin(x)} onOpen=${() => onEdit(x)} />`)
  }
  if (!list.length) return empty
  return html`
    ${pinned.length > 0 && html`<section class="sh-focus">
      <h3><span>📌 フォーカス</span><small class="muted">ピン止めした ${pinned.length}件。今学ぶものだけをここに</small></h3>
      <div class="sh-cards">${pinned.sort((a, b) => dcmp(a.last_at || a.updated_at, b.last_at || b.updated_at)).map(x => html`<${FocusCard} key=${x.id} x=${x} kind=${kind} onPin=${() => togglePin(x)} onOpen=${() => onEdit(x)} />`)}</div>
    </section>`}
    <div class="toolbar sh-tools">
      <input class="sh-q" type="search" placeholder="タイトル・講師・メモで検索" value=${q} onInput=${e => setQ(e.target.value)} />
      ${sources && sources.length > 1 && html`<select class="sel-s" value=${src} onChange=${e => setSrc(e.target.value)} aria-label="主催">
        <option value="all">すべての主催</option>${sources.map(x => html`<option value=${x} selected=${src === x}>${x}</option>`)}</select>`}
      <select class="sel-s" value=${cat} onChange=${e => setCat(e.target.value)} aria-label="カテゴリ">
        <option value="all">すべての${kind === 'salon' ? '種類' : 'カテゴリ'}</option>
        ${Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, n]) => html`<option value=${k} selected=${cat === k}>${k || 'なし'}（${n}）</option>`)}</select>
      <select class="sel-s" value=${sortKey} onChange=${e => setSortKey(e.target.value)} aria-label="並べ替え">
        ${sorts.map(x => html`<option value=${x[0]} selected=${sortKey === x[0]}>${x[1]}</option>`)}</select>
      <span style="flex:1"></span>${right}
    </div>
    <div class="chips sh-st">${[['all', 'すべて', base.length], ...Object.keys(STATUS).filter(k => stN[k]).map(k => [k, STATUS[k], stN[k]])].map(([k, l, n]) =>
      html`<button class=${cls('chip', st === k && 'on')} onClick=${() => setSt(k)}>${l} <small>${n}</small></button>`)}</div>
    ${shown.length ? html`<div class="card tbl-wrap sh-wrap"><table class="tbl sh-tbl"><tbody>${rows}</tbody></table></div>` : html`<p class="hint">条件に合うものはありません。</p>`}
    ${shown.length > limit && html`<div class="row-c" style="margin-top:10px"><button class="btn ghost small" onClick=${() => setLimit(limit + PAGE * 3)}>もっと見る（残り ${shown.length - limit}件）</button></div>`}`
}
const countBy = (arr, f) => arr.reduce((m, x) => { const k = f(x) || ''; m[k] = (m[k] || 0) + 1; return m }, {})

const linkOf = x => (x.kind === 'udemy' ? udemyLink(x) : x.url)
const Open = ({ x, label = '開く' }) => linkOf(x) ? html`<a class="btn small soft sh-open" href=${linkOf(x)} target="_blank" rel="noopener noreferrer" onClick=${e => e.stopPropagation()}>${label} ↗</a>` : null
const Links = ({ x }) => (x.links || []).map(l => html`<a class="pill sh-link" href=${l.url} target="_blank" rel="noopener noreferrer" onClick=${e => e.stopPropagation()}>${linkLabel(l)} ↗</a>`)
const Pin = ({ x, onPin }) => html`<button class=${cls('sh-pin', x.pinned && 'on')} title=${x.pinned ? 'フォーカスから外す' : 'ピン止めしてフォーカス'} aria-pressed=${!!x.pinned} onClick=${e => { e.stopPropagation(); onPin() }}>📌</button>`
const StatusPill = ({ x }) => { const k = statusOf(x); return html`<${Pill} color=${STATUS_COLOR[k]}>${STATUS[k]}<//>` }

function Row({ x, kind, onPin, onOpen }) {
  const p = Number(x.progress)
  return html`<tr class=${cls('click', x.pinned && 'sel')} onClick=${onOpen}>
    <td class="sh-pc"><${Pin} x=${x} onPin=${onPin} /></td>
    <td class="sh-t">
      <b>${x.data?.supplement ? '┗ ' : ''}${x.title}</b>
      <small class="muted">${[kind === 'salon' && x.data?.no, x.subtitle, kind === 'lecture' && x.source, x.category, kind === 'udemy' && durationText(x.data?.length)].filter(Boolean).join('・')}</small>
      ${x.note && html`<small class="sh-note">📝 ${x.note.split('\n')[0]}</small>`}
    </td>
    <td class="sh-d muted small">${kind === 'udemy' ? html`${x.date && html`<span title="購入日">購入 ${fmtDate(x.date)}</span>`}${x.last_at && html`<span title="最後に開いた日">最終 ${fmtDate(x.last_at.slice(0, 10))}</span>`}` : fmtDate(x.date)}</td>
    <td class="sh-p">${kind === 'udemy' ? html`<div class="sh-meter"><${Meter} value=${p || 0} thin color=${p >= 100 ? 'var(--s3)' : 'var(--s1)'} /><small>${x.progress == null ? '—' : `${p}%`}</small></div>` : html`<${StatusPill} x=${x} />`}</td>
    <td class="sh-l"><${Links} x=${x} /></td>
    <td class="sh-o"><${Open} x=${x} label=${kind === 'udemy' ? '受講' : '開く'} /></td>
  </tr>`
}

function FocusCard({ x, kind, onPin, onOpen }) {
  const p = Number(x.progress)
  return html`<article class="sh-card" onClick=${onOpen}>
    ${x.data?.image && html`<img class="sh-img" src=${x.data.image} alt="" loading="lazy" />`}
    <div class="sh-card-b">
      <div class="sh-card-h"><b>${x.title}</b><${Pin} x=${x} onPin=${onPin} /></div>
      <small class="muted">${[x.subtitle, x.source !== 'Udemy' && x.source, x.category, x.date && fmtDate(x.date)].filter(Boolean).join('・')}</small>
      ${kind === 'udemy' ? html`<div class="sh-meter"><${Meter} value=${p || 0} color=${p >= 100 ? 'var(--s3)' : 'var(--s1)'} /><small>${x.progress == null ? '—' : `${p}%`}</small></div>` : html`<div><${StatusPill} x=${x} /></div>`}
      ${x.note ? html`<p class="sh-memo">${x.note}</p>` : html`<p class="muted small">学習メモはまだありません（押すと書けます）</p>`}
      <div class="sh-card-f"><${Links} x=${x} /><span style="flex:1"></span><${Open} x=${x} label=${kind === 'udemy' ? '続きを受講' : '開く'} /></div>
    </div>
  </article>`
}

/* ---------- 編集（学習メモ・状態・ピン・リンク） ---------- */
function ItemModal({ value, kind, cats, sources, onClose }) {
  const isNew = !value.id
  const init = { ...value, _links: linksToText(value.links), status: value.status || 'todo', _cadence: value.data?.cadence || '', _summary: value.data?.summary || '', _match: value.data?.match || '', _channels: (value.data?.channels || []).join('\n'), _hosts: (value.data?.hosts || []).join(' '), _search: value.data?.search || '' }
  const label = { udemy: '講座', lecture: '講座', salon: 'アーカイブ', program: '番組', episode: '回' }[kind]
  const fields = [
    { key: 'title', label: 'タイトル', full: true, check: v => (!String(v || '').trim() ? '入力してください' : null) },
    ...(kind === 'udemy' ? [{ key: 'subtitle', label: '講師' }] : kind === 'salon' ? [] : [{ key: 'subtitle', label: kind === 'lecture' ? '講師・登壇者' : kind === 'program' ? '出演・提供' : '出演・ゲスト' }]),
    ...(kind === 'lecture' || kind === 'program' ? [{ key: 'source', label: kind === 'lecture' ? '主催' : '媒体', list: sources, placeholder: kind === 'lecture' ? '例：いけとも' : '例：Spotify・NewsPicks・TVer' }] : []),
    { key: 'category', label: kind === 'salon' ? '種類' : 'カテゴリ', list: cats },
    ...(kind === 'program' ? [] : [{ key: 'date', label: { udemy: '購入日', lecture: '開催日', salon: '投稿日', episode: '配信日' }[kind], type: 'date' }]),
    ...(kind === 'udemy' ? [{ key: 'progress', label: '進捗', type: 'number', unit: '%', min: 0, max: 100, hint: '取り込み直すと Udemy の値で上書きされます' }] : []),
    { key: 'status', label: '状態', type: 'select', options: Object.entries(kind === 'udemy' ? { todo: '進捗から自動', skip: '見送り' } : STATUS) },
    { key: 'pinned', label: '📌 フォーカスにピン止め', type: 'check' },
    { key: 'url', label: kind === 'udemy' ? '講座の URL' : 'URL', full: true, placeholder: 'https://…' },
    ...(kind === 'program' ? [{ key: '_cadence', label: '配信・視聴のペース', placeholder: '例：毎週月曜・隔週', list: ['毎日', '毎週月曜', '毎週火曜', '毎週水曜', '毎週木曜', '毎週金曜', '毎週土曜', '毎週日曜', '隔週', '不定期'] }] : []),
    ...(kind === 'program' ? [
      { key: '_match', label: '視聴履歴で探すキーワード', placeholder: '例：COTEN|コテン（| で区切る）', hint: 'YouTube・TVer・NewsPicks の見たもののタイトルに入っていれば、この番組の視聴として出します' },
      { key: '_hosts', label: 'サイト（任意）', placeholder: '例：newspicks.com tver.jp', hint: '書くと、そのサイトで見たものだけにしぼります（キーワードなしならサイトのものすべて）' },
      { key: '_channels', label: 'YouTube のチャンネル名（任意）', type: 'textarea', rows: 2, placeholder: '1行に1つ（例：いけともch）', hint: '書くと、そのチャンネルの動画だけにしぼります' },
      { key: '_search', label: '新しい回を探すときの検索語', placeholder: '例：コテンラジオ 最新エピソード', hint: '毎週の自動検索で使います（空ならタイトルで探します）' },
    ] : []),
    ...(kind === 'episode' ? [{ key: '_summary', label: '内容（あらすじ・トピック）', type: 'textarea', full: true, placeholder: 'この回で扱ったこと' }] : []),
    ...(kind === 'udemy' ? [] : [{ key: '_links', label: '動画・資料のリンク', type: 'textarea', full: true, placeholder: '1行に1つ「ラベル URL」\n例：アーカイブ動画 https://…\n資料 https://docs.google.com/…' }]),
    { key: 'note', label: kind === 'program' ? 'メモ（聴き方・なぜ聴くか）' : '学習メモ', type: 'textarea', full: true, placeholder: '学んだこと／自分の仕事でどう使うか／次にやること' },
    ...(kind === 'program' ? [] : [{ key: 'rating', label: '評価', type: 'stars' }]),
  ]
  return html`<${FormModal} title=${isNew ? `${label}を追加` : `${label}を編集`} wide value=${init} fields=${fields} onClose=${onClose}
    onSave=${row => {
      const { _links, _cadence, _summary, _match, _channels, _hosts, _search, ...r } = row
      if (kind !== 'udemy') r.links = textToLinks(_links)
      if (kind === 'program' || kind === 'episode') r.data = { ...(value.data || {}), ...(kind === 'program' ? { cadence: (_cadence || '').trim(), match: (_match || '').trim(), channels: String(_channels || '').split('\n').map(x => x.trim()).filter(Boolean), hosts: String(_hosts || '').split(/[\s,、]+/).map(x => x.trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter(Boolean), search: (_search || '').trim() } : { summary: (_summary || '').trim() }) }
      r.title = r.title.trim()
      if (isNew) api.add(T, { kind, source: kind === 'udemy' ? 'Udemy' : kind === 'salon' ? (value.source || '尾原サロン') : '', subtitle: '', category: '', url: '', note: '', links: [], data: {}, ...value, ...r })
      else api.update(T, value.id, r)
    }}
    onDelete=${!isNew ? () => api.remove(T, value.id) : null} />`
}

/* ================= Udemy ================= */
export function UdemyTab({ s }) {
  const list = items(s, 'udemy')
  const [edit, setEdit] = useState(null)
  const [imp, setImp] = useState(false)
  const n = k => list.filter(x => statusOf(x) === k).length
  const lastImport = list.reduce((m, x) => (x.data?.imported_at > m ? x.data.imported_at : m), '')
  const cats = [...new Set(list.map(x => x.category).filter(Boolean))]
  return html`
    ${list.length > 0 && html`<div class="stats tight">
      <${Stat} label="講座" value=${`${list.length}`} sub=${lastImport ? `取り込み ${fmtDate(lastImport.slice(0, 10))}` : ''} />
      <${Stat} label="学習中" value=${n('doing')} sub="進捗 1〜99%" />
      <${Stat} label="修了" value=${n('done')} sub=${`${Math.round(n('done') / list.length * 100)}%`} />
      <${Stat} label="フォーカス" value=${list.filter(x => x.pinned).length} sub="📌 ピン止め" />
    </div>`}
    <${Shelf} s=${s} kind="udemy" list=${list} onEdit=${setEdit}
      right=${html`<button class="btn ghost small" onClick=${() => setEdit({})}><${Icon} name="plus" size="14" /> 手で追加</button><button class="btn small" onClick=${() => setImp(true)}>Udemy から取り込む</button>`}
      empty=${html`<${Empty} icon="🎓" title="Udemy の講座" text="受講している講座を、購入日・カテゴリ・進捗で並べます。学びたい講座をピン止めして、そこから講座へ飛べます。"
        action=${html`<div class="row-c"><button class="btn" onClick=${() => setImp(true)}>Udemy から取り込む</button><button class="btn ghost" onClick=${() => setEdit({})}>手で追加</button></div>`} />`} />
    ${edit && html`<${ItemModal} value=${edit} kind="udemy" cats=${cats} onClose=${() => setEdit(null)} />`}
    ${imp && html`<${UdemyImport} list=${list} onClose=${() => setImp(false)} />`}`
}

function UdemyImport({ list, onClose }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const parsed = useMemo(() => { if (!text.trim()) return null; try { return { rows: parseUdemy(text) } } catch (e) { return { err: e.message } } }, [text])
  const have = new Set(list.map(x => x.ext_id))
  const copy = async () => { try { await navigator.clipboard.writeText(UDEMY_SNIPPET); setCopied(true) } catch { toast('コピーできませんでした。下の枠から選んでコピーしてください', 'error') } }
  const readFile = async e => { const f = e.target.files?.[0]; if (f) setText(await f.text()) }
  const run = async () => {
    setBusy(true)
    const at = new Date().toISOString()
    const ok = await api.upsert(T, parsed.rows.map(r => ({ ...r, data: { ...r.data, imported_at: at } })), KEY)
    setBusy(false)
    if (ok) { toast(`${parsed.rows.length}講座を取り込みました（新しく ${parsed.rows.filter(r => !have.has(r.ext_id)).length}件）`); onClose() }
  }
  return html`<${Modal} title="Udemy から取り込む" wide onClose=${onClose} footer=${html`
    <span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button>
    <button class="btn" disabled=${!parsed?.rows?.length || busy} onClick=${run}>${busy ? '取り込み中…' : parsed?.rows ? `${parsed.rows.length}講座を取り込む` : '取り込む'}</button>`}>
    <ol class="sh-steps">
      <li><a href="https://www.udemy.com/home/my-courses/learning/" target="_blank" rel="noopener noreferrer">Udemy の「マイラーニング」↗</a> を、ログインした状態で開きます。</li>
      <li>次のどちらかで、講座の一覧をコピーします（自分の講座を読むだけで、どこにも送りません）。
        <ul>
          <li><b>ブックマークレット：</b> <a class="btn small soft" href=${UDEMY_BOOKMARKLET} onClick=${e => { e.preventDefault(); toast('このボタンをブックマークバーへドラッグしてください') }}>📥 Udemy の講座をコピー</a> をブックマークバーへドラッグし、Udemy の画面で押す</li>
          <li><b>開発者ツール：</b> Udemy の画面で F12 →「Console」に <button class="btn small ghost" onClick=${copy}>${copied ? 'コピーしました ✓' : 'スクリプトをコピー'}</button> を貼り付けて Enter</li>
        </ul></li>
      <li>「◯講座をコピーしました」と出たら、下の枠に貼り付けます（ファイルに保存された場合はファイルを選びます）。</li>
    </ol>
    <textarea class="sh-paste" rows="5" placeholder="ここに貼り付け" value=${text} onInput=${e => setText(e.target.value)}></textarea>
    <div class="row" style="margin-top:6px"><label class="btn small ghost">ファイルを選ぶ<input type="file" accept=".json,application/json" hidden onChange=${readFile} /></label></div>
    ${parsed?.err && html`<p class="hint err">${parsed.err}</p>`}
    ${parsed?.rows && html`<p class="hint">${parsed.rows.length}講座：新しく ${parsed.rows.filter(r => !have.has(r.ext_id)).length}件、更新 ${parsed.rows.filter(r => have.has(r.ext_id)).length}件。学習メモ・ピン止め・見送りはそのまま残ります。</p>
      <div class="tbl-wrap" style="max-height:220px"><table class="tbl small"><tbody>${parsed.rows.slice(0, 50).map(r => html`<tr><td>${r.title}</td><td class="muted">${r.category}</td><td>${r.progress ?? '—'}%</td><td class="muted">${fmtDate(r.date)}</td></tr>`)}</tbody></table></div>`}
    <details class="hint"><summary>スクリプトの中身</summary><textarea class="sh-paste mono" rows="4" readonly value=${UDEMY_SNIPPET}></textarea></details>
  <//>`
}

/* ================= 講座・サロン ================= */
export function CourseTab({ s }) {
  const [which, setWhich] = useLocal('learn.course', 'lecture')
  const [edit, setEdit] = useState(null)
  const [imp, setImp] = useState(false)
  const lectures = items(s, 'lecture'), salon = items(s, 'salon')
  const list = which === 'salon' ? salon : lectures
  const sources = [...new Set(list.map(x => x.source).filter(Boolean))].sort()
  const cats = [...new Set(list.map(x => x.category).filter(Boolean))]
  const done = list.filter(x => statusOf(x) === 'done').length
  return html`
    <div class="toolbar" style="margin-bottom:10px">
      <${Tabs} small tabs=${[['lecture', `オンライン講座 ${lectures.length || ''}`], ['salon', `尾原サロン ${salon.length || ''}`]]} value=${which} onChange=${setWhich} />
      ${list.length > 0 && html`<span class="muted small">完了 ${done} / ${list.length}・📌 ${list.filter(x => x.pinned).length}</span>`}
    </div>
    <${Shelf} s=${s} kind=${which} list=${list} sources=${sources} onEdit=${setEdit} key=${which}
      right=${html`${which === 'salon' && html`<button class="btn ghost small" onClick=${() => setImp(true)}>表から取り込む</button>`}<button class="btn small" onClick=${() => setEdit({ status: 'todo' })}><${Icon} name="plus" size="14" /> 追加</button>`}
      empty=${which === 'salon'
        ? html`<${Empty} icon="🗂" title="尾原サロンのアーカイブ" text="「講義対談まとめ」の表を貼り付けると、講義・対談を本棚のように並べて、見たもの・学習メモ・フォーカスを残せます。"
            action=${html`<div class="row-c"><button class="btn" onClick=${() => setImp(true)}>表から取り込む</button><a class="btn ghost" href="https://community.camp-fire.jp/projects/67985/activities#menu" target="_blank" rel="noopener noreferrer">サロンを開く ↗</a></div>`} />`
        : html`<${Empty} icon="🎥" title="オンライン講座" text="ハンズオンやセミナーのアーカイブ動画・資料のリンクを、講座ごとにまとめます。学習メモも残せます。"
            action=${html`<button class="btn" onClick=${() => setEdit({ status: 'todo' })}>講座を追加</button>`} />`} />
    ${edit && html`<${ItemModal} value=${edit} kind=${which} cats=${cats} sources=${sources} onClose=${() => setEdit(null)} />`}
    ${imp && html`<${SalonImport} list=${salon} onClose=${() => setImp(false)} />`}`
}

function SalonImport({ list, onClose }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const parsed = useMemo(() => { if (!text.trim()) return null; try { return { rows: parseSalon(text) } } catch (e) { return { err: e.message } } }, [text])
  const have = new Set(list.map(x => x.ext_id))
  const fresh = parsed?.rows?.filter(r => !have.has(r.ext_id)) || []
  const run = async () => {
    setBusy(true)
    // 新しい行だけ足す（タイトルの直しなどは表のほうが正しいので、既にある行も表の値で更新する。メモ・状態・ピンは残る）
    const ok = await api.upsert(T, parsed.rows, KEY)
    setBusy(false)
    if (ok) { toast(`${parsed.rows.length}件を取り込みました（新しく ${fresh.length}件）`); onClose() }
  }
  return html`<${Modal} title="尾原サロンの表から取り込む" wide onClose=${onClose} footer=${html`
    <span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button>
    <button class="btn" disabled=${!parsed?.rows?.length || busy} onClick=${run}>${busy ? '取り込み中…' : parsed?.rows ? `${parsed.rows.length}件を取り込む` : '取り込む'}</button>`}>
    <ol class="sh-steps">
      <li><a href="https://docs.google.com/spreadsheets/d/1BHkAdIsrhcHzS8c8f6ys1AFGhVhgLk9s03clyQea2nk/edit?gid=54493688" target="_blank" rel="noopener noreferrer">「講義対談まとめ【更新版】」の表 ↗</a> を開きます。</li>
      <li>見出しの行（種類・No・投稿日・タイトル…）から下を選んでコピーします（列 A〜G。全体なら Ctrl+A → Ctrl+C）。</li>
      <li>下の枠に貼り付けます。No が同じ行は重複しません。表が増えたら、また貼り付ければ新しい回だけ増えます。</li>
    </ol>
    <textarea class="sh-paste" rows="6" placeholder="ここに貼り付け" value=${text} onInput=${e => setText(e.target.value)}></textarea>
    ${parsed?.err && html`<p class="hint err">${parsed.err}</p>`}
    ${parsed?.rows && html`<p class="hint">${parsed.rows.length}件：新しく ${fresh.length}件、更新 ${parsed.rows.length - fresh.length}件（学習メモ・状態・ピン止めは残ります）。</p>
      <div class="tbl-wrap" style="max-height:220px"><table class="tbl small"><tbody>${(fresh.length ? fresh : parsed.rows).slice(0, 40).map(r => html`<tr><td class="muted">${r.data.no}</td><td>${r.title}</td><td class="muted">${r.category}</td><td class="muted">${fmtDate(r.date)}</td></tr>`)}</tbody></table></div>`}
  <//>`
}

/* ================= 番組（毎週聴く・見るもの）と回のログ ================= */
// 視聴履歴（YouTube の再生・TVer / NewsPicks のページ）を1本ずつの形にそろえる
const SRC_LABEL = { youtube: 'YouTube', 'tver.jp': 'TVer', 'newspicks.com': 'NewsPicks' }
function viewsOf(h) {
  const m = new Map()
  for (const w of h.watches || []) {
    if (w.is_ad || !w.video_id) continue
    const day = w.watched_at.slice(0, 10), k = 'yt:' + w.video_id
    const x = m.get(k) || { key: k, src: 'youtube', title: w.title, channel: w.channel_name || '', host: 'youtube.com', url: `https://www.youtube.com/watch?v=${w.video_id}`, first: day, last: day, n: 0 }
    x.n++; if (day > x.last) x.last = day; if (day < x.first) x.first = day; m.set(k, x)
  }
  for (const v of h.media || []) {
    const k = 'url:' + v.url
    const x = m.get(k) || { key: k, src: v.host, title: v.title || v.url, channel: '', host: v.host, url: v.url, first: v.day, last: v.day, n: 0 }
    x.n += v.visits || 1; if (v.title && x.title === x.url) x.title = v.title; if (v.day > x.last) x.last = v.day; if (v.day < x.first) x.first = v.day; m.set(k, x)
  }
  return [...m.values()]
}
const reOf = s => { try { return s ? new RegExp(s, 'i') : null } catch { return new RegExp(s.replace(/[.*+?^${}()[\]\\]/g, '\\$&'), 'i') } }
// 番組の data.match（キーワード）・data.hosts（サイト）・data.channels（YouTube のチャンネル）で、その番組の視聴かを決める
export function matcherOf(p) {
  const d = p.data || {}, re = reOf(d.match), hosts = d.hosts || [], chs = d.channels || []
  if (!re && !hosts.length && !chs.length) return null
  return v => (chs.length ? chs.includes(v.channel) : hosts.length ? hosts.some(h => v.host === h || v.host.endsWith('.' + h)) : true) && (re ? re.test(v.title) : true)
}

export function MediaTab({ s }) {
  const programs = items(s, 'program'), episodes = items(s, 'episode')
  const [edit, setEdit] = useState(null) // { kind, value }
  const [open, setOpen] = useLocal('learn.media.open', '')
  const [q, setQ] = useState('')
  const [st, setSt] = useLocal('learn.media.st', 'all')
  const [hShow, setHShow] = useState(20)
  const h = useWebHistory()
  const sources = [...new Set(programs.map(x => x.source).filter(Boolean))]
  const pcats = [...new Set(programs.map(x => x.category).filter(Boolean))]
  const ecats = [...new Set(episodes.map(x => x.category).filter(Boolean))]
  const prog = id => programs.find(p => p.id === id)
  // 視聴履歴を番組ごとに
  const views = useMemo(() => (h.watches ? viewsOf(h) : null), [h.watches, h.media])
  const byProg = useMemo(() => {
    const out = {}; if (!views) return out
    for (const p of programs) { const f = matcherOf(p); out[p.id] = f ? views.filter(f).sort((a, b) => dcmp(a.last, b.last)) : [] }
    return out
  }, [views, programs])
  const logged = new Set(episodes.map(e => e.ext_id).filter(Boolean))
  const toLog = (p, v) => api.add(T, { kind: 'episode', ext_id: v.key, parent_id: p.id, title: v.title, subtitle: v.channel, source: SRC_LABEL[v.src] || v.src, category: p.category || '', url: v.url, date: v.last, status: 'done', note: '', links: [], data: { from: 'history', first: v.first } })
  const ql = q.toLowerCase()
  const log = episodes.filter(e => (!open || e.parent_id === open) && (st === 'all' || statusOf(e) === st)
    && (!q || `${e.title} ${e.subtitle} ${e.note} ${e.data?.summary || ''} ${prog(e.parent_id)?.title || ''}`.toLowerCase().includes(ql)))
    .sort((a, b) => dcmp(a.date, b.date) || dcmp(a.created_at, b.created_at))
  const togglePin = x => api.update(T, x.id, { pinned: !x.pinned })
  const setStatus = (e, status) => api.update(T, e.id, { status })
  if (!programs.length) return html`<${Empty} icon="🎧" title="毎週の番組" text="COTEN RADIO・NewsPicks など、毎週聴いたり見たりしている番組を登録すると、回ごとに内容と自分の学びをログに残せます。"
    action=${html`<div class="row-c"><button class="btn" onClick=${() => setEdit({ kind: 'program', value: {} })}>番組を登録</button></div>`} />
    ${edit && html`<${ItemModal} value=${edit.value} kind=${edit.kind} cats=${pcats} sources=${sources} onClose=${() => setEdit(null)} />`}`
  const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)
  const hv = (open ? (byProg[open] || []).map(v => ({ v, p: prog(open) })) : programs.flatMap(p => (byProg[p.id] || []).map(v => ({ v, p })))).sort((a, b) => dcmp(a.v.last, b.v.last))
  const openP = open && prog(open), openHasRule = openP && matcherOf(openP)
  return html`
    <div class="sh-progs">
      ${programs.map(p => { const eps = episodes.filter(e => e.parent_id === p.id); const latest = eps.map(e => e.date).filter(Boolean).sort().pop()
        const vs = byProg[p.id] || [], v30 = vs.filter(v => v.last >= d30).length, todo = eps.filter(e => statusOf(e) !== 'done' && statusOf(e) !== 'skip').length
        return html`<article class=${cls('sh-prog', open === p.id && 'on')} onClick=${() => setOpen(open === p.id ? '' : p.id)}>
          <div class="sh-card-h"><b>${p.title}</b><${Pin} x=${p} onPin=${() => togglePin(p)} /></div>
          <small class="muted">${[p.source, p.category, p.data?.cadence].filter(Boolean).join('・')}</small>
          <small>${eps.length}回のログ${todo ? `（未視聴 ${todo}）` : ''}${latest ? `・最新 ${fmtDate(latest)}` : ''}${vs.length ? `・視聴履歴 ${vs.length}本${v30 ? `（30日 ${v30}）` : ''}` : ''}</small>
          ${p.links?.length > 0 && html`<div class="sh-links">${html`<${Links} x=${p} />`}</div>`}
          <div class="sh-card-f"><button class="btn small ghost" onClick=${e => { e.stopPropagation(); setEdit({ kind: 'program', value: p }) }}>編集</button>
            <button class="btn small soft" onClick=${e => { e.stopPropagation(); setEdit({ kind: 'episode', value: { parent_id: p.id, category: p.category, date: todayKey(), status: 'done' } }) }}>＋ 回を記録</button>
            <span style="flex:1"></span><${Open} x=${p} /></div>
        </article>` })}
      <button class="sh-prog sh-prog-add" onClick=${() => setEdit({ kind: 'program', value: {} })}><${Icon} name="plus" size="16" /> 番組を登録</button>
    </div>
    <div class="toolbar sh-tools">
      <b>${open ? `${prog(open)?.title || ''} のログ` : 'すべての回のログ'}</b>${open && html`<button class="link" onClick=${() => setOpen('')}>すべてを見る</button>`}
      <input class="sh-q" type="search" placeholder="回のタイトル・内容・メモで検索" value=${q} onInput=${e => setQ(e.target.value)} />
      <${Tabs} small tabs=${[['all', 'すべて'], ['todo', '未視聴'], ['done', '視聴済み']]} value=${st} onChange=${setSt} />
    </div>
    ${log.length ? html`<div class="card tbl-wrap sh-wrap"><table class="tbl sh-tbl"><tbody>${log.slice(0, 300).map(e => html`<tr class=${cls('click', e.pinned && 'sel')} key=${e.id} onClick=${() => setEdit({ kind: 'episode', value: e })}>
        <td class="sh-pc"><${Pin} x=${e} onPin=${() => togglePin(e)} /></td>
        <td class="sh-t"><b>${e.title}</b><small class="muted">${[!open && prog(e.parent_id)?.title, e.subtitle, e.category, e.data?.auto && '自動で見つけた回', e.data?.from === 'history' && `視聴履歴（${e.source}）`].filter(Boolean).join('・')}</small>
          ${e.data?.summary && html`<small class="sh-sum">${e.data.summary}</small>`}
          ${e.note && html`<small class="sh-note">📝 ${e.note.split('\n')[0]}</small>`}</td>
        <td class="sh-d muted small">${fmtDate(e.date)}</td>
        <td class="sh-p">${statusOf(e) === 'done' ? html`<${Pill} color=${STATUS_COLOR.done}>視聴済み<//>` : html`<button class="btn small ghost" onClick=${ev => { ev.stopPropagation(); setStatus(e, 'done') }}>聴いた・見た</button>`}</td>
        <td class="sh-l">${e.rating ? html`<${Stars} value=${e.rating} size="11px" />` : ''}</td>
        <td class="sh-o"><${Open} x=${e} /></td></tr>`)}</tbody></table></div>`
      : html`<p class="hint">まだ回のログはありません。番組の「＋ 回を記録」から、聴いた回のタイトル・内容・学びを残せます。</p>`}
    <div class="section-h"><h2>視聴履歴から</h2><span class="muted small">YouTube の再生と、Chrome で開いた TVer・NewsPicks のページ（デジタル → 取り込み）から、番組のキーワードに合うもの</span></div>
    ${!views ? html`<div class="loading">視聴履歴を読み込み中…</div>`
      : open && !openHasRule ? html`<p class="hint">この番組には、視聴履歴で探すキーワード・サイト・チャンネルがまだありません。<button class="link" onClick=${() => setEdit({ kind: 'program', value: openP })}>編集</button>で設定すると出てきます。</p>`
      : !hv.length ? html`<p class="hint">合う視聴履歴はありません。TVer・NewsPicks は、デジタル → 取り込み で Chrome の履歴を取り込み直すと、見たページのタイトルが入ります（以前の取り込みは回数だけでした）。</p>`
      : html`<div class="card tbl-wrap sh-wrap"><table class="tbl sh-tbl"><tbody>${hv.slice(0, hShow).map(({ v, p }) => html`<tr key=${v.key}>
          <td class="sh-t"><b>${v.title}</b><small class="muted">${[!open && p.title, SRC_LABEL[v.src] || v.src, v.channel, v.n > 1 && `${v.n}回`].filter(Boolean).join('・')}</small></td>
          <td class="sh-d muted small">${fmtDate(v.last)}</td>
          <td class="sh-p">${logged.has(v.key) ? html`<${Pill} color=${STATUS_COLOR.done}>ログ済み<//>` : html`<button class="btn small soft" onClick=${() => toLog(p, v)}>ログに残す</button>`}</td>
          <td class="sh-o"><a class="btn small ghost sh-open" href=${v.url} target="_blank" rel="noopener noreferrer">開く ↗</a></td></tr>`)}</tbody></table>
        ${hv.length > hShow && html`<div class="card-f"><button class="link" onClick=${() => setHShow(n => n + 40)}>さらに表示（残り ${hv.length - hShow}）</button></div>`}</div>`}
    ${edit && html`<${ItemModal} value=${edit.value} kind=${edit.kind} cats=${edit.kind === 'program' ? pcats : ecats} sources=${sources} onClose=${() => setEdit(null)} />`}`
}
