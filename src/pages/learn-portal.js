// 学び → ポータル：よく開く学習ページへの入口
//   ・リンク：チャットで作ったページ（claude.ai）・サロン・セミナーのページなど
//   ・HTML ファイル：チャットで作った1枚の学習ページを、本人だけが読める場所（ld_learn_files）に置き、ブラウザの中で開く
//     ページが自分で残すメモ（localStorage）は、この端末のこのアプリの中に残る
//   設定 learnPortals：[{ title, url?, file_id?, file_name?, note }]
import { html, useState, uuid } from '../lib.js'
import { api, sb, S, toast } from '../store.js'
import { FormModal } from '../ui.js'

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
async function dropFile(id) {
  if (S.backend.demo) { localStorage.removeItem(demoKey(id)); return }
  const { error } = await sb.from('ld_learn_files').delete().eq('id', id); if (error) throw error
}
// 先に空のタブを開いてから中身を入れる（読み込みを待つ間にポップアップとして止められないように）
async function openFile(p) {
  const w = window.open('', '_blank')
  if (w) w.document.write('<p style="font:15px sans-serif;padding:24px">読み込んでいます…</p>')
  try {
    const f = await getFile(p.file_id)
    const url = URL.createObjectURL(new Blob([f.body], { type: `${f.content_type || 'text/html'};charset=utf-8` }))
    if (w) w.location.href = url; else location.assign(url)
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) { w?.close(); toast('開けませんでした：' + (e.message || e), 'error') }
}
const host = u => { try { const h = new URL(u).hostname; return h === 'claude.ai' ? 'Claude' : h.replace(/^www\./, '') } catch { return '' } }
const kb = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.ceil(n / 1024)}KB`)

export function PortalBar({ s }) {
  const list = s.profile.settings?.learnPortals || []
  const [edit, setEdit] = useState(null) // { i, value }（i が null なら追加）
  const save = next => api.setting('learnPortals', next)
  const onSave = async (v, old) => {
    const x = { title: v.title.trim(), url: (v.url || '').trim(), note: (v.note || '').trim() }
    if (old?.file_id) Object.assign(x, { file_id: old.file_id, file_name: old.file_name })
    const i = edit.i
    if (v.file) {
      if (v.file.size > MAX) { toast(`ファイルが大きすぎます（${kb(v.file.size)}。${kb(MAX)} まで）`, 'error'); return }
      toast(`${v.file.name} を置いています…`)
      try { x.file_id = await putFile(v.file, x.file_id); x.file_name = v.file.name }
      catch (e) { toast('ファイルを置けませんでした：' + (e.message || e), 'error'); return }
    }
    await save(i == null ? [...list, x] : list.map((p, j) => (j === i ? x : p)))
    if (v.file) toast(`「${x.title}」を置きました`)
  }
  const onDelete = async i => {
    const p = list[i]
    if (p.file_id) { try { await dropFile(p.file_id) } catch (e) { toast('ファイルを消せませんでした：' + (e.message || e), 'error'); return } }
    await save(list.filter((_, j) => j !== i))
  }
  const hasSrc = (url, all) => !!(all.file || all.file_id || /^https?:\/\//.test(String(url || '').trim()))
  return html`<div class="lp-bar">
    <span class="lp-l">ポータル</span>
    ${list.map((p, i) => html`<span class="lp-chip" key=${i}>
      ${p.file_id
        ? html`<a href="#" onClick=${e => { e.preventDefault(); openFile(p) }} title=${[p.note, `ファイル：${p.file_name || ''}`].filter(Boolean).join('\n')}>📄 ${p.title}<small>ファイル ↗</small></a>`
        : html`<a href=${p.url} target="_blank" rel="noopener noreferrer" title=${[p.note, p.url].filter(Boolean).join('\n')}>🔗 ${p.title}<small>${host(p.url)} ↗</small></a>`}
      <button class="lp-e" onClick=${() => setEdit({ i, value: p })} title="ポータルを編集" aria-label=${`${p.title} を編集`}>✎</button>
    </span>`)}
    <button class="btn small ghost" onClick=${() => setEdit({ i: null, value: {} })} title="チャットで作った学習ページ・サロン・セミナーのページなど、よく開く場所を登録します">＋ ポータルを追加</button>
    ${edit && html`<${FormModal} title=${edit.i == null ? 'ポータルを追加' : 'ポータルを編集'} value=${edit.value} onClose=${() => setEdit(null)}
      fields=${[
        { key: 'title', label: '名前', placeholder: '例：尾原サロン 講義ライブラリ', check: v => (!String(v || '').trim() ? '名前を入れてください' : '') },
        { key: 'url', label: 'リンク', placeholder: 'https://claude.ai/artifact/…', hint: 'リンクか、下の HTML ファイルのどちらか', check: (v, all) => (!hasSrc(v, all) ? 'https:// で始まるリンクか、HTML ファイルを入れてください' : '') },
        { key: 'file', label: 'HTML ファイル', type: 'custom', full: true, render: (v, set, all) => html`<div>
            <input type="file" accept=".html,.htm,text/html" onChange=${e => set(e.target.files[0] || null)} />
            <p class="muted small">チャットで作った1枚のページ（.html）を、あなただけが読める場所に置いて、ここから開けるようにします。${all.file_id ? `いまのファイル：${all.file_name || ''}（選び直すと入れかえます）` : ''}</p>
          </div>` },
        { key: 'note', label: 'メモ', placeholder: '何のページか（任意）' },
      ]}
      onSave=${v => onSave(v, edit.value)}
      onDelete=${edit.i == null ? null : () => onDelete(edit.i)} />`}
  </div>`
}
