// リスク・DD：ライフ・デューデリジェンス（自動所見）・リスク台帳（ヒートマップ）・ストレステスト
import { html, useState, useMemo, todayKey, fmtDate, man, cls, round } from '../lib.js'
import { useStore, api, useLifelog, useHealth, useFin } from '../store.js'
import { Card, Tabs, PageHead, Empty, Pill, FormModal, useLocal, go, Stat } from '../ui.js'
import { Icon } from '../icons.js'
import { LineChart, manTick } from '../charts.js'
import { SCENARIOS, runScenario } from '../sim.js'
import { ddFindings, SEV, overallRating, insuranceYearly, learnPerWeek } from '../analysis.js'
import { useSim, useLogSummary, useLearnWeek, useExerciseTime } from '../derived.js'
import { crossInsights, mergeDD } from '../insights.js'
import { useWebHistory } from '../webhist.js'
import { quotesByCat } from '../quotes.js'

export const RISK_CATS = { health: '健康', career: '仕事・収入', money: 'お金', family: '家族', disaster: '災害・事故', home: '住まい', mind: '心', other: 'その他' }
const STATUS = { open: '未対応', mitigating: '対策中', done: '対応済み', accepted: '受け入れる' }
const TEMPLATES = [
  ['本人が病気・ケガで長期間働けなくなる', 'health', 2, 5, '就業不能・医療保障の確認、生活防衛資金', '健康診断の判定・睡眠時間'],
  ['本人が亡くなる（家族の生活費・教育費）', 'family', 1, 5, '遺族年金の目安と死亡保障の過不足を確認', ''],
  ['失業・大幅な減収', 'career', 2, 4, 'スキルの棚卸と社外ネットワーク、生活費の半年分', '業績・組織の変化'],
  ['スキルの陳腐化（AI・技術の変化）', 'career', 3, 3, '学び直しの時間を毎週確保', '自分の仕事のうち自動化された割合'],
  ['燃え尽き・メンタル不調', 'mind', 3, 4, '休む日を先に決める・相談先を持つ', '仕事時間・睡眠・習慣の達成率'],
  ['親の介護', 'family', 3, 4, '家族で役割と費用を話す。地域包括支援センターを調べる', '親の通院・外出頻度'],
  ['大地震などの自然災害', 'disaster', 3, 4, '地震保険・備蓄・家族の連絡方法と集合場所', ''],
  ['自動車事故・賠償', 'disaster', 1, 4, '個人賠償責任保険・自動車保険の補償額', ''],
  ['住宅ローン金利の上昇', 'money', 3, 3, '金利が1%上がったときの返済額を試算', '長期金利・基準金利'],
  ['インフレで生活費が増える', 'money', 3, 3, '収入・資産の一部をインフレに強い形で持つ', '物価上昇率'],
  ['株式市場の大きな下落', 'money', 3, 3, '数年分の生活費は値動きの小さい資産で', ''],
  ['教育費が想定より多くかかる', 'family', 3, 3, '進路ごとの費用を早めに試算・積立', '子どもの希望進路'],
  ['夫婦・家族関係の悪化', 'family', 2, 4, '話す時間を定期的に取る', '一緒に過ごす時間'],
  ['詐欺・サイバー被害（なりすまし・不正送金）', 'money', 2, 3, '二段階認証・パスワード管理・家族にも周知', ''],
  ['孤独・人間関係の希薄化', 'mind', 3, 3, '仕事以外のつながりを持つ', '友人と会う回数'],
  ['自分の健康寿命が短くなる（生活習慣病）', 'health', 3, 4, '運動・睡眠・食事・健診', '体重・血圧・歩数'],
]

export function Risk({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('risk.tab', 'dd')
  const t = sub || tab
  return html`<div class="page">
    <${PageHead} title="リスク・ライフDD" sub="財務デューデリジェンスのように、自分と家族の「いま」と「これから」を点検する" />
    <${Tabs} tabs=${[['dd', 'ライフDD（自動所見）'], ['cross', '複合評価（かけ合わせ）'], ['register', 'リスク台帳'], ['ins', '保険・保障'], ['stress', 'ストレステスト']]} value=${t} onChange=${k => { setTab(k); if (sub) go('risk') }} />
    ${t === 'dd' && html`<${DD} s=${s} />`}
    ${t === 'cross' && html`<${Cross} s=${s} />`}
    ${t === 'register' && html`<${Register} s=${s} />`}
    ${t === 'ins' && html`<${Policies} s=${s} />`}
    ${t === 'stress' && html`<${Stress} s=${s} />`}
  </div>`
}

function DD({ s }) {
  useLifelog()
  const health = useHealth()
  const sum = useLogSummary(s)
  const sim = useSim(s)
  const learn = useLearnWeek(s)
  const E = useExerciseTime(s)
  const exercise = useMemo(() => (E ? learnPerWeek(E, 28) : null), [E])
  const web = useWebHistory()
  const finReady = useFin()
  // 単線の所見に、複合評価（かけ合わせ）の視点を足して評価する
  const F = useMemo(() => mergeDD(ddFindings({ S: s, sum, health, sim, learn }), crossInsights({ S: s, sum, health, sim, learn, exercise, web, finReady })), [s, sum, health, sim, learn, exercise, web.days, finReady])
  const r = overallRating(F)
  const areas = [...new Set(F.map(f => f.area))]

  return html`
    <div class="grid g-1-2">
      <${Card} title="総合評価" class="dd-sum">
        <div class="rating big"><span class=${'grade g-' + r.grade.replace('+', 'p').replace('-', 'm')}>${r.grade}</span><div><b>${r.label}</b><small class="muted">${new Date().toLocaleDateString('ja-JP')} 時点・${F.length}件の所見</small></div></div>
        <ul class="sev-sum">${Object.entries(SEV).map(([k, v]) => html`<li class=${'sev-' + k}><span class="sev">${v.icon} ${v.label}</span><b>${F.filter(f => f.sev === k).length}</b></li>`)}</ul>
        <p class="hint">LifeLog（時間・習慣・タスク）、Studyplus（学びの時間）、ヘルスケア、バランスシート、キャッシュフロー、ライフバランスの自己評価、リスク台帳から、ルールに沿って自動で見つけた所見です。<b>「複合」</b>の所見は、複合評価（時間・お金・キャリア・保険のかけ合わせ）から加えたもので、総合評価にも入っています。1つの数字だけの所見のうち、かけ合わせで読み替えたもの（例：労働時間の長さ → 年収帯の中での位置）は置き換えています。</p>
        <${DDQuote} s=${s} />
      <//>
      <${Card} title="所見（Findings）" sub="重要度の高い順">
        ${!F.length ? html`<${Empty} icon="🔍" text="まだ所見がありません。LifeLog の記録・バランスシート・キャッシュフローの前提を入れると、点検できるようになります。" />` : areas.map(a => html`<div class="dd-area"><h4>${a}</h4><ul class="findings">
          ${F.filter(f => f.area === a).map(f => html`<li class=${'sev-' + f.sev}><span class="sev">${SEV[f.sev].icon} ${SEV[f.sev].label}</span><div><b>${f.cross && html`<span class="pill-x">複合</span>`}${f.title}</b><small>${f.evidence}</small>${f.hint && html`<p class="small muted">→ ${f.hint}</p>`}</div></li>`)}
        </ul></div>`)}
      <//>
    </div>`
}

/* ---------- 複合評価（かけ合わせ）：時間・お金・記録・キャリア・保険をかけ合わせた評価・コメント・問い ---------- */
const CSEV = { ...SEV, info: { label: '観察', icon: '◇' } }
function Cross({ s }) {
  useLifelog()
  const health = useHealth()
  const sum = useLogSummary(s)
  const sim = useSim(s)
  const learn = useLearnWeek(s)
  const E = useExerciseTime(s)
  const exercise = useMemo(() => (E ? learnPerWeek(E, 28) : null), [E])
  const web = useWebHistory()
  const finReady = useFin()
  const R = useMemo(() => crossInsights({ S: s, sum, health, sim, learn, exercise, web, finReady }), [s, sum, health, sim, learn, exercise, web.days, finReady])
  const set = s.profile.settings || {}
  const loading = !sum || !finReady || web.days == null || learn == null
  const [open, setOpen] = useLocal('risk.cross.open', {})
  return html`
    <div class="grid g-1-2">
      <${Card} title="全体のまとめ" class="dd-sum">
        <p class="cross-head">${R.headline}</p>
        ${R.strengths.length > 0 && html`<p class="small"><b>強み：</b>${R.strengths.join('・')}</p>`}
        ${R.top[0]?.question && html`<div class="cross-q"><span>いちばんの問い</span><p>${R.top[0].question}</p></div>`}
        ${loading && html`<p class="hint">${!sum ? 'LifeLog' : !finReady ? '家計簿' : web.days == null ? 'ブラウザの履歴' : 'Studyplus'} を読み込み中…（読み終わると項目が増えます）</p>`}
        <p class="hint">ライフDD の所見（1つずつの点検）と、ツインのスコアはそのまま。ここでは LifeLog・家計簿・給与の前提・資産・キャリア・保険・ブラウザの履歴をかけ合わせて、ひとつの数字では見えないことを点検します。業界の傾向・目安は一般論で、前提は下で変えられます。</p>
        <div class="form" style="margin-top:8px">
          <div class="field"><label>役職定年の年齢（前提）</label><div class="inp-u"><input type="number" min="45" max="65" value=${set.yakushokuAge ?? 55} onChange=${e => api.setting('yakushokuAge', Number(e.target.value) || 55)} /><span>歳</span></div></div>
          <div class="field"><label>役職定年での年収の減り方（前提）</label><div class="inp-u"><input type="number" min="0" max="80" value=${set.yakushokuCut ?? 30} onChange=${e => api.setting('yakushokuCut', Number(e.target.value))} /><span>%</span></div></div>
        </div>
      <//>
      <div class="stack">
        ${!R.items.length ? html`<${Card}><${Empty} icon="🧩" text="データが集まると、かけ合わせた評価が出ます。LifeLog・家計簿・給与の前提を入れてみましょう。" /><//>` : R.items.map(x => html`<div class=${'card cross sev-' + x.sev}>
          <div class="risk-h"><span class="sev">${CSEV[x.sev].icon} ${CSEV[x.sev].label}</span><small class="muted">${x.area}</small><span style="flex:1"></span>${x.go && html`<button class="link" onClick=${() => go(...x.go)}>開く</button>`}</div>
          <h4 class="cross-t">${x.title}</h4>
          ${x.portfolio && html`<${TimeBar} rows=${x.portfolio} />`}
          ${x.saw && html`<div class="saw">${x.saw.map(([k, v]) => html`<div><span>${k}</span><i><b style=${{ width: Math.round(v * 100) + '%', background: v < 0.35 ? 'var(--serious)' : v < 0.65 ? 'var(--s1)' : 'var(--good)' }}></b></i><small>${Math.round(v * 100)}</small></div>`)}</div>`}
          ${x.verdict && html`<p class="cross-v"><span>評価</span>${x.verdict}</p>`}
          <div class="ins-grid">${x.metrics.map(([k, v]) => html`<div><span>${k}</span>${v}</div>`)}</div>
          ${x.table && (() => { const ev = x.table.head[x.table.head.length - 1] === '評価', hd = ev ? x.table.head.slice(0, -1) : x.table.head
            return html`<div class="tbl-wrap"><table class="tbl cross-tbl"><thead><tr>${hd.map(h => html`<th>${h}</th>`)}</tr></thead><tbody>${x.table.rows.map((r, i) => html`<tr class=${cls(i === 0 && 'now', ev && 'has-ev')}>${(ev ? r.slice(0, -1) : r).map((c, j) => html`<td class=${j ? 'num' : ''}>${c}</td>`)}</tr>${ev && html`<tr class="ev-row"><td colspan=${hd.length}>${r[r.length - 1]}</td></tr>`}`)}</tbody></table></div>
            ${x.table.note && html`<p class="hint">${x.table.note}</p>`}` })()}
          <p class="cross-c">${x.comment}</p>
          ${x.question && html`<div class="cross-q"><span>問い</span><p>${x.question}</p></div>
          <div class="row-end"><span style="flex:1"></span><button class="link small" onClick=${() => setOpen({ ...open, [x.key]: !open[x.key] })}>${open[x.key] ? '答えを閉じる' : '答えを書く'}</button></div>`}
          ${x.question && open[x.key] && html`<textarea class="cross-a" rows="3" placeholder="思ったこと・決めたこと（自動で保存）" value=${set.crossNotes?.[x.key] || ''} onChange=${e => api.setting('crossNotes', { ...(set.crossNotes || {}), [x.key]: e.target.value })}></textarea>`}
        </div>`)}
      </div>
    </div>`
}
// 1週間168時間の帯
const TB_COLORS = ['var(--s1)', 'var(--s2)', 'var(--s7)', 'var(--s5)', 'var(--s3)', 'var(--s6)', 'var(--s8)', 'var(--text2)', 'var(--s4)', 'var(--muted2)', 'var(--line)']
function TimeBar({ rows }) {
  const tot = rows.reduce((a, r) => a + r[1], 0) || 1
  return html`<div class="timebar">${rows.map(([k, v], i) => v > 0 && html`<b style=${{ width: (v / tot * 100) + '%', background: TB_COLORS[i % TB_COLORS.length] }} title=${`${k} ${round(v, 1)}h`}></b>`)}</div>
    <ul class="timebar-l">${rows.map(([k, v], i) => v > 0.05 && html`<li><i style=${{ background: TB_COLORS[i % TB_COLORS.length] }}></i>${k} <b>${round(v, 1)}h</b></li>`)}</ul>`
}

// 総合評価の下の言葉（お金・リスク）：日ごとに1つ。前の日の言葉もさかのぼれて、心得に取り込める
function DDQuote({ s }) {
  const [off, setOff] = useState(0) // 0 = 今日、-1 = 昨日 …
  const pool = quotesByCat('money')
  const d = new Date(); d.setDate(d.getDate() + off)
  const q = pool[d.getDate() % pool.length]
  const taken = s.ld_quotes.some(x => x.kind === 'principle' && x.text === q.text)
  const take = () => { if (!taken) api.add('ld_quotes', { kind: 'principle', text: q.text, author: q.author, source: q.source || '', category: 'お金・リスク', pinned: false, note: `— ${q.author}${q.source ? ' ' + q.source : ''}` }) }
  return html`<div class="dd-quote">
    <div class="row-end">
      <span class="muted small">${off === 0 ? '今日の言葉' : `${d.getMonth() + 1}/${d.getDate()}の言葉`}</span>
      <span style="flex:1"></span>
      <button class="icon-btn" onClick=${() => setOff(off - 1)} aria-label="前の日の言葉" title="前の日の言葉"><${Icon} name="chevl" /></button>
      <button class="icon-btn" onClick=${() => setOff(0)} disabled=${off === 0} title="今日の言葉に戻る"><${Icon} name="refresh" /></button>
      <button class="icon-btn" onClick=${() => setOff(off + 1)} disabled=${off === 0} aria-label="次の日の言葉" title="次の日の言葉"><${Icon} name="chev" /></button>
    </div>
    <blockquote class="quote small"><p>${q.text}</p><footer>— ${q.author}${q.source && html`<span class="muted">　${q.source}</span>`}</footer></blockquote>
    <div class="row-end"><span style="flex:1"></span>
      <button class=${'btn small ' + (taken ? 'ghost' : 'soft')} onClick=${take} disabled=${taken}>🧭 ${taken ? '心得に取り込み済み' : '心得に取り込む'}</button>
    </div>
  </div>`
}

function Register({ s }) {
  const [edit, setEdit] = useState(null)
  const [tpl, setTpl] = useState(false)
  const [sel, setSel] = useState(null)
  const risks = s.ld_risks
  const shown = risks.filter(r => !sel || (r.likelihood === sel[0] && r.impact === sel[1])).sort((a, b) => b.likelihood * b.impact - a.likelihood * a.impact)
  const level = n => (n >= 15 ? 'hi' : n >= 8 ? 'mid' : 'lo')
  const have = new Set(risks.map(r => r.title))
  return html`
    <div class="toolbar"><span class="muted small">発生可能性 × 影響度（1〜5）。右上ほど優先して備える</span><span style="flex:1"></span>
      <button class="btn ghost" onClick=${() => setTpl(true)}>テンプレートから追加</button>
      <button class="btn" onClick=${() => setEdit({ likelihood: 3, impact: 3, status: 'open', category: 'other' })}><${Icon} name="plus" size="15" /> リスクを追加</button></div>
    ${!risks.length ? html`<${Empty} icon="🛡️" title="リスク台帳" text="病気・失業・介護・災害・金利・燃え尽きなど、起きたら困ることを書き出し、対策と「兆し（早期警戒指標）」を決めておきます。" action=${html`<button class="btn" onClick=${() => setTpl(true)}>よくあるリスクから選ぶ</button>`} />` : html`
    <div class="grid g-1-2">
      <${Card} title="リスクマップ" sub=${sel ? html`<button class="link" onClick=${() => setSel(null)}>絞り込みを解除</button>` : 'マスをクリックで絞り込み'}>
        <div class="heat">
          <div class="heat-y">影響度 →</div>
          <div class="heat-g">${[5, 4, 3, 2, 1].map(im => [1, 2, 3, 4, 5].map(lk => { const xs = risks.filter(r => r.likelihood === lk && r.impact === im && r.status !== 'done'); return html`<button class=${cls('hc', 'lv-' + level(lk * im), sel && sel[0] === lk && sel[1] === im && 'sel')} onClick=${() => setSel(sel && sel[0] === lk && sel[1] === im ? null : [lk, im])} title=${`可能性${lk}×影響${im}`}>${xs.length || ''}</button>` }))}</div>
          <div class="heat-x">発生可能性 →</div>
        </div>
        <div class="legend"><span><i class="lv-hi"></i>高（15以上）</span><span><i class="lv-mid"></i>中（8〜14）</span><span><i class="lv-lo"></i>低</span></div>
      <//>
      <div class="stack">${shown.map(r => html`<div class=${cls('card risk', r.status === 'done' && 'dim')} onClick=${() => setEdit(r)}>
        <div class="risk-h"><span class=${'score-b lv-' + level(r.likelihood * r.impact)}>${r.likelihood * r.impact}</span><b>${r.title}</b><span style="flex:1"></span><${Pill}>${RISK_CATS[r.category] || r.category}<//><${Pill}>${STATUS[r.status]}<//></div>
        ${r.mitigation && html`<div class="car-k"><span>対策</span><p>${r.mitigation}</p></div>`}
        ${r.indicator && html`<div class="car-k"><span>兆し</span><p>${r.indicator}</p></div>`}
        ${(() => { const ps = (s.ld_insurance_policies || []).filter(x => !x.archived && (x.risk_ids || []).includes(r.id)); return ps.length ? html`<div class="car-k"><span>保険</span><p>${ps.map(x => { const b = benefitSummary(x).slice(0, 2); return `${x.name}${b.length ? `（${b.join('・')}）` : ''}` }).join('・')}</p></div>` : null })()}
        ${r.review_date && html`<small class=${r.review_date < todayKey() ? 'neg' : 'muted'}>見直し日 ${fmtDate(r.review_date)}</small>`}
      </div>`)}</div>
    </div>`}
    ${tpl && html`<${FormModal} title="よくあるリスクから追加" value=${{}} saveLabel="選んだものを追加" onClose=${() => setTpl(false)} wide fields=${[]}
      extra=${(v, set) => html`<ul class="tpl">${TEMPLATES.map((t, i) => html`<li class=${have.has(t[0]) ? 'dim' : ''}><label class="check"><input type="checkbox" disabled=${have.has(t[0])} checked=${!!v['t' + i]} onChange=${e => set('t' + i, e.target.checked)} /> <b>${t[0]}</b></label><small class="muted">${RISK_CATS[t[1]]}・可能性${t[2]}×影響${t[3]}　${t[4]}</small></li>`)}</ul>`}
      onSave=${(out, v) => { const rows = TEMPLATES.filter((_, i) => v['t' + i]).map(t => ({ title: t[0], category: t[1], likelihood: t[2], impact: t[3], status: 'open', mitigation: t[4], indicator: t[5], note: '', review_date: null })); if (rows.length) api.addMany('ld_risks', rows) }} />`}
    ${edit && html`<${FormModal} title=${edit.id ? 'リスクを編集' : 'リスクを追加'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[{ key: 'title', label: 'リスク（起きたら困ること）', full: true }, { key: 'category', label: '分類', type: 'select', options: Object.entries(RISK_CATS) },
        { key: 'status', label: '状態', type: 'select', options: Object.entries(STATUS) },
        { key: 'likelihood', label: '発生可能性', type: 'range', min: 1, max: 5, hint: '1：まず起きない 〜 5：ほぼ確実' }, { key: 'impact', label: '影響度', type: 'range', min: 1, max: 5, hint: '1：小さい 〜 5：人生が大きく変わる' },
        { key: 'mitigation', label: '対策（減らす・移す・備える）', type: 'textarea', full: true }, { key: 'indicator', label: '兆し（早期警戒指標）', full: true, placeholder: '例：睡眠6h未満が2週間続く' },
        { key: 'review_date', label: '次に見直す日', type: 'date' }, { key: 'note', label: 'メモ', type: 'textarea', full: true }]}
      onSave=${row => (edit.id ? api.update('ld_risks', edit.id, row) : api.add('ld_risks', row))}
      onDelete=${edit.id ? () => api.remove('ld_risks', edit.id) : null} />`}`
}

/* ================= 保険・保障 ================= */
export const INS_TYPES = { life: '生命（死亡）', medical: '医療', cancer: 'がん', income: '就業不能・収入保障', nursing: '介護', pension: '個人年金・貯蓄', accident: '傷害（ケガ）', fire: '火災', earthquake: '地震', auto: '自動車', liability: '個人賠償', other: 'その他' }
// 保障の種類ごとに、入力欄を出す金額（主な種類と「ほかに含む保障」のどれかに当たれば出す。入力済みの欄はいつも出す）
const BENEFIT_FOR = {
  death_benefit: ['life', 'income', 'accident', 'auto', 'other'],
  disability_benefit: ['life', 'income', 'accident', 'auto', 'other'],
  hospital_daily: ['medical', 'cancer', 'accident', 'other'],
  surgery_benefit: ['medical', 'cancer', 'accident', 'other'],
  cancer_lump: ['cancer', 'medical', 'other'],
  illness_lump: ['medical', 'cancer', 'life', 'income', 'nursing', 'other'],
  pension_yearly: ['pension', 'nursing', 'other'], pension_start_age: ['pension', 'nursing', 'other'], pension_years: ['pension', 'nursing', 'other'],
  damage_benefit: ['fire', 'earthquake', 'auto', 'other'],
  liability_benefit: ['liability', 'auto', 'fire', 'accident', 'other'],
}
const insTypes = x => [x.type, ...(x.extra_types || []).filter(t => t !== x.type)]
const showFor = key => v => { const val = v[key]; if (val != null && val !== '') return true; const ts = insTypes(v); return BENEFIT_FOR[key].some(t => ts.includes(t)) }
const manY = v => `${Number(v).toLocaleString()}万円`
const has = v => v != null && v !== ''
// 年金の受け取り方（例：年60万円・65歳から10年間）
export const pensionText = x => has(x.pension_yearly) ? `年${manY(x.pension_yearly)}${has(x.pension_start_age) ? `・${x.pension_start_age}歳から` : ''}${has(x.pension_years) ? `${x.pension_years}年間` : '終身'}` : ''
// 保障の要点（リスク台帳などで1行で見せる）
export const benefitSummary = x => [
  has(x.death_benefit) && `死亡 ${manY(x.death_benefit)}`, has(x.disability_benefit) && `後遺障害 ${manY(x.disability_benefit)}`,
  has(x.hospital_daily) && `入院日額 ${Number(x.hospital_daily).toLocaleString()}円`, has(x.surgery_benefit) && `手術 ${manY(x.surgery_benefit)}`,
  has(x.cancer_lump) && `がん診断 ${manY(x.cancer_lump)}`, has(x.illness_lump) && `疾病一時金 ${manY(x.illness_lump)}`,
  has(x.pension_yearly) && `年金 ${pensionText(x)}`, has(x.damage_benefit) && `損害 ${manY(x.damage_benefit)}`, has(x.liability_benefit) && `賠償 ${manY(x.liability_benefit)}`,
].filter(Boolean)
const FREQ = { monthly: '月払い', yearly: '年払い', lump: '一時払い', done: '払込済み' }
const yen0 = v => (v == null || v === '' ? '' : `${Number(v).toLocaleString()}円`)
function Policies({ s }) {
  const [edit, setEdit] = useState(null)
  const pols = (s.ld_insurance_policies || []).filter(x => !x.archived)
  const yearly = pols.reduce((a, x) => a + insuranceYearly(x), 0)
  const death = pols.reduce((a, x) => a + Number(x.death_benefit || 0), 0)
  const hosp = pols.reduce((a, x) => a + Number(x.hospital_daily || 0), 0)
  const surrender = pols.reduce((a, x) => a + Number(x.surrender_value || 0), 0)
  const sumOf = k => pols.reduce((a, x) => a + Number(x[k] || 0), 0)
  const cancer = sumOf('cancer_lump'), illness = sumOf('illness_lump'), pension = sumOf('pension_yearly')
  const riskTitle = Object.fromEntries((s.ld_risks || []).map(r => [r.id, r.title]))
  const accName = Object.fromEntries(s.ld_accounts.map(a => [a.id, a.name]))
  return html`
    <div class="toolbar"><span class="muted small">入っている保険の内容を書いておく台帳。リスク台帳の「起きたら困ること」とつなぐと、ライフDD で保障の抜けを点検します</span><span style="flex:1"></span>
      <button class="btn" onClick=${() => setEdit({ type: 'life', premium_freq: 'monthly', risk_ids: [] })}><${Icon} name="plus" size="15" /> 保険を追加</button></div>
    ${!pols.length ? html`<${Empty} icon="☂️" title="保険・保障" text="生命・医療・がん・就業不能・介護・火災・地震・自動車・個人賠償など、契約している保険の保険金・保険料・期間を書いておきます。" action=${html`<button class="btn" onClick=${() => setEdit({ type: 'life', premium_freq: 'monthly', risk_ids: [] })}>最初の保険を追加</button>`} />` : html`
    <div class="stats">
      <${Stat} label="保険の数" value=${`${pols.length}件`} />
      <${Stat} label="年間の保険料" value=${`${Math.round(yearly).toLocaleString()}円`} sub=${`月あたり ${Math.round(yearly / 12).toLocaleString()}円`} />
      <${Stat} label="死亡保険金の合計" value=${`${death.toLocaleString()}万円`} />
      <${Stat} label="入院日額の合計" value=${`${hosp.toLocaleString()}円`} />
      ${cancer > 0 && html`<${Stat} label="がん診断一時金の合計" value=${manY(cancer)} />`}
      ${illness > 0 && html`<${Stat} label="疾病一時金の合計" value=${manY(illness)} sub="三大疾病・特定疾病など" />`}
      ${pension > 0 && html`<${Stat} label="個人年金の受取" value=${`年${manY(pension)}`} />`}
      <${Stat} label="解約返戻金の目安" value=${`${surrender.toLocaleString()}万円`} />
    </div>
    <div class="stack">${pols.map(x => html`<div class="card risk" onClick=${() => setEdit(x)}>
      <div class="risk-h"><b>${x.name}</b>${x.insurer && html`<small class="muted">${x.insurer}</small>`}<span style="flex:1"></span>${insTypes(x).map(t => html`<${Pill}>${INS_TYPES[t] || t}<//>`)}<${Pill}>${FREQ[x.premium_freq]}${x.premium ? ` ${yen0(x.premium)}` : ''}<//></div>
      <div class="ins-grid">
        ${x.insured && html`<div><span>被保険者</span>${x.insured}</div>`}${x.beneficiary && html`<div><span>受取人</span>${x.beneficiary}</div>`}
        ${has(x.death_benefit) && html`<div><span>死亡保険金</span>${manY(x.death_benefit)}</div>`}${has(x.disability_benefit) && html`<div><span>後遺障害・高度障害</span>${manY(x.disability_benefit)}</div>`}
        ${has(x.hospital_daily) && html`<div><span>入院日額</span>${yen0(x.hospital_daily)}</div>`}${has(x.surgery_benefit) && html`<div><span>手術給付金</span>${manY(x.surgery_benefit)}／回</div>`}
        ${has(x.cancer_lump) && html`<div><span>がん診断一時金</span>${manY(x.cancer_lump)}</div>`}${has(x.illness_lump) && html`<div><span>疾病一時金（三大疾病など）</span>${manY(x.illness_lump)}</div>`}
        ${has(x.pension_yearly) && html`<div><span>年金の受け取り</span>${pensionText(x)}</div>`}
        ${has(x.damage_benefit) && html`<div><span>損害の補償（物）</span>${manY(x.damage_benefit)}</div>`}${has(x.liability_benefit) && html`<div><span>賠償の補償</span>${manY(x.liability_benefit)}</div>`}
        ${x.paid_until && html`<div><span>払込終了</span>${fmtDate(x.paid_until)}</div>`}<div><span>保障</span>${x.coverage_end ? `${fmtDate(x.coverage_end)}まで` : '終身'}</div>
        ${x.surrender_value != null && html`<div><span>解約返戻金</span>${Number(x.surrender_value).toLocaleString()}万円${x.account_id ? `（バランスシート「${accName[x.account_id] || ''}」）` : ''}</div>`}
      </div>
      ${x.other_benefits && html`<div class="car-k"><span>保障の内容</span><p>${x.other_benefits}</p></div>`}
      ${(x.risk_ids || []).some(id => riskTitle[id]) && html`<div class="car-k"><span>備えるリスク</span><p>${x.risk_ids.map(id => riskTitle[id]).filter(Boolean).join('・')}</p></div>`}
      ${x.note && html`<div class="car-k"><span>メモ</span><p>${x.note}</p></div>`}
    </div>`)}</div>`}
    ${edit && html`<${FormModal} wide title=${edit.id ? '保険を編集' : '保険を追加'} value=${{ ...edit, ...Object.fromEntries((edit.risk_ids || []).map(id => ['r_' + id, true])) }} onClose=${() => setEdit(null)}
      fields=${[
        { key: 'name', label: '保険の名前', full: true, check: v => (!v ? '名前を入れてください' : null), placeholder: '例：終身保険（65歳払込）' },
        { key: 'insurer', label: '保険会社' }, { key: 'type', label: '種類', type: 'select', options: Object.entries(INS_TYPES) },
        { key: 'insured', label: '被保険者', placeholder: '本人・配偶者・子ども など' }, { key: 'beneficiary', label: '受取人' },
        { key: 'extra_types', label: 'ほかに含む保障（死亡と損害の両方がある、特約で医療もつく など）', type: 'custom', full: true,
          render: (val, set, all) => html`<div class="chips">${Object.entries(INS_TYPES).filter(([k]) => k !== all.type).map(([k, l]) => { const on = (val || []).includes(k); return html`<label class="check"><input type="checkbox" checked=${on} onChange=${() => set(on ? (val || []).filter(x => x !== k) : [...(val || []), k])} /> ${l}</label>` })}</div>` },
        { key: 'death_benefit', label: '死亡保険金', type: 'number', unit: '万円', min: 0, show: showFor('death_benefit') },
        { key: 'disability_benefit', label: '後遺障害・高度障害の保険金（死亡と別の額のとき）', type: 'number', unit: '万円', min: 0, show: showFor('disability_benefit') },
        { key: 'hospital_daily', label: '入院日額', type: 'number', unit: '円', min: 0, show: showFor('hospital_daily') },
        { key: 'surgery_benefit', label: '手術給付金（1回あたり）', type: 'number', unit: '万円', min: 0, step: 'any', show: showFor('surgery_benefit') },
        { key: 'cancer_lump', label: 'がん診断一時金', type: 'number', unit: '万円', min: 0, show: showFor('cancer_lump') },
        { key: 'illness_lump', label: '疾病の一時金（三大疾病・特定疾病など）', type: 'number', unit: '万円', min: 0, show: showFor('illness_lump') },
        { key: 'pension_yearly', label: '年金の受取額（1年あたり）', type: 'number', unit: '万円', min: 0, step: 'any', show: showFor('pension_yearly') },
        { key: 'pension_start_age', label: '受け取りを始める年齢', type: 'number', unit: '歳', min: 0, max: 120, show: showFor('pension_start_age') },
        { key: 'pension_years', label: '受け取る年数（終身なら空）', type: 'number', unit: '年', min: 1, show: showFor('pension_years') },
        { key: 'damage_benefit', label: '損害の補償（建物・家財・車など物の損害）', type: 'number', unit: '万円', min: 0, show: showFor('damage_benefit') },
        { key: 'liability_benefit', label: '賠償の補償（相手のケガや物への賠償）', type: 'number', unit: '万円', min: 0, show: showFor('liability_benefit') },
        { key: 'other_benefits', label: '保障の内容（特約・給付条件・上の欄にない給付など）', type: 'textarea', full: true },
        { key: 'premium', label: '保険料（1回分）', type: 'number', unit: '円', min: 0 }, { key: 'premium_freq', label: '払い方', type: 'select', options: Object.entries(FREQ) },
        { key: 'paid_until', label: '払込が終わる日', type: 'date' }, { key: 'coverage_end', label: '保障が終わる日（終身なら空）', type: 'date' },
        { key: 'surrender_value', label: '解約返戻金の目安', type: 'number', unit: '万円', min: 0 },
        { key: 'account_id', label: 'バランスシートの科目（解約返戻金を記録している科目）', type: 'select', nullable: true, options: [['', '（つながない）'], ...s.ld_accounts.filter(a => !a.archived).map(a => [a.id, a.name])] },
        { key: 'note', label: 'メモ', type: 'textarea', full: true },
      ]}
      extra=${(v, set) => html`<div class="field full"><label>この保険で備えるリスク（リスク台帳）</label>${(s.ld_risks || []).length ? html`<ul class="tpl">${s.ld_risks.map(r => html`<li><label class="check"><input type="checkbox" checked=${!!v['r_' + r.id]} onChange=${e => set('r_' + r.id, e.target.checked)} /> ${r.title}</label><small class="muted">${RISK_CATS[r.category] || ''}・影響${r.impact}</small></li>`)}</ul>` : html`<p class="muted small">リスク台帳がまだ空です。「リスク台帳」タブで追加すると、ここでつなげます。</p>`}</div>`}
      onSave=${(o, v) => { const row = { ...o, extra_types: (o.extra_types || []).filter(t => t !== o.type), account_id: o.account_id || null, risk_ids: (s.ld_risks || []).filter(r => v['r_' + r.id]).map(r => r.id) }; if (edit.id) api.update('ld_insurance_policies', edit.id, row); else api.add('ld_insurance_policies', { ...row, archived: false }) }}
      onDelete=${edit.id ? () => api.remove('ld_insurance_policies', edit.id) : null} />`}`
}

function Stress({ s }) {
  const sim = useSim(s)
  // 選んだシナリオに色の枠を割り当てて保持する（ほかを外しても色が変わらないように）。基本シナリオはいつも1色目
  const [pick, setPick] = useLocal('risk.stressPick2', { base: 1, combo: 2, disability: 3 })
  const ctx = sim.ctx
  const res = useMemo(() => SCENARIOS.map(sc => ({ sc, ...runScenario(sc, sim.plan, ctx, sim.initial) })), [sim])
  const base = res[0]
  const ra = s.profile.retire_age || 65
  const shown = res.filter(r => pick[r.sc.id])
  const toggle = id => {
    const n = { ...pick }
    if (n[id]) delete n[id]
    else {
      if (Object.keys(n).length >= 4) { const drop = Object.keys(n).find(k => k !== 'base'); delete n[drop] }
      const used = new Set(Object.values(n)); n[id] = id === 'base' ? 1 : [2, 3, 4, 5, 7, 8].find(c => !used.has(c))
    }
    setPick(n)
  }
  const colorOf = id => `var(--s${pick[id] || 1})`
  if (!s.profile.birthday) return html`<${Empty} text="誕生日を設定すると、ストレステストができます。" action=${html`<button class="btn soft" onClick=${() => go('settings')}>設定へ</button>`} />`
  return html`
    <p class="sub" style="margin:4px 0 12px">「もし◯◯が起きたら」を、いまのキャッシュフローの前提にぶつけて、資産がどこまで耐えられるかを見ます（想定の利回り一定・公的保障などは含めない保守的な試算）。</p>
    <${Card} title="資産残高の推移（シナリオ比較）" sub="表の行をクリックして、グラフに出すシナリオを選ぶ（最大4つ）">
      <${LineChart} height=${280} xFmt=${v => `${v}歳`} yFmt=${manTick} refX=${[{ x: ra, label: 'リタイア' }]}
        series=${shown.map(r => ({ name: r.sc.name, color: colorOf(r.sc.id), dash: r.sc.id === 'base' ? '' : '', points: r.rows.map(x => ({ x: x.age, y: x.assets })) }))}
        tipFmt=${x => html`<b>${x}歳</b>${shown.map(r => { const q = r.rows.find(y => y.age === x); return q ? html`<div><i class="ln" style=${{ background: colorOf(r.sc.id) }}></i>${r.sc.name}: ${man(q.assets)}</div>` : null })}`} />
    <//>
    <${Card} pad=${false} title="シナリオ別の結果">
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th></th><th>シナリオ</th><th class="num">${ra}歳時点の資産</th><th class="num">基本との差</th><th class="num">最も少ないとき</th><th class="num">資産が尽きる年齢</th></tr></thead>
        <tbody>${res.map(r => { const d = (r.atRetire ?? 0) - (base.atRetire ?? 0); return html`<tr class=${cls('click', pick[r.sc.id] && 'sel')} onClick=${() => toggle(r.sc.id)}>
          <td>${pick[r.sc.id] ? html`<i class="sw ln" style=${{ background: colorOf(r.sc.id) }}></i>` : html`<i class="sw off"></i>`}</td>
          <td><b>${r.sc.name}</b><small class="muted d-b">${r.sc.desc}</small></td>
          <td class=${cls('num', r.atRetire < 0 && 'neg')}>${man(r.atRetire)}</td>
          <td class=${cls('num', d < 0 && 'neg')}>${r.sc.id === 'base' ? '—' : man(d, { sign: true })}</td>
          <td class=${cls('num', r.min < 0 && 'neg')}>${man(r.min)}<small class="muted">（${r.minAge}歳）</small></td>
          <td class=${cls('num', r.dep && 'neg b')}>${r.dep ? `${r.dep}歳` : 'なし'}</td></tr>` })}</tbody>
      </table></div>
    <//>
    <p class="hint">弱いシナリオが見つかったら、「リスク台帳」に対策と兆しを書き、必要なら「お金・CF」の前提（生活防衛資金・保障・働き方）を見直します。</p>`
}
