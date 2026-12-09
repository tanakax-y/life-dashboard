// 未来年表の「自分で足す列」と「秘密の列」
// ・自分で足す列：名前を付けて足し、年ごとに自由に書ける。出来事・旅行・家族の列と一緒に表示のオンオフができる（プロフィールの settings に保存）
// ・秘密の列：年表の「年」の見出しを素早く5回押すと、パスワードを聞かれる。中身はパスワードで暗号化して保存するので、
//   データベースを見ても読めない（パスワードを忘れると誰にも戻せない）。開いた状態は、ページを読み込み直すか🔒を押すか、もう一度「年」を5回押すまで
import { html, useState, useRef, uuid, isEnter, cls } from '../lib.js'
import { api, toast } from '../store.js'
import { Modal } from '../ui.js'
import { Icon } from '../icons.js'

/* ---------------- 暗号（パスワード → PBKDF2 → AES-GCM） ---------------- */
const ITER = 310000
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s) }
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
async function deriveKey(pw, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
async function seal(key, salt, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload))))
  return { v: 1, salt: b64(salt), iv: b64(iv), data: b64(data) }
}
async function open(box, pw) {
  const salt = unb64(box.salt), key = await deriveKey(pw, salt)
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data)) // パスワードが違うとここで失敗する
  return { key, salt, payload: JSON.parse(new TextDecoder().decode(plain)) }
}

// 開いている秘密の列（メモリの中だけ。読み込み直すと閉じる）
export const secretMem = { v: null }
export async function saveSecret(sec, payload) {
  await api.setting('tl_secret', await seal(sec.key, sec.salt, payload))
  return { ...sec, payload }
}

// 「年」の見出しを 2.5 秒以内に5回押すと呼ぶ（閉じているときは開く、開いているときは閉じる）
export function useSecretTaps(onUnlock) {
  const taps = useRef([])
  return () => {
    const now = Date.now()
    taps.current = [...taps.current.filter(t => now - t < 2500), now]
    if (taps.current.length >= 5) { taps.current = []; onUnlock() }
  }
}

/* ---------------- パスワードを聞く（はじめてなら秘密の列をつくる） ---------------- */
export function UnlockModal({ box, onOpen, onClose }) {
  const isNew = !box
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [name, setName] = useState('秘密')
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const submit = async () => {
    if (busy) return
    setErr('')
    if (isNew) {
      if (pw.length < 4) return setErr('4文字以上にしてください')
      if (pw !== pw2) return setErr('2回の入力が違います')
      setBusy(true)
      try {
        const salt = crypto.getRandomValues(new Uint8Array(16))
        const sec = await saveSecret({ key: await deriveKey(pw, salt), salt }, { cols: [{ id: uuid(), name: name.trim() || '秘密' }], cells: {}, hide: [] })
        onOpen(sec)
      } catch (e) { setErr('保存できませんでした'); setBusy(false) }
      return
    }
    setBusy(true)
    try { onOpen(await open(box, pw)) } catch { setErr('パスワードが違います'); setBusy(false); setPw('') }
  }
  const key = e => { if (isEnter(e)) submit() }
  return html`<${Modal} title=${isNew ? '秘密の列をつくる' : '🔒'} onClose=${onClose}
    footer=${html`<button class="btn ghost" onClick=${onClose}>やめる</button><button class="btn" disabled=${busy} onClick=${submit}>${busy ? '…' : isNew ? 'つくる' : '開く'}</button>`}>
    <div class="form">
      ${isNew && html`<p class="hint full" style="margin:0">中身はこのパスワードで暗号化して保存します。<b>パスワードを忘れると誰にも戻せません</b>。次からは「年」の見出しを素早く5回押すと開けます（開いているときに5回押すと閉じます）。</p>
        <div class="field full"><label>列の名前</label><input value=${name} onInput=${e => setName(e.target.value)} /></div>`}
      <div class="field full"><label>パスワード</label><input type="password" autocomplete=${isNew ? 'new-password' : 'current-password'} value=${pw} onInput=${e => setPw(e.target.value)} onKeyDown=${key} /></div>
      ${isNew && html`<div class="field full"><label>もう一度</label><input type="password" autocomplete="new-password" value=${pw2} onInput=${e => setPw2(e.target.value)} onKeyDown=${key} /></div>`}
      ${err && html`<p class="hint err full">${err}</p>`}
    </div>
  <//>`
}

/* ---------------- 年ごとのマス（押すと書ける） ---------------- */
export function CellText({ value, onSave, label }) {
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState('')
  const done = () => { setEdit(false); if ((v || '').trim() !== (value || '').trim()) onSave(v.trim()) }
  if (edit) return html`<textarea class="tl-cell-in" rows="2" value=${v} ref=${el => el && !el.dataset.f && (el.dataset.f = 1, el.focus())}
    onInput=${e => setV(e.target.value)} onBlur=${done}
    onKeyDown=${e => { if (e.key === 'Escape') { setEdit(false) } else if (isEnter(e) && (e.ctrlKey || e.metaKey)) done() }} />`
  return html`<button class=${cls('tl-cell', !value && 'empty')} onClick=${() => { setV(value || ''); setEdit(true) }} aria-label=${label}>${value || '＋'}</button>`
}

/* ---------------- 列の設定（表示のオンオフ・追加・名前の変更・削除） ---------------- */
const Row = ({ on, onToggle, label, children }) => html`<li class="colrow"><label class="check"><input type="checkbox" checked=${on} onChange=${onToggle} /> ${label}</label>${children}</li>`
const NameInput = ({ c, onRename }) => html`<input class="colname" value=${c.name} onBlur=${e => onRename(c, e.target.value)} onKeyDown=${e => isEnter(e) && e.target.blur()} aria-label="列の名前" />`
export function ColumnsModal({ s, sec, setSec, onClose }) {
  const st = s.profile.settings || {}
  const cols = st.tl_cols || [], hide = new Set(st.tl_hide || []), cells = st.tl_cells || {}
  const [name, setName] = useState(''), [sname, setSname] = useState('')
  const toggle = k => { const h = new Set(hide); h.has(k) ? h.delete(k) : h.add(k); api.setting('tl_hide', [...h]) }
  const add = () => { const n = name.trim(); if (!n) return; api.setting('tl_cols', [...cols, { id: uuid(), name: n }]); setName('') }
  const rename = (c, n) => { if (n.trim() && n.trim() !== c.name) api.setting('tl_cols', cols.map(x => (x.id === c.id ? { ...x, name: n.trim() } : x))) }
  const remove = c => {
    const n = Object.values(cells[c.id] || {}).filter(Boolean).length
    if (!confirm(`「${c.name}」の列を消しますか？${n ? `書いた ${n} 年分も消えます。` : ''}`)) return
    const { [c.id]: _, ...rest } = cells
    api.saveProfile({ settings: { ...st, tl_cols: cols.filter(x => x.id !== c.id), tl_cells: rest, tl_hide: [...hide].filter(k => k !== c.id) } })
  }
  const move = (c, d) => { const i = cols.indexOf(c), j = i + d; if (j < 0 || j >= cols.length) return; const a = [...cols]; [a[i], a[j]] = [a[j], a[i]]; api.setting('tl_cols', a) }
  // 秘密の列（開いているときだけ出る）
  const sp = sec?.payload
  const sSave = async p => { try { setSec(await saveSecret(sec, p)) } catch { toast('保存できませんでした', 'error') } }
  const sToggle = id => { const h = new Set(sp.hide || []); h.has(id) ? h.delete(id) : h.add(id); sSave({ ...sp, hide: [...h] }) }
  const sAdd = () => { const n = sname.trim(); if (!n) return; sSave({ ...sp, cols: [...sp.cols, { id: uuid(), name: n }] }); setSname('') }
  const sRename = (c, n) => { if (n.trim() && n.trim() !== c.name) sSave({ ...sp, cols: sp.cols.map(x => (x.id === c.id ? { ...x, name: n.trim() } : x)) }) }
  const sRemove = c => {
    if (!confirm(`秘密の列「${c.name}」を消しますか？書いた内容も消えます。`)) return
    const { [c.id]: _, ...rest } = sp.cells
    sSave({ ...sp, cols: sp.cols.filter(x => x.id !== c.id), cells: rest })
  }
  const changePw = async () => {
    const pw = prompt('新しいパスワード（4文字以上）'); if (pw == null) return
    if (pw.length < 4) return toast('4文字以上にしてください', 'error')
    if (prompt('もう一度') !== pw) return toast('2回の入力が違います', 'error')
    const salt = crypto.getRandomValues(new Uint8Array(16))
    try { setSec(await saveSecret({ key: await deriveKey(pw, salt), salt }, sp)); toast('パスワードを変えました') } catch { toast('変えられませんでした', 'error') }
  }
  const wipe = () => {
    if (!confirm('秘密の列をすべて消しますか？中身もパスワードも消え、元に戻せません。')) return
    const { tl_secret, ...rest } = st
    api.saveProfile({ settings: rest }); setSec(null); onClose()
  }
  return html`<${Modal} title="年表の列" onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>閉じる</button>`}>
    <p class="hint" style="margin-top:0">チェックを外した列は年表に出ません（消えるわけではありません）。年・あなたの列はいつも出ます。</p>
    <ul class="collist">
      <${Row} on=${!hide.has('ev')} onToggle=${() => toggle('ev')} label="出来事" />
      <${Row} on=${!hide.has('trip')} onToggle=${() => toggle('trip')} label="旅行" />
      <${Row} on=${!hide.has('book')} onToggle=${() => toggle('book')} label="読了した本" />
      ${s.ld_people.map(x => html`<${Row} on=${!hide.has('p:' + x.id)} onToggle=${() => toggle('p:' + x.id)} label=${html`<span class="dot" style=${{ background: x.color }}></span>${x.name}`} />`)}
    </ul>
    <h4 class="colsec">自分で足す列</h4>
    ${cols.length ? html`<ul class="collist">${cols.map(c => html`<${Row} on=${!hide.has(c.id)} onToggle=${() => toggle(c.id)} label="">
      <${NameInput} c=${c} onRename=${rename} />
      <button class="icon-btn" onClick=${() => move(c, -1)} aria-label="左へ">↑</button><button class="icon-btn" onClick=${() => move(c, 1)} aria-label="右へ">↓</button>
      <button class="icon-btn" onClick=${() => remove(c)} aria-label="消す">✕</button>
    <//>`)}</ul>` : html`<p class="hint">「住まい」「目標」「健康」など、年ごとに書きたい項目を列にできます。</p>`}
    <div class="coladd"><input placeholder="列の名前（例：住まい）" value=${name} onInput=${e => setName(e.target.value)} onKeyDown=${e => isEnter(e) && add()} /><button class="btn small soft" onClick=${add}><${Icon} name="plus" size="14" /> 足す</button></div>
    ${sp && html`<h4 class="colsec">🔒 秘密の列 <span class="muted small">（いま開いています）</span></h4>
      <ul class="collist">${sp.cols.map(c => html`<${Row} on=${!(sp.hide || []).includes(c.id)} onToggle=${() => sToggle(c.id)} label="">
        <${NameInput} c=${c} onRename=${sRename} /><button class="icon-btn" onClick=${() => sRemove(c)} aria-label="消す">✕</button>
      <//>`)}</ul>
      <div class="coladd"><input placeholder="秘密の列を足す" value=${sname} onInput=${e => setSname(e.target.value)} onKeyDown=${e => isEnter(e) && sAdd()} /><button class="btn small soft" onClick=${sAdd}><${Icon} name="plus" size="14" /> 足す</button></div>
      <div class="coladd"><button class="btn small ghost" onClick=${changePw}>パスワードを変える</button><button class="btn small ghost danger" onClick=${wipe}>秘密の列をすべて消す</button></div>`}
  <//>`
}
