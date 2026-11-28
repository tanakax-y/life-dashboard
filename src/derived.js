// 複数の画面で使う計算結果（シミュレーション・LifeLog 集計）をまとめて作る
import { useMemo } from './lib.js'
import { defaultPlan, financialAssets, buildFlows, runDeterministic, runMonteCarlo, summarize } from './sim.js'
import { summarizeLifelog } from './analysis.js'
import { S } from './store.js'

export function currentPlan(s = S) {
  const row = s.ld_cf_plans.find(p => p.is_default) || s.ld_cf_plans[0] || null
  const plan = row?.params?.incomes ? row.params : defaultPlan(s.profile, s.ld_people)
  return { row, plan }
}

export function computeSim(s, plan, opts = {}) {
  const fa = financialAssets(s.ld_accounts, s.ld_balances)
  const initial = plan.initialAssets ?? fa.fin
  const ctx = { profile: s.profile, people: s.ld_people, events: s.ld_events }
  const flows = buildFlows(plan, ctx)
  const rows = runDeterministic(flows, initial, plan.returnMean ?? 3)
  const mc = opts.mc === false ? null : runMonteCarlo(flows, initial, plan.returnMean ?? 3, plan.returnVol ?? 10, opts.n || 1000, 42)
  return { plan, initial, fa, ctx, flows, det: { rows, ...summarize(rows, s.profile.retire_age || 65) }, mc }
}

export function useSim(s) {
  return useMemo(() => { const { plan, row } = currentPlan(s); return { ...computeSim(s, plan), row } },
    [s.profile, s.ld_people, s.ld_events, s.ld_cf_plans, s.ld_accounts, s.ld_balances])
}
export function useLogSummary(s) {
  return useMemo(() => summarizeLifelog(s.lifelog, s.profile.settings?.actionMap || {}), [s.lifelog, s.profile.settings?.actionMap])
}
