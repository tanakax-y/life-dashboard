// 年表の部品：年表（自分と家族の年齢・学年・出来事・お金を1枚に）・カウントダウン・人生の残り時間。ボードは pages/timeline.js
import { html, useState, useMemo, useRef, useLayoutEffect, ageAt, keyToDate, todayKey, dayKey, fmtDate, fmtDateW, untilText, daysBetween, wareki, man, ymDiff, cls, birthdayIssue } from '../lib.js'
import { useStore, api, toast } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, useLocal, go } from '../ui.js'
import { Icon } from '../icons.js'
import { LifeWeeks, Meter } from '../charts.js'
import { autoMilestones, schoolStage, EVENT_CATS, remainingTimes, lifeStages, financialAssetsAt } from '../sim.js'
import { useSim, tripEvents } from '../derived.js'
import { careerMilestones } from '../career.js'
import { EventModal, PersonModal, PeopleIssues } from './common.js'
import { TripModal } from './travel.js'
import { ColumnsModal, UnlockModal, CellText, secretMem, saveSecret, useSecretTaps, tlColumns } from './futurecols.js'

export function Timeline({ s, onEdit, onTrip }) {
  const [span, setSpan] = useLocal('future.span', 30)
  const [past, setPast] = useLocal('future.past', 10)
  const [showAuto, setShowAuto] = useLocal('future.auto', true)
  const [showMoney, setShowMoney] = useLocal('future.money', true)
  const sim = useSim(s)
  const [personEdit, setPersonEdit] = useState(null)
  const wrapRef = useRef(null), nowRef = useRef(null)
  const p = s.profile
  // 列：出来事・旅行・家族のオンオフ、自分で足す列、秘密の列（「年」を5回押す → パスワード）
  const st = p.settings || {}
  const hide = new Set(st.tl_hide || []), myCols = (st.tl_cols || []).filter(c => !hide.has(c.id)), cells = st.tl_cells || {}
  const [colsOpen, setColsOpen] = useState(false)
  const [sec, setSec0] = useState(secretMem.v), setSec = v => { secretMem.v = v; setSec0(v) }
  const [unlock, setUnlock] = useState(false)
  const taps = useSecretTaps(() => { if (sec) setSec(null); else setUnlock(true) }) // 開いていれば閉じる、閉じていればパスワードを聞く
  const secCols = sec ? sec.payload.cols.filter(c => !(sec.payload.hide || []).includes(c.id)) : []
  const saveCell = (id, y, v) => api.setting('tl_cells', { ...cells, [id]: { ...(cells[id] || {}), [y]: v || undefined } })
  const saveSecCell = async (id, y, v) => {
    const pl = sec.payload
    try { setSec(await saveSecret(sec, { ...pl, cells: { ...pl.cells, [id]: { ...(pl.cells[id] || {}), [y]: v || undefined } } })) } catch { toast('保存できませんでした', 'error') }
  }
  const y0 = new Date().getFullYear()
  const by = p.birthday && !birthdayIssue(p.birthday) ? keyToDate(p.birthday).getFullYear() : null
  const lastYear = span === 'life' ? (by ? by + (p.life_expectancy || 90) : y0 + 60) : y0 + Number(span)
  const yStart = past === 'birth' ? Math.min(y0, by ?? y0 - 40) : y0 - (Number(past) || 0)
  const fromK = `${yStart}-01-01`
  const people = s.ld_people
  // 列の並び（列の設定で↑↓）。見せる列だけ
  const colOrder = tlColumns(s).filter(k => !hide.has(k))
  const personOf = Object.fromEntries(people.map(x => ['p:' + x.id, x])), myColOf = Object.fromEntries(myCols.map(c => [c.id, c]))
  // 読了した本のレイヤー（学び → 本棚で「読み終えた」にした本。読み終えた日のある本だけ）
  const booksBy = useMemo(() => { const m = {}; for (const b of s.ld_list_items) if (b.list === 'book' && b.status === 'done' && b.done_at) (m[+b.done_at.slice(0, 4)] ||= []).push(b); return m }, [s.ld_list_items])
  const evs = useMemo(() => {
    const own = s.ld_events.filter(e => e.date >= fromK).map(e => ({ ...e, kind: 'event' }))
    // 自動の節目（同じ日に自分で登録した出来事があればそちらだけ）
    const auto = showAuto ? autoMilestones(p, people).filter(a => a.date >= fromK && !own.some(e => e.date === a.date)).map(a => ({ ...a, kind: 'auto' })) : []
    const career = []
    // 経歴：入社・異動・退職、入学・卒業（同じ会社名で続く役割は異動。退職は会社を離れたときだけ）
    for (const m of careerMilestones(s.ld_career)) if (m.date >= fromK) career.push({ id: m.id, date: m.date, title: m.title, category: m.category, kind: 'career', note: m.note })
    const trips = tripEvents(s.ld_trips).filter(e => e.date >= fromK)
    return [...own, ...auto, ...career, ...trips]
  }, [s.ld_events, s.ld_career, s.ld_trips, p, people, showAuto, fromK])
  const byYear = {}; for (const e of evs) (byYear[keyToDate(e.date).getFullYear()] ||= []).push(e)
  const simBy = Object.fromEntries(sim.det.rows.map(r => [r.year, r]))
  // 過去の年の年末資産は、バランスシートに記録した残高（実績）
  const actual = useMemo(() => { const m = {}; for (let y = yStart; y < y0; y++) m[y] = financialAssetsAt(s.ld_accounts, s.ld_balances, `${y}-12-31`); return m }, [s.ld_accounts, s.ld_balances, yStart, y0])
  const years = []; for (let y = yStart; y <= lastYear; y++) years.push(y)
  const ra = p.retire_age || 65
  // 開いたときは「今年」が上のほうに来るように（2行ぶん過去を見せる）
  useLayoutEffect(() => {
    const w = wrapRef.current, r = nowRef.current
    if (!w || !r) return
    const ctx = r.previousElementSibling?.previousElementSibling || r.previousElementSibling || r
    const head = w.querySelector('thead')?.offsetHeight || 0
    w.scrollTop += ctx.getBoundingClientRect().top - w.getBoundingClientRect().top - head
  }, [yStart])
  const chip = e => {
    const per = people.find(x => x.id === e.person_id)
    const click = () => (e.kind === 'trip' ? onTrip(e.trip) : e.kind === 'career' ? go('career', 'history') : e.kind === 'auto' ? onEdit({ title: e.title, date: e.date, category: e.category, person_id: e.person_id }) : onEdit(e))
    const tip = e.kind === 'auto' ? '自動で表示している節目（クリックで自分の出来事として登録）' : e.kind === 'career' ? '職歴（クリックでキャリア棚卸へ）' : e.kind === 'trip' ? `旅の記録${e.trip.status === 'plan' ? '（行く予定）' : ''}${e.note ? '：' + e.note : ''}` : e.note
    return html`<button class=${cls('evchip', e.kind === 'auto' && 'auto', e.kind === 'career' && 'career')} style=${{ '--c': per?.color || EVENT_CATS[e.category]?.color }} onClick=${click} title=${tip}>
      ${e.kind === 'trip' ? '✈ ' : ''}${e.title}${e.cost ? html`<em>${man(e.cost)}</em>` : ''}${e.kind === 'event' && e.score != null ? html`<em class=${e.score > 0 ? 'pos' : e.score < 0 ? 'neg' : ''}>${e.score > 0 ? '+' : ''}${e.score}</em>` : ''}</button>`
  }
  return html`
    <div class="toolbar">
      <span class="tb-l">過去</span><${Tabs} small tabs=${[[0, 'なし'], [10, '10年'], [30, '30年'], ['birth', '生まれてから']]} value=${past} onChange=${setPast} />
      <span class="tb-l">未来</span><${Tabs} small tabs=${[[10, '10年'], [30, '30年'], ['life', '一生']]} value=${span} onChange=${setSpan} />
      <label class="check"><input type="checkbox" checked=${showAuto} onChange=${e => setShowAuto(e.target.checked)} /> 入学・節目を自動で表示</label>
      <label class="check"><input type="checkbox" checked=${showMoney} onChange=${e => setShowMoney(e.target.checked)} /> お金を表示</label>
      <span style="flex:1"></span>
      <button class="btn ghost small" onClick=${() => setColsOpen(true)}>列</button>
      <button class="btn ghost small" onClick=${() => setPersonEdit({})}><${Icon} name="family" size="15" /> 家族を追加</button>
    </div>
    <div class="card" style="padding:0"><div class="tl-wrap" ref=${wrapRef}>
      <table class="tl">
        <thead><tr>
          <th class="sticky" onClick=${taps}>年</th><th>あなた</th>
          ${colOrder.map(k => {
            const x = personOf[k], c = myColOf[k]
            if (x) { const bad = birthdayIssue(x.birthday); return html`<th class="click" onClick=${() => setPersonEdit(x)} title=${bad ? `誕生日が${bad}` : '編集'}><span class="dot" style=${{ background: x.color }}></span>${x.name}${bad && html` <span class="err" aria-label="誕生日を確認">⚠</span>`}</th>` }
            if (c) return html`<th class="note-col">${c.name}</th>`
            return k === 'ev' ? html`<th class="ev-col">出来事</th>` : k === 'trip' ? html`<th class="trip-col">旅行</th>` : k === 'book' ? html`<th class="book-col">読了</th>` : ''
          })}
          ${secCols.map(c => html`<th class="note-col sec-col">${c.name} <button class="icon-btn lockbtn" onClick=${() => setSec(null)} title="閉じる（もう一度見るにはパスワード）" aria-label="秘密の列を閉じる">🔒</button></th>`)}
          ${showMoney && html`<th class="num">年間収支</th><th class="num" title="過去の年は記録した残高（実績）、今年からは試算">年末資産</th>`}
        </tr></thead>
        <tbody>
          ${years.map(y => {
            const me = by ? y - by : null
            const r = y >= y0 ? simBy[y] : null
            const allY = (byYear[y] || []).sort((a, b) => (a.date > b.date ? 1 : -1))
            const evsY = allY.filter(e => e.kind !== 'trip'), tripsY = allY.filter(e => e.kind === 'trip')
            const isPast = y < y0
            return html`<tr ref=${y === y0 ? nowRef : null} class=${cls(isPast && 'past', y === y0 && 'now', me === ra && 'retire', me != null && me % 10 === 0 && 'decade')}>
              <td class="sticky"><b>${y}</b><small class="muted">${wareki(y)}</small></td>
              <td class="age">${me != null && me >= 0 ? `${me}歳` : me != null ? '' : '—'}${me === ra && html`<small class="tag">リタイア</small>`}</td>
              ${colOrder.map(k => {
                const x = personOf[k], c = myColOf[k]
                if (x) {
                  const ok = x.birthday && !birthdayIssue(x.birthday)
                  const a = ok ? y - keyToDate(x.birthday).getFullYear() : null
                  const st = ok && x.relation === 'child' ? schoolStage(x.birthday, y) : null
                  return html`<td class="age">${!ok ? '—' : a >= 0 ? `${a}歳` : ''}${a === 0 && html`<small class="muted">誕生</small>`}${st && a > 0 && st.key !== 'pre' && st.key !== 'adult' && html`<small class="muted">${st.label}</small>`}</td>`
                }
                if (c) return html`<td class="note-col"><${CellText} value=${cells[c.id]?.[y]} onSave=${v => saveCell(c.id, y, v)} label=${`${y}年の${c.name}`} /></td>`
                if (k === 'ev') return html`<td class="ev-col">
                  <div class="chips">${evsY.map(chip)}
                  <button class="evadd" onClick=${() => onEdit({ date: `${y}-01-01` })} aria-label=${`${y}年に出来事を追加`}>＋</button></div>
                </td>`
                if (k === 'trip') return html`<td class="trip-col">
                  <div class="chips">${tripsY.map(chip)}
                  <button class="evadd" onClick=${() => onTrip({ status: y < y0 ? 'done' : 'plan', start_date: `${y}-01-01`, date_precision: 'year' })} aria-label=${`${y}年に旅行を追加`}>＋</button></div>
                </td>`
                if (k === 'book') return html`<td class="book-col"><${BooksCell} xs=${booksBy[y]} /></td>`
                return ''
              })}
              ${secCols.map(c => html`<td class="note-col sec-col"><${CellText} value=${sec.payload.cells[c.id]?.[y]} onSave=${v => saveSecCell(c.id, y, v)} label=${`${y}年の${c.name}`} /></td>`)}
              ${showMoney && (isPast
                ? html`<td class="num"></td><td class="num actual">${actual[y] != null ? man(actual[y]) : ''}</td>`
                : html`<td class=${cls('num', r && r.net < 0 && 'neg')}>${r ? man(r.net, { sign: true }) : ''}</td><td class=${cls('num', r && r.assets < 0 && 'neg')}>${r ? man(r.assets) : ''}</td>`)}
            </tr>`
          })}
        </tbody>
      </table>
    </div></div>
    <p class="hint">${past ? '上にスクロールすると過去の年です。' : ''}${showMoney ? html`今年からの年間収支・年末資産は「お金・CF」の前提（期待リターン一定）で試算した値、過去の年の年末資産はバランスシートに記録した残高（実績）です。${sim.plan.sample ? '前提はまだサンプル値です。' : ''} <button class="link" onClick=${() => go('money', 'plan')}>前提を見る</button>` : ''}</p>
    ${personEdit && html`<${PersonModal} value=${personEdit} onClose=${() => setPersonEdit(null)} />`}
    ${colsOpen && html`<${ColumnsModal} s=${s} sec=${sec} setSec=${setSec} onClose=${() => setColsOpen(false)} />`}
    ${unlock && html`<${UnlockModal} box=${st.tl_secret} onOpen=${v => { setSec(v); setUnlock(false) }} onClose=${() => setUnlock(false)} />`}
  `
}

export function Countdowns({ s, onEdit, onTrip }) {
  const [auto, setAuto] = useLocal('future.cdAuto', false)
  const [mode, setMode] = useLocal('future.cdMode', 'next') // next＝これから（あと何日）／since＝あれから（何日たったか）
  const today = todayKey()
  const bar = html`<div class="toolbar"><${Tabs} small tabs=${[['next', 'これから'], ['since', 'あれから']]} value=${mode} onChange=${setMode} /><label class="check"><input type="checkbox" checked=${auto} onChange=${e => setAuto(e.target.checked)} /> 入学・節目も表示</label></div>`
  const list = useMemo(() => [...s.ld_events, ...(auto ? autoMilestones(s.profile, s.ld_people) : []), ...tripEvents(s.ld_trips).filter(e => e.trip.status === 'plan')]
    .filter(e => e.date >= today).sort((a, b) => (a.date > b.date ? 1 : -1)), [s.ld_events, auto, s.profile, s.ld_people, s.ld_trips])
  if (mode === 'since') return html`${bar}<${SinceList} s=${s} auto=${auto} onEdit=${onEdit} onTrip=${onTrip} />`
  const togglePrep = (e, i) => api.update('ld_events', e.id, { prep: e.prep.map((p, j) => (j === i ? { ...p, done: !p.done } : p)) })
  return html`
    ${bar}
    ${!list.length ? html`<${Empty} icon="⏳" title="未来の出来事を登録しましょう" text="旅行・受験・転職・独立・リフォームなど。日付と「それまでに必要なこと」を入れると、距離感と準備の進み具合が見えます。" action=${html`<button class="btn" onClick=${() => onEdit({ date: `${new Date().getFullYear() + 1}-01-01` })}>追加する</button>`} />` : html`
    <div class="grid g-cd">
      ${list.map(e => {
        const days = daysBetween(new Date(), keyToDate(e.date)), { y, m } = ymDiff(new Date(), keyToDate(e.date))
        const per = s.ld_people.find(x => x.id === e.person_id)
        const prep = e.prep || [], done = prep.filter(p => p.done).length
        // そのときの家族の年齢（その日にまだ生まれていない人・誕生日が入力ミスの人は出さない）
        const ageThen = x => (x.birthday && !birthdayIssue(x.birthday) && x.birthday <= e.date ? ageAt(x.birthday, keyToDate(e.date)) : null)
        const ages = [ageThen(s.profile) != null && `あなた ${ageThen(s.profile)}歳`, ...s.ld_people.filter(x => x.relation !== 'parent' && ageThen(x) != null).map(x => `${x.name} ${ageThen(x)}歳`)].filter(Boolean)
        return html`<div class="card cdcard" style=${{ '--c': per?.color || EVENT_CATS[e.category]?.color }}>
          <div class="cd-top"><${Pill} color=${EVENT_CATS[e.category]?.color}>${EVENT_CATS[e.category]?.label}<//>${e.auto && html`<${Pill}>自動<//>`}${e.kind === 'trip' && html`<${Pill}>旅の記録<//>`}<span style="flex:1"></span>${!e.auto && html`<button class="icon-btn" onClick=${() => (e.kind === 'trip' ? onTrip(e.trip) : onEdit(e))} aria-label="編集"><${Icon} name="edit" size="16" /></button>`}</div>
          <h3>${e.title}</h3>
          <div class="cd-big"><b>${days.toLocaleString()}</b><span>日</span><small>${y ? `${y}年` : ''}${m}ヶ月後・${fmtDateW(e.date)}</small></div>
          ${ages.length > 0 && html`<div class="muted small">そのとき：${ages.join('・')}</div>`}
          ${e.cost ? html`<div class="small">費用の見込み <b>${man(e.cost)}</b>${days > 30 && html`<span class="muted">（月あたり ${man(e.cost / Math.max(1, days / 30.4))} を積み立て）</span>`}</div>` : ''}
          ${prep.length > 0 && html`<div class="prep"><div class="prep-h"><span>準備</span><span class="muted">${done}/${prep.length}</span></div><${Meter} value=${done} max=${prep.length} thin color="var(--good)" />
            <ul>${prep.map((p, i) => html`<li><label class="check"><input type="checkbox" checked=${p.done} onChange=${() => togglePrep(e, i)} /> <span class=${p.done ? 'done' : ''}>${p.text}</span></label></li>`)}</ul></div>`}
          ${e.note && html`<p class="small muted">${e.note}</p>`}
        </div>`
      })}
    </div>`}`
}

// あれから：過ぎた出来事・行った旅・節目から何日たったか。次の◯周年と、次の切りのいい日（100日・1000日…）も出す
const nextRound = d => { const step = d < 1000 ? 100 : d < 10000 ? 1000 : 5000; return Math.floor(d / step) * step + step }
function SinceList({ s, auto, onEdit, onTrip }) {
  const today = todayKey(), now = new Date()
  const list = useMemo(() => [...s.ld_events, ...(auto ? autoMilestones(s.profile, s.ld_people) : []), ...tripEvents(s.ld_trips)]
    .filter(e => e.date && e.date < today).sort((a, b) => (a.date < b.date ? 1 : -1)), [s.ld_events, auto, s.profile, s.ld_people, s.ld_trips])
  if (!list.length) return html`<${Empty} icon="🕰" title="過ぎた出来事はまだありません" text="結婚・入社・引っ越し・子どもの誕生など、過去の日付で出来事を登録すると「あれから何日」が並びます。" action=${html`<button class="btn" onClick=${() => onEdit({ date: today })}>追加する</button>`} />`
  return html`<div class="grid g-cd">
    ${list.map(e => {
      const d0 = keyToDate(e.date), days = daysBetween(d0, now), { y, m } = ymDiff(d0, now)
      // 次の◯周年（2/29 は平年だと 3/1 になる）
      let ny = now.getFullYear(); const md = e.date.slice(4)
      if (`${ny}${md}` <= today) ny++
      const ann = ny - d0.getFullYear(), annDays = daysBetween(now, keyToDate(`${ny}${md}`))
      const round = nextRound(days), roundDays = round - days, roundDate = new Date(d0.getTime()); roundDate.setDate(roundDate.getDate() + round)
      const per = s.ld_people.find(x => x.id === e.person_id)
      return html`<div class="card cdcard since" style=${{ '--c': per?.color || EVENT_CATS[e.category]?.color }}>
        <div class="cd-top"><${Pill} color=${EVENT_CATS[e.category]?.color}>${EVENT_CATS[e.category]?.label}<//>${e.auto && html`<${Pill}>自動<//>`}${e.kind === 'trip' && html`<${Pill}>旅の記録<//>`}<span style="flex:1"></span>${!e.auto && html`<button class="icon-btn" onClick=${() => (e.kind === 'trip' ? onTrip(e.trip) : onEdit(e))} aria-label="編集"><${Icon} name="edit" size="16" /></button>`}</div>
        <h3>${e.title}</h3>
        <div class="cd-big"><b>${days.toLocaleString()}</b><span>日</span><small>${y ? `${y}年` : ''}${m}ヶ月たった・${fmtDateW(e.date)}</small></div>
        <div class="since-next small">
          <div>${annDays === 0 ? html`<b>今日が ${ann}周年</b>` : html`あと <b>${annDays}日</b> で ${ann}周年（${fmtDate(`${ny}${md}`)}）`}</div>
          <div class="muted">あと ${roundDays}日 で ${round.toLocaleString()}日目（${fmtDate(dayKey(roundDate))}）</div>
        </div>
        ${e.note && html`<p class="small muted">${e.note}</p>`}
      </div>`
    })}
  </div>`
}

export function Weeks({ s }) {
  const p = s.profile
  const life = p.life_expectancy || 90
  const age = ageAt(p.birthday)
  const marks = useMemo(() => s.ld_events.map(e => ({ date: e.date, title: e.title })), [s.ld_events])
  const rem = remainingTimes(p, s.ld_people)
  const left = age != null ? life - age : null
  return html`
    <div class="grid g-2-1">
      <${Card} title="人生カレンダー" sub=${`1マス＝1週間。1行＝1年（${life}歳まで）。濃いマスが過ごした時間、オレンジは出来事`}>
        <${LifeWeeks} birthday=${p.birthday} life=${life} marks=${marks} stages=${lifeStages(life, p.retire_age || 65)} />
      <//>
      <div class="stack">
        <${Card} title="あなたの残り時間" sub=${`想定寿命 ${life}歳（設定で変更できます）`}>
          ${left != null ? html`<ul class="remain">
            <li><b>${left}</b><span>回</span><p>これから迎える夏・お正月・誕生日</p></li>
            <li><b>${(left * 52).toLocaleString()}</b><span>回</span><p>残りの週末</p></li>
            <li><b>${Math.max(0, (p.retire_age || 65) - age)}</b><span>年</span><p>リタイアまで（${p.retire_age || 65}歳）</p></li>
            <li><b>${Math.max(0, 75 - age)}</b><span>年</span><p>健康で活発に動ける時間の目安（75歳まで）</p></li>
          </ul>` : html`<${Empty} text="誕生日を設定すると表示されます" />`}
        <//>
        ${rem.map(r => html`<${Card} title=${`${r.person.name}と（${r.expected ? '誕生予定' : `いま${r.age}歳`}）`}>
          <ul class="remain">${r.lines.map(l => html`<li><b>${l.n.toLocaleString()}</b><span>${l.unit}</span><p>${l.text}</p></li>`)}</ul>
        <//>`)}
        ${!rem.length && html`<${Card} title="大切な人との時間"><${Empty} icon="👪" text="家族の誕生日を登録すると「子どもが18歳になるまでの夏休み」「親に会える回数」などが出ます。" action=${html`<button class="btn soft" onClick=${() => go('settings')}>家族を登録</button>`} /><//>`}
      </div>
    </div>`
}

// 年表の「読了」の列：その年に読み終えた本（多い年は数冊と冊数）。押すと本棚へ
function BooksCell({ xs }) {
  const [all, setAll] = useState(false)
  if (!xs?.length) return ''
  const N = 3, list = [...xs].sort((a, b) => (a.done_at > b.done_at ? 1 : -1)), shown = all ? list : list.slice(0, N)
  // 1冊1行の小さな文字（長い書名は「…」で切る。全文は押さえると出る）。上に冊数
  return html`<div class="bkl">
    <span class="bkl-n">📕 ${list.length}冊</span>
    ${shown.map(b => html`<button class="bkl-t" onClick=${() => go('learn', 'books')} title=${`${b.title}（${b.done_at} 読了）`}>${b.title}</button>`)}
    ${list.length > N && html`<button class="link bkl-more" onClick=${() => setAll(!all)}>${all ? '閉じる' : `ほか${list.length - N}冊`}</button>`}</div>`
}
