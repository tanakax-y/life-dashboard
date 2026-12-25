// 本棚：「未分類を自動で分ける」の確認画面
//   推定のしかた（強い順）：Web（Cコード・図書館の分類）→ 書名を読んだ推定（data.genre_hint）→ 書名のことば → 同じ著者 → これまでの分け方から学習
//   ジャンルごとに並べて見せ、チェックを外したり、ジャンルを選び直したりしてから付ける
import { html, useState, useMemo, useRef, cls } from '../lib.js'
import { api, toast } from '../store.js'
import { Modal } from '../ui.js'
import { guessGenre } from '../bookimport.js'
import { trainGenre, predictGenre, authorGenres, lookupWeb } from '../bookgenre.js'

const SRC = {
  web: ['Web', 'openBD の Cコードか、国立国会図書館の分類から'],
  hint: ['書名から推定', '書名を読んで推定したジャンル'],
  rule: ['ことば', '書名にあることば（「英語」「投資」など）から'],
  author: ['同じ著者', '同じ著者の本に付けたジャンルから'],
  learn: ['似た本', 'これまで分けた本の書名から学習した推定'],
}
const LEARN_ON = 0.7 // 似た本から：これ以上の確からしさなら最初からチェックを入れる

export function GenreReview({ books, all, cats, onClose }) {
  const [web, setWeb] = useState(() => new Map()) // id → { g, note }
  const [webRun, setWebRun] = useState(null) // { done, total } | null
  const [webMsg, setWebMsg] = useState('')
  const stopper = useRef(null)
  // 推定
  const props = useMemo(() => {
    const labeled = all.filter(b => b.category)
    const model = trainGenre(labeled), byAuthor = authorGenres(labeled)
    return books.map(b => {
      const w = web.get(b.id)
      if (w) return { b, g: w.g, src: 'web', note: w.note }
      const h = b.data?.genre_hint
      if (h) return { b, g: h, src: 'hint' }
      const r = guessGenre(b.title, b.data?.cc, b.data?.kind)
      if (r) return { b, g: r, src: 'rule' }
      const a = byAuthor.get((b.subtitle || '').trim())
      if (a) return { b, g: a, src: 'author' }
      const p = predictGenre(model, b.title)
      if (p && p.p >= 0.4) return { b, g: p.g, src: 'learn', p: p.p }
      return { b, g: '', src: '' }
    })
  }, [books, all, web])
  // 選び直したジャンルと、チェック
  const [pick, setPick] = useState(() => new Map()) // id → ジャンル（選び直したもの）
  const [off, setOff] = useState(() => new Set()) // チェックを外した本
  const [on, setOn] = useState(() => new Set()) // 最初は外れている本（確からしさが低い）に入れたチェック
  const genreOf = x => pick.get(x.b.id) ?? x.g
  const low = x => x.src === 'learn' && x.p < LEARN_ON && !pick.has(x.b.id)
  const checked = x => !!genreOf(x) && !off.has(x.b.id) && (!low(x) || on.has(x.b.id))
  const setCheck = (x, v) => {
    if (low(x)) setOn(s => { const n = new Set(s); v ? n.add(x.b.id) : n.delete(x.b.id); return n })
    setOff(s => { const n = new Set(s); v ? n.delete(x.b.id) : n.add(x.b.id); return n })
  }
  const choose = (x, g) => setPick(m => { const n = new Map(m); g ? n.set(x.b.id, g) : n.delete(x.b.id); return n })
  // ジャンルごとに（推定できなかった本は最後）
  const groups = useMemo(() => {
    const m = new Map()
    for (const x of props) { const g = genreOf(x); m.set(g, [...(m.get(g) || []), x]) }
    return [...m].sort((a, b) => (!a[0]) - (!b[0]) || b[1].length - a[1].length)
  }, [props, pick])
  const [openG, setOpenG] = useState(() => new Set())
  const sel = props.filter(checked)
  const srcN = props.reduce((m, x) => { m[x.src] = (m[x.src] || 0) + 1; return m }, {})
  const none = srcN[''] || 0
  const [busy, setBusy] = useState(false)
  const apply = async () => {
    const by = new Map()
    for (const x of sel) { const g = genreOf(x); by.set(g, [...(by.get(g) || []), x.b.id]) }
    setBusy(true)
    try { for (const [g, ids] of by) await api.updateMany('ld_list_items', ids, { category: g }); toast(`${sel.length}冊にジャンルを付けました`); onClose() }
    catch (e) { toast('付けられませんでした：' + (e.message || e)) }
    finally { setBusy(false) }
  }
  const lookup = async () => {
    const targets = props.filter(x => x.src !== 'web' && x.src !== 'hint').map(x => x.b)
    if (!targets.length) { setWebMsg('Web で調べる本はありません'); return }
    const ac = new AbortController(); stopper.current = ac
    setWebRun({ done: 0, total: targets.length }); setWebMsg('')
    const r = await lookupWeb(targets, { signal: ac.signal, onStep: (done, total) => setWebRun({ done, total }) })
    setWebRun(null); stopper.current = null
    setWeb(m => new Map([...m, ...r.found]))
    setWebMsg(`${r.found.size}冊の分類がわかりました${r.reason ? `（${r.reason}。途中で止めました）` : r.stopped ? '（途中で止めました）' : ''}`)
  }
  const gHead = (g, xs) => {
    const n = xs.filter(checked).length, isOpen = openG.has(g) || xs.length <= 6
    return html`<div class="gr-gh">
      ${g ? html`<input type="checkbox" checked=${n === xs.length} indeterminate=${n > 0 && n < xs.length} onChange=${e => xs.forEach(x => setCheck(x, e.target.checked))} title="このジャンルの本をまとめて選ぶ・外す" />` : ''}
      <b>${g || '推定できなかった本'}</b><small class="muted">${g ? `${n} / ${xs.length}冊` : `${xs.length}冊（ジャンルを選べば付けられます）`}</small>
      ${xs.length > 6 && html`<button class="btn small ghost" onClick=${() => setOpenG(s => { const k = new Set(s); k.has(g) ? k.delete(g) : k.add(g); return k })}>${isOpen ? 'たたむ' : 'すべて見る'}</button>`}
    </div>`
  }
  const row = x => html`<div class=${cls('gr-row', !checked(x) && 'off')} key=${x.b.id}>
    <input type="checkbox" checked=${checked(x)} disabled=${!genreOf(x)} onChange=${e => setCheck(x, e.target.checked)} />
    <span class="gr-t" title=${x.b.title}>${x.b.title}${x.b.subtitle ? html`<small class="muted">／${x.b.subtitle}</small>` : ''}</span>
    ${x.src && html`<span class=${cls('gr-src', x.src)} title=${SRC[x.src][1] + (x.note ? `（${x.note}）` : '')}>${SRC[x.src][0]}${x.src === 'learn' ? ` ${Math.round(x.p * 100)}%` : ''}</span>`}
    <select value=${genreOf(x)} onChange=${e => choose(x, e.target.value)}>
      <option value="">（なし）</option>${cats.map(c => html`<option value=${c} selected=${c === genreOf(x)}>${c}</option>`)}
    </select>
  </div>`
  return html`<${Modal} wide title=${`未分類 ${books.length}冊を分ける`} onClose=${onClose} footer=${html`
      <span class="muted small">${sel.length}冊を選んでいます</span><span style="flex:1"></span>
      <button class="btn ghost" onClick=${onClose}>閉じる</button>
      <button class="btn" disabled=${!sel.length || busy} onClick=${apply}>${busy ? '付けています…' : `選んだ ${sel.length}冊に付ける`}</button>`}>
    <p class="muted small">推定したジャンルを、ジャンルごとに並べました。違う本はチェックを外すか、右のジャンルを選び直してください。「似た本」の推定は確からしさ ${LEARN_ON * 100}% 未満だと、最初はチェックを外しています。</p>
    <div class="gr-sum">${Object.keys(SRC).filter(k => srcN[k]).map(k => html`<span class=${cls('gr-src', k)} title=${SRC[k][1]}>${SRC[k][0]} ${srcN[k]}冊</span>`)}
      ${none > 0 && html`<span class="muted small">推定できず ${none}冊</span>`}</div>
    <div class="gr-web">
      ${webRun ? html`<span class="small">Web で調べています… ${webRun.done} / ${webRun.total}</span><button class="btn small ghost" onClick=${() => stopper.current?.abort()}>止める</button>`
      : html`<button class="btn small ghost" onClick=${lookup} title="ISBN のある本は openBD の Cコード、ほかは国立国会図書館サーチで書名から分類（NDC）を引きます。1冊ずつたずねるので時間がかかります。調べた結果はこの端末に覚えておきます">🌐 Web で調べる（国立国会図書館・openBD）</button>`}
      ${webMsg && html`<span class="muted small">${webMsg}</span>`}
    </div>
    <div class="gr-list">${groups.map(([g, xs]) => html`<section class="gr-g" key=${g || '-'}>${gHead(g, xs)}${(openG.has(g) || xs.length <= 6 ? xs : xs.slice(0, 6)).map(row)}</section>`)}</div>
  <//>`
}
