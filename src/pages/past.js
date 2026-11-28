// 振り返り・棚卸：振り返り年表・人生曲線・キャリア棚卸・スキル
import { html, useState, useMemo, ageAt, keyToDate, todayKey, fmtDate, fmtYM, ymDiff, round, groupBy, avg, cls, dayKey } from '../lib.js'
import { useStore, api, useLifelog } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, InlineText, useLocal, go, Stars } from '../ui.js'
import { Icon } from '../icons.js'
import { LineChart, Meter } from '../charts.js'
import { autoMilestones, EVENT_CATS } from '../sim.js'
import { DIMS, dimOf } from '../analysis.js'
import { useLogSummary, tripEvents } from '../derived.js'
import { EventModal } from './common.js'
import { Travel, TripModal, tripPeriod } from './travel.js'

export function Past({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('past.tab', 'timeline')
  const t = sub || tab
  const [edit, setEdit] = useState(null)
  const [trip, setTrip] = useState(null)
  return html`<div class="page">
    <${PageHead} title="振り返り・棚卸" sub="これまでの人生とキャリアと旅を並べて、点と点をつなぐ"
      right=${t === 'travel'
        ? html`<button class="btn" onClick=${() => setTrip({ status: 'done' })}><${Icon} name="plus" size="16" /> 旅を追加</button>`
        : html`<button class="btn" onClick=${() => setEdit({ date: `${new Date().getFullYear() - 1}-01-01` })}><${Icon} name="plus" size="16" /> 過去の出来事</button>`} />
    <${Tabs} tabs=${[['timeline', '振り返り年表'], ['travel', '旅の記録'], ['curve', '人生曲線'], ['career', 'キャリア棚卸'], ['skills', 'スキル']]} value=${t} onChange=${k => { setTab(k); if (sub) go('past') }} />
    ${t === 'timeline' && html`<${History} s=${s} onEdit=${setEdit} onTrip=${setTrip} />`}
    ${t === 'travel' && html`<${Travel} s=${s} onTrip=${setTrip} />`}
    ${t === 'curve' && html`<${Curve} s=${s} onEdit=${setEdit} />`}
    ${t === 'career' && html`<${Career} s=${s} />`}
    ${t === 'skills' && html`<${Skills} s=${s} />`}
    ${edit && html`<${EventModal} value=${edit} onClose=${() => setEdit(null)} />`}
    ${trip && html`<${TripModal} value=${trip} onClose=${() => setTrip(null)} />`}
  </div>`
}

function History({ s, onEdit, onTrip }) {
  useLifelog()
  const sum = useLogSummary(s)
  const [cat, setCat] = useLocal('past.cat', 'all')
  const [order, setOrder] = useLocal('past.order', 'desc')
  const today = todayKey()
  const by = s.profile.birthday ? keyToDate(s.profile.birthday).getFullYear() : null
  const items = useMemo(() => {
    const out = []
    for (const e of s.ld_events) if (e.date < today) out.push({ ...e, type: 'event' })
    // 誕生日は自動で入れる（同じ日に自分で登録した出来事があればそちらだけ）
    for (const a of autoMilestones(s.profile, s.ld_people)) if (a.date < today && /誕生$/.test(a.title) && !s.ld_events.some(e => e.date === a.date)) out.push({ ...a, type: 'auto' })
    for (const c of s.ld_career) {
      out.push({ id: 'c' + c.id, date: c.start_date, title: `${c.org}${c.role ? '・' + c.role : ''}`, category: 'career', note: c.summary, type: 'career', career: c })
    }
    // 行った旅（旅の記録から）
    for (const e of tripEvents(s.ld_trips)) if (e.trip.status === 'done' && e.date < today) out.push({ ...e, type: 'trip', title: `✈ ${e.title}` })
    // LifeLog の月ごとのまとめ
    if (sum) {
      const months = {}
      for (const [k, d] of Object.entries(sum.byDay)) {
        const m = k.slice(0, 7); const M = (months[m] ||= { dims: {}, days: 0 }); M.days++
        for (const [id, min] of Object.entries(d)) { const dim = dimOf(sum.actions[id], s.profile.settings?.actionMap || {}); M.dims[dim] = (M.dims[dim] || 0) + min }
      }
      for (const [m, M] of Object.entries(months)) {
        const top = ['growth', 'family', 'health', 'work'].filter(k => M.dims[k]).map(k => `${DIMS[k].label} ${round(M.dims[k] / 60)}h`).join('・')
        const memos = sum.memos.filter(x => x.created_at.slice(0, 7) === m).length
        out.push({ id: 'll' + m, date: `${m}-28`, title: `LifeLog の記録（${M.days}日分）`, note: `${top}${memos ? `・メモ ${memos}件` : ''}`, category: 'lifelog', type: 'lifelog' })
      }
    }
    return out
  }, [s.ld_events, s.ld_career, s.ld_trips, s.profile, s.ld_people, sum])
  const shown = items.filter(i => cat === 'all' || i.category === cat || (cat === 'career' && i.type === 'career')).sort((a, b) => (a.date > b.date ? 1 : -1) * (order === 'desc' ? -1 : 1))
  const groups = []
  for (const i of shown) { const y = keyToDate(i.date).getFullYear(); let g = groups[groups.length - 1]; if (!g || g.y !== y) groups.push(g = { y, items: [] }); g.items.push(i) }
  const cats = [['all', 'すべて'], ...Object.entries(EVENT_CATS).map(([k, c]) => [k, c.label]), ['lifelog', 'LifeLog']]
  return html`
    <div class="toolbar"><div class="chips">${cats.map(([k, l]) => html`<button class=${cls('chip', cat === k && 'on')} onClick=${() => setCat(k)}>${l}</button>`)}</div>
      <span style="flex:1"></span><${Tabs} small tabs=${[['desc', '新しい順'], ['asc', '古い順']]} value=${order} onChange=${setOrder} /></div>
    ${!shown.length ? html`<${Empty} icon="📜" title="これまでの出来事を書き出してみましょう" text="入学・就職・結婚・転機・挫折・うれしかったこと。気持ちの点数をつけると「人生曲線」になります。" action=${html`<button class="btn" onClick=${() => onEdit({ date: `${new Date().getFullYear() - 1}-01-01` })}>出来事を追加</button>`} />` : html`
    <div class="history">
      ${groups.map(g => html`<div class="h-year"><div class="h-y"><b>${g.y}</b>${by && html`<small>${g.y - by}歳</small>`}</div>
        <ul>${g.items.map(i => html`<li class=${cls('h-i', 't-' + i.type)} style=${{ '--c': i.type === 'lifelog' ? 'var(--muted2)' : EVENT_CATS[i.category]?.color }}>
          <span class="h-dot"></span>
          <div class="h-b" onClick=${() => (i.type === 'event' ? onEdit(i) : i.type === 'trip' ? onTrip(i.trip) : i.type === 'career' ? go('past', 'career') : i.type === 'lifelog' ? go('log') : null)}>
            <div class="h-t"><b>${i.title}</b>${i.score != null && html`<span class=${cls('score', i.score > 0 ? 'pos' : i.score < 0 ? 'neg' : '')}>${i.score > 0 ? '+' : ''}${i.score}</span>`}</div>
            <small class="muted">${i.type === 'lifelog' ? fmtYM(i.date) : i.type === 'trip' ? tripPeriod(i.trip) : fmtDate(i.date)}${i.type === 'career' && i.career.end_date ? ` 〜 ${fmtDate(i.career.end_date)}` : i.type === 'career' ? ' 〜 現在' : ''}</small>
            ${i.note && html`<p>${i.note}</p>`}
          </div></li>`)}</ul></div>`)}
    </div>`}`
}

function Curve({ s, onEdit }) {
  const b = s.profile.birthday
  const pts = s.ld_events.filter(e => e.score != null && e.date < todayKey()).sort((a, c) => (a.date > c.date ? 1 : -1))
  if (!b) return html`<${Empty} text="誕生日を設定すると、年齢を横軸に人生曲線を描きます。" action=${html`<button class="btn soft" onClick=${() => go('settings')}>設定へ</button>`} />`
  if (pts.length < 2) return html`<${Empty} icon="〰️" title="人生曲線（モチベーショングラフ）" text="過去の出来事に「そのときの気持ち（−5〜+5）」をつけると、山と谷の曲線になります。2つ以上で表示されます。" action=${html`<button class="btn" onClick=${() => onEdit({ date: `${new Date().getFullYear() - 5}-01-01`, score: 0 })}>出来事を追加</button>`} />`
  const bd = keyToDate(b)
  const ageF = d => round((keyToDate(d) - bd) / (365.25 * 864e5), 2)
  const data = pts.map(e => ({ x: ageF(e.date), y: e.score, e }))
  const highs = [...pts].sort((a, c) => c.score - a.score).slice(0, 3), lows = [...pts].sort((a, c) => a.score - c.score).slice(0, 3)
  return html`<div class="grid g-2-1">
    <${Card} title="人生曲線" sub="横軸＝年齢、縦軸＝そのときの気持ち（−5〜+5）。点をクリックで編集">
      <${LineChart} height=${300} series=${[{ name: '', color: 'var(--s1)', points: data, dots: true }]} xFmt=${v => `${Math.round(v)}歳`} yFmt=${v => (v > 0 ? '+' : '') + v} yTicks=${[-5, 0, 5]}
        tipFmt=${x => { const d = data.find(q => q.x === x); return html`<b>${d.e.title}</b><div>${Math.floor(d.x)}歳・${fmtDate(d.e.date)}</div><div>気持ち ${d.y > 0 ? '+' : ''}${d.y}</div>${d.e.note && html`<div class="muted">${d.e.note}</div>`}` }}
        onPoint=${x => { const d = data.find(q => q.x === x); d && onEdit(d.e) }} />
    <//>
    <div class="stack">
      <${Card} title="山（よかったとき）">${highs.map(e => html`<div class="peak"><span class="score pos">+${e.score}</span><div><b>${e.title}</b><small class="muted">${Math.floor(ageF(e.date))}歳</small>${e.note && html`<p class="small">${e.note}</p>`}</div></div>`)}<//>
      <${Card} title="谷（つらかったとき）" sub="谷のあとに何が起きたか・何を学んだかが、自分の強みのヒントになる">${lows.filter(e => e.score < 0).map(e => html`<div class="peak"><span class="score neg">${e.score}</span><div><b>${e.title}</b><small class="muted">${Math.floor(ageF(e.date))}歳</small>${e.note && html`<p class="small">${e.note}</p>`}</div></div>`)}<//>
    </div>
  </div>`
}

const REFLECT = [
  ['proud', 'これまでで一番誇れる仕事・成果は？'],
  ['turn', '人生の転機になった出来事と、そこで選んだことは？'],
  ['flow', '何をしているとき、時間を忘れるほど夢中になる？'],
  ['asked', '人からよく頼まれること・感謝されることは？'],
  ['quit', 'やめてよかったこと・手放したものは？'],
  ['learn', '失敗から学んだ、いまも大事にしている教訓は？'],
  ['next', '次の10年で、どんな人として知られていたい？'],
]

function Career({ s }) {
  const [edit, setEdit] = useState(null)
  const list = [...s.ld_career].sort((a, b) => (a.start_date < b.start_date ? 1 : -1))
  const first = s.ld_career.reduce((m, c) => (!m || c.start_date < m ? c.start_date : m), null)
  const years = first ? ymDiff(first, new Date()) : null
  const skills = groupBy(s.ld_career.flatMap(c => c.skills || []), x => x)
  const wcm = s.profile.settings?.wcm || {}
  const refl = s.profile.settings?.reflect || {}
  const saveW = (k, v) => api.setting('wcm', { ...wcm, [k]: v })
  return html`
    <div class="grid g-3">
      <${Card} title="キャリアのサマリー">
        <div class="kv">
          <div><span>社会人経験</span><b>${years ? `${years.y}年${years.m}ヶ月` : '—'}</b></div>
          <div><span>経験した組織・役割</span><b>${new Set(s.ld_career.map(c => c.org)).size}社・${s.ld_career.length}役割</b></div>
          <div><span>満足度の平均</span><b>${s.ld_career.some(c => c.satisfaction) ? round(avg(s.ld_career.filter(c => c.satisfaction).map(c => c.satisfaction)), 1) + ' / 10' : '—'}</b></div>
        </div>
        ${Object.keys(skills).length > 0 && html`<div class="tags" style="margin-top:12px">${Object.entries(skills).sort((a, b) => b[1].length - a[1].length).map(([k, v]) => html`<span class="tag-cloud" style=${{ fontSize: `${12 + Math.min(6, v.length * 2)}px` }}>${k}${v.length > 1 && html`<small>×${v.length}</small>`}</span>`)}</div>`}
      <//>
      <${Card} class="span2" title="Will / Can / Must" sub="やりたいこと・できること・求められること。3つが重なるところが、次のキャリアの軸">
        <div class="wcm">
          ${[['will', 'Will（やりたい）', 'var(--s1)'], ['can', 'Can（できる）', 'var(--s3)'], ['must', 'Must（求められる）', 'var(--s2)']].map(([k, l, c]) => html`<div class="wcm-c" style=${{ '--c': c }}><b>${l}</b><${InlineText} value=${wcm[k]} onSave=${v => saveW(k, v)} placeholder="クリックして書く" /></div>`)}
        </div>
      <//>
    </div>
    <div class="section-h"><h2>職歴・役割</h2><button class="btn soft" onClick=${() => setEdit({})}><${Icon} name="plus" size="15" /> 追加</button></div>
    ${!list.length ? html`<${Empty} icon="💼" text="会社・部署・役割ごとに、やったこと・成果・学び・身についたスキルを書き出します。" action=${html`<button class="btn" onClick=${() => setEdit({})}>最初の職歴を追加</button>`} />` : html`
    <div class="career">${list.map(c => html`<div class="card car" onClick=${() => setEdit(c)}>
      <div class="car-p"><b>${fmtYM(c.start_date)}</b><span>〜 ${c.end_date ? fmtYM(c.end_date) : '現在'}</span><small class="muted">${(() => { const d = ymDiff(c.start_date, c.end_date ? keyToDate(c.end_date) : new Date()); return `${d.y}年${d.m}ヶ月` })()}</small></div>
      <div class="car-b">
        <h3>${c.org}<span class="muted">　${c.role}</span></h3>
        ${c.summary && html`<p>${c.summary}</p>`}
        ${c.achievements && html`<div class="car-k"><span>成果</span><p>${c.achievements}</p></div>`}
        ${c.learnings && html`<div class="car-k"><span>学び</span><p>${c.learnings}</p></div>`}
        <div class="tags">${(c.skills || []).map(k => html`<${Pill}>${k}<//>`)}${c.satisfaction && html`<span class="muted small">満足度 ${c.satisfaction}/10</span>`}</div>
      </div></div>`)}</div>`}
    <div class="section-h"><h2>棚卸の問い</h2><span class="muted small">答えはクリックして書けます。時々読み返して更新する</span></div>
    <div class="grid g-2">${REFLECT.map(([k, q]) => html`<div class="card reflect"><b>${q}</b><${InlineText} value=${refl[k]} onSave=${v => api.setting('reflect', { ...refl, [k]: v })} placeholder="まだ書いていません" /></div>`)}</div>
    ${edit && html`<${FormModal} title=${edit.id ? '職歴を編集' : '職歴を追加'} wide value=${edit} onClose=${() => setEdit(null)}
      fields=${[
        { key: 'org', label: '会社・組織', placeholder: '例：〇〇株式会社' }, { key: 'role', label: '部署・役割', placeholder: '例：営業部 マネージャー' },
        { key: 'start_date', label: '開始', type: 'date' }, { key: 'end_date', label: '終了（現在なら空欄）', type: 'date' },
        { key: 'summary', label: '何をしたか', type: 'textarea', full: true }, { key: 'achievements', label: '成果・誇れること', type: 'textarea', full: true },
        { key: 'learnings', label: '学び・教訓', type: 'textarea', full: true }, { key: 'skills', label: '身についたスキル', type: 'tags', full: true },
        { key: 'satisfaction', label: '満足度', type: 'range', min: 1, max: 10 },
      ]}
      onSave=${row => { if (!row.start_date) row.start_date = todayKey(); edit.id ? api.update('ld_career', edit.id, row) : api.add('ld_career', row) }}
      onDelete=${edit.id ? () => api.remove('ld_career', edit.id) : null} />`}
  `
}

function Skills({ s }) {
  const [edit, setEdit] = useState(null)
  const cats = groupBy(s.ld_skills, k => k.category || 'その他')
  const gap = [...s.ld_skills].filter(k => k.target_level > k.level).sort((a, b) => (b.target_level - b.level) - (a.target_level - a.level)).slice(0, 4)
  const Dots = ({ level, target }) => html`<span class="sk-dots">${[1, 2, 3, 4, 5].map(i => html`<i class=${cls(i <= level && 'on', i > level && i <= target && 'tg')}></i>`)}</span>`
  return html`
    <div class="toolbar"><span class="muted small">●＝いまのレベル　◌＝目標まで</span><span style="flex:1"></span><button class="btn soft" onClick=${() => setEdit({ level: 2, target_level: 4 })}><${Icon} name="plus" size="15" /> スキルを追加</button></div>
    ${!s.ld_skills.length ? html`<${Empty} icon="🧰" text="専門・ヒューマン・テクノロジー・語学など、いまのレベルと目標レベル（0〜5）を入れて、伸ばすところを見える化します。" action=${html`<button class="btn" onClick=${() => setEdit({ level: 2, target_level: 4 })}>追加する</button>`} />` : html`
    <div class="grid g-2-1">
      <div class="stack">${Object.entries(cats).map(([c, ks]) => html`<${Card} title=${c}>
        <ul class="sk">${ks.map(k => html`<li onClick=${() => setEdit(k)}><span>${k.name}</span><${Dots} level=${k.level} target=${k.target_level} /><small class="muted">${k.level}/${k.target_level}</small></li>`)}</ul>
      <//>`)}</div>
      <${Card} title="伸ばしどころ" sub="目標とのギャップが大きい順">
        ${gap.length ? html`<ul class="sk">${gap.map(k => html`<li><span>${k.name}</span><b>+${k.target_level - k.level}</b></li>`)}</ul>` : html`<p class="muted">目標に届いています</p>`}
        <p class="hint">伸ばしたいスキルは「夢・目標」の目標や、LifeLog の習慣にしておくと続けやすい。</p>
      <//>
    </div>`}
    ${edit && html`<${FormModal} title=${edit.id ? 'スキルを編集' : 'スキルを追加'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[{ key: 'name', label: 'スキル', placeholder: '例：財務分析・英語・AI活用' }, { key: 'category', label: '分類', placeholder: '例：専門・ヒューマン・テクノロジー・語学' },
        { key: 'level', label: 'いまのレベル', type: 'range', min: 0, max: 5 }, { key: 'target_level', label: '目標レベル', type: 'range', min: 0, max: 5 }, { key: 'note', label: 'メモ', type: 'textarea', full: true }]}
      onSave=${row => (edit.id ? api.update('ld_skills', edit.id, row) : api.add('ld_skills', row))}
      onDelete=${edit.id ? () => api.remove('ld_skills', edit.id) : null} />`}
  `
}
