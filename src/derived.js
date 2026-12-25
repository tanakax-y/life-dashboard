// 複数の画面で使う計算結果（シミュレーション・LifeLog 集計）をまとめて作る
import { useMemo, todayKey } from './lib.js'
import { defaultPlan, financialAssets, buildFlows, runMonteCarlo, summarize, whatifMarket, runBuckets, bucketBalances, defaultBuckets, BUCKET_KEYS, DIV_TAX } from './sim.js'
import { loansForSim } from './loan.js'
import { payoutMode } from './flows-plus.js'
import { linkPolicies } from './policies.js'
import { summarizeLifelog, learnTime, exerciseTime, learnPerWeek, q2Time, Q2_DIMS_DEFAULT } from './analysis.js'
import { useStudyplusWindow } from './studyplus.js'
import { S } from './store.js'
import { refineLifelog, refineCfg, useDevWindows } from './refine.js'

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
  let plan = row?.params?.incomes ? row.params : defaultPlan(s.profile, s.ld_people)
  // 保険は「リスク・保険」の記録とつなぐ（記録があれば、前提の保険の表のかわりに使う）
  const ins = (s.ld_insurance_policies || []).filter(x => !x.archived)
  if (ins.length) {
    const partner = (s.ld_people || []).find(p => p.relation === 'partner')
    plan = { ...plan, policies: linkPolicies(ins, plan.policyExtra || {}, { partnerName: partner?.name, retireAge: s.profile?.retire_age || 65, birthYear: s.profile?.birthday ? Number(s.profile.birthday.slice(0, 4)) : null }), _linkedPolicies: true }
  }
  return { row, plan }
}

export function computeSim(s, plan, opts = {}) {
  const fa = financialAssets(s.ld_accounts, s.ld_balances)
  const initial = plan.initialAssets ?? fa.fin
  // 行く予定の旅の費用も、未来の出来事と同じく支出に入れる
  const today = todayKey()
  const planned = tripEvents(s.ld_trips || []).filter(e => e.trip.status === 'plan' && e.date >= today && e.cost)
  // 住宅ローン：住宅ローンのタブで選んだシナリオの、年ごとの返済額と年末の残高（万円）
  const loans = loansForSim(s.ld_loans || [], opts.loanScenario)
  const loanYears = {}, loanBal = {}
  for (const L of loans) for (const [y, o] of Object.entries(L.byYear)) { (loanYears[y] ||= { pay: 0 }).pay += o.pay; loanBal[y] = (loanBal[y] || 0) + o.balance }
  const ctx = { profile: s.profile, people: s.ld_people, events: [...s.ld_events, ...planned], loanYears, loanBal, loans: s.ld_loans || [] }
  let flows = buildFlows(plan, ctx)
  let mk = whatifMarket(plan, flows) // もしもの出来事：暴落・運用成績の変化
  // 区分（現預金・投信・持株会・DC）ごとに別々の利回りで計算。出発点はバランスシートの残高（前提で金額を指定したら、その割合で割り振る）
  const ra = s.profile.retire_age || 65
  let init = bucketBalances(s.ld_accounts, s.ld_balances)
  const tot = BUCKET_KEYS.reduce((x, k) => x + init[k], 0)
  if (plan.initialAssets != null) init = tot > 0 ? Object.fromEntries(BUCKET_KEYS.map(k => [k, init[k] * initial / tot])) : { cash: initial, fx: 0, invest: 0, espp: 0, dc: 0 }
  let rows = runBuckets(flows, init, plan, ra, mk.shocks, mk.ret, loanBal)
  // 老後の受け取り（パターン）を使うとき：1回目の DC の残高から受け取りを決めて、もう1回組み立てる
  if (payoutMode(plan)) {
    const r1 = rows, at = age => { const r = r1.find(x => x.age === age); return r ? ((r.by.dc || 0) + (r.dcPay || 0)) * 10000 : 0 }
    ctx.dcValueAt = at
    flows = buildFlows(plan, ctx); mk = whatifMarket(plan, flows)
    rows = runBuckets(flows, init, plan, ra, mk.shocks, mk.ret, loanBal)
  }
  ctx.bucketInit = init; ctx.loanBal = loanBal // リスクのシナリオも同じ出発点・ローン残高で
  // モンテカルロは合計で：区分の利回り・変動を残高で重みづけ（区分どうしは同じ向きに動くとして単純化）
  const B = { ...defaultBuckets(plan) }; for (const k of BUCKET_KEYS) B[k] = { ...B[k], ...(plan.buckets?.[k] || {}) }
  const retOf = { cash: Number(B.cash.ret) || 0, fx: Number(B.fx.ret) || 0, invest: Number(B.invest.ret) || 0, espp: (Number(B.espp.growth) || 0) + (Number(B.espp.divYield) || 0) * (1 - DIV_TAX), dc: Number(B.dc.ret) || 0 }
  const volOf = { cash: 0, fx: Number(B.fx.vol) || 0, invest: Number(B.invest.vol ?? plan.returnVol ?? 10), espp: Number(B.espp.vol ?? 20), dc: Number(B.dc.vol ?? plan.returnVol ?? 10) }
  const T0 = BUCKET_KEYS.reduce((x, k) => x + Math.max(0, init[k]), 0) || 1
  const mean = plan.buckets ? BUCKET_KEYS.reduce((x, k) => x + retOf[k] * Math.max(0, init[k]) / T0, 0) : plan.returnMean ?? 3
  const vol = plan.buckets ? BUCKET_KEYS.reduce((x, k) => x + volOf[k] * Math.max(0, init[k]) / T0, 0) : plan.returnVol ?? 10
  const mc = opts.mc === false ? null : runMonteCarlo(flows, initial, mean, vol, opts.n || 1000, 42, mk.shocks, mk.ret)
  // 現金を除いた運用資産（投信・持株会・DC）だけの利回り・変動（資産価格の指数・現金の持ち方を試すカードで使う）
  const RISK = BUCKET_KEYS.filter(k => k !== 'cash' && k !== 'fx')
  const R0 = RISK.reduce((x, k) => x + Math.max(0, init[k]), 0)
  const riskMean = plan.buckets && R0 > 0 ? RISK.reduce((x, k) => x + retOf[k] * Math.max(0, init[k]) / R0, 0) : plan.returnMean ?? 3
  const riskVol = plan.buckets && R0 > 0 ? RISK.reduce((x, k) => x + volOf[k] * Math.max(0, init[k]) / R0, 0) : plan.returnVol ?? 10
  return { plan, initial, init, fa, ctx, flows, loans, mcMean: mean, mcVol: vol, riskMean, riskVol, cashRet: plan.buckets ? retOf.cash : 0, det: { rows, ...summarize(rows, ra) }, mc }
}

export function useSim(s) {
  return useMemo(() => { const { plan, row } = currentPlan(s); return { ...computeSim(s, plan), row } },
    [s.profile, s.ld_people, s.ld_events, s.ld_trips, s.ld_cf_plans, s.ld_accounts, s.ld_balances, s.ld_loans])
}
// LifeLog の集計。粒度の荒い記録を補正（refine.js：たばこ・準備に混ざったアプリ制作、寝かしつけのまま眠った時間、夜の記録なし）してから集計する。
// どの画面も同じ補正後の時間を使う。sum.refine に補正の中身、sum.raw に補正前の集計
export function useLogSummary(s) {
  const dev = useDevWindows()
  const map = s.profile.settings?.actionMap, rc = s.profile.settings?.refine
  return useMemo(() => {
    // 同じ入力なら画面どうしで1回の計算を使い回す（学び・運動・第2領域の集計からも呼ばれるため）
    const key = [s.lifelog, map, rc, dev]
    if (sumCache.key && sumCache.key.every((x, i) => x === key[i])) return sumCache.val
    const m = map || {}, cfg = refineCfg(s.profile.settings)
    const raw = summarizeLifelog(s.lifelog, m)
    let val = raw
    if (raw && cfg.on) { const r = refineLifelog(s.lifelog, m, cfg, dev); const out = summarizeLifelog(r.ll, m); val = out && { ...out, raw, refine: { ...r.report, cfg } } }
    sumCache = { key, val }
    return val
  }, [s.lifelog, map, rc, dev])
}
let sumCache = { key: null, val: null }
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
// 第2領域の時間：学び＋運動＋えらんだ LifeLog の分類（設定 q2.dims、既定は家族）。重なりは1回。Studyplus を読み込み中は null
export function useQ2Time(s) {
  const sum = useLogSummary(s)
  const w = useStudyplusWindow()
  const subjects = s.ld_learn_subjects
  const actionMap = s.profile.settings?.actionMap, learnMap = s.profile.settings?.learnMap, dims = s.profile.settings?.q2?.dims
  return useMemo(() => {
    if (w.recs == null || (!sum && !s.lifelog?.error)) return null
    return q2Time({ sum, spRecs: w.recs, actionMap: actionMap || {}, learnMap: learnMap || {}, subjects: subjects.filter(x => !x.archived), dims: dims || Q2_DIMS_DEFAULT })
  }, [sum, w.recs, subjects, actionMap, learnMap, dims, s.lifelog])
}
