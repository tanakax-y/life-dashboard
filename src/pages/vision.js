// 夢・目標：ビジョンと価値観・価値観ワーク（values.js）・ライフバランス（人生の輪）・目標・やりたいことリスト
import { html, useState, useMemo, todayKey, fmtDate, untilText, keyToDate, ageAt, cls, round, avg, sgn } from '../lib.js'
import { useStore, api, useLifelog } from '../store.js'
import { llColumn } from '../links.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, InlineText, useLocal, go, Modal } from '../ui.js'
import { Icon } from '../icons.js'
import { Radar, ZeroMeter, LineChart } from '../charts.js'
import { WHEEL } from '../analysis.js'
import { ValuesWork } from './values.js'
import { WeeklyReview } from './review.js'

const HORIZON = [['life', '人生'], ['10y', '10年'], ['3y', '3年'], ['1y', '今年'], ['q', '今期（3ヶ月）']]
const AREAS = [['family', '家族'], ['work', '仕事'], ['money', 'お金'], ['health', '健康'], ['growth', '学び・成長'], ['people', '人間関係'], ['fun', '遊び・趣味'], ['purpose', '生きがい・貢献']]
const AREA = Object.fromEntries(AREAS)
const BUCKET_CATS = ['旅・体験', '家族', '仕事', '学び', '趣味', '健康', 'お金', '貢献', 'その他']

export function Vision({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('vision.tab', 'vision')
  const t = sub || tab
  return html`<div class="page">
    <${PageHead} title="夢・目標" sub="どう生きたいか（ビジョン）から、今期やることまでを一本の線でつなぐ" />
    <${Tabs} tabs=${[['vision', 'ビジョン・価値観'], ['values', '価値観ワーク'], ['wheel', 'ライフバランス'], ['goals', '目標'], ['review', '週次レビュー'], ['bucket', 'やりたいこと']]} value=${t} onChange=${k => { setTab(k); if (sub) go('vision') }} />
    ${t === 'vision' && html`<${VisionTab} s=${s} />`}
    ${t === 'values' && html`<${ValuesWork} s=${s} />`}
    ${t === 'wheel' && html`<${Wheel} s=${s} />`}
    ${t === 'goals' && html`<${Goals} s=${s} />`}
    ${t === 'review' && html`<${WeeklyReview} s=${s} />`}
    ${t === 'bucket' && html`<${Bucket} s=${s} />`}
  </div>`
}

function VisionTab({ s }) {
  const p = s.profile
  const [v, setV] = useState('')
  const vals = p.core_values || []
  const addV = () => { const x = v.trim(); if (!x || vals.includes(x)) return; api.saveProfile({ core_values: [...vals, x] }); setV('') }
  const prompts = s.profile.settings?.visionQ || {}
  return html`<div class="grid g-2">
    <${Card} class="span2 vision-card" title="ビジョン（どんな人生を送りたいか）" sub="10年後・20年後、どんな毎日を送り、誰とどんな関係でいたいか">
      <${InlineText} class="big" value=${p.vision} onSave=${x => api.saveProfile({ vision: x })} placeholder="クリックして書く（例：家族が笑って過ごせる毎日をつくりながら、学び続け、誰かの役に立つ仕事を楽しむ）" />
    <//>
    <${Card} title="ミッション（何のために）" right=${html`<button class="link" onClick=${() => go('vision', 'values')}>価値観ワークでまとめる →</button>`}>
      <${InlineText} value=${p.mission} onSave=${x => api.saveProfile({ mission: x })} placeholder="自分は何によって人の役に立ちたいか" />
    <//>
    <${Card} title="今年のテーマ">
      <${InlineText} multiline=${false} value=${p.annual_theme} onSave=${x => api.saveProfile({ annual_theme: x })} placeholder="一言で（例：整える、そして挑む）" />
    <//>
    <${Card} title="大切にしている価値観" sub="迷ったときの判断軸" right=${html`<button class="link" onClick=${() => go('vision', 'values')}>価値観ワークで見つける →</button>`}>
      <div class="tags">${vals.map(x => html`<span class="val">${x}<button onClick=${() => api.saveProfile({ core_values: vals.filter(y => y !== x) })} aria-label="削除">✕</button></span>`)}</div>
      <div class="quick" style="margin-top:10px"><input value=${v} placeholder="例：誠実・好奇心・家族" onInput=${e => setV(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && addV()} /><button class="btn soft" onClick=${addV}>追加</button></div>
    <//>
    <${Card} title="自分への問い" sub="ときどき答え直す">
      ${[['funeral', '人生の最後に、家族や友人にどんな人だったと言われたい？'], ['money', 'お金と時間がいくらでもあったら、何をする？'], ['regret', 'いまの生き方を続けて、10年後に後悔しそうなことは？']].map(([k, q]) => html`<div class="q-item"><b>${q}</b><${InlineText} value=${prompts[k]} onSave=${x => api.setting('visionQ', { ...prompts, [k]: x })} placeholder="まだ書いていません" /></div>`)}
    <//>
  </div>`
}

function Wheel({ s }) {
  const [rec, setRec] = useState(false)
  const list = s.ld_wheel
  const last = list[list.length - 1], prev = list[list.length - 2]
  const axes = WHEEL.map(w => ({ key: w.key, label: w.label }))
  const series = [last && { name: `${fmtDate(last.day)}`, color: 'var(--s1)', values: last.scores }, prev && { name: `${fmtDate(prev.day)}（前回）`, color: 'var(--s2)', values: prev.scores, dash: '4 3' }].filter(Boolean)
  const days = list.map(w => keyToDate(w.day).getTime())
  return html`
    <div class="toolbar"><span class="muted small">8つの面それぞれの満足度を −5（とても不満）〜 0（ふつう）〜 +5（とても満足）で。季節に1回くらい付けると変化が見える</span><span style="flex:1"></span><button class="btn" onClick=${() => setRec(true)}>いまの満足度を記録</button></div>
    ${!last ? html`<${Empty} icon="🎡" title="人生の輪（ホイール・オブ・ライフ）" text="健康・仕事・お金・家族・人間関係・学び・遊び・生きがい。バランスを見ると、次に手を入れる場所が見つかります。" action=${html`<button class="btn" onClick=${() => setRec(true)}>最初の記録をつける</button>`} />` : html`
    <div class="grid g-2">
      <${Card} title="ライフバランス" sub=${`最新：${fmtDate(last.day)}${last.note ? '・' + last.note : ''}`}>
        <div style="display:grid;place-items:center"><${Radar} axes=${axes} series=${series} min=${-5} max=${5} size=${340} /></div>
      <//>
      <${Card} title="面ごとの推移">
        <ul class="wheel-tbl">${WHEEL.map(w => { const v = last.scores[w.key], d = prev ? v - (prev.scores[w.key] ?? v) : 0; return html`<li><span>${w.label}</span><${ZeroMeter} value=${v ?? 0} max=${5} color=${v <= -3 ? 'var(--serious)' : 'var(--s1)'} /><b>${v != null ? sgn(v) : '—'}</b><em class=${d > 0 ? 'up' : d < 0 ? 'down' : ''}>${d > 0 ? '▲' + d : d < 0 ? '▼' + -d : '―'}</em></li>` })}</ul>
        ${list.length >= 2 && html`<${LineChart} height=${170} series=${[{ name: '平均', color: 'var(--s1)', points: list.map(w => ({ x: keyToDate(w.day).getTime(), y: round(avg(Object.values(w.scores)), 1) })), dots: true }]} xFmt=${v => { const d = new Date(v); return `${d.getFullYear() % 100}/${d.getMonth() + 1}` }} yFmt=${sgn} minY=${-5} maxY=${5} yTicks=${[-5, 0, 5]} xTicks=${days.length <= 6 ? days : undefined} />`}
        <div class="hist">${[...list].reverse().map(w => html`<div class="hist-i"><span>${fmtDate(w.day)}</span><span class="muted">平均 ${sgn(round(avg(Object.values(w.scores)), 1))}</span><button class="link" onClick=${() => confirm('この記録を削除しますか？') && api.remove('ld_wheel', w.id)}>削除</button></div>`)}</div>
      <//>
    </div>`}
    ${rec && html`<${WheelRecord} last=${last} onClose=${() => setRec(false)} />`}`
}

function WheelRecord({ last, onClose }) {
  const [v, setV] = useState(() => ({ ...Object.fromEntries(WHEEL.map(w => [w.key, 0])), ...(last?.scores || {}) }))
  const [note, setNote] = useState('')
  const save = () => { api.add('ld_wheel', { day: todayKey(), scores: v, note }); onClose() }
  return html`<${Modal} title="いまの満足度（−5〜+5）" onClose=${onClose} footer=${html`<span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" onClick=${save}>記録する</button>`}>
    <p class="hint">−5（とても不満）〜 0（ふつう）〜 +5（とても満足）</p>
    <div class="wheel-in">${WHEEL.map(w => html`<div class="range-row"><span>${w.label}</span><input type="range" min="-5" max="5" value=${v[w.key]} onInput=${e => setV({ ...v, [w.key]: Number(e.target.value) })} /><b>${sgn(v[w.key])}</b></div>`)}</div>
    <div class="field full"><label>ひとこと</label><input value=${note} onInput=${e => setNote(e.target.value)} placeholder="例：仕事は順調、友人と会えていない" /></div>
  <//>`
}

function Goals({ s }) {
  const [edit, setEdit] = useState(null)
  const [showDone, setShowDone] = useLocal('goals.done', false)
  const gs = s.ld_goals.filter(g => showDone || g.status === 'active' || g.status === 'paused')
  return html`
    <div class="toolbar"><label class="check"><input type="checkbox" checked=${showDone} onChange=${e => setShowDone(e.target.checked)} /> 達成・中止も表示</label><span style="flex:1"></span>
      <button class="btn" onClick=${() => setEdit({ horizon: '1y', area: 'growth', progress: 0, status: 'active' })}><${Icon} name="plus" size="15" /> 目標を追加</button></div>
    ${!s.ld_goals.length && html`<${Empty} icon="🎯" title="人生 → 10年 → 3年 → 今年 → 今期" text="大きな目標から小さな目標へ落としていくと、今日やることが人生のどこにつながっているかが見えます。" />`}
    <div class="horizons">${HORIZON.map(([h, label]) => { const xs = gs.filter(g => g.horizon === h); return html`<div class="hz">
      <div class="hz-h"><b>${label}</b><button class="icon-btn" onClick=${() => setEdit({ horizon: h, area: 'growth', progress: 0, status: 'active' })} aria-label=${label + 'の目標を追加'}><${Icon} name="plus" size="15" /></button></div>
      ${xs.map(g => html`<div class=${cls('card goal', g.status !== 'active' && 'dim')} onClick=${() => setEdit(g)}>
        <div class="goal-t"><${Pill}>${AREA[g.area] || g.area}<//>${g.status === 'done' && html`<${Pill} color="var(--good)">達成<//>`}${g.status === 'paused' && html`<${Pill}>保留<//>`}${g.target_date && html`<small class="muted">${untilText(g.target_date)}</small>`}</div>
        <b>${g.title}</b>
        <div class="goal-p"><input type="range" min="0" max="100" step="5" value=${g.progress} onClick=${e => e.stopPropagation()} onChange=${e => api.update('ld_goals', g.id, { progress: Number(e.target.value), status: Number(e.target.value) >= 100 ? 'done' : g.status })} aria-label="進捗" /><span>${g.progress}%</span></div>
        ${g.next_action && html`<small><span class="muted">次の一歩：</span>${g.next_action}</small>`}
      </div>`)}
      ${!xs.length && html`<p class="muted small hz-e">まだありません</p>`}
    </div>` })}</div>
    ${edit && html`<${FormModal} title=${edit.id ? '目標を編集' : '目標を追加'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[{ key: 'title', label: '目標', full: true, placeholder: '例：英語で会議を回せるようになる' },
        { key: 'horizon', label: '期間', type: 'select', options: HORIZON }, { key: 'area', label: '分野', type: 'select', options: AREAS },
        { key: 'target_date', label: '期限', type: 'date' }, { key: 'status', label: '状態', type: 'select', options: [['active', '取り組み中'], ['paused', '保留'], ['done', '達成'], ['dropped', 'やめた']] },
        { key: 'progress', label: '進捗', type: 'range', min: 0, max: 100, step: 5, unit: '%' },
        { key: 'why', label: 'なぜやるのか', type: 'textarea', full: true }, { key: 'next_action', label: '次の一歩', full: true, placeholder: '今週できる具体的な行動' }]}
      onSave=${row => (edit.id ? api.update('ld_goals', edit.id, row) : api.add('ld_goals', row))}
      onDelete=${edit.id ? () => api.remove('ld_goals', edit.id) : null} />`}`
}

// LifeLog のタスクボード「欲しいもの」（つなぎ 5）：読むだけ。やりたいことに入れたもの（data.lifelog）と「入れない」にしたものは出さない
function LifelogWants({ s, all }) {
  const ll = useLifelog()
  const skip = new Set(s.profile.settings?.linkSkip || [])
  const added = new Set(all.map(i => i.data?.lifelog).filter(Boolean))
  const items = llColumn(ll, 'wants').filter(i => !i.done && !added.has(i.id) && !skip.has('ll:' + i.id))
  if (!items.length) return null
  return html`<${Card} title="LifeLog の「欲しいもの」" sub="LifeLog のタスクボードにあるものです（LifeLog 側は変えません）。やりたいことに入れると、未来年表や達成の数につながります">
    <ul class="sp-bks">${items.map(i => html`<li class="sp-bk"><div class="sp-bk-b"><b>${i.content}</b><small class="muted">LifeLog に ${fmtDate(i.created_at.slice(0, 10))} 追加</small></div>
      <div class="sp-bk-a">
        <button class="btn small soft" onClick=${() => api.add('ld_list_items', { list: 'bucket', title: i.content.trim(), category: 'その他', priority: 2, status: 'todo', note: '', data: { lifelog: i.id } })}>やりたいことに入れる</button>
        <button class="link small" onClick=${() => api.setting('linkSkip', [...skip, 'll:' + i.id])}>入れない</button>
      </div></li>`)}</ul>
  <//>`
}

function Bucket({ s }) {
  const [edit, setEdit] = useState(null)
  const [f, setF] = useLocal('bucket.f', 'open')
  const [cat, setCat] = useLocal('bucket.cat', 'all')
  const all = s.ld_list_items.filter(i => i.list === 'bucket')
  const by = s.profile.birthday
  const list = all.filter(i => (f === 'all' || (f === 'open' ? i.status === 'todo' || i.status === 'doing' : i.status === 'done')) && (cat === 'all' || i.category === cat))
    .sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.priority - b.priority || ((a.target_date || '9999') > (b.target_date || '9999') ? 1 : -1))
  const done = all.filter(i => i.status === 'done').length
  const goal = Number(s.profile.settings?.bucketGoal) || 100
  const toggle = i => api.update('ld_list_items', i.id, i.status === 'done' ? { status: 'todo', done_at: null } : { status: 'done', done_at: todayKey() })
  return html`
    <div class="grid g-3">
      <${Card} title="達成" class="center-card"><div class="big-n"><b>${done}</b><span>/ ${goal}</span></div><${Meter} value=${done} max=${goal} /><p class="muted small">「死ぬまでにやりたい${goal}のこと」</p><//>
      <${Card} class="span2" title="分野">
        <div class="cat-bars">${BUCKET_CATS.map(c => { const xs = all.filter(i => i.category === c); if (!xs.length) return null; const d = xs.filter(i => i.status === 'done').length; return html`<div class="click" onClick=${() => setCat(cat === c ? 'all' : c)}><span class=${cat === c ? 'b' : ''}>${c}</span><${Meter} value=${d} max=${xs.length} thin /><small class="muted">${d}/${xs.length}</small></div>` })}</div>
      <//>
    </div>
    <${LifelogWants} s=${s} all=${all} />
    <div class="toolbar"><${Tabs} small tabs=${[['open', 'これから'], ['done', '達成'], ['all', 'すべて']]} value=${f} onChange=${setF} />
      ${cat !== 'all' && html`<button class="chip on" onClick=${() => setCat('all')}>${cat} ✕</button>`}<span style="flex:1"></span>
      <button class="btn" onClick=${() => setEdit({ category: '旅・体験', priority: 2, status: 'todo' })}><${Icon} name="plus" size="15" /> やりたいこと</button></div>
    ${!list.length ? html`<${Empty} icon="🌈" text="小さなことから大きな夢まで。いつ・何歳までにやりたいかを入れると、未来年表とつながります。" />` : html`
    <ul class="bucket">${list.map(i => html`<li class=${cls(i.status === 'done' && 'done')}>
      <button class=${cls('chk', i.status === 'done' && 'on')} onClick=${() => toggle(i)} aria-label="達成"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg></button>
      <div class="b-b" onClick=${() => setEdit(i)}><b>${i.title}</b>
        <small class="muted">${i.category}${i.priority === 1 ? '・優先' : ''}${i.status === 'doing' ? '・取り組み中' : ''}${i.status === 'done' && i.done_at ? `・${fmtDate(i.done_at)} 達成` : i.target_date ? `・${fmtDate(i.target_date)}まで（${untilText(i.target_date)}${by ? `・${ageAt(by, keyToDate(i.target_date))}歳` : ''}）` : ''}</small>
        ${i.note && html`<p class="small">${i.note}</p>`}</div>
    </li>`)}</ul>`}
    ${edit && html`<${FormModal} title=${edit.id ? 'やりたいことを編集' : 'やりたいことを追加'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[{ key: 'title', label: 'やりたいこと', full: true, placeholder: '例：オーロラを見る' }, { key: 'category', label: '分野', type: 'select', options: BUCKET_CATS.map(c => [c, c]) },
        { key: 'priority', label: '優先度', type: 'select', numeric: true, options: [[1, '高'], [2, '中'], [3, '低']] }, { key: 'target_date', label: 'いつまでに', type: 'date' },
        { key: 'status', label: '状態', type: 'select', options: [['todo', 'これから'], ['doing', '取り組み中'], ['done', '達成'], ['dropped', 'やめた']] }, { key: 'done_at', label: '達成した日', type: 'date', show: x => x.status === 'done' },
        { key: 'note', label: 'メモ（なぜやりたいか・どうやるか）', type: 'textarea', full: true }]}
      onSave=${row => { const r = { ...row, list: 'bucket' }; if (r.status === 'done' && !r.done_at) r.done_at = todayKey(); edit.id ? api.update('ld_list_items', edit.id, r) : api.add('ld_list_items', r) }}
      onDelete=${edit.id ? () => api.remove('ld_list_items', edit.id) : null} />`}`
}
