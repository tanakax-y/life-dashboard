// 学び → Udemy・講座・サロン・番組：講座やアーカイブを本棚のように並べ、ピン止めしたものに集中する
//   ・どれも ld_learn_items（kind で種類を分ける）。学習メモは note、フォーカスは pinned
//   ・Udemy は udemy.com でスクリプトを動かして取り込む。サロンは表をコピーして貼り付け
import { html, useState, useMemo, useEffect, cls, fmtDate, todayKey, dayKey, addDays, keyToDate } from '../lib.js'
import { uploadFile, openFile, removeFile, sizeText } from '../files.js'
import { api, toast, S } from '../store.js'
import { refreshEpisodes, autoRefresh, searchPodcasts, previewFeed, feedLabel, seriesOf, canFeed } from '../episodes.js'
import { Tabs, Empty, Pill, FormModal, Modal, Stat, Stars, useLocal } from '../ui.js'
import { Icon } from '../icons.js'
import { Meter } from '../charts.js'
import { SalonLibrary } from './learn-salon.js'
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
    { key: 'status', label: '状態', type: 'select', options: kind === 'episode' ? EP : Object.entries(kind === 'udemy' ? { todo: '進捗から自動', skip: '見送り' } : STATUS) },
    { key: 'pinned', label: '📌 フォーカスにピン止め', type: 'check' },
    { key: 'url', label: kind === 'udemy' ? '講座の URL' : 'URL', full: true, placeholder: 'https://…' },
    ...(kind === 'program' ? [{ key: '_cadence', label: '配信・視聴のペース', placeholder: '例：毎週月曜・隔週', list: ['毎日', '平日', '毎週月曜', '毎週火曜', '毎週水曜', '毎週木曜', '毎週金曜', '毎週土曜', '毎週日曜', '隔週', '不定期'] }] : []),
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
      ${list.length > 0 && which !== 'salon' && html`<span class="muted small">完了 ${done} / ${list.length}・📌 ${list.filter(x => x.pinned).length}</span>`}
    </div>
    ${which === 'salon' && salon.length > 0 ? html`<${SalonLibrary} list=${salon} right=${html`<button class="btn ghost small" onClick=${() => setImp(true)}>表から取り込む</button>`} />` : html`<${Shelf} s=${s} kind=${which} list=${list} sources=${sources} onEdit=${setEdit} key=${which}
      right=${html`${which === 'salon' && html`<button class="btn ghost small" onClick=${() => setImp(true)}>表から取り込む</button>`}<button class="btn small" onClick=${() => setEdit({ status: 'todo' })}><${Icon} name="plus" size="14" /> 追加</button>`}
      empty=${which === 'salon'
        ? html`<${Empty} icon="🗂" title="尾原サロンのアーカイブ" text="「講義対談まとめ」の表を貼り付けると、講義・対談を本棚のように並べて、見たもの・学習メモ・フォーカスを残せます。"
            action=${html`<div class="row-c"><button class="btn" onClick=${() => setImp(true)}>表から取り込む</button><a class="btn ghost" href="https://community.camp-fire.jp/projects/67985/activities#menu" target="_blank" rel="noopener noreferrer">サロンを開く ↗</a></div>`} />`
        : html`<${Empty} icon="🎥" title="オンライン講座" text="ハンズオンやセミナーのアーカイブ動画・資料のリンクを、講座ごとにまとめます。学習メモも残せます。"
            action=${html`<button class="btn" onClick=${() => setEdit({ status: 'todo' })}>講座を追加</button>`} />`} />`}
    ${edit && html`<${ItemModal} value=${edit} kind=${which} cats=${cats} sources=${sources} onClose=${() => setEdit(null)} />`}
    ${imp && html`<${SalonImport} list=${salon} onClose=${() => setImp(false)} />`}`
}

function SalonImport({ list, onClose }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const parsed = useMemo(() => { if (!text.trim()) return null; try { return { rows: parseSalon(text) } } catch (e) { return { err: e.message } } }, [text])
  // 講義ライブラリから入れた行（ext_id 'cf:…'）とも、番号（T-123 など）か CAMPFIRE のページで突き合わせる
  const act = u => (String(u || '').match(/activities\/(\d+)/) || [])[1]
  const have = new Set(list.flatMap(x => [x.ext_id, x.data?.no && 'n:' + x.data.no, act(x.url) && 'a:' + act(x.url)].filter(Boolean)))
  const known = r => have.has(r.ext_id) || (r.data?.no && have.has('n:' + r.data.no)) || (act(r.url) && have.has('a:' + act(r.url)))
  const fresh = parsed?.rows?.filter(r => !known(r)) || []
  const run = async () => {
    setBusy(true)
    // 表の ext_id で入れた行は表の値で更新する（メモ・状態・ピンは残る）。講義ライブラリから入れた行は要点やテーマを持つので触らず、新しい回だけ足す
    const lib = list.some(x => (x.ext_id || '').startsWith('cf:'))
    const ok = await api.upsert(T, lib ? fresh : parsed.rows, KEY)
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

/* ---------- 回：見た・見ていない・見なきゃのチェック、メモ、添付 ---------- */
const EP = [['todo', '未視聴'], ['doing', '要チェック'], ['done', '視聴済み'], ['skip', '見ない']]
const EP_COLOR = { todo: 'var(--s7)', doing: 'var(--critical)', done: 'var(--s3)', skip: 'var(--muted)' }
const epStatus = e => (EP.some(x => x[0] === e.status) ? e.status : 'todo')
const WDS = '日月火水木金土'
// 配信のペース（「毎週水曜」「隔週」など）から、前後4週の配信日を出す。曜日がわからないときは、ログの最新回の曜日を使う
function slotsOf(p, eps, today) {
  const c = p.data?.cadence || '', m = c.match(/([日月火水木金土])曜/)
  // 毎日・平日の番組：先の1週間だけ（過去の日を全部並べると多すぎる）
  if (/毎日|平日/.test(c)) { const out = []; for (let k = 1; k <= 7; k++) { const d = addDays(keyToDate(today), k); if (/平日/.test(c) && (d.getDay() === 0 || d.getDay() === 6)) continue; out.push(dayKey(d)) } return out }
  const step = /隔週/.test(c) ? 14 : /毎週|週/.test(c) || m ? 7 : 0
  if (!step) return []
  const last = eps.map(e => e.date).filter(Boolean).sort().pop()
  const wd = m ? WDS.indexOf(m[1]) : last ? keyToDate(last).getDay() : -1
  if (wd < 0) return []
  const t0 = keyToDate(today), out = []
  const base = new Date(t0); base.setDate(base.getDate() - ((base.getDay() - wd + 7) % 7)) // 今日以前で一番近いその曜日
  if (step === 14 && last) { const diff = Math.round((base - keyToDate(last)) / 864e5); if (((diff % 14) + 14) % 14 === 7) base.setDate(base.getDate() + 7) }
  for (let k = -4; k <= 4; k++) { const d = new Date(base); d.setDate(d.getDate() + k * step); if (Math.abs((d - t0) / 864e5) <= 28) out.push(dayKey(d)) }
  return [...new Set(out)]
}
const near = (a, b, n = 3) => Math.abs((keyToDate(a) - keyToDate(b)) / 864e5) <= n
const isOneDrive = u => /1drv\.ms|onedrive|sharepoint\.com/i.test(u)

const durText = sec => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分` }
const agoText = iso => { if (!iso) return ''; const h = (Date.now() - Date.parse(iso)) / 3600e3; return h < 1 ? 'さっき' : h < 24 ? `${Math.floor(h)}時間前` : `${Math.floor(h / 24)}日前` }
// 番組カードの「Web から」の1行
function FeedLine({ p, n }) {
  const d = p.data || {}
  if (!d.feed) return html`<small class="muted ep-feed off">🌐 ${canFeed(p) ? '番組の URL から回を取ります（次の更新で）' : '回の取得元なし'}</small>`
  if (d.feed_error) return html`<small class="ep-feed err" title=${d.feed_error}>⚠ Web から取れませんでした（${agoText(d.feed_at)}）</small>`
  return html`<small class="muted ep-feed">🌐 ${feedLabel(d.feed)}から ${n}回${d.feed_at ? `・${agoText(d.feed_at)}に確認` : ''}</small>`
}

// 回の取得元：Apple Podcasts を探して選ぶ／RSS・YouTube の URL を入れる。プレビューしてから保存 → すぐ取ってくる
function FeedModal({ p, onClose }) {
  const d = p.data || {}
  const [term, setTerm] = useState(p.title), [res, setRes] = useState(null)
  const [feed, setFeed] = useState(d.feed || ''), [filter, setFilter] = useState(d.feed_filter || '')
  const [pv, setPv] = useState(null), [busy, setBusy] = useState('')
  const demo = S.backend?.demo
  const run = async (what, f) => { setBusy(what); try { await f() } catch (e) { toast(e.message || String(e), 'error') } setBusy('') }
  const find = () => run('search', async () => setRes(await searchPodcasts(term.trim())))
  const check = (fd = feed) => run('preview', async () => setPv(await previewFeed(fd.trim(), filter.trim())))
  const pick = r => { const f = `apple:${r.id}`; setFeed(f); setPv(null); check(f) }
  const save = async () => {
    const f = feed.trim()
    await api.update(T, p.id, { data: { ...(p.data || {}), feed: f, feed_filter: filter.trim(), feed_error: null, feed_at: null } })
    onClose()
    if (f) { toast('回を取りに行っています…'); refreshEpisodes(p.id) }
  }
  return html`<${Modal} title=${`回の取得元：${p.title}`} wide onClose=${onClose}
    footer=${html`${d.feed && html`<button class="btn ghost" onClick=${() => { setFeed(''); setPv(null) }}>取得元を外す</button>`}<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>やめる</button><button class="btn" disabled=${demo || !!busy} onClick=${save}>保存して回を取ってくる</button>`}>
    ${demo && html`<p class="hint">デモでは Web に出ません。ログインすると使えます。</p>`}
    <p class="hint">ここに書いた取得元から、すべての回（タイトル・配信日・内容）を取り込みます。毎朝 3:00 と、番組タブを開いたときに新しい回を足します。自分でつけた状態・メモ・添付は変わりません。</p>
    <h4 class="ep-h">Podcast を探す（Apple Podcasts）</h4>
    <div class="row-c ep-feed-row"><input class="field-in" value=${term} onInput=${e => setTerm(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && find()} placeholder="番組名" />
      <button class="btn soft" disabled=${demo || !term.trim() || !!busy} onClick=${find}>${busy === 'search' ? '探しています…' : '探す'}</button></div>
    ${res && (res.length ? html`<div class="ep-pods">${res.map(r => html`<button class=${cls('ep-pod', feed === `apple:${r.id}` && 'on')} onClick=${() => pick(r)}>
        ${r.image && html`<img src=${r.image} alt="" loading="lazy" />`}<span><b>${r.name}</b><small class="muted">${[r.artist, r.count && `${r.count}回`].filter(Boolean).join('・')}</small></span></button>`)}</div>`
      : html`<p class="hint">見つかりませんでした。YouTube の番組なら、下にチャンネルの URL を入れてください。</p>`)}
    <h4 class="ep-h">取得元</h4>
    <label class="field"><span>TVer・NewsPicks の番組ページ、Apple Podcasts・RSS、YouTube のチャンネルか再生リストの URL（1行に1つ。複数を合わせられます）</span>
      <textarea rows="3" value=${feed} onInput=${e => { setFeed(e.target.value); setPv(null) }} placeholder=${'例：https://tver.jp/series/sr…\nhttps://newspicks.com/movie-series/87/\nhttps://podcasts.apple.com/jp/podcast/…/id1450522865'}></textarea></label>
    <label class="field"><span>タイトルでしぼる（任意・| で区切る）</span>
      <input value=${filter} onInput=${e => { setFilter(e.target.value); setPv(null) }} placeholder="例：OCHIAI|落合陽一（チャンネルの中の一部の番組だけ取るとき）" /></label>
    <p class="hint">空のままなら、番組の URL・リンクのうち読めるものを使います。TVer は配信中の回（多くは最近1〜2週間）を取り、毎日足していくので回がたまっていきます。NewsPicks は動画シリーズの全回です。YouTube は新しい 15 本と、自分が見た動画（デジタルで取り込んだ視聴履歴）。Spotify の URL からは読めません（同じ番組を Apple Podcasts で探してください）。</p>
    <div class="ep-bulk"><button class="btn soft" disabled=${demo || !feed.trim() || !!busy} onClick=${() => check()}>${busy === 'preview' ? '確かめています…' : 'プレビュー'}</button>
      ${pv && html`<span class="muted small">「${pv.title}」${pv.count}回${pv.count !== pv.total ? `（全 ${pv.total} 回のうち）` : ''}${pv.errors?.length ? `・取れなかった取得元：${pv.errors.join(' / ')}` : ''}</span>`}</div>
    ${pv && pv.items.length > 0 && html`<div class="card ep-list ep-pv">${pv.items.map(x => html`<div class="ep-row"><div class="ep-main"><span class="ep-date">${x.date ? fmtDate(x.date, false) : ''}</span><span class="ep-title"><b>${x.title}</b></span></div></div>`)}</div>`}
  <//>`
}

function StatusChips({ e }) {
  const cur = epStatus(e)
  return html`<div class="ep-chips" onClick=${ev => ev.stopPropagation()}>${EP.map(([k, l]) => html`<button class=${cls('ep-chip', cur === k && 'on')} style=${{ '--c': EP_COLOR[k] }} onClick=${() => cur !== k && api.update(T, e.id, { status: k })}>${l}</button>`)}</div>`
}
function Attachments({ e }) {
  const files = e.data?.files || [], links = e.links || []
  const [url, setUrl] = useState(''), [label, setLabel] = useState(''), [busy, setBusy] = useState('')
  const setData = d => api.update(T, e.id, { data: { ...(e.data || {}), ...d } })
  const add = async list => {
    const out = [...files]
    for (const f of list) { setBusy(`${f.name} を送っています…`); try { out.push(await uploadFile(f, `learn/${e.id}`)) } catch (err) { toast(`${f.name}：${err.message || err}`, 'error') } }
    setBusy(''); if (out.length !== files.length) setData({ files: out })
  }
  const delFile = async f => { if (!confirm(`「${f.name}」を消しますか？`)) return; try { await removeFile(f) } catch (err) { console.error(err) } setData({ files: files.filter(x => x.path !== f.path) }) }
  const addLink = () => { const u = url.trim(); if (!/^https?:\/\//.test(u)) return toast('https:// から始まる URL を入れてください', 'error'); api.update(T, e.id, { links: [...links, { label: label.trim() || (isOneDrive(u) ? 'メモ（OneDrive）' : ''), url: u }] }); setUrl(''); setLabel('') }
  const delLink = i => api.update(T, e.id, { links: links.filter((_, j) => j !== i) })
  return html`<div class="ep-att">
    <div class="ep-att-list">
      ${files.map(f => html`<span class="pill ep-file"><button class="link" onClick=${() => openFile(f).catch(err => toast(err.message || String(err), 'error'))} title=${f.name}>📎 ${f.name}</button><small class="muted">${sizeText(f.size)}</small><button class="x" onClick=${() => delFile(f)} aria-label="消す">×</button></span>`)}
      ${links.map((l, i) => html`<span class="pill ep-file"><a href=${l.url} target="_blank" rel="noopener noreferrer">🔗 ${linkLabel(l)}</a><button class="x" onClick=${() => delLink(i)} aria-label="消す">×</button></span>`)}
      ${!files.length && !links.length && html`<span class="muted small">添付はまだありません</span>`}
    </div>
    <div class="ep-att-add">
      <label class="btn small ghost">📎 ファイルを添付<input type="file" multiple hidden onChange=${ev => { add([...ev.target.files]); ev.target.value = '' }} /></label>
      <input class="ep-url" placeholder="OneDrive などのリンク（https://…）" value=${url} onInput=${ev => setUrl(ev.target.value)} onKeyDown=${ev => ev.key === 'Enter' && !ev.isComposing && addLink()} />
      <input class="ep-lab" placeholder="名前（任意）" value=${label} onInput=${ev => setLabel(ev.target.value)} onKeyDown=${ev => ev.key === 'Enter' && !ev.isComposing && addLink()} />
      <button class="btn small soft" disabled=${!url.trim()} onClick=${addLink}>リンクを追加</button>
      ${busy && html`<span class="muted small">${busy}</span>`}
    </div>
  </div>`
}
function EpRow({ e, prog, showProg, onEdit, openId, setOpenId }) {
  const open = openId === e.id
  const [note, setNote] = useState(e.note || '')
  useEffect(() => setNote(e.note || ''), [e.id, e.note])
  const saveNote = () => { if (note !== (e.note || '')) api.update(T, e.id, { note }) }
  const nAtt = (e.data?.files?.length || 0) + (e.links?.length || 0)
  const fut = e.date && e.date > todayKey()
  return html`<div class=${cls('ep-row', open && 'open', 'st-' + epStatus(e))} style=${{ '--c': EP_COLOR[epStatus(e)] }}>
    <div class="ep-main" onClick=${() => setOpenId(open ? '' : e.id)}>
      <span class="ep-date">${e.date ? fmtDate(e.date, false) : '日付なし'}${fut ? html`<small>予定</small>` : e.data?.date_is_watched ? html`<small>視聴日</small>` : ''}</span>
      <span class="ep-title"><b>${e.title}</b>
        <small class="muted">${[showProg && prog?.title, e.subtitle, e.data?.duration && durText(e.data.duration), e.data?.auto && '自動で見つけた回', e.data?.from === 'history' && `視聴履歴（${e.source}）`].filter(Boolean).join('・')}</small>
        ${!open && e.note && html`<small class="sh-note">📝 ${e.note.split('\n')[0]}</small>`}</span>
      <span class="ep-meta">${nAtt ? html`<span class="muted small" title="添付">📎${nAtt}</span>` : ''}${e.rating ? html`<${Stars} value=${e.rating} size="11px" />` : ''}</span>
      <${StatusChips} e=${e} />
    </div>
    ${open && html`<div class="ep-body">
      ${e.data?.summary && html`<p class="ep-sum"><span class="muted small">内容</span> ${e.data.summary}</p>`}
      <label class="field"><span>メモ（内容・学んだこと・次にやること）</span><textarea rows="5" value=${note} onInput=${ev => setNote(ev.target.value)} onBlur=${saveNote} placeholder="この回の内容や気づき。入力欄から出ると保存されます"></textarea></label>
      <${Attachments} e=${e} />
      <div class="ep-foot"><button class="btn small ghost" onClick=${() => { saveNote(); onEdit(e) }}>詳しく編集（タイトル・日付・評価）</button><span style="flex:1"></span>${e.data?.audio && e.data.audio !== e.url && html`<a class="btn small ghost sh-open" href=${e.data.audio} target="_blank" rel="noopener noreferrer">🎧 音声 ↗</a>`}${linkOf(e) && html`<${Open} x=${e} label="回のページを開く" />`}</div>
    </div>`}
  </div>`
}
function SlotRow({ d, fut, onAdd }) {
  return html`<div class=${cls('ep-row ep-slot', fut && 'fut')}><div class="ep-main" onClick=${onAdd}>
    <span class="ep-date">${fmtDate(d, false)}<small>${WDS[keyToDate(d).getDay()]}曜</small></span>
    <span class="ep-title muted">${fut ? 'この日の回（予定）' : 'この日の回はまだ登録されていません'}</span>
    <button class="btn small ghost" onClick=${ev => { ev.stopPropagation(); onAdd() }}>＋ 回を登録</button></div></div>`
}

export function MediaTab({ s }) {
  const programs = items(s, 'program').sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || cmp(a.created_at, b.created_at) || a.title.localeCompare(b.title, 'ja')), episodes = items(s, 'episode')
  const [edit, setEdit] = useState(null) // { kind, value }
  const [open, setOpen] = useLocal('learn.media.open', '')
  const [q, setQ] = useState('')
  const [st, setSt] = useLocal('learn.media.st2', 'all')
  const [openId, setOpenId] = useState('')
  const [hShow, setHShow] = useState(20)
  const [ser, setSer] = useState('') // 選んだ番組の中のシリーズ
  const [show, setShow] = useState(150) // 長い一覧は少しずつ
  const [feedP, setFeedP] = useState(null) // 回の取得元を編集中の番組
  const [busy, setBusy] = useState('') // Web から取っている番組（'all' はぜんぶ）
  const [bulk, setBulk] = useState('done'), [until, setUntil] = useState('')
  const h = useWebHistory()
  const today = todayKey()
  const sources = [...new Set(programs.map(x => x.source).filter(Boolean))]
  const pcats = [...new Set(programs.map(x => x.category).filter(Boolean))]
  const ecats = [...new Set(episodes.map(x => x.category).filter(Boolean))]
  const prog = id => programs.find(p => p.id === id)
  const views = useMemo(() => (h.watches ? viewsOf(h) : null), [h.watches, h.media])
  const byProg = useMemo(() => {
    const out = {}; if (!views) return out
    for (const p of programs) { const f = matcherOf(p); out[p.id] = f ? views.filter(f).sort((a, b) => dcmp(a.last, b.last)) : [] }
    return out
  }, [views, programs])
  const logged = new Set(episodes.map(e => e.ext_id).filter(Boolean))
  const toLog = (p, v) => api.add(T, { kind: 'episode', ext_id: v.key, parent_id: p.id, title: v.title, subtitle: v.channel, source: SRC_LABEL[v.src] || v.src, category: p.category || '', url: v.url, date: v.last, status: 'done', note: '', links: [], data: { from: 'history', first: v.first } })
  const togglePin = x => api.update(T, x.id, { pinned: !x.pinned })
  useEffect(() => { autoRefresh(programs) }, [programs.length])
  useEffect(() => { setSer(''); setShow(150) }, [open])
  useEffect(() => setShow(150), [q, st, ser])
  const pull = async id => { if (busy) return; setBusy(id || 'all'); await refreshEpisodes(id); setBusy('') }
  const hasFeed = programs.some(canFeed)
  const newEp = (p, d) => setEdit({ kind: 'episode', value: { parent_id: p.id, category: p.category, source: p.source, date: d || today, status: d && d > today ? 'doing' : 'todo' } })
  const editEp = e => setEdit({ kind: 'episode', value: e })
  if (!programs.length) return html`<${Empty} icon="🎧" title="毎週の番組" text="COTEN RADIO・NewsPicks など、毎週聴いたり見たりしている番組を登録すると、回ごとに内容と自分の学びをログに残せます。"
    action=${html`<div class="row-c"><button class="btn" onClick=${() => setEdit({ kind: 'program', value: {} })}>番組を登録</button></div>`} />
    ${edit && html`<${ItemModal} value=${edit.value} kind=${edit.kind} cats=${pcats} sources=${sources} onClose=${() => setEdit(null)} />`}`
  const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)
  const ql = q.toLowerCase()
  const hit = e => (st === 'all' || epStatus(e) === st) && (!open || !ser || seriesOf(e.title) === ser) && (!q || `${e.title} ${e.subtitle} ${e.note} ${e.data?.summary || ''} ${prog(e.parent_id)?.title || ''} ${(e.data?.files || []).map(f => f.name).join(' ')}`.toLowerCase().includes(ql))
  const rowProps = { onEdit: editEp, openId, setOpenId }
  const openP = open && prog(open)
  // 選んだ番組：予定（これから）と過去。配信のペースから出した日で、回がまだない日は空きの行
  let body
  if (openP) {
    const eps = episodes.filter(e => e.parent_id === open)
    const slots = ser ? [] : slotsOf(openP, eps, today).filter(d => !eps.some(e => e.date && near(e.date, d)))
    // シリーズ（タイトルの【…編】）ごとの数。新しいシリーズから
    const sers = Object.values(eps.reduce((m, e) => { const k = seriesOf(e.title); if (!k) return m; const o = (m[k] ||= { k, n: 0, done: 0, last: '' }); o.n++; if (epStatus(e) === 'done') o.done++; if ((e.date || '') > o.last) o.last = e.date || ''; return m }, {})).sort((a, b) => dcmp(a.last, b.last))
    const shown = eps.filter(hit)
    const applyBulk = () => {
      const lab = EP.find(x => x[0] === bulk)[1]
      const target = shown.filter(e => epStatus(e) !== bulk && (!until || (e.date && e.date <= until)))
      if (!target.length) return toast('変える回はありません')
      if (!confirm(`${until ? `${fmtDate(until)} までの` : '表示中の'}${target.length}回を「${lab}」にしますか？`)) return
      api.updateMany(T, target.map(e => e.id), { status: bulk }); toast(`${target.length}回を「${lab}」にしました`)
    }
    const futEps = eps.filter(e => e.date && e.date > today).filter(hit)
    const pastEps = eps.filter(e => !e.date || e.date <= today).filter(hit)
    const futRows = [...futEps.map(e => ({ d: e.date, e })), ...(st === 'all' && !q ? slots.filter(d => d > today).map(d => ({ d })) : [])].sort((a, b) => cmp(a.d, b.d))
    const pastRows = [...pastEps.map(e => ({ d: e.date, e })), ...(st === 'all' && !q ? slots.filter(d => d <= today).map(d => ({ d })) : [])].sort((a, b) => dcmp(a.d, b.d) || dcmp(a.e?.created_at, b.e?.created_at))
    const row = r => (r.e ? html`<${EpRow} key=${r.e.id} e=${r.e} prog=${openP} ...${rowProps} />` : html`<${SlotRow} key=${r.d} d=${r.d} fut=${r.d > today} onAdd=${() => newEp(openP, r.d)} />`)
    body = html`
      <div class="ep-head"><div><b>${openP.title}</b><small class="muted">${[openP.source, openP.data?.cadence, openP.subtitle].filter(Boolean).join('・')}</small><${FeedLine} p=${openP} n=${eps.filter(e => e.data?.feed).length} /></div>
        <span style="flex:1"></span>
        <button class="btn small ghost" onClick=${() => setFeedP(openP)}>🌐 回の取得元</button>
        ${canFeed(openP) && html`<button class="btn small ghost" disabled=${!!busy} onClick=${() => pull(openP.id)}>${busy === openP.id ? '取っています…' : 'Web から更新'}</button>`}
        <button class="btn small soft" onClick=${() => newEp(openP)}>＋ 回を追加</button><button class="link" onClick=${() => setOpen('')}>すべての番組</button></div>
      ${openP.data?.feed_error && html`<p class="hint ep-err">⚠ ${openP.data.feed_error}</p>`}
      ${sers.length > 1 && html`<div class="ep-series"><button class=${cls('ep-ser', !ser && 'on')} onClick=${() => setSer('')}>すべて <small>${eps.length}</small></button>${sers.map(x => html`<button class=${cls('ep-ser', ser === x.k && 'on', x.done === x.n && 'all')} onClick=${() => setSer(ser === x.k ? '' : x.k)} title=${`${x.k}：視聴済み ${x.done}/${x.n}`}>${x.k} <small>${x.done ? `${x.done}/` : ''}${x.n}</small></button>`)}</div>`}
      ${shown.length > 0 && html`<div class="ep-bulk"><span class="muted small">まとめて：</span>
        <select value=${bulk} onChange=${e => setBulk(e.target.value)} style="width:auto">${EP.map(([k, l]) => html`<option value=${k}>「${l}」にする</option>`)}</select>
        <span class="muted small">対象</span><select value=${until ? 'until' : 'all'} onChange=${e => setUntil(e.target.value === 'until' ? today : '')} style="width:auto"><option value="all">表示中の ${shown.length}回</option><option value="until">この日までの回</option></select>
        ${until && html`<input type="date" value=${until} onInput=${e => setUntil(e.target.value || today)} style="width:auto" />`}
        <button class="btn small soft" onClick=${applyBulk}>適用</button></div>`}
      <h3 class="ep-h">これから（予定）</h3>
      ${futRows.length ? html`<div class="card ep-list">${futRows.map(row)}</div>` : html`<p class="hint">予定の回はありません。${openP.data?.cadence ? '' : '番組の「編集」で配信のペース（例：毎週水曜）を入れると、配信日が並びます。'}</p>`}
      <h3 class="ep-h">これまで</h3>
      ${pastRows.length ? html`<div class="card ep-list">${pastRows.slice(0, show).map(row)}
        ${pastRows.length > show && html`<div class="card-f"><button class="link" onClick=${() => setShow(n => n + 200)}>さらに表示（残り ${pastRows.length - show}）</button></div>`}</div>` : html`<p class="hint">${ser || q || st !== 'all' ? '合う回はありません。' : openP.data?.feed ? 'まだ回はありません。「Web から更新」で取ってきます。' : 'まだ回のログはありません。「🌐 回の取得元」を設定すると、Web からすべての回を取り込みます。'}</p>`}`
  } else {
    const must = episodes.filter(e => epStatus(e) === 'doing').sort((a, b) => cmp(a.date, b.date))
    const log = episodes.filter(hit).sort((a, b) => dcmp(a.date, b.date) || dcmp(a.created_at, b.created_at))
    const upcoming = programs.flatMap(p => { const eps = episodes.filter(e => e.parent_id === p.id); return slotsOf(p, eps, today).filter(d => d > today && d <= dayKey(addDays(new Date(), 7)) && !eps.some(e => e.date && near(e.date, d))).map(d => ({ p, d })) }).sort((a, b) => cmp(a.d, b.d))
    body = html`
      ${(must.length > 0 || upcoming.length > 0) && html`<div class="grid g-2 ep-top">
        <div><h3 class="ep-h">見なきゃ（要チェック）</h3>${must.length ? html`<div class="card ep-list">${must.map(e => html`<${EpRow} key=${e.id} e=${e} prog=${prog(e.parent_id)} showProg ...${rowProps} />`)}</div>` : html`<p class="hint">要チェックの回はありません。</p>`}</div>
        <div><h3 class="ep-h">この1週間の配信予定</h3>${upcoming.length ? html`<div class="card ep-list">${upcoming.map(({ p, d }) => html`<div class="ep-row ep-slot fut"><div class="ep-main" onClick=${() => setOpen(p.id)}><span class="ep-date">${fmtDate(d, false)}<small>${WDS[keyToDate(d).getDay()]}曜</small></span><span class="ep-title"><b>${p.title}</b><small class="muted">${p.data?.cadence || ''}</small></span><button class="btn small ghost" onClick=${ev => { ev.stopPropagation(); newEp(p, d) }}>＋ 回を登録</button></div></div>`)}</div>` : html`<p class="hint">配信のペースが入っている番組はありません。</p>`}</div>
      </div>`}
      <h3 class="ep-h">すべての回</h3>
      ${log.length ? html`<div class="card ep-list">${log.slice(0, show).map(e => html`<${EpRow} key=${e.id} e=${e} prog=${prog(e.parent_id)} showProg ...${rowProps} />`)}
        ${log.length > show && html`<div class="card-f"><button class="link" onClick=${() => setShow(n => n + 200)}>さらに表示（残り ${log.length - show}）</button></div>`}</div>`
        : html`<p class="hint">${q || st !== 'all' ? '合う回はありません。' : 'まだ回のログはありません。番組の「＋ 回を記録」から、聴いた回のタイトル・内容・学びを残せます。'}</p>`}`
  }
  const cnt = k => (open ? episodes.filter(e => e.parent_id === open) : episodes).filter(e => k === 'all' || epStatus(e) === k).length
  const hv = (open ? (byProg[open] || []).map(v => ({ v, p: prog(open) })) : programs.flatMap(p => (byProg[p.id] || []).map(v => ({ v, p })))).sort((a, b) => dcmp(a.v.last, b.v.last))
  const openHasRule = openP && matcherOf(openP)
  return html`
    <div class="sh-progs">
      ${programs.map(p => { const eps = episodes.filter(e => e.parent_id === p.id); const latest = eps.map(e => e.date).filter(Boolean).filter(d => d <= today).sort().pop()
        const vs = byProg[p.id] || [], v30 = vs.filter(v => v.last >= d30).length, n = k => eps.filter(e => epStatus(e) === k).length
        return html`<article class=${cls('sh-prog', open === p.id && 'on')} onClick=${() => { setOpen(open === p.id ? '' : p.id); setOpenId('') }}>
          <div class="sh-card-h"><b>${p.title}</b><${Pin} x=${p} onPin=${() => togglePin(p)} /></div>
          <small class="muted">${[p.source, p.category, p.data?.cadence].filter(Boolean).join('・')}</small>
          <div class="ep-counts">${[['doing', '要チェック'], ['todo', '未視聴'], ['done', '視聴済み']].map(([k, l]) => html`<span style=${{ '--c': EP_COLOR[k] }}><i></i>${l} ${n(k)}</span>`)}</div>
          <small class="muted">${latest ? `最新 ${fmtDate(latest)}` : 'まだログなし'}${vs.length ? `・視聴履歴 ${vs.length}本${v30 ? `（30日 ${v30}）` : ''}` : ''}</small>
          ${canFeed(p) && html`<${FeedLine} p=${p} n=${eps.filter(e => e.data?.feed).length} />`}
          ${p.links?.length > 0 && html`<div class="sh-links"><${Links} x=${p} /></div>`}
          <div class="sh-card-f"><button class="btn small ghost" onClick=${e => { e.stopPropagation(); setEdit({ kind: 'program', value: p }) }}>編集</button>
            <button class="btn small soft" onClick=${e => { e.stopPropagation(); newEp(p) }}>＋ 回を記録</button>
            <span style="flex:1"></span><${Open} x=${p} /></div>
        </article>` })}
      <button class="sh-prog sh-prog-add" onClick=${() => setEdit({ kind: 'program', value: {} })}><${Icon} name="plus" size="16" /> 番組を登録</button>
    </div>
    <div class="toolbar sh-tools">
      <input class="sh-q" type="search" placeholder="回のタイトル・内容・メモ・添付で検索" value=${q} onInput=${e => setQ(e.target.value)} />
      <${Tabs} small tabs=${[['all', `すべて ${cnt('all')}`], ...EP.map(([k, l]) => [k, `${l} ${cnt(k)}`])]} value=${st} onChange=${setSt} />
      ${hasFeed && !open && html`<button class="btn small ghost" disabled=${!!busy} onClick=${() => pull()} title="取得元のある番組すべてから、新しい回を取ってきます（毎朝 3:00 にも自動で動きます）">${busy === 'all' ? '取っています…' : '🌐 Web から回を更新'}</button>`}
    </div>
    ${body}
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
    ${edit && html`<${ItemModal} value=${edit.value} kind=${edit.kind} cats=${edit.kind === 'program' ? pcats : ecats} sources=${sources} onClose=${() => setEdit(null)} />`}
    ${feedP && html`<${FeedModal} p=${feedP} onClose=${() => setFeedP(null)} />`}`
}
