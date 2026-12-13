// お金・サブスク：使っている定期の支払いの一覧と、家計の明細からの候補
import { html, useState, useMemo, fmtDate, cls } from '../lib.js'
import { api } from '../store.js'
import { Card, Stat, FormModal, Empty } from '../ui.js'
import { SUB_CATS, SUB_STATUS, CYCLE, detect, txsOf, nextDue, perMonth, perYear, bookMonthly, known } from '../subs.js'

const yen = v => (v == null || v === '' ? '—' : `${Math.round(Number(v)).toLocaleString('ja-JP')}円`)
const today = () => new Date().toISOString().slice(0, 10)

export function Subs({ s }) {
  const subs = s.ld_subscriptions || []
  const txs = s.ld_fin_transactions || [], cats = s.ld_fin_categories || []
  const [edit, setEdit] = useState(null)
  const [showOld, setShowOld] = useState(false)
  const t0 = today()
  const rows = useMemo(() => subs.map(x => { const ts = txsOf(x, txs); const last = ts[0] || null; return { ...x, ts, last, next: nextDue(x, last, t0) } }), [subs, txs])
  const active = rows.filter(x => x.status === 'active'), paused = rows.filter(x => x.status === 'paused'), gone = rows.filter(x => x.status === 'cancelled')
  const stored = rows.filter(x => x.status === 'candidate')
  const found = useMemo(() => detect(txs, subs, cats, t0), [txs, subs, cats])
  const mo = active.reduce((a, x) => a + perMonth(x), 0)
  const book = useMemo(() => bookMonthly(txs, cats, t0), [txs, cats])
  const soon = active.filter(x => x.next && x.next >= t0 && x.next <= addDays(t0, 30)).sort((a, b) => (a.next < b.next ? -1 : 1))
  const saved = gone.reduce((a, x) => a + perYear(x), 0)
  const byCat = Object.entries(active.reduce((o, x) => { o[x.category] = (o[x.category] || 0) + perMonth(x); return o }, {})).sort((a, b) => b[1] - a[1])

  const save = (o, base) => {
    const row = { ...o, amount: o.amount ?? null, next_date: o.next_date || null, started_on: o.started_on || null, cancelled_on: o.status === 'cancelled' ? o.cancelled_on || t0 : o.cancelled_on || null }
    if (base?.id) api.update('ld_subscriptions', base.id, row); else api.add('ld_subscriptions', { source: base?.source || 'manual', evidence: base?.evidence || '', ...row })
  }
  const ignore = c => (c.id ? api.update('ld_subscriptions', c.id, { status: 'ignored' }) : api.add('ld_subscriptions', { name: c.name, match: c.match, category: c.cat, amount: c.amount, cycle: c.cycle, status: 'ignored', source: 'tx', evidence: c.why }))
  const fromCand = c => ({ name: c.name, category: c.cat || c.category || 'other', amount: c.amount, cycle: c.cycle || 'month', status: 'active', account: c.account || '', match: c.match || c.name, source: c.id ? c.source : 'tx', evidence: c.why || c.evidence || '', id: c.id, url: c.url || '', note: c.note || '' })

  return html`
    <div class="stats">
      <${Stat} label="使っているサブスク（月あたり）" value=${yen(mo)} sub=${`${active.length}件・年 ${yen(mo * 12)}。年払いは12で割って`} />
      <${Stat} label="家計のサブスク・WEB・携帯の月平均" value=${yen(book.total)} sub=${`${book.from.replace('-', '/')}〜の12か月。${Object.entries(book.by).map(([k, v]) => `${k} ${yen(v)}`).join('・')}`} />
      <${Stat} label="登録していない分（目安）" value=${yen(Math.max(0, book.total - mo))} sub=${book.total > mo ? '家計の分類の月平均 − 登録した月額。まだ登録していないサブスクがあるかも' : '家計の分類の月平均より登録した額のほうが多い'} />
      <${Stat} label="解約で浮いた額（年）" value=${yen(saved)} sub=${`${gone.length}件を解約`} />
    </div>
    ${(found.length > 0 || stored.length > 0) && html`<${Card} title=${`候補 ${found.length + stored.length}件`} sub="家計の明細（店名・品目）から、よく知られたサブスクの名前・サブスク系の分類・毎月か毎年同じくらいの額の請求を拾いました。メールの領収書から見つけたものも。「登録」で一覧へ、「違う」で二度と出しません" pad=${false}>
      <div class="tbl-wrap"><table class="tbl small">
        <thead><tr><th>名前</th><th>分け方</th><th class="num">最後の額</th><th>間隔</th><th>最後の請求</th><th>拾った理由</th><th></th></tr></thead>
        <tbody>${[...stored.map(c => ({ ...c, cat: c.category, why: c.evidence, lastDate: c.last?.date || c.started_on })), ...found.map(c => ({ ...c, lastDate: c.last }))].map(c => html`<tr>
          <td><b>${c.name}</b>${c.match && c.match !== c.name ? html`<div class="muted">${c.match}</div>` : ''}</td><td>${SUB_CATS[c.cat] || 'その他'}</td>
          <td class="num">${yen(c.amount)}</td><td>${CYCLE[c.cycle] || '—'}</td><td class="nowrap">${c.lastDate ? fmtDate(c.lastDate) : '—'}${c.n ? html`<div class="muted">${c.n}回</div>` : ''}</td>
          <td class="small muted">${c.why || (c.source === 'gmail' ? 'メールの領収書' : '')}</td>
          <td class="nowrap"><button class="btn small" onClick=${() => setEdit(fromCand(c))}>登録</button> <button class="btn small ghost" onClick=${() => ignore(c)}>違う</button></td></tr>`)}</tbody>
      </table></div>
    <//>`}
    <${Card} title="使っているサブスク" sub="1回分の額と払う間隔。明細の名前（照合の文字）を入れると、最後の請求と値上げが分かります。行を押すと編集" pad=${false}
      right=${html`<button class="btn small" onClick=${() => setEdit({ status: 'active', cycle: 'month', category: 'other' })}>追加</button>`}>
      ${active.length || paused.length ? html`<div class="tbl-wrap"><table class="tbl small">
        <thead><tr><th>名前</th><th>分け方</th><th class="num">1回分</th><th>間隔</th><th class="num">月あたり</th><th>支払い</th><th>最後の請求（明細）</th><th>次の請求</th><th>メモ</th></tr></thead>
        <tbody>${[...active, ...paused].sort((a, b) => perMonth(b) - perMonth(a)).map(x => { const up = x.last && x.amount && Math.abs(-x.last.amount - x.amount) / x.amount > 0.03; return html`<tr class=${cls('click', x.status === 'paused' && 'muted')} onClick=${() => setEdit(x)}>
          <td><b>${x.name}</b>${x.status === 'paused' ? html` <small class="muted">（止めている）</small>` : ''}</td><td>${SUB_CATS[x.category] || 'その他'}</td>
          <td class="num">${yen(x.amount)}</td><td>${CYCLE[x.cycle]}</td><td class="num b">${yen(perMonth(x))}</td><td class="small">${x.account || ''}</td>
          <td class="nowrap">${x.last ? html`${fmtDate(x.last.date)} ${yen(-x.last.amount)}${up ? html` <b class="kari" title="登録の額と違います">額が違う</b>` : ''}` : html`<span class="muted small">${x.match ? '明細に見つからない' : '照合の文字なし'}</span>`}</td>
          <td class=${cls('nowrap', x.next && x.next <= addDays(t0, 7) && 'b')}>${x.next ? fmtDate(x.next) : '—'}</td><td class="small muted">${x.note || ''}</td></tr>` })}</tbody>
      </table></div>` : html`<${Empty} text="まだありません。上の候補から「登録」するか、「追加」で入れてください" />`}
    <//>
    <div class="grid g-2">
      <${Card} title="分け方ごとの月額">${byCat.length ? html`<div class="bars">${byCat.map(([k, v]) => html`<div class="bar-row"><span>${SUB_CATS[k] || 'その他'}</span><div class="bar"><i style=${{ width: `${(v / byCat[0][1]) * 100}%` }}></i></div><b>${yen(v)}</b></div>`)}</div>` : html`<p class="muted small">登録すると出ます</p>`}<//>
      <${Card} title="これから30日の請求">${soon.length ? html`<ul class="plain">${soon.map(x => html`<li><b>${fmtDate(x.next)}</b> ${x.name} ${yen(x.amount)}${x.cycle === 'year' ? html` <span class="kari">年払い</span>` : ''}</li>`)}</ul>` : html`<p class="muted small">次の請求日が分かるもの（入れた日・最後の請求から）がありません</p>`}<//>
    </div>
    ${gone.length > 0 && html`<${Card} title=${`解約した ${gone.length}件`} right=${html`<button class="btn small ghost" onClick=${() => setShowOld(!showOld)}>${showOld ? '閉じる' : '見る'}</button>`} pad=${false}>
      ${showOld && html`<div class="tbl-wrap"><table class="tbl small"><thead><tr><th>名前</th><th class="num">1回分</th><th>間隔</th><th>解約した日</th><th class="num">浮いた額（年）</th></tr></thead>
        <tbody>${gone.map(x => html`<tr class="click" onClick=${() => setEdit(x)}><td>${x.name}</td><td class="num">${yen(x.amount)}</td><td>${CYCLE[x.cycle]}</td><td>${x.cancelled_on ? fmtDate(x.cancelled_on) : '—'}</td><td class="num">${yen(perYear(x))}</td></tr>`)}</tbody></table></div>`}
    <//>`}
    ${edit && html`<${FormModal} wide title=${edit.id && edit.status !== 'candidate' ? 'サブスクを編集' : 'サブスクを登録'} value=${edit} onClose=${() => setEdit(null)}
      fields=${[
        { key: 'name', label: '名前', check: v => (!v ? '名前を入れてください' : null), placeholder: '例：Netflix' },
        { key: 'category', label: '分け方', type: 'select', options: Object.entries(SUB_CATS) },
        { key: 'amount', label: '1回分の額', type: 'number', unit: '円', min: 0 }, { key: 'cycle', label: '払う間隔', type: 'select', options: Object.entries(CYCLE) },
        { key: 'status', label: '状態', type: 'select', options: Object.entries(SUB_STATUS).filter(([k]) => k !== 'candidate' && k !== 'ignored') },
        { key: 'account', label: '支払い（カード・口座）', placeholder: '例：楽天カード' },
        { key: 'match', label: '明細の名前に含まれる文字（照合。複数は | で区切る）', placeholder: '例：NETFLIX|ネットフリックス', full: true },
        { key: 'next_date', label: '次の請求日（年払いは更新日）', type: 'date' }, { key: 'started_on', label: '始めた日', type: 'date' },
        { key: 'cancelled_on', label: '解約した日', type: 'date', show: v => v.status === 'cancelled' },
        { key: 'url', label: '解約・管理のページ（URL）', full: true }, { key: 'note', label: 'メモ（家族のだれが使う・見直しのめど など）', type: 'textarea', full: true },
      ]}
      extra=${v => { const k = known(v.match || v.name); const ts = v.match || v.name ? txsOf(v, txs).slice(0, 6) : []; return html`<div class="field full">${ts.length ? html`<label>明細（新しい順）</label><ul class="plain small">${ts.map(t => html`<li>${fmtDate(t.date)} ${t.merchant || t.item} ${yen(-t.amount)} <span class="muted">${t.account || ''}</span></li>`)}</ul>` : html`<p class="muted small">${v.match ? '照合の文字に合う明細はまだありません' : '照合の文字を入れると、明細の請求とつながります'}${k && !v.name ? `（${k.name}）` : ''}</p>`}${v.evidence ? html`<p class="muted small">見つけた理由：${v.evidence}</p>` : ''}</div>` }}
      onSave=${o => save(o, edit)} onDelete=${edit.id ? () => api.remove('ld_subscriptions', edit.id) : null} />`}`
}
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10) }
