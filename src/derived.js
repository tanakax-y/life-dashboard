// 複数の画面で使う計算結果（シミュレーション・LifeLog 集計）をまとめて作る
import { useMemo, todayKey } from './lib.js'
import { defaultPlan, financialAssets, buildFlows, runDeterministic, runMonteCarlo, summarize, whatifMarket } from './sim.js'
import { summarizeLifelog, learnTime, exerciseTime, learnPerWeek } from './analysis.js'
import { useStudyplusWindow } from './studyplus.js'
import { S } from './store.js'

// 旅の名前（未入力なら行き先から）
export const tripTitle = t => t.title || (t.places || []).map(p => p.name).filter(Boolean).join('・') || '旅'
// 旅を年表・カウントダウンで出来事と同じように扱う形に（日付のない旅と「いつか行きたい」は除く）
export function tripEvents(trips = []) {
  return trips.filter(t => t.start_date && t.status !== 'wish').map(t => ({
    id: 'trip:' + t.id, date: t.start_date, title: tripTitle(t), category: 'travel', kind: 'trip', trip: t,
    cost: t.status === 'plan' ? t.cost : null, score: null, note: t.impression || t.note || '', prep: [], person_id: null,
  }))
}

export function currentPlan(s = S) {
  const row = s.ld_cf_plans.find(p => p.is_default) || s.ld_cf_plans[0] || null
  const plan = row?.params?.incomes ? row.params : defaultPlan(s.profile, s.ld_people)
  return { row, plan }
}

export function computeSim(s, plan, opts = {}) {
  const fa = financialAssets(s.ld_accounts, s.ld_balances)
  const initial = plan.initialAssets ?? fa.fin
  // 行く予定の旅の費用も、未来の出来事と同じく支出に入れる
  const today = todayKey()
  const planned = tripEvents(s.ld_trips || []).filter(e => e.trip.status === 'plan' && e.date >= today && e.cost)
  const ctx = { profile: s.profile, people: s.ld_people, events: [...s.ld_events, ...planned] }
  const flows = buildFlows(plan, ctx)
  const mk = whatifMarket(plan, flows) // もしもの出来事：暴落・運用成績の変化
  const rows = runDeterministic(flows, initial, plan.returnMean ?? 3, mk.shocks, mk.ret)
  const mc = opts.mc === false ? null : runMonteCarlo(flows, initial, plan.returnMean ?? 3, plan.returnVol ?? 10, opts.n || 1000, 42, mk.shocks, mk.ret)
  return { plan, initial, fa, ctx, flows, det: { rows, ...summarize(rows, s.profile.retire_age || 65) }, mc }
}

export function useSim(s) {
  return useMemo(() => { const { plan, row } = currentPlan(s); return { ...computeSim(s, plan), row } },
    [s.profile, s.ld_people, s.ld_events, s.ld_trips, s.ld_cf_plans, s.ld_accounts, s.ld_balances])
}
export function useLogSummary(s) {
  return useMemo(() => summarizeLifelog(s.lifelog, s.profile.settings?.actionMap || {}), [s.lifelog, s.profile.settings?.actionMap])
}
// 学び（自己投資）の時間：LifeLog ＋ Studyplus（直近の記録）。ホーム・リスク・学びで同じものを使う。Studyplus を読み込み中は null
export function useLearnTime(s) {
  const sum = useLogSummary(s)
  const w = useStudyplusWindow()
  const subjects = s.ld_learn_subjects
  const actionMap = s.profile.settings?.actionMap, learnMap = s.profile.settings?.learnMap
  return useMemo(() => {
    if (w.recs == null || (!sum && !s.lifelog?.error)) return null
    return learnTime({ sum, spRecs: w.recs, actionMap: actionMap || {}, learnMap: learnMap || {}, subjects: subjects.filter(x => !x.archived) })
  }, [sum, w.recs, subjects, actionMap, learnMap, s.lifelog])
}
export function useLearnWeek(s, nDays = 28) {
  const L = useLearnTime(s)
  return useMemo(() => (L ? learnPerWeek(L, nDays) : null), [L, nDays])
}
// 運動の時間：LifeLog の「運動・健康」＋ Studyplus の運動の教材（Goals など）。Studyplus を読み込み中は null
export function useExerciseTime(s) {
  const sum = useLogSummary(s)
  const w = useStudyplusWindow()
  const actionMap = s.profile.settings?.actionMap, learnMap = s.profile.settings?.learnMap
  return useMemo(() => {
    if (w.recs == null || (!sum && !s.lifelog?.error)) return null
    return exerciseTime({ sum, spRecs: w.recs, actionMap: actionMap || {}, learnMap: learnMap || {} })
  }, [sum, w.recs, actionMap, learnMap, s.lifelog])
}
