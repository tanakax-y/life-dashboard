// 学び：Excel の月次シート（.xlsx）・CSV・貼り付けからロードマップに取り込む。書き込む前に中身を見せて確かめてもらう
import { html, useState, useMemo, useEffect, todayKey, cls, uuid, fmtDate, round } from '../lib.js'
import { api, S, toast } from '../store.js'
import { Modal, Pill } from '../ui.js'
import { KINDS, STATUS, gridFromText, readWorkbook, detectLayout, defaultColumns, buildImport, ymText, md, passText } from '../learn.js'
import { sniffStudyplus, parseStudyplus, countStored, upsertStudyplus, SP_TYPES } from '../studyplus.js'

// Excel の CSV は Shift_JIS のことが多い
// Excel の「Unicode テキスト」は UTF-16
async function fileText(f) {
  const buf = await f.arrayBuffer(), b = new Uint8Array(buf.slice(0, 2))
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(buf)
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(buf)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { return new TextDecoder('shift_jis').decode(buf) }
}
// 読み取れなかったときに、見出しらしい行を見せる（どこが違うか分かるように）
const headPreview = grid => { const r = (grid || []).slice(0, 3).find(x => x.filter(c => c.t).length >= 2); return r ? r.map(c => c.t).filter(Boolean).slice(0, 12).join(' ｜ ') : '' }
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
      if (/\.(csv|tsv|txt)$/i.test(f.name)) { setWb(null); load(gridFromText(await fileText(f), /\.csv$/i.test(f.name) ? ',' : /\.tsv$/i.test(f.name) ? '\t' : undefined), f.name) }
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

  const spKind = grid ? sniffStudyplus(grid)?.kind : null
  if (spKind === 'records') return html`<${StudyplusImport} grid=${grid} src=${src} onClose=${onClose} reset=${reset} />`
  const total = plan ? plan.entries.length + plan.memos.length + plan.subjects.length : 0
  return html`<${Modal} title="ロードマップに取り込む" wide onClose=${onClose} footer=${html`
    ${grid && html`<button class="btn ghost" onClick=${reset}>ファイルを選び直す</button>`}<span style="flex:1"></span>
    <button class="btn ghost" onClick=${onClose}>キャンセル</button>
    ${plan && html`<button class="btn" disabled=${busy || !total} onClick=${write}>${busy ? '書き込み中…' : total ? `この内容で書き込む（${plan.entries.length + plan.memos.length}件）` : '新しく書き込むものはありません'}</button>`}`}>
    ${!layout?.ok ? html`
      <p class="small">Excel の月次シート（左の列に年・月、いちばん上の行にテーマの見出し）、または Studyplus の記録の CSV（studyplus_records_all.csv）を取り込みます。まだ何も書き込みません。次の画面で中身を確かめてから保存します。</p>
      <div class="imp-src">
        <label class="btn soft"><input type="file" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt" hidden onChange=${onFile} />${busy ? '読み込み中…' : 'Excel・CSV ファイルを選ぶ'}</label>
        <span class="muted small">.xlsx は SheetJS（公式 CDN）をそのときだけ読み込んで、この端末の中で読み取ります（ファイルはどこにも送りません）</span>
      </div>
      <div class="or"><span>または Excel で範囲をコピーして貼り付け</span></div>
      <textarea class="full-w" rows="6" value=${text} onInput=${e => setText(e.target.value)} placeholder=${'\tLife\t資格\tTOEIC\t語学\n2019\t3\t38歳\t\t3/10 #240:\t究極の英単語\n2019\t4\t\t\t4/14 #241: 645\t'}></textarea>
      <div class="row-end"><span style="flex:1"></span><button class="btn small" disabled=${!text.trim()} onClick=${() => { setErr(null); load(gridFromText(text), '貼り付け') }}>読み取る</button></div>
      ${(err || layout?.error) && html`<p class="msg err">${err || (spKind === 'daily' ? 'これは Studyplus の「日別×教材の集計」の CSV です。1回ずつの記録が入った studyplus_records_all.csv（record_id の列があるもの）を選んでください' : layout.error)}</p>
        ${!err && grid && html`<p class="hint">読み取った見出し（${src}）：<code>${headPreview(grid) || '（空）'}</code><br />Studyplus の CSV なら、見出しに record_id・日付・教材・時間（分）が必要です。</p>`}`}` : html`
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

/* ---------- Studyplus の記録（studyplus_records_all.csv）：ログイン中のユーザーで ld_studyplus_records に upsert ---------- */
function StudyplusImport({ grid, src, onClose, reset }) {
  const { rows, bad } = useMemo(() => parseStudyplus(grid), [grid])
  const [stored, setStored] = useState(null)
  const [done, setDone] = useState(null) // 書き込んだ件数（進み具合）
  const [busy, setBusy] = useState(false)
  const demo = S.backend?.demo
  useEffect(() => { countStored().then(setStored).catch(() => setStored(-1)) }, [])
  const sum = useMemo(() => {
    const mats = new Map(); let sec = 0
    for (const r of rows) { sec += r.duration_sec; const k = r.material_title || '（教材なし）'; mats.set(k, (mats.get(k) || 0) + r.duration_sec) }
    return { sec, mats: [...mats.entries()].sort((a, b) => b[1] - a[1]), comments: rows.filter(r => r.comment).length, days: new Set(rows.map(r => r.date)).size }
  }, [rows])
  const write = async () => {
    setBusy(true); setDone(0)
    try { await upsertStudyplus(rows, n => setDone(n)); toast(`Studyplus の記録を ${rows.length.toLocaleString()}件 保存しました`); onClose() }
    catch (e) { console.error(e); toast('保存に失敗しました: ' + (e?.message || e), 'error') }
    finally { setBusy(false) }
  }
  return html`<${Modal} title="Studyplus の記録を取り込む" wide onClose=${onClose} footer=${html`
    <button class="btn ghost" disabled=${busy} onClick=${reset}>ファイルを選び直す</button><span style="flex:1"></span>
    <button class="btn ghost" disabled=${busy} onClick=${onClose}>キャンセル</button>
    <button class="btn" disabled=${busy || !rows.length} onClick=${write}>${busy ? `保存中… ${(done || 0).toLocaleString()} / ${rows.length.toLocaleString()}` : `${demo ? 'この端末に' : 'Supabase に'}保存する（${rows.length.toLocaleString()}件）`}</button>`}>
    <div class="imp-head"><span><b>${src}</b>　Studyplus の記録として読み取りました</span></div>
    ${!rows.length ? html`<p class="msg err">読める行がありませんでした（record_id・日付・時間（分）の列を確認してください）</p>` : html`
    <div class="stats tight">
      <div class="stat"><span class="stat-l">記録</span><span class="stat-v">${rows.length.toLocaleString()}件</span><span class="stat-s">${sum.days.toLocaleString()}日分</span></div>
      <div class="stat"><span class="stat-l">期間</span><span class="stat-v" style="font-size:16px">${fmtDate(rows[0].date)}〜${fmtDate(rows[rows.length - 1].date)}</span></div>
      <div class="stat"><span class="stat-l">合計</span><span class="stat-v">${round(sum.sec / 3600, 1).toLocaleString()}時間</span></div>
      <div class="stat"><span class="stat-l">教材</span><span class="stat-v">${sum.mats.length}</span><span class="stat-s">コメントあり ${sum.comments.toLocaleString()}件</span></div>
    </div>
    <p class="hint">${demo ? 'デモモードなので、この端末（ブラウザ）の中にだけ保存します。' : `ログイン中のあなたのアカウントで Supabase の ld_studyplus_records に保存します（自分の行だけ読める設定）。いま保存されているのは ${stored == null ? '…' : stored < 0 ? '（数えられませんでした）' : `${stored.toLocaleString()}件`}。`}
      同じ record_id の記録は上書きするので、同じ CSV を何度取り込んでも重なりません。ファイルはこのブラウザの中で読むだけで、Supabase 以外には送りません。${bad.length ? `読めなかった行 ${bad.length}件（${bad.slice(0, 5).join('・')}行目${bad.length > 5 ? ' など' : ''}）は飛ばします。` : ''}</p>
    <h4 class="sub-h">時間の多い教材</h4>
    <div class="tbl-wrap imp-prev"><table class="tbl small"><thead><tr><th>教材</th><th class="num">時間</th></tr></thead>
      <tbody>${sum.mats.slice(0, 12).map(([t, sec]) => html`<tr><td>${t}</td><td class="num">${round(sec / 3600, 1).toLocaleString()}h</td></tr>`)}
      ${sum.mats.length > 12 && html`<tr><td colspan="2" class="muted">ほか ${sum.mats.length - 12}教材</td></tr>`}</tbody></table></div>
    <h4 class="sub-h">新しい記録から8件（コメントはここでは出しません）</h4>
    <div class="tbl-wrap imp-prev"><table class="tbl small"><thead><tr><th>日付</th><th>開始</th><th>教材</th><th>種類</th><th class="num">分</th><th class="num">量</th></tr></thead>
      <tbody>${rows.slice(-8).reverse().map(r => html`<tr><td>${fmtDate(r.date)}</td><td>${(r.start_time || '').slice(0, 5)}</td><td>${r.material_title}</td><td>${SP_TYPES[r.material_type] || r.material_type}</td><td class="num">${Math.round(r.duration_sec / 60)}</td><td class="num">${r.amount ?? ''}${r.unit}</td></tr>`)}</tbody></table></div>`}
  <//>`
}
