// データ連携：取り込み元ごとに、最後に入ったデータ・件数・止まっていないか（sources.js の一覧から）
// 前は「設定」の中にあったが、設定ではなく状態を見るページなので独立させた（古いリンク #/settings/sources はここへ）
import { html, useState, useEffect, todayKey, fmtDate } from '../lib.js'
import { useStore, S } from '../store.js'
import { Card, PageHead, Pill, go } from '../ui.js'
import { Icon } from '../icons.js'
import { SOURCES, sourceState, lastDayOf } from '../sources.js'

export function DataLink() {
  const s = useStore()
  return html`<div class="page narrow">
    <${PageHead} title="データ連携" sub="どこから・いつデータが入るかの一覧です。「止まっている」は、決まった日数データが届いていないものです" />
    <${DataSources} s=${s} />
  </div>`
}

// データ連携：取り込み元ごとに、最後に入ったデータ・件数・止まっていないか（sources.js の一覧から）
const STATE = { ok: ['届いている', 'var(--good)'], stale: ['止まっている', 'var(--critical)'], none: ['まだなし', 'var(--muted2)'], manual: ['随時', 'var(--s1)'], error: ['読めない', 'var(--warning)'] }
function DataSources({ s }) {
  const [st, setSt] = useState(null)
  const load = async () => {
    setSt(null)
    const out = {}
    await Promise.all(SOURCES.map(async x => { try { out[x.id] = await S.backend.sourceStatus(x) } catch (e) { out[x.id] = { error: e.message || String(e) } } }))
    setSt(out)
  }
  useEffect(() => { load() }, [s.backend])
  const today = todayKey()
  const rows = SOURCES.map(x => {
    const r = st?.[x.id] || {}, lastDay = lastDayOf(x, r.last)
    const { state, days } = r.error ? { state: 'error', days: null } : sourceState(x, lastDay, today)
    return { x, r, lastDay, state, days }
  })
  const bad = rows.filter(y => y.state === 'stale' || y.state === 'error')
  const btn = (to, label) => html`<button class="link small" onClick=${e => { e.stopPropagation(); go(...to) }}>${label}</button>`
  return html`<${Card} title="取り込み元" id="src-list"
    right=${html`<button class="icon-btn" onClick=${load} title="読み直す" aria-label="読み直す"><${Icon} name="refresh" /></button>`}>
    ${!st ? html`<div class="loading small">読み込み中…</div>` : html`
    <ul class="src-list">${rows.map(({ x, r, lastDay, state, days }) => html`<li class=${'st-' + state}>
      <button class="src-main" onClick=${() => go(...x.go)}>
        <b>${x.label}</b><${Pill} color=${STATE[state][1]} title=${r.error || ''}>${STATE[state][0]}<//>
        <span class="src-last">${lastDay ? `最後 ${fmtDate(lastDay)}（${days === 0 ? '今日' : `${days}日前`}）` : 'データなし'}${r.count != null ? `・${r.count.toLocaleString()}件` : ''}</span>
        <small class="muted">${x.how}・${x.when}${x.stale ? `・${x.stale}日来なければ知らせる` : x.monthly ? '・2日になっても前月末がなければ知らせる' : ''}</small>
      </button>
      ${x.setup && btn([x.setup[0], x.setup[1]], x.setup[2] + ' ›')}
    </li>`)}</ul>
    ${bad.length > 0 && html`<h4 class="sub-h">直し方</h4><ul class="small">${bad.map(({ x, r }) => html`<li><b>${x.label}：</b>${r.error ? `読み込めませんでした（${r.error}）` : x.fix} ${btn(x.go, 'ボードを開く ›')}</li>`)}</ul>`}`}
  <//>`
}
