// ホーム：今日の言葉・人生の現在地・ツインの所見・カウントダウン・今週の自分
import { html, useState, useMemo, useRef, ageAt, daysBetween, keyToDate, todayKey, fmtDateW, untilText, round, man, pct, avg, dayKey, addDays, WD, hours, cls } from '../lib.js'
import { useStore, useLifelog, useHealth, api } from '../store.js'
import { Card, Stat, Empty, go, Pill } from '../ui.js'
import { Icon } from '../icons.js'
import { Radar, Meter, Spark, Donut } from '../charts.js'
import { QUOTES, quoteOfDay, QUOTE_CATS } from '../quotes.js'
import { autoMilestones, EVENT_CATS } from '../sim.js'
import { twinScores, ddFindings, SEV, dimHoursPerWeek, avgSleep, weekList, DIMS, dimOf, overallRating, learnPerWeek, learnWeekHours } from '../analysis.js'
import { useSim, useLogSummary, tripEvents, useLearnTime, useExerciseTime } from '../derived.js'
import { PeopleIssues } from './common.js'
import { crossInsights } from '../insights.js'
import { countdownItems, WORLD_CATS, untilParts, useMinuteTick } from './world.js'
import { reviewStats, currentRocks } from './review.js'

export function Home() {
  const s = useStore()
  useLifelog()
  const health = useHealth()
  const sum = useLogSummary(s)
  const sim = useSim(s)
  const p = s.profile
  const age = ageAt(p.birthday)
  const needSetup = !p.birthday
  const L = useLearnTime(s)
  const learn = useMemo(() => (L ? learnPerWeek(L, 28) : null), [L])
  const E = useExerciseTime(s)
  const exercise = useMemo(() => (E ? learnPerWeek(E, 28) : null), [E])
  const twin = useMemo(() => twinScores({ S: s, sum, health, sim, learn, exercise }), [s, sum, health, sim, learn, exercise])
  const findings = useMemo(() => ddFindings({ S: s, sum, health, sim, learn }), [s, sum, health, sim, learn])
  // かけ合わせの気づき（ホームでは家計簿・ブラウザの履歴は読まない。お金の画面などで読み込み済みなら使う）
  const cross = useMemo(() => crossInsights({ S: s, sum, health, sim, learn, exercise, web: null, finReady: s.finReady }), [s, sum, health, sim, learn, exercise])

  return html`<div class="page">
    <${Hero} s=${s} age=${age} />
    <${PeopleIssues} s=${s} />
    ${needSetup && html`<div class="card setup"><div><b>はじめに：プロフィールと家族を登録しましょう</b><p class="sub">誕生日・家族・退職予定を入れると、未来年表・人生の残り時間・キャッシュフローが自動で組み上がります。</p></div><button class="btn" onClick=${() => go('settings')}>設定を開く</button></div>`}
    <div class="grid g-home">
      <${QuoteCard} s=${s} />
      <${PrincipleCard} s=${s} />
      <${TwinCard} twin=${twin} findings=${findings} cross=${cross} />
      <${Countdown} s=${s} />
      <${WeekCard} s=${s} sum=${sum} health=${health} L=${L} learn=${learn} E=${E} exercise=${exercise} />
      <${MoneyCard} s=${s} sim=${sim} />
      <${FindingsCard} findings=${findings} />
      <${GoalsCard} s=${s} />
      <${ReviewCard} s=${s} />
      <${DreamCard} s=${s} />
    </div>
  </div>`
}

function Hero({ s, age }) {
  const p = s.profile
  const h = new Date().getHours()
  const hello = h < 5 ? 'こんばんは' : h < 11 ? 'おはようございます' : h < 18 ? 'こんにちは' : 'こんばんは'
  const life = p.life_expectancy || 90
  const lived = p.birthday ? daysBetween(keyToDate(p.birthday), new Date()) : null
  const total = life * 365.25
  const leftWeeks = lived != null ? Math.max(0, Math.round((total - lived) / 7)) : null
  const ratio = lived != null ? lived / total : null
  const toRetire = p.birthday ? Math.max(0, (p.retire_age || 65) - age) : null
  const yearPct = (daysBetween(new Date(new Date().getFullYear(), 0, 1), new Date()) + 1) / (new Date().getFullYear() % 4 === 0 ? 366 : 365)
  return html`<section class="hero">
    <div class="hero-l">
      <div class="hero-d">${fmtDateW(todayKey())}</div>
      <h1>${hello}${p.display_name ? `、${p.display_name}さん` : ''}</h1>
      ${p.annual_theme && html`<div class="theme"><span>今年のテーマ</span>${p.annual_theme}</div>`}
      ${p.vision && html`<p class="vision">${p.vision}</p>`}
    </div>
    <div class="hero-r">
      ${lived != null ? html`
        <div class="hero-n"><b>${age}</b><span>歳</span><small>人生 ${lived.toLocaleString()}日目</small></div>
        <div class="life-bar" title=${`${life}歳までの ${pct(ratio, 1)}`}><i style=${{ width: pct(ratio, 2) }}></i></div>
        <div class="hero-m"><span>${life}歳までの <b>${pct(ratio, 1)}</b> 地点</span><span>残り約 <b>${leftWeeks.toLocaleString()}</b> 週</span>${toRetire > 0 && html`<span>リタイアまで <b>${toRetire}</b> 年</span>`}<span>${new Date().getFullYear()}年の <b>${pct(yearPct)}</b> が経過</span></div>`
      : html`<button class="btn ghost" onClick=${() => go('settings')}>誕生日を入れると人生の現在地が出ます</button>`}
    </div>
  </section>`
}

function QuoteCard({ s }) {
  const [off, setOff] = useState(0)
  const mine = s.ld_quotes.filter(q => q.kind === 'quote')
  const pool = useMemo(() => [...QUOTES, ...mine.filter(m => !QUOTES.some(q => q.text === m.text))], [mine])
  const q = quoteOfDay(new Date(), pool, off)
  const saved = mine.some(m => m.text === q.text)
  const save = () => { if (!saved) api.add('ld_quotes', { kind: 'quote', text: q.text, author: q.author, source: q.source || '', category: QUOTE_CATS[q.category] || '', pinned: false, note: '' }) }
  return html`<${Card} class="quote-card span2" title="今日の言葉" right=${html`
    <button class="icon-btn" onClick=${() => setOff(off - 1)} aria-label="前の言葉"><${Icon} name="chevl" /></button>
    <button class="icon-btn" onClick=${() => setOff(0)} disabled=${off === 0} title="今日の言葉に戻る"><${Icon} name="refresh" /></button>
    <button class="icon-btn" onClick=${() => setOff(off + 1)} aria-label="次の言葉"><${Icon} name="chev" /></button>
    <button class=${cls('icon-btn q-save', saved && 'on')} onClick=${save} disabled=${saved} title=${saved ? '名言集に保存済み' : '名言集に保存'} aria-label=${saved ? '名言集に保存済み' : '名言集に保存'}><${Icon} name="heart" size="16" /></button>`}>
    <blockquote class="quote">
      <p>${q.text}</p>
      <footer>— ${q.author}${q.source && html`<span class="muted">　${q.source}</span>`}${q.category && QUOTE_CATS[q.category] && html` <${Pill}>${QUOTE_CATS[q.category]}<//>`}</footer>
    </blockquote>
  <//>`
}

// 自分の心得と、名言集に保存した言葉から、開くたびにランダムに1つ（📌の心得は2倍出やすい）。↻ で別のものに替える
function PrincipleCard({ s }) {
  const cur = useRef(null) // 出しているものの id。裏でデータが新しくなっても、読んでいる途中で替わらないように覚えておく
  const [, redraw] = useState(0)
  const stock = s.ld_quotes.filter(q => q.kind === 'principle' || q.kind === 'quote')
  if (!stock.length) return html`<${Card} title="今日の心得"><${Empty} icon="🧭" text="自分の心得（大切にしているルール・教訓）や、心に響いた名言を保存しておくと、ここにランダムでひとつ表示されます。" action=${html`<button class="btn soft" onClick=${() => go('words', 'principle')}>心得を書く</button>`} /><//>`
  const pick = list => { const pool = [...list, ...list.filter(q => q.pinned)]; return pool[Math.floor(Math.random() * pool.length)] }
  const x = stock.find(q => q.id === cur.current) || pick(stock)
  cur.current = x.id
  const others = stock.filter(q => q.text !== x.text)
  const next = () => { cur.current = pick(others).id; redraw(n => n + 1) }
  const by = x.kind === 'quote' && [x.author, x.source].filter(Boolean).join('　')
  const same = stock.filter(q => q.kind === x.kind).length
  return html`<${Card} class="principle-card" title="今日の心得" right=${html`
    <button class="icon-btn" onClick=${next} disabled=${!others.length} title="別の心得・名言を出す" aria-label="別の心得・名言を出す"><${Icon} name="refresh" /></button>
    <button class="link" onClick=${() => go('words', x.kind)}>${x.kind === 'quote' ? '名言集' : '心得'}（${same}）</button>`}>
    <div class="principle"><span class="p-mark">“</span><p>${x.text}</p>${by && html`<small class="muted">— ${by}</small>`}${x.note && html`<small class="muted">${x.note}</small>`}${x.category && html`<div class="p-cat"><${Pill}>${x.category}<//></div>`}</div>
  <//>`
}

function TwinCard({ twin, findings, cross }) {
  const has = twin.filter(t => t.score != null)
  const rating = overallRating(findings)
  const best = [...has].sort((a, b) => b.score - a.score)[0], worst = [...has].sort((a, b) => a.score - b.score)[0]
  return html`<${Card} class="span2 twin" title="デジタルツイン" sub="LifeLog・Studyplus・ヘルスケア・お金・学び・自己評価から、いまの自分を6つの面で見たもの（0〜100）" right=${html`<button class="link" onClick=${() => go('risk')}>ライフDDを見る</button>`}>
    ${has.length < 2 ? html`<${Empty} icon="🪞" text="データが集まるとツインが育ちます。LifeLog での記録・バランスシート・ライフバランスの自己評価を入れてみましょう。" />` : html`
    <div class="twin-in">
      <${Radar} axes=${twin.map(t => ({ key: t.key, label: t.label }))} series=${[{ name: 'いま', color: 'var(--s1)', values: Object.fromEntries(twin.map(t => [t.key, t.score ?? 0])) }]} max=${100} size=${260} />
      <div class="twin-list">
        <div class="rating"><span class=${'grade g-' + rating.grade.replace('+', 'p').replace('-', 'm')}>${rating.grade}</span><div><b>総合：${rating.label}</b><small class="muted">重要 ${findings.filter(f => f.sev === 'high').length}・注意 ${findings.filter(f => f.sev === 'mid').length}・強み ${findings.filter(f => f.sev === 'good').length}</small></div></div>
        ${twin.map(t => html`<div class="twin-row">
          <span class="tl">${t.label}</span>
          ${t.score != null ? html`<${Meter} value=${t.score} thin color=${t.score >= 70 ? 'var(--good)' : t.score >= 45 ? 'var(--s1)' : 'var(--serious)'} /><b>${t.score}</b>` : html`<span class="muted small">データ不足</span>`}
          <small class="muted">${t.parts.join('・')}</small>
        </div>`)}
        ${best && worst && best !== worst && html`<p class="twin-say">いちばん伸びているのは「${best.label}」、手当てしたいのは「${worst.label}」です。</p>`}
        ${cross?.top?.length > 0 && html`<div class="twin-cross-w"><div class="row-end"><b class="small">かけ合わせの気づき</b><span style="flex:1"></span><button class="link small" onClick=${() => go('risk', 'cross')}>複合評価を見る</button></div>
          <ul class="twin-cross">${cross.top.map(x => html`<li class=${'sev-' + x.sev}><span class="sev">${x.sev === 'high' ? '▲' : '●'}</span><span><b>${x.title}</b>${x.question && html`<br /><small class="muted">${x.question}</small>`}</span></li>`)}</ul></div>`}
      </div>
    </div>`}
  <//>`
}

function Countdown({ s }) {
  const today = todayKey(), tick = useMinuteTick()
  const list = useMemo(() => {
    const auto = autoMilestones(s.profile, s.ld_people)
    const trips = tripEvents(s.ld_trips).filter(e => e.trip.status === 'plan')
    // 世の中の予定で ⏳ をつけたもの（毎月のルーティンは次の1回）
    const world = countdownItems(s, { important: false }).map(e => ({ ...e, world: true, person_id: null }))
    return [...s.ld_events, ...auto, ...trips, ...world].filter(e => e.date >= today).sort((a, b) => (a.date + (a.start_time || '') > b.date + (b.start_time || '') ? 1 : -1)).slice(0, 8)
  }, [s.ld_events, s.profile, s.ld_people, s.ld_trips, s.ld_world_events, Math.floor(tick / 300e3)])
  return html`<${Card} title="カウントダウン" right=${html`<button class="link" onClick=${() => go('world', 'cd')}>世の中の予定</button><button class="link" onClick=${() => go('future', 'countdown')}>未来年表へ</button>`}>
    ${!list.length ? html`<${Empty} icon="⏳" text="未来の予定・夢の時期を登録すると、ここに「あと何日」が出ます。世の中の予定の ⏳ や毎月のルーティンも出せます。" />` : html`<ul class="cd">
      ${list.map(e => { const d = daysBetween(new Date(), keyToDate(e.date)); const person = s.ld_people.find(x => x.id === e.person_id); return html`<li>
        <span class="cd-dot" style=${{ background: person?.color || (e.world ? WORLD_CATS[e.category]?.color : EVENT_CATS[e.category]?.color) || 'var(--s1)' }}></span>
        <div class="cd-t"><b>${e.title}</b><small class="muted">${fmtDateW(e.date)}${e.auto ? '・自動' : ''}${e.world && e.start_time ? ' ' + e.start_time.slice(0, 5) : ''}${e.world ? (e.recurKind === 'weekly' ? '・毎週' : e.recurKind?.startsWith('monthly') ? '・毎月' : '・世の中の予定') : ''}</small></div>
        ${(() => { const u = e.world && e.start_time ? untilParts(e, tick) : null; return u && !u.post ? html`<div class="cd-n"><b style="font-size:1.1em">${u.big}</b><span class="muted">${u.pre ? 'あと' : ''}</span></div>` : html`<div class="cd-n"><b>${d.toLocaleString()}</b><small>日</small><span class="muted">${untilText(e.date)}</span></div>` })()}
      </li>` })}
    </ul>`}
  <//>`
}

function WeekCard({ s, sum, health, L, learn, E, exercise }) {
  if (s.lifelog?.error) return html`<${Card} class="span2" title="今週の自分（LifeLog）"><p class="muted">LifeLog のデータを読めませんでした：${s.lifelog.error}</p><//>`
  if (!sum) return html`<${Card} class="span2" title="今週の自分（LifeLog）"><div class="loading small">LifeLog を読み込み中…</div><//>`
  const map = s.profile.settings?.actionMap || {}
  const weeks = weekList(8)
  const wk = w => sum.weeks[w]?.dims || {}
  const thisW = weeks[weeks.length - 1]
  const dayOfWeek = ((new Date().getDay() + 6) % 7) + 1
  const series = k => weeks.map(w => (wk(w)[k] || 0) / 60)
  const last4 = dimHoursPerWeek(sum, map, 28).perWeek
  const sl = avgSleep(sum, health, 7)
  const hr = weeks.map(w => sum.habitRate(w))
  const done = weeks.map(w => sum.tasksDoneByWeek[w] || 0)
  const tile = (k, label) => html`<${Stat} label=${label} value=${hours(wk(thisW)[k] || 0)} sub=${`4週平均 ${round(last4[k] || 0, 1)}h/週`} spark=${html`<${Spark} values=${series(k)} color=${DIMS[k].color} />`} onClick=${() => go('log')} />`
  // LifeLog と Studyplus を合わせた時間（学び・運動。同じ時間帯の重なりは1回）
  const merged = (X, x, k, label, onClick) => X
    ? html`<${Stat} label=${label} value=${hours(learnWeekHours(X, thisW) * 60)} sub=${x?.days ? `4週平均 ${round(x.h, 1)}h/週${x.sp >= 0.05 ? '・Studyplus 込み' : ''}` : '記録なし'} spark=${html`<${Spark} values=${weeks.map(w => learnWeekHours(X, w))} color=${DIMS[k].color} />`} onClick=${onClick} />`
    : html`<${Stat} label=${label} value="…" sub="Studyplus を読み込み中" />`
  return html`<${Card} class="span2" title="今週の自分（LifeLog・Studyplus から）" sub=${`今週 ${dayOfWeek}日目までの記録・線は過去8週`} right=${html`<button class="link" onClick=${() => go('log')}>ログ分析へ</button>`}>
    <div class="stats">
      ${tile('work', '仕事')}
      ${merged(L, learn, 'growth', '自己投資（学び）', () => go('learn'))}
      ${tile('family', '家族')}
      ${merged(E, exercise, 'health', '運動・健康', () => go('log'))}
      <${Stat} label="平均睡眠（7日）" value=${sl ? `${round(sl.h, 1)}h` : '—'} sub=${sl ? sl.src : 'データなし'} onClick=${() => go('health')} />
      <${Stat} label="習慣の達成率" value=${hr[hr.length - 1] != null ? pct(hr[hr.length - 1]) : '—'} sub=${`先週 ${hr[hr.length - 2] != null ? pct(hr[hr.length - 2]) : '—'}`} spark=${html`<${Spark} values=${hr.map(v => (v == null ? null : v * 100))} color="var(--s3)" />`} onClick=${() => go('log', 'habit')} />
      <${Stat} label="完了したタスク" value=${`${done[done.length - 1]}件`} sub=${`未完了 ${sum.open.length}件${sum.overdue.length ? `・期限切れ ${sum.overdue.length}` : ''}`} spark=${html`<${Spark} values=${done} color="var(--s2)" />`} onClick=${() => go('log', 'task')} />
      <${Stat} label="今週のメモ" value=${`${sum.memos.filter(m => m.created_at >= addDays(new Date(), -7).toISOString()).length}件`} sub=${sum.memos[0] ? `最新：${sum.memos[0].content.slice(0, 18)}${sum.memos[0].content.length > 18 ? '…' : ''}` : ''} onClick=${() => go('log', 'memo')} />
    </div>
  <//>`
}

function MoneyCard({ s, sim }) {
  const { fa, mc, det, plan } = sim
  const hasBS = s.ld_balances.length > 0
  const ra = s.profile.retire_age || 65
  const atR = mc?.bands.find(b => b.age === ra)
  return html`<${Card} title="お金の見通し" right=${html`<button class="link" onClick=${() => go('money')}>お金へ</button>`}>
    ${!hasBS && html`<p class="hint">バランスシートを登録すると、いまの資産から計算します。${plan.sample ? '前提はサンプル値です。' : ''}</p>`}
    <div class="money-mini">
      <${Donut} parts=${[{ label: '尽きない', value: Math.round((mc?.success || 0) * 100), color: 'var(--s1)' }, { label: '尽きる', value: 100 - Math.round((mc?.success || 0) * 100), color: 'var(--grid)' }]} center=${pct(mc?.success)} sub="資産が尽きない確率" size=${130} fmt=${v => v + '%'} />
      <div class="kv">
        <div><span>純資産</span><b>${hasBS ? man(fa.net) : '—'}</b></div>
        <div><span>金融資産</span><b>${hasBS ? man(fa.fin) : '—'}</b></div>
        <div><span>${ra}歳時点の資産（中央値）</span><b>${atR ? man(atR.p50) : '—'}</b></div>
        <div><span>資産がいちばん減る年齢</span><b>${det.minAge != null ? `${det.minAge}歳` : '—'}</b></div>
      </div>
    </div>
  <//>`
}

function FindingsCard({ findings }) {
  const top = findings.filter(f => f.sev !== 'good').slice(0, 4)
  return html`<${Card} title="気をつけたいこと" sub="ライフ・デューデリジェンスの自動所見" right=${html`<button class="link" onClick=${() => go('risk')}>すべて（${findings.length}）</button>`}>
    ${!top.length ? html`<${Empty} icon="🛡️" text="いま目立つリスクはありません。" />` : html`<ul class="findings compact">
      ${top.map(f => html`<li class=${'sev-' + f.sev}><span class="sev">${SEV[f.sev].icon} ${SEV[f.sev].label}</span><div><b>${f.title}</b><small class="muted">${f.evidence}</small></div></li>`)}
    </ul>`}
  <//>`
}

function GoalsCard({ s }) {
  const gs = s.ld_goals.filter(g => g.status === 'active').sort((a, b) => ['q', '1y', '3y', '10y', 'life'].indexOf(a.horizon) - ['q', '1y', '3y', '10y', 'life'].indexOf(b.horizon)).slice(0, 5)
  const H = { life: '人生', '10y': '10年', '3y': '3年', '1y': '今年', q: '今期' }
  return html`<${Card} title="目標の進み具合" right=${html`<button class="link" onClick=${() => go('vision', 'goals')}>夢・目標へ</button>`}>
    ${!gs.length ? html`<${Empty} icon="🎯" text="人生・10年・3年・今年の目標を立てると、ここに進捗が出ます。" />` : html`<ul class="goal-mini">
      ${gs.map(g => html`<li><div><${Pill}>${H[g.horizon]}<//><span>${g.title}</span></div><div class="gm-r"><${Meter} value=${g.progress} thin /><b>${g.progress}%</b></div></li>`)}
    </ul>`}
  <//>`
}

// 週次レビュー：最後から何日・続いた週と、いまの大きな石（ここでも済みを付けられる）
function ReviewCard({ s }) {
  const rows = s.ld_weekly_reviews || []
  const st = useMemo(() => reviewStats(rows), [rows])
  const cur = currentRocks(rows)
  const rocks = (cur?.rocks || []).map((x, i) => ({ ...x, i })).filter(x => (x.text || '').trim())
  const toggle = (x, v) => api.update('ld_weekly_reviews', cur.id, { rocks: cur.rocks.map((y, j) => (j === x.i ? { ...y, done: v } : y)) })
  const late = st.since == null || st.since > 7
  return html`<${Card} title="週次レビュー" right=${html`<button class="link" onClick=${() => go('vision', 'review')}>${st.thisDone ? '開く' : '今週のレビューへ'}</button>`}>
    <div class="wr-home">
      <div class="kvs"><span>続いた週 <b>${st.streak}</b>週</span><span>最後 <b style=${late ? 'color:var(--critical)' : ''}>${st.since == null ? '—' : st.since === 0 ? '今日' : `${st.since}日前`}</b></span></div>
      ${rocks.length ? html`<div><small class="muted">大きな石（${(cur.week_start || '').slice(5).replace('-', '/')}〜）${rocks.filter(x => x.done).length}/${rocks.length}</small>
        <ul class="wr-list">${rocks.slice(0, 6).map(x => html`<li><label class="check"><input type="checkbox" checked=${!!x.done} onChange=${e => toggle(x, e.target.checked)} /> ${x.text}</label><small class="muted">${x.role}</small></li>`)}</ul></div>`
      : html`<p class="muted small" style="margin:0">週に一度、TODO・予定・目標を見直して、役割ごとに次の1週間の「大きな石」を決めます。</p>`}
    </div>
  <//>`
}

function DreamCard({ s }) {
  const b = s.ld_list_items.filter(i => i.list === 'bucket')
  const bd = b.filter(i => i.status === 'done').length
  const y = String(new Date().getFullYear())
  const books = s.ld_list_items.filter(i => i.list === 'book')
  const read = books.filter(i => i.status === 'done' && (i.done_at || '').startsWith(y)).length
  const goal = Number(s.profile.settings?.bookGoal) || 24
  const reading = books.filter(i => i.status === 'doing')
  const next = b.filter(i => i.status !== 'done' && i.status !== 'dropped').sort((a, c) => (a.priority - c.priority) || ((a.target_date || '9') > (c.target_date || '9') ? 1 : -1)).slice(0, 3)
  return html`<${Card} title="やりたいこと・読書">
    <div class="kv2">
      <div onClick=${() => go('vision', 'bucket')} class="click"><span>やりたいこと</span><b>${bd}<small> / ${b.length}</small></b><${Meter} value=${bd} max=${Math.max(1, b.length)} thin /></div>
      <div onClick=${() => go('learn', 'books')} class="click"><span>今年の読了</span><b>${read}<small> / ${goal}冊</small></b><${Meter} value=${read} max=${goal} thin /></div>
    </div>
    ${reading.length > 0 && html`<p class="small"><span class="muted">読書中：</span>${reading.map(r => r.title).join('、')}</p>`}
    ${next.length > 0 && html`<ul class="mini-list">${next.map(i => html`<li>☐ ${i.title}${i.target_date && html`<small class="muted">　${untilText(i.target_date)}</small>`}</li>`)}</ul>`}
  <//>`
}
