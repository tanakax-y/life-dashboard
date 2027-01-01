// 設定：プロフィール・家族・LifeLog 連携・ヘルスケア連携・データ
import { html, useState, useEffect, useRef, ageAt, todayKey, fmtDate, cls, keyToDate, birthdayIssue, isExpected, BIRTHDAY_MIN, birthdayMax } from '../lib.js'
import { useStore, api, S, useLifelog, SUPABASE_URL, reloadLifelog, ensureFin, FIN_TABLES } from '../store.js'
import { Card, PageHead, Empty, Pill, go } from '../ui.js'
import { Icon } from '../icons.js'
import { RELATIONS, schoolStage } from '../sim.js'
import { DIMS, guessDim } from '../analysis.js'
import { PersonModal } from './common.js'
import { toast } from '../store.js'
import { METRICS } from './log.js'
import { TABLES } from '../store.js'
import { SOURCES, sourceState, lastDayOf } from '../sources.js'

export function Settings({ sub }) {
  const s = useStore()
  useEffect(() => { if (sub) setTimeout(() => document.getElementById('set-' + sub)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60) }, [sub])
  return html`<div class="page narrow">
    <${PageHead} title="設定" sub=${s.backend?.demo ? 'デモモードです。変更はこの端末にだけ保存されます' : 'データは LifeLog と同じ Supabase に保存され、iPhone と PC で共有されます'} />
    <${DataSources} s=${s} />
    <${Profile} s=${s} />
    <${People} s=${s} />
    <${LifeLogLink} s=${s} />
    <${HealthLink} s=${s} />
    <${DataSec} s=${s} />
    <${Changelog} />
  </div>`
}

// データ連携：取り込み元ごとに、最後に入ったデータ・件数・止まっていないか（sources.js の一覧から）
const STATE = { ok: ['届いている', 'var(--good)'], stale: ['止まっている', 'var(--critical)'], none: ['まだなし', 'var(--muted2)'], manual: ['随時', 'var(--s1)'], error: ['読めない', 'var(--warning)'] }
function DataSources({ s }) {
  const [st, setSt] = useState(null)
  const load = async () => {
    setSt(null)
    const out = {}
    await Promise.all(SOURCES.map(async x => { try { out[x.id] = await S.backend.sourceStatus(x) } catch (e) { out[x.id] = { error: e.message || String(e) } } }))
    setSt(out)
  }
  useEffect(() => { load() }, [s.backend])
  const today = todayKey()
  const rows = SOURCES.map(x => {
    const r = st?.[x.id] || {}, lastDay = lastDayOf(x, r.last)
    const { state, days } = r.error ? { state: 'error', days: null } : sourceState(x, lastDay, today)
    return { x, r, lastDay, state, days }
  })
  const bad = rows.filter(y => y.state === 'stale' || y.state === 'error')
  const btn = (to, label) => html`<button class="link small" onClick=${e => { e.stopPropagation(); go(...to) }}>${label}</button>`
  return html`<${Card} title="データ連携" id="set-sources" sub="どこから・いつデータが入るかの一覧です。「止まっている」は、決まった日数データが届いていないものです"
    right=${html`<button class="icon-btn" onClick=${load} title="読み直す" aria-label="読み直す"><${Icon} name="refresh" /></button>`}>
    ${!st ? html`<div class="loading small">読み込み中…</div>` : html`
    <ul class="src-list">${rows.map(({ x, r, lastDay, state, days }) => html`<li class=${'st-' + state}>
      <button class="src-main" onClick=${() => go(...x.go)}>
        <b>${x.label}</b><${Pill} color=${STATE[state][1]} title=${r.error || ''}>${STATE[state][0]}<//>
        <span class="src-last">${lastDay ? `最後 ${fmtDate(lastDay)}（${days === 0 ? '今日' : `${days}日前`}）` : 'データなし'}${r.count != null ? `・${r.count.toLocaleString()}件` : ''}</span>
        <small class="muted">${x.how}・${x.when}${x.stale ? `・${x.stale}日来なければ知らせる` : x.monthly ? '・2日になっても前月末がなければ知らせる' : ''}</small>
      </button>
      ${x.setup && btn([x.setup[0], x.setup[1]], x.setup[2] + ' ›')}
    </li>`)}</ul>
    ${bad.length > 0 && html`<h4 class="sub-h">直し方</h4><ul class="small">${bad.map(({ x, r }) => html`<li><b>${x.label}：</b>${r.error ? `読み込めませんでした（${r.error}）` : x.fix} ${btn(x.go, 'ボードを開く ›')}</li>`)}</ul>`}`}
  <//>`
}

function Profile({ s }) {
  const p = s.profile
  const [v, setV] = useState({ display_name: p.display_name, birthday: p.birthday || '', life_expectancy: p.life_expectancy, retire_age: p.retire_age })
  const dirty = v.display_name !== p.display_name || (v.birthday || null) !== (p.birthday || null) || Number(v.life_expectancy) !== p.life_expectancy || Number(v.retire_age) !== p.retire_age
  // 自分の誕生日は「まだ生まれていない」もありえないので、今日より先もエラーにする
  const bErr = v.birthday ? (birthdayIssue(v.birthday) || (v.birthday > todayKey() ? '今日より先の日付になっています' : null)) : null
  const save = () => { if (bErr) return; api.saveProfile({ display_name: v.display_name, birthday: v.birthday || null, life_expectancy: Number(v.life_expectancy) || 90, retire_age: Number(v.retire_age) || 65 }) }
  return html`<${Card} title="プロフィール" id="set-profile">
    <div class="form">
      <div class="field"><label>呼び名</label><input value=${v.display_name} onInput=${e => setV({ ...v, display_name: e.target.value })} placeholder="ホームのあいさつに使います" /></div>
      <div class=${cls('field', bErr && 'has-err')}><label>誕生日</label><input type="date" min=${BIRTHDAY_MIN} max=${todayKey()} value=${v.birthday} onInput=${e => setV({ ...v, birthday: e.target.value })} />${bErr ? html`<div class="hint err" role="alert">⚠ ${bErr}</div>` : v.birthday && html`<div class="hint">いま ${ageAt(v.birthday)}歳</div>`}</div>
      <div class="field"><label>想定寿命（人生カレンダー・残り時間）</label><div class="inp-u"><input type="number" min="50" max="120" value=${v.life_expectancy} onInput=${e => setV({ ...v, life_expectancy: e.target.value })} /><span>歳</span></div></div>
      <div class="field"><label>リタイア予定</label><div class="inp-u"><input type="number" min="40" max="90" value=${v.retire_age} onInput=${e => setV({ ...v, retire_age: e.target.value })} /><span>歳</span></div></div>
    </div>
    <div class="row-end"><span style="flex:1"></span><button class="btn" disabled=${!dirty || !!bErr} onClick=${save}>保存</button></div>
  <//>`
}

// 家族の一覧の1行（年齢・学年。誕生日の入力ミスは赤で知らせる）
function personLine(x) {
  const rel = RELATIONS[x.relation]
  if (!x.birthday) return html`${rel}・誕生日未登録`
  const bad = birthdayIssue(x.birthday)
  if (bad) return html`${rel}・<span class="err">⚠ 誕生日が${bad}</span>`
  if (isExpected(x.birthday)) return html`${rel}・${fmtDate(x.birthday)} 誕生予定`
  return html`${rel}・${fmtDate(x.birthday)}生まれ・${ageAt(x.birthday)}歳${x.relation === 'child' ? `・${schoolStage(x.birthday, new Date().getFullYear()).label}` : ''}`
}

function People({ s }) {
  const [edit, setEdit] = useState(null)
  return html`<${Card} title="家族・大切な人" id="set-people" sub="未来年表の年齢・学年、教育費、「あと何回会えるか」に使います" right=${html`<button class="btn small soft" onClick=${() => setEdit({ relation: 'child', color: '#eb6834' })}><${Icon} name="plus" size="14" /> 追加</button>`}>
    ${!s.ld_people.length ? html`<${Empty} icon="👪" text="パートナー・子ども・親などを登録しましょう。" />` : html`<ul class="people">${s.ld_people.map(x => html`<li onClick=${() => setEdit(x)}>
      <span class="dot big" style=${{ background: x.color }}></span>
      <div><b>${x.name}</b><small class="muted">${personLine(x)}</small></div>
      <${Icon} name="edit" size="16" /></li>`)}</ul>`}
    ${edit && html`<${PersonModal} value=${edit} onClose=${() => setEdit(null)} />`}
  <//>`
}

function LifeLogLink({ s }) {
  const ll = useLifelog()
  const map = s.profile.settings?.actionMap || {}
  const [url, setUrl] = useState(s.profile.settings?.lifelogUrl || '')
  return html`<${Card} title="LifeLog との連携" id="set-lifelog" sub="LifeLog（タスク・時間・デイリー・メモ）のデータを読み取って集計します。LifeLog 側のデータは変更しません">
    <div class="form">
      <div class="field full"><label>LifeLog の URL（サイドバーのリンク先）</label><div class="quick"><input value=${url} placeholder="https://tanakax-y.github.io/task-board/（PC だけなら http://localhost:5176）" onInput=${e => setUrl(e.target.value)} /><button class="btn soft" onClick=${() => api.setting('lifelogUrl', url.trim())}>保存</button></div></div>
    </div>
    <h4 class="sub-h">アクションの分類</h4>
    <p class="hint">LifeLog の「時間」のアクションを、ダッシュボードの分類（睡眠・仕事・自己投資・家族…）に対応づけます。名前やアイコンから自動で推定しているので、違うものだけ直してください。</p>
    ${!ll ? html`<div class="loading small">読み込み中…</div>` : ll.error ? html`<p class="neg">${ll.error}</p>` : !ll.actions.length ? html`<p class="muted">LifeLog にアクションがありません</p>` : html`
    <table class="tbl"><tbody>${ll.actions.filter(a => !a.archived).map(a => html`<tr><td>${a.icon} ${a.name}</td><td>
      <select value=${map[a.id] || ''} onChange=${e => api.setting('actionMap', { ...map, [a.id]: e.target.value || undefined })}>
        <option value="" selected=${!map[a.id]}>自動（${DIMS[guessDim(a)].label}）</option>
        ${Object.entries(DIMS).map(([k, d]) => html`<option value=${k} selected=${map[a.id] === k}>${d.label}</option>`)}
      </select></td></tr>`)}</tbody></table>`}
    <div class="row-end"><span class="muted small">${ll && !ll.error ? `読み込み済み：時間 ${ll.logs.length}件・デイリー ${ll.dailyValues.length}件・タスク ${ll.items.length}件・メモ ${ll.memos.length}件（過去約13ヶ月）` : ''}</span><span style="flex:1"></span><button class="btn small ghost" onClick=${reloadLifelog}>読み直す</button></div>
  <//>`
}

async function sha256(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') }
function HealthLink({ s }) {
  const [tokens, setTokens] = useState(null)
  const [fresh, setFresh] = useState(null)
  const [csv, setCsv] = useState('')
  const load = () => S.backend.listTokens().then(setTokens).catch(() => setTokens([]))
  useEffect(() => { load() }, [])
  const endpoint = `${SUPABASE_URL}/functions/v1/health-ingest`
  const create = async () => {
    const raw = crypto.getRandomValues(new Uint8Array(24)); const token = 'ldh_' + btoa(String.fromCharCode(...raw)).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]))
    await S.backend.addToken(await sha256(token), 'iPhone'); setFresh(token); load()
  }
  const importCsv = () => {
    const rows = []
    for (const line of csv.split(/\r?\n/)) {
      const [day, metric, value] = line.split(/[,\t]/).map(x => x?.trim())
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || !metric || value === '' || isNaN(Number(value))) continue
      rows.push({ day, metric, value: Number(value), unit: METRICS[metric]?.unit || '', source: 'csv' })
    }
    if (!rows.length) return toast('取り込める行がありませんでした（日付,指標,値 の形式）', 'error')
    api.upsertHealth(rows); setCsv('')
  }
  const example = JSON.stringify({ date: todayKey(), metrics: { steps: 8123, weight_kg: 70.2, active_kcal: 420, diet_kcal: 1850, protein_g: 78, fat_g: 62, carbs_g: 240 } }, null, 2)
  const guide = 'https://github.com/tanakax-y/life-dashboard/blob/main/docs/iphone-shortcut.md'
  return html`<${Card} title="iPhone ヘルスケア連携" id="set-health" sub="ヘルスケアの数値を毎日 Supabase に送り、ログ分析・ツイン・ライフDD に反映します（LifeLog からも同じテーブルを使えます）">
    <ol class="steps">
      <li><b>取り込み用のキーを作る</b>
        <div class="row-c"><button class="btn small" onClick=${create}>キーを発行</button><span class="muted small">キーは発行したときに一度だけ表示されます（保存されるのはハッシュだけ）</span></div>
        ${fresh && html`<div class="secret"><code>${fresh}</code><button class="btn small soft" onClick=${() => { navigator.clipboard?.writeText(fresh); toast('コピーしました') }}>コピー</button></div>`}
        ${tokens?.length > 0 && html`<ul class="tokens">${tokens.map(t => html`<li><span>${t.label}</span><small class="muted">発行 ${fmtDate(t.created_at.slice(0, 10))}${t.last_used_at ? `・最終受信 ${fmtDate(t.last_used_at.slice(0, 10))}` : '・まだ受信なし'}</small><button class="link" onClick=${async () => { if (confirm('このキーを無効にしますか？')) { await S.backend.removeToken(t.token_hash); load() } }}>無効にする</button></li>`)}</ul>`}
      </li>
      <li><b>iPhone の「ショートカット」アプリで、毎朝送るオートメーションを作る</b>
        <p class="small">作り方は <a href=${guide} target="_blank" rel="noopener">iPhone ショートカットの作り方</a> に1手順ずつまとめています（iPhone で開きながら作れます）。あらまし：</p>
        <ul class="small muted">
          <li>「ヘルスケアサンプルを検索」で、昨日の 歩数・体重・摂取エネルギー・たんぱく質 などを取り出し、1日の合計（体重は平均）を計算</li>
          <li>「URLの内容を取得」：方法 POST、URL は下の送信先、ヘッダ <code>x-ingest-token</code> に発行したキー、本文は JSON で <code>date</code> と <code>metrics</code></li>
          <li>「個人用オートメーション → 時刻」で毎朝動かす</li>
        </ul>
        <div class="code"><div class="muted small">送信先</div><code>${endpoint}</code></div>
        <div class="code"><div class="muted small">本文の例</div><pre>${example}</pre></div>
        <p class="small muted">使える指標：${Object.entries(METRICS).map(([k, M]) => `${k}（${M.label}）`).join('、')}</p>
        <p class="hint">Google Health（旧 Fitbit）や あすけん のデータは、それぞれのアプリからヘルスケアに書き込むようにしておけば、同じショートカットで送れます（Google Health：プロフィール → パートナーアプリ → Apple Health／あすけん：アプリの設定からヘルスケア連携）。
          同じ日・同じ指標を送り直すと上書きされます。0 は「記録なし」として扱います（エクササイズを除く）。受け口は Supabase Edge Function「health-ingest」（デプロイ済み）。</p>
      </li>
      <li><b>または CSV で取り込む</b>
        <p class="small muted">1行に「日付,指標,値」。例：<code>2026-11-27,steps,8123</code></p>
        <textarea rows="4" class="full-w" value=${csv} onInput=${e => setCsv(e.target.value)} placeholder="2026-11-27,steps,8123&#10;2026-11-27,sleep_hours,6.5"></textarea>
        <div class="row-end"><span style="flex:1"></span><button class="btn small" disabled=${!csv.trim()} onClick=${importCsv}>取り込む</button></div>
      </li>
    </ol>
  <//>`
}

function DataSec({ s }) {
  const exportAll = async () => {
    await S.loading // 前回の内容を先に出しているあいだは、最新になるのを待つ
    await ensureFin() // 家計・資産の月次は、お金の画面を開くまで読んでいないことがある
    const out = { exported_at: new Date().toISOString(), profile: S.profile }
    for (const t of [...TABLES, ...FIN_TABLES]) out[t] = S[t]
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `lifedashboard-${todayKey()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const counts = [['出来事', s.ld_events.length], ['職歴', s.ld_career.length], ['スキル', s.ld_skills.length], ['リスト', s.ld_list_items.length], ['名言・心得', s.ld_quotes.length], ['リスク', s.ld_risks.length], ['目標', s.ld_goals.length], ['残高の記録', s.ld_balances.length]]
  return html`<${Card} title="データ" id="set-data">
    <div class="tags">${counts.map(([l, n]) => html`<${Pill}>${l} ${n}<//>`)}</div>
    <div class="row-end" style="margin-top:12px"><span class="muted small">ダッシュボードのデータを JSON でバックアップ</span><span style="flex:1"></span><button class="btn small soft" onClick=${exportAll}>JSON で書き出す</button></div>
  <//>`
}

// 更新履歴：このアプリの変更（GitHub の main に入った変更）を新しい順に。リポジトリは公開なので、ログインなしで読める
const REPO = 'tanakax-y/life-dashboard'
const CL_KEY = 'ld:changelog', CL_SEEN = 'ld:changelog.seen'
function Changelog() {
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
  return html`<${Card} title="更新履歴" id="set-changelog" sub=${`このアプリに入った変更です（新しい順）${fresh ? `。前に見たあとの変更 ${fresh}件` : ''}`}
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
