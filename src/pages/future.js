// 未来年表：自分と家族の年齢・学年・出来事・お金を1枚に。カウントダウンと人生の残り時間
import { html, useState, useMemo, ageAt, keyToDate, todayKey, fmtDate, fmtDateW, untilText, daysBetween, wareki, man, ymDiff, cls } from '../lib.js'
import { useStore, api } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, useLocal, go } from '../ui.js'
import { Icon } from '../icons.js'
import { LifeWeeks, Meter } from '../charts.js'
import { autoMilestones, schoolStage, EVENT_CATS, remainingTimes, lifeStages } from '../sim.js'
import { useSim } from '../derived.js'
import { EventModal, PersonModal } from './common.js'

export function Future({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('future.tab', 'table')
  const t = sub || tab
  const [edit, setEdit] = useState(null)
  const setT = k => { setTab(k); if (sub) go('future') }
  return html`<div class="page">
    <${PageHead} title="未来年表" sub="自分と家族がその年に何歳で、何が起きて、いくら必要か。いまからの距離を確かめる"
      right=${html`<button class="btn" onClick=${() => setEdit({ date: `${new Date().getFullYear() + 1}-01-01` })}><${Icon} name="plus" size="16" /> 未来の出来事</button>`} />
    <${Tabs} tabs=${[['table', '年表'], ['countdown', 'カウントダウン'], ['weeks', '人生の残り時間']]} value=${t} onChange=${setT} />
    ${!s.profile.birthday && html`<div class="card setup"><div><b>誕生日が未登録です</b><p class="sub">設定で自分と家族の誕生日を入れると、年齢・学年・節目が自動で並びます。</p></div><button class="btn" onClick=${() => go('settings')}>設定へ</button></div>`}
    ${t === 'table' && html`<${Timeline} s=${s} onEdit=${setEdit} />`}
    ${t === 'countdown' && html`<${Countdowns} s=${s} onEdit=${setEdit} />`}
    ${t === 'weeks' && html`<${Weeks} s=${s} />`}
    ${edit && html`<${EventModal} value=${edit} future onClose=${() => setEdit(null)} />`}
  </div>`
}

function Timeline({ s, onEdit }) {
  const [span, setSpan] = useLocal('future.span', 30)
  const [showAuto, setShowAuto] = useLocal('future.auto', true)
  const [showMoney, setShowMoney] = useLocal('future.money', true)
  const sim = useSim(s)
  const [personEdit, setPersonEdit] = useState(null)
  const p = s.profile
  const y0 = new Date().getFullYear()
  const by = p.birthday ? keyToDate(p.birthday).getFullYear() : null
  const lastYear = span === 'life' ? (by ? by + (p.life_expectancy || 90) : y0 + 60) : y0 + Number(span)
  const people = s.ld_people
  const auto = useMemo(() => (showAuto ? autoMilestones(p, people) : []), [p, people, showAuto])
  const today = todayKey()
  const evs = useMemo(() => [...s.ld_events.filter(e => e.date >= `${y0}-01-01`), ...auto.filter(e => e.date >= today)], [s.ld_events, auto])
  const byYear = {}; for (const e of evs) (byYear[keyToDate(e.date).getFullYear()] ||= []).push(e)
  const simBy = Object.fromEntries(sim.det.rows.map(r => [r.year, r]))
  const years = []; for (let y = y0; y <= lastYear; y++) years.push(y)
  const ra = p.retire_age || 65
  return html`
    <div class="toolbar">
      <${Tabs} small tabs=${[[10, '10年'], [30, '30年'], ['life', '一生']]} value=${span} onChange=${setSpan} />
      <label class="check"><input type="checkbox" checked=${showAuto} onChange=${e => setShowAuto(e.target.checked)} /> 入学・節目を自動で表示</label>
      <label class="check"><input type="checkbox" checked=${showMoney} onChange=${e => setShowMoney(e.target.checked)} /> お金の試算を表示</label>
      <span style="flex:1"></span>
      <button class="btn ghost small" onClick=${() => setPersonEdit({})}><${Icon} name="family" size="15" /> 家族を追加</button>
    </div>
    <div class="card" style="padding:0"><div class="tl-wrap">
      <table class="tl">
        <thead><tr>
          <th class="sticky">年</th><th>あなた</th>
          ${people.map(x => html`<th class="click" onClick=${() => setPersonEdit(x)}><span class="dot" style=${{ background: x.color }}></span>${x.name}</th>`)}
          <th class="ev-col">出来事</th>
          ${showMoney && html`<th class="num">年間収支</th><th class="num">年末資産（試算）</th>`}
        </tr></thead>
        <tbody>
          ${years.map(y => {
            const me = by ? y - by : null
            const r = simBy[y]
            const evsY = (byYear[y] || []).sort((a, b) => (a.date > b.date ? 1 : -1))
            const cost = evsY.reduce((t, e) => t + (Number(e.cost) || 0), 0)
            return html`<tr class=${cls(y === y0 && 'now', me === ra && 'retire', me != null && me % 10 === 0 && 'decade')}>
              <td class="sticky"><b>${y}</b><small class="muted">${wareki(y)}</small></td>
              <td class="age">${me != null ? `${me}歳` : '—'}${me === ra && html`<small class="tag">リタイア</small>`}</td>
              ${people.map(x => { const a = x.birthday ? y - keyToDate(x.birthday).getFullYear() : null; const st = x.relation === 'child' && x.birthday ? schoolStage(x.birthday, y) : null; return html`<td class="age">${a != null && a >= 0 ? `${a}歳` : a != null ? '' : '—'}${st && a >= 0 && st.key !== 'pre' && st.key !== 'adult' && html`<small class="muted">${st.label}</small>`}</td>` })}
              <td class="ev-col">
                <div class="chips">${evsY.map(e => { const per = people.find(x => x.id === e.person_id); return html`<button class=${cls('evchip', e.auto && 'auto')} style=${{ '--c': per?.color || EVENT_CATS[e.category]?.color }} onClick=${() => onEdit(e.auto ? { title: e.title, date: e.date, category: e.category, person_id: e.person_id } : e)} title=${e.auto ? '自動で表示している節目（クリックで自分の出来事として登録）' : e.note}>${e.title}${e.cost ? html`<em>${man(e.cost)}</em>` : ''}</button>` })}
                <button class="evadd" onClick=${() => onEdit({ date: `${y}-01-01` })} aria-label=${`${y}年に出来事を追加`}>＋</button></div>
              </td>
              ${showMoney && html`<td class=${cls('num', r && r.net < 0 && 'neg')}>${r ? man(r.net, { sign: true }) : ''}</td><td class=${cls('num', r && r.assets < 0 && 'neg')}>${r ? man(r.assets) : ''}</td>`}
            </tr>`
          })}
        </tbody>
      </table>
    </div></div>
    ${showMoney && html`<p class="hint">年間収支・年末資産は「お金・CF」の前提（期待リターン一定）で試算した値です。${sim.plan.sample ? '前提はまだサンプル値です。' : ''} <button class="link" onClick=${() => go('money', 'plan')}>前提を見る</button></p>`}
    ${personEdit && html`<${PersonModal} value=${personEdit} onClose=${() => setPersonEdit(null)} />`}
  `
}

function Countdowns({ s, onEdit }) {
  const [auto, setAuto] = useLocal('future.cdAuto', false)
  const today = todayKey()
  const list = useMemo(() => [...s.ld_events, ...(auto ? autoMilestones(s.profile, s.ld_people) : [])].filter(e => e.date >= today).sort((a, b) => (a.date > b.date ? 1 : -1)), [s.ld_events, auto, s.profile, s.ld_people])
  const togglePrep = (e, i) => api.update('ld_events', e.id, { prep: e.prep.map((p, j) => (j === i ? { ...p, done: !p.done } : p)) })
  return html`
    <div class="toolbar"><label class="check"><input type="checkbox" checked=${auto} onChange=${e => setAuto(e.target.checked)} /> 入学・節目も表示</label></div>
    ${!list.length ? html`<${Empty} icon="⏳" title="未来の出来事を登録しましょう" text="旅行・受験・転職・独立・リフォームなど。日付と「それまでに必要なこと」を入れると、距離感と準備の進み具合が見えます。" action=${html`<button class="btn" onClick=${() => onEdit({ date: `${new Date().getFullYear() + 1}-01-01` })}>追加する</button>`} />` : html`
    <div class="grid g-cd">
      ${list.map(e => {
        const days = daysBetween(new Date(), keyToDate(e.date)), { y, m } = ymDiff(new Date(), keyToDate(e.date))
        const per = s.ld_people.find(x => x.id === e.person_id)
        const prep = e.prep || [], done = prep.filter(p => p.done).length
        const ages = [s.profile.birthday && `あなた ${ageAt(s.profile.birthday, keyToDate(e.date))}歳`, ...s.ld_people.filter(x => x.birthday && x.relation !== 'parent').map(x => `${x.name} ${ageAt(x.birthday, keyToDate(e.date))}歳`)].filter(Boolean)
        return html`<div class="card cdcard" style=${{ '--c': per?.color || EVENT_CATS[e.category]?.color }}>
          <div class="cd-top"><${Pill} color=${EVENT_CATS[e.category]?.color}>${EVENT_CATS[e.category]?.label}<//>${e.auto && html`<${Pill}>自動<//>`}<span style="flex:1"></span>${!e.auto && html`<button class="icon-btn" onClick=${() => onEdit(e)} aria-label="編集"><${Icon} name="edit" size="16" /></button>`}</div>
          <h3>${e.title}</h3>
          <div class="cd-big"><b>${days.toLocaleString()}</b><span>日</span><small>${y ? `${y}年` : ''}${m}ヶ月後・${fmtDateW(e.date)}</small></div>
          <div class="muted small">そのとき：${ages.join('・')}</div>
          ${e.cost ? html`<div class="small">費用の見込み <b>${man(e.cost)}</b>${days > 30 && html`<span class="muted">（月あたり ${man(e.cost / Math.max(1, days / 30.4))} を積み立て）</span>`}</div>` : ''}
          ${prep.length > 0 && html`<div class="prep"><div class="prep-h"><span>準備</span><span class="muted">${done}/${prep.length}</span></div><${Meter} value=${done} max=${prep.length} thin color="var(--good)" />
            <ul>${prep.map((p, i) => html`<li><label class="check"><input type="checkbox" checked=${p.done} onChange=${() => togglePrep(e, i)} /> <span class=${p.done ? 'done' : ''}>${p.text}</span></label></li>`)}</ul></div>`}
          ${e.note && html`<p class="small muted">${e.note}</p>`}
        </div>`
      })}
    </div>`}`
}

function Weeks({ s }) {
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
        ${rem.map(r => html`<${Card} title=${`${r.person.name}と（いま${r.age}歳）`}>
          <ul class="remain">${r.lines.map(l => html`<li><b>${l.n.toLocaleString()}</b><span>${l.unit}</span><p>${l.text}</p></li>`)}</ul>
        <//>`)}
        ${!rem.length && html`<${Card} title="大切な人との時間"><${Empty} icon="👪" text="家族の誕生日を登録すると「子どもが18歳になるまでの夏休み」「親に会える回数」などが出ます。" action=${html`<button class="btn soft" onClick=${() => go('settings')}>家族を登録</button>`} /><//>`}
      </div>
    </div>`
}
