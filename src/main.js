// LifeDashboard 本体：ログイン・レイアウト・画面の切り替え
import { html, render, useState, useEffect, cls } from './lib.js'
import { sb, useStore, startRemote, startDemo, S, resetDemo, net, useOffline, storedSession, clearDataCache, setCacheUser, usePending, flushOutbox } from './store.js'
import { reloadStudyplus } from './studyplus.js'
import { Toast } from './ui.js'
import { Icon } from './icons.js'
import { Home } from './pages/home.js'
import { Years } from './pages/timeline.js'
import { Places } from './pages/places.js'
import { Diary } from './pages/diary.js'
import { World } from './pages/world.js'
import { Vision } from './pages/vision.js'
import { Words } from './pages/words.js'
import { Money } from './pages/money.js'
import { Risk } from './pages/risk.js'
import { LogPage } from './pages/log.js'
import { Health } from './pages/health.js'
import { Digital } from './pages/digital.js'
import { Learn } from './pages/learn.js'
import { Career } from './pages/career.js'
import { Network } from './pages/network.js'
import { Settings } from './pages/settings.js'
import { DataLink } from './pages/datalink.js'
import { Changelog } from './pages/changelog.js'
import { useNotices, Bell, NoticePanel, pageMarks, setPageLabels } from './notify.js'

// メニュー（docs/redesign-2026-12.md 3章）。振り返りと未来年表は「年表」に、旅は「旅と場所」に、本は「学び → 本棚」に、心得・名言は「言葉」に分けた
export const PAGES = [
  { id: 'home', label: 'ホーム', icon: 'home', C: Home, group: 'いま' },
  { id: 'diary', label: '日記', icon: 'diary', C: Diary, group: '記録' },
  { id: 'travel', label: '旅と場所', icon: 'flag', C: Places, group: '記録' },
  { id: 'years', label: '年表', icon: 'future', C: Years, group: '時の流れ' },
  { id: 'world', label: '世の中の予定', icon: 'globe', C: World, group: '時の流れ' },
  { id: 'log', label: '時間と習慣', icon: 'clock', C: LogPage, group: '暮らし' },
  { id: 'health', label: '健康', icon: 'heart', C: Health, group: '暮らし' },
  { id: 'digital', label: 'デジタル', icon: 'screen', C: Digital, group: '暮らし' },
  { id: 'learn', label: '学び・本棚', icon: 'cap', C: Learn, group: '成長' },
  { id: 'career', label: 'キャリア', icon: 'briefcase', C: Career, group: '成長' },
  { id: 'network', label: '人脈', icon: 'network', C: Network, group: '成長' },
  { id: 'vision', label: '夢・目標', icon: 'star', C: Vision, group: '指針' },
  { id: 'words', label: '言葉', icon: 'quote', C: Words, group: '指針' },
  { id: 'money', label: 'お金・CF', icon: 'money', C: Money, group: 'お金と備え' },
  { id: 'risk', label: 'リスク・保険', icon: 'shield', C: Risk, group: 'お金と備え' },
  // データ連携と更新履歴は、設定ではなく「状態を見る」ページなので、設定から分けて並べる
  { id: 'sources', label: 'データ連携', icon: 'pulse', C: DataLink, group: '' },
  { id: 'changelog', label: '更新履歴', icon: 'refresh', C: Changelog, group: '' },
  { id: 'settings', label: '設定', icon: 'gear', C: Settings, group: '' },
]
setPageLabels(PAGES)
const MOBILE = ['home', 'diary', 'health', 'money']
// 前の構成のリンク（ブックマーク・お知らせ・ほかのボードのボタン）を新しい場所へ
const MOVED = {
  future: sub => ['years', { table: 'table', countdown: 'countdown', weeks: 'weeks' }[sub] || ''],
  past: sub => sub === 'travel' ? ['travel', ''] : sub === 'career' ? ['career', 'history'] : sub === 'skills' ? ['career', 'skills'] : ['years', sub === 'curve' ? 'curve' : 'history'],
  library: sub => sub === 'principle' || sub === 'quote' ? ['words', sub] : ['learn', 'books'],
  // 設定の中にあったデータ連携・更新履歴（#/settings/sources・#/settings/changelog）
  settings: sub => sub === 'sources' || sub === 'changelog' ? [sub, ''] : ['settings', sub],
}

function useRoute() {
  const parse = () => {
    let [, p = 'home', sub = ''] = (location.hash || '').split('/')
    if (MOVED[p]) { [p, sub] = MOVED[p](sub); history.replaceState(null, '', `#/${p}${sub ? '/' + sub : ''}`) }
    return { page: PAGES.some(x => x.id === p) ? p : 'home', sub }
  }
  const [r, setR] = useState(parse)
  useEffect(() => { const f = () => { setR(parse()); window.scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}

// アプリの新しい版が裏で端末にそろったら知らせる（sw.js）。次に開いたときには自動で新しい版になる
let updReady = false
const updSubs = new Set()
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.type === 'update-ready') { updReady = true; updSubs.forEach(f => f(true)) } })
function useAppUpdate() {
  const [v, setV] = useState(updReady)
  useEffect(() => { updSubs.add(setV); setV(updReady); return () => updSubs.delete(setV) }, [])
  return v
}

function Shell({ session, demo }) {
  const s = useStore()
  const { page, sub } = useRoute()
  const [more, setMore] = useState(false)
  useEffect(() => setMore(false), [page, sub])
  // お知らせ（更新あり・更新漏れ・もうすぐ）
  const nt = useNotices(page)
  const [ntOpen, setNtOpen] = useState(false)
  const marks = pageMarks(nt.list)
  const ntWarn = nt.list.some(n => n.kind === 'stale')
  const mark = id => marks[id] && html`<i class=${cls('nav-dot', marks[id].warn && 'warn')} title=${marks[id].warn ? '更新漏れがあります' : '更新があります'}>${marks[id].n}</i>`
  const P = PAGES.find(p => p.id === page)
  const lifelogUrl = s.profile.settings?.lifelogUrl || 'https://tanakax-y.github.io/task-board/'
  const signOut = () => { if (!demo && pending && !confirm(`まだ送っていない変更が ${pending}件あります。ログアウトしても端末には残り、次にログインしたときに送ります。ログアウトしますか？`)) return; if (demo) { localStorage.removeItem('ld:demo'); location.reload() } else sb.auth.signOut() }
  useEffect(() => { document.title = `${P.label}｜LifeDashboard` }, [P])
  const offline = useOffline()
  const pending = usePending()
  const upd = useAppUpdate()
  // 電波が戻ったら、最新のデータを読み直す
  useEffect(() => {
    if (demo) return
    const f = () => { if (S.backend && !S.backend.demo) { const uid = S.backend.userId; flushOutbox().finally(() => { startRemote(uid); reloadStudyplus() }) } }
    addEventListener('online', f); return () => removeEventListener('online', f)
  }, [demo])
  const atText = net.at ? new Date(net.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
  let groups = []
  for (const p of PAGES) { const g = groups.find(x => x.name === p.group); if (g) g.items.push(p); else groups.push({ name: p.group, items: [p] }) }
  return html`<div class="shell">
    <aside class="side">
      <div class="brand-row"><a class="brand" href="#/home"><img src="icon.svg" alt="" /><span>LifeDashboard</span></a><${Bell} n=${nt.list.length} warn=${ntWarn} onClick=${() => setNtOpen(!ntOpen)} /></div>
      <nav>${groups.map(g => html`<div class="nav-g">${g.name && html`<div class="nav-h">${g.name}</div>`}
        ${g.items.map(p => html`<a href=${'#/' + p.id} class=${cls('nav-i', p.id === page && 'on')}><${Icon} name=${p.icon} /><span>${p.label}</span>${mark(p.id)}</a>`)}</div>`)}</nav>
      <div class="side-f">
        <a class="nav-i" href=${lifelogUrl} target="_blank" rel="noopener"><${Icon} name="external" /><span>LifeLog を開く</span></a>
        <div class="who">${demo ? html`<span class="pill demo">デモモード</span>` : html`<span class="muted" title=${session?.user?.email}>${s.profile.display_name || 'ログイン中'}</span>`}
          <button class="link" onClick=${signOut}>${demo ? 'デモを終了' : 'ログアウト'}</button></div>
      </div>
    </aside>
    <main class="main">
      ${offline && !demo && html`<div class="offbar" role="status">📴 オフライン：保存済みの内容を表示中${atText ? `（${atText} 時点）` : ''}・変更は端末に保存し、電波が戻ったら自動で送ります${pending ? `（未送信 ${pending}件）` : ''}</div>`}
      ${!offline && !demo && pending > 0 && html`<div class="offbar" role="status">⏳ オフライン中の変更 ${pending}件を送信待ちです <button class="link" onClick=${() => flushOutbox()}>いま送る</button></div>`}
      ${upd && html`<div class="offbar" role="status">✨ 新しい版があります <button class="link" onClick=${() => location.reload()}>更新する</button></div>`}
      ${demo && html`<div class="demobar">デモモード：架空のサンプルデータです（この端末にだけ保存）。<button class="link" onClick=${() => { if (confirm('サンプルデータを最初の状態に戻しますか？')) { resetDemo(); startDemo() } }}>初期化</button></div>`}
      ${!s.ready && !s.error && html`<div class="loading">読み込み中…</div>`}
      ${s.error && html`<div class="card errbox"><b>データを読み込めませんでした</b><p>${s.error}</p><button class="btn" onClick=${() => (demo ? startDemo() : startRemote(session.user.id))}>再読み込み</button></div>`}
      ${s.ready && html`<${P.C} key=${page} sub=${sub} />`}
    </main>
    <nav class="tabbar">
      ${MOBILE.map(id => { const p = PAGES.find(x => x.id === id); return html`<a href=${'#/' + id} class=${id === page ? 'on' : ''}><${Icon} name=${p.icon} /><span>${p.label.replace(/・.*/, '')}</span></a>` })}
      <button class=${cls('tab-bell', ntOpen && 'on')} onClick=${() => setNtOpen(!ntOpen)} aria-label=${`お知らせ${nt.list.length ? ` ${nt.list.length}件` : ''}`}><${Bell} n=${nt.list.length} warn=${ntWarn} /><span>お知らせ</span></button>
      <button class=${!MOBILE.includes(page) ? 'on' : ''} onClick=${() => setMore(true)}><${Icon} name="menu" /><span>その他</span>${Object.keys(marks).some(id => !MOBILE.includes(id)) && html`<i class="tab-dot"></i>`}</button>
    </nav>
    ${more && html`<div class="overlay" onClick=${() => setMore(false)}><div class="sheet" onClick=${e => e.stopPropagation()}>
      ${PAGES.map(p => html`<a href=${'#/' + p.id} class=${cls('nav-i', p.id === page && 'on')} onClick=${() => setMore(false)}><${Icon} name=${p.icon} /><span>${p.label}</span>${mark(p.id)}</a>`)}
      <a class="nav-i" href=${lifelogUrl} target="_blank" rel="noopener"><${Icon} name="external" /><span>LifeLog を開く</span></a>
      <button class="nav-i" onClick=${signOut}><${Icon} name="logout" /><span>${demo ? 'デモを終了' : 'ログアウト'}</span></button>
    </div></div>`}
    ${ntOpen && html`<${NoticePanel} list=${nt.list} read=${nt.read} uid=${nt.uid} onClose=${() => setNtOpen(false)} />`}
    ${s.ready && !s.fresh && s.loading && !offline && html`<div class="syncing" role="status">最新の内容を確認中…</div>`}
    <${Toast} t=${s.toast} />
  </div>`
}

function Auth({ onDemo }) {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async e => {
    e.preventDefault(); setBusy(true); setMsg(null)
    const { error } = await sb.auth.signInWithPassword({ email, password: pw })
    setBusy(false)
    if (error) setMsg({ err: true, text: error.message === 'Invalid login credentials' ? 'メールアドレスかパスワードが違います' : error.message })
  }
  return html`<div class="auth-wrap"><div class="auth card">
    <div class="auth-brand"><img src="icon.svg" alt="" /><h1>LifeDashboard</h1></div>
    <p class="sub">自分の人生を俯瞰する、自分専用のダッシュボード。<br />LifeLog と同じアカウントでログインします。</p>
    <form onSubmit=${submit} class="form">
      <div class="field full"><label for="em">メールアドレス</label><input id="em" type="email" autocomplete="email" value=${email} onInput=${e => setEmail(e.target.value)} required /></div>
      <div class="field full"><label for="pw">パスワード</label><input id="pw" type="password" autocomplete="current-password" value=${pw} onInput=${e => setPw(e.target.value)} required /></div>
      <button class="btn wide" disabled=${busy}>${busy ? 'ログイン中…' : 'ログイン'}</button>
      ${msg && html`<p class=${cls('msg', msg.err && 'err')}>${msg.text}</p>`}
    </form>
    <div class="or"><span>または</span></div>
    <button class="btn ghost wide" onClick=${onDemo}>サンプルデータで試す（デモ）</button>
  </div></div>`
}

function App() {
  // ログインの期限の確認（通信）を待たずに、端末に残っているログイン情報で先に画面を出す。切れていれば下の確認でログイン画面に変わる
  const [session, setSession] = useState(() => storedSession() || undefined)
  const [demo, setDemo] = useState(() => localStorage.getItem('ld:demo') === '1')
  useEffect(() => {
    // オフラインでトークンを更新できず session が空でも、端末に残っているログイン情報があれば閲覧用に使う
    const pick = (s, ev) => s || (ev !== 'SIGNED_OUT' ? storedSession() : null)
    sb.auth.getSession().then(({ data }) => setSession(pick(data.session)))
    const { data } = sb.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_OUT') clearDataCache(); setSession(pick(s, ev)) })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (demo) startDemo()
    else if (session?.user?.id) startRemote(session.user.id)
  }, [demo, session?.user?.id])
  setCacheUser(demo ? '' : session?.user?.id)
  if (demo) return html`<${Shell} demo />`
  if (session === undefined) return html`<div class="loading">読み込み中…</div>`
  if (!session) return html`<${Auth} onDemo=${() => { localStorage.setItem('ld:demo', '1'); setDemo(true) }} />`
  return html`<${Shell} key=${session.user.id} session=${session} />`
}

render(html`<${App} />`, document.getElementById('app'))

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // オフラインでも開けるように、いま読み込んだアプリ本体と部品をすべて端末に保存しておく（sw.js）
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(reg => {
    setTimeout(() => reg.active?.postMessage({ type: 'cache', urls: performance.getEntriesByType('resource').map(e => e.name) }), 3000)
  }).catch(() => {})
}
