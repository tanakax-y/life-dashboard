// お金：取り込み。どれもブラウザの中で読み、確認してから Supabase に書く（ファイルはどこにも送らない）
import { html, useState, useEffect, useMemo, todayKey, fmtDate, cls, pad } from '../lib.js'
import { api, S, toast, SUPABASE_URL } from '../store.js'
import { Card, Tabs, Pill } from '../ui.js'
import { yen, man1, ymKey, ymStart, ymEnd, ymLabel, finSettings, saveFinSettings, seedCategories, applyRules, guessCategoryId, groupOf, decodeText, parseMF, parseSBI,
  readBook, readSheet, colName, headerText, detectWide, parseWide, detectDaily, parseDaily, detectAssetCols, guessAssetMap, parseAssetRows, ASSET_FIELDS, LINES, BUCKETS, BUCKET_KIND, bucketOf } from '../fin.js'

const readFile = f => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ng(r.error); r.readAsArrayBuffer(f) })
const FilePick = ({ accept, onFile, label }) => html`<label class="btn soft file-pick">${label}<input type="file" accept=${accept} hidden onChange=${e => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} /></label>`
// 新しい科目を作るか既存を使うかの選択
const NEW = '__new__'
function AccountSelect({ s, value, onChange, bucket }) {
  const map = finSettings().bucket_map || {}
  const accs = s.ld_accounts.filter(a => !a.archived)
  return html`<select value=${value} onChange=${e => onChange(e.target.value)}>
    <option value=${NEW} selected=${value === NEW}>新しく作る（${BUCKETS[bucket] || bucket}）</option>
    ${accs.map(a => html`<option value=${a.id} selected=${value === a.id}>${a.name}${bucketOf(a, map) ? `（${BUCKETS[bucketOf(a, map)]}）` : ''}</option>`)}</select>`
}
const guessAcc = (s, bucket) => { const map = finSettings().bucket_map || {}; return s.ld_accounts.find(a => !a.archived && bucketOf(a, map) === bucket)?.id || NEW }
// 科目を（必要なら）作って、bucket の対応も保存する
async function ensureAccounts(s, choice, names) {
  const out = {}, map = { ...(finSettings().bucket_map || {}) }
  for (const [bucket, v] of Object.entries(choice)) {
    if (v !== NEW) { out[bucket] = v; map[v] = bucket; continue }
    const r = await api.add('ld_accounts', { name: names[bucket] || BUCKETS[bucket], kind: BUCKET_KIND[bucket] || 'invest', archived: false })
    out[bucket] = r.id; map[r.id] = bucket
  }
  await saveFinSettings({ bucket_map: map })
  return out
}
// 分類を名前（と番号）で探し、なければ作る
async function ensureCategories(list) {
  const key = (code, name) => `${code}|${name}`
  const have = new Map(S.ld_fin_categories.map(c => [key(c.code, c.name), c.id]))
  const byName = new Map(S.ld_fin_categories.map(c => [c.name, c.id]))
  const add = []
  for (const { code, name } of list) if (!have.has(key(code, name)) && !(!code && byName.has(name)) && !add.some(a => a.code === code && a.name === name)) add.push({ code, name, grp: groupOf(code), kind: 'expense', daily: false, color: '', budget: null, archived: false })
  if (add.length) await api.addMany('ld_fin_categories', add)
  const idx = new Map(S.ld_fin_categories.map(c => [key(c.code, c.name), c.id]))
  return (code, name) => idx.get(key(code, name)) || (!code ? S.ld_fin_categories.find(c => c.name === name)?.id : null) || null
}
// 同じ月に、ほかの取り込み元の明細があるか（二重計上の注意）
const overlapMonths = (yms, except = 'excel') => { const set = new Set(yms); return [...new Set(S.ld_fin_transactions.filter(t => t.source !== except && set.has(ymKey(t.date))).map(t => ymKey(t.date)))].sort() }

export function Imports({ s }) {
  const [tab, setTab] = useState('excel')
  return html`
    <div class="toolbar"><${Tabs} small tabs=${[['excel', 'Excel'], ['mf', 'MoneyForward ME'], ['sbi', 'SBI証券'], ['gmail', 'Gmail（カード利用通知）']]} value=${tab} onChange=${setTab} /></div>
    <p class="hint">ファイルはこのブラウザの中だけで読みます。中身を確認してから「取り込む」を押したときだけ、自分の Supabase（自分だけが読めるテーブル）に書き込みます。</p>
    ${tab === 'excel' && html`<${ExcelImport} s=${s} />`}
    ${tab === 'mf' && html`<${MFImport} s=${s} />`}
    ${tab === 'sbi' && html`<${SBIImport} s=${s} />`}
    ${tab === 'gmail' && html`<${GmailSetup} s=${s} />`}`
}

/* ---------------- Excel ---------------- */
function ExcelImport({ s }) {
  const [file, setFile] = useState(null)
  const [sheets, setSheets] = useState(null)
  const [sheet, setSheet] = useState('')
  const [grid, setGrid] = useState(null)
  const [mode, setMode] = useState('wide')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState(null)
  const open = async f => { setErr(null); setBusy('ファイルを読んでいます…'); try { const buf = await readFile(f); const names = await readBook(buf); setFile({ name: f.name, buf }); setSheets(names); setSheet(''); setGrid(null) } catch (e) { setErr('読めませんでした: ' + (e.message || e)) } setBusy('') }
  const pick = async name => {
    setSheet(name); setGrid(null); setErr(null); if (!name) return
    setBusy(`「${name}」を読んでいます…（大きいシートは数十秒かかります）`)
    try {
      const g = await readSheet(file.buf, name); setGrid(g)
      let m = 'asset'; try { detectDaily(g); m = 'daily' } catch { try { if (detectWide(g).runs.length >= 1) m = 'wide' } catch {} }
      setMode(m)
    } catch (e) { setErr('シートを読めませんでした: ' + (e.message || e)) }
    setBusy('')
  }
  return html`<${Card} title="Excel から取り込む" sub="家計簿・資産管理の Excel（.xlsx）を読みます。シートを選ぶと形を推定するので、確認してから取り込みます">
    <div class="row-c" style="justify-content:flex-start"><${FilePick} accept=".xlsx,.xlsm,.xls" onFile=${open} label="Excel ファイルを選ぶ" />${file && html`<span class="muted small">${file.name}</span>`}</div>
    ${sheets && html`<div class="field" style="margin-top:12px;max-width:360px"><label>シート</label><select value=${sheet} onChange=${e => pick(e.target.value)}><option value="">選んでください</option>${sheets.map(n => html`<option value=${n} selected=${n === sheet}>${n}</option>`)}</select></div>`}
    ${busy && html`<p class="muted small">${busy}</p>`}
    ${err && html`<p class="neg small">${err}</p>`}
    ${grid && html`<div style="margin-top:12px"><${Tabs} small tabs=${[['wide', '支出（分類 × 月）'], ['daily', '毎日の支出（1行1日）'], ['asset', '資産（1行1か月）']]} value=${mode} onChange=${setMode} /></div>
      ${mode === 'wide' && html`<${WideImport} key=${sheet} s=${s} grid=${grid} sheet=${sheet} />`}
      ${mode === 'daily' && html`<${DailyImport} key=${sheet} s=${s} grid=${grid} sheet=${sheet} />`}
      ${mode === 'asset' && html`<${AssetImport} key=${sheet} s=${s} grid=${grid} sheet=${sheet} />`}`}
  <//>`
}
const Bad = ({ e }) => html`<p class="neg small">⚠ ${e}</p>`
const colOpts = (grid, upto, width) => Array.from({ length: Math.min(width, 260) }, (_, c) => [c, `${colName(c)}列 ${headerText(grid, c, upto).slice(0, 30)}`])

function WideImport({ s, grid, sheet }) {
  const det = useMemo(() => { try { return { ok: detectWide(grid) } } catch (e) { return { err: e.message } } }, [grid])
  const [cfg, setCfg] = useState(() => det.ok ? { ...det.ok, runs: det.ok.runs.map(r => ({ ...r, on: true })), yearOnly: det.ok.yearOnly.map(y => ({ ...y, on: false })) } : null)
  const [busy, setBusy] = useState(false)
  if (det.err) return html`<${Bad} e=${det.err} />`
  const recs = useMemo(() => parseWide(grid, cfg), [grid, cfg])
  const byCat = useMemo(() => { const m = new Map(); for (const r of recs) { const k = `${r.code}|${r.name}`; const x = m.get(k) || { code: r.code, name: r.name, n: 0, total: 0 }; x.n++; x.total += r.amount; m.set(k, x) } return [...m.values()] }, [recs])
  const yms = [...new Set(recs.map(r => r.ym))].sort()
  const overlap = overlapMonths(yms)
  const newCats = byCat.filter(c => !S.ld_fin_categories.some(x => x.name === c.name && (x.code === c.code || !c.code)))
  const run = async () => {
    if (!recs.length) return
    if (!confirm(`${byCat.length}分類 × ${yms.length}か月、${recs.length}件の月合計を書き込みます${newCats.length ? `（新しい分類 ${newCats.length}個を作成）` : ''}。同じ分類・月を前に取り込んでいれば上書きします。よろしいですか？`)) return
    setBusy(true)
    const catId = await ensureCategories(byCat)
    const ok = await api.upsert('ld_fin_transactions', recs.map(r => ({ date: ymStart(r.ym), amount: r.amount, category_id: catId(r.code, r.name), item: '', merchant: '', memo: r.yearOnly ? `Excel の年合計（${sheet}）` : `Excel の月合計（${sheet}）`, account: '', source: 'excel', external_id: `xl:wide:${r.code}:${r.name}:${r.ym}${r.yearOnly ? ':y' : ''}`, excluded: false })), 'user_id,external_id')
    setBusy(false); if (ok) toast(`${recs.length}件を取り込みました`)
  }
  const width = Math.max(...grid.slice(0, cfg.dataStart).map(r => (r || []).length))
  return html`<div class="imp">
    <div class="form f3">
      <div class="field"><label>分類名の列</label><select value=${cfg.nameCol} onChange=${e => setCfg({ ...cfg, nameCol: Number(e.target.value) })}>${colOpts(grid, cfg.dataStart, 12).map(([c, l]) => html`<option value=${c} selected=${c === cfg.nameCol}>${l}</option>`)}</select></div>
      <div class="field"><label>番号の列</label><select value=${cfg.codeCol} onChange=${e => setCfg({ ...cfg, codeCol: Number(e.target.value) })}><option value="-1">（なし）</option>${colOpts(grid, cfg.dataStart, 12).map(([c, l]) => html`<option value=${c} selected=${c === cfg.codeCol}>${l}</option>`)}</select></div>
      <div class="field"><label>見出し</label><div class="muted small">年は ${cfg.yearRow + 1}行目、月は ${cfg.monthRow + 1}行目</div></div>
      ${cfg.markCol >= 0 && html`<label class="check full"><input type="checkbox" checked=${cfg.useMark} onChange=${e => setCfg({ ...cfg, useMark: e.target.checked })} /> ${colName(cfg.markCol)}列に「${cfg.mark}」がある行だけ読む（表の下の集計などを除く）</label>`}
    </div>
    <h4 class="sub-h">取り込む年（月の列の並びから推定）</h4>
    <div class="chips">${cfg.runs.map((r, i) => html`<label class="check chip-c"><input type="checkbox" checked=${r.on} onChange=${e => setCfg({ ...cfg, runs: cfg.runs.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)) })} /> ${r.year}年 ${r.cols[0].m}〜${r.cols[r.cols.length - 1].m}月 <small class="muted">${colName(r.cols[0].c)}〜${colName(r.cols[r.cols.length - 1].c)}列</small></label>`)}</div>
    ${cfg.yearOnly.length > 0 && html`<div class="chips" style="margin-top:6px">${cfg.yearOnly.map((y, i) => html`<label class="check chip-c"><input type="checkbox" checked=${y.on} onChange=${e => setCfg({ ...cfg, yearOnly: cfg.yearOnly.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)) })} /> ${y.year}年（年合計だけ・12月に入れる）<small class="muted">${colName(y.c)}列</small></label>`)}</div>`}
    ${overlap.length > 0 && html`<p class="hint err">⚠ ${overlap.slice(0, 6).map(ymLabel).join('・')}${overlap.length > 6 ? ` ほか${overlap.length - 6}か月` : ''} には、ほかの取り込み元（Gmail・MoneyForward・手入力）の明細もあります。月合計と明細の両方を入れると二重になるので、その月は外してください。</p>`}
    <h4 class="sub-h">確認（${byCat.length}分類・${yms.length ? `${ymLabel(yms[0])}〜${ymLabel(yms[yms.length - 1])}` : '—'}・${recs.length}件）</h4>
    <div class="tbl-wrap" style="max-height:320px"><table class="tbl small"><thead><tr><th>番号</th><th>分類</th><th class="num">月数</th><th class="num">合計（円）</th><th></th></tr></thead>
      <tbody>${byCat.map(c => html`<tr><td>${c.code}</td><td>${c.name}</td><td class="num">${c.n}</td><td class="num">${yen(c.total, { unit: false })}</td><td>${newCats.includes(c) ? html`<${Pill}>新しい分類<//>` : ''}</td></tr>`)}</tbody></table></div>
    <div class="row-end"><span class="muted small">金額は Excel のまま（支出はマイナス）。明細の日付は各月の1日になります</span><span style="flex:1"></span><button class="btn" disabled=${busy || !recs.length} onClick=${run}>${busy ? '書き込み中…' : `${recs.length}件を取り込む`}</button></div>
  </div>`
}

function DailyImport({ s, grid, sheet }) {
  const det = useMemo(() => { try { return { ok: detectDaily(grid) } } catch (e) { return { err: e.message } } }, [grid])
  const [cfg, setCfg] = useState(() => det.ok)
  const [inLedger, setInLedger] = useState(false)
  const [range, setRange] = useState({ from: '', to: todayKey() })
  const [busy, setBusy] = useState(false)
  if (det.err) return html`<${Bad} e=${det.err} />`
  const parsed = useMemo(() => parseDaily(grid, cfg), [grid, cfg])
  const tx = parsed.tx.filter(t => (!range.from || t.date >= range.from) && (!range.to || t.date <= range.to))
  const dates = tx.map(t => t.date).sort()
  const byItem = cfg.items.filter(i => i.on).map(i => ({ ...i, n: tx.filter(t => t.item === i.name).length, total: -tx.filter(t => t.item === i.name).reduce((a, t) => a + t.amount, 0) }))
  const run = async () => {
    if (!tx.length) return
    if (!confirm(`${dates[0]}〜${dates[dates.length - 1]} の ${tx.length}件を書き込みます。${inLedger ? '家計の集計にも入れます。' : '家計の集計には入れません（毎日の支出だけ）。'}よろしいですか？`)) return
    setBusy(true)
    await seedCategories()
    const set = finSettings(), cats = S.ld_fin_categories
    const items = [...(set.items || [])]
    for (const i of byItem) if (!items.some(x => x.name === i.name)) items.push({ name: i.name, category_id: guessCategoryId(i.name, cats) })
    const catOf = Object.fromEntries(items.map(i => [i.name, i.category_id]))
    // 目標：いちばん多い値を1日の目標に、それ以外の月は月ごとの目標に
    const cnt = {}; for (const v of Object.values(parsed.targets)) cnt[v] = (cnt[v] || 0) + 1
    const main = Number(Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || set.daily_target || 10000)
    const tbm = { ...(set.target_by_month || {}) }; for (const [ym, v] of Object.entries(parsed.targets)) if (v !== main) tbm[ym] = v
    await saveFinSettings({ items, daily_target: main, target_by_month: tbm })
    const seen = {}
    const ok = await api.upsert('ld_fin_transactions', tx.map(t => { const k = `${t.date}:${t.item}`; seen[k] = (seen[k] || 0) + 1; return { date: t.date, amount: t.amount, category_id: catOf[t.item] || null, item: t.item, merchant: '', memo: t.memo, account: '', source: 'excel', external_id: `xl:day:${k}${seen[k] > 1 ? ':' + seen[k] : ''}`, excluded: !inLedger } }), 'user_id,external_id')
    setBusy(false); if (ok) toast(`${tx.length}件を取り込みました`)
  }
  return html`<div class="imp">
    <p class="muted small">見出しは ${cfg.head + 1}行目。日付 ${colName(cfg.dateCol)}列${cfg.targetCol >= 0 ? `・目標 ${colName(cfg.targetCol)}列` : ''}${cfg.memoCol >= 0 ? `・メモ ${colName(cfg.memoCol)}列` : ''}。日残・月残・支出累計は計算し直すので読みません。</p>
    <h4 class="sub-h">項目の列</h4>
    <div class="chips">${cfg.items.map((it, i) => html`<label class="check chip-c"><input type="checkbox" checked=${it.on} onChange=${e => setCfg({ ...cfg, items: cfg.items.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)) })} /> ${it.name} <small class="muted">${colName(it.c)}</small></label>`)}</div>
    <div class="form f3" style="margin-top:10px">
      <div class="field"><label>この日から</label><input type="date" value=${range.from} onInput=${e => setRange({ ...range, from: e.target.value })} /></div>
      <div class="field"><label>この日まで</label><input type="date" value=${range.to} onInput=${e => setRange({ ...range, to: e.target.value })} /></div>
      <label class="check"><input type="checkbox" checked=${inLedger} onChange=${e => setInLedger(e.target.checked)} /> 家計（分類 × 月）の集計にも入れる</label>
    </div>
    <p class="hint">「支出（分類 × 月）」のシートも取り込むなら、同じ支出が二重にならないよう、ここはオフ（毎日の支出の表だけに出す）のままにします。</p>
    <h4 class="sub-h">確認（${dates.length ? `${dates[0]}〜${dates[dates.length - 1]}` : '—'}・${tx.length}件）</h4>
    <div class="tbl-wrap" style="max-height:280px"><table class="tbl small"><thead><tr><th>項目</th><th class="num">件数</th><th class="num">合計（円）</th><th>分類</th></tr></thead>
      <tbody>${byItem.map(i => { const have = (finSettings().items || []).find(x => x.name === i.name); const cid = have?.category_id ?? guessCategoryId(i.name, S.ld_fin_categories); return html`<tr><td>${i.name}</td><td class="num">${i.n}</td><td class="num">${yen(i.total, { unit: false })}</td><td class="muted">${S.ld_fin_categories.find(c => c.id === cid)?.name || '未分類（あとで設定で変えられます）'}</td></tr>` })}</tbody></table></div>
    <div class="row-end"><span class="muted small">目標の列は、月ごとの「1日の目標」として保存します</span><span style="flex:1"></span><button class="btn" disabled=${busy || !tx.length} onClick=${run}>${busy ? '書き込み中…' : `${tx.length}件を取り込む`}</button></div>
  </div>`
}

function AssetImport({ s, grid, sheet }) {
  const base = useMemo(() => { try { return { ok: detectAssetCols(grid) } } catch (e) { return { err: e.message } } }, [grid])
  const [line, setLine] = useState(() => /持株/.test(sheet) ? 'espp' : /DC|確定拠出/i.test(sheet) ? 'dc' : 'invest')
  const [map, setMap] = useState(() => (base.ok ? guessAssetMap(grid, base.ok, line) : {}))
  const [unit, setUnit] = useState(1)
  const [range, setRange] = useState({ from: '', to: '' })
  const [acc, setAcc] = useState({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (base.ok) setMap(guessAssetMap(grid, base.ok, line)) }, [line])
  if (base.err) return html`<${Bad} e=${base.err} />`
  const b = base.ok
  const fields = ASSET_FIELDS[line]
  const valueKeys = fields.map(f => f[0]).filter(k => BUCKETS[k] || k === 'total')
  const rows = useMemo(() => parseAssetRows(grid, b, map, unit), [grid, map, unit]).filter(r => (!range.from || r.ym >= range.from) && (!range.to || r.ym <= range.to))
  const hasValue = r => valueKeys.some(k => r[k])
  const actualRows = rows.filter(hasValue)
  const lastActual = actualRows.length ? actualRows[actualRows.length - 1].ym : ''
  const usedValues = valueKeys.filter(k => map[k] != null && map[k] !== '' && !(k === 'total' && ['nisa', 'general', 'cash'].some(x => map[x] != null && map[x] !== '')))
  const bucketFor = k => (k === 'total' ? 'general' : k)
  const accChoice = Object.fromEntries(usedValues.map(k => [bucketFor(k), acc[bucketFor(k)] ?? guessAcc(s, bucketFor(k))]))
  const opts = colOpts(grid, b.dataStart, b.width)
  const run = async () => {
    if (!rows.length) return
    const nb = actualRows.length * usedValues.length
    if (!confirm(`${ymLabel(rows[0].ym)}〜${ymLabel(rows[rows.length - 1].ym)} の ${rows.length}か月分（${LINES[line].label}）を書き込みます。月末残高は ${nb}件（バランスシートの記録）。同じ月の値は上書きします。よろしいですか？`)) return
    setBusy(true)
    const ids = usedValues.length ? await ensureAccounts(s, accChoice, { nisa: 'NISA', general: '一般（特定）口座', cash: '証券口座の現金', dc: '確定拠出年金（DC）', espp: '持株会' }) : {}
    // 積立の列は計画にも入れ、残高のある月（＝過去）は実績にも入れる
    const F = ['plan_value', 'plan_contrib', 'plan_bonus', 'plan_dist', 'contrib', 'bonus', 'incentive', 'shares', 'dist', 'dist_net', 'gain'].filter(k => k in map || (k === 'plan_contrib' && 'contrib' in map) || (k === 'plan_bonus' && 'bonus' in map))
    const am = rows.map(r => {
      const past = hasValue(r) || (lastActual && r.ym <= lastActual)
      const o = { ym: ymStart(r.ym), bucket: line, source: 'excel' }
      for (const k of F) {
        if (k === 'plan_contrib') o[k] = r.contrib ?? null
        else if (k === 'plan_bonus') o[k] = r.bonus ?? null
        else if (k === 'contrib' || k === 'bonus' || k === 'incentive' || k === 'dist' || k === 'dist_net' || k === 'gain' || k === 'shares') o[k] = past ? r[k] ?? null : null
        else o[k] = r[k] ?? null
      }
      return o
    })
    const ok = await api.upsert('ld_asset_months', am, 'user_id,ym,bucket')
    const bal = []
    for (const r of actualRows) for (const k of usedValues) if (r[k]) bal.push({ account_id: ids[bucketFor(k)], as_of: ymEnd(r.ym), amount: r[k] })
    if (bal.length) await api.upsertBalances(bal)
    setBusy(false); if (ok) toast(`${rows.length}か月分を取り込みました`)
  }
  return html`<div class="imp">
    <div class="form f3">
      <div class="field"><label>どの資産のシートか</label><select value=${line} onChange=${e => setLine(e.target.value)}>${Object.entries(LINES).map(([k, v]) => html`<option value=${k} selected=${k === line}>${v.label}</option>`)}</select></div>
      <div class="field"><label>金額の単位</label><select value=${unit} onChange=${e => setUnit(Number(e.target.value))}><option value="1" selected=${unit === 1}>万円</option><option value="0.0001" selected=${unit === 0.0001}>円</option></select></div>
      <div class="field"><label>年・月の列</label><div class="muted small">年 ${b.yearCol >= 0 ? colName(b.yearCol) : '—'}列・月 ${colName(b.monthCol)}列・${b.dataStart + 1}行目から（年は下の行へ引き継ぐ）</div></div>
      <div class="field"><label>この月から</label><input type="month" value=${range.from} onInput=${e => setRange({ ...range, from: e.target.value })} /></div>
      <div class="field"><label>この月まで</label><input type="month" value=${range.to} onInput=${e => setRange({ ...range, to: e.target.value })} /></div>
    </div>
    <h4 class="sub-h">列の対応（見出しから推定。違うものだけ直す）</h4>
    <div class="form f3">${fields.map(([k, label]) => html`<div class="field"><label>${label}</label><select value=${map[k] ?? ''} onChange=${e => setMap({ ...map, [k]: e.target.value === '' ? undefined : Number(e.target.value) })}><option value="">（読まない）</option>${opts.map(([c, l]) => html`<option value=${c} selected=${map[k] === c}>${l}</option>`)}</select></div>`)}</div>
    ${usedValues.length > 0 && html`<h4 class="sub-h">月末残高を記録する科目（バランスシート）</h4>
      <div class="form f3">${usedValues.map(k => html`<div class="field"><label>${k === 'total' ? '合計' : BUCKETS[k]}</label><${AccountSelect} s=${s} bucket=${bucketFor(k)} value=${accChoice[bucketFor(k)]} onChange=${v => setAcc({ ...acc, [bucketFor(k)]: v })} /></div>`)}</div>`}
    <h4 class="sub-h">確認（${rows.length}か月・残高のある月 ${actualRows.length}）</h4>
    <div class="tbl-wrap" style="max-height:300px"><table class="tbl small"><thead><tr><th>年月</th>${fields.filter(([k]) => map[k] != null).map(([, l]) => html`<th class="num">${l.replace(/^月末実績：/, '')}</th>`)}</tr></thead>
      <tbody>${[...rows].reverse().slice(0, 120).map(r => html`<tr class=${hasValue(r) ? '' : 'dim'}><td>${r.ym.replace('-', '/')}</td>${fields.filter(([k]) => map[k] != null).map(([k]) => html`<td class="num">${r[k] == null ? '' : k === 'shares' ? Math.round(r[k]).toLocaleString() : man1(r[k]).replace('万円', '')}</td>`)}</tr>`)}</tbody></table></div>
    <div class="row-end"><span class="muted small">表の数字は万円に直したもの。薄い行は残高がない月（計画だけ）</span><span style="flex:1"></span><button class="btn" disabled=${busy || !rows.length} onClick=${run}>${busy ? '書き込み中…' : `${rows.length}か月分を取り込む`}</button></div>
  </div>`
}

/* ---------------- MoneyForward ME ---------------- */
function MFImport({ s }) {
  const [rows, setRows] = useState(null)
  const [name, setName] = useState('')
  const [err, setErr] = useState(null)
  const [mapping, setMapping] = useState({})
  const [overwrite, setOverwrite] = useState(false)
  const [busy, setBusy] = useState(false)
  const cats = s.ld_fin_categories
  const open = async f => {
    setErr(null)
    try {
      await seedCategories()
      const r = parseMF(decodeText(await readFile(f))); setRows(r); setName(f.name)
      const saved = finSettings().mf_map || {}, m = {}
      for (const x of r) { const k = `${x.big}/${x.mid}`; if (!(k in m)) m[k] = saved[k] ?? guessCategoryId(x.mid, S.ld_fin_categories) ?? guessCategoryId(x.big, S.ld_fin_categories) ?? '' }
      setMapping(m)
    } catch (e) { setErr(e.message || String(e)) }
  }
  const have = useMemo(() => new Set(s.ld_fin_transactions.map(t => t.external_id).filter(Boolean)), [s.ld_fin_transactions])
  const keys = useMemo(() => { if (!rows) return []; const m = new Map(); for (const x of rows) { const k = `${x.big}/${x.mid}`; const v = m.get(k) || { k, n: 0, total: 0 }; v.n++; v.total += x.amount; m.set(k, v) } return [...m.values()].sort((a, b) => a.total - b.total) }, [rows])
  const fresh = rows ? rows.filter(r => !have.has(r.external_id)) : []
  const run = async () => {
    const list = overwrite ? rows : fresh
    if (!list.length || !confirm(`${list.length}件を書き込みます（取り込み済み ${rows.length - fresh.length}件は${overwrite ? '上書き' : 'そのまま'}）。よろしいですか？`)) return
    setBusy(true)
    await saveFinSettings({ mf_map: { ...(finSettings().mf_map || {}), ...Object.fromEntries(Object.entries(mapping).map(([k, v]) => [k, v || null])) } })
    const rules = finSettings().rules || []
    const ok = await api.upsert('ld_fin_transactions', list.map(x => { const r = applyRules(x.merchant, rules); return { date: x.date, amount: x.amount, category_id: r?.category_id || mapping[`${x.big}/${x.mid}`] || null, item: r?.item || '', merchant: x.merchant, memo: x.memo, account: x.account, source: 'mf_csv', external_id: x.external_id, excluded: !x.counted || x.transfer } }), 'user_id,external_id', { ignore: !overwrite })
    setBusy(false); if (ok) toast(`${list.length}件を取り込みました`)
  }
  return html`<${Card} title="MoneyForward ME の入出金 CSV" sub="MoneyForward ME（Web）の「家計簿 → 入出金 → ダウンロード（CSV）」のファイル。1か月ずつでも、まとめてでも。ID で重複を防ぎます">
    <div class="row-c" style="justify-content:flex-start"><${FilePick} accept=".csv,text/csv" onFile=${open} label="CSV を選ぶ" />${name && html`<span class="muted small">${name}</span>`}</div>
    ${err && html`<${Bad} e=${err} />`}
    ${rows && html`<p class="small" style="margin-top:10px">${rows.length}件（${rows[0]?.date ? fmtDate(rows.map(r => r.date).sort()[0]) : ''}〜${fmtDate(rows.map(r => r.date).sort().pop())}）・新しいもの <b>${fresh.length}件</b>・計算対象外や振替 ${rows.filter(r => !r.counted || r.transfer).length}件（家計の集計に入れない）</p>
      <h4 class="sub-h">分類の対応（大項目 / 中項目 → こちらの分類）</h4>
      <div class="tbl-wrap" style="max-height:340px"><table class="tbl small"><thead><tr><th>MoneyForward</th><th class="num">件数</th><th class="num">合計</th><th>こちらの分類</th></tr></thead>
        <tbody>${keys.map(k => html`<tr><td>${k.k}</td><td class="num">${k.n}</td><td class="num">${yen(k.total, { unit: false })}</td><td><select value=${mapping[k.k] || ''} onChange=${e => setMapping({ ...mapping, [k.k]: e.target.value })}><option value="">未分類</option>${cats.map(c => html`<option value=${c.id} selected=${mapping[k.k] === c.id}>${c.code ? c.code + ' ' : ''}${c.name}</option>`)}</select></td></tr>`)}</tbody></table></div>
      <div class="row-end"><label class="check"><input type="checkbox" checked=${overwrite} onChange=${e => setOverwrite(e.target.checked)} /> 取り込み済みの行も上書きする（手で直した分類も戻ります）</label><span style="flex:1"></span><button class="btn" disabled=${busy || !(overwrite ? rows.length : fresh.length)} onClick=${run}>${busy ? '書き込み中…' : `${overwrite ? rows.length : fresh.length}件を取り込む`}</button></div>`}
    <p class="hint">店名ルール（毎日の支出 → 目標・項目・自動分類）に合うものは、そちらの分類・項目が優先されます。MoneyForward ME には個人向けの API がないため、CSV で取り込みます。</p>
  <//>`
}

/* ---------------- SBI証券 ---------------- */
function SBIImport({ s }) {
  const [res, setRes] = useState(null)
  const [err, setErr] = useState(null)
  const [asOf, setAsOf] = useState(todayKey())
  const [buckets, setBuckets] = useState([])
  const [acc, setAcc] = useState({})
  const [cash, setCash] = useState('')
  const [busy, setBusy] = useState(false)
  const open = async f => { setErr(null); try { const r = parseSBI(decodeText(await readFile(f))); setRes(r); setAsOf(r.asOf); setBuckets(r.sections.map(x => x.bucket)) } catch (e) { setErr(e.message || String(e)) } }
  const sums = {}; if (res) res.sections.forEach((sec, i) => { const b = buckets[i]; if (!b) return; const x = (sums[b] ||= { value: 0, gain: 0 }); x.value += sec.value; x.gain += sec.gain })
  if (cash !== '' && Number(cash)) sums.cash = { value: Number(cash) * 10000, gain: 0 }
  const choice = Object.fromEntries(Object.keys(sums).map(b => [b, acc[b] ?? guessAcc(s, b)]))
  const run = async () => {
    if (!Object.keys(sums).length || !confirm(`${fmtDate(asOf)} の残高として ${Object.entries(sums).map(([b, x]) => `${BUCKETS[b]} ${man1(x.value / 10000)}`).join('・')} を記録します。よろしいですか？`)) return
    setBusy(true)
    const ids = await ensureAccounts(s, choice, { nisa: 'SBI証券 NISA', general: 'SBI証券 特定口座', cash: 'SBI証券 現金（買付余力）' })
    await api.upsertBalances(Object.entries(sums).map(([b, x]) => ({ account_id: ids[b], as_of: asOf, amount: Math.round(x.value / 100) / 100 })))
    const gain = (sums.nisa?.gain || 0) + (sums.general?.gain || 0)
    if (gain) await api.upsert('ld_asset_months', [{ ym: ymStart(ymKey(asOf)), bucket: 'invest', gain: Math.round(gain / 100) / 100 }], 'user_id,ym,bucket')
    setBusy(false); toast('SBI証券の残高を記録しました')
  }
  return html`<${Card} title="SBI証券の保有証券 CSV" sub="SBI証券（PC サイト）の「口座管理 → ポートフォリオ」にある CSV ダウンロードのファイル。預り区分（NISA・特定など）ごとに評価額を合計して、バランスシートの残高として記録します">
    <div class="row-c" style="justify-content:flex-start"><${FilePick} accept=".csv,text/csv" onFile=${open} label="CSV を選ぶ" /></div>
    ${err && html`<${Bad} e=${err} />`}
    ${res && html`<div class="tbl-wrap" style="margin-top:10px"><table class="tbl small"><thead><tr><th>区分</th><th class="num">銘柄</th><th class="num">評価額</th><th class="num">損益</th><th>入れ先</th></tr></thead>
      <tbody>${res.sections.map((sec, i) => html`<tr><td>${sec.label}</td><td class="num">${sec.items.length}</td><td class="num">${yen(sec.value, { unit: false })}</td><td class=${cls('num', sec.gain < 0 && 'neg')}>${yen(sec.gain, { unit: false, sign: true })}</td>
        <td><select value=${buckets[i] || ''} onChange=${e => setBuckets(buckets.map((x, j) => (j === i ? e.target.value : x)))}><option value="nisa" selected=${buckets[i] === 'nisa'}>NISA</option><option value="general" selected=${buckets[i] === 'general'}>一般（特定）</option><option value="" selected=${!buckets[i]}>入れない</option></select></td></tr>`)}</tbody></table></div>
      <div class="form f3" style="margin-top:10px">
        <div class="field"><label>残高の日付</label><input type="date" value=${asOf} onInput=${e => setAsOf(e.target.value)} /></div>
        <div class="field"><label>証券口座の現金（任意）</label><div class="inp-u"><input type="number" step="any" value=${cash} onInput=${e => setCash(e.target.value)} placeholder="CSV に入っていないとき" /><span>万円</span></div></div>
      </div>
      <h4 class="sub-h">記録する科目</h4>
      <div class="form f3">${Object.keys(sums).map(b => html`<div class="field"><label>${BUCKETS[b]}：${man1(sums[b].value / 10000)}</label><${AccountSelect} s=${s} bucket=${b} value=${choice[b]} onChange=${v => setAcc({ ...acc, [b]: v })} /></div>`)}</div>
      <div class="row-end"><span class="muted small">損益の合計は、その月の「含み益（実績）」として保存します</span><span style="flex:1"></span><button class="btn" disabled=${busy} onClick=${run}>${busy ? '記録中…' : '残高を記録する'}</button></div>`}
    <p class="hint">SBI証券には個人向けの API がないため CSV で取り込みます。ID・パスワードはこのアプリに保存しません。</p>
  <//>`
}

/* ---------------- Gmail（カード利用通知） ---------------- */
async function sha256(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') }
function GmailSetup({ s }) {
  const T = 'ld_fin_ingest_tokens'
  const [tokens, setTokens] = useState(null)
  const [fresh, setFresh] = useState(null)
  const load = () => S.backend.listTokens(T).then(setTokens).catch(() => setTokens([]))
  useEffect(() => { load() }, [])
  const create = async () => {
    const raw = crypto.getRandomValues(new Uint8Array(24)); const token = 'ldf_' + btoa(String.fromCharCode(...raw)).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]))
    await S.backend.addToken(await sha256(token), 'Gmail', T); setFresh(token); load()
  }
  const endpoint = `${SUPABASE_URL}/functions/v1/fin-ingest`
  const recent = s.ld_fin_transactions.filter(t => t.source === 'gmail').slice(-1)[0]
  return html`<${Card} title="Gmail のカード利用通知から自動で取り込む" sub="自分の Google アカウントで動く Google Apps Script が、カード会社の「ご利用のお知らせ」メールを定期的に探し、日付・金額・店名だけを送ります">
    <ol class="steps">
      <li><b>取り込み用のキーを作る</b>
        <div class="row-c" style="justify-content:flex-start"><button class="btn small" onClick=${create}>キーを発行</button><span class="muted small">キーは発行したときに一度だけ表示されます（保存されるのはハッシュだけ）</span></div>
        ${fresh && html`<div class="secret"><code>${fresh}</code><button class="btn small soft" onClick=${() => { navigator.clipboard?.writeText(fresh); toast('コピーしました') }}>コピー</button></div>`}
        ${tokens?.length > 0 && html`<ul class="tokens">${tokens.map(t => html`<li><span>${t.label}</span><small class="muted">発行 ${fmtDate(t.created_at.slice(0, 10))}${t.last_used_at ? `・最終受信 ${fmtDate(t.last_used_at.slice(0, 10))}` : '・まだ受信なし'}</small><button class="link" onClick=${async () => { if (confirm('このキーを無効にしますか？')) { await S.backend.removeToken(t.token_hash, T); load() } }}>無効にする</button></li>`)}</ul>`}
      </li>
      <li><b>Apps Script を自分の Google アカウントに入れる</b>
        <ul class="small"><li><a href="https://script.google.com/" target="_blank" rel="noopener">script.google.com</a> で「新しいプロジェクト」→ リポジトリの <code>tools/gmail-capture.gs</code> の中身を貼る</li>
          <li>「プロジェクトの設定 → スクリプト プロパティ」に <code>INGEST_TOKEN</code>（上のキー）と <code>INGEST_URL</code>（下の送信先）を入れる</li>
          <li><code>dryRun</code> を実行して、メールが正しく読めるか（ログに日付・金額・店名が出るか）を確かめる。最初の実行で Gmail を読む許可を求められます</li>
          <li>正しく読めていたら <code>backfill</code> を実行（過去60日分をまとめて送る）</li>
          <li><code>install</code> を実行すると、30分ごとに直近3日分を自動で送ります（同じメールは何度送っても二重になりません。止めるときは <code>uninstall</code>）</li></ul>
        <div class="code"><div class="muted small">送信先</div><code>${endpoint}</code></div>
      </li>
      <li><b>分類を整える</b><p class="small muted">店名で分類・項目を決めるルールは「毎日の支出 → 目標・項目・自動分類」で。受け口（Edge Function fin-ingest）がこのルールを使って分類します。</p></li>
    </ol>
    <p class="hint">対応しているメール：三井住友カード（Vpass・Olive）、楽天カード、JCB、セゾン、PayPayカード、イオン、エポス、dカード など「利用日・利用先・利用金額」が書かれた通知。メールの本文そのものは送りません。${recent ? `最後に受け取った明細：${fmtDate(recent.date)} ${recent.merchant}` : ''}</p>
  <//>`
}
