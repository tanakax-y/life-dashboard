// 日記：写真の位置情報・Google タイムラインから作った「日別の居場所」の表（.xlsx / .csv）を取り込む
// ファイルはこの端末の中で読むだけ。書き込む前に件数と期間を見せて確かめてもらう。自分のメモは上書きしない
import { html, useState, fmtDate } from '../lib.js'
import { S } from '../store.js'
import { Modal } from '../ui.js'
import { useDiary, readSheets, parsePlaces, importPlaces, shortRoute } from '../diary.js'

export function DiaryImport({ onClose }) {
  const d = useDiary()
  const [file, setFile] = useState(null)
  const [sheets, setSheets] = useState(null)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [done, setDone] = useState(null)
  const open = async f => {
    setFile(f); setErr(''); setSheets(null); setDone(null); setBusy('読み込み中…')
    try {
      const ok = (await readSheets(f)).map(x => ({ name: x.name, ...parsePlaces(x.grid) })).filter(x => x.rows.length)
      if (!ok.length) setErr('「日付」と「主な滞在地」の見出しがある表が見つかりませんでした')
      setSheets(ok)
      // 「日別の居場所」のシートを優先（なければ行がいちばん多いシート）
      setPick((ok.find(x => /日別/.test(x.name)) || [...ok].sort((a, b) => b.rows.length - a.rows.length)[0])?.name || '')
    } catch (e) { console.error(e); setErr('読み込めませんでした: ' + (e?.message || e)) }
    setBusy('')
  }
  const cur = sheets?.find(x => x.name === pick)
  const rows = cur?.rows || []
  const placed = rows.filter(r => r.place).length, photoOnly = rows.filter(r => !r.place && r.photos).length
  const keep = d.days ? rows.filter(r => d.days.get(r.date)?.memo).length : 0
  const update = d.days ? rows.filter(r => d.days.get(r.date)?.imported_at).length : 0
  const sample = rows.filter(r => r.place).slice(-4).reverse()
  const save = async () => {
    setErr(''); setBusy(`保存中… 0 / ${rows.length.toLocaleString()}日`)
    try { await importPlaces(rows, n => setBusy(`保存中… ${n.toLocaleString()} / ${rows.length.toLocaleString()}日`)); setDone(rows.length) }
    catch (e) { console.error(e); setErr('保存できませんでした: ' + (e?.message || e)) }
    setBusy('')
  }
  return html`<${Modal} title="写真・タイムラインの場所を取り込む" wide onClose=${onClose} footer=${html`
    <span style="flex:1"></span>
    <button class="btn ghost" onClick=${onClose}>${done ? '閉じる' : 'キャンセル'}</button>
    ${!done && html`<button class="btn" disabled=${!rows.length || !!busy} onClick=${save}>${S.backend?.demo ? 'デモに取り込む' : 'Supabase に保存する'}</button>`}`}>
    <p class="hint">写真の位置情報と Google タイムラインから作った「日別の居場所」の表（見出しに 日付・主な滞在地・訪れた市区町村 などがあるもの）を選んでください。
      同じ日付は場所の列だけ上書きするので、取り込み直しても自分のメモは消えません。</p>
    <div class="imp-src">
      <label class="btn soft file-pick">${file ? '別のファイルを選ぶ' : 'ファイルを選ぶ'}<input type="file" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt" hidden onChange=${e => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = '' }} /></label>
      ${file ? html`<span class="muted small">${file.name}</span>` : html`<span class="muted small">.xlsx は SheetJS（公式 CDN）をそのときだけ読み込み、この端末の中で読み取ります（ファイルはどこにも送りません）</span>`}
    </div>
    ${sheets?.length > 1 && html`<div class="field" style="max-width:360px;margin-bottom:10px"><label>シート</label>
      <select value=${pick} onChange=${e => setPick(e.target.value)}>${sheets.map(x => html`<option value=${x.name}>${x.name}（${x.rows.length.toLocaleString()}日）</option>`)}</select></div>`}
    ${cur && html`<div class="imp-pills chips">
        <span class="pill">${rows.length.toLocaleString()}日</span>
        <span class="pill">${fmtDate(rows[0].date)}〜${fmtDate(rows[rows.length - 1].date)}</span>
        <span class="pill">場所あり ${placed.toLocaleString()}日</span>
        ${photoOnly > 0 && html`<span class="pill">写真だけ ${photoOnly.toLocaleString()}日</span>`}
        ${update > 0 && html`<span class="pill">取り込み済みの日を更新 ${update.toLocaleString()}日</span>`}
        ${keep > 0 && html`<span class="pill">メモはそのまま ${keep.toLocaleString()}日</span>`}
        ${cur.bad.length > 0 && html`<span class="pill" title=${`行番号: ${cur.bad.slice(0, 30).join(', ')}`}>日付が読めない行 ${cur.bad.length}</span>`}
      </div>
      ${sample.length > 0 && html`<div class="tbl-wrap imp-prev"><table class="tbl"><thead><tr><th>日付</th><th>主な滞在地</th><th>訪れた場所</th><th>根拠</th></tr></thead>
        <tbody>${sample.map(r => html`<tr><td class="nowrap">${fmtDate(r.date)}</td><td>${r.place}</td><td>${shortRoute(r.route)}</td><td class="muted small">${r.source}</td></tr>`)}</tbody></table></div>
        <p class="muted small">↑ 場所のある日の見本（新しいほうから）</p>`}`}
    ${busy && html`<p class="muted small" style="margin-top:10px">${busy}</p>`}
    ${err && html`<p class="neg small" style="margin-top:10px">${err}</p>`}
    ${done && html`<p class="pos" style="margin-top:10px"><b>${done.toLocaleString()}日分を取り込みました。</b>マトリックスに場所が入っています</p>`}
  </${Modal}>`
}
