// 人脈：つながりの棚卸。誰と・どこで・どれくらい近く・最後にいつ連絡したかを並べて、偏りと疎遠になった関係を見える化する
// 計算は ../network.js。データは ld_contacts（1人＝1行）と ld_contact_touches（やりとりの記録）
import { html, useState, useMemo, todayKey, fmtDate, cls, dayKey, keyToDate, isEnter } from '../lib.js'
import { useStore, api, toast } from '../store.js'
import { Card, Tabs, PageHead, Modal, Stat, FormModal, useLocal, go, Empty, InlineText } from '../ui.js'
import { Columns, CellGrid, Meter } from '../charts.js'
import { Icon } from '../icons.js'
import { FamilyTab } from './network-family.js'
import { MetPlaces, metPlaces } from './met-people.js'
import {
  LAYERS, layerOf, DOMAINS, DOMAIN, domainOf, SPHERES, AGES, AREAS, ENERGY, INTENTS, ROLES, ROLE, TOUCH_KINDS, TOUCH, CADENCES,
  STATUS, STATUS_ORDER, BUCKETS, bucketOf, assessAll, findings, summary, toReach, draftCandidates, nextBirthday, agoText, cadText, normName,
} from '../network.js'

const TABS = [['map', 'まとめ'], ['list', '一覧'], ['distance', '疎遠度'], ['balance', '偏り'], ['log', 'やりとり'], ['family', '家系図'], ['reflect', '棚卸の問い']]
const pctText = x => (x == null ? '—' : `${Math.round(x * 100)}%`)

export function Network({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('net.tab', 'map')
  const t = TABS.some(x => x[0] === sub) ? sub : tab
  const today = todayKey()
  const list = useMemo(() => assessAll(s, today), [s.ld_contacts, s.ld_contact_touches, today])
  const [edit, setEdit] = useState(null)
  const [touch, setTouch] = useState(null)
  const [bulk, setBulk] = useState(false)
  const [draft, setDraft] = useState(false)
  const ctx = { s, list, today, onEdit: c => setEdit(c), onTouch: ids => setTouch({ ids }), onBulk: () => setBulk(true), onDraft: () => setDraft(true) }
  return html`<div class="page net-page">
    <${PageHead} title="人脈" sub="つながりを棚卸しして、近さ・偏り・疎遠になった関係を見える化する場所"
      right=${html`<button class="btn ghost small" onClick=${() => setTouch({ ids: [] })}>やりとりを記録</button><button class="btn small" onClick=${() => setEdit({})}><${Icon} name="plus" size="16" /> 人を追加</button>`} />
    <${Tabs} tabs=${TABS} value=${t} onChange=${k => { setTab(k); if (sub) go('network') }} />
    ${t === 'map' && html`<${Overview} ...${ctx} />`}
    ${t === 'list' && html`<${ListTab} ...${ctx} />`}
    ${t === 'distance' && html`<${DistanceTab} ...${ctx} />`}
    ${t === 'balance' && html`<${BalanceTab} ...${ctx} />`}
    ${t === 'log' && html`<${LogTab} ...${ctx} />`}
    ${t === 'family' && html`<${FamilyTab} s=${s} onEditContact=${c => setEdit(c)} />`}
    ${t === 'reflect' && html`<${ReflectTab} s=${s} />`}
    ${edit && html`<${ContactModal} value=${edit} s=${s} list=${list} onClose=${() => setEdit(null)} />`}
    ${touch && html`<${TouchModal} ids=${touch.ids} s=${s} list=${list} onClose=${() => setTouch(null)} />`}
    ${bulk && html`<${BulkModal} s=${s} onClose=${() => setBulk(false)} />`}
    ${draft && html`<${DraftModal} s=${s} onClose=${() => setDraft(false)} />`}
  </div>`
}

/* ---------- 小さな部品 ---------- */
const StatusPill = ({ st, title }) => { const x = STATUS[st]; return html`<span class="net-st" title=${title || x.desc}><i style=${{ background: x.color }}></i>${x.label}</span>` }
const lastText = a => (a.last ? html`${fmtDate(a.last)} <span class="muted small">${agoText(a.days)}</span>` : html`<span class="muted">不明</span>`)
const ratioText = a => (a.ratio == null ? '' : a.ratio < 1 ? `目安の${Math.round(a.ratio * 100)}%` : `目安の${Math.round(a.ratio * 10) / 10}倍`)

function StartButtons({ s, onEdit, onBulk, onDraft }) {
  const n = draftCandidates(s).length
  return html`<div class="row-end net-start">
    <button class="btn" onClick=${() => onEdit({})}><${Icon} name="plus" size="16" /> 1人ずつ追加</button>
    <button class="btn soft" onClick=${onBulk}>名前を並べてまとめて追加</button>
    ${n > 0 && html`<button class="btn soft" onClick=${onDraft}>家族・誕生日の予定から下書き（${n}人）</button>`}
  </div>`
}

/* ================= まとめ ================= */
function Overview({ s, list, today, onEdit, onTouch, onBulk, onDraft }) {
  const act = list.filter(a => !a.c.ended)
  const sm = summary(list, today)
  const fs = useMemo(() => findings(list, today), [list, today])
  const reach = toReach(list)
  const bdays = act.map(a => ({ a, b: nextBirthday(a.c, s, today, 30) })).filter(x => x.b).sort((x, y) => x.b.days - y.b.days).slice(0, 6)
  const cands = draftCandidates(s)
  if (!act.length) return html`<${Card}>
    <${Empty} icon="🤝" title="まだ誰もいません"
      text="分野ごと（家族・学校・今の職場・前の職場・社外・地域・趣味）に、思い浮かぶ人を書き出すところから始めます。近さ（ダンバーの層）と最後に会った時期を入れると、偏りと疎遠になった関係が見えてきます。" />
    <${StartButtons} s=${s} onEdit=${onEdit} onBulk=${onBulk} onDraft=${onDraft} />
  <//>`
  return html`
    <div class="stats">
      <${Stat} label="棚卸した人" value=${`${sm.n}人`} sub=${`近しい人（仲間まで）${sm.close}人`} onClick=${() => go('network', 'list')} />
      <${Stat} label="近しい人の手入れ" value=${pctText(sm.keptRate)} sub="仲間までの層で、目安の間隔内の人" onClick=${() => go('network', 'distance')} />
      <${Stat} label="間があいた・疎遠" value=${`${sm.lapsed}人`} sub=${`ほかに休眠（3年以上）${sm.dormant}人`} onClick=${() => go('network', 'distance')} />
      <${Stat} label="社外のつながり" value=${pctText(sm.outRate)} sub="仕事のつながりのうち今の会社の外" onClick=${() => go('network', 'balance')} />
      <${Stat} label="この1年でやりとり" value=${`${sm.touched12}人`} sub="やりとりを記録した人" onClick=${() => go('network', 'log')} />
      <${Stat} label="新しいつながり" value=${`${sm.newOnes}人`} sub="去年・今年に知り合った人" onClick=${() => go('network', 'balance')} />
    </div>
    <div class="grid g-2-1">
      <${Card} title="つながりの地図" sub="内側ほど近い人（ダンバーの層）。扇の広さは分野の人数、点の色は最後の連絡からの間隔。点を押すと編集">
        <${NetworkMap} list=${act} onPick=${a => onEdit(a.c)} />
      <//>
      <div class="net-col">
        <${Card} title="気づき" sub="偏り・手入れ・疎遠から自動で">
          <${Findings} items=${fs} />
        <//>
        <${Card} title="いま連絡したい人" sub="近い層ほど・目安の間隔を過ぎているほど上に。「また会いたい」の人も">
          ${reach.length ? html`<ul class="net-reach">${reach.map(a => html`<li>
            <button class="net-name" onClick=${() => onEdit(a.c)}><b>${a.c.name}</b><small class="muted">${layerOf(a.c.layer).label}・${domainOf(a.c.domain).label}</small></button>
            <span class="small">${a.last ? agoText(a.days) : '不明'}<${StatusPill} st=${a.st} /></span>
            <button class="btn soft small" onClick=${() => onTouch([a.c.id])}>連絡した</button>
          </li>`)}</ul>` : html`<p class="muted small">目安の間隔を過ぎた近しい人はいません。</p>`}
        <//>
        ${bdays.length > 0 && html`<${Card} title="誕生日が近い人" sub="30日以内。久しぶりの連絡のきっかけに">
          <ul class="mini-list">${bdays.map(({ a, b }) => html`<li class="net-bd"><button class="link" onClick=${() => onEdit(a.c)}>${a.c.name}</button><span class="muted small">${fmtDate(b.date, false)}（${b.days ? `あと${b.days}日` : '今日'}）・最後の連絡 ${a.last ? agoText(a.days) : '不明'}</span></li>`)}</ul>
        <//>`}
      </div>
    </div>
    ${cands.length > 0 && html`<div class="card setup"><div><b>家族・誕生日の予定から${cands.length}人の下書きを作れます</b><p class="sub">設定の家族と、世の中の予定に取り込んだ誕生日のうち、まだ人脈にいない人です。</p></div><button class="btn soft" onClick=${onDraft}>下書きを見る</button></div>`}`
}

function Findings({ items }) {
  if (!items.length) return html`<p class="muted small">目立った偏りはありません。</p>`
  const icon = { warn: '!', info: 'i', good: '✓' }
  return html`<ul class="net-find">${items.map(f => html`<li class=${'lv-' + f.level}><span class="net-fi" aria-label=${f.level === 'warn' ? '手を打ちたい' : f.level === 'good' ? 'よい' : '知っておく'}>${icon[f.level]}</span><span>${f.text}</span></li>`)}</ul>`
}

/* ---------- つながりの地図（同心円 × 分野の扇） ---------- */
const MAP = { W: 760, H: 600, cx: 380, cy: 300, R: [0, 54, 106, 160, 212, 258] }
function NetworkMap({ list, onPick }) {
  const [hv, setHv] = useState(null)
  const { W, H, cx, cy, R } = MAP
  const geo = useMemo(() => {
    const dk = a => (DOMAIN[a.c.domain] ? a.c.domain : 'other')
    const counts = {}; for (const a of list) counts[dk(a)] = (counts[dk(a)] || 0) + 1
    const doms = DOMAINS.filter(d => counts[d.key])
    const minA = Math.min(0.3, (Math.PI * 2) / Math.max(1, doms.length))
    const raw = doms.map(d => Math.max((counts[d.key] / list.length) * Math.PI * 2, minA))
    const k = (Math.PI * 2) / raw.reduce((x, y) => x + y, 0)
    let a0 = -Math.PI / 2
    const secs = doms.map((d, i) => { const span = raw[i] * k, sec = { d, n: counts[d.key], a0, a1: a0 + span }; a0 += span; return sec })
    const pts = []
    const ord = a => STATUS_ORDER.indexOf(a.st)
    for (const sec of secs) for (const L of LAYERS) {
      const ppl = list.filter(a => dk(a) === sec.d.key && (Number(a.c.layer) || 4) === L.n).sort((x, y) => ord(x) - ord(y) || String(x.c.name).localeCompare(String(y.c.name), 'ja'))
      if (!ppl.length) continue
      const r0 = L.n === 1 ? 28 : R[L.n - 1] + 9, r1 = R[L.n] - 9
      const rows = []; for (let r = r1; r >= r0 - 0.1; r -= 13) rows.push(r)
      if (!rows.length) rows.push((r0 + r1) / 2)
      const span = sec.a1 - sec.a0
      const cap = rows.map(r => Math.max(1, Math.floor((span * r - 6) / 13)))
      const capT = cap.reduce((x, y) => x + y, 0)
      // 行ごとの人数：入りきるなら外側の行から順に詰め、入りきらなければ容量に比例して重ねる
      let left = ppl.length
      const per = rows.map((_, i) => { const n = ppl.length <= capT ? Math.min(cap[i], left) : (i === rows.length - 1 ? left : Math.round(ppl.length * cap[i] / capT)); left -= n; return Math.max(0, n) })
      let j = 0
      rows.forEach((r, i) => {
        const n = per[i]; if (!n) return
        const pad = Math.min(span / 2, 7 / r), use = span - pad * 2
        for (let q = 0; q < n && j < ppl.length; q++, j++) {
          const ang = sec.a0 + pad + (n === 1 ? use / 2 : (use * (q + 0.5)) / n)
          pts.push({ a: ppl[j], x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r })
        }
      })
    }
    return { secs, pts }
  }, [list])
  const lbl = sec => {
    const m = (sec.a0 + sec.a1) / 2, r = R[5] + 16, x = cx + Math.cos(m) * r, y = cy + Math.sin(m) * r + 4
    const c = Math.cos(m), anchor = c > 0.25 ? 'start' : c < -0.25 ? 'end' : 'middle'
    return html`<text x=${x} y=${y + (Math.sin(m) > 0.8 ? 8 : Math.sin(m) < -0.8 ? -4 : 0)} text-anchor=${anchor} class="lbl">${sec.d.label}<tspan class="n"> ${sec.n}</tspan></text>`
  }
  const P = (ang, r) => [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r]
  const counts = {}; for (const a of list) counts[a.st] = (counts[a.st] || 0) + 1
  const move = (e, a) => { const box = e.currentTarget.closest('.net-map').getBoundingClientRect(); setHv({ a, x: e.clientX - box.left, y: e.clientY - box.top, w: box.width }) }
  return html`<div class="net-map" onMouseLeave=${() => setHv(null)}>
    <svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${`つながりの地図：${list.length}人`}>
      ${[5, 4, 3, 2, 1].map(n => html`<circle cx=${cx} cy=${cy} r=${R[n]} class=${'band b' + (n % 2)} />`)}
      ${geo.secs.length > 1 && geo.secs.map(sec => { const [x1, y1] = P(sec.a0, 20), [x2, y2] = P(sec.a0, R[5]); return html`<line x1=${x1} y1=${y1} x2=${x2} y2=${y2} class="sec" />` })}
      ${geo.secs.map(lbl)}
      ${LAYERS.map(L => html`<text x=${cx} y=${cy + R[L.n] - 3} text-anchor="middle" class="lyr">${L.n} ${L.label}</text>`)}
      <circle cx=${cx} cy=${cy} r="17" class="me" /><text x=${cx} y=${cy + 4} text-anchor="middle" class="me-t">自分</text>
      ${geo.pts.map(p => html`<g class="pt" onMouseMove=${e => move(e, p.a)} onClick=${() => onPick(p.a)}>
        <circle cx=${p.x} cy=${p.y} r="9" fill="transparent" />
        <circle cx=${p.x} cy=${p.y} r="5.5" class=${cls('dot', hv?.a === p.a && 'on')} fill=${STATUS[p.a.st].color} />
      </g>`)}
    </svg>
    ${hv && html`<div class="tip" style=${{ left: hv.x > hv.w * 0.6 ? undefined : hv.x + 14, right: hv.x > hv.w * 0.6 ? hv.w - hv.x + 14 : undefined, top: Math.max(0, hv.y - 10) }}>
      <b>${hv.a.c.name}</b>
      <div class="muted">${domainOf(hv.a.c.domain).label}・${layerOf(hv.a.c.layer).n} ${layerOf(hv.a.c.layer).label}${hv.a.c.org ? `・${hv.a.c.org}` : ''}</div>
      <div><i style=${{ background: STATUS[hv.a.st].color, borderRadius: '50%' }}></i>${STATUS[hv.a.st].label}</div>
      <div>最後の連絡：${hv.a.last ? `${fmtDate(hv.a.last)}（${agoText(hv.a.days)}）` : '不明'}</div>
      <div class="muted">目安 ${cadText(hv.a.cad)}ごと${hv.a.ratio != null ? `・${ratioText(hv.a)}` : ''}</div>
    </div>`}
    <div class="legend net-legend">${['fresh', 'due', 'over', 'cold', 'dormant', 'unknown'].filter(k => counts[k]).map(k => html`<span title=${STATUS[k].desc}><i style=${{ background: STATUS[k].color, borderRadius: '50%' }}></i>${STATUS[k].label} ${counts[k]}</span>`)}</div>
    <p class="hint">目安の間隔は近さで決まります（支えの輪 2週間・親しい人 1か月・仲間 3か月・友人 1年・顔見知り 2年）。人ごとに変えられます。</p>
  </div>`
}

/* ================= 一覧 ================= */
function ListTab({ s, list, today, onEdit, onTouch, onBulk, onDraft }) {
  // キャリアの経歴の「人脈 〇人」から来たときは、その会社・学校で絞り込んでおく
  const [q, setQ] = useState(() => { const x = sessionStorage.getItem('ld:net.q') || ''; sessionStorage.removeItem('ld:net.q'); return x })
  const [dom, setDom] = useLocal('net.dom', 'all')
  const [lay, setLay] = useLocal('net.layer', 'all')
  const [st, setSt] = useLocal('net.st', 'all')
  const [sort, setSort] = useLocal('net.sort', 'need')
  const [ended, setEnded] = useState(false)
  const qn = normName(q)
  const rows = list.filter(a => (ended ? a.c.ended : !a.c.ended) && (dom === 'all' || a.c.domain === dom) && (lay === 'all' || String(a.c.layer) === lay) && (st === 'all' || a.st === st)
    && (!qn || [a.c.name, a.c.org, a.c.field, a.c.how_met, a.c.note, ...(a.c.tags || []), ...metPlaces(s, a.c).map(x => x.label)].some(x => normName(x).includes(qn))))
  const byName = (x, y) => String(x.c.name).localeCompare(String(y.c.name), 'ja')
  const sorters = {
    need: (x, y) => STATUS_ORDER.indexOf(x.st) - STATUS_ORDER.indexOf(y.st) || (y.ratio ?? -1) - (x.ratio ?? -1) || byName(x, y),
    last: (x, y) => (y.days ?? 1e9) - (x.days ?? 1e9) || byName(x, y),
    layer: (x, y) => (Number(x.c.layer) || 4) - (Number(y.c.layer) || 4) || byName(x, y),
    name: byName,
  }
  rows.sort(sorters[sort] || sorters.need)
  const all = list.filter(a => !a.c.ended)
  const nD = k => all.filter(a => a.c.domain === k).length
  if (!list.length) return html`<${Card}><${Empty} icon="🤝" title="まだ誰もいません" text="1人ずつでも、名前を並べてまとめてでも入れられます。" /><${StartButtons} s=${s} onEdit=${onEdit} onBulk=${onBulk} onDraft=${onDraft} /><//>`
  return html`
    <div class="toolbar net-tools">
      <div class="search"><input type="search" placeholder="名前・所属・メモで探す" value=${q} onInput=${e => setQ(e.target.value)} /></div>
      <select value=${dom} onChange=${e => setDom(e.target.value)} aria-label="分野"><option value="all">すべての分野</option>${DOMAINS.filter(d => nD(d.key)).map(d => html`<option value=${d.key} selected=${dom === d.key}>${d.label}（${nD(d.key)}）</option>`)}</select>
      <select value=${lay} onChange=${e => setLay(e.target.value)} aria-label="近さ"><option value="all">すべての近さ</option>${LAYERS.map(L => html`<option value=${String(L.n)} selected=${lay === String(L.n)}>${L.n} ${L.label}</option>`)}</select>
      <select value=${st} onChange=${e => setSt(e.target.value)} aria-label="状態"><option value="all">すべての状態</option>${['fresh', 'due', 'over', 'cold', 'dormant', 'unknown'].map(k => html`<option value=${k} selected=${st === k}>${STATUS[k].icon} ${STATUS[k].label}</option>`)}</select>
      <select value=${sort} onChange=${e => setSort(e.target.value)} aria-label="並べ方"><option value="need" selected=${sort === 'need'}>連絡したい順</option><option value="last" selected=${sort === 'last'}>最後の連絡が古い順</option><option value="layer" selected=${sort === 'layer'}>近い順</option><option value="name" selected=${sort === 'name'}>名前順</option></select>
      <label class="check small"><input type="checkbox" checked=${ended} onChange=${e => setEnded(e.target.checked)} /> 関係を終えた人</label>
      <span style="flex:1"></span>
      <button class="btn ghost small" onClick=${onBulk}>まとめて追加</button>
      ${draftCandidates(s).length > 0 && html`<button class="btn ghost small" onClick=${onDraft}>下書き</button>`}
      <button class="btn small" onClick=${() => onEdit({})}><${Icon} name="plus" size="16" /> 人を追加</button>
    </div>
    <${Card} pad=${false} title=${`${rows.length}人`} sub="行を押すと編集。「連絡した」で今日のやりとりを記録">
      <div class="tbl-wrap"><table class="tbl net-tbl">
        <thead><tr><th>名前</th><th>分野</th><th>近さ</th><th>最後の連絡</th><th>状態</th><th>目安</th><th>役割</th><th></th></tr></thead>
        <tbody>${rows.map(a => html`<tr class="click" onClick=${() => onEdit(a.c)}>
          <td><b>${a.c.name}</b>${a.c.intent === 'revive' && html` <span class="pill" title="また会いたい">↺ また会いたい</span>`}${a.c.intent === 'grow' && html` <span class="pill" title="もっと深めたい">↑ 深めたい</span>`}${a.c.org && html`<div class="muted small">${a.c.org}${a.c.field ? `・${a.c.field}` : ''}</div>`}</td>
          <td class="nowrap">${domainOf(a.c.domain).label}</td>
          <td class="nowrap">${layerOf(a.c.layer).n} ${layerOf(a.c.layer).label}</td>
          <td class="nowrap">${lastText(a)}</td>
          <td class="nowrap"><${StatusPill} st=${a.st} title=${ratioText(a)} /></td>
          <td class="nowrap small">${cadText(a.cad)}${a.c.cadence_days ? '' : html`<span class="muted">（層）</span>`}</td>
          <td class="small">${(a.c.roles || []).map(r => ROLE[r]?.replace(/（.*/, '')).filter(Boolean).join('・')}</td>
          <td class="nowrap"><button class="btn soft small" onClick=${e => { e.stopPropagation(); onTouch([a.c.id]) }}>連絡した</button></td>
        </tr>`)}</tbody>
      </table></div>
      ${!rows.length && html`<p class="muted small" style="padding:14px">条件に合う人はいません。</p>`}
    <//>`
}

/* ================= 疎遠度 ================= */
function DistanceTab({ list, onEdit, onTouch }) {
  const act = list.filter(a => !a.c.ended)
  const [sel, setSel] = useState(null) // { layer, bucket }
  const mx = {}; let max = 0
  for (const a of act) { const k = `${Number(a.c.layer) || 4}:${bucketOf(a.days)}`; (mx[k] ||= []).push(a); max = Math.max(max, mx[k].length) }
  const beyond = (L, b) => b.lo != null && b.lo >= L.cadence
  const cellBg = (L, b, n) => {
    if (!n) return 'transparent'
    const p = Math.round(14 + (n / Math.max(1, max)) * 56)
    const base = b.key === 'y3p' ? 'var(--muted)' : b.key === 'na' ? 'var(--muted2)' : beyond(L, b) ? 'var(--serious)' : 'var(--s1)'
    return `color-mix(in oklab, ${base} ${p}%, var(--surface))`
  }
  const picked = sel ? (mx[`${sel.layer}:${sel.bucket}`] || []) : act.filter(a => a.st === 'over' || a.st === 'cold').sort((x, y) => (Number(x.c.layer) || 4) - (Number(y.c.layer) || 4) || y.ratio - x.ratio)
  const dormant = act.filter(a => a.st === 'dormant').sort((x, y) => (x.c.intent === 'revive' ? -1 : 0) - (y.c.intent === 'revive' ? -1 : 0) || (Number(x.c.layer) || 4) - (Number(y.c.layer) || 4))
  const selTitle = sel ? `${layerOf(sel.layer).label} × ${BUCKETS.find(b => b.key === sel.bucket).label}（${picked.length}人）` : `目安の間隔を過ぎた人（${picked.length}人）`
  if (!act.length) return html`<${Card}><${Empty} icon="🧭" title="まだ誰もいません" text="人を追加して、最後に会った時期を入れると、近さごとの疎遠度が出ます。" /><//>`
  return html`
    <${Card} title="近さ × 最後の連絡からの間隔" sub="数字は人数。青は目安の間隔の内、橙は目安を過ぎている（近い層ほど、右に行くほど手を打ちたい）。マスを押すと、その人たちを下に並べます">
      <div class="tbl-wrap"><table class="net-mx">
        <thead><tr><th></th>${BUCKETS.map(b => html`<th>${b.label}</th>`)}<th class="num">計</th></tr></thead>
        <tbody>${LAYERS.map(L => { const tot = act.filter(a => (Number(a.c.layer) || 4) === L.n).length; return html`<tr>
          <th class="net-mx-l"><b>${L.n} ${L.label}</b><small class="muted">目安 ${cadText(L.cadence)}ごと</small></th>
          ${BUCKETS.map(b => { const n = (mx[`${L.n}:${b.key}`] || []).length, on = sel?.layer === L.n && sel?.bucket === b.key
            return html`<td class=${cls(n && 'click', on && 'on', n && beyond(L, b) && 'warn')} style=${{ background: cellBg(L, b, n) }} title=${n ? `${L.label}・${b.label}：${n}人${beyond(L, b) ? '（目安を過ぎている）' : ''}` : ''} onClick=${() => n && setSel(on ? null : { layer: L.n, bucket: b.key })}>${n || ''}</td>` })}
          <td class="num">${tot}</td></tr>` })}</tbody>
      </table></div>
      <div class="legend" style="margin-top:8px"><span><i style=${{ background: 'color-mix(in oklab, var(--s1) 50%, var(--surface))' }}></i>目安の間隔の内</span><span><i style=${{ background: 'color-mix(in oklab, var(--serious) 50%, var(--surface))' }}></i>目安を過ぎている</span><span><i style=${{ background: 'color-mix(in oklab, var(--muted) 50%, var(--surface))' }}></i>休眠（3年以上）</span><span>色が濃いほど人数が多い</span></div>
    <//>
    <div class="grid g-2">
      <${Card} title=${selTitle} sub=${sel ? 'もう一度マスを押すと戻ります' : '近い層から。疎遠度＝最後の連絡からの日数 ÷ 目安の間隔'} right=${sel && html`<button class="link" onClick=${() => setSel(null)}>目安を過ぎた人に戻す</button>`}>
        <${PeopleRows} rows=${picked} onEdit=${onEdit} onTouch=${onTouch} />
      <//>
      <${Card} title=${`休眠したつながり（${dormant.length}人）`} sub="3年以上連絡していない人。連絡し直すと、今のつながりより新しい見方をくれることが多いと言われます。気になる人は「また会いたい」に">
        ${dormant.length ? html`<ul class="net-rows">${dormant.map(a => html`<li>
          <button class="net-name" onClick=${() => onEdit(a.c)}><b>${a.c.name}</b><small class="muted">${domainOf(a.c.domain).label}・${a.last ? `${a.last.slice(0, 4)}年（${agoText(a.days)}）` : ''}</small></button>
          <button class=${cls('chip', a.c.intent === 'revive' && 'on')} onClick=${() => api.update('ld_contacts', a.c.id, { intent: a.c.intent === 'revive' ? 'keep' : 'revive' })}>↺ また会いたい</button>
          <button class="btn soft small" onClick=${() => onTouch([a.c.id])}>連絡した</button>
        </li>`)}</ul>` : html`<p class="muted small">休眠したつながりはありません（最後の連絡が不明な人は数えていません）。</p>`}
      <//>
    </div>`
}

function PeopleRows({ rows, onEdit, onTouch }) {
  if (!rows.length) return html`<p class="muted small">該当する人はいません。</p>`
  return html`<ul class="net-rows">${rows.slice(0, 60).map(a => html`<li>
    <button class="net-name" onClick=${() => onEdit(a.c)}><b>${a.c.name}</b><small class="muted">${layerOf(a.c.layer).label}・${domainOf(a.c.domain).label}・${a.last ? agoText(a.days) : '最後の連絡は不明'}</small></button>
    <span class="net-ratio" title=${ratioText(a)}>${a.ratio != null ? html`<${Meter} value=${Math.min(a.ratio, 3)} max=${3} thin color=${STATUS[a.st].color} /><small>${ratioText(a)}</small>` : html`<${StatusPill} st=${a.st} />`}</span>
    <button class="btn soft small" onClick=${() => onTouch([a.c.id])}>連絡した</button>
  </li>`)}</ul>${rows.length > 60 ? html`<p class="muted small">ほか${rows.length - 60}人（一覧のタブで絞り込めます）</p>` : ''}`
}

/* ================= 偏り ================= */
function ShareBar({ parts, unknown }) {
  const tot = parts.reduce((t, p) => t + p.n, 0)
  if (!tot) return html`<p class="muted small">まだ入力がありません${unknown ? `（未入力 ${unknown}人）` : ''}。人を編集すると入れられます。</p>`
  return html`<div class="net-share">
    <div class="net-share-bar" role="img" aria-label=${parts.filter(p => p.n).map(p => `${p.label} ${p.n}人`).join('、')}>${parts.filter(p => p.n).map(p => html`<i style=${{ flex: p.n, background: p.color }} title=${`${p.label}：${p.n}人（${Math.round(p.n / tot * 100)}%）`}></i>`)}</div>
    <div class="legend">${parts.map(p => html`<span><i style=${{ background: p.color }}></i>${p.label} <b>${p.n}</b><span class="muted">${tot ? ` ${Math.round(p.n / tot * 100)}%` : ''}</span></span>`)}${unknown ? html`<span class="muted">未入力 ${unknown}人</span>` : ''}</div>
  </div>`
}
const seq = (base, steps) => steps.map(p => `color-mix(in oklab, ${base} ${p}%, var(--surface))`)

function BalanceTab({ s, list, today }) {
  const act = list.filter(a => !a.c.ended)
  if (!act.length) return html`<${Card}><${Empty} icon="⚖️" title="まだ誰もいません" text="人を追加すると、分野・近さ・年代・住んでいる所・役割の偏りが見えます。" /><//>`
  const n = act.length
  const Y = Number(today.slice(0, 4))
  // 分野
  const doms = DOMAINS.map(d => { const ppl = act.filter(a => a.c.domain === d.key); return { d, n: ppl.length, close: ppl.filter(a => Number(a.c.layer) <= 3).length } }).filter(x => x.n).sort((x, y) => y.n - x.n)
  const dmax = Math.max(1, ...doms.map(x => x.n))
  const sph = SPHERES.map(([k, l], i) => ({ key: k, label: l, n: act.filter(a => domainOf(a.c.domain).sphere === k).length, color: ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--muted2)'][i] }))
  const by = (field, opts, colors) => ({ parts: opts.map(([k, l], i) => ({ key: k, label: l, n: act.filter(a => a.c[field] === k).length, color: colors[i] })), unknown: act.filter(a => !a.c[field]).length })
  const ages = by('age_band', AGES, [...seq('var(--s2)', [85, 50]), 'var(--muted2)', ...seq('var(--s1)', [50, 85])])
  const areas = by('area', AREAS, seq('var(--s7)', [90, 65, 42, 24]))
  const energy = by('energy', ENERGY, ['var(--s1)', 'var(--muted2)', 'var(--s2)'])
  // 層
  let cum = 0
  const layers = LAYERS.map(L => { const k = act.filter(a => (Number(a.c.layer) || 4) === L.n).length; cum += k; return { L, k, cum } })
  // 役割
  const roles = ROLES.map(([k, l]) => ({ k, l, ppl: act.filter(a => (a.c.roles || []).includes(k)) }))
  // 3つのネットワーク（アイバーラ）
  const strategic = act.filter(a => (a.c.roles || []).some(r => r === 'sponsor' || r === 'mentor' || r === 'connector'))
  const nets = [
    { label: '業務のネットワーク', n: act.filter(a => a.c.domain === 'work').length, desc: '今の仕事を回すための社内の人。放っておいても育つ' },
    { label: '個人のネットワーク', n: act.filter(a => domainOf(a.c.domain).sphere === 'out').length, desc: '社外で自分を伸ばす人（前の職場・業界・学びの仲間）。紹介や助言をくれる' },
    { label: '戦略のネットワーク', n: strategic.length, desc: 'これからの方向や機会につながる人（メンター・引き上げてくれる人・つなぐ人）。意識しないと育たない' },
  ]
  // 知り合った年（5年ごと）
  const known = act.filter(a => a.c.met_year)
  const yMin = known.length ? Math.floor(Math.min(...known.map(a => a.c.met_year)) / 5) * 5 : Y
  const bins = []; for (let y = yMin; y <= Y; y += 5) bins.push({ x: y, label: `${y}〜`, value: known.filter(a => a.c.met_year >= y && a.c.met_year < y + 5).length })
  return html`
    <div class="grid g-2">
      <${Card} title="どこでのつながりか" sub="濃い部分は近しい人（仲間まで）。1つの場所に偏ると、その場所を離れたときに一度に細ります">
        <ul class="net-bars">${doms.map(x => html`<li title=${`${x.d.label}：${x.n}人（うち近しい人 ${x.close}人）`}>
          <span>${x.d.label}</span>
          <span class="net-bar">${x.close > 0 && html`<i style=${{ width: `${x.close / dmax * 100}%`, background: 'var(--s1)' }}></i>`}${x.n > x.close && html`<i style=${{ width: `${(x.n - x.close) / dmax * 100}%`, background: 'color-mix(in oklab, var(--s1) 32%, var(--surface))' }}></i>`}</span>
          <b>${x.n}</b><small class="muted">${Math.round(x.n / n * 100)}%</small>
        </li>`)}</ul>
        <div class="legend" style="margin-top:8px"><span><i style=${{ background: 'var(--s1)' }}></i>近しい人（仲間まで）</span><span><i style=${{ background: 'color-mix(in oklab, var(--s1) 32%, var(--surface))' }}></i>友人・知人・顔見知り</span></div>
        ${DOMAINS.filter(d => !doms.some(x => x.d.key === d.key)).length > 0 && html`<p class="hint">まだいない分野：${DOMAINS.filter(d => !doms.some(x => x.d.key === d.key)).map(d => d.label).join('・')}</p>`}
      <//>
      <${Card} title="近さの層（ダンバーの層）" sub="人が無理なく保てる関係の数の目安。内側の層ほど少なく、会う回数は多い">
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>層</th><th class="num">人数</th><th class="num">内側からの合計</th><th class="num">目安（合計）</th><th>連絡の目安</th></tr></thead>
          <tbody>${layers.map(({ L, k, cum }) => html`<tr><td><b>${L.n} ${L.label}</b><div class="muted small">${L.desc}</div></td><td class="num">${k}</td><td class="num">${cum}</td><td class="num">${L.guide}</td><td class="nowrap small">${cadText(L.cadence)}ごと</td></tr>`)}</tbody>
        </table></div>
        <p class="hint">ダンバーの研究では、近い順に約5人・15人・50人・150人の層があるとされます（数は内側を含めた合計）。棚卸では全員を書く必要はなく、内側の層から埋めるのがおすすめです。</p>
      <//>
    </div>
    <div class="grid g-2">
      <${Card} title="仕事と暮らし・社内と社外" sub="キャリア資産と同じ見方。会社を離れても残るのは社外と暮らしのつながり">
        <${ShareBar} parts=${sph} />
        <div class="row-end"><button class="btn soft small" onClick=${() => go('career', 'assets')}>キャリア資産へ</button></div>
      <//>
      <${Card} title="3つのネットワーク" sub="H.アイバーラの見方。多くの人は戦略のネットワークが足りないと言われます">
        <ul class="net-three">${nets.map(x => html`<li><b>${x.n}<small>人</small></b><div><span class="b">${x.label}</span><p class="muted small">${x.desc}</p></div></li>`)}</ul>
      <//>
    </div>
    <div class="grid g-3">
      <${Card} title="年代" sub="自分から見て。似た人ばかりになりやすいのは自然なこと"><${ShareBar} ...${ages} /><//>
      <${Card} title="住んでいる所" sub="すぐ会える人と、遠くの人"><${ShareBar} ...${areas} /><//>
      <${Card} title="会ったあとの気持ち" sub="元気をもらう人と、疲れることが多い人"><${ShareBar} ...${energy} /><//>
    </div>
    <div class="grid g-2">
      <${Card} title="関係の役割" sub="誰がどんな役割を担ってくれているか。点線はまだいない役割">
        <div class="net-roles">${roles.map(r => html`<div class=${cls('net-role', !r.ppl.length && 'none')} title=${r.ppl.map(a => a.c.name).join('、')}><b>${r.ppl.length}</b><span>${r.l}</span>${r.ppl.length > 0 && html`<small class="muted">${r.ppl.slice(0, 3).map(a => a.c.name).join('、')}${r.ppl.length > 3 ? ' ほか' : ''}</small>`}</div>`)}</div>
      <//>
      <${Card} title="知り合った年" sub=${`5年ごとの人数（知り合った年を入れた${known.length}人）。右端が低いと、つながりが固まり始めています`}>
        ${known.length ? html`<${Columns} data=${bins} height=${170} integer yFmt=${v => v} tipFmt=${d => html`<b>${d.x}〜${Math.min(d.x + 4, Y)}年${d.x + 4 > Y ? '（途中）' : ''}</b><div>${d.value}人</div>${known.filter(a => a.c.met_year >= d.x && a.c.met_year < d.x + 5).slice(0, 8).map(a => html`<div class="muted">・${a.c.name}</div>`)}`} />` : html`<p class="muted small">人を編集して「知り合った年」を入れると出ます。</p>`}
      <//>
    </div>`
}

/* ================= やりとり ================= */
function LogTab({ s, list, today, onEdit, onTouch }) {
  const touches = s.ld_contact_touches || []
  const byId = useMemo(() => new Map((s.ld_contacts || []).map(c => [c.id, c])), [s.ld_contacts])
  const t0 = keyToDate(today)
  const months = Array.from({ length: 24 }, (_, i) => { const d = new Date(t0.getFullYear(), t0.getMonth() - 23 + i, 1); return dayKey(d).slice(0, 7) })
  const byM = {}; for (const t of touches) { const m = t.date.slice(0, 7); (byM[m] ||= []).push(t) }
  const data = months.map(m => ({ x: m, label: `${Number(m.slice(5))}月`, value: (byM[m] || []).length, ppl: [...new Set((byM[m] || []).map(t => byId.get(t.contact_id)?.name).filter(Boolean))] }))
  const m12 = months.slice(-12)
  const gridRows = list.filter(a => !a.c.ended && (Number(a.c.layer) <= 2 || a.touches.some(t => t.date.slice(0, 7) >= m12[0])))
    .sort((x, y) => (Number(x.c.layer) || 4) - (Number(y.c.layer) || 4) || String(x.c.name).localeCompare(String(y.c.name), 'ja')).slice(0, 40)
    .map(a => { const cnt = m => a.touches.filter(t => t.date.slice(0, 7) === m).length; return { label: a.c.name, right: a.touches.filter(t => t.date.slice(0, 7) >= m12[0]).length || '', cells: m12.map(m => { const k = cnt(m); return { key: m, v: k ? Math.min(1, 0.25 + k / 4) : null, title: `${m.slice(0, 4)}年${Number(m.slice(5))}月：${k ? `${k}回` : 'なし'}` } }) } })
  const recent = [...touches].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.created_at || '').localeCompare(a.created_at || ''))).slice(0, 60)
  return html`
    <div class="toolbar"><p class="sub" style="margin:0">会った・話した・メッセージしたを記録すると、最後の連絡と疎遠度が自動で新しくなります。</p><span style="flex:1"></span><button class="btn small" onClick=${() => onTouch([])}><${Icon} name="plus" size="16" /> やりとりを記録</button></div>
    <${Card} title="月ごとのやりとり" sub="直近2年。記録した回数（1人と1回で1件）">
      <${Columns} data=${data} height=${170} integer yFmt=${v => v} every=${3} tipFmt=${d => html`<b>${d.x.slice(0, 4)}年${d.label}</b><div>${d.value}回・${d.ppl.length}人</div>${d.ppl.slice(0, 8).map(x => html`<div class="muted">・${x}</div>`)}`} />
    <//>
    <${Card} title="誰と、いつ" sub="直近12か月。近しい人（親しい人まで）と、この1年にやりとりした人（近い順に40人まで）。濃いほど回数が多い。右の数字は12か月の回数">
      ${gridRows.length ? html`<div class="tbl-wrap"><${CellGrid} rows=${gridRows} cols=${m12} colLabel=${(m, i) => (i === 0 || m.endsWith('-01') ? `${m.slice(2, 4)}/${Number(m.slice(5))}` : `${Number(m.slice(5))}`)} cell=${22} /></div>` : html`<p class="muted small">まだ記録がありません。</p>`}
    <//>
    <${Card} pad=${false} title="最近のやりとり" sub=${touches.length ? `全部で${touches.length}件（新しい60件）` : ''}>
      ${recent.length ? html`<div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>日付</th><th>人</th><th>どうやって</th><th>メモ</th><th></th></tr></thead>
        <tbody>${recent.map(t => { const c = byId.get(t.contact_id); return html`<tr>
          <td class="nowrap">${fmtDate(t.date)}</td>
          <td class="nowrap">${c ? html`<button class="link" onClick=${() => onEdit(c)}>${c.name}</button>` : html`<span class="muted">（消した人）</span>`}</td>
          <td class="nowrap">${TOUCH[t.kind] || t.kind}</td><td class="small">${t.note}</td>
          <td><button class="icon-btn" aria-label="この記録を消す" onClick=${() => { if (confirm('この記録を消しますか？')) api.remove('ld_contact_touches', t.id) }}>✕</button></td>
        </tr>` })}</tbody>
      </table></div>` : html`<p class="muted small" style="padding:14px">まだ記録がありません。上の「やりとりを記録」か、一覧の「連絡した」から入れられます。</p>`}
    <//>`
}

/* ================= 棚卸の問い ================= */
const QUESTIONS = [
  ['first3', '困ったとき、真っ先に連絡する3人は誰ですか。その人たちは、いまのあなたの状況を知っていますか'],
  ['energize', '会うと元気になるのに、しばらく会っていない人は誰ですか'],
  ['newyear', 'この1年で新しく知り合って、刺激をもらった人は誰ですか。どこで出会いましたか'],
  ['different', '自分とは違う業界・世代・考え方の人で、話を聞いてみたい人は誰ですか'],
  ['broker', 'あなたが人と人をつないだことは。これからつなげそうな2人は'],
  ['future', '在りたい姿（キャリア）に向けて、知り合っておきたい人・出ておきたい場は'],
  ['thanks', 'お世話になったのに、お礼や近況を伝えられていない人は'],
  ['distance', '距離を置いたほうがいい関係、会う頻度を変えたい関係は'],
]
const FRAMES = [
  ['ダンバーの層', 'R.ダンバー', '人が保てる関係は、近い順に約5・15・50・150人の層になり、内側ほど会う回数が多い → 近さ・目安の間隔'],
  ['関係は会わないと薄れる', 'S.G.B.ロバーツ と R.ダンバー', '友人の近さは、会う回数が減ると親族より早く薄れる。手間をかけると薄れ方がゆるやかになる → 疎遠度'],
  ['休眠したつながり', 'D.Z.レヴィン、J.ウォルター、J.K.マーニガン', '3年以上連絡のない関係に連絡し直すと、今のつながりより新しい見方を早くもらえることが多い → 休眠・また会いたい'],
  ['弱いつながりの強さ', 'M.グラノヴェッター', '新しい情報や機会は、親しい人より、違う場所にいる知り合いから届きやすい → 分野の偏り'],
  ['3つのネットワーク', 'H.アイバーラ', '業務・個人・戦略の3つ。放っておくと似た人ばかりの「楽なネットワーク」になる → 3つのネットワーク'],
  ['人脈の棚卸', 'B.ウッツィ と S.ダンラップ', '自分で選んだ人は自分に似やすく、近くにいる人ばかりになりやすい。誰の紹介で知り合ったかもたどる → 知り合ったきっかけ・年代'],
  ['変身資産', 'L.グラットン と A.スコット『LIFE SHIFT』', '多様なネットワークは、次のキャリアに移る力になる → 社外のつながり・キャリア資産'],
  ['人脈ネットワークシート', '厚生労働省', '学校・親類・習い事・地域・趣味・友人など分野ごとに人を書き出す → 分野・まとめて追加'],
  ['個人向け CRM', 'Dex・Clay・Monica など', '人ごとに連絡の間隔を決めて、過ぎたら知らせる → 目安の間隔・いま連絡したい人'],
]
function ReflectTab({ s }) {
  const ans = s.profile.settings?.network?.answers || {}
  const save = (k, v) => api.setting('network', { ...(s.profile.settings?.network || {}), answers: { ...ans, [k]: v } })
  return html`
    <${Card} title="棚卸の問い" sub="答えを書くと、ここに残ります。思い浮かんだ人は「人を追加」で一覧へ">
      <ol class="net-q">${QUESTIONS.map(([k, q], i) => html`<li><span class="net-qn">${i + 1}</span><div><b>${q}</b><${InlineText} value=${ans[k]} placeholder="押して書く" onSave=${v => save(k, v)} /></div></li>`)}</ol>
    <//>
    <${Card} title="このボードで使っている考え方" sub="どれも出典の考え方を参考に、このアプリ用に言い換えたものです">
      <ul class="cr-fw net-fw">${FRAMES.map(([t, who, d]) => html`<li><b>${t}</b>（${who}）… ${d}</li>`)}</ul>
      <div class="row-end"><button class="btn soft small" onClick=${() => go('career', 'assets')}>キャリア資産へ</button><button class="btn soft small" onClick=${() => go('world')}>世の中の予定（誕生日）へ</button></div>
    <//>`
}

/* ================= 人の編集 ================= */
function RolesInput({ v, set }) {
  const cur = Array.isArray(v) ? v : []
  return html`<div class="chips">${ROLES.map(([k, l]) => html`<button type="button" class=${cls('chip', cur.includes(k) && 'on')} onClick=${() => set(cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k])}>${l}</button>`)}</div>`
}

function ContactModal({ value, s, list, onClose }) {
  const isNew = !value?.id
  const v = { name: '', domain: 'friend', layer: 4, org: '', field: '', how_met: '', met_year: null, age_band: '', area: '', energy: '', roles: [], intent: 'keep', cadence_days: null, last_contact: null, ended: false, tags: [], note: '', ...value }
  const Y = new Date().getFullYear()
  const fieldList = [...new Set((s.ld_contacts || []).map(c => c.field).filter(Boolean))]
  const a = !isNew ? list.find(x => x.c.id === v.id) : null
  const fields = [
    { key: 'name', label: '名前・呼び名', placeholder: '例：山田さん（大学のゼミ）', check: x => (!String(x || '').trim() ? '名前を入れてください' : null) },
    { key: 'domain', label: 'どこでのつながり', type: 'select', options: DOMAINS.map(d => [d.key, d.label]) },
    { key: 'layer', label: '近さ', type: 'select', numeric: true, options: LAYERS.map(L => [L.n, `${L.n} ${L.label}（${L.desc}）`]), hint: '目安：支えの輪 5人・親しい人まで 15人・仲間まで 50人・友人まで 150人' },
    { key: 'last_contact', label: '最後に会った・話した日', type: 'date', hint: 'だいたいでかまいません（2019年ごろなら 2019-01-01）。やりとりを記録すると、新しいほうを使います' },
    { key: 'cadence_days', label: '連絡したい間隔', type: 'select', numeric: true, options: x => [['', `近さの目安（${cadText(layerOf(x.layer).cadence)}ごと）`], ...CADENCES.map(([d, l]) => [d, `${l}ごと`])] },
    { key: 'intent', label: 'これから', type: 'select', options: INTENTS },
    { key: 'org', label: '会社・学校・所属', type: 'text', placeholder: '例：〇〇商事／△△大学', list: [...new Set([...(s.ld_career || []).map(c => c.org), ...(s.ld_contacts || []).map(c => c.org)].filter(Boolean))] },
    { key: 'field', label: '業界・分野', placeholder: '例：金融・IT・医療・教育', list: fieldList },
    { key: 'how_met', label: 'どこで・誰の紹介で知り合ったか', full: true, placeholder: '例：前の職場の同期の紹介／2019年の勉強会' },
    { key: 'met_year', label: '知り合った年', type: 'number', min: 1900, max: Y, placeholder: `例：${Y - 10}`, check: x => (x && (x < 1900 || x > Y) ? '年を確かめてください' : null) },
    { key: 'age_band', label: '年代（自分から見て）', type: 'select', options: [['', '—'], ...AGES] },
    { key: 'area', label: '住んでいる所', type: 'select', options: [['', '—'], ...AREAS] },
    { key: 'energy', label: '会ったあとの気持ち', type: 'select', options: [['', '—'], ...ENERGY] },
    { key: 'roles', label: 'この人との関係の役割（いくつでも）', type: 'custom', full: true, render: (x, set) => html`<${RolesInput} v=${x} set=${set} />` },
    { key: 'tags', label: 'タグ', type: 'tags', full: true },
    { key: 'note', label: 'メモ', type: 'textarea', full: true, placeholder: '近況・家族・好きなもの・次に話したいこと' },
    { key: 'ended', type: 'check', text: '関係を終えた・亡くなった（集計から外して、一覧の「関係を終えた人」に入れる）', full: true },
  ]
  const extra = () => !isNew && html`<${MetPlaces} s=${s} id=${v.id} /><${TouchHistory} c=${v} a=${a} />`
  return html`<${FormModal} wide title=${isNew ? '人を追加' : `${v.name}`} fields=${fields} value=${v} onClose=${onClose} extra=${extra}
    onSave=${out => { const row = { ...out, name: String(out.name).trim(), met_year: out.met_year ? Math.round(out.met_year) : null }; isNew ? api.add('ld_contacts', row) : api.update('ld_contacts', v.id, row) }}
    onDelete=${!isNew ? () => api.remove('ld_contacts', v.id) : null} />`
}

// 編集ダイアログの下：やりとりの記録と、その場で足す欄
function TouchHistory({ c, a }) {
  const [date, setDate] = useState(todayKey())
  const [kind, setKind] = useState('meet')
  const [note, setNote] = useState('')
  const add = () => { if (!date) return; api.add('ld_contact_touches', { contact_id: c.id, date, kind, note: note.trim() }); setNote(''); toast('やりとりを記録しました') }
  return html`<div class="field full net-hist">
    <label>やりとり ${a && html`<span class="muted">（最後の連絡 ${a.last ? `${fmtDate(a.last)}・${agoText(a.days)}` : '不明'}・目安 ${cadText(a.cad)}ごと）</span>`} ${a && html`<${StatusPill} st=${a.st} />`}</label>
    <div class="net-hist-add">
      <input type="date" value=${date} onInput=${e => setDate(e.target.value)} aria-label="日付" />
      <select value=${kind} onChange=${e => setKind(e.target.value)} aria-label="どうやって">${TOUCH_KINDS.map(([k, l]) => html`<option value=${k} selected=${k === kind}>${l}</option>`)}</select>
      <input value=${note} placeholder="メモ（任意）" onInput=${e => setNote(e.target.value)} onKeyDown=${e => { if (isEnter(e)) { e.preventDefault(); add() } }} />
      <button type="button" class="btn soft small" onClick=${add}>記録</button>
    </div>
    ${a?.touches.length ? html`<ul class="net-hist-l">${a.touches.slice(0, 12).map(t => html`<li><span class="nowrap">${fmtDate(t.date)}</span><span class="nowrap muted">${TOUCH[t.kind] || t.kind}</span><span>${t.note}</span><button type="button" class="icon-btn" aria-label="この記録を消す" onClick=${() => api.remove('ld_contact_touches', t.id)}>✕</button></li>`)}${a.touches.length > 12 ? html`<li class="muted small">ほか${a.touches.length - 12}件</li>` : ''}</ul>` : html`<p class="muted small">まだ記録はありません。</p>`}
  </div>`
}

/* ---------- やりとりの記録（何人でも） ---------- */
function TouchModal({ ids, s, list, onClose }) {
  const [date, setDate] = useState(todayKey())
  const [kind, setKind] = useState('meet')
  const [note, setNote] = useState('')
  const [pick, setPick] = useState(ids || [])
  const [q, setQ] = useState('')
  const qn = normName(q)
  const act = list.filter(a => !a.c.ended)
  const cand = act.filter(a => !qn || normName(a.c.name).includes(qn) || normName(a.c.org).includes(qn))
    .sort((x, y) => (pick.includes(y.c.id) ? 1 : 0) - (pick.includes(x.c.id) ? 1 : 0) || (Number(x.c.layer) || 4) - (Number(y.c.layer) || 4) || String(x.c.name).localeCompare(String(y.c.name), 'ja')).slice(0, 80)
  const toggle = id => setPick(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  const save = async () => {
    if (!pick.length || !date) return
    const ok = await api.addMany('ld_contact_touches', pick.map(id => ({ contact_id: id, date, kind, note: note.trim() })))
    if (ok) { toast(`${pick.length}人とのやりとりを記録しました`); onClose() }
  }
  const nameOf = id => (s.ld_contacts || []).find(c => c.id === id)?.name || ''
  return html`<${Modal} title="やりとりを記録" onClose=${onClose} footer=${html`<span class="muted small">${pick.length}人</span><span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" disabled=${!pick.length || !date} onClick=${save}>記録する</button>`}>
    <div class="form">
      <div class="field"><label>日付</label><input type="date" value=${date} onInput=${e => setDate(e.target.value)} /></div>
      <div class="field"><label>どうやって</label><select value=${kind} onChange=${e => setKind(e.target.value)}>${TOUCH_KINDS.map(([k, l]) => html`<option value=${k} selected=${k === kind}>${l}</option>`)}</select></div>
      <div class="field full"><label>誰と（何人でも。集まりなら全員を選ぶ）</label>
        ${pick.length > 0 && html`<div class="chips" style="margin-bottom:6px">${pick.map(id => html`<button type="button" class="chip on" onClick=${() => toggle(id)}>${nameOf(id)} ✕</button>`)}</div>`}
        ${act.length ? html`<input type="search" placeholder="名前・所属で探す" value=${q} onInput=${e => setQ(e.target.value)} />
        <ul class="net-pick">${cand.map(a => html`<li><label class="check"><input type="checkbox" checked=${pick.includes(a.c.id)} onChange=${() => toggle(a.c.id)} /> ${a.c.name} <small class="muted">${layerOf(a.c.layer).label}・${domainOf(a.c.domain).label}・${a.last ? agoText(a.days) : '不明'}</small></label></li>`)}</ul>` : html`<p class="muted small">先に「人を追加」で人を入れてください。</p>`}
      </div>
      <div class="field full"><label>メモ（任意）</label><input value=${note} placeholder="例：ランチ・近況を聞いた・転職の相談" onInput=${e => setNote(e.target.value)} /></div>
    </div>
  <//>`
}

/* ---------- まとめて追加（名前を並べる） ---------- */
const AGO = [['', 'わからない'], ['0', '今年'], ['1', '去年'], ['3', '2〜3年前'], ['5', '4〜6年前'], ['10', '7年以上前']]
function BulkModal({ s, onClose }) {
  const [text, setText] = useState('')
  const [domain, setDomain] = useState('friend')
  const [layer, setLayer] = useState(4)
  const [ago, setAgo] = useState('')
  const have = new Set((s.ld_contacts || []).map(c => normName(c.name)))
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const [name, org = ''] = l.split(/\s*[,，、\t]\s*/); return { name: (name || '').slice(0, 80), org } }).filter(x => x.name)
  const fresh = lines.filter((x, i) => !have.has(normName(x.name)) && lines.findIndex(y => normName(y.name) === normName(x.name)) === i)
  const Y = new Date().getFullYear()
  const save = async () => {
    const last = ago === '' ? null : `${Y - Number(ago)}-01-01`
    const ok = await api.addMany('ld_contacts', fresh.map(x => ({ name: x.name, org: x.org, domain, layer: Number(layer), last_contact: last, roles: [], tags: [], data: {} })))
    if (ok) { toast(`${fresh.length}人を追加しました`); onClose() }
  }
  return html`<${Modal} title="名前を並べてまとめて追加" onClose=${onClose} footer=${html`<span class="muted small">${fresh.length}人を追加${lines.length > fresh.length ? `（すでにいる・重なる ${lines.length - fresh.length}人は除く）` : ''}</span><span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" disabled=${!fresh.length} onClick=${save}>追加する</button>`}>
    <p class="hint" style="margin-top:0">1行に1人。「名前, 所属」のようにカンマで所属も入れられます。分野ごとに分けて入れると、あとで直す手間が減ります（例：今の職場の人だけを並べて「今の職場」で追加）。</p>
    <div class="form">
      <div class="field full"><label>名前</label><textarea rows="8" value=${text} placeholder=${'山田さん, 〇〇商事\n佐藤さん\n高橋さん, △△大学'} onInput=${e => setText(e.target.value)}></textarea></div>
      <div class="field"><label>どこでのつながり</label><select value=${domain} onChange=${e => setDomain(e.target.value)}>${DOMAINS.map(d => html`<option value=${d.key} selected=${d.key === domain}>${d.label}</option>`)}</select><div class="hint">例：${DOMAIN[domain].ex}</div></div>
      <div class="field"><label>近さ</label><select value=${layer} onChange=${e => setLayer(e.target.value)}>${LAYERS.map(L => html`<option value=${L.n} selected=${Number(layer) === L.n}>${L.n} ${L.label}</option>`)}</select></div>
      <div class="field"><label>最後に会った・話したのは</label><select value=${ago} onChange=${e => setAgo(e.target.value)}>${AGO.map(([k, l]) => html`<option value=${k} selected=${k === ago}>${l}</option>`)}</select><div class="hint">だいたいでかまいません（その年の1月1日として入れます）</div></div>
    </div>
  <//>`
}

/* ---------- 家族・誕生日の予定からの下書き ---------- */
function DraftModal({ s, onClose }) {
  const cands = useMemo(() => draftCandidates(s), [s.ld_people, s.ld_world_events, s.ld_contacts])
  const [rows, setRows] = useState(() => cands.map(c => ({ ...c, on: true })))
  const set = (k, patch) => setRows(rs => rs.map(r => (r.key === k ? { ...r, ...patch } : r)))
  const on = rows.filter(r => r.on)
  const save = async () => {
    const ok = await api.addMany('ld_contacts', on.map(r => ({ name: r.name, domain: r.domain, layer: Number(r.layer), roles: [], tags: [], data: r.data })))
    if (ok) { toast(`${on.length}人を追加しました`); onClose() }
  }
  return html`<${Modal} wide title="家族・誕生日の予定から下書き" onClose=${onClose} footer=${html`<span class="muted small">${on.length}人</span><span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>キャンセル</button><button class="btn" disabled=${!on.length} onClick=${save}>追加する</button>`}>
    <p class="hint" style="margin-top:0">設定の家族と、世の中の予定に取り込んだ誕生日のうち、まだ人脈にいない人です。分野と近さを決めて追加します（あとで直せます）。誕生日は人脈の「誕生日が近い人」に出ます。</p>
    ${rows.length ? html`<div class="tbl-wrap"><table class="tbl">
      <thead><tr><th></th><th>名前</th><th>どこから</th><th>どこでのつながり</th><th>近さ</th></tr></thead>
      <tbody>${rows.map(r => html`<tr>
        <td><input type="checkbox" checked=${r.on} onChange=${e => set(r.key, { on: e.target.checked })} aria-label=${`${r.name}を追加する`} /></td>
        <td><b>${r.name}</b></td><td class="muted small nowrap">${r.from}</td>
        <td><select value=${r.domain} onChange=${e => set(r.key, { domain: e.target.value })}>${DOMAINS.map(d => html`<option value=${d.key} selected=${d.key === r.domain}>${d.label}</option>`)}</select></td>
        <td><select value=${r.layer} onChange=${e => set(r.key, { layer: Number(e.target.value) })}>${LAYERS.map(L => html`<option value=${L.n} selected=${L.n === Number(r.layer)}>${L.n} ${L.label}</option>`)}</select></td>
      </tr>`)}</tbody>
    </table></div>` : html`<p class="muted small">下書きにできる人はいません。</p>`}
  <//>`
}
