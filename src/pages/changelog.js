// 更新履歴：このアプリに入った変更（GitHub の main）を新しい順に
// 前は「設定」の中にあったが、設定ではないので独立させた（古いリンク #/settings/changelog はここへ）
import { html, useState, useEffect, fmtDate, cls, keyToDate } from '../lib.js'
import { Card, PageHead, Pill } from '../ui.js'
import { Icon } from '../icons.js'

export function Changelog() {
  return html`<div class="page narrow">
    <${PageHead} title="更新履歴" sub="このアプリに入った変更です（新しい順）。項目を押すと詳しい説明が開きます" />
    <${ChangelogList} />
  </div>`
}

// 更新履歴：このアプリの変更（GitHub の main に入った変更）を新しい順に。リポジトリは公開なので、ログインなしで読める
const REPO = 'tanakax-y/life-dashboard'
const CL_KEY = 'ld:changelog', CL_SEEN = 'ld:changelog.seen'
function ChangelogList() {
  const [st, setSt] = useState(() => { try { return JSON.parse(localStorage.getItem(CL_KEY)) } catch { return null } })
  const [err, setErr] = useState('')
  const [n, setN] = useState(20)
  const [open, setOpen] = useState({})
  const [seen] = useState(() => localStorage.getItem(CL_SEEN) || '')
  const load = async (force) => {
    if (!force && st?.at && Date.now() - st.at < 36e5) return
    setErr('')
    try {
      const pages = await Promise.all([1, 2, 3].map(p => fetch(`https://api.github.com/repos/${REPO}/commits?sha=main&per_page=100&page=${p}`).then(r => { if (!r.ok) throw new Error(r.status === 403 ? 'GitHub の読み込み回数の上限です。1時間ほどあとに読み直してください' : `GitHub から読めませんでした（${r.status}）`); return r.json() })))
      const list = pages.flat().filter(c => c.parents?.length < 2).map(c => {
        const msg = c.commit.message.replace(/\n*Co-Authored-By:[\s\S]*$/i, '').replace(/\n*Claude-Session:.*$/m, '').trim()
        const [head, ...rest] = msg.split('\n')
        return { sha: c.sha.slice(0, 7), at: c.commit.committer.date, head, body: rest.join('\n').trim() }
      }).filter(c => !/^(WIP|Merge)/.test(c.head))
      const v = { at: Date.now(), list }
      setSt(v); try { localStorage.setItem(CL_KEY, JSON.stringify(v)) } catch {}
    } catch (e) { setErr(e.message || String(e)) }
  }
  useEffect(() => { load() }, [])
  // 開いたときに、いちばん新しい変更を「見た」にする（次に開いたときに、それより新しいものに印）
  useEffect(() => { if (st?.list?.[0]) localStorage.setItem(CL_SEEN, st.list[0].at) }, [st])
  const list = st?.list || []
  const fresh = seen ? list.filter(c => c.at > seen).length : 0
  const days = []
  for (const c of list.slice(0, n)) {
    const d = new Date(c.at), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const last = days[days.length - 1]
    if (last?.k === k) last.items.push(c); else days.push({ k, items: [c] })
  }
  const split = h => { const i = h.indexOf('：'); return i > 0 && i < 24 ? [h.slice(0, i), h.slice(i + 1)] : ['', h] }
  return html`<${Card} title=${fresh ? `前に見たあとの変更 ${fresh}件` : '変更の一覧'} id="cl-list"
    right=${html`<button class="icon-btn" onClick=${() => load(true)} title="読み直す" aria-label="読み直す"><${Icon} name="refresh" /></button>`}>
    ${err && html`<p class="small" style="color:var(--critical)">${err}</p>`}
    ${!st && !err ? html`<div class="loading small">読み込み中…</div>` : html`
    <div class="cl">${days.map(({ k, items }) => html`<section>
      <h4 class="cl-d">${fmtDate(k)}（${'日月火水木金土'[keyToDate(k).getDay()]}）</h4>
      <ul>${items.map(c => { const [tag, text] = split(c.head), d = new Date(c.at); return html`<li class=${cls(seen && c.at > seen && 'new')}>
        <button class="cl-i" onClick=${() => setOpen({ ...open, [c.sha]: !open[c.sha] })} aria-expanded=${!!open[c.sha]}>
          <time>${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}</time>
          <span>${tag && html`<${Pill}>${tag}<//>`} ${open[c.sha] ? text : text.split('。')[0] + (text.includes('。') && text.split('。')[1] ? '…' : '')}</span>
        </button>
        ${open[c.sha] && c.body && html`<p class="cl-b">${c.body}</p>`}
      </li>` })}</ul></section>`)}</div>
    ${list.length > n && html`<button class="btn small ghost" onClick=${() => setN(n + 30)}>もっと見る（あと${list.length - n}件）</button>`}`}
  <//>`
}
