// 夢・目標 → 価値観ワーク：コヴィー『7つの習慣』などの手法を書き込みながら実践し、自分の価値観を棚卸して
// 個人のミッション・ステートメントにまとめる。データは ld_value_work（kind で種類を分ける）
import { html, useState, useEffect, todayKey, fmtDate, cls, isEnter } from '../lib.js'
import { api, toast, S } from '../store.js'
import { Card, Tabs, Empty, Pill, FormModal, InlineText, useLocal, go, Stars, QuickAdd } from '../ui.js'
import { Icon } from '../icons.js'
import { Meter } from '../charts.js'

const T = 'ld_value_work'

/* ---------------- データ ---------------- */
const rowsOf = (s, kind) => s[T].filter(r => r.kind === kind)
// 1つだけ持つシート（価値観の洗い出し・スピーチ・時間配分など）。万一2行あっても、いちばん古い行にそろえる
const sheet = (s, kind) => rowsOf(s, kind).reduce((m, r) => (!m || (r.created_at || '') < (m.created_at || '') ? r : m), null)
const sheetData = (s, kind) => sheet(s, kind)?.data || {}
// 最初の保存（行の追加）が終わる前に次の保存が来ると、まだ無い行を更新して消えてしまうので、追加が終わるのを待つ
const creating = {}
async function saveSheet(s, kind, patch, extra = {}) {
  while (creating[kind]) await creating[kind]
  const r = sheet(s, kind), cur = r?.data || {}
  const p = typeof patch === 'function' ? patch(cur) : patch
  if (!p) return
  const data = { ...cur, ...p }
  if (r) return api.update(T, r.id, { data, ...extra })
  const job = creating[kind] = api.add(T, { kind, title: '', body: '', data, ...extra })
  try { await job } finally { creating[kind] = null }
}
const addRow = (kind, row) => api.add(T, { kind, title: '', body: '', data: {}, ...row })
const patchData = (id, patch) => {
  const r = S[T].find(x => x.id === id); if (!r) return
  const cur = r.data || {}
  api.update(T, id, { data: { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) } })
}
const removeRow = (r, what) => { if (confirm(`「${what || r.title}」を削除しますか？`)) api.remove(T, r.id) }
const tally = arr => { const m = new Map(); for (const x of arr) { const k = String(x).trim(); if (k) m.set(k, (m.get(k) || 0) + 1) } return [...m.entries()].sort((a, b) => b[1] - a[1]) }
const strip = x => String(x || '').trim().replace(/[。．.]+$/, '')

/* ---------------- 手順 ---------------- */
const STEPS = [
  { key: 'model', n: '①', label: 'あこがれの人物', group: '自分を知る', tag: '自分を知る', color: 'var(--s5)',
    aim: '尊敬する人・憧れる人の「どこに」惹かれるかには、あなたが大切にしたい価値観が映っています。身近な人・歴史上の人物・物語の登場人物から3〜5人を書き出します。' },
  { key: 'values', n: '②', label: '価値観の洗い出し', group: '自分を知る', tag: '自分を知る', color: 'var(--s5)',
    aim: '候補から心に響くものを選び（1）、10個に絞り（2）、順位をつけます（3）。上位5つが、迷ったときの判断軸＝コア・バリューです。' },
  { key: 'interview', n: '③', label: 'インタビュー', group: '自分を知る', tag: '自分を知る', color: 'var(--s5)',
    aim: '自分では気づいていない自分（ジョハリの窓でいう「盲点の窓」）を、家族・友人・職場の人に聞いて見つけます。自分でも同じ質問に答えて、くらべてみましょう。' },
  { key: 'circle', n: '④', label: '影響の輪', title: '影響の輪と関心の輪', group: '7つの習慣で考える', tag: '第1の習慣　主体的である', color: 'var(--s1)',
    aim: 'いま気になっていることを「自分が影響を与えられること（影響の輪）」と「関心はあるが変えられないこと（関心の輪）」に分けます。主体的な人は影響の輪にエネルギーを注ぎ、その輪が広がっていきます。' },
  { key: 'end', n: '⑤', label: '終わりを思い描く', title: '終わりを思い描く（弔辞・80歳の誕生日）', group: '7つの習慣で考える', tag: '第2の習慣　終わりを思い描くことから始める', color: 'var(--s1)',
    aim: '人生の終わりの場面を思い描き、大切な人たちにどんな人だったと言ってほしいかを書きます。そこに、あなたが本当に大切にしていることが表れます。' },
  { key: 'roles', n: '⑥', label: '役割と目標', group: '7つの習慣で考える', tag: '第2・第3の習慣', color: 'var(--s1)',
    aim: '人生の役割（パートナー・親・仕事・友人・地域・自分自身など）ごとに、どうありたいかと今期の大切な目標を決めます。役割は7つまでが目安。目標は「目標」タブに送れます。' },
  { key: 'matrix', n: '⑦', label: '時間管理', title: '時間管理のマトリクス', group: '7つの習慣で考える', tag: '第3の習慣　最優先事項を優先する', color: 'var(--s1)',
    aim: '活動を「緊急かどうか」「重要かどうか」で4つの領域に分けます。効果的な人は、緊急ではないが重要な第2領域（準備・人間関係・学び・健康）に時間を使います。' },
  { key: 'mission', n: '⑧', label: 'ミッション', title: '個人のミッション・ステートメント', group: 'まとめる', tag: 'まとめ', color: 'var(--s3)',
    aim: 'ここまでのワークを材料に、自分の憲法＝個人のミッション・ステートメントを書きます。一度で完成させず、何度も書き直して育てていくものです。' },
]
const GROUPS = [...new Set(STEPS.map(x => x.group))]

function stepDone(s, k) {
  switch (k) {
    case 'model': return rowsOf(s, 'model').length > 0
    case 'values': return (sheetData(s, 'values').kept || []).length > 0
    case 'interview': return rowsOf(s, 'interview').length > 0
    case 'circle': return rowsOf(s, 'circle').length > 0
    case 'end': { const d = sheetData(s, 'eulogy'); return !!(d.epitaph || ['funeral', 'b80'].some(x => Object.values(d[x] || {}).some(v => String(v || '').trim()))) }
    case 'roles': return rowsOf(s, 'role').length > 0
    case 'matrix': return rowsOf(s, 'matrix').length > 0
    case 'mission': return !!sheet(s, 'mission')?.body?.trim()
  }
  return false
}

export function ValuesWork({ s }) {
  const [step, setStep] = useLocal('vision.vw', 'model')
  const [intro, setIntro] = useLocal('vision.vwIntro', true)
  const idx = Math.max(0, STEPS.findIndex(x => x.key === step))
  const st = STEPS[idx]
  const done = STEPS.filter(x => stepDone(s, x.key)).length
  const goStep = k => { setStep(k); requestAnimationFrame(() => document.querySelector('.vw-steps')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) }
  const Body = { model: Models, values: Values, interview: Interviews, circle: Circle, end: End, roles: Roles, matrix: Matrix, mission: Mission }[st.key]
  return html`<div class="vw">
    ${intro ? html`<${Card} class="vw-intro" title="価値観ワークについて" sub="スティーブン・R・コヴィー『7つの習慣』などの手法を、書き込みながら実践する"
        right=${html`<button class="link" onClick=${() => setIntro(false)}>たたむ</button>`}>
      <p>コヴィー博士は、まず自分の内側（価値観・原則）を見つめ、そこから外側（行動・人間関係・成果）を変えていく「インサイド・アウト」を説きました。このワークはその順番で進みます。</p>
      <ul class="vw-tips">
        <li><b>①〜③ 自分を知る</b>：あこがれの人物・価値観の候補選び・身近な人へのインタビューで、価値観の手がかりを集める</li>
        <li><b>④〜⑦ 7つの習慣で考える</b>：影響の輪（第1の習慣）・終わりを思い描く（第2）・役割と目標（第2・第3）・時間管理のマトリクス（第3）で、いまの人生を見直す</li>
        <li><b>⑧ まとめる</b>：ここまでの材料から、個人のミッション・ステートメントを書き、「ビジョン・価値観」タブに反映する</li>
      </ul>
      <p class="muted small">順番どおりでなくても、書けるところからで大丈夫。誕生日や年末に年1回見直すと、価値観の変化も見えてきます。</p>
    <//>` : null}
    <nav class="vw-steps" aria-label="ワークの手順">
      ${GROUPS.map(g => html`<div class="vw-g"><small>${g}</small><div class="vw-gs">${STEPS.filter(x => x.group === g).map(x => {
        const ok = stepDone(s, x.key)
        return html`<button class=${cls('vw-step', x.key === st.key && 'on', ok && 'ok')} onClick=${() => goStep(x.key)} aria-current=${x.key === st.key ? 'step' : undefined} title=${ok ? '取り組み済み' : 'まだ'}><span class="vw-n">${ok ? '✓' : x.n}</span>${x.label}</button>`
      })}</div></div>`)}
      <div class="vw-prog"><span class="muted small">${done} / ${STEPS.length} に取り組み済み</span>${!intro && html`<button class="link" onClick=${() => setIntro(true)}>このワークについて</button>`}</div>
    </nav>
    <div class="vw-head"><h2>${st.n} ${st.title || st.label}</h2><${Pill} color=${st.color}>${st.tag}<//></div>
    <p class="vw-aim">${st.aim}</p>
    <${Body} s=${s} goStep=${goStep} />
    <div class="vw-nav">
      ${idx > 0 ? html`<button class="btn ghost" onClick=${() => goStep(STEPS[idx - 1].key)}>← ${STEPS[idx - 1].n} ${STEPS[idx - 1].label}</button>` : html`<span></span>`}
      ${idx < STEPS.length - 1 && html`<button class="btn soft" onClick=${() => goStep(STEPS[idx + 1].key)}>${STEPS[idx + 1].n} ${STEPS[idx + 1].label} →</button>`}
    </div>
  </div>`
}

/* ---------------- 共通の部品 ---------------- */
const VALUE_GROUPS = [
  ['人とのつながり', ['家族', '愛情', '友情', '思いやり', '感謝', '信頼', '協力', '貢献', 'つながり', '尊重']],
  ['在り方', ['誠実', '正直', '責任', '謙虚', '勇気', '公正', '忍耐', '規律', '一貫性', '寛容']],
  ['成長・挑戦', ['成長', '学び', '好奇心', '挑戦', '冒険', '創造性', '卓越', '達成', '影響力', 'リーダーシップ']],
  ['自由・自分らしさ', ['自由', '自立', '自分らしさ', '遊び心', 'ユーモア', '美しさ', '情熱', '楽しさ', '自己表現', '感性']],
  ['安心・健やかさ', ['健康', '安定', '安心', '調和', 'バランス', '心の平穏', '経済的自由', 'シンプル', '自然', 'ゆとり']],
  ['意味・社会', ['精神性・信仰', '社会正義', '環境', '伝統', '知恵', '誇り', '承認', '専門性', '奉仕', '平和']],
]
const ALL_VALUES = VALUE_GROUPS.flatMap(g => g[1])

// 価値観を選ぶ入力欄（自由に書く＋候補から選ぶ）
function TagPicker({ value, onChange }) {
  const [t, setT] = useState('')
  const [open, setOpen] = useState(false)
  const add = x => { const xs = String(x).split(/[,、，]/).map(y => y.trim()).filter(y => y && !value.includes(y)); if (xs.length) onChange([...value, ...xs]); setT('') }
  return html`<div class="tagpick">
    ${value.length > 0 && html`<div class="tags">${value.map(x => html`<span class="val">${x}<button type="button" onClick=${() => onChange(value.filter(y => y !== x))} aria-label=${x + 'を外す'}>✕</button></span>`)}</div>`}
    <div class="quick"><input value=${t} placeholder="言葉を入れて Enter（例：誠実、挑戦）" onInput=${e => setT(e.target.value)} onKeyDown=${e => { if (isEnter(e)) { e.preventDefault(); add(t) } }} />
      <button type="button" class="btn soft" onClick=${() => add(t)} disabled=${!t.trim()}>追加</button></div>
    <button type="button" class="link" onClick=${() => setOpen(!open)}>${open ? '候補を閉じる' : '候補から選ぶ'}</button>
    ${open && html`<div class="chips vw-sug">${ALL_VALUES.filter(x => !value.includes(x)).map(x => html`<button type="button" class="chip" onClick=${() => add(x)}>${x}</button>`)}</div>`}
  </div>`
}
const tagField = (key, label) => ({ key, label, type: 'custom', full: true, render: (v, set) => html`<${TagPicker} value=${v || []} onChange=${set} />` })
const ValTags = ({ list }) => (!(list || []).length ? null : html`<div class="tags">${list.map(v => html`<span class="val sm">${v}</span>`)}</div>`)
const Cloud = ({ items }) => html`<div class="tags">${items.map(([k, n]) => html`<span class="tag-cloud" style=${{ fontSize: `${13 + Math.min(6, (n - 1) * 2)}px` }}>${k}${n > 1 && html`<small>×${n}</small>`}</span>`)}</div>`
// 一行の小見出し＋その場で書ける欄
const Field = ({ label, children }) => html`<div class="vw-f"><small>${label}</small>${children}</div>`

/* ---------------- ① あこがれの人物 ---------------- */
const WHO = [['near', '身近な人'], ['famous', '歴史上の人物・著名人'], ['fiction', '物語・作品の人物']]
const WHO_L = Object.fromEntries(WHO)

function Models({ s }) {
  const [edit, setEdit] = useState(null)
  const list = rowsOf(s, 'model')
  const vals = tally(list.flatMap(r => r.data?.values || []))
  const blank = () => setEdit({ who: 'near', values: [] })
  const open = r => setEdit({ title: r.title, body: r.body, who: r.data?.who || 'near', wwtd: r.data?.wwtd || '', values: r.data?.values || [], _r: r })
  return html`
    <div class="toolbar"><span class="muted small">惹かれる理由は、なるべく具体的な行動・言葉・エピソードで</span><span style="flex:1"></span>
      <button class="btn" onClick=${blank}><${Icon} name="plus" size="15" /> 人物を追加</button></div>
    ${!list.length ? html`<${Empty} icon="🌟" title="あこがれの人物を書き出す" text="祖父母・恩師・上司・友人、歴史上の人物、物語の主人公。その人のどこに惹かれるかを書くと、自分の価値観の手がかりになります。" action=${html`<button class="btn" onClick=${blank}>最初の1人を書く</button>`} />` : html`
    <div class="vw-cards">${list.map(r => html`<div class="card vw-card" onClick=${() => open(r)}>
      <div class="vw-card-h"><b>${r.title || '（名前なし）'}</b><${Pill}>${WHO_L[r.data?.who] || '身近な人'}<//></div>
      ${r.body && html`<p>${r.body}</p>`}
      ${r.data?.wwtd && html`<p class="small"><span class="muted">この人ならどうする：</span>${r.data.wwtd}</p>`}
      <${ValTags} list=${r.data?.values} />
    </div>`)}</div>`}
    ${vals.length > 0 && html`<${Card} title="あこがれから見えた価値観" sub="何人もに共通するものほど、あなたにとって大事な可能性が高い。②の候補に★で出ます"><${Cloud} items=${vals} /><//>`}
    ${edit && html`<${FormModal} wide title=${edit._r ? 'あこがれの人物を編集' : 'あこがれの人物を追加'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[
        { key: 'title', label: '名前', placeholder: '例：祖父、恩師の〇〇先生、坂本龍馬' },
        { key: 'who', label: 'どんな人', type: 'select', options: WHO },
        { key: 'body', label: 'どこに惹かれるか（行動・言葉・エピソード）', type: 'textarea', full: true, placeholder: '例：どんなに忙しくても家族との夕食を守っていた。誰にでも同じ態度で接する' },
        { key: 'wwtd', label: 'その人なら、いまの自分の状況でどうする？', type: 'textarea', full: true, rows: 2 },
        tagField('values', 'そこから見える、自分が大切にしたい価値観'),
      ]}
      onSave=${f => { const row = { title: f.title.trim(), body: f.body, data: { ...(edit._r?.data || {}), who: f.who, wwtd: f.wwtd, values: f.values || [] } }; edit._r ? api.update(T, edit._r.id, row) : addRow('model', row) }}
      onDelete=${edit._r ? () => api.remove(T, edit._r.id) : null} />`}`
}

/* ---------------- ② 価値観の洗い出し ---------------- */
// あこがれの人物・インタビューで出てきた価値観（②の候補に★をつける）
function valueHints(s) {
  const m = new Map()
  const add = (v, src) => { v = String(v).trim(); if (!v) return; if (!m.has(v)) m.set(v, new Set()); m.get(v).add(src) }
  for (const r of rowsOf(s, 'model')) for (const v of r.data?.values || []) add(v, 'あこがれの人物')
  for (const r of rowsOf(s, 'interview')) for (const v of r.data?.values || []) add(v, 'インタビュー')
  return m
}

function Values({ s }) {
  const d = sheetData(s, 'values')
  const picked = d.picked || [], kept = d.kept || [], notes = d.notes || {}
  const [stage, setStage] = useLocal('vision.vwStage', 'pick')
  const [custom, setCustom] = useState('')
  const hints = valueHints(s)
  const save = p => saveSheet(s, 'values', p)
  const togglePick = v => save(c => { const pk = c.picked || []; return pk.includes(v) ? { picked: pk.filter(x => x !== v), kept: (c.kept || []).filter(x => x !== v) } : { picked: [...pk, v] } })
  const toggleKeep = v => save(c => {
    const kp = c.kept || []
    if (kp.includes(v)) return { kept: kp.filter(x => x !== v) }
    if (kp.length >= 10) { toast('残せるのは10個までです。どれかを外してから選んでください'); return null }
    return { kept: [...kp, v] }
  })
  const move = (i, dir) => save(c => { const kp = [...(c.kept || [])], j = i + dir; if (j < 0 || j >= kp.length) return null; [kp[i], kp[j]] = [kp[j], kp[i]]; return { kept: kp } })
  const note = (v, p) => save(c => ({ notes: { ...(c.notes || {}), [v]: { ...(c.notes?.[v] || {}), ...p } } }))
  const addCustom = () => {
    const v = custom.trim(); if (!v) return
    setCustom('')
    save(c => ({ custom: [...new Set([...(c.custom || []), v])], picked: (c.picked || []).includes(v) ? c.picked : [...(c.picked || []), v] }))
  }
  const extra = [...new Set([...(d.custom || []), ...hints.keys()])].filter(v => !ALL_VALUES.includes(v))
  const chip = (v, on, onClick) => html`<button class=${cls('chip vw-chip', on && 'on')} onClick=${() => onClick(v)} aria-pressed=${on}
    title=${hints.has(v) ? `${[...hints.get(v)].join('・')}で出てきた言葉` : undefined}>${hints.has(v) && html`<i class="vw-star">★</i>`}${v}</button>`
  const top = kept.slice(0, 5)
  const rated = top.map((v, i) => ({ v, i, live: notes[v]?.live })).filter(x => x.live).sort((a, b) => a.live - b.live || a.i - b.i)
  const cur = s.profile.core_values || []
  const same = top.length === cur.length && top.every((v, i) => cur[i] === v)
  const reflect = () => {
    if (!top.length) return
    if (confirm(`「ビジョン・価値観」の「大切にしている価値観」を、次の${top.length}つにしますか？\n\n${top.join('・')}\n\n（いま：${cur.join('・') || 'なし'}）`)) { api.saveProfile({ core_values: top }); toast('「大切にしている価値観」に反映しました') }
  }
  return html`
    <div class="toolbar"><${Tabs} tabs=${[['pick', `1. 選ぶ（${picked.length}）`], ['narrow', `2. 10個に絞る（${kept.length}/10）`], ['rank', '3. 順位をつける']]} value=${stage} onChange=${setStage} /></div>
    ${stage === 'pick' && html`
      <${Card} title="心に響く価値観を、すべて選ぶ" sub="考えすぎず直感で。15〜20個くらいが目安。★はあこがれの人物・インタビューで出てきた言葉" right=${html`<b>${picked.length}<small class="muted">個</small></b>`}>
        ${extra.length > 0 && html`<div class="vw-vg"><small>あなたの言葉</small><div class="chips">${extra.map(v => chip(v, picked.includes(v), togglePick))}</div></div>`}
        ${VALUE_GROUPS.map(([g, vs]) => html`<div class="vw-vg"><small>${g}</small><div class="chips">${vs.map(v => chip(v, picked.includes(v), togglePick))}</div></div>`)}
        <div class="quick" style="margin-top:6px"><input value=${custom} placeholder="候補にない言葉を足す（例：ご縁、粋、まっすぐ）" onInput=${e => setCustom(e.target.value)} onKeyDown=${e => isEnter(e) && addCustom()} /><button class="btn soft" onClick=${addCustom} disabled=${!custom.trim()}>追加</button></div>
      <//>
      <div class="vw-sub-nav"><button class="btn" disabled=${!picked.length} onClick=${() => setStage('narrow')}>次へ：10個に絞る →</button></div>`}
    ${stage === 'narrow' && html`
      <${Card} title="10個に絞る" sub="選んだ中から「これがなくなったら自分ではなくなる」と思うものを10個まで残す" right=${html`<b>${kept.length}<small class="muted"> / 10</small></b>`}>
        ${!picked.length ? html`<p class="muted">まず「1. 選ぶ」で候補を選んでください。</p>` : html`<div class="chips">${picked.map(v => chip(v, kept.includes(v), toggleKeep))}</div>`}
      <//>
      <div class="vw-sub-nav"><button class="btn ghost" onClick=${() => setStage('pick')}>← 選び直す</button><button class="btn" disabled=${!kept.length} onClick=${() => setStage('rank')}>次へ：順位をつける →</button></div>`}
    ${stage === 'rank' && (!kept.length ? html`<${Empty} icon="🪜" text="「2. 10個に絞る」で残した価値観に、ここで順位をつけます。" action=${html`<button class="btn soft" onClick=${() => setStage('narrow')}>10個に絞る</button>`} />` : html`
      <div class="grid g-2-1">
        <${Card} title="順位をつける" sub="2つを比べて「どちらか一方しか守れないとしたら？」と自問しながら並べ替える。上位5つがコア・バリュー">
          <ol class="vw-rank">${kept.map((v, i) => html`<li class=${cls(i < 5 && 'top')}>
            <span class="vw-rk">${i + 1}</span>
            <div class="vw-rb"><b>${v}</b>
              ${i < 5 && html`<${InlineText} value=${notes[v]?.meaning} onSave=${x => note(v, { meaning: x })} placeholder="自分にとっての意味・どんな行動に表れるか（クリックして書く）" />`}</div>
            ${i < 5 ? html`<div class="vw-live"><small class="muted">いま実践できている？</small><${Stars} value=${notes[v]?.live || 0} onChange=${x => note(v, { live: x })} /></div>` : html`<span></span>`}
            <div class="vw-mv"><button class="icon-btn" disabled=${i === 0} onClick=${() => move(i, -1)} aria-label=${v + 'を上へ'}>▲</button><button class="icon-btn" disabled=${i === kept.length - 1} onClick=${() => move(i, 1)} aria-label=${v + 'を下へ'}>▼</button></div>
          </li>`)}</ol>
        <//>
        <div class="stack">
          <${Card} title="大切さと実践のギャップ" sub="大切なのに実践できていない価値観は、⑥役割と目標で行動に落とす">
            ${!rated.length ? html`<p class="muted small">上位5つに「いま実践できている？」の星をつけると、ここに実践できていない順で並びます。</p>` : html`
            <ul class="vw-gap">${rated.map(x => html`<li><span>${x.i + 1}. ${x.v}</span><${Meter} value=${x.live} max=${5} thin color=${x.live <= 2 ? 'var(--serious)' : 'var(--s3)'} /><b>${x.live}/5</b></li>`)}</ul>`}
          <//>
          <${Card} title="ビジョン・価値観に反映">
            <p class="small">上位5つ：<b>${top.join('・')}</b></p>
            <p class="small muted" style="margin:4px 0 10px">いまの「大切にしている価値観」：${cur.join('・') || 'なし'}</p>
            <button class="btn soft" disabled=${same} onClick=${reflect}>${same ? '反映済み' : '上位5つを反映する'}</button>
          <//>
        </div>
      </div>`)}`
}

/* ---------------- ③ インタビュー ---------------- */
const IQ = [
  ['strength', 'わたしの強み・いいところは、どこだと思う？', '強み'],
  ['alive', 'わたしがいちばん生き生きしているのは、どんなとき？', '生き生きしているとき'],
  ['value', 'わたしが大切にしていそうなことは何？（言葉や行動から）', '大切にしていそうなこと'],
  ['thanks', 'わたしと関わって、うれしかったこと・助かったことは？', 'うれしかったこと'],
  ['grow', 'もっとこうすればいいのに、と思うところは？', 'もっとこうすれば'],
  ['future', '10年後のわたしは、どんなことをしていそう？', '10年後'],
]
const REL = [['self', '自分自身'], ['family', '家族'], ['friend', '友人'], ['work', '職場'], ['other', 'その他']]
const REL_L = Object.fromEntries(REL)
const INVITE = 'いま、自分の価値観を見つめ直すワークをしていて、身近な人に聞いて回っています。思いついたままで大丈夫なので、教えてもらえるとうれしいです。'

function Interviews({ s }) {
  const [edit, setEdit] = useState(null)
  const [view, setView] = useLocal('vision.vwIv', 'person')
  const order = r => (r.data?.rel === 'self' ? 0 : 1)
  const list = [...rowsOf(s, 'interview')].sort((a, b) => order(a) - order(b) || String(b.data?.date || '').localeCompare(String(a.data?.date || '')))
  const blank = (rel = 'friend') => setEdit({ rel, date: todayKey(), values: [], title: rel === 'self' ? '自分' : '' })
  const open = r => setEdit({ title: r.title, rel: r.data?.rel || 'friend', date: r.data?.date || '', insight: r.data?.insight || '', values: r.data?.values || [], ...Object.fromEntries(IQ.map(([k]) => ['a_' + k, r.data?.answers?.[k] || ''])), _r: r })
  const copy = () => {
    const text = `${INVITE}\n\n${IQ.map(([, q], i) => `${i + 1}. ${q}`).join('\n')}`
    if (!navigator.clipboard) return toast('この環境ではコピーできません', 'error')
    navigator.clipboard.writeText(text).then(() => toast('質問をコピーしました。LINE やメールに貼り付けて送れます'), () => toast('コピーできませんでした', 'error'))
  }
  const vals = tally(list.flatMap(r => r.data?.values || []))
  return html`
    <div class="grid g-2-1">
      <${Card} title="聞く質問" sub="対面でも、メッセージでも" right=${html`<button class="btn small soft" onClick=${copy}>質問をコピー</button>`}>
        <ol class="vw-qs">${IQ.map(([, q]) => html`<li>${q}</li>`)}</ol>
      <//>
      <${Card} title="聞き方のコツ">
        <ul class="vw-tips">
          <li>立場のちがう3人以上に（家族・友人・職場）</li>
          <li>反論や言い訳をせず、最後まで聴いて書き留める（第5の習慣「まず理解に徹する」の練習にも）</li>
          <li>自分でも同じ質問に答え、人から見た自分とくらべる</li>
          <li>意外だった言葉こそ、自分では気づいていない強みや価値観のヒント</li>
        </ul>
      <//>
    </div>
    <div class="toolbar"><${Tabs} small tabs=${[['person', '人ごと'], ['q', '質問ごとに並べる']]} value=${view} onChange=${setView} /><span style="flex:1"></span>
      ${!list.some(r => r.data?.rel === 'self') && html`<button class="btn ghost" onClick=${() => blank('self')}>自分で答える</button>`}
      <button class="btn" onClick=${() => blank()}><${Icon} name="plus" size="15" /> 聞いた答えを記録</button></div>
    ${!list.length ? html`<${Empty} icon="🎤" title="身近な人に聞いてみる" text="「質問をコピー」で LINE やメールに貼り付けて送れます。もらった答えをここに記録すると、質問ごとに並べてくらべられます。" />`
    : view === 'person' ? html`
      <div class="vw-cards">${list.map(r => html`<div class=${cls('card vw-card', r.data?.rel === 'self' && 'self')} onClick=${() => open(r)}>
        <div class="vw-card-h"><b>${r.title || '（名前なし）'}</b><${Pill}>${REL_L[r.data?.rel] || 'その他'}<//>${r.data?.date && html`<small class="muted">${fmtDate(r.data.date)}</small>`}</div>
        ${IQ.filter(([k]) => r.data?.answers?.[k]).slice(0, 3).map(([k, , short]) => html`<div class="vw-qa"><small class="muted">${short}</small><p>${r.data.answers[k]}</p></div>`)}
        ${r.data?.insight && html`<p class="small vw-insight">💡 ${r.data.insight}</p>`}
        <${ValTags} list=${r.data?.values} />
      </div>`)}</div>`
    : html`<div class="stack">${IQ.map(([k, q]) => { const as = list.filter(r => r.data?.answers?.[k]); return html`<${Card} title=${q}>
        ${!as.length ? html`<p class="muted small">まだ答えがありません</p>` : html`<ul class="vw-ans">${as.map(r => html`<li class=${cls(r.data?.rel === 'self' && 'self')}><b>${r.title}${r.data?.rel === 'self' ? '（自分の答え）' : ''}</b><p>${r.data.answers[k]}</p></li>`)}</ul>`}
      <//>` })}</div>`}
    ${vals.length > 0 && html`<${Card} title="答えから見えた価値観" sub="②の候補に★で出ます"><${Cloud} items=${vals} /><//>`}
    ${edit && html`<${FormModal} wide title=${edit._r ? 'インタビューを編集' : '聞いた答えを記録'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[
        { key: 'title', label: '話を聞いた相手', placeholder: '例：妻、学生時代の友人Aさん、上司のBさん' },
        { key: 'rel', label: '関係', type: 'select', options: REL },
        { key: 'date', label: '聞いた日', type: 'date' },
        ...IQ.map(([k, q]) => ({ key: 'a_' + k, label: q, type: 'textarea', full: true, rows: 2 })),
        { key: 'insight', label: '聞いて気づいたこと・意外だったこと', type: 'textarea', full: true, rows: 2 },
        tagField('values', '答えから見えた価値観'),
      ]}
      onSave=${f => {
        const row = { title: f.title.trim() || (f.rel === 'self' ? '自分' : ''), body: '', data: { ...(edit._r?.data || {}), rel: f.rel, date: f.date, insight: f.insight, values: f.values || [], answers: Object.fromEntries(IQ.map(([k]) => [k, f['a_' + k] || ''])) } }
        edit._r ? api.update(T, edit._r.id, row) : addRow('interview', row)
      }}
      onDelete=${edit._r ? () => api.remove(T, edit._r.id) : null} />`}`
}

/* ---------------- ④ 影響の輪と関心の輪（第1の習慣） ---------------- */
function Circle({ s }) {
  const list = rowsOf(s, 'circle')
  const inf = list.filter(r => r.data?.ring === 'influence'), con = list.filter(r => r.data?.ring !== 'influence')
  const ratio = list.length ? inf.length / list.length : 0
  const rIn = Math.round(34 + 48 * ratio)
  const add = ring => title => addRow('circle', { title, data: { ring } })
  const flip = r => patchData(r.id, d => ({ ring: d.ring === 'influence' ? 'concern' : 'influence' }))
  const item = (r, toLabel) => html`<li>
    <div class="vw-it"><span>${r.title}</span>
      <button class="icon-btn sm" title=${toLabel} aria-label=${`${r.title}を${toLabel}`} onClick=${() => flip(r)}>⇄</button>
      <button class="icon-btn sm" aria-label=${r.title + 'を削除'} onClick=${() => removeRow(r)}>✕</button></div>
    ${r.data?.ring === 'influence' && html`<${InlineText} multiline=${false} class="small" value=${r.data?.action} onSave=${x => patchData(r.id, { action: x })} placeholder="次の一歩（クリックして書く）" />`}
  </li>`
  return html`<div class="vw-circ">
    <${Card} title="2つの輪" sub="内側の輪の大きさ＝書き出したことのうち、影響の輪にあるものの割合">
      <svg class="vw-circle" viewBox="0 0 240 240" role="img" aria-label=${`関心の輪 ${con.length}件、影響の輪 ${inf.length}件`}>
        <circle cx="120" cy="120" r="114" class="vw-c-out" />
        <circle cx="120" cy="120" r=${rIn} class="vw-c-in" />
        <text x="120" y="26" class="vw-c-l">関心の輪 ${con.length}</text>
        <text x="120" y="114" class="vw-c-l in">影響の輪</text>
        <text x="120" y="140" class="vw-c-n">${inf.length}</text>
      </svg>
      <p class="hint">関心の輪の言葉は「〜さえあれば」「〜だったら」。影響の輪の言葉は「〜しよう」「〜になろう」。変えられないことにも、自分の反応は選べます。関心の輪のものも、関わり方を変えられるなら ⇄ で影響の輪へ。</p>
    <//>
      <${Card} class="vw-ring in" title="影響の輪" sub="自分が影響を与えられること（自分の行動・言葉・態度・学び・習慣）" right=${html`<b>${inf.length}</b>`}>
        ${inf.length > 0 && html`<ul class="vw-items">${inf.map(r => item(r, '関心の輪へ移す'))}</ul>`}
        <${QuickAdd} placeholder="例：毎朝30分の勉強" onAdd=${add('influence')} />
      <//>
      <${Card} class="vw-ring" title="関心の輪" sub="気になるが、直接は変えられないこと（景気・他人の性格・過去・会社の方針など）" right=${html`<b>${con.length}</b>`}>
        ${con.length > 0 && html`<ul class="vw-items">${con.map(r => item(r, '影響の輪へ移す'))}</ul>`}
        <${QuickAdd} placeholder="例：景気の先行き" onAdd=${add('concern')} />
      <//>
  </div>`
}

/* ---------------- ⑤ 終わりを思い描く（第2の習慣） ---------------- */
const SPEAKERS = [['family', '家族・親族'], ['friend', '友人'], ['work', '仕事の仲間'], ['community', '地域・社会の人']]
const SCENES = [['funeral', '自分の葬儀（弔辞）'], ['b80', '80歳の誕生日会']]
const SCENE_TXT = {
  funeral: 'ずっと先のある日、あなたの葬儀に大切な人たちが集まっています。家族・友人・仕事の仲間・地域の人の4人が、順にあなたについて話します。あなたは、どんな人だったと言ってほしいですか。',
  b80: '80歳の誕生日。大切な人たちが集まり、家族・友人・仕事の仲間・地域の人の4人がお祝いのスピーチをします。これまでのあなたについて、どんな言葉を聞きたいですか。',
}

function End({ s }) {
  const d = sheetData(s, 'eulogy')
  const [scene, setScene] = useLocal('vision.vwScene', 'funeral')
  const sc = d[scene] || {}
  const save = (k, v) => saveSheet(s, 'eulogy', c => ({ [scene]: { ...(c[scene] || {}), [k]: v } }))
  const old = s.profile.settings?.visionQ?.funeral
  return html`
    <div class="toolbar"><${Tabs} small tabs=${SCENES} value=${scene} onChange=${setScene} /><span class="muted small">書きやすいほうで。両方書いてもよい</span></div>
    <div class="card vw-scene"><p>${SCENE_TXT[scene]}</p></div>
    <div class="grid g-2">${SPEAKERS.map(([k, l]) => html`<${Card} title=${`${l}のスピーチ`}>
      <${InlineText} value=${sc[k]} onSave=${v => save(k, v)} placeholder="どんな人だったか（人格）、何をしてくれたか（貢献）、何を成し遂げたか（クリックして書く）" />
    <//>`)}</div>
    <div class="grid g-2">
      <${Card} title="ひとことで表すと" sub="墓碑銘・人生の見出し">
        <${InlineText} class="big" multiline=${false} value=${d.epitaph} onSave=${v => saveSheet(s, 'eulogy', { epitaph: v })} placeholder="例：人の挑戦を、いちばん近くで応援した人" />
      <//>
      <${Card} title="いまの自分とのちがい" sub="スピーチの内容と、いまの毎日をくらべて気づいたこと">
        <${InlineText} value=${d.gap} onSave=${v => saveSheet(s, 'eulogy', { gap: v })} placeholder="例：家族の言葉は書けたのに、いまは平日ほとんど話せていない" />
      <//>
    </div>
    ${old && html`<p class="hint">「ビジョン・価値観」の自分への問いで書いた答え：${old}</p>`}`
}

/* ---------------- ⑥ 役割と目標（第2・第3の習慣）＋刃を研ぐ（第7の習慣） ---------------- */
const ROLE_SUG = ['パートナー', '親', '子ども（親との関係）', '仕事での役割', 'チーム・部下との関係', '友人', '地域・社会', '自分自身（刃を研ぐ）']
const SAW = [['body', '肉体', '運動・栄養・休養'], ['mind', '知性', '読書・学び・書くこと'], ['spirit', '精神', '内省・価値観の確認・自然にふれる'], ['social', '社会・情緒', '人との関わり・奉仕・共感']]
const roleArea = t => (/パートナー|親|子|夫|妻|家族/.test(t) ? 'family' : /仕事|チーム|部下|上司|職/.test(t) ? 'work' : /友|地域|社会/.test(t) ? 'people' : /自分|刃/.test(t) ? 'growth' : 'purpose')

function Roles({ s }) {
  const list = rowsOf(s, 'role')
  const saw = sheetData(s, 'sharpen')
  const names = new Set(list.map(r => r.title))
  const add = title => addRow('role', { title, data: {} })
  const toGoal = async r => {
    const g = (r.data?.goal || '').trim(); if (!g) return
    const goal = await api.add('ld_goals', { title: g, horizon: 'q', area: roleArea(r.title), progress: 0, status: 'active', why: `役割「${r.title}」${r.data?.ideal ? '：' + r.data.ideal : ''}`, next_action: '', target_date: null })
    if (S.ld_goals.some(x => x.id === goal.id)) { patchData(r.id, { goal_id: goal.id }); toast('「目標」の今期（3ヶ月）に追加しました') }
  }
  return html`
    <div class="toolbar"><div class="chips">${ROLE_SUG.filter(x => !names.has(x)).map(x => html`<button class="chip" onClick=${() => add(x)}>＋ ${x}</button>`)}</div></div>
    <${QuickAdd} placeholder="役割を自分の言葉で足す（例：〇〇会の世話役、親の介護者）" onAdd=${add} />
    ${list.length > 7 && html`<p class="hint">役割が${list.length}個あります。7つまでが目安です。まとめられるものはまとめると、1週間の中で見渡しやすくなります。</p>`}
    ${!list.length ? html`<${Empty} icon="🎭" title="人生の役割を書き出す" text="上の候補を押すか、自分の言葉で足してください。役割ごとに「どうありたいか」と「今期の大切な目標」を書きます。" />` : html`
    <div class="vw-roles">${list.map(r => {
      const g = r.data?.goal_id && s.ld_goals.find(x => x.id === r.data.goal_id)
      return html`<div class="card vw-role">
        <div class="vw-card-h"><${InlineText} class="vw-role-t" multiline=${false} value=${r.title} onSave=${v => v.trim() && api.update(T, r.id, { title: v.trim() })} placeholder="役割の名前" />
          <button class="icon-btn sm" aria-label=${r.title + 'を削除'} onClick=${() => removeRow(r)}>✕</button></div>
        <${Field} label="どうありたいか（理想の姿）"><${InlineText} value=${r.data?.ideal} onSave=${v => patchData(r.id, { ideal: v })} placeholder="例：子どもが何でも話せる、いちばんの味方でいる" /><//>
        <${Field} label="今期の大切な目標（第2領域）"><${InlineText} multiline=${false} value=${r.data?.goal} onSave=${v => patchData(r.id, { goal: v })} placeholder="例：毎週土曜の朝は子どもと公園に行く" /><//>
        ${g ? html`<button class="link vw-goal-l" onClick=${() => go('vision', 'goals')}>🎯 目標に登録済み（進捗 ${g.progress}%）→</button>`
          : r.data?.goal?.trim() && html`<div><button class="btn small soft" onClick=${() => toGoal(r)}>「目標」に追加</button></div>`}
      </div>`
    })}</div>`}
    <${Card} title="刃を研ぐ（第7の習慣）" sub="すべての役割を支える自分自身を、4つの側面からバランスよく磨き続ける">
      <div class="vw-saw">${SAW.map(([k, l, ex]) => html`<${Field} label=${html`${l}<span class="muted">（${ex}）</span>`}>
        <${InlineText} value=${saw[k]} onSave=${v => saveSheet(s, 'sharpen', { [k]: v })} placeholder="続けたいこと（クリックして書く）" /><//>`)}</div>
    <//>`
}

/* ---------------- ⑦ 時間管理のマトリクス（第3の習慣） ---------------- */
const QUADS = [
  { q: 1, name: '第1領域', label: '緊急かつ重要', ex: '危機・締め切り直前の仕事・病気やトラブルへの対応', c: 'var(--s8)' },
  { q: 2, name: '第2領域', label: '緊急ではないが重要', ex: '準備・計画・人間関係づくり・学び・運動・本当の休養', c: 'var(--s3)' },
  { q: 3, name: '第3領域', label: '緊急だが重要ではない', ex: '多くのメール・電話・会議・急な頼まれごと', c: 'var(--s4)' },
  { q: 4, name: '第4領域', label: '緊急でも重要でもない', ex: '暇つぶし・惰性の SNS や動画', c: 'var(--muted)' },
]

function Pct({ value, onSave, label }) {
  const [v, setV] = useState(value ?? 0)
  useEffect(() => setV(value ?? 0), [value])
  return html`<div class="range vw-pct"><input type="range" min="0" max="100" step="5" value=${v} aria-label=${label} onInput=${e => setV(Number(e.target.value))} onChange=${e => onSave(Number(e.target.value))} /><b>${v}%</b></div>`
}

function Matrix({ s }) {
  const items = rowsOf(s, 'matrix')
  const sh = sheetData(s, 'share')
  const add = q => title => addRow('matrix', { title, data: { q } })
  const setShare = (which, q, v) => saveSheet(s, 'share', c => ({ [which]: { ...(c[which] || {}), [q]: v } }))
  const total = which => QUADS.reduce((a, x) => a + (Number(sh[which]?.[x.q]) || 0), 0)
  const quad = x => {
    const xs = items.filter(r => (Number(r.data?.q) || 2) === x.q)
    return html`<div class=${cls('vw-quad', x.q === 2 && 'q2')} style=${{ '--c': x.c }}>
      <div class="vw-quad-h"><b>${x.name}</b><span>${x.label}</span><small class="muted">${xs.length}</small></div>
      <small class="muted">${x.ex}</small>
      ${xs.length > 0 && html`<ul class="vw-items">${xs.map(r => html`<li><div class="vw-it"><span>${r.title}</span>
        <select class="vw-mv-sel" aria-label=${r.title + 'の領域'} onChange=${e => patchData(r.id, { q: Number(e.target.value) })}>${QUADS.map(y => html`<option value=${y.q} selected=${y.q === x.q}>${y.name}</option>`)}</select>
        <button class="icon-btn sm" aria-label=${r.title + 'を削除'} onClick=${() => removeRow(r)}>✕</button></div></li>`)}</ul>`}
      <${QuickAdd} placeholder="活動を足す" onAdd=${add(x.q)} />
    </div>`
  }
  const bar = which => { const t = Math.max(100, total(which)); return html`<div class="vw-stack">${QUADS.map(x => { const v = Number(sh[which]?.[x.q]) || 0; return v ? html`<i style=${{ width: `${(v / t) * 100}%`, background: x.c }} title=${`${x.name} ${v}%`}>${v >= 10 ? x.q : ''}</i>` : null })}</div>` }
  return html`
    <p class="muted small">ふだんの1週間の活動を書き出して、4つの領域に入れます（あとから領域を変えられます）。</p>
    <div class="vw-mx">
      <span></span><b class="vw-mx-ax">緊急</b><b class="vw-mx-ax">緊急ではない</b>
      <b class="vw-mx-ax v">重要</b>${quad(QUADS[0])}${quad(QUADS[1])}
      <b class="vw-mx-ax v">重要ではない</b>${quad(QUADS[2])}${quad(QUADS[3])}
    </div>
    <${Card} title="時間の使い方：いま と 理想" sub="1週間を100%として、4つの領域にどれくらい使っているか（感覚でよい）">
      <div class="vw-share">
        <div class="vw-share-r head"><span></span><b>いま</b><b>理想</b></div>
        ${QUADS.map(x => html`<div class="vw-share-r" style=${{ '--c': x.c }}><span><i></i>${x.name}<small class="muted">${x.label}</small></span>
          <${Pct} value=${sh.now?.[x.q]} label=${`${x.name}のいまの割合`} onSave=${v => setShare('now', x.q, v)} />
          <${Pct} value=${sh.ideal?.[x.q]} label=${`${x.name}の理想の割合`} onSave=${v => setShare('ideal', x.q, v)} /></div>`)}
        <div class="vw-share-r tot"><span>合計</span>${['now', 'ideal'].map(w => html`<b class=${total(w) && total(w) !== 100 ? 'warn' : ''}>${total(w)}%${total(w) && total(w) !== 100 ? '（100%に）' : ''}</b>`)}</div>
      </div>
      ${(total('now') > 0 || total('ideal') > 0) && html`<div class="vw-bars"><small>いま</small>${bar('now')}<small>理想</small>${bar('ideal')}</div>`}
      <${Field} label="第2領域を増やすために、やめること・減らすこと（第3・第4領域から）">
        <${InlineText} value=${sh.note} onSave=${v => saveSheet(s, 'share', { note: v })} placeholder="例：寝る前の動画をやめて、その30分を読書に" /><//>
    <//>`
}

/* ---------------- ⑧ ミッション・ステートメント（まとめ） ---------------- */
const MQ = [
  ['be', 'どんな人でありたいか（人格・在り方）', '例：誠実で、人の挑戦を面白がれる人'],
  ['do', '何をしたいか・何を残したいか（貢献・業績）', '例：自分の経験と知恵で、関わる人の挑戦を後押しする'],
  ['base', '迷ったときに立ち返る原則（拠り所）', '例：10年後の自分が誇れるほう'],
]
const Mat = ({ title, step, has, goStep, children, empty = 'まだ書いていません' }) => html`<div class="vw-mat">
  <div class="vw-mat-h"><b>${title}</b><button class="link" onClick=${() => goStep(step)}>${has ? '見る' : '書く'} →</button></div>
  ${has ? html`<div class="vw-mat-b">${children}</div>` : html`<p class="muted small">${empty}</p>`}
</div>`

function Mission({ s, goStep }) {
  const m = sheet(s, 'mission'), md = m?.data || {}
  const stmt = m?.body || ''
  const vd = sheetData(s, 'values'), top = (vd.kept || []).slice(0, 5)
  const models = rowsOf(s, 'model'), ivs = rowsOf(s, 'interview'), roles = rowsOf(s, 'role')
  const eu = sheetData(s, 'eulogy')
  const speeches = SPEAKERS.flatMap(([k, l]) => ['funeral', 'b80'].map(x => eu[x]?.[k]).filter(v => String(v || '').trim()).map(t => [l, t]))
  const inf = rowsOf(s, 'circle').filter(r => r.data?.ring === 'influence')
  const q2 = rowsOf(s, 'matrix').filter(r => Number(r.data?.q) === 2)
  const versions = [...rowsOf(s, 'mission_v')].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
  const saveM = (patch, extra) => saveSheet(s, 'mission', patch, extra)
  const build = () => {
    const lines = [`私は、${top.length ? top.join('・') + 'を大切にし、' : ''}${strip(md.be) || '〇〇な人'}であり続ける。`]
    if (strip(md.do)) lines.push(`${strip(md.do)}。`)
    for (const r of roles) if (strip(r.data?.ideal)) lines.push(`${r.title.replace(/（[^）]*）|\([^)]*\)/g, '').trim()}として、${strip(r.data.ideal)}。`)
    if (strip(md.base)) lines.push(`迷ったときは「${strip(md.base)}」を拠り所にする。`)
    return lines.join('\n')
  }
  const draft = () => { if (stmt.trim() && !confirm('いまの文を、型からつくった下書きで置き換えますか？\n（いまの文を残したいときは、先に「この版を残す」を押してください）')) return; saveM({}, { body: build() }) }
  const keep = () => { if (!stmt.trim()) return; addRow('mission_v', { title: todayKey(), body: stmt }); toast('この版を残しました') }
  const restore = v => { if (confirm('この版を、いまの文として書き戻しますか？')) saveM({}, { body: v.body }) }
  const reflect = () => {
    if (!stmt.trim()) return
    if (confirm(`「ビジョン・価値観」のミッションを、この文にしますか？\n\n${stmt}${s.profile.mission ? `\n\n（いま：${s.profile.mission}）` : ''}`)) { api.saveProfile({ mission: stmt }); toast('「ミッション」に反映しました') }
  }
  const reflected = !!stmt.trim() && s.profile.mission === stmt
  return html`<div class="grid g-1-2">
    <${Card} title="ここまでのワークから" sub="材料を眺めて、何度も出てくる言葉・心が動く言葉を拾う">
      <${Mat} title="② 大切にしたい価値観（上位5つ）" step="values" goStep=${goStep} has=${top.length > 0} empty="まだ順位をつけていません">
        <ol class="vw-mat-ol">${top.map(v => html`<li><b>${v}</b>${vd.notes?.[v]?.meaning && html`<span class="muted">：${vd.notes[v].meaning}</span>`}</li>`)}</ol>
      <//>
      <${Mat} title="① あこがれの人物" step="model" goStep=${goStep} has=${models.length > 0}>
        ${models.map(r => html`<div><b>${r.title}</b>${(r.data?.values || []).length > 0 && html`<span class="muted">：${r.data.values.join('・')}</span>`}</div>`)}
      <//>
      <${Mat} title="③ 人から見た自分" step="interview" goStep=${goStep} has=${ivs.length > 0}>
        ${ivs.filter(r => r.data?.answers?.strength || r.data?.insight).map(r => html`<div><b>${r.title}</b><span class="muted">：${r.data.answers?.strength || ''}${r.data.insight ? `（💡${r.data.insight}）` : ''}</span></div>`)}
      <//>
      <${Mat} title="⑤ 終わりを思い描く" step="end" goStep=${goStep} has=${!!eu.epitaph || speeches.length > 0}>
        ${eu.epitaph && html`<div><b>「${eu.epitaph}」</b></div>`}
        ${speeches.map(([l, t]) => html`<div><b>${l}</b><span class="muted">：${t}</span></div>`)}
      <//>
      <${Mat} title="⑥ 役割と理想の姿" step="roles" goStep=${goStep} has=${roles.length > 0}>
        ${roles.map(r => html`<div><b>${r.title}</b>${r.data?.ideal && html`<span class="muted">：${r.data.ideal}</span>`}</div>`)}
      <//>
      <${Mat} title="④⑦ 影響の輪・第2領域" step=${inf.length ? 'matrix' : 'circle'} goStep=${goStep} has=${inf.length + q2.length > 0}>
        ${inf.length > 0 && html`<div><b>影響の輪</b><span class="muted">：${inf.map(r => r.title).join('・')}</span></div>`}
        ${q2.length > 0 && html`<div><b>第2領域</b><span class="muted">：${q2.map(r => r.title).join('・')}</span></div>`}
      <//>
    <//>
    <div class="stack">
      <${Card} title="ミッション・ステートメントを書く" sub="3つの問いに答えてから、「型から下書きをつくる」で組み立てて、自分の言葉に直していく">
        <div class="vw-mq">${MQ.map(([k, q, ph]) => html`<${Field} label=${q}><${InlineText} value=${md[k]} onSave=${v => saveM({ [k]: v })} placeholder=${ph} /><//>`)}</div>
        <div class="vw-stmt"><${Field} label="ミッション・ステートメント（自分の憲法）">
          <${InlineText} class="big" value=${stmt} onSave=${v => saveM({}, { body: v })} placeholder="「私は〜」で始めて、現在形・肯定形で（クリックして書く）" /><//></div>
        <div class="toolbar vw-mbtn"><button class="btn ghost small" onClick=${draft}>型から下書きをつくる</button><span style="flex:1"></span>
          <button class="btn soft small" disabled=${!stmt.trim()} onClick=${keep}>この版を残す</button>
          <button class="btn small" disabled=${!stmt.trim() || reflected} onClick=${reflect}>${reflected ? '反映済み' : '「ミッション」に反映'}</button></div>
        <ul class="vw-tips small">
          <li>「私は〜」で始め、現在形・肯定形で書く</li>
          <li>役割ごとに一文ずつ書いてもよい</li>
          <li>声に出して読み、心が動くか・迷ったときの判断に使えるかを確かめる</li>
          <li>一度で完成させず、何週間もかけて書き直す。版を残すと考えの変化が見える</li>
        </ul>
      <//>
      <${Card} title="これまでの版" sub="書き直すたびに残しておく">
        ${!versions.length ? html`<p class="muted small">まだありません。「この版を残す」で保存できます。</p>` : html`
        <ul class="vw-vers">${versions.map(v => html`<li>
          <div class="vw-vers-h"><small class="muted">${fmtDate(v.title || String(v.created_at || '').slice(0, 10))}</small>
            <button class="link" onClick=${() => restore(v)}>この版に戻す</button><button class="link" onClick=${() => removeRow(v, 'この版')}>削除</button></div>
          <p>${v.body}</p></li>`)}</ul>`}
      <//>
    </div>
  </div>`
}
