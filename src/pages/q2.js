// 第2領域（緊急ではないが重要）の時間：週次レビューと「時間と習慣」に出すカード。
// 学び（LifeLog の自己投資・Studyplus）＋運動＋えらんだ LifeLog の分類（既定は家族）を、重なりを除いて週ごとに数える。
// 理想の割合は価値観ワーク ⑦ 時間管理のマトリクスの「理想」の第2領域
import { html, useMemo, round, cls, dayKey, addDays, keyToDate, startOfWeek } from '../lib.js'
import { api, useHealth } from '../store.js'
import { Card, Stat, go } from '../ui.js'
import { StackedColumns } from '../charts.js'
import { DIMS, Q2_DIMS_DEFAULT, weekList, learnWeekHours, learnPerWeek, avgSleep } from '../analysis.js'
import { useLogSummary, useLearnTime, useExerciseTime, useQ2Time } from '../derived.js'

// 学び・運動はいつも入る。ほかに入れられる LifeLog の分類
const EXTRA = ['family', 'chores', 'leisure', 'work', 'life', 'other']
const PARTS = [{ key: 'learn', label: '学び', color: 'var(--s3)' }, { key: 'exercise', label: '運動', color: 'var(--s6)' }]

export function Q2Card({ s, weeks: nWeeks = 12 }) {
  const sum = useLogSummary(s)
  const health = useHealth()
  const L = useLearnTime(s), E = useExerciseTime(s), Q = useQ2Time(s)
  const dims = s.profile.settings?.q2?.dims || Q2_DIMS_DEFAULT
  const ideal = Number((s.ld_value_work || []).find(r => r.kind === 'share')?.data?.ideal?.[2]) || null
  const data = useMemo(() => {
    if (!Q) return null
    const weeks = weekList(nWeeks)
    const rows = weeks.map(w => {
      const total = learnWeekHours(Q, w)
      const v = { learn: learnWeekHours(L, w), exercise: learnWeekHours(E, w) }
      for (const d of dims) v[d] = (sum?.weeks[w]?.dims[d] || 0) / 60
      // Studyplus の運動の教材は学びにも運動にも入る・家族の時間に学んだ（ながら学習）など、重なった分は学びから引いて、棒の高さを実際の時間にそろえる
      const over = Object.values(v).reduce((a, b) => a + b, 0) - total
      if (over > 0) v.learn = Math.max(0, v.learn - over)
      return { week: w, label: `${Number(w.slice(5, 7))}/${Number(w.slice(8))}`, title: `${w.slice(5).replace('-', '/')} の週${sum?.firstDay && w < dayKey(startOfWeek(keyToDate(sum.firstDay))) ? '（LifeLog の記録より前）' : ''}`, values: v, total }
    })
    const avg4 = learnPerWeek(Q, 28)
    const sl = avgSleep(sum, health)
    const awake = 7 * (24 - (sl?.h || 7)) // 1週間の起きている時間
    return { rows, avg4, sl, awake, thisW: rows[rows.length - 1], lastW: rows[rows.length - 2] }
  }, [Q, L, E, sum, health, dims.join(), nWeeks])

  const toggle = d => api.setting('q2', { ...(s.profile.settings?.q2 || {}), dims: dims.includes(d) ? dims.filter(x => x !== d) : [...dims, d] })
  const keys = [...PARTS, ...dims.map(d => ({ key: d, label: DIMS[d]?.label || d, color: DIMS[d]?.color || 'var(--muted2)' }))]
  const share = data ? data.avg4.h / data.awake : null
  const target = ideal && data ? (ideal / 100) * data.awake : null
  return html`<${Card} title="第2領域の時間（緊急ではないが重要）" sub="学び・運動・家族など、すぐには困らないが人生を良くする時間。LifeLog と Studyplus から、同じ時間帯の重なりは1回だけ数える">
    ${!data ? html`<div class="loading">LifeLog・Studyplus を読み込み中…</div>` : html`
    <div class="stats tight">
      <${Stat} label="今週（月曜から）" value=${`${round(data.thisW.total, 1)}h`} sub=${`先週 ${round(data.lastW.total, 1)}h`} />
      <${Stat} label="直近4週の平均" value=${`${round(data.avg4.h, 1)}h/週`} sub=${`1日 ${round((data.avg4.h / 7) * 60)}分`} />
      <${Stat} label="起きている時間のうち" value=${`${round(share * 100)}%`} sub=${`睡眠 ${round(data.sl?.h || 7, 1)}h/日${data.sl ? `（${data.sl.src}）` : '（仮に7h）'}で計算`} />
      <${Stat} label="理想（価値観ワーク ⑦）" value=${ideal ? `${ideal}%` : '—'} sub=${target ? (data.avg4.h >= target ? `届いています（${round(target, 1)}h/週）` : `あと ${round(target - data.avg4.h, 1)}h/週（${round(target, 1)}h/週）`) : 'マトリクスで理想の割合を入れる'}
        onClick=${ideal ? null : () => go('vision', 'values')} />
    </div>
    <${StackedColumns} keys=${keys} rows=${data.rows} height=${200} tipTitle=${r => r.title} />
    <div class="q2-dims"><small class="muted">学び・運動のほかに数える LifeLog の分類：</small>
      ${EXTRA.map(d => html`<button class=${cls('chip', dims.includes(d) && 'on')} onClick=${() => toggle(d)} aria-pressed=${dims.includes(d)}>${DIMS[d].label}</button>`)}
    </div>
    <p class="hint">理想の割合は「価値観ワーク → ⑦ 時間管理」の理想の第2領域です。LifeLog の分類の付け方は 設定 → LifeLog 連携 で直せます。</p>`}
  <//>`
}
