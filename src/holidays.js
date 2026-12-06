// 日本の祝日（2000年〜）。法律の決まりから計算する（ネットには取りに行かない）
// 振替休日・国民の休日・2019年の即位・2020/2021年の五輪の移動も入れてある。春分・秋分は計算式（2099年まで）
const cache = new Map()
const p2 = n => String(n).padStart(2, '0')
// その月の n 回目の月曜日
const nthMon = (y, m, n) => { const w = new Date(y, m - 1, 1).getDay(); return 1 + ((8 - w) % 7) + (n - 1) * 7 }

function build(y) {
  const h = new Map(), add = (m, d, name) => h.set(`${y}-${p2(m)}-${p2(d)}`, name)
  const t = y - 1980, q = Math.floor(t / 4)
  add(1, 1, '元日')
  add(1, nthMon(y, 1, 2), '成人の日')
  add(2, 11, '建国記念の日')
  if (y >= 2020) add(2, 23, '天皇誕生日')
  add(3, Math.floor(20.8431 + 0.242194 * t - q), '春分の日')
  add(4, 29, y >= 2007 ? '昭和の日' : 'みどりの日')
  add(5, 3, '憲法記念日')
  if (y >= 2007) add(5, 4, 'みどりの日')
  add(5, 5, 'こどもの日')
  if (y === 2020) add(7, 23, '海の日'); else if (y === 2021) add(7, 22, '海の日')
  else if (y >= 2003) add(7, nthMon(y, 7, 3), '海の日'); else add(7, 20, '海の日')
  if (y === 2020) add(8, 10, '山の日'); else if (y === 2021) add(8, 8, '山の日'); else if (y >= 2016) add(8, 11, '山の日')
  add(9, y >= 2003 ? nthMon(y, 9, 3) : 15, '敬老の日')
  add(9, Math.floor(23.2488 + 0.242194 * t - q), '秋分の日')
  if (y === 2020) add(7, 24, 'スポーツの日'); else if (y === 2021) add(7, 23, 'スポーツの日')
  else add(10, nthMon(y, 10, 2), y >= 2020 ? 'スポーツの日' : '体育の日')
  add(11, 3, '文化の日')
  add(11, 23, '勤労感謝の日')
  if (y <= 2018) add(12, 23, '天皇誕生日')
  if (y === 2019) { add(5, 1, '天皇の即位の日'); add(10, 22, '即位礼正殿の儀') }
  // 国民の休日（祝日にはさまれた平日）
  for (let d = new Date(y, 0, 2); d.getFullYear() === y; d.setDate(d.getDate() + 1)) {
    const k = key(d), prev = new Date(d), next = new Date(d); prev.setDate(d.getDate() - 1); next.setDate(d.getDate() + 1)
    if (d.getDay() !== 0 && !h.has(k) && h.has(key(prev)) && h.has(key(next))) h.set(k, '国民の休日')
  }
  // 振替休日（日曜の祝日のあと、祝日でない最初の日）
  for (const k of [...h.keys()].sort()) {
    const d = new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10))
    if (d.getDay() !== 0) continue
    do d.setDate(d.getDate() + 1); while (h.has(key(d)))
    if (d.getFullYear() === y) h.set(key(d), '振替休日')
  }
  return h
}
const key = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`

// 'YYYY-MM-DD' → 祝日の名前（祝日でなければ ''）
export function holidayName(k) {
  const y = +k.slice(0, 4)
  if (!(y >= 2000 && y <= 2099)) return ''
  if (!cache.has(y)) cache.set(y, build(y))
  return cache.get(y).get(k) || ''
}
