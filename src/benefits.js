// 子育て・給付：国・東京都・江東区の制度を、子どもの誕生日から「いつ・いくら入るか（減るか）」にする。金額は円
// 各制度に出典と確かめた日を持たせる。plan.benefits[id] = { on, amount（1人・1か月または1年の額の上書き） }
// 確認日 2026-12（制度は年度ごとに変わるため、毎年4月に見直す）

const ymAdd = (s, n) => { const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)) - 1 + n; return `${y + Math.floor(m / 12)}-${String(((m % 12) + 12) % 12 + 1).padStart(2, '0')}` }
const ymOf = d => String(d).slice(0, 7)
// 18歳に達した日以後の最初の3月（4/1生まれは前の年度扱い）
const endOf18 = bd => { const y = Number(bd.slice(0, 4)), md = bd.slice(5, 10); return `${y + 18 + (md >= '04-02' ? 1 : 0)}-03` }
// その月の年度での学年（小1=1、中1=7、高1=10）。schoolStage と同じく4/2〜翌4/1生まれが同じ学年
const gradeIn = (bd, ym) => { const by = Number(bd.slice(0, 4)), md = bd.slice(5, 10); const sy = md >= '04-02' ? by + 1 : by; const fy = Number(ym.slice(5, 7)) >= 4 ? Number(ym.slice(0, 4)) : Number(ym.slice(0, 4)) - 1; return fy - sy - 6 + 1 }
const monthsOld = (bd, ym) => (Number(ym.slice(0, 4)) - Number(bd.slice(0, 4))) * 12 + Number(ym.slice(5, 7)) - Number(bd.slice(5, 7))

export const BENEFITS = [
  { id: 'jidou', level: '国', name: '児童手当', kind: 'income', unit: 'month', amount: 10000, note: '0〜2歳 1.5万・3歳〜高校生年代 1万（第3子以降 3万）。所得制限なし。偶数月に前の2か月分',
    url: 'https://www.cfa.go.jp/policies/kokoseido/jidouteate/annai', match: /児童手当|ジドウテアテ/,
    monthly: (c, ym, ctx) => { const mo = monthsOld(c.birthday, ym); if (mo < 1 || ym > endOf18(c.birthday)) return 0; if (ctx.order >= 3) return 30000; return mo <= 36 ? 15000 : ctx.amount },
    payMonth: ym => { const m = Number(ym.slice(5, 7)); return m % 2 === 0 ? ymAdd(ym, 2) : ymAdd(ym, 1) } }, // 1月分→2月、2月分→4月、3月分→4月…（偶数月に前の2か月分）
  { id: 's018', level: '東京都', name: '018サポート', kind: 'income', unit: 'month', amount: 5000, note: '0〜18歳に月5,000円。所得制限なし。8月（4〜7月分）・12月（8〜11月分）・4月（12〜3月分）',
    url: 'https://www.fukushi.metro.tokyo.lg.jp/kodomo/kosodate/018/index.html', match: /018|ゼロイチハチ/,
    monthly: (c, ym, ctx) => (ym <= endOf18(c.birthday) && monthsOld(c.birthday, ym) >= 0 ? ctx.amount : 0),
    payMonth: ym => { const m = Number(ym.slice(5, 7)), y = Number(ym.slice(0, 4)); if (m >= 4 && m <= 7) return `${y}-08`; if (m >= 8 && m <= 11) return `${y}-12`; return `${m === 12 ? y + 1 : y}-04` } },
  { id: 'kyushoku', level: '東京都・江東区', name: '学校給食費の無償化', kind: 'saving', unit: 'year', amount: 55000, note: '区立小・中学校の給食費（1人・年の目安。小学校 約5万・中学校 約6万）。教育費の試算から減る分',
    url: 'https://www.city.koto.lg.jp/', perYear: (c, fy) => { const g = gradeIn(c.birthday, `${fy}-04`); return g >= 1 && g <= 9 ? 1 : 0 } },
  { id: 'hs_tuition', level: '国・東京都', name: '高校の授業料支援', kind: 'saving', unit: 'year', amount: 118800, note: '公立は授業料 11.88万が実質無償。私立は国の上限45.7万（2026年度から所得制限なし）＋都の上乗せ。私立に行くなら額を直す',
    url: 'https://www.mext.go.jp/a_menu/shotou/mushouka/index.htm', perYear: (c, fy) => { const g = gradeIn(c.birthday, `${fy}-04`); return g >= 10 && g <= 12 ? 1 : 0 } },
  { id: 'jh_private', level: '東京都', name: '私立中学校の授業料助成', kind: 'saving', unit: 'year', amount: 100000, off: true, note: '都内在住で私立中学に通うとき年10万円（所得制限なし）。私立に行くときだけ',
    url: 'https://www.metro.tokyo.lg.jp/', perYear: (c, fy) => { const g = gradeIn(c.birthday, `${fy}-04`); return g >= 7 && g <= 9 ? 1 : 0 } },
  { id: 'tmu', level: '東京都', name: '都立大学などの授業料の実質無償化', kind: 'saving', unit: 'year', amount: 520800, off: true, note: '都内在住の家庭の子が都立大学・都立産業技術大学院大学などに通うとき（所得制限なし）',
    url: 'https://www.metro.tokyo.lg.jp/', perYear: (c, fy) => { const g = gradeIn(c.birthday, `${fy}-04`); return g >= 13 && g <= 16 ? 1 : 0 } },
  { id: 'iryo', level: '東京都・江東区', name: '子どもの医療費助成', kind: 'saving', unit: 'year', amount: 30000, note: '18歳の年度末まで保険診療の自己負担なし（1人・年の目安）',
    url: 'https://www.city.koto.lg.jp/', perYear: (c, fy) => { const g = gradeIn(c.birthday, `${fy}-04`); return g <= 12 ? 1 : 0 } },
]

// 制度ごとの設定（オン/オフ・額の上書き）
export const benefitCfg = (plan, b) => { const o = plan.benefits?.[b.id] || {}; return { on: o.on ?? !b.off, amount: o.amount != null && o.amount !== '' ? Number(o.amount) : b.amount } }

/* 月ごとの入金（income）と、年ごとの浮く額（saving）
   返り値 pays: [{ ym（入金の月）, id, name, child, amount, months:[対象月] }]、savings: [{ fy, id, name, child, amount }] */
export function benefitFlows(plan, people = [], fromYm, toYm) {
  const kids = people.filter(p => p.relation === 'child' && p.birthday).sort((a, b) => (a.birthday < b.birthday ? -1 : 1))
  const pays = {}, savings = []
  kids.forEach((c, i) => {
    for (const b of BENEFITS) {
      const cfg = benefitCfg(plan, b); if (!cfg.on) continue
      if (b.monthly) {
        let ym = ymAdd(fromYm, -12) // 前の月の分が後で入るため、少し前から数える
        while (ym <= toYm) {
          const v = b.monthly(c, ym, { amount: cfg.amount, order: i + 1 })
          if (v) { const pm = b.payMonth(ym); if (pm >= fromYm && pm <= toYm) { const k = `${pm}|${b.id}|${c.id}`; const o = (pays[k] ||= { ym: pm, id: b.id, name: b.name, child: c.name, amount: 0, months: [] }); o.amount += v; o.months.push(ym) } }
          ym = ymAdd(ym, 1)
        }
      } else if (b.perYear) {
        for (let fy = Number(fromYm.slice(0, 4)); fy <= Number(toYm.slice(0, 4)); fy++) { const k = b.perYear(c, fy); if (k) savings.push({ fy, id: b.id, name: b.name, child: c.name, amount: cfg.amount * k }) }
      }
    }
  })
  return { pays: Object.values(pays).sort((a, b) => (a.ym < b.ym ? -1 : 1)), savings, kids }
}

// 暦年ごとの合計（円）：入金と、浮く額
export function benefitsByYear(plan, people, fromYear, toYear) {
  const { pays, savings } = benefitFlows(plan, people, `${fromYear}-01`, `${toYear}-12`)
  const out = {}
  for (const p of pays) { const y = Number(p.ym.slice(0, 4)); (out[y] ||= { income: 0, saving: 0, items: {} }).income += p.amount; out[y].items[p.name] = (out[y].items[p.name] || 0) + p.amount }
  for (const s of savings) { const o = (out[s.fy] ||= { income: 0, saving: 0, items: {} }); o.saving += s.amount; o.items[s.name] = (o.items[s.name] || 0) + s.amount }
  return out
}
