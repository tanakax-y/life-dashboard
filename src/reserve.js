// 現金の持ち方を試す：押し目買い資金・下落の年に投資を売らずに済む資金（現金の取り置き）を、1,000通りの相場で比べる
// 相場は将来の見通しの1,000通りと同じ乱数（各年の「平均からのずれ」z）を使い、運用資産の平均・変動だけ差し替えられる。
// 金額は万円。取り置きの額は「いまのお金の価値」で決め、インフレで毎年ふくらませる。結果もいまのお金の価値に直して比べる。
//
// 1年の動き（i ≥ 1。0年目は出発点の収支だけ）
//   ① 運用：投資 × (1 + r)、現金 × (1 + 現金の利回り)
//   ② その年の収支：プラスは現金へ。マイナスは現金から払い、足りない分は投資を売る
//   ③ 押し目買い：その年の運用成績が「何%以下」なら、現金から決めた額を投資へ
//   ④ 取り置きの調整：現金が取り置きより多ければ、超えた分を投資へ。
//      少なければ投資を売って取り置きに戻す。ただし「下落の年は売らない」なら、運用成績がマイナスの年は戻さない
export function reserveRun({ z, flows, initial, mean, vol, cashRet = 0, infl = 1, reserve = 0, dipAt = -20, dipBuy = 1000, protect = true }) {
  const T = flows.length, n = z[0]?.length || 0
  const m = mean / 100, s = vol / 100, rc = cashRet / 100, inf = infl / 100
  const finals = new Float64Array(n), failAt = new Int16Array(n).fill(-1), soldDown = new Float64Array(n), dips = new Int16Array(n)
  for (let p = 0; p < n; p++) {
    let cash = Math.min(Math.max(0, reserve), Math.max(0, initial)), inv = initial - cash, failed = false, f = 1
    for (let i = 0; i < T; i++) {
      let r = 0
      if (i > 0) {
        f *= 1 + inf
        r = Math.min(2, Math.max(-0.9, m + s * z[i][p]))
        if (cash + inv > 0) { inv = inv > 0 ? inv * (1 + r) : inv; cash = cash > 0 ? cash * (1 + rc) : cash }
      }
      const net = flows[i].net
      if (net >= 0) cash += net
      else { const need = -net, c = Math.min(Math.max(0, cash), need); cash -= c; if (need - c > 0) { inv -= need - c; if (r < 0) soldDown[p] += need - c } }
      if (i > 0) {
        const R = reserve * f
        if (r * 100 <= dipAt && cash > 0 && dipBuy > 0) { const b = Math.min(cash, dipBuy * f); cash -= b; inv += b; dips[p]++ }
        if (cash > R) { inv += cash - R; cash = R }
        else if (cash < R && inv > 0 && !(protect && r < 0)) { const b = Math.min(inv, R - cash); inv -= b; cash += b }
      }
      if (!failed && cash + inv < 0) { failed = true; failAt[p] = flows[i].age }
    }
    finals[p] = (cash + inv) / f
  }
  return { finals, failAt, soldDown, dips }
}

const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))]
// 取り置きの額ごとに比べる。base は取り置きなし（全部投資）
export function reserveCompare(opt, reserves) {
  const base = reserveRun({ ...opt, reserve: 0, dipBuy: 0 })
  const n = base.finals.length
  return reserves.map(R => {
    const x = R === 0 && !opt.dipBuy ? base : reserveRun({ ...opt, reserve: R })
    const s = Array.from(x.finals).sort((a, b) => a - b)
    let win = 0; const d = new Float64Array(n)
    for (let p = 0; p < n; p++) { d[p] = x.finals[p] - base.finals[p]; if (d[p] > 0.5) win++ }
    const ds = Array.from(d).sort((a, b) => a - b)
    const ok = Array.from(x.failAt).filter(a => a < 0).length
    const sold = Array.from(x.soldDown).sort((a, b) => a - b)
    return { R, success: ok / n, p10: q(s, 0.1), p50: q(s, 0.5), p90: q(s, 0.9), win: win / n, d10: q(ds, 0.1), d50: q(ds, 0.5), d90: q(ds, 0.9), soldDown: q(sold, 0.5), dips: Array.from(x.dips).reduce((a, b) => a + b, 0) / n }
  })
}
