// キャリア：キャリア資産（社内／社外 × ワーク／ライフ）・在りたい姿と行動計画・セカンドキャリアの試算
import { html, useState, useMemo, todayKey, fmtDate, keyToDate, ageAt, round, man, pct, cls, uuid, daysBetween } from '../lib.js'
import { api, toast } from '../store.js'
import { Card, Empty, FormModal, InlineText, Modal, Stars, QuickAdd, go } from '../ui.js'
import { Icon } from '../icons.js'
import { LineChart, Radar, StackedColumns, Meter, Legend } from '../charts.js'
import { currentPlan } from '../derived.js'
import { T, itemsOf, sheetOf, saveSheet, QUADS, ASSET_KINDS, VISION_Q, CHANGE_TYPES, ACTION_STATUS, SC_COLORS, SC_RATE, ROLES, nextScColor, newStage, normName, skillLevel, careerSkills, unratedSkills, levelGuess, yearsText, splitLines, roleName, kindOf, scenarioPlan, scenarioMoney, incomeAt, CHECKS, WORK_PURPOSES } from '../career.js'
import { CheckCard } from './career-check.js'
import { LearnModal } from './career-history.js'

/* ================= キャリア資産（2×2） ================= */
export function CareerAssets({ s }) {
  const [edit, setEdit] = useState(null)
  const list = itemsOf(s, 'asset')
  // 経歴の成果・スキルのうち、まだ資産に入れていないもの。いまの会社の成果は社内、ほかの成果とスキルは社外（会社を離れても残る）に置く
  const have = new Set(list.map(a => normName(a.title)))
  const lv = Object.fromEntries(s.ld_skills.map(k => [normName(k.name), k.level]))
  const cand = [
    ...[...s.ld_career].reverse().flatMap(c => splitLines(c.achievements).map(t => ({ title: t, kind: 'record', side: kindOf(c) === 'job' && !c.end_date ? 'in' : 'out', area: 'work', strength: 3, note: `経歴より：${roleName(c)}` }))),
    ...[...careerSkills(s.ld_career).values()].sort((a, b) => b.years - a.years).map(k => ({ title: k.name, kind: 'skill', side: 'out', area: 'work', strength: Math.max(1, lv[k.key] ?? levelGuess(k.years)), note: `経歴より：${yearsText(k.years)}（${k.rows.map(roleName).join('、')}）` })),
  ].filter((x, i, xs) => !have.has(normName(x.title)) && xs.findIndex(y => normName(y.title) === normName(x.title)) === i)
  const q = k => list.filter(a => `${a.data.side}-${a.data.area}` === k)
  const sumOf = f => list.filter(f).reduce((t, a) => t + (Number(a.data.strength) || 0), 0)
  const all = sumOf(() => true) || 1
  const out = sumOf(a => a.data.side === 'out'), life = sumOf(a => a.data.area === 'life')
  const kindL = Object.fromEntries(ASSET_KINDS)
  const Q = ({ x }) => { const items = q(x.key); return html`<div class=${'cm-q cm-' + x.key} onClick=${e => { if (e.target === e.currentTarget) setEdit({ side: x.side, area: x.area, strength: 3, kind: 'skill' }) }}>
    <div class="cm-h"><b>${x.label}</b><small class="muted">${items.length}件・強さ ${items.reduce((t, a) => t + (Number(a.data.strength) || 0), 0)}</small></div>
    ${items.length ? html`<div class="cm-items">${[...items].sort((a, b) => (b.data.strength || 0) - (a.data.strength || 0)).map(a => html`<button class=${'cm-chip s' + (a.data.strength || 1)} onClick=${() => setEdit({ id: a.id, title: a.title, ...a.data })} title=${`${kindL[a.data.kind] || ''}・強さ ${a.data.strength}/5${a.data.note ? '\n' + a.data.note : ''}`}>${a.title}<i>${'●'.repeat(a.data.strength || 1)}</i></button>`)}</div>`
      : html`<p class="muted small">例：${x.ex}</p>`}
    <button class="link small" onClick=${() => setEdit({ side: x.side, area: x.area, strength: 3, kind: 'skill' })}>＋ 足す</button>
  </div>` }
  return html`
    <p class="sub" style="margin:0 2px">キャリアの財産を「会社の中か外か」×「仕事か暮らしか」の4つの面に並べます。会社を離れても残るのは右側（社外）、長い人生を支えるのは下側（ライフ）の資産です。</p>
    <div class="grid g-2-1">
      <${Card} title="キャリア資産マップ" sub="●の数は強さ（1〜5）。押すと編集、面の余白を押すと追加">
        <div class="cmatrix">
          <span class="cm-ax cm-top">ワーク（仕事）</span><span class="cm-ax cm-bottom">ライフ（暮らし）</span>
          <span class="cm-ax cm-left">社内</span><span class="cm-ax cm-right">社外</span>
          ${[QUADS[0], QUADS[1], QUADS[2], QUADS[3]].map(x => html`<${Q} x=${x} />`)}
        </div>
      <//>
      <${Card} title="資産のかたより" sub="強さの合計で見た割合">
        ${!list.length ? html`<p class="muted small">資産を足すと、社内と社外・仕事と暮らしのかたよりが見えます。</p>` : html`
        <div class="cm-bal"><div><span>社内</span><b>${Math.round((1 - out / all) * 100)}%</b></div><${Meter} value=${out} max=${all} color="var(--s1)" /><div><span>社外</span><b>${Math.round(out / all * 100)}%</b></div></div>
        <div class="cm-bal"><div><span>ワーク</span><b>${Math.round((1 - life / all) * 100)}%</b></div><${Meter} value=${life} max=${all} color="var(--s3)" /><div><span>ライフ</span><b>${Math.round(life / all * 100)}%</b></div></div>
        <ul class="mini-list">
          ${out / all < 0.4 && html`<li>💡 会社の外の資産が少なめです。セカンドキャリアでは、社外の人脈・実績・発信が移る力（変身資産）になります。</li>`}
          ${life / all < 0.3 && html`<li>💡 暮らし側の資産（健康・家族・地域・趣味の仲間）が少なめです。長く働き続ける活力の土台です。</li>`}
          ${out / all >= 0.4 && life / all >= 0.3 && html`<li>👍 4つの面にバランスよく資産があります。弱い面を1つ選んで、育てる行動を計画に入れましょう。</li>`}
        </ul>`}
        <p class="hint">「見えない資産」（適応力のタブ）と合わせて見ると、何を育てるかが決めやすくなります。</p>
        <div class="row-end"><button class="btn soft small" onClick=${() => go('career', 'adapt')}>見えない資産へ</button><button class="btn soft small" onClick=${() => go('career', 'plan')}>行動計画へ</button></div>
      <//>
    </div>
    ${cand.length > 0 && html`<${Card} title="経歴から足せる資産" sub="経歴に書いた成果とスキルのうち、まだマップにないもの。押すと、置く面と強さを決めて足せます">
      <div class="cr-ref">${cand.map(x => html`<button class="chip" title=${x.note} onClick=${() => setEdit(x)}>＋ ${x.title}</button>`)}</div>
    <//>`}
    ${edit && html`<${FormModal} title=${edit.id ? '資産を編集' : 'キャリア資産を追加'} value=${{ quad: `${edit.side}-${edit.area}`, ...edit }} onClose=${() => setEdit(null)}
      fields=${[
        { key: 'title', label: '資産', full: true, placeholder: '例：財務分析の腕／業界の勉強会の仲間／地域のサッカーコーチ', check: x => (!String(x || '').trim() ? '名前を入れてください' : null) },
        { key: 'quad', label: 'どの面', type: 'select', options: QUADS.map(x => [x.key, x.label]) },
        { key: 'kind', label: '種類', type: 'select', options: ASSET_KINDS },
        { key: 'strength', label: '強さ', type: 'range', min: 1, max: 5, hint: '1＝芽が出たところ 〜 5＝自分の強み' },
        { key: 'note', label: 'メモ', type: 'textarea', full: true, placeholder: '具体的に・どう育てるか' },
      ]}
      onSave=${row => { const [side, area] = row.quad.split('-'); const data = { side, area, kind: row.kind, strength: row.strength || 3, note: row.note || '' }; edit.id ? api.update(T, edit.id, { title: row.title.trim(), data }) : api.add(T, { kind: 'asset', title: row.title.trim(), data }) }}
      onDelete=${edit.id ? () => api.remove(T, edit.id) : null} />`}`
}

/* ================= 在りたい姿・行動計画 ================= */
export function CareerPlan({ s }) {
  const v = sheetOf(s, 'vision35')
  const p = sheetOf(s, 'purpose')
  const yrs = Number(v.years) || 5
  const me = ageAt(s.profile.birthday)
  const wTop = WORK_PURPOSES.filter(([k]) => (p.work || {})[k]).sort((a, b) => p.work[b[0]] - p.work[a[0]]).slice(0, 3).map(x => x[1].replace(/（.*/, ''))
  return html`
    <div class="grid g-2">
      <${Card} title="3〜5年後の在りたい姿" sub="細部まで思い描くほど、いまやることが決まります"
        right=${html`<select class="cell-in" style="width:auto" value=${yrs} onChange=${e => saveSheet('vision35', { years: Number(e.target.value) })}>${[3, 4, 5].map(n => html`<option value=${n} selected=${yrs === n}>${n}年後${me != null ? `（${me + n}歳）` : ''}</option>`)}</select>`}>
        <div class="q-item"><b>ひとことで言うと</b><${InlineText} class="big" value=${v.headline} onSave=${x => saveSheet('vision35', { headline: x })} placeholder="例：会社の看板がなくても声がかかる「事業を立て直す人」" /></div>
        ${VISION_Q.map(x => html`<div class="q-item"><b>${x.q}</b><${InlineText} value=${v[x.key]} onSave=${y => saveSheet('vision35', { [x.key]: y })} placeholder=${x.ph} /></div>`)}
        <div class="q-item"><b>働く目的（自分を知るより）</b><span class="small">${p.workWhy || (wTop.length ? wTop.join('・') : html`<button class="link" onClick=${() => go('career', 'self')}>まだ書いていません</button>`)}</span></div>
      <//>
      <${Changes} s=${s} />
    </div>
    <${Actions} s=${s} />`
}

function Changes({ s }) {
  const list = itemsOf(s, 'change')
  return html`<${Card} title="変えたいこと" sub="在りたい姿に近づくために、やめる・減らす・続ける・増やす・始めること">
    <div class="chg">${CHANGE_TYPES.map(([k, l]) => { const xs = list.filter(c => c.data.type === k); return html`<div class=${'chg-c chg-' + k}>
      <b>${l}</b>
      <ul>${xs.map(c => html`<li><span>${c.title}</span><button class="icon-btn" aria-label="削除" onClick=${() => api.remove(T, c.id)}>✕</button></li>`)}</ul>
      <${QuickAdd} placeholder="足す" button="＋" onAdd=${t => api.add(T, { kind: 'change', title: t, data: { type: k } })} />
    </div>` })}</div>
  <//>`
}

const horizonOf = due => { if (!due) return '3y'; const m = daysBetween(new Date(), keyToDate(due)) / 30.4; return m <= 3 ? 'q' : m <= 12 ? '1y' : m <= 36 ? '3y' : '10y' }
function Actions({ s }) {
  const [edit, setEdit] = useState(null)
  const list = itemsOf(s, 'action')
  const st = Object.fromEntries(ACTION_STATUS)
  const done = list.filter(a => a.data.status === 'done').length
  const setData = (a, patch) => api.update(T, a.id, { data: { ...a.data, ...patch } })
  const toGoal = async a => { const g = await api.add('ld_goals', { title: a.title, area: 'work', horizon: horizonOf(a.data.due), target_date: a.data.due || null, progress: a.data.status === 'done' ? 100 : 0, status: a.data.status === 'done' ? 'done' : 'active', why: a.data.why || '', next_action: a.data.how || '' }); setData(a, { goal_id: g.id }); toast('夢・目標の「目標」に入れました') }
  const toEvent = async a => { const e = await api.add('ld_events', { title: a.title, date: a.data.due, category: 'career', person_id: null, score: null, cost: null, note: a.data.why || '', prep: a.data.how ? [{ text: a.data.how, done: false }] : [] }); setData(a, { event_id: e.id }); toast('年表（未来）に置きました') }
  const goalOk = a => a.data.goal_id && s.ld_goals.some(g => g.id === a.data.goal_id)
  const evOk = a => a.data.event_id && s.ld_events.some(e => e.id === a.data.event_id)
  const sorted = [...list].sort((a, b) => ACTION_STATUS.findIndex(x => x[0] === a.data.status) - ACTION_STATUS.findIndex(x => x[0] === b.data.status) || String(a.data.due || '9999').localeCompare(String(b.data.due || '9999')))
  return html`<${Card} title="行動計画（What / Why / How）" sub="何を・なぜ・どうやって。期限を入れると、目標や年表につなげられます"
    right=${html`<button class="btn soft small" onClick=${() => setEdit({ status: 'todo' })}><${Icon} name="plus" size="15" /> 行動を追加</button>`}>
    ${!list.length ? html`<${Empty} icon="🧭" text="変化に適応するための行動を、What（何を）・Why（なぜ）・How（どうやって）で書き出します。" action=${html`<button class="btn" onClick=${() => setEdit({ status: 'todo' })}>最初の行動を書く</button>`} />` : html`
    <div class="gm-r" style="margin-bottom:10px"><${Meter} value=${done} max=${list.length} color="var(--s3)" /><b>${done}/${list.length}</b><span class="muted small">完了</span></div>
    <div class="tbl-wrap"><table class="tbl act">
      <thead><tr><th>What（何を）</th><th>Why（なぜ）</th><th>How（どうやって）</th><th>いつまで</th><th>状況</th><th>つなぐ</th></tr></thead>
      <tbody>${sorted.map(a => html`<tr class=${cls('click', a.data.status === 'done' && 'dim')}>
        <td onClick=${() => setEdit({ id: a.id, title: a.title, ...a.data })}><b>${a.title}</b></td>
        <td onClick=${() => setEdit({ id: a.id, title: a.title, ...a.data })}>${a.data.why}</td>
        <td onClick=${() => setEdit({ id: a.id, title: a.title, ...a.data })}>${a.data.how}</td>
        <td class="nowrap">${a.data.due ? fmtDate(a.data.due) : ''}</td>
        <td><select class="cell-in" value=${a.data.status} onChange=${e => setData(a, { status: e.target.value })}>${ACTION_STATUS.map(([k, l]) => html`<option value=${k} selected=${a.data.status === k}>${l}</option>`)}</select></td>
        <td class="nowrap">${goalOk(a) ? html`<button class="link" onClick=${() => go('vision', 'goals')}>目標 ✓</button>` : html`<button class="link" onClick=${() => toGoal(a)}>目標に</button>`}
          ${' '}${evOk(a) ? html`<button class="link" onClick=${() => go('years')}>年表 ✓</button>` : html`<button class="link" disabled=${!a.data.due} title=${a.data.due ? '' : '期限を入れると置けます'} onClick=${() => toEvent(a)}>年表に</button>`}</td>
      </tr>`)}</tbody></table></div>`}
    ${edit && html`<${FormModal} title=${edit.id ? '行動を編集' : '行動を追加'} wide value=${edit} onClose=${() => setEdit(null)}
      fields=${[
        { key: 'title', label: 'What（何を）', full: true, placeholder: '例：AI を使った業務改善の事例を3つ作る', check: x => (!String(x || '').trim() ? '入れてください' : null) },
        { key: 'why', label: 'Why（なぜ）', type: 'textarea', full: true, placeholder: '例：AI に仕事を奪われる側ではなく、使いこなす側に回るため' },
        { key: 'how', label: 'How（どうやって）', type: 'textarea', full: true, placeholder: '例：毎朝30分の学習、月1回社内で発表、半年で社外にも発信' },
        { key: 'due', label: 'いつまで', type: 'date' },
        { key: 'status', label: '状況', type: 'select', options: ACTION_STATUS },
      ]}
      onSave=${row => { const prev = edit.id ? list.find(x => x.id === edit.id)?.data || {} : {}; const data = { ...prev, why: row.why || '', how: row.how || '', due: row.due || null, status: row.status || 'todo' }; edit.id ? api.update(T, edit.id, { title: row.title.trim(), data }) : api.add(T, { kind: 'action', title: row.title.trim(), data }) }}
      onDelete=${edit.id ? () => api.remove(T, edit.id) : null} />`}
  <//>`
}

/* ================= セカンドキャリア ================= */
// ひな形：いまの年齢・リタイア年齢・いまの本人の手取りから、段階をつくる（数字はあとで直す前提）
function presets(s) {
  const a0 = ageAt(s.profile.birthday) ?? 40, ra = s.profile.retire_age || 65
  const base = (currentPlan(s).plan.incomes || []).filter(i => i.who === 'self' && i.type === 'work').reduce((t, i) => t + Number(i.amount || 0), 0) || 500
  const mk = rows => rows.map(([f, t, title, m, roles]) => ({ ...newStage(Math.max(a0, f), t), title, income: Math.round(base * m / 10) * 10, roles })).filter(x => x.to >= x.from)
  const R = (work, learn, home, community, leisure) => ({ work, learn, home, community, leisure })
  return [
    { title: '今の会社で続ける', summary: '役職定年のあとも再雇用で働き、65歳以降は嘱託・顧問として少しずつ', stages: mk([[a0, Math.min(ra - 6, 59), '現職（管理職）', 1, R(5, 1, 2, 0, 1)], [Math.min(ra - 5, 60), ra - 1, '役職定年・再雇用', 0.6, R(3, 1, 3, 1, 2)], [ra, ra + 4, '嘱託・顧問', 0.3, R(1, 1, 3, 2, 3)]]),
      rate: { income: 3, meaning: 2, freedom: 2, stable: 5, life: 3 }, skills: [['マネジメント', 4], ['後進の育成', 4]], risks: '役職定年で役割とやりがいが急に減る', first: '再雇用後の役割と待遇を、人事に確認する' },
    { title: '転職・職種を変える', summary: '50歳前後で、これまでの経験を活かせる新しい職種に移る', stages: mk([[a0, 49, '現職', 1, R(5, 2, 2, 0, 1)], [50, ra - 1, '転職先（新しい職種）', 0.9, R(4, 2, 2, 1, 1)], [ra, ra + 4, '業務委託', 0.3, R(2, 1, 3, 1, 3)]]),
      rate: { income: 4, meaning: 4, freedom: 3, stable: 3, life: 3 }, skills: [['AI・データ活用', 4], ['英語', 3]], risks: '年収の一時的な低下・新しい職場になじむまでの負担', first: '職務経歴書を書き、転職市場での評価を聞いてみる' },
    { title: '独立・起業する', summary: '準備期間をとって独立し、経験を活かした顧問・コンサルとして長く働く', stages: mk([[a0, 49, '現職（準備しながら）', 1, R(5, 2, 2, 0, 1)], [50, 51, '立ち上げ', 0.3, R(5, 3, 1, 1, 0)], [52, ra + 4, '独立（顧問・コンサル）', 0.8, R(4, 2, 2, 1, 1)], [ra + 5, ra + 9, '小さく続ける', 0.2, R(1, 1, 3, 2, 3)]]),
      rate: { income: 3, meaning: 5, freedom: 5, stable: 1, life: 3 }, skills: [['営業・人脈づくり', 4], ['財務分析', 4], ['発信（文章・SNS）', 3]], risks: '収入が不安定・立ち上げ期の生活費', first: '週末に1件、知り合いの相談を有償で受けてみる' },
    { title: '複業から段階的に移る', summary: '本業を続けながら複業を育て、少しずつ比重を移す', stages: mk([[a0, 54, '現職＋週末の複業', 1.05, R(5, 2, 2, 0, 0)], [55, ra - 1, '複業を本業に', 0.7, R(4, 2, 2, 1, 1)], [ra, ra + 9, '好きな仕事を続ける', 0.3, R(2, 2, 3, 2, 2)]]),
      rate: { income: 4, meaning: 4, freedom: 4, stable: 3, life: 2 }, skills: [['発信（文章・SNS）', 3], ['AI・データ活用', 3]], risks: '時間が足りず、健康や家族の時間を削る', first: '会社の副業ルールを確かめ、小さな複業を1つ始める' },
  ]
}

export function CareerSecond({ s }) {
  const [edit, setEdit] = useState(null)
  const [learn, setLearn] = useState(null)
  const list = itemsOf(s, 'scenario')
  const [selId, setSel] = useState(null)
  const sel = list.find(x => x.id === selId) || list.find(x => x.data.main) || list[0]
  const age0 = ageAt(s.profile.birthday)
  const { plan } = currentPlan(s)
  const money = useMemo(() => (age0 == null ? null : { base: scenarioMoney(s, plan, null), list: list.map(sc => ({ sc, ...scenarioMoney(s, plan, sc) })) }),
    [s.ld_career_items, s.profile, s.ld_cf_plans, s.ld_people, s.ld_events, s.ld_trips, s.ld_accounts, s.ld_balances])
  if (age0 == null) return html`<${Empty} text="設定で誕生日を入れると、年齢ごとにセカンドキャリアを試算できます。" action=${html`<button class="btn soft" onClick=${() => go('settings')}>設定へ</button>`} />`
  const addPreset = p => api.add(T, { kind: 'scenario', title: p.title, data: { color: nextScColor(list), summary: p.summary, stages: p.stages, rate: p.rate, skills: p.skills.map(([name, level]) => ({ name, level })), risks: p.risks, first: p.first, main: !list.length } })
  const setMain = sc => { for (const x of list) if (!!x.data.main !== (x.id === sc.id)) api.update(T, x.id, { data: { ...x.data, main: x.id === sc.id } }) }
  const toTimeline = async sc => {
    const by = keyToDate(s.profile.birthday).getFullYear(), md = s.profile.birthday.slice(4)
    const ids = []
    for (const st of (sc.data.stages || []).filter(x => x.from > age0)) { const e = await api.add('ld_events', { title: `${st.title || '働き方が変わる'}（${sc.title}）`, date: `${by + Number(st.from)}${md}`, category: 'career', person_id: null, score: null, cost: null, note: `セカンドキャリアの案「${sc.title}」より。手取りの目安 ${man(st.income)}/年`, prep: [] }); ids.push(e.id) }
    api.update(T, sc.id, { data: { ...sc.data, eventIds: ids } })
    toast(ids.length ? `年表（未来）に${ids.length}件の節目を置きました` : 'これから先の節目がありません')
  }
  const inTimeline = sc => (sc.data.eventIds || []).some(id => s.ld_events.some(e => e.id === id))
  const maxAge = Math.max(age0 + 20, ...list.flatMap(sc => (sc.data.stages || []).map(x => Number(x.to) || 0)))
  const ages = Array.from({ length: maxAge - age0 + 1 }, (_, i) => age0 + i)
  const series = [{ name: 'いまの前提（お金の画面）', color: 'var(--muted)', dash: '5 4', points: ages.map(a => ({ x: a, y: incomeAt(plan, a, age0) })) },
    ...list.map(sc => { const p = scenarioPlan(plan, sc, age0); return { name: sc.title, color: sc.data.color, points: ages.map(a => ({ x: a, y: incomeAt(p, a, age0) })) } })]
  return html`
    <p class="sub" style="margin:0 2px">人生100年時代は、60歳・65歳で仕事が終わるとは限りません。働き方の案をいくつか並べ、収入・お金の見通し・必要なスキル・暮らしのバランスを比べます。</p>
    ${!list.length ? html`<${Card}><${Empty} icon="🧭" title="セカンドキャリアの案をつくる" text="ひな形から始めて、年齢・働き方・手取りの目安を自分の数字に直します。手取りの初期値は、お金の画面の「本人の給与（手取り）」をもとにしています。"
      action=${html`<div class="row-c">${presets(s).map(p => html`<button class="btn soft" onClick=${() => addPreset(p)}>＋ ${p.title}</button>`)}<button class="btn ghost" onClick=${() => setEdit({})}>自分で作る</button></div>`} /><//>` : html`
    <div class="toolbar"><span class="muted small">案は4つまで並べられます（色は案ごとに固定）</span><span style="flex:1"></span>
      ${list.length < 4 && html`<details class="cr-add"><summary class="btn soft small">＋ 案を追加</summary><div class="cr-add-m">${presets(s).filter(p => !list.some(x => x.title === p.title)).map(p => html`<button class="btn ghost small" onClick=${e => { e.currentTarget.closest('details').open = false; addPreset(p) }}>${p.title}</button>`)}<button class="btn ghost small" onClick=${e => { e.currentTarget.closest('details').open = false; setEdit({}) }}>自分で作る</button></div></details>`}</div>
    <div class="grid g-cd">${list.map(sc => html`<div class=${cls('card sc-card', sel?.id === sc.id && 'on')} style=${{ '--c': sc.data.color }} onClick=${() => setSel(sc.id)}>
      <div class="sc-h"><i></i><b>${sc.title}</b>${sc.data.main && html`<span class="pill">本命</span>`}<span style="flex:1"></span><button class="icon-btn" aria-label="編集" onClick=${e => { e.stopPropagation(); setEdit(sc) }}><${Icon} name="edit" size="16" /></button></div>
      ${sc.data.summary && html`<p class="small muted">${sc.data.summary}</p>`}
      <ul class="sc-st">${(sc.data.stages || []).map(x => html`<li><span>${x.from}〜${x.to}歳</span><b>${x.title}</b><small>${man(x.income)}</small></li>`)}</ul>
      ${sc.data.first && html`<p class="small"><b>最初の一歩：</b>${sc.data.first}</p>`}
      <div class="row-end">${!sc.data.main && html`<button class="link" onClick=${e => { e.stopPropagation(); setMain(sc) }}>本命にする</button>`}<span style="flex:1"></span>
        ${inTimeline(sc) ? html`<button class="link" onClick=${e => { e.stopPropagation(); go('years') }}>年表 ✓</button>` : html`<button class="link" onClick=${e => { e.stopPropagation(); toTimeline(sc) }}>節目を年表に</button>`}</div>
    </div>`)}</div>
    <${Card} title="本人の収入の見通し（手取り・万円/年）" sub="案ごとの段階の手取り。点線は、お金の画面の前提のまま働いた場合">
      <${LineChart} height=${260} series=${series} xFmt=${v => `${v}歳`} yFmt=${v => Math.round(v).toLocaleString('ja-JP')} refX=${[{ x: s.profile.retire_age || 65, label: 'リタイア（前提）' }]} />
    <//>
    <${MoneyTable} money=${money} />
    <div class="grid g-2">
      <${Card} title="案を比べる" sub="5つの観点で、それぞれの案を1〜5で評価（案の編集で変えられます）">
        <div class="cr-radar"><${Radar} axes=${SC_RATE.map(([key, label]) => ({ key, label }))} series=${list.map(sc => ({ name: sc.title, color: sc.data.color, values: sc.data.rate || {} }))} max=${5} size=${320} /></div>
      <//>
      <${Card} title=${`役割のバランス：${sel?.title || ''}`} sub="段階ごとに、仕事・学び・家庭・地域・余暇にどのくらい力を注ぐか（0〜5）。上のカードを押すと切り替わります">
        ${sel && (sel.data.stages || []).length ? html`<${StackedColumns} height=${220} keys=${ROLES.map(([key, label, color]) => ({ key, label, color }))} rows=${(sel.data.stages || []).map(x => ({ label: `${x.from}–${x.to}歳`, title: `${x.from}〜${x.to}歳 ${x.title}`, values: x.roles || {} }))} yFmt=${v => round(v, 1)} tipTitle=${r => r.title} />` : html`<p class="muted small">段階を入れると表示されます</p>`}
        <p class="hint">参考：D.E.スーパー「ライフ・キャリア・レインボー」。人は仕事のほかにも、学ぶ人・家庭の人・市民・余暇を楽しむ人として生きています。</p>
      <//>
    </div>
    <${SkillGap} s=${s} list=${list} onLearn=${setLearn} />`}
    <${CheckCard} s=${s} inst=${CHECKS.transition} />
    ${edit && html`<${ScenarioModal} s=${s} value=${edit} list=${list} onClose=${() => setEdit(null)} />`}
    ${learn && html`<${LearnModal} s=${s} skill=${learn.skill} why=${learn.why} onClose=${() => setLearn(null)} />`}`
}

function MoneyTable({ money }) {
  if (!money) return null
  const rows = [{ name: 'いまの前提のまま', color: 'var(--muted)', m: money.base }, ...money.list.map(x => ({ name: x.sc.title, color: x.sc.data.color, m: x }))]
  const b = money.base
  return html`<${Card} title="お金の見通し" sub="お金の画面の前提（生活費・年金・教育費・運用など）はそのままで、本人の勤労収入だけを案の手取りに置き換えて試算"
    right=${html`<button class="btn soft small" onClick=${() => go('money', 'future')}>お金のシミュレーションへ</button>`}>
    <div class="tbl-wrap"><table class="tbl cr-wide">
      <thead><tr><th>案</th><th class="num">本人の勤労収入の合計（いま〜）</th><th class="num">65歳時点の金融資産</th><th class="num">${b.endAge}歳時点</th><th class="num">資産が尽きない確率</th></tr></thead>
      <tbody>${rows.map(r => html`<tr><td><i class="sw" style=${{ background: r.color }}></i>${r.name}</td>
        <td class="num">${man(r.m.work)}${r !== rows[0] && html`<small class=${r.m.work >= b.work ? 'up' : 'down'}> ${man(r.m.work - b.work, { sign: true })}</small>`}</td>
        <td class=${cls('num', r.m.at65 < 0 && 'neg')}>${man(r.m.at65)}</td>
        <td class=${cls('num', r.m.end < 0 && 'neg')}>${man(r.m.end)}${r !== rows[0] && html`<small class=${r.m.end >= b.end ? 'up' : 'down'}> ${man(r.m.end - b.end, { sign: true })}</small>`}</td>
        <td class="num">${r.m.mc ? pct(r.m.mc.success) : '—'}${r.m.dep ? html`<small class="down"> ${r.m.dep}歳で尽きる</small>` : ''}</td></tr>`)}</tbody>
    </table></div>
    <p class="hint">資産が尽きない確率は、運用成績のぶれを400通り試した結果です。退職金を案で決めた場合は、その金額に置き換えています。この試算は判断の材料で、特定の働き方や金融商品をすすめるものではありません。</p>
  <//>`
}

function SkillGap({ s, list, onLearn }) {
  const names = []
  for (const sc of list) for (const k of sc.data.skills || []) if (k.name && !names.some(n => normName(n) === normName(k.name))) names.push(k.name)
  const from = careerSkills(s.ld_career), exp = n => from.get(normName(n))
  const add = name => api.add('ld_skills', { name, category: 'セカンドキャリア', level: exp(name) ? levelGuess(exp(name).years) : 0, target_level: Math.max(...list.map(sc => (sc.data.skills || []).find(k => normName(k.name) === normName(name))?.level || 0)), note: 'セカンドキャリアの案から' })
  return html`<${Card} title="必要なスキルとのギャップ" sub="案ごとに必要なレベル（1〜5）と、保有スキルのいまのレベルを比べます。足りないものは学びのロードマップへ">
    ${!names.length ? html`<p class="muted small">案の編集で「必要なスキル」を入れると表示されます。</p>` : html`<div class="tbl-wrap"><table class="tbl cr-wide">
      <thead><tr><th>スキル</th><th class="num">いま</th>${list.map(sc => html`<th class="num"><i class="sw" style=${{ background: sc.data.color }}></i>${sc.title}</th>`)}<th class="num">不足</th><th></th></tr></thead>
      <tbody>${names.map(n => {
        const cur = skillLevel(s, n), need = list.map(sc => (sc.data.skills || []).find(k => normName(k.name) === normName(n))?.level ?? null)
        const gap = Math.max(0, ...need.filter(x => x != null).map(x => x - (cur ?? 0)))
        return html`<tr><td>${n}${exp(n) && html`<small class="muted">　経験 ${yearsText(exp(n).years)}</small>`}</td><td class="num">${cur == null ? html`<span class="muted small">未登録</span>` : cur}</td>
          ${need.map(x => html`<td class="num">${x == null ? '' : x}</td>`)}
          <td class=${cls('num b', gap >= 2 && 'neg')}>${gap ? `+${gap}` : '✓'}</td>
          <td class="nowrap">${cur == null && html`<button class="link" onClick=${() => add(n)}>スキルに登録</button>`}${' '}${gap > 0 && html`<button class="btn soft small" onClick=${() => onLearn({ skill: n, why: `セカンドキャリアに向けて（不足 +${gap}）` })}>学びへ</button>`}</td></tr>`
      })}</tbody></table></div>`}
  <//>`
}

function ScenarioModal({ s, value, list, onClose }) {
  const isNew = !value.id
  const a0 = ageAt(s.profile.birthday) ?? 40, ra = s.profile.retire_age || 65
  const [v, setV] = useState(() => ({ title: value.title || '', color: nextScColor(list), summary: '', stages: [newStage(a0, ra - 1)], skills: [], rate: { income: 3, meaning: 3, freedom: 3, stable: 3, life: 3 }, risks: '', first: '', lumpAge: '', lumpAmount: '', ...(value.data ? JSON.parse(JSON.stringify(value.data)) : {}) }))
  const set = (k, x) => setV(o => ({ ...o, [k]: x }))
  const upSt = (i, patch) => set('stages', v.stages.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const upRole = (i, k, n) => upSt(i, { roles: { ...(v.stages[i].roles || {}), [k]: n } })
  const upSk = (i, patch) => set('skills', v.skills.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const addSt = () => { const l = v.stages[v.stages.length - 1]; const f = l ? Number(l.to) + 1 : a0; set('stages', [...v.stages, newStage(f, f + 4)]) }
  const bad = v.stages.some(x => x.from === '' || x.to === '' || Number(x.from) > Number(x.to)) || !v.title.trim()
  const save = () => {
    const data = { ...v, stages: v.stages.map(x => ({ ...x, from: Number(x.from), to: Number(x.to), income: Number(x.income) || 0 })).sort((a, b) => a.from - b.from), skills: v.skills.filter(k => k.name.trim()) }
    delete data.title
    isNew ? api.add(T, { kind: 'scenario', title: v.title.trim(), data: { ...data, main: !list.length } }) : api.update(T, value.id, { title: v.title.trim(), data })
    onClose()
  }
  const num = (val, on, w = 56) => html`<input class="cell-in num" type="number" style=${{ width: w + 'px' }} value=${val ?? ''} onInput=${e => on(e.target.value === '' ? '' : Number(e.target.value))} />`
  return html`<${Modal} wide title=${isNew ? 'セカンドキャリアの案を追加' : '案を編集'} onClose=${onClose} footer=${html`
    ${!isNew && html`<button class="btn danger ghost" onClick=${() => { if (confirm('この案を削除しますか？')) { api.remove(T, value.id); onClose() } }}>削除</button>`}
    <span style="flex:1"></span>${bad && html`<span class="err small">名前と年齢（から ≦ まで）を確かめてください</span>`}
    <button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" disabled=${bad} onClick=${save}>保存</button>`}>
    <div class="form">
      <div class="field"><label>案の名前</label><input value=${v.title} placeholder="例：地方企業の経営を手伝う" onInput=${e => set('title', e.target.value)} /></div>
      <div class="field"><label>色</label><div class="swatches">${SC_COLORS.map(c => html`<button type="button" class=${v.color === c ? 'on' : ''} style=${{ background: c }} onClick=${() => set('color', c)} aria-label="色"></button>`)}</div></div>
      <div class="field full"><label>どんな案か</label><input value=${v.summary} placeholder="例：55歳で独立し、経営企画の経験を活かして中小企業の顧問になる" onInput=${e => set('summary', e.target.value)} /></div>
      <div class="field full"><label>段階（年齢・働き方・手取りの目安 万円/年・力の配分 0〜5）</label>
        <div class="tbl-wrap"><table class="tbl small sc-edit"><thead><tr><th>から</th><th>まで</th><th>働き方・役割</th><th class="num">手取り</th>${ROLES.map(([, l]) => html`<th class="num">${l}</th>`)}<th></th></tr></thead>
          <tbody>${v.stages.map((x, i) => html`<tr><td>${num(x.from, n => upSt(i, { from: n }), 52)}</td><td>${num(x.to, n => upSt(i, { to: n }), 52)}</td>
            <td><input class="cell-in" value=${x.title} placeholder="例：独立（顧問）" onInput=${e => upSt(i, { title: e.target.value })} /></td>
            <td>${num(x.income, n => upSt(i, { income: n }), 70)}</td>
            ${ROLES.map(([k]) => html`<td><select class="cell-in" value=${x.roles?.[k] ?? 0} onChange=${e => upRole(i, k, Number(e.target.value))}>${[0, 1, 2, 3, 4, 5].map(n => html`<option value=${n} selected=${(x.roles?.[k] ?? 0) === n}>${n}</option>`)}</select></td>`)}
            <td><button class="icon-btn" aria-label="段階を削除" onClick=${() => set('stages', v.stages.filter((_, j) => j !== i))}>✕</button></td></tr>`)}</tbody></table></div>
        <button type="button" class="link" style="align-self:flex-start" onClick=${addSt}>＋ 段階を足す</button>
        <div class="hint">いまの年齢は ${a0}歳。手取りは「その段階の1年あたり」。最後の段階のあとは、本人の勤労収入なし（年金などは、お金の画面の前提のまま）で試算します。</div>
      </div>
      <div class="field"><label>退職金・一時金（任意）</label><div class="inp-u">${num(v.lumpAge, n => set('lumpAge', n), 56)}<span>歳に</span>${num(v.lumpAmount, n => set('lumpAmount', n), 80)}<span>万円</span></div><div class="hint">入れると、お金の前提の「退職金」をこの金額に置き換えます</div></div>
      <div class="field"><label>案の評価（1〜5）</label><div class="sc-rate">${SC_RATE.map(([k, l]) => html`<span>${l}</span><${Stars} value=${v.rate?.[k] || 0} onChange=${n => set('rate', { ...v.rate, [k]: n || 0 })} />`)}</div></div>
      <div class="field full"><label>必要なスキル（名前と必要なレベル 1〜5）</label>
        <datalist id="sk-names">${[...s.ld_skills, ...unratedSkills(s)].map(k => html`<option value=${k.name} />`)}</datalist>
        <div class="sc-skills">${v.skills.map((k, i) => html`<div><input class="cell-in" list="sk-names" value=${k.name} placeholder="例：財務分析" onInput=${e => upSk(i, { name: e.target.value })} />
          <select class="cell-in" style="width:auto" value=${k.level} onChange=${e => upSk(i, { level: Number(e.target.value) })}>${[1, 2, 3, 4, 5].map(n => html`<option value=${n} selected=${k.level === n}>レベル${n}</option>`)}</select>
          <button class="icon-btn" aria-label="削除" onClick=${() => set('skills', v.skills.filter((_, j) => j !== i))}>✕</button></div>`)}</div>
        <button type="button" class="link" style="align-self:flex-start" onClick=${() => set('skills', [...v.skills, { name: '', level: 3 }])}>＋ スキルを足す</button>
      </div>
      <div class="field full"><label>リスク・心配なこと</label><textarea rows="2" value=${v.risks} onInput=${e => set('risks', e.target.value)}></textarea></div>
      <div class="field full"><label>最初の一歩</label><input value=${v.first} placeholder="例：週末に1件、知り合いの相談を受けてみる" onInput=${e => set('first', e.target.value)} /></div>
    </div>
  <//>`
}
