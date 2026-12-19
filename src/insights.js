// 複合評価（かけ合わせ）：1つの数字では見えないことを、時間・お金・記録・キャリア・保険をかけ合わせて点検する
// ライフDD（単線の所見）とデジタルツイン（6つの面のスコア）は残したまま、その上に「評価・コメント・問い」を足す。
// 各項目は { key, area, title, sev: high|mid|low|good|info, metrics: [[ラベル, 値]], comment, question, go: [page, sub] }
// 目安・業界の一般論は、どれも「目安」と明記し、前提（設定）で変えられるものは S.profile.settings の値を使う
import { dayKey, addDays, keyToDate, avg, sum, clamp, round, ageAt, todayKey, daysBetween } from './lib.js'
import { dimHoursPerWeek, dimOf, avgSleep, healthAvg, weekList, insuranceYearly, monthlyLiving } from './analysis.js'
import { financialAssets, bucketBalances } from './sim.js'
import { salaryYear, incomeYear, YEN } from './income.js'
import { bookByCategory, defaultDest } from './living.js'

const man = v => (v == null || isNaN(v) ? '—' : `${round(v, Math.abs(v) >= 100 ? 0 : 1).toLocaleString()}万円`)
const yen = v => `${Math.round(v).toLocaleString()}円`
const h1 = v => `${round(v, 1)}h`
const pc = v => `${Math.round(v * 100)}%`
const nowY = () => new Date().getFullYear()
const ymOf = d => d.slice(0, 7)

// 「アプリ制作」に当たる LifeLog の項目・ブラウザのサイト
const DEV_ACTION = /アプリ|制作|開発|コーディング|プログラミ|Claude|個人開発|💻|🛠/i
const DEV_HOST = /(^|\.)(claude\.ai|code\.claude\.com|platform\.claude\.com|github\.com|supabase\.com|supabase\.co|vercel\.com|stackblitz\.com|codepen\.io)$/i
// 役職（管理職）・銀行・学校
const MANAGER = /長|マネージャ|マネジャ|Manager|Head|部長|課長|次長|リーダー/i
const SCHOOL = /学校|大学|高校|中学|小学|浪人|大学院|専門学校/
const BANK = /銀行|信託|証券|bank/i

/* ---------- 時間の下ごしらえ ---------- */
// 区間 [s, e) のうち、夜（21時〜翌6時）の分数
function nightMin(s, e) {
  let t = 0
  for (let x = s; x < e; x += 5 * 6e4) { const h = new Date(x).getHours(); if (h >= 21 || h < 6) t += Math.min(5, (e - x) / 6e4) }
  return t
}
// 日 × 次元の分数（直近 nDays、end の日まで）
function dimByDay(s, map, end, nDays) {
  const out = {}
  for (let i = 0; i < nDays; i++) {
    const k = dayKey(addDays(end, -i)), d = s.byDay[k]; if (!d) continue
    const o = (out[k] = {})
    for (const [id, m] of Object.entries(d)) { const a = s.actions[id]; const dim = DEV_ACTION.test(a?.name || '') ? 'dev' : dimOf(a, map); o[dim] = (o[dim] || 0) + m }
  }
  return out
}
// ブラウザの履歴から、日ごとのアプリ制作の目安（分）と時間帯。日（日本時間）× サイトの訪問回数と最初・最後の時刻しかないので、推定
function devDays(webDays) {
  if (!webDays?.length) return null
  const by = {}
  for (const r of webDays) {
    if (!DEV_HOST.test(r.host || '')) continue
    const o = (by[r.day] ||= { visits: 0, spans: [] })
    o.visits += r.visits
    if (r.first_at && r.last_at) o.spans.push([Date.parse(r.first_at), Date.parse(r.last_at)])
  }
  const last = webDays.reduce((m, r) => (r.day > m ? r.day : m), '')
  for (const o of Object.values(by)) {
    // 最初〜最後の時刻のまとまり（重なりは1回）を、訪問回数×6分を上限にする
    const xs = o.spans.sort((a, b) => a[0] - b[0]); let span = 0, cs = 0, ce = -Infinity
    for (const [a, b] of xs) { if (a > ce) { if (ce > cs) span += ce - cs; cs = a; ce = b } else if (b > ce) ce = b }
    if (ce > cs) span += ce - cs
    o.min = Math.min(span / 6e4, o.visits * 6, 8 * 60)
    o.window = xs.length ? [xs[0][0], Math.max(...xs.map(x => x[1]))] : null
  }
  return { by, last }
}

/* ================= 本体 ================= */
export function crossInsights({ S, sum: s, health, sim, learn, exercise, web, finReady }) {
  const I = []
  const add = x => I.push(x)
  const set = S.profile.settings || {}
  const map = set.actionMap || {}
  const age = ageAt(S.profile.birthday)
  const birthY = S.profile.birthday ? Number(S.profile.birthday.slice(0, 4)) : null
  const { perWeek: pw, covered } = dimHoursPerWeek(s, map, 28)
  const hasTime = s && covered >= 7
  const plan = sim?.plan
  const ctx = sim?.ctx
  const Y = nowY()
  // 年収（額面）・手取り（この年の所得に対する手取り）。円
  let gross = null, net = null
  if (plan?.salary && ctx) { try { const iy = incomeYear(plan, ctx, Y); gross = iy.gross; net = iy.netOwn } catch (e) { console.warn(e) } }
  if (!gross && plan?.salary?.history?.length) { const h = plan.salary.history[plan.salary.history.length - 1]; gross = h.pay; net = h.pay - (h.social || 0) - (h.withheld || 0) * 1.6 }
  const book = finReady && S.ld_fin_transactions?.length ? bookByCategory(S.ld_fin_transactions, S.ld_fin_categories, 12, ymOf(todayKey())) : null
  const bookBy = re => (book ? sum(book.rows.filter(r => re.test(r.name)).map(r => r.total)) : 0)
  const fa = financialAssets(S.ld_accounts, S.ld_balances)
  const living = monthlyLiving(S, sim) // 万円/月
  const sl = avgSleep(s, health)

  // ---- 実質の時間（記録の補正）：ログの整合から、睡眠・家族・アプリ制作を推定し直す ----
  const T = { ...pw }
  let familyNight = 0, sleepGap = null, devH = null, devSrc = '', smokeDev = null
  if (hasTime) {
    // 家族の時間のうち夜（21〜6時）の分。寝かしつけの延長で眠っている可能性がある
    const end = Date.now(), from = addDays(new Date(), -28).getTime()
    let fam = 0
    for (const x of s.spans) { if (x.e < from || x.s > end) continue; if (dimOf(s.actions[x.aid], map) !== 'family') continue; const a = Math.max(x.s, from), b = Math.min(x.e, end); fam += (b - a) / 6e4; familyNight += nightMin(a, b) }
    familyNight = familyNight / 60 / covered * 7 // h/週
    const hs = healthAvg(health, 'sleep_hours', 28)
    if (hs && hs.n >= 7) sleepGap = hs.v * 7 - (pw.sleep || 0) // ヘルスケアの睡眠 − LifeLog の睡眠（h/週）
  }
  // アプリ制作：LifeLog に項目があればそれ、なければブラウザの履歴から推定
  const devAct = s ? Object.values(s.actions).filter(a => DEV_ACTION.test(a.name)) : []
  const dd = devDays(web?.days)
  if (devAct.length && hasTime) {
    const ids = new Set(devAct.map(a => a.id)); let m = 0
    for (let i = 0; i < 28; i++) { const d = s.byDay[dayKey(addDays(new Date(), -i))]; if (d) for (const [id, v] of Object.entries(d)) if (ids.has(id)) m += v }
    devH = m / 60 / covered * 7; devSrc = `LifeLog「${devAct.map(a => a.name).join('・')}」`
  } else if (dd) {
    const endD = keyToDate(dd.last), days = Array.from({ length: 28 }, (_, i) => dayKey(addDays(endD, -i)))
    devH = sum(days.map(k => dd.by[k]?.min || 0)) / 60 / 4; devSrc = `ブラウザの履歴から推定（${dd.last.slice(5).replace('-', '/')}までの4週）`
  }

  /* ---- 1. 労働時間 × 年収（実質の時給） ---- */
  if (hasTime && pw.work && gross) {
    const job = currentJob(S)
    const mgr = job && MANAGER.test(job.role || '')
    const w = pw.work, mv = pw.move || 0
    const hourly = gross / (w * 52), hourlyNet = net / (w * 52), hourlyAll = net / ((w + mv) * 52)
    const lost = 1 - 40 / w
    add({ key: 'work-pay', area: '時間 × お金', title: '労働時間と年収：実質の時給',
      sev: w > 55 ? 'high' : w > 48 ? 'mid' : 'good',
      metrics: [['仕事', `${h1(w)}/週`], ['通勤・移動', `${h1(mv)}/週`], ['年収（額面）', man(gross / YEN)], ['手取り', man(net / YEN)], ['時給（額面）', yen(hourly)], ['時給（手取り）', yen(hourlyNet)], ['時給（手取り・移動込み）', yen(hourlyAll)]],
      comment: `週${round(w)}時間は、週40時間で同じ年収を得る場合に比べて時給が約${pc(lost > 0 ? lost : 0)}低い計算です。${mgr ? `いまの役割（${job.role}）は管理職で残業代がつかないため、働く時間が1時間増えるごとに時給が下がります。` : '残業代がつくなら、長く働くほど年収は増えますが、そのぶん健康・家族・自己投資の時間が減ります。'}`,
      question: `週${round(w)}時間のうち「自分でなくてもいい仕事」は何時間ありますか？ 週5時間減らせたら、その時間を何に使いますか？`, go: ['log'] })
  }

  /* ---- 2. 労働時間 × 習慣の数 ---- */
  if (hasTime && s.habitItems?.length) {
    const hs = s.habitItems, slots = sum(hs.map(h => h.target || 7))
    const sleepH = sl ? sl.h * 7 : 49
    const free = Math.max(0, 168 - sleepH - (pw.work || 0) - (pw.move || 0) - (pw.life || 0) - (pw.chores || 0))
    const ws = weekList(4)
    const rateOf = h => { const xs = ws.map(w => s.habitWeeks[w]?.[h.id]).filter(Boolean); if (!xs.length) return null; const t = h.target || 7; return avg(xs.map(x => clamp(x.done / Math.max(1, t - x.rest), 0, 1))) }
    const rates = hs.map(h => ({ h, r: rateOf(h) })).filter(x => x.r != null).sort((a, b) => a.r - b.r)
    const total = rates.length ? avg(rates.map(x => x.r)) : null
    const low = rates.filter(x => x.r < 0.3)
    add({ key: 'habits', area: '時間 × 習慣', title: `習慣の数（${hs.length}個）と使える時間`,
      sev: hs.length >= 12 && total != null && total < 0.6 ? 'mid' : total != null && total >= 0.75 ? 'good' : 'low',
      metrics: [['習慣', `${hs.length}個・週${slots}回の約束`], ['1日あたり', `${round(slots / 7, 1)}回`], ['自由に使える時間の目安', `${h1(free)}/週`], ['達成率（4週）', total != null ? pc(total) : '—'], ['3割未満の習慣', `${low.length}個`]],
      comment: `睡眠・仕事・移動・生活・家事を除くと、自由に使える時間は週${round(free)}時間ほど。そこに週${slots}回の習慣を入れているので、1回あたり使えるのは平均${Math.round(free * 60 / Math.max(1, slots))}分です。${low.length ? `達成率が3割未満の習慣（${low.slice(0, 4).map(x => x.h.name).join('・')}${low.length > 4 ? ' ほか' : ''}）は、いまの生活に入りきっていないサインかもしれません。` : ''}${rates.length >= 3 ? `よく続いているのは「${rates.slice(-3).reverse().map(x => x.h.name).join('」「')}」。` : ''}`,
      question: `${hs.length}個のうち、本当に効いている3つはどれですか？ 3割未満の習慣は「やめる」「回数を減らす」「別の習慣とまとめる」のどれにしますか？`, go: ['log'] })
  }

  /* ---- 3. アプリ制作は成長・生きがいになっているか ---- */
  if (devH != null && devH > 0.2) {
    const wl = (S.ld_wheel || []).slice(-1)[0]?.scores || {}
    const lh = learn?.h
    add({ key: 'dev', area: '時間 × 成長', title: 'アプリ制作の時間は、成長・生きがいとして数えられているか',
      sev: devAct.length ? 'good' : 'mid',
      metrics: [['アプリ制作', `${h1(devH)}/週`], ['出どころ', devSrc], ['学び（自己投資）として数えている時間', lh != null ? `${h1(lh)}/週` : '—'], ['生きがいの自己評価', wl.purpose ? `${wl.purpose}/10` : '—']],
      comment: devAct.length ? `アプリ制作は LifeLog で記録できています。成長（学び）と心・生きがいのどちらとして扱うかを「学び → テーマと連携」で決めると、ツインのスコアにも反映されます。`
        : `アプリ制作に週${round(devH, 1)}時間ほど使っていそうですが、LifeLog には制作の項目がないため、ツインの「成長」「時間の使い方」にも、ライフDD の自己投資にも入っていません。AI と開発のスキルを磨く時間として、いまのキャリア（市場 × IT）にもつながる可能性があります。`,
      question: 'アプリ制作は、あなたにとって「学び（刃を研ぐ）」「遊び・生きがい」「仕事の延長」のどれに近いですか？ 終わったあと、疲れていますか、満たされていますか？', go: ['log'] })
  }

  /* ---- 4. ログの整合：たばこ・準備の時間に、制作が混ざっていないか ---- */
  if (hasTime && (pw.smoke || 0) > 3) {
    const durs = s.spans.filter(x => x.s > addDays(new Date(), -28).getTime() && dimOf(s.actions[x.aid], map) === 'smoke').map(x => (x.e - x.s) / 6e4).sort((a, b) => a - b)
    const n = durs.length
    const per = n ? durs[Math.floor(n / 2)] : null // 1回の長さは真ん中の値（止め忘れの長い記録に引っぱられないように）
    const long = durs.filter(m => m > 30), longH = sum(long) / 60
    let dayDiff = null, overlap = null
    if (dd) {
      const endD = keyToDate(dd.last), D = dimByDay(s, map, endD, 42)
      const on = [], off = []; let ov = 0, sm = 0
      for (const [k, o] of Object.entries(D)) { const x = (o.smoke || 0) + (o.chores || 0); (dd.by[k]?.visits >= 5 ? on : off).push(x) }
      if (on.length >= 3 && off.length >= 3) dayDiff = { on: avg(on), off: avg(off), n: on.length }
      // 制作していた時間帯（ブラウザの最初〜最後）と、たばこの記録が重なっている割合
      for (const x of s.spans) {
        if (dimOf(s.actions[x.aid], map) !== 'smoke') continue
        const w = dd.by[dayKey(new Date(x.s))]?.window; sm += (x.e - x.s) / 6e4
        if (w) ov += Math.max(0, Math.min(x.e, w[1]) - Math.max(x.s, w[0])) / 6e4
      }
      if (sm > 60) overlap = ov / sm
    }
    smokeDev = dayDiff
    const book = bookBy(/タバコ|たばこ|煙草/)
    const hourly = gross && pw.work ? gross / (pw.work * 52) : null
    const susp = (per != null && per > 12) || long.length >= 3 || (dayDiff && dayDiff.on - dayDiff.off > 30)
    add({ key: 'smoke', area: 'ログの整合', title: 'たばこ・準備の時間に、ほかのこと（制作など）が混ざっていないか',
      sev: susp ? 'mid' : 'low',
      metrics: [['たばこ（記録）', `${h1(pw.smoke)}/週・${n}回（4週）`], ['1回の長さ（真ん中の値）', per != null ? `${Math.round(per)}分` : '—'], ['30分を超える記録', `${long.length}回・合計${h1(longH)}（4週）${long.length ? `・最長${h1(durs[n - 1] / 60)}` : ''}`], ['準備・家事', `${h1(pw.chores || 0)}/週`],
        ...(dayDiff ? [['制作した日／しない日のたばこ＋準備', `${Math.round(dayDiff.on)}分／${Math.round(dayDiff.off)}分（1日）`]] : []),
        ...(overlap != null ? [['制作の時間帯と重なるたばこ', pc(overlap)]] : []),
        ...(book ? [['たばこ代（12か月）', man(book / YEN)]] : []),
        ...(hourly ? [['時間の価値（時給換算・年）', man(pw.smoke * 52 * hourly / YEN)]] : [])],
      comment: `${per != null && per > 12 ? `1回のたばこは真ん中の値で${Math.round(per)}分と、一般的な1本（5〜7分ほど）より長めです。たばこの記録をつけたまま、考えごと・スマホ・アプリ制作をしている時間が含まれていそうです。` : ''}${long.length >= 3 ? `30分を超えるたばこの記録が${long.length}回・合計${round(longH, 1)}時間あり、止め忘れや、別のことをしていた時間がまとめて入っている可能性が高いです。` : ''}${dayDiff && dayDiff.on - dayDiff.off > 30 ? `制作した日は、たばこ＋準備が1日あたり${Math.round(dayDiff.on - dayDiff.off)}分多く、制作の時間が「たばこ」「準備」として記録されている可能性があります。` : ''}${!susp ? 'たばこの記録は1回の長さから見て、おおむねたばこそのものの時間のようです。' : ''}記録が混ざると、自己投資や生きがいの時間が少なく、たばこが多く見えてしまいます。`,
      question: 'たばこの時間のうち、本当にたばこを吸っている時間はどのくらいですか？ 吸いながら何をしていますか（考えごと・制作・スマホ）？', go: ['log'] })
  }

  /* ---- 5. ログの整合：家族（子ども）の時間と睡眠 ---- */
  if (hasTime && (pw.family || 0) > 2) {
    const kids = (S.ld_people || []).filter(p => p.relation === 'child')
    const famAct = Object.values(s.actions).filter(a => dimOf(a, map) === 'family').map(a => a.name)
    const realFam = Math.max(0, pw.family - familyNight)
    const lifelogSleepDay = (pw.sleep || 0) / 7
    add({ key: 'family-sleep', area: 'ログの整合', title: `「${famAct.slice(0, 2).join('・') || '家族'}」の時間と睡眠：寝かしつけのまま眠っていないか`,
      sev: familyNight > 5 || (sleepGap != null && sleepGap > 7) ? 'mid' : 'info',
      metrics: [['家族の時間（記録）', `${h1(pw.family)}/週`], ['そのうち夜（21〜6時）', `${h1(familyNight)}/週`], ['起きている家族時間の目安', `${h1(realFam)}/週`], ['LifeLog の睡眠', `${h1(pw.sleep || 0)}/週（1日${round(lifelogSleepDay, 1)}h）`],
        ...(sleepGap != null && sleepGap > 0.5 ? [['ヘルスケアの睡眠より少ない', `${h1(sleepGap)}/週`]] : []), ...(kids.length ? [['子ども', kids.map(k => `${k.name}（${ageAt(k.birthday)}歳）`).join('・')]] : [])],
      comment: `${familyNight > 2 ? `家族の時間のうち週${round(familyNight, 1)}時間が夜の時間帯です。寝かしつけの延長でそのまま眠っていると、その時間は「家族」ではなく実際は「睡眠」です。` : ''}${lifelogSleepDay < 5 ? `LifeLog の睡眠は1日${round(lifelogSleepDay, 1)}時間しかなく、睡眠の記録が抜けている夜がありそうです。` : ''}${sleepGap != null && sleepGap > 3 ? `ヘルスケアの睡眠より週${round(sleepGap, 1)}時間少なく記録されています。` : ''}起きて向き合っている家族時間は、週${round(realFam, 1)}時間ほどと見るのが実態に近そうです。`,
      question: `起きて子どもと向き合っている時間は、1日に何分ありますか？ 寝かしつけ以外で「一緒に何かをした」と言える時間はどこにありますか？`, go: ['log'] })
  }

  /* ---- 6. 年収 × 投資・貯蓄 ---- */
  if (plan && net && plan.buckets) {
    const B = plan.buckets || {}
    const inv = (Number(B.invest?.monthly) || 0) * 12 + (Number(B.invest?.bonus) || 0)
    const espp = (Number(B.espp?.monthly) || 0) * 12 + (Number(B.espp?.bonus) || 0)
    const dcOwn = (Number(B.dc?.monthly) || 0) * 12, dcCo = (Number(B.dc?.company) || 0) * 12
    const own = inv + espp + dcOwn
    const rate = own * YEN / net
    const bb = bucketBalances(S.ld_accounts, S.ld_balances)
    const keep = Number(B.cash?.keep) || 0
    const idle = keep && bb.cash > keep * 1.5 ? bb.cash - keep : 0
    add({ key: 'invest', area: 'お金', title: '年収に対して、投資・積立は足りているか',
      sev: rate < 0.1 ? 'mid' : rate >= 0.2 ? 'good' : 'low',
      metrics: [['手取り（年）', man(net / YEN)], ['投信の積立', `${man(inv)}/年`], ['持株会', `${man(espp)}/年`], ['DC（自分／会社）', `${man(dcOwn)}／${man(dcCo)}`], ['手取りに対する積立', pc(rate)], ['現預金', man(bb.cash)], ...(keep ? [['手元に置く額（前提）', man(keep)]] : [])],
      comment: `手取りの${pc(rate)}を積み立てています（会社の DC 掛金は別）。一般に手取りの15〜20％が目安と言われます。${idle ? `現預金が「手元に置く額」より${man(idle)}多く、インフレに負けやすいお金が眠っています。` : ''}${espp > inv ? '積立の中心が持株会で、勤め先への集中が大きくなっています（資産ポートフォリオの項目）。' : ''}`,
      question: `積立を増やす余地はどこにありますか（支出の見直し・眠っている現預金・賞与の使い道）？ 何のために、いつまでにいくら必要ですか？`, go: ['money'] })
  } else if (plan && net) add({ key: 'invest', area: 'お金', title: '年収に対して、投資・積立は足りているか', sev: 'low',
    metrics: [['手取り（年）', man(net / YEN)], ['積立の前提', '未入力']],
    comment: '投信・持株会・DC の積立額（お金 → 将来の見通しの前提）が入っていないため、手取りに対する積立の割合を出せません。',
    question: '毎月いくら、どこに積み立てていますか？ 前提に入れると、手取りの何％を未来に回しているかが見えます。', go: ['money'] })

  /* ---- 7. 手取り × 支出の中身 ---- */
  if (book && net) {
    const rows = book.rows.filter(r => r.total > 0)
    const destOf = r => defaultDest(r.cat)
    const spend = sum(rows.filter(r => destOf(r) !== 'skip' && !/ふるさと/.test(r.name)).map(r => r.total))
    const housingBook = sum(rows.filter(r => destOf(r) === 'housing').map(r => r.total))
    const loanPay = (ctx?.loanYears?.[Y]?.pay || 0) * YEN
    const housing = loanPay && housingBook < loanPay * 0.8 ? housingBook + loanPay : housingBook
    const food = bookBy(/^食費$|^外食$|コンビニ|カフェ/)
    const top = [...rows].filter(r => destOf(r) !== 'skip').sort((a, b) => b.total - a.total).slice(0, 6)
    const lottery = bookBy(/くじ|宝くじ/)
    const winIn = (S.ld_fin_transactions || []).filter(t => !t.excluded && t.date >= `${book.from}-01` && t.date <= `${book.to}-31` && /当せん|当選/.test(S.ld_fin_categories.find(c => c.id === t.category_id)?.name || '')).reduce((a, t) => a + Number(t.amount), 0)
    const books = bookBy(/本・雑誌|書籍|Kindle/)
    const read = (S.ld_list_items || []).filter(i => i.list === 'book' && i.status === 'done' && (i.done_at || '') >= `${book.from}-01`).length
    const hr = housing / net, fr = food / net
    add({ key: 'spend', area: 'お金', title: '手取りと支出の中身（住宅・食費・その他）',
      sev: hr > 0.3 || spend / net > 0.9 ? 'mid' : 'low',
      metrics: [['手取り（年）', man(net / YEN)], ['支出（12か月・税と寄付を除く）', man(spend / YEN)], ['手取りに対する支出', pc(spend / net)], ['住宅', `${man(housing / YEN)}（手取りの${pc(hr)}）`], ['食費（自炊・外食）', `${man(food / YEN)}（手取りの${pc(fr)}）`],
        ...top.map(r => [r.name, man(r.total / YEN)])],
      comment: `住宅費は手取りの${pc(hr)}（目安は25％前後まで）。${hr > 0.3 ? '住まいにかなり厚く配分しています。役職定年や金利上昇で収入・返済が動いたときの余裕を確かめておきたい水準です。' : ''}${books > 300000 ? `本に年${man(books / YEN)}使っています${read ? `（同じ期間の読了 ${read}冊 → 1冊あたり ${yen(books / read)}）` : ''}。買う量と読む量の差（積読）は、自己投資の「仕入れ過多」かもしれません。` : ''}${lottery > 50000 ? `くじに${man(lottery / YEN)}、当せん金は${man(winIn / YEN)}（回収率${pc(winIn / lottery)}）。` : ''}`,
      question: `支出の中で、払っていて一番満足度が高いものと低いものはどれですか？ 低いものを1つ選んで、来月から何を変えますか？`, go: ['money', 'kakei'] })
  }

  /* ---- 8. 資産ポートフォリオ ---- */
  if (fa.total > 0) {
    const bb = bucketBalances(S.ld_accounts, S.ld_balances)
    const finTot = bb.cash + bb.invest + bb.espp + bb.dc
    if (finTot > 0) {
      const sh = k => bb[k] / finTot
      const job = currentJob(S)
      const sameCo = job && sh('espp') > 0.1
      const risky = (bb.invest + bb.espp + bb.dc * 0.8) / finTot
      add({ key: 'portfolio', area: 'お金', title: '資産ポートフォリオ：分散と、勤め先への集中',
        sev: sh('espp') > 0.3 ? 'high' : sh('espp') > 0.15 || sh('cash') > 0.5 ? 'mid' : 'good',
        metrics: [['金融資産', man(finTot)], ['現預金', `${man(bb.cash)}（${pc(sh('cash'))}）`], ['投信', `${man(bb.invest)}（${pc(sh('invest'))}）`], ['持株会', `${man(bb.espp)}（${pc(sh('espp'))}）`], ['DC', `${man(bb.dc)}（${pc(sh('dc'))}）`], ['値動きのある資産の割合', pc(risky)], ...(fa.debt ? [['負債（住宅ローンなど）', man(fa.debt)]] : []), ...(living ? [['現預金は生活費の', `${round(bb.cash / living, 1)}か月分`]] : [])],
        comment: `${sameCo ? `持株会が金融資産の${pc(sh('espp'))}。給料と資産の両方が同じ会社に依存しているため、会社の業績が悪いときに「収入」と「資産」が同時に傷む二重の集中です。` : ''}${sh('cash') > 0.4 ? `現預金が${pc(sh('cash'))}と厚め。生活防衛資金を超える分は、目的と期間を決めて運用に回す余地があります。` : ''}${sh('invest') > 0.3 ? '投信が分散の柱になっています。' : ''}`,
        question: `持株会の比率は、何％までなら許容できますか？ 奨励金を得たあと、どのタイミングで分散先（投信など）に移しますか？`, go: ['money'] })
    }
  }

  /* ---- 9. 時間の使い方ポートフォリオ（記録の補正込み） ---- */
  if (hasTime) {
    const sleepReal = sl ? sl.h * 7 : (pw.sleep || 0) + familyNight
    const fam = Math.max(0, (pw.family || 0) - familyNight)
    const rows = [
      ['仕事', pw.work || 0], ['通勤・移動', pw.move || 0], ['睡眠（実質）', sleepReal], ['家族（起きている時間）', fam], ['自己投資（学び）', learn?.h ?? pw.growth ?? 0],
      ['運動', exercise?.h ?? pw.health ?? 0], ['アプリ制作', devH || 0], ['たばこ', pw.smoke || 0], ['生活・家事', (pw.life || 0) + (pw.chores || 0)], ['余暇', pw.leisure || 0],
    ]
    const known = sum(rows.map(r => r[1])), rest = Math.max(0, 168 - known)
    const q2 = (learn?.h || 0) + (exercise?.h || 0) + fam + (devH || 0)
    add({ key: 'time-portfolio', area: '時間', title: '時間の使い方ポートフォリオ（1週間168時間）',
      sev: (pw.work || 0) + (pw.move || 0) > 60 && sleepReal < 45 ? 'mid' : 'info', portfolio: [...rows, ['記録なし・その他', rest]],
      metrics: [['仕事＋移動', `${h1((pw.work || 0) + (pw.move || 0))}（${pc(((pw.work || 0) + (pw.move || 0)) / 168)}）`], ['睡眠（実質）', `${h1(sleepReal)}（1日${round(sleepReal / 7, 1)}h）`], ['未来への投資（学び＋運動＋家族＋制作）', `${h1(q2)}/週`], ['記録なし', h1(rest)]],
      comment: `1週間のうち仕事と移動で${pc(((pw.work || 0) + (pw.move || 0)) / 168)}。睡眠・家族の時間は記録の補正後の値です。${(exercise?.h || 0) < 1.5 ? '運動の時間が少なく、学び・制作に比べて「体」への投資が薄めです。' : ''}`,
      question: '来週の168時間を「理想の配分」で描くとしたら、いまからどこを何時間動かしますか？', go: ['log'] })
  }

  /* ---- 10・11. キャリア：銀行のキャリアの一般論との比較と、役職定年への備え ---- */
  const jobs = (S.ld_career || []).filter(c => !SCHOOL.test(`${c.org} ${c.role}`) && c.start_date)
  if (jobs.length) {
    const first = jobs.reduce((m, c) => (c.start_date < m.start_date ? c : m))
    const job = currentJob(S)
    const bank = jobs.some(c => BANK.test(c.org || ''))
    const mgr = jobs.filter(c => MANAGER.test(c.role || '')).sort((a, b) => (a.start_date > b.start_date ? 1 : -1))[0]
    const yrs = daysBetween(keyToDate(first.start_date), new Date()) / 365.25
    const mgrAge = mgr && birthY ? Number(mgr.start_date.slice(0, 4)) - birthY : null
    const fields = [...new Set(jobs.flatMap(c => [/市場|トレーディング|デリバティブ|為替|通貨|ALM/.test(`${c.org}${c.role}`) && '市場', /IT|システム|テクノロジー|DX|開発/.test(`${c.org}${c.role}`) && 'IT・システム', /営業|法人/.test(`${c.org}${c.role}`) && '営業', /香港|海外|NY|ロンドン|シンガポール/.test(`${c.org}${c.role}`) && '海外'].filter(Boolean)))]
    add({ key: 'career', area: 'キャリア', title: bank ? '銀行でのキャリアを、一般的な流れと比べると' : 'キャリアの現在地',
      sev: 'info',
      metrics: [['勤続', `${round(yrs, 1)}年`], ['いまの役割', job ? `${job.org || ''} ${job.role || ''}`.trim() : '—'], ['管理職になった年齢', mgrAge != null ? `${mgrAge}歳` : '—'], ['経験した分野', fields.join('・') || '—'], ['異動の回数', `${jobs.length}回`]],
      comment: bank ? `メガバンクでは一般に、40歳前後で課長級（グループ長・次長など）、50歳前後で部長級に進むか、50代前半〜半ばで役職定年・出向・転籍に向かう人が多いと言われます（会社・時期で大きく異なる目安です）。${mgrAge != null ? `${mgrAge}歳でグループ長は、その目安の範囲です。` : ''}${fields.length >= 2 ? `${fields.join('×')}の組み合わせは、行内でも社外でも説明しやすい強みになりえます。` : ''}`
        : `${round(yrs)}年のキャリアで、${fields.join('・') || 'いくつかの分野'}を経験しています。`,
      question: `この先10年で、行内で目指す役割と、社外でも通じる自分の「看板」はそれぞれ何ですか？ ${age != null ? `${age + 5}歳の自分が、いまの自分に頼みたいことは？` : ''}`, go: ['career'] })

    if (birthY) {
      const yAge = Number(set.yakushokuAge) || 55, cut = (set.yakushokuCut != null && set.yakushokuCut !== '' ? Number(set.yakushokuCut) : 30) / 100
      const ra = S.profile.retire_age || 65
      const yY = birthY + yAge
      const kids = (S.ld_people || []).filter(p => p.relation === 'child' && p.birthday)
      const uni = kids.map(k => Number(k.birthday.slice(0, 4)) + (Number(k.birthday.slice(5, 7)) >= 4 ? 19 : 18))
      const uniFrom = uni.length ? Math.min(...uni) : null, uniTo = uni.length ? Math.max(...uni) + 3 : null
      const loanAt = ctx?.loanBal?.[yY]
      let g55 = null, has = false
      if (plan?.salary) { try { g55 = salaryYear(plan, S.profile, yY).gross; const g54 = salaryYear(plan, S.profile, yY - 1).gross; has = g55 < g54 * 0.9 } catch { /* 前提が足りない */ } }
      const loss = g55 ? g55 * cut / YEN : null
      if (age != null && age < yAge + 3) add({ key: 'yakushoku', area: 'キャリア', title: `役職定年（${yAge}歳・${yY}年）に何が重なるか`,
        sev: !has && (loanAt > 0 || (uniFrom && uniFrom <= birthY + ra)) ? 'mid' : 'low',
        metrics: [['あと', `${yY - Y}年`], ['その年の子ども', kids.map(k => `${k.name} ${yY - Number(k.birthday.slice(0, 4))}歳`).join('・') || '—'], ...(uniFrom ? [['大学の学費の時期', `${uniFrom}〜${uniTo}年（${uniFrom - birthY}〜${uniTo - birthY}歳）`]] : []),
          ...(loanAt != null ? [['その年の住宅ローン残高', man(loanAt)]] : []), ...(loss ? [[`年収が${Math.round(cut * 100)}%下がると`, `年に約${man(loss)}減（${ra}歳まで${ra - yAge}年で約${man(loss * (ra - yAge))}）`]] : []), ['見通しの前提', has ? '減額を入れている' : '減額を入れていない']],
        comment: `${bank ? '銀行では50代半ば前後で役職を離れ、年収が2〜5割下がる・出向や転籍になるケースが一般的です（目安）。' : '大きな会社では50代半ば前後に役職定年を設けているところが多く、年収が下がるのが一般的です（目安）。'}${uniFrom ? `子どもの大学の学費（${uniFrom}〜${uniTo}年）は${uniFrom - birthY}〜${uniTo - birthY}歳で、${uniFrom < yY ? '役職定年をまたいで' : '役職定年のあとに'}重なります。` : ''}${loanAt > 0 ? `住宅ローンも残っています。` : ''}${!has ? 'お金の見通しは役職定年の減額を入れていないので、ストレステストか前提で一度試しておくと安心です。' : ''}`,
        question: `${yAge}歳以降の収入を、何でつくりますか（行内の専門職・出向先・社外への転身・副業）？ そのために、今年から準備できることは？`, go: ['risk', 'stress'] })
    }
  }

  /* ---- 12. 保険のバランス（過剰・ムダ・ムラ） ---- */
  const pols = (S.ld_insurance_policies || []).filter(x => !x.archived)
  if (pols.length) {
    const has = (x, t) => x.type === t || (x.extra_types || []).includes(t)
    const yearly = sum(pols.map(insuranceYearly))
    const death = sum(pols.map(x => Number(x.death_benefit || 0)))
    const med = pols.filter(x => has(x, 'medical') || has(x, 'cancer'))
    const hosp = sum(pols.map(x => Number(x.hospital_daily || 0)))
    const income = pols.some(x => has(x, 'income'))
    const save = pols.filter(x => has(x, 'pension') || Number(x.surrender_value) > 0)
    const savePrem = sum(save.map(insuranceYearly))
    const livingY = living ? living * 12 : null
    const bookIns = bookBy(/保険/)
    const issues = []
    if (med.length >= 3) issues.push(`医療・がんの保険が${med.length}件（入院日額の合計 ${yen(hosp)}）。高額療養費制度と貯蓄で賄える範囲を重ねていないか`)
    if (!income && (S.ld_people || []).some(p => p.relation === 'child')) issues.push('働けなくなったとき（就業不能・収入保障）の備えが見当たらない')
    if (livingY && death > livingY * 15) issues.push(`死亡保険金の合計が生活費の${Math.round(death / livingY)}年分と厚め`)
    if (bookIns && Math.abs(bookIns - yearly) / Math.max(bookIns, yearly) > 0.3) issues.push(`家計簿の保険料（${man(bookIns / YEN)}）と保険の台帳（${man(yearly / YEN)}）がずれている`)
    add({ key: 'insurance', area: '保険', title: `保険のバランス（${pols.length}件）：過剰・ムダ・ムラ`,
      sev: issues.length >= 2 ? 'mid' : issues.length ? 'low' : 'good',
      metrics: [['年間の保険料', `${man(yearly / YEN)}${net ? `（手取りの${pc(yearly / net)}）` : ''}`], ['死亡保険金の合計', `${man(death)}${livingY ? `（生活費の${round(death / livingY, 1)}年分）` : ''}`], ['医療・がん', `${med.length}件・入院日額 ${yen(hosp)}`], ['就業不能・収入保障', income ? 'あり' : 'なし'], ['貯蓄型（年金・解約返戻金あり）', `${save.length}件・保険料 ${man(savePrem / YEN)}/年`], ['金融資産', man(fa.fin)]],
      comment: `${issues.length ? issues.map(x => `・${x}`).join('\n') : '大きな重なり・抜けは見当たりません。'}${fa.fin > 2000 ? `\n金融資産が${man(fa.fin)}あるため、医療費など「貯蓄で払える出費」は保険でなく貯蓄で受ける考え方もあります。保険は「起きたら家計が立ち行かないこと」に絞るのが基本です。` : ''}`,
      question: '1つだけ解約するとしたら、どれですか？ 逆に、いま何かあったら一番困るのに保険で備えていないことは何ですか？', go: ['risk', 'ins'] })
  }

  /* ---- 13. 自己投資：健康とスキルへの投資（時間とお金） ---- */
  if (learn || exercise || book) {
    const studyMoney = bookBy(/本・雑誌|書籍|Kindle|自己投資|講座|セミナー|Udemy|資格|スクール/)
    const healthMoney = bookBy(/ジム|フィットネス|スポーツ|ヨガ|ランニング|サプリ|整体|マッサージ/) + (book ? sum(book.rows.filter(r => r.grp === '医療・健康').map(r => r.total)) : 0)
    const st = healthAvg(health, 'steps', 28)
    const lh = learn?.h || 0, eh = exercise?.h || 0
    add({ key: 'self-invest', area: '自己投資', title: '自己投資のバランス：頭（スキル）と体（健康）',
      sev: lh >= 5 && eh < 1.5 ? 'mid' : lh >= 5 && eh >= 2 ? 'good' : 'low',
      metrics: [['学び', `${h1(lh)}/週`], ['アプリ制作', devH ? `${h1(devH)}/週` : '—'], ['運動', `${h1(eh)}/週`], ...(st ? [['歩数', `${Math.round(st.v).toLocaleString()}歩/日`]] : []), ...(sl ? [['睡眠', `${round(sl.h, 1)}h/日`]] : []),
        ...(book ? [['学びへの支出（12か月）', man(studyMoney / YEN)], ['健康への支出（12か月）', man(healthMoney / YEN)]] : [])],
      comment: `${lh + (devH || 0) > eh * 3 ? `頭への投資（学び＋制作 週${round(lh + (devH || 0), 1)}h）に比べて、体への投資（運動 週${round(eh, 1)}h）が薄めです。` : ''}${book && studyMoney > healthMoney * 3 ? `お金も学び（${man(studyMoney / YEN)}）に偏り、健康（${man(healthMoney / YEN)}）は少なめ。` : ''}40代後半からは、体力・睡眠が仕事と学びの両方の土台になります。`,
      question: '10年後も今のペースで学び・働くために、体に投資するとしたら週に何を何時間しますか？', go: ['learn'] })
  }

  /* ---- 14. 7つの習慣で見ると ---- */
  if (hasTime || S.profile.mission) {
    const fam = Math.max(0, (pw.family || 0) - familyNight)
    const contacts = (S.ld_contact_touches || []).filter(t => (t.date || t.at || '').slice(0, 10) >= dayKey(addDays(new Date(), -30))).length
    const diary = s ? s.habitItems.filter(h => /日記|レトロ|振り返り|瞑想|内省/.test(h.name)) : []
    const ws = weekList(4)
    const dRate = diary.length ? avg(diary.map(h => { const xs = ws.map(w => s.habitWeeks[w]?.[h.id]).filter(Boolean); return xs.length ? avg(xs.map(x => clamp(x.done / Math.max(1, (h.target || 7) - x.rest), 0, 1))) : 0 })) : null
    const saw = [
      ['肉体（運動・睡眠）', clamp(((exercise?.h || 0) / 2.5 + (sl ? clamp((sl.h - 5) / 2, 0, 1) : 0.5)) / 2, 0, 1)],
      ['知性（学び・読書）', clamp((learn?.h || 0) / 7, 0, 1)],
      ['社会・情緒（家族・人）', clamp(fam / 14 * 0.7 + Math.min(1, contacts / 8) * 0.3, 0, 1)],
      ['精神（内省・価値観）', clamp((dRate ?? 0) * 0.6 + (S.profile.mission ? 0.2 : 0) + ((S.ld_value_work || []).length ? 0.2 : 0), 0, 1)],
    ]
    const weak = [...saw].sort((a, b) => a[1] - b[1])[0]
    const q2 = (learn?.h || 0) + (exercise?.h || 0) + fam
    add({ key: '7habits', area: '7つの習慣', title: '7つの習慣で見ると：第2領域と「刃を研ぐ」',
      sev: weak[1] < 0.35 ? 'mid' : 'info', saw,
      metrics: [['第2領域（緊急でないが重要）の時間', `${h1(q2)}/週（学び・運動・起きている家族時間）`], ['ミッション', S.profile.mission ? '書いてある' : '未記入'], ['価値観ワーク', (S.ld_value_work || []).length ? `${S.ld_value_work.length}件` : '未着手']],
      comment: `「刃を研ぐ」の4つの側面のうち、いちばん手薄なのは「${weak[0]}」です。${(s?.habitItems?.length || 0) >= 15 ? '習慣の多さは「重要事項を優先する（第3の習慣）」の観点では、優先順位がまだ絞り切れていないサインかもしれません。' : ''}${!S.profile.mission ? 'ミッション（第2の習慣「終わりを思い描く」）が未記入です。' : ''}`,
      question: `「${weak[0]}」の刃を研ぐために、今週ひとつだけ予定に入れるとしたら何をしますか？`, go: ['values'] })
  }

  return { items: I, ...summarize(I), adjusted: { familyNight, sleepGap, devH, devSrc, smokeDev } }
}

// いまの勤め先・役割（終わりの日がなく、いちばん新しい役割）
function currentJob(S) {
  const xs = (S.ld_career || []).filter(c => !c.end_date && !SCHOOL.test(`${c.org} ${c.role}`) && c.start_date)
  return xs.sort((a, b) => (a.start_date > b.start_date ? -1 : 1)).find(c => c.role) || xs[0] || null
}

// 全体のまとめ：重要・注意の項目から「いちばんの論点」と問い
function summarize(I) {
  const ord = { high: 0, mid: 1, low: 2, info: 3, good: 4 }
  const top = [...I].filter(x => x.sev === 'high' || x.sev === 'mid').sort((a, b) => ord[a.sev] - ord[b.sev])
  const good = I.filter(x => x.sev === 'good')
  const headline = top.length
    ? `いちばんの論点は「${top[0].title}」。${top.length > 1 ? `ほかに${top.slice(1, 3).map(x => `「${x.title}」`).join('')}が重なっています。` : ''}`
    : '大きな論点は見当たりません。'
  return { headline, strengths: good.map(x => x.title), top: top.slice(0, 3) }
}
