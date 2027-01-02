// キャリア：自分を知る（目的・アイデンティティ・キャリア構成インタビュー・Will/Can/Must・アンカー・興味・価値観）と、適応力（アダプタビリティ・見えない資産・偶然を活かす力）
import { html, useState, cls, sgn } from '../lib.js'
import { api } from '../store.js'
import { Card, InlineText, Stars } from '../ui.js'
import { CHECKS, INTERVIEW, WORK_PURPOSES, VALUE_CARDS, sheetOf, saveSheet, kindOf, careerSkills, careerLines, bestJobs, roleName, normName } from '../career.js'
import { CheckCard } from './career-check.js'
import { CareerRef } from './career-ref.js'

/* ================= 自分を知る ================= */
export function CareerSelf({ s }) {
  return html`
    <div class="grid g-2">
      <${Purpose} s=${s} />
      <${Interview} s=${s} />
    </div>
    <${WillCanMust} s=${s} />
    <div class="grid g-2">
      <${CheckCard} s=${s} inst=${CHECKS.anchor} />
      <${CheckCard} s=${s} inst=${CHECKS.riasec} />
    </div>
    <${Values} s=${s} />`
}

function Purpose({ s }) {
  const p = sheetOf(s, 'purpose')
  const w = p.work || {}
  const top = WORK_PURPOSES.filter(([k]) => w[k]).sort((a, b) => w[b[0]] - w[a[0]]).slice(0, 3)
  const save = patch => saveSheet('purpose', patch)
  return html`<${Card} title="人生の目的・働く目的・アイデンティティ" sub="何のために生きて、何のために働くのか。迷ったときに戻ってくる場所">
    <div class="q-item"><b>人生の目的：人生を通して、何を大切にし、何を実現したい？</b><${InlineText} value=${p.life} onSave=${v => save({ life: v })} placeholder="例：家族と自分の健康を土台に、人が挑戦できる場をつくり続ける" /></div>
    <div class="q-item"><b>働く目的：それぞれ、どのくらい大事？（★1〜5）</b>
      <ul class="cr-wp">${WORK_PURPOSES.map(([k, l]) => html`<li><span>${l}</span><${Stars} value=${w[k] || 0} onChange=${v => save({ work: { ...w, [k]: v || 0 } })} /></li>`)}</ul>
      ${top.length > 0 && html`<p class="small">いちばん大事：<b>${top.map(x => x[1].replace(/（.*/, '')).join('・')}</b></p>`}
      <${InlineText} value=${p.workWhy} onSave=${v => save({ workWhy: v })} placeholder="ひとことで：私が働くのは…のため" />
    </div>
    <div class="q-item"><b>アイデンティティ：自分を一言で表すと「〇〇な人」？</b><${InlineText} multiline=${false} value=${p.identity} onSave=${v => save({ identity: v })} placeholder="例：散らかった状況を整理して、前に進める人" /></div>
    <div class="q-item"><b>会社名と肩書きを外したら、自分は何者？</b><${InlineText} value=${p.noTitle} onSave=${v => save({ noTitle: v })} placeholder="例：二児の親で、走る人で、AI を学ぶ人" /></div>
  <//>`
}

function Interview({ s }) {
  const a = sheetOf(s, 'interview')
  const save = patch => saveSheet('interview', patch)
  return html`<${Card} title="キャリア・インタビュー（5つの質問）" sub="好きなもの・憧れ・古い記憶には、自分の物語の手がかりがあります。答えたら、最後に「わたしの物語」をまとめます">
    ${INTERVIEW.map((x, i) => html`<div class="q-item"><b>${i + 1}. ${x.q}</b><span class="cr-rev">→ 見えてくるもの：${x.reveals}</span>${x.note && html`<span class="muted small">${x.note}</span>`}<${InlineText} value=${a[x.key]} onSave=${v => save({ [x.key]: v })} placeholder=${x.ph} /></div>`)}
    <div class="q-item cr-theme"><b>わたしの物語（ライフテーマ）</b><span class="muted small">憧れの人＝なりたい自分、好きな場＝活きる環境、物語＝次の筋書き、言葉＝自分への助言。つなげて1〜3行に</span>
      <${InlineText} class="big" value=${a.theme} onSave=${v => save({ theme: v })} placeholder="例：仲間を信じて立て直す人が、人の挑戦を後押しする場をつくる物語。合言葉は「やってみなはれ」" /></div>
    <p class="hint">参考：M.L.サビカス「キャリア構成インタビュー」。問いはこのアプリ独自の言い回しです。</p>
  <//>`
}

function WillCanMust({ s }) {
  const wcm = s.profile.settings?.wcm || {}
  const saveW = (k, v) => api.setting('wcm', { ...wcm, [k]: v })
  // 材料：Will＝満足度の高かった仕事、Can＝成果とスキル（低いレベルをつけたものは除く）、Must＝いまの役割の仕事
  const rows = s.ld_career, low = new Set(s.ld_skills.filter(k => k.level < 3).map(k => normName(k.name)))
  const refs = {
    will: bestJobs(rows).map(c => `${roleName(c)}（満足度 ${sgn(c.satisfaction)}）`),
    can: [...[...careerSkills(rows).values()].filter(k => !low.has(k.key)).sort((a, b) => b.years - a.years).map(k => k.name), ...careerLines(rows.filter(c => kindOf(c) === 'job'), 'achievements').map(x => x.text)],
    must: rows.filter(c => kindOf(c) === 'job' && !c.end_date && c.summary).map(c => c.summary),
  }
  return html`<${Card} title="Will / Can / Must" sub="やりたいこと・できること・求められること。3つが重なるところが、次のキャリアの軸">
    <div class="wcm">
      ${[['will', 'Will（やりたい）', 'var(--s1)'], ['can', 'Can（できる）', 'var(--s3)'], ['must', 'Must（求められる）', 'var(--s2)']].map(([k, l, c]) => html`<div class="wcm-c" style=${{ '--c': c }}><b>${l}</b><${InlineText} value=${wcm[k]} onSave=${v => saveW(k, v)} placeholder="クリックして書く" /><${CareerRef} items=${refs[k]} value=${wcm[k]} onAdd=${v => saveW(k, v)} /></div>`)}
    </div>
    <div class="q-item" style="margin-top:10px"><b>3つが重なるところ（次のキャリアの軸）</b><${InlineText} value=${wcm.core} onSave=${v => saveW('core', v)} placeholder="例：財務と現場の両方がわかる立場で、事業の立て直しを手伝う" /></div>
  <//>`
}

// 価値観カード：「大切」「ふつう」「大切でない」に仕分け、大切なものから5つを順に選ぶ
const VSTATE = { core: '大切', mid: 'ふつう', no: '大切でない' }
function Values({ s }) {
  const v = sheetOf(s, 'values')
  const cards = v.cards || {}, top = (v.top || []).filter(x => cards[x] === 'core')
  const [view, setView] = useState('all')
  const cycle = name => {
    const next = { undefined: 'core', core: 'mid', mid: 'no', no: undefined }[cards[name]]
    const c = { ...cards }; if (next) c[name] = next; else delete c[name]
    saveSheet('values', { cards: c, top: top.filter(x => c[x] === 'core') })
  }
  const star = name => saveSheet('values', { top: top.includes(name) ? top.filter(x => x !== name) : top.length < 5 ? [...top, name] : top })
  const up = i => { if (i < 1) return; const t = [...top]; [t[i - 1], t[i]] = [t[i], t[i - 1]]; saveSheet('values', { top: t }) }
  const custom = Object.keys(cards).filter(x => !VALUE_CARDS.includes(x))
  const [add, setAdd] = useState('')
  const all = [...VALUE_CARDS, ...custom]
  const shown = view === 'all' ? all : all.filter(x => (view === 'none' ? !cards[x] : cards[x] === view))
  const counts = { core: all.filter(x => cards[x] === 'core').length, mid: all.filter(x => cards[x] === 'mid').length, no: all.filter(x => cards[x] === 'no').length, none: all.filter(x => !cards[x]).length }
  const pv = s.profile.core_values || []
  const toVision = () => { const add = top.filter(x => !pv.includes(x)); if (add.length) api.saveProfile({ core_values: [...pv, ...add] }) }
  return html`<${Card} title="価値観カード" sub="カードを押すたびに「大切 → ふつう → 大切でない → 未分類」と変わります。大切なものから ☆ で5つ選び、順番をつけます"
    right=${html`<span class="muted small">${counts.core}枚が「大切」</span>`}>
    <div class="cr-top">
      <b>いちばん大切な5つ</b>
      ${top.length ? html`<ol>${top.map((x, i) => html`<li><span class="cr-rank">${i + 1}</span>${x}${i > 0 && html`<button class="icon-btn" title="順位を上げる" onClick=${() => up(i)}>↑</button>`}<button class="icon-btn" title="外す" onClick=${() => star(x)}>✕</button></li>`)}</ol>` : html`<span class="muted small">「大切」に仕分けたカードの ☆ を押すと、ここに並びます</span>`}
      ${top.length > 0 && top.some(x => !pv.includes(x)) && html`<button class="btn ghost small" onClick=${toVision}>夢・目標の「大切にしている価値観」に足す</button>`}
    </div>
    <div class="toolbar" style="margin:10px 0 8px"><div class="chips">${[['all', `すべて ${all.length}`], ['core', `大切 ${counts.core}`], ['mid', `ふつう ${counts.mid}`], ['no', `大切でない ${counts.no}`], ['none', `未分類 ${counts.none}`]].map(([k, l]) => html`<button class=${cls('chip', view === k && 'on')} onClick=${() => setView(k)}>${l}</button>`)}</div></div>
    <div class="vcards">${shown.map(x => html`<div class=${cls('vcard', cards[x] && 'v-' + cards[x])}>
      <button class="vc-b" onClick=${() => cycle(x)} title="押して仕分ける">${x}<small>${VSTATE[cards[x]] || '未分類'}</small></button>
      ${cards[x] === 'core' && html`<button class=${cls('vc-star', top.includes(x) && 'on')} onClick=${() => star(x)} title=${top.includes(x) ? '5つから外す' : '5つに入れる'} disabled=${!top.includes(x) && top.length >= 5}>${top.includes(x) ? '★' : '☆'}</button>`}
    </div>`)}</div>
    <div class="quick" style="margin-top:10px;max-width:420px"><input value=${add} placeholder="カードにない価値観を足す" onInput=${e => setAdd(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter' && !e.isComposing && add.trim()) { saveSheet('values', { cards: { ...cards, [add.trim()]: 'core' } }); setAdd('') } }} /><button class="btn soft" disabled=${!add.trim()} onClick=${() => { saveSheet('values', { cards: { ...cards, [add.trim()]: 'core' } }); setAdd('') }}>足す</button></div>
    <p class="hint">参考：キャリアカウンセリングで使われる価値観カードの考え方。カードの言葉はこのアプリ独自です。</p>
  <//>`
}

/* ================= 適応力 ================= */
export function CareerAdapt({ s }) {
  const n = sheetOf(s, 'assets3')
  const h = sheetOf(s, 'happen')
  return html`
    <p class="sub" style="margin:0 2px">長い人生では、仕事を変える・学び直す・移ることが何度か起きます。その力を測って、弱いところから手を入れます。半年に1回くらい答え直すと、変化が見えます。</p>
    <div class="grid g-2">
      <${CheckCard} s=${s} inst=${CHECKS.adapt} />
      <${CheckCard} s=${s} inst=${CHECKS.assets} />
    </div>
    <${Card} title="見えない資産の中身" sub="いま持っているものと、これから育てたいものを具体的に。キャリア資産（4つの面）にも並べられます">
      <div class="grid g-3 cr-3v">${CHECKS.assets.dims.map(d => html`<div class="q-item"><b>${d.label}</b><span class="muted small">${d.desc}</span>
        <${InlineText} value=${n[d.key + 'Have']} onSave=${v => saveSheet('assets3', { [d.key + 'Have']: v })} placeholder="いま持っているもの" />
        <${InlineText} value=${n[d.key + 'Grow']} onSave=${v => saveSheet('assets3', { [d.key + 'Grow']: v })} placeholder="これから育てたいもの" /></div>`)}</div>
    <//>
    <div class="grid g-2">
      <${CheckCard} s=${s} inst=${CHECKS.happen} />
      <${Card} title="偶然の棚卸し" sub="予想外の出来事が、あとでキャリアを動かすことがあります。最近の「たまたま」を書き留めておく">
        <div class="q-item"><b>最近あった、予想外の出会い・出来事は？</b><${InlineText} value=${h.event} onSave=${v => saveSheet('happen', { event: v })} placeholder="例：勉強会でたまたま隣の席になった人が、地方企業の再建をしていた" /></div>
        <div class="q-item"><b>そこから、どんな一歩を踏み出せる？</b><${InlineText} value=${h.next} onSave=${v => saveSheet('happen', { next: v })} placeholder="例：来月、現場を見学させてもらう" /></div>
        <div class="q-item"><b>これまでで、偶然が人生を変えた出来事は？</b><${InlineText} value=${h.past} onSave=${v => saveSheet('happen', { past: v })} placeholder="例：配属先がたまたま新規事業で、企画の面白さを知った" /></div>
      <//>
    </div>`
}
