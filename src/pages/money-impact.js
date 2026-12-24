// お金・見通し：前提やスライダーを動かしたとき、計算のどこがどう変わったか（変える前 → 変えたあと）
import { html, useState, man, cls } from '../lib.js'
import { Card, Stat } from '../ui.js'
import { LineChart, manTick } from '../charts.js'
import { CF_COLS, cfCol } from '../cf-src.js'

const cols = r => {
  const o = Object.fromEntries(CF_COLS.map(c => [c.k, 0]))
  for (const i of r.items || []) { const k = cfCol(i); if (k) o[k] += i.v }
  return o
}
const inOf = o => CF_COLS.filter(c => c.g === 'in').reduce((s, c) => s + o[c.k], 0)
const outOf = o => CF_COLS.filter(c => c.g === 'out').reduce((s, c) => s + o[c.k], 0)
const sg = v => (Math.abs(v) < 0.5 ? '±0' : man(v, { sign: true }))
const tone = (v, good = 1) => (Math.abs(v) < 0.5 ? 'muted' : v * good > 0 ? 'good-t' : 'bad-t')

// a・b は計算結果（det）。a が変える前、b が変えたあと
export function diffOf(a, b) {
  const byAge = new Map(a.rows.map(r => [r.age, r]))
  const rows = b.rows.filter(r => byAge.has(r.age)).map(r => {
    const p = byAge.get(r.age), ca = cols(p), cb = cols(r)
    return { age: r.age, year: r.year, a: p, b: r, ca, cb, dIn: inOf(cb) - inOf(ca), dOut: outOf(cb) - outOf(ca), dAssets: (r.assets ?? 0) - (p.assets ?? 0) }
  })
  const life = Object.fromEntries(CF_COLS.map(c => [c.k, rows.reduce((s, r) => s + r.cb[c.k] - r.ca[c.k], 0)]))
  const first = rows.find(r => CF_COLS.some(c => Math.abs(r.cb[c.k] - r.ca[c.k]) >= 0.5))
  const any = rows.some(r => Math.abs(r.dAssets) >= 0.5) || Object.values(life).some(v => Math.abs(v) >= 0.5)
  return { rows, life, first, any }
}

// 1つのマス：前 → 後 と、その下に差（後 − 前）
const Cell = ({ a, b, good = 1, bold }) => html`<td class="num imp-c"><span class="muted">${man(a)}</span> → ${bold ? html`<b>${man(b)}</b>` : man(b)}<div class=${cls('small', tone(b - a, good))}>${Math.abs(b - a) < 0.5 ? '変わらない' : `（${sg(b - a)}）`}</div></td>`

// aLabel・bLabel：何と何を比べているか（例：保存済みの前提／いまのスライダー）
export function Impact({ a, b, retire, title = '変えると、どこがどう変わるか', note, aLabel = '変える前', bLabel = '変えたあと' }) {
  const [all, setAll] = useState(false)
  const D = diffOf(a, b)
  if (!D.any) return html`<${Card} title=${title}><p class="muted small">「${aLabel}」と「${bLabel}」で、計算の結果は変わりません（この変更は見通しに効いていないか、効く年齢がシミュレーションの範囲外です）。</p><//>`
  const at = (d, age) => d.rows.find(r => r.age === age)?.assets
  const lifeA = Object.fromEntries(CF_COLS.map(c => [c.k, D.rows.reduce((x, r) => x + r.ca[c.k], 0)]))
  const lifeB = Object.fromEntries(CF_COLS.map(c => [c.k, D.rows.reduce((x, r) => x + r.cb[c.k], 0)]))
  const moved = CF_COLS.filter(c => Math.abs(D.life[c.k]) >= 0.5).sort((x, y) => Math.abs(D.life[y.k]) - Math.abs(D.life[x.k]))
  const step = all ? 1 : 5
  // 5歳ごとの表示でも、収支の差がはっきり変わる年（受け取り始め・終わりなど）は入れる
  const nd = r => r.dIn - r.dOut
  const list = D.rows.filter((r, i) => all || i === 0 || r.age % step === 0 || r.age === retire || (i > 0 && Math.abs(nd(r) - nd(D.rows[i - 1])) >= Math.max(1, Math.abs(nd(D.rows[i - 1])) * 0.1)))
  const endA = a.rows[a.rows.length - 1], endB = b.rows[b.rows.length - 1]
  const inA = r => inOf(r.ca), inB = r => inOf(r.cb), outA = r => outOf(r.ca), outB = r => outOf(r.cb)
  return html`<${Card} title=${title} sub=${note || ''} pad=${false}>
    <div class="imp-ab"><span><i class="ab-a"></i><b>前</b>＝${aLabel}</span><span><i class="ab-b"></i><b>後</b>＝${bLabel}</span><span class="muted">金額は「前 → 後」、かっこの中が差（後 − 前）。万円・その年のお金（インフレ込み）・想定どおりの場合</span></div>
    <div class="stats" style="padding:0 16px 8px">
      <${Stat} label=${`${retire}歳（リタイア）の金融資産`} value=${man(at(b, retire))} sub=${html`前 ${man(at(a, retire))}・<b class=${tone(at(b, retire) - at(a, retire))}>${sg(at(b, retire) - at(a, retire))}</b>`} />
      <${Stat} label=${`${endB?.age}歳の金融資産`} value=${man(endB?.assets)} sub=${html`前 ${man(endA?.assets)}・<b class=${tone(endB?.assets - endA?.assets)}>${sg(endB?.assets - endA?.assets)}</b>`} />
      <${Stat} label="お金が尽きる年齢" value=${b.dep ? `${b.dep}歳` : '尽きない'} sub=${`前 ${a.dep ? `${a.dep}歳` : '尽きない'}`} />
      <${Stat} label="最初に変わる年" value=${D.first ? `${D.first.age}歳` : '—'} sub=${D.first ? `${D.first.year}年から` : ''} />
    </div>
    <div class="imp-cols">
      <div>
        <div class="imp-h">変わった項目（${D.rows[0]?.age}〜${endB?.age}歳の合計）</div>
        <table class="tbl small"><thead><tr><th>項目</th><th class="num">前 → 後（差）</th></tr></thead><tbody>${moved.map(c => html`<tr><td>${c.l}<div class="muted small">${c.g === 'in' ? '収入（入るお金）' : '支出（出るお金）'}</div></td><${Cell} a=${lifeA[c.k]} b=${lifeB[c.k]} good=${c.g === 'in' ? 1 : -1} /></tr>`)}
          ${!moved.length && html`<tr><td class="muted small" colspan="2">収入・支出は同じで、運用（利回り・取り崩し）だけが変わりました</td></tr>`}</tbody></table>
      </div>
      <div><div class="imp-h">金融資産の推移</div>
        <${LineChart} height=${200} xFmt=${v => `${v}歳`} yFmt=${manTick} refX=${retire ? [{ x: retire, label: 'リタイア' }] : []}
          series=${[{ name: `前：${aLabel}`, color: 'var(--muted2)', dash: '5 4', points: a.rows.map(r => ({ x: r.age, y: r.assets })) }, { name: `後：${bLabel}`, color: 'var(--s1)', points: b.rows.map(r => ({ x: r.age, y: r.assets })) }]} />
      </div>
    </div>
    <div class="tbl-wrap" style="max-height:460px"><table class="tbl small imp-tbl">
      <thead><tr><th>年齢</th><th class="num" title="その年に入るお金（給与の額面・年金・給付・一時金など）">収入<br /><small>入るお金</small></th><th class="num" title="その年に出るお金（税・社保・住宅・生活費・保険・教育など）">支出<br /><small>出るお金</small></th><th class="num" title="収入 − 支出（運用益は入らない）">その年の収支<br /><small>収入 − 支出</small></th><th class="num">年末の金融資産</th><th>おもに変わった項目（差）</th></tr></thead>
      <tbody>${list.map(r => { const top = CF_COLS.map(c => ({ c, d: r.cb[c.k] - r.ca[c.k] })).filter(x => Math.abs(x.d) >= 0.5).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 3)
        return html`<tr class=${r.age === retire ? 'imp-ret' : ''}><td>${r.age}歳 <span class="muted small">${r.year}</span></td>
          <${Cell} a=${inA(r)} b=${inB(r)} /><${Cell} a=${outA(r)} b=${outB(r)} good=${-1} /><${Cell} a=${inA(r) - outA(r)} b=${inB(r) - outB(r)} /><${Cell} a=${r.a.assets} b=${r.b.assets} bold />
          <td class="small">${top.map(x => html`<div>${x.c.l}（${x.c.g === 'in' ? '収入' : '支出'}） <span class=${tone(x.d, x.c.g === 'in' ? 1 : -1)}>${sg(x.d)}</span></div>`)}</td></tr>` })}</tbody>
    </table></div>
    <div class="card-f"><span class="muted small">年末の金融資産の差には、その年までの収支の差の積み重ねと、運用益の差が入ります。緑は家計にとってよい向き（収入が増える・支出が減る・資産が増える）、赤はその逆。</span><span style="flex:1"></span>
      <button class="btn small ghost" onClick=${() => setAll(!all)}>${all ? '5歳ごとに戻す' : '毎年を見る'}</button></div>
  <//>`
}
