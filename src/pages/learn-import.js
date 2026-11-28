// 学び：Excel の月次シート（.xlsx）・CSV・貼り付けからロードマップに取り込む。書き込む前に中身を見せて確かめてもらう
import { html, useState, useMemo, todayKey, cls, uuid } from '../lib.js'
import { api, S, toast } from '../store.js'
import { Modal, Pill } from '../ui.js'
import { KINDS, STATUS, gridFromText, readWorkbook, detectLayout, defaultColumns, buildImport, ymText, md, passText } from '../learn.js'

// Excel の CSV は Shift_JIS のことが多い
async function fileText(f) {
  const buf = await f.arrayBuffer()
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { return new TextDecoder('shift_jis').decode(buf) }
}
const pickSheet = names => names.find(n => /月次|月別|ロードマップ|計画|month|plan/i.test(n)) || names[0]

export function ImportModal({ s, onClose }) {
  const [grid, setGrid] = useState(null)
  const [conf, setConf] = useState(null)
  const [src, setSrc] = useState('')
  const [wb, setWb] = useState(null)
  const [sheet, setSheet] = useState('')
  const [text, setText] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const layout = useMemo(() => (grid ? detectLayout(grid) : null), [grid])
  const load = (g, name) => { const lay = detectLayout(g); setGrid(g); setSrc(name); setConf(lay.ok ? defaultColumns(lay, s.ld_learn_subjects) : null) }
  const plan = useMemo(() => (layout?.ok && conf ? buildImport(grid, layout, conf, { subjects: s.ld_learn_subjects, entries: s.ld_learn_entries, memos: s.ld_learn_memos }, todayKey()) : null), [grid, layout, conf])

  const onFile = async e => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    setErr(null); setBusy(true)
    try {
      if (/\.(csv|tsv|txt)$/i.test(f.name)) { setWb(null); load(gridFromText(await fileText(f)), f.name) }
      else { const w = await readWorkbook(await f.arrayBuffer()); const n = pickSheet(w.names); setWb(w); setSheet(n); load(w.grid(n), `${f.name}（${n}）`) }
    } catch (x) { console.error(x); setErr(`ファイルを読めませんでした（${x.message || x}）。Excel で範囲をコピーして、下に貼り付けることもできます`) }
    setBusy(false)
  }
  const onSheet = n => { setSheet(n); load(wb.grid(n), `${src.replace(/（.*$/, '')}（${n}）`) }
  const reset = () => { setGrid(null); setConf(null); setWb(null); setErr(null) }

  const write = async () => {
    if (!plan) return
    setBusy(true)
    const ok = (t, rows) => rows.every(r => S[t].some(x => x.id === r.id))
    try {
      if (plan.subjects.length) { await api.addMany('ld_learn_subjects', plan.subjects); if (!ok('ld_learn_subjects', plan.subjects)) return }
      const es = plan.entries.map(({ _subject, ...r }) => ({ id: uuid(), ...r }))
      for (let i = 0; i < es.length; i += 400) { const chunk = es.slice(i, i + 400); await api.addMany('ld_learn_entries', chunk); if (!ok('ld_learn_entries', chunk)) return }
      const ms = plan.memos.map(r => ({ id: uuid(), ...r }))
      if (ms.length) { await api.addMany('ld_learn_memos', ms); if (!ok('ld_learn_memos', ms)) return }
      toast(`取り込みました：項目 ${es.length}件・方針メモ ${ms.length}件${plan.subjects.length ? `・テーマ ${plan.subjects.length}` : ''}`)
      onClose()
    } finally { setBusy(false) }
  }

  const total = plan ? plan.entries.length + plan.memos.length + plan.subjects.length : 0
  return html`<${Modal} title="ロードマップに取り込む" wide onClose=${onClose} footer=${html`
    ${grid && html`<button class="btn ghost" onClick=${reset}>ファイルを選び直す</button>`}<span style="flex:1"></span>
    <button class="btn ghost" onClick=${onClose}>キャンセル</button>
    ${plan && html`<button class="btn" disabled=${busy || !total} onClick=${write}>${busy ? '書き込み中…' : total ? `この内容で書き込む（${plan.entries.length + plan.memos.length}件）` : '新しく書き込むものはありません'}</button>`}`}>
    ${!layout?.ok ? html`
      <p class="small">Excel の月次シート（左の列に年・月、いちばん上の行にテーマの見出し）をそのまま取り込みます。まだ何も書き込みません。次の画面で中身を確かめてから保存します。</p>
      <div class="imp-src">
        <label class="btn soft"><input type="file" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt" hidden onChange=${onFile} />${busy ? '読み込み中…' : 'Excel・CSV ファイルを選ぶ'}</label>
        <span class="muted small">.xlsx は SheetJS（公式 CDN）をそのときだけ読み込んで、この端末の中で読み取ります（ファイルはどこにも送りません）</span>
      </div>
      <div class="or"><span>または Excel で範囲をコピーして貼り付け</span></div>
      <textarea class="full-w" rows="6" value=${text} onInput=${e => setText(e.target.value)} placeholder=${'\tLife\t資格\tTOEIC\t語学\n2019\t3\t38歳\t\t3/10 #240:\t究極の英単語\n2019\t4\t\t\t4/14 #241: 645\t'}></textarea>
      <div class="row-end"><span style="flex:1"></span><button class="btn small" disabled=${!text.trim()} onClick=${() => { setErr(null); load(gridFromText(text), '貼り付け') }}>読み取る</button></div>
      ${(err || layout?.error) && html`<p class="msg err">${err || layout.error}</p>`}` : html`
      <div class="imp-head">
        <span><b>${src}</b>　${ymText(layout.rows[0].month)}〜${ymText(layout.rows[layout.rows.length - 1].month)}・${layout.rows.length}か月分</span>
        ${wb && wb.names.length > 1 && html`<select class="sel-s" value=${sheet} onChange=${e => onSheet(e.target.value)} aria-label="シート">${wb.names.map(n => html`<option value=${n} selected=${n === sheet}>${n}</option>`)}</select>`}
      </div>
      <h4 class="sub-h">列ごとの取り込み先</h4>
      <${ColumnTable} conf=${conf} setConf=${setConf} grid=${grid} layout=${layout} subjects=${s.ld_learn_subjects} />
      ${plan && html`<h4 class="sub-h">書き込む内容</h4>
        <div class="tags imp-pills">
          ${plan.subjects.length > 0 && html`<${Pill} color="var(--s2)">新しいテーマ ${plan.subjects.length}：${plan.subjects.map(x => x.name).join('・')}<//>`}
          <${Pill} color="var(--s1)">項目 ${plan.entries.length}件（${Object.keys(KINDS).map(k => [k, plan.entries.filter(e => e.kind === k).length]).filter(x => x[1]).map(([k, n]) => `${KINDS[k].label} ${n}`).join('・') || 'なし'}）<//>
          <${Pill} color="var(--s7)">方針メモ ${plan.memos.length}件<//>
          ${plan.dup > 0 && html`<${Pill}>既にあるので飛ばす ${plan.dup}件<//>`}
        </div>
        <p class="hint">「状態」は今月より前を「済み」、今月からあとを「予定」にしています。黄色く塗ったマスは「重要」になります。取り込んだあとで1件ずつ直せます。</p>
        <div class="tbl-wrap imp-prev"><table class="tbl small">
          <thead><tr><th>年月</th><th>テーマ</th><th>種類</th><th>内容</th><th>スコア・合否</th><th>状態</th></tr></thead>
          <tbody>${plan.entries.slice(0, 400).map(e => html`<tr class=${cls(e.important && 'imp-row')}>
            <td>${ymText(e.month)}${e.day && html`<small class="muted"> ${md(e.day)}</small>`}</td><td>${e._subject}</td><td>${KINDS[e.kind].icon} ${KINDS[e.kind].label}</td>
            <td>${e.title}${e.detail && html`<small class="muted">　${e.detail}</small>`}</td><td>${[e.score, passText(e.passed)].filter(x => x != null && x !== '').join('・')}</td><td>${STATUS[e.status]}${e.important ? '・重要' : ''}</td></tr>`)}
            ${plan.entries.length > 400 && html`<tr><td colspan="6" class="muted">ほか ${plan.entries.length - 400}件</td></tr>`}
            ${plan.memos.map(m => html`<tr><td>${ymText(m.start_month)}${m.end_month ? `〜${ymText(m.end_month)}` : ''}</td><td>方針メモ</td><td>💬 メモ</td><td colspan="3" class="imp-memo">${m.body}</td></tr>`)}
          </tbody></table></div>`}`}
  <//>`
}

function ColumnTable({ conf, setConf, grid, layout, subjects }) {
  const newNames = [...new Set(conf.filter(c => c.target.startsWith('new:')).map(c => c.target.slice(4)))]
  const set = (i, patch) => setConf(conf.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  const samples = c => layout.rows.map(r => grid[r.r]?.[c.col]?.t).filter(Boolean).slice(0, 3).map(t => (t.length > 24 ? t.slice(0, 24) + '…' : t)).join('／')
  return html`<div class="tbl-wrap imp-cols"><table class="tbl small">
    <thead><tr><th>Excel の列</th><th>取り込み先</th><th>ふだんの種類</th></tr></thead>
    <tbody>${conf.map((c, i) => html`<tr>
      <td><b>${c.label}</b><small class="muted d-b">${samples(c)}</small></td>
      <td><select class="sel-s" value=${c.target} onChange=${e => set(i, { target: e.target.value })}>
        ${newNames.map(n => html`<option value=${'new:' + n} selected=${c.target === 'new:' + n}>新しいテーマ「${n}」</option>`)}
        ${subjects.map(x => html`<option value=${'subj:' + x.id} selected=${c.target === 'subj:' + x.id}>テーマ：${x.name}</option>`)}
        <option value="memo" selected=${c.target === 'memo'}>方針メモ（続くマスを1つのメモに）</option>
        <option value="skip" selected=${c.target === 'skip'}>取り込まない</option>
      </select></td>
      <td><select class="sel-s" value=${c.kind} disabled=${c.target === 'memo' || c.target === 'skip'} onChange=${e => set(i, { kind: e.target.value })}>
        ${['plan', 'book', 'result', 'note'].map(k => html`<option value=${k} selected=${c.kind === k}>${KINDS[k].label}</option>`)}
      </select></td></tr>`)}</tbody></table></div>
  <p class="hint">「10/28 #236: 735」のような点数・「→〇」「合格」・TOEIC／漢検／CFA などの試験名があるマスは、自動で「受験・試験」になります。「38歳」のような年齢だけのマスは飛ばします。</p>`
}
