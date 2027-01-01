// キャリア：経歴（職歴・ライフライン・資格・棚卸の問い）と、スキル（保有スキル・ポータブルスキル・社会人基礎力）
// 職歴（ld_career）・スキル（ld_skills）・棚卸の問い（settings.reflect）は、以前「振り返り・棚卸」にあったものをそのまま使う
import { html, useState, useMemo, keyToDate, dayKey, addDays, todayKey, fmtDate, fmtYM, ymDiff, round, groupBy, avg, cls } from '../lib.js'
import { api, toast } from '../store.js'
import { Card, Empty, Pill, FormModal, InlineText, go } from '../ui.js'
import { Icon } from '../icons.js'
import { LineChart } from '../charts.js'
import { examGroups, thisMonth, addMonths, SUBJECT_COLORS, monthOf, parseYm, toYm } from '../learn.js'
import { CHECKS, KISO_VIEWS, sheetOf, saveSheet, CAREER_KINDS, kindOf, careerStints, normName, careerSatPoints } from '../career.js'
import { CheckCard } from './career-check.js'

const REFLECT = [
  ['proud', 'これまでで一番誇れる仕事・成果は？'],
  ['turn', '人生の転機になった出来事と、そこで選んだことは？'],
  ['flow', '何をしているとき、時間を忘れるほど夢中になる？'],
  ['asked', '人からよく頼まれること・感謝されることは？'],
  ['quit', 'やめてよかったこと・手放したものは？'],
  ['learn', '失敗から学んだ、いまも大事にしている教訓は？'],
  ['next', '次の10年で、どんな人として知られていたい？'],
]

/* ================= 経歴 ================= */
// 終わりの日はその日まで在籍として数える（4/1〜3/31 で1年）
const per = (a, b) => { const d = ymDiff(a, b ? addDays(keyToDate(b), 1) : new Date()); return d.y && !d.m ? `${d.y}年` : `${d.y ? d.y + '年' : ''}${d.m}ヶ月` }
const KIND_ICON = { edu: '🎓', other: '🧭' }
const nameOf = c => [c.org, c.role].filter(Boolean).join('・') || '（名前なし）'
// 経歴を1件消す。異動を足したときに前の役割の終わりを自動で入れているので、その異動を消すときは、前の役割を元に戻すかをたずねる
function removeCareer(rows, c) {
  const roles = careerStints(rows).find(st => st.roles.some(x => x.id === c.id))?.roles || []
  const prev = roles.length > 1 && roles[roles.length - 1].id === c.id ? roles[roles.length - 2] : null
  const joined = prev && prev.end_date === dayKey(addDays(keyToDate(c.start_date), -1))
  api.remove('ld_career', c.id)
  if (joined && confirm(`前の役割「${prev.role || prev.org}」の終わり（${fmtYM(prev.end_date)}）を、${c.end_date ? fmtYM(c.end_date) + 'まで延ばし' : '「現在」に戻し'}ますか？`)) api.update('ld_career', prev.id, { end_date: c.end_date || null })
}
export function CareerHistory({ s }) {
  const [edit, setEdit] = useState(null)
  const rows = s.ld_career
  const jobs = rows.filter(c => kindOf(c) === 'job')
  const stints = useMemo(() => careerStints(rows), [rows])
  const others = rows.filter(c => kindOf(c) !== 'job').sort((a, b) => (a.start_date < b.start_date ? 1 : -1))
  const first = jobs.reduce((m, c) => (!m || c.start_date < m ? c.start_date : m), null)
  const years = first ? ymDiff(first, new Date()) : null
  const skills = groupBy(rows.flatMap(c => c.skills || []), x => x)
  const sat = jobs.filter(c => c.satisfaction)
  const refl = s.profile.settings?.reflect || {}
  const orgs = [...new Set(rows.map(c => c.org).filter(Boolean))]
  const addRole = st => { const l = st.roles[st.roles.length - 1]; setEdit({ kind: 'job', org: st.org, start_date: l.end_date || null }) }
  const del = c => { if (confirm(`「${nameOf(c)}」（${fmtYM(c.start_date)}〜${c.end_date ? fmtYM(c.end_date) : ''}）を削除しますか？`)) removeCareer(rows, c) }
  const Acts = ({ c }) => html`<span class="car-acts">
    <button class="btn ghost small" aria-label=${`${nameOf(c)}を編集`} onClick=${e => { e.stopPropagation(); setEdit(c) }}><${Icon} name="edit" size="13" /> 編集</button>
    <button class="btn ghost small danger" aria-label=${`${nameOf(c)}を削除`} onClick=${e => { e.stopPropagation(); del(c) }}>削除</button></span>`
  const Role = ({ c, i }) => html`<li class=${cls('car-role', i > 0 && 'moved')} onClick=${e => { e.stopPropagation(); setEdit(c) }}>
    <div class="car-rh"><b>${c.role || '（役割）'}</b>${i > 0 && html`<span class="pill">異動</span>`}<small class="muted">${fmtYM(c.start_date)}〜${c.end_date ? fmtYM(c.end_date) : '現在'}・${per(c.start_date, c.end_date)}</small><${Acts} c=${c} /></div>
    ${c.summary && html`<p>${c.summary}</p>`}
    ${c.achievements && html`<div class="car-k"><span>成果</span><p>${c.achievements}</p></div>`}
    ${c.learnings && html`<div class="car-k"><span>学び</span><p>${c.learnings}</p></div>`}
    ${((c.skills || []).length > 0 || c.satisfaction) && html`<div class="tags">${(c.skills || []).map(k => html`<${Pill}>${k}<//>`)}${c.satisfaction && html`<span class="muted small">満足度 ${c.satisfaction}/10</span>`}</div>`}
  </li>`
  return html`
    <div class="grid g-1-2">
      <${Card} title="キャリアのサマリー">
        <div class="kv">
          <div><span>社会人経験</span><b>${years ? `${years.y}年${years.m}ヶ月` : '—'}</b></div>
          <div><span>経験した組織・役割</span><b>${new Set(jobs.map(c => normName(c.org))).size}社・${jobs.length}役割${jobs.length > stints.length ? `（異動 ${jobs.length - stints.length}回）` : ''}</b></div>
          <div><span>満足度の平均</span><b>${sat.length ? round(avg(sat.map(c => c.satisfaction)), 1) + ' / 10' : '—'}</b></div>
        </div>
        ${Object.keys(skills).length > 0 && html`<div class="tags" style="margin-top:12px">${Object.entries(skills).sort((a, b) => b[1].length - a[1].length).map(([k, v]) => html`<span class="tag-cloud" style=${{ fontSize: `${12 + Math.min(6, v.length * 2)}px` }}>${k}${v.length > 1 && html`<small>×${v.length}</small>`}</span>`)}</div>`}
      <//>
      <${LifeLine} s=${s} />
    </div>
    <div class="section-h"><h2>職歴・役割</h2><span class="muted small">同じ会社名の役割は、異動として1社にまとめて表示します</span><span style="flex:1"></span><button class="btn soft" onClick=${() => setEdit({ kind: 'job' })}><${Icon} name="plus" size="15" /> 職歴を追加</button></div>
    ${!stints.length ? html`<${Empty} icon="💼" text="会社・部署・役割ごとに、やったこと・成果・学び・身についたスキルを書き出します。同じ会社での異動は、同じ会社名で役割ごとに足します。" action=${html`<button class="btn" onClick=${() => setEdit({ kind: 'job' })}>最初の職歴を追加</button>`} />` : html`
    <div class="career">${[...stints].reverse().map(st => html`<div class=${cls('card car', st.roles.length > 1 && 'multi')} onClick=${st.roles.length > 1 ? null : () => setEdit(st.roles[0])}>
      <div class="car-p"><b>${fmtYM(st.start)}</b><span>〜 ${st.end ? fmtYM(st.end) : '現在'}</span><small class="muted">${per(st.start, st.end)}</small>${st.roles.length > 1 && html`<small class="muted">${st.roles.length}つの役割</small>`}</div>
      <div class="car-b">
        <h3>${st.org}</h3>
        <ol class="car-roles">${[...st.roles].reverse().map(c => html`<${Role} c=${c} i=${st.roles.indexOf(c)} />`)}</ol>
        <button class="link small" style="align-self:flex-start" onClick=${e => { e.stopPropagation(); addRole(st) }}>＋ この会社での異動・役割の変更を足す</button>
      </div></div>`)}</div>`}
    <div class="section-h"><h2>学歴・その他の経歴</h2><span class="muted small">学校・留学・休職・ボランティアなど。年表には入学・卒業として出ます</span><span style="flex:1"></span><button class="btn soft" onClick=${() => setEdit({ kind: 'edu' })}><${Icon} name="plus" size="15" /> 学歴を追加</button><button class="btn ghost small" onClick=${() => setEdit({ kind: 'other' })}>その他</button></div>
    ${!others.length ? html`<p class="muted small" style="padding:0 2px">学校名・学部や学科・入学と卒業の年月を入れると、経歴と年表に並びます（ジョブ・カードの「学習歴」にもなります）。</p>` : html`
    <div class="career">${others.map(c => html`<div class="card car car-edu" onClick=${() => setEdit(c)}>
      <div class="car-p"><b>${fmtYM(c.start_date)}</b><span>〜 ${c.end_date ? fmtYM(c.end_date) : '在学中・継続中'}</span><small class="muted">${per(c.start_date, c.end_date)}</small></div>
      <div class="car-b">
        <div class="car-rh"><h3>${KIND_ICON[kindOf(c)]} ${c.org}<span class="muted">　${c.role}</span></h3><${Acts} c=${c} /></div>
        ${c.summary && html`<p>${c.summary}</p>`}
        ${c.achievements && html`<div class="car-k"><span>${kindOf(c) === 'edu' ? '活動' : '成果'}</span><p>${c.achievements}</p></div>`}
        ${c.learnings && html`<div class="car-k"><span>学び</span><p>${c.learnings}</p></div>`}
        ${(c.skills || []).length > 0 && html`<div class="tags">${c.skills.map(k => html`<${Pill}>${k}<//>`)}</div>`}
      </div></div>`)}</div>`}
    <${Certs} s=${s} />
    <div class="section-h"><h2>棚卸の問い</h2><span class="muted small">答えはクリックして書けます。時々読み返して更新する</span></div>
    <div class="grid g-2">${REFLECT.map(([k, q]) => html`<div class="card reflect"><b>${q}</b><${InlineText} value=${refl[k]} onSave=${v => api.setting('reflect', { ...refl, [k]: v })} placeholder="まだ書いていません" /></div>`)}</div>
    ${edit && html`<${CareerModal} edit=${edit} orgs=${orgs} rows=${rows} onClose=${() => setEdit(null)} />`}
  `
}

const LABELS = {
  job: { org: '会社・組織', orgPh: '例：〇〇株式会社（同じ会社なら同じ名前で）', role: '部署・役割', rolePh: '例：営業部 マネージャー', start: '着任・入社', end: '終わり（現在なら空欄）', summary: '何をしたか', ach: '成果・誇れること', title: '職歴' },
  edu: { org: '学校名', orgPh: '例：〇〇大学', role: '学部・学科・コース', rolePh: '例：経済学部 経営学科', start: '入学', end: '卒業（在学中なら空欄）', summary: '何を学んだか', ach: '活動・成果（部活・研究・資格など）', title: '学歴' },
  other: { org: '名前', orgPh: '例：ロンドン留学／育児休業／NPO のボランティア', role: '内容・役割', rolePh: '例：語学学校・ホームステイ', start: '始まり', end: '終わり（続いていれば空欄）', summary: '何をしたか', ach: '成果・誇れること', title: '経歴' },
}
function CareerModal({ edit, orgs, rows, onClose }) {
  const isNew = !edit.id
  const v0 = { ...edit, kind: kindOf(edit) }
  const L = k => LABELS[k] || LABELS.job
  const fields = [
    { key: 'kind', label: '種類', type: 'select', options: CAREER_KINDS, full: true },
    { key: 'org', label: '会社・学校・組織', type: 'custom', render: (v, set, all) => html`<input list="car-orgs" value=${v || ''} placeholder=${L(all.kind).orgPh} onInput=${e => set(e.target.value)} /><datalist id="car-orgs">${orgs.map(o => html`<option value=${o} />`)}</datalist>`, hint: '前に書いた会社名を選ぶと、異動としてまとめて表示します' },
    { key: 'role', label: '部署・役割／学部・学科', type: 'custom', render: (v, set, all) => html`<input value=${v || ''} placeholder=${L(all.kind).rolePh} onInput=${e => set(e.target.value)} />` },
    { key: 'start_date', label: '始まり（入社・着任・入学）', type: 'date', check: x => (!x ? '始まりの日付を入れてください' : null) },
    { key: 'end_date', label: '終わり（退職・異動・卒業。続いていれば空欄）', type: 'date', check: (x, a) => (x && a.start_date && x < a.start_date ? '始まりより前になっています' : null) },
    { key: 'summary', label: '何をしたか・何を学んだか', type: 'textarea', full: true },
    { key: 'achievements', label: '成果・活動・誇れること', type: 'textarea', full: true },
    { key: 'learnings', label: '学び・教訓', type: 'textarea', full: true }, { key: 'skills', label: '身についたスキル', type: 'tags', full: true },
    { key: 'satisfaction', label: '満足度', type: 'range', min: 1, max: 10 },
  ]
  return html`<${FormModal} title=${`${L(v0.kind).title}を${isNew ? '追加' : '編集'}`} wide value=${v0} onClose=${onClose} fields=${fields}
    onSave=${row => {
      const r = { ...row, org: (row.org || '').trim(), role: (row.role || '').trim() }
      // 同じ会社で「現在」のままの役割があり、新しい役割があとから始まるなら、その前日で終わりにする（異動）
      if (isNew && r.kind === 'job' && r.start_date) for (const c of rows) if (c.id !== edit.id && kindOf(c) === 'job' && !c.end_date && normName(c.org) === normName(r.org) && c.start_date < r.start_date) api.update('ld_career', c.id, { end_date: dayKey(addDays(keyToDate(r.start_date), -1)) })
      isNew ? api.add('ld_career', r) : api.update('ld_career', edit.id, r)
    }}
    onDelete=${!isNew ? () => removeCareer(rows, edit) : null} />`
}

// ライフライン：過去の出来事の「そのときの気持ち」を年齢でつなぎ、職歴の始まりを縦線で重ねる
function LifeLine({ s }) {
  const b = s.profile.birthday
  const pts = s.ld_events.filter(e => e.score != null && e.date < todayKey()).sort((a, c) => (a.date > c.date ? 1 : -1))
  const sub = '横軸＝年齢、縦軸＝そのときの気持ち（−5〜+5）。点線は経歴の「仕事の満足度」（1〜10 を −5〜+5 に）、縦線は職歴の始まり。山と谷の理由に、自分の大事にしているものが出ます'
  const work = b ? careerSatPoints(s.ld_career, d => round((keyToDate(d) - keyToDate(b)) / (365.25 * 864e5), 2)) : []
  if (!b || pts.length + work.length / 2 < 2) return html`<${Card} title="ライフライン（気持ちの浮き沈み）" sub=${sub}><${Empty} icon="〰️" text=${!b ? '設定で誕生日を入れると、年齢を横軸に描きます。' : '振り返り・棚卸で、過去の出来事に気持ちの点数（−5〜+5）をつけると曲線になります。'} action=${html`<button class="btn soft" onClick=${() => go(!b ? 'settings' : 'years', !b ? '' : 'curve')}>${!b ? '設定へ' : '振り返り・棚卸へ'}</button>`} /><//>`
  const bd = keyToDate(b)
  const ageF = d => round((keyToDate(d) - bd) / (365.25 * 864e5), 2)
  const data = pts.map(e => ({ x: ageF(e.date), y: e.score, e }))
  const xs = [...data, ...work].map(p => p.x), xMin = Math.min(...xs), xMax = Math.max(...xs)
  const refX = careerStints(s.ld_career).map(st => ({ x: ageF(st.start), label: st.org.length > 8 ? st.org.slice(0, 8) + '…' : st.org })).filter(r => r.x >= xMin && r.x <= xMax)
  const sgn = v => (v > 0 ? '+' : '') + v
  const series = [
    ...(data.length ? [{ name: 'そのときの気持ち（出来事）', color: 'var(--s1)', points: data, dots: true }] : []),
    ...(work.length ? [{ name: '仕事の満足度（経歴）', color: 'var(--s3)', points: work, width: 2.5, dash: '6 4' }] : []),
  ]
  return html`<${Card} title="ライフライン（気持ちの浮き沈み）" sub=${sub} right=${html`<button class="link" onClick=${() => go('years', 'curve')}>人生曲線を開く</button>`}>
    <${LineChart} height=${220} series=${series} refX=${refX} xFmt=${v => `${Math.round(v)}歳`} yFmt=${sgn} yTicks=${[-5, 0, 5]}
      tipFmt=${x => { const d = data.find(q => q.x === x), w = work.find(q => q.x === x)
        return html`${d && html`<b>${d.e.title}</b><div>${Math.floor(d.x)}歳・${fmtDate(d.e.date)}</div><div>気持ち ${sgn(d.y)}</div>`}${w && html`<div><b>${w.c.org}${w.c.role ? '・' + w.c.role : ''}</b></div><div>仕事の満足度 ${w.c.satisfaction}/10（${sgn(w.y)}）</div>`}` }} />
  <//>`
}

// 資格・免許（学びの「スコア・資格」から。合格にした試験と、点数のある試験の最高点）
function Certs({ s }) {
  const groups = useMemo(() => examGroups(s.ld_learn_entries || [], s.ld_learn_subjects || []), [s.ld_learn_entries, s.ld_learn_subjects])
  const passed = groups.filter(g => g.passed.length), scored = groups.filter(g => !g.passed.length && g.best != null)
  return html`<div class="section-h"><h2>資格・免許・スコア</h2><button class="link" onClick=${() => go('learn', 'scores')}>学びで記録する</button></div>
    ${!passed.length && !scored.length ? html`<p class="muted small" style="padding:0 2px">学びのロードマップで試験に「合格」や点数をつけると、ここに並びます（ジョブ・カードの「免許・資格」にあたります）。</p>` : html`
    <div class="card"><div class="card-b"><ul class="cr-certs">
      ${passed.map(g => { const e = g.passed[g.passed.length - 1]; return html`<li><span class="dot" style=${{ background: g.subject?.color || 'var(--good)' }}></span><b>${g.name}</b><small class="muted">合格 ${fmtDate(e.day || e.month)}</small></li>` })}
      ${scored.map(g => html`<li><span class="dot" style=${{ background: g.subject?.color || 'var(--s1)' }}></span><b>${g.name}</b><small class="muted">最高 ${g.best}${g.last ? `（最新 ${g.last.score}）` : ''}</small></li>`)}
    </ul></div></div>`}`
}

/* ================= スキル ================= */
export function CareerSkills({ s }) {
  const [edit, setEdit] = useState(null)
  const [learn, setLearn] = useState(null)
  const cats = groupBy(s.ld_skills, k => k.category || 'その他')
  const gap = [...s.ld_skills].filter(k => k.target_level > k.level).sort((a, b) => (b.target_level - b.level) - (a.target_level - a.level)).slice(0, 5)
  const Dots = ({ level, target }) => html`<span class="sk-dots">${[1, 2, 3, 4, 5].map(i => html`<i class=${cls(i <= level && 'on', i > level && i <= target && 'tg')}></i>`)}</span>`
  const views = sheetOf(s, 'kiso100')
  return html`
    <div class="section-h"><h2>保有スキル</h2><span class="muted small">●＝いまのレベル　◌＝目標まで（0〜5）</span><span style="flex:1"></span><button class="btn soft" onClick=${() => setEdit({ level: 2, target_level: 4 })}><${Icon} name="plus" size="15" /> スキルを追加</button></div>
    ${!s.ld_skills.length ? html`<${Empty} icon="🧰" text="専門・ヒューマン・テクノロジー・語学など、いまのレベルと目標レベル（0〜5）を入れて、伸ばすところを見える化します。" action=${html`<button class="btn" onClick=${() => setEdit({ level: 2, target_level: 4 })}>追加する</button>`} />` : html`
    <div class="grid g-2-1">
      <div class="grid g-2 cr-skcats">${Object.entries(cats).map(([c, ks]) => html`<${Card} title=${c}>
        <ul class="sk">${ks.map(k => html`<li onClick=${() => setEdit(k)}><span>${k.name}</span><${Dots} level=${k.level} target=${k.target_level} /><small class="muted">${k.level}/${k.target_level}</small></li>`)}</ul>
      <//>`)}</div>
      <${Card} title="伸ばしどころ" sub="目標とのギャップが大きい順。「学びへ」でロードマップに予定を置けます">
        ${gap.length ? html`<ul class="sk cr-gap">${gap.map(k => html`<li><span>${k.name}</span><b>+${k.target_level - k.level}</b><button class="btn soft small" onClick=${() => setLearn({ skill: k.name })}>学びへ</button></li>`)}</ul>` : html`<p class="muted">目標に届いています</p>`}
        <p class="hint">セカンドキャリアの案ごとに必要なスキルとの差は「セカンドキャリア」のタブで見られます。</p>
      <//>
    </div>`}
    <div class="grid g-2">
      <${CheckCard} s=${s} inst=${CHECKS.portable} />
      <${CheckCard} s=${s} inst=${CHECKS.kiso} />
    </div>
    <${Card} title="人生100年時代の3つの視点" sub="社会人基礎力を長い人生で活かすために、目的・学び・統合を書き出す（経済産業省「人生100年時代の社会人基礎力」の考え方から）">
      <div class="grid g-3 cr-3v">${KISO_VIEWS.map(([k, label, ph]) => html`<div class="q-item"><b>${label}</b><${InlineText} value=${views[k]} onSave=${v => saveSheet('kiso100', { [k]: v })} placeholder=${ph} /></div>`)}</div>
    <//>
    ${edit && html`<${FormModal} title=${edit.id ? 'スキルを編集' : 'スキルを追加'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[{ key: 'name', label: 'スキル', placeholder: '例：財務分析・英語・AI活用' }, { key: 'category', label: '分類', placeholder: '例：専門・ヒューマン・テクノロジー・語学' },
        { key: 'level', label: 'いまのレベル', type: 'range', min: 0, max: 5 }, { key: 'target_level', label: '目標レベル', type: 'range', min: 0, max: 5 }, { key: 'note', label: 'メモ', type: 'textarea', full: true }]}
      onSave=${row => (edit.id ? api.update('ld_skills', edit.id, row) : api.add('ld_skills', row))}
      onDelete=${edit.id ? () => api.remove('ld_skills', edit.id) : null} />`}
    ${learn && html`<${LearnModal} s=${s} skill=${learn.skill} why=${learn.why} onClose=${() => setLearn(null)} />`}
  `
}

// スキルの不足を、学びのロードマップの予定にする（テーマがなければ、そのスキル名でテーマを作る）
export function LearnModal({ s, skill, why, onClose }) {
  const subjects = (s.ld_learn_subjects || []).filter(x => !x.archived)
  const n = skill.replace(/[\s・]/g, '')
  const guess = subjects.find(x => n.includes(x.name.replace(/[\s・]/g, '')) || x.name.replace(/[\s・]/g, '').includes(n))
  const v0 = { subject_id: guess?.id || '__new', newName: skill, ym: toYm(addMonths(thisMonth(), 1)), title: `${skill}を伸ばす`, note: why || 'キャリアのスキル不足から' }
  const fields = [
    { key: 'title', label: '内容', full: true },
    { key: 'subject_id', label: 'テーマ（ロードマップの列）', type: 'select', options: [...subjects.map(x => [x.id, x.name]), ['__new', '＋ 新しいテーマを作る']] },
    { key: 'newName', label: '新しいテーマの名前', show: v => v.subject_id === '__new', check: (x, v) => (v.subject_id === '__new' && !String(x || '').trim() ? '名前を入れてください' : null) },
    { key: 'ym', label: '始める月', type: 'month' },
    { key: 'note', label: 'メモ', type: 'textarea', full: true },
  ]
  const save = async row => {
    let sid = row.subject_id
    if (sid === '__new') {
      const used = new Set(subjects.map(x => x.color))
      const sb = await api.add('ld_learn_subjects', { name: row.newName.trim(), color: SUBJECT_COLORS.find(c => !used.has(c)) || SUBJECT_COLORS[0], keywords: [], archived: false, note: 'キャリアのスキル不足から作成' })
      sid = sb.id
    }
    await api.add('ld_learn_entries', { subject_id: sid, month: parseYm(row.ym) || monthOf(todayKey()), day: null, kind: 'plan', title: row.title.trim() || `${skill}を伸ばす`, status: 'planned', important: false, score: null, passed: null, detail: '', goal_id: null, list_item_id: null, note: row.note || '', position: Date.now() })
    toast('学びのロードマップに置きました（学び → ロードマップ）')
  }
  return html`<${FormModal} title="学びのロードマップに置く" value=${v0} fields=${fields} onClose=${onClose} onSave=${save} saveLabel="ロードマップに置く" />`
}
