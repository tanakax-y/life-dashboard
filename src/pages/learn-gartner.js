// 学び → Gartner：チャットで作った「セミナー学習ノート」（1枚の HTML）を、この画面の中にそのまま表示する
//   ・ファイルは本人だけが読める ld_learn_files に置き、設定 gartnerFile にその id を持つ
//   ・ページが自分で残すノート（localStorage）は、この端末のこのアプリの中に残る（ページの「書き出す／読み込む」で移せる）
import { html, useState, useEffect, useRef, uuid } from '../lib.js'
import { api, sb, S, toast } from '../store.js'
import { Empty } from '../ui.js'

const MAX = 8 * 1024 * 1024 // 1ファイル 8MB まで
const demoKey = id => `ld:learnfile:${id}`

async function putFile(file, id) {
  const body = await file.text(), row = { name: file.name, content_type: file.type || 'text/html', body, size: file.size, updated_at: new Date().toISOString() }
  if (S.backend.demo) { const k = id || uuid(); localStorage.setItem(demoKey(k), JSON.stringify(row)); return k }
  if (id) { const { error } = await sb.from('ld_learn_files').update(row).eq('id', id); if (error) throw error; return id }
  const { data, error } = await sb.from('ld_learn_files').insert(row).select('id').single(); if (error) throw error
  return data.id
}
async function getFile(id) {
  if (S.backend.demo) { const x = JSON.parse(localStorage.getItem(demoKey(id)) || 'null'); if (!x) throw new Error('ファイルが見つかりません'); return x }
  const { data, error } = await sb.from('ld_learn_files').select('body,content_type').eq('id', id).single(); if (error) throw error
  return data
}
const kb = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.ceil(n / 1024)}KB`)

export function GartnerTab({ s }) {
  const id = s.profile.settings?.gartnerFile || ''
  const [url, setUrl] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const file = useRef(null)
  useEffect(() => {
    if (!id) { setUrl(''); return }
    let u = '', dead = false
    setErr(''); setUrl('')
    getFile(id).then(f => { if (dead) return; u = URL.createObjectURL(new Blob([f.body], { type: `${f.content_type || 'text/html'};charset=utf-8` })); setUrl(u) })
      .catch(e => !dead && setErr(e.message || String(e)))
    return () => { dead = true; if (u) setTimeout(() => URL.revokeObjectURL(u), 1000) }
  }, [id])
  const pick = async e => {
    const f = e.target.files[0]; e.target.value = ''
    if (!f) return
    if (f.size > MAX) { toast(`ファイルが大きすぎます（${kb(f.size)}。${kb(MAX)} まで）`, 'error'); return }
    setBusy(true)
    try { const nid = await putFile(f, id || null); await api.setting('gartnerFile', nid); toast(`${f.name} を入れました`); if (nid === id) { setUrl(''); const x = await getFile(nid); setUrl(URL.createObjectURL(new Blob([x.body], { type: 'text/html;charset=utf-8' }))) } }
    catch (er) { toast('入れられませんでした：' + (er.message || er), 'error') }
    finally { setBusy(false) }
  }
  const input = html`<input type="file" accept=".html,.htm,text/html" ref=${file} style="display:none" onChange=${pick} />`
  if (!id) return html`${input}<${Empty} icon="📘" title="Gartner セミナー学習ノート" text="チャットで作った学習ノート（.html）を入れると、ここにそのまま表示します。ファイルはあなただけが読める場所に置きます。"
    action=${html`<button class="btn" disabled=${busy} onClick=${() => file.current.click()}>${busy ? '入れています…' : 'HTML ファイルを選ぶ'}</button>`} />`
  return html`${input}<div class="gt">
    <div class="toolbar gt-bar"><span class="muted small">ノートはこの端末に残ります。別の端末へは、ページ右上の「ノートを書き出す」→「読み込む」で移せます。</span><span style="flex:1"></span>
      ${url && html`<a class="btn small ghost" href=${url} target="_blank" rel="noopener">別のタブで開く ↗</a>`}
      <button class="btn small ghost" disabled=${busy} onClick=${() => file.current.click()} title="新しい版の HTML ファイルに入れかえます（ノートは消えません）">${busy ? '入れています…' : 'ファイルを入れかえる'}</button></div>
    ${err ? html`<p class="hint">読み込めませんでした：${err}</p>` : url ? html`<iframe class="gt-frame" src=${url} title="Gartner セミナー学習ノート"></iframe>` : html`<p class="muted">読み込んでいます…</p>`}
  </div>`
}
