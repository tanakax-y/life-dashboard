// 複合評価（かけ合わせ）：1つの数字では見えないことを、時間・お金・記録・キャリア・保険をかけ合わせて点検する
// ライフDD（単線の所見）とデジタルツイン（6つの面のスコア）は残したまま、その上に「評価・コメント・問い」を足す。
// 各項目は { key, area, title, sev: high|mid|low|good|info, metrics: [[ラベル, 値]], comment, question, go: [page, sub] }
// 目安・業界の一般論は、どれも「目安」と明記し、前提（設定）で変えられるものは S.profile.settings の値を使う
import { dayKey, addDays, keyToDate, avg, sum, clamp, round, ageAt, todayKey, daysBetween } from './lib.js'
import { dimHoursPerWeek, dimOf, avgSleep, healthAvg, weekList, insuranceYearly, monthlyLiving } from './analysis.js'
import { financialAssets, bucketBalances } from './sim.js'
import { salaryYear, incomeYear, sweep, YEN } from './income.js'
import { bookByCategory, defaultDest } from './living.js'

const man = v => (v == null || isNaN(v) ? '—' : `${round(v, Math.abs(v) >= 100 ? 0 : 1).toLocaleString()}万円`)
const yen = v => `${Math.round(v).toLocaleString()}円`
const h1 = v => `${round(v, 1)}h`
const pc = v => `${Math.round(v * 100)}%`
const nowY = () => new Date().getFullYear()
const ymOf = d => d.slice(0, 7)

// 「アプリ制作」に当たる LifeLog の項目・ブラウザのサイト
const DEV_ACTION = /アプリ|制作|開発|コーディング|プログラミ|Claude|個人開発|💻|🛠/i
// 役職（管理職）・銀行・学校
const MANAGER = /長|マネージャ|マネジャ|Manager|Head|部長|課長|次長|リーダー/i
const SCHOOL = /学校|大学|高校|中学|小学|浪人|大学院|専門学校/
const BANK = /銀行|信託|証券|bank/i

// 年収帯ごとの週の労働時間の目安（正社員・残業込み）。公的統計の「年収が高いほど長く働く」傾向をもとに置いた概算
const WORK_BAND = [[400, 42, '〜400万円'], [700, 44, '400〜700万円'], [1000, 46, '700〜1,000万円'], [1500, 48, '1,000〜1,500万円'], [2000, 50, '1,500〜2,000万円'], [Infinity, 52, '2,000万円〜']]
const bandOf = man => WORK_BAND.find(b => man < b[0])
// 給与所得者の中での位置（国税庁「民間給与実態統計調査」の分布からの目安）
const rankOf = man => (man >= 2000 ? '上位 約1%' : man >= 1500 ? '上位 約2%' : man >= 1000 ? '上位 約5%' : man >= 700 ? '上位 約15%' : man >= 500 ? '上位 約30%' : '中央値前後')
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
  // 1年の支出（家計簿の12か月・税と寄付を除く。なければキャッシュフロー計画の生活費）と、自分の積立。円
  const spendY = book ? sum(book.rows.filter(r => r.total > 0 && defaultDest(r.cat) !== 'skip' && !/ふるさと/.test(r.name)).map(r => r.total)) : living ? living * 12 * YEN : null
  const B0 = plan?.buckets || {}
  const F0 = finReady ? investFlowsYear(S, B0, nowY()) : null // 今年の投資の実績（記録があれば前提より優先）
  const saveY = F0 ? (F0.invest.total + F0.espp.own + F0.dc.own) * YEN : ((Number(B0.invest?.monthly) || 0) * 12 + (Number(B0.invest?.bonus) || 0) + (Number(B0.espp?.monthly) || 0) * 12 + (Number(B0.espp?.bonus) || 0) + (Number(B0.dc?.monthly) || 0) * 12) * YEN
  // 額面 G 円のときの手取り（いまの給与の形・税の前提のまま）
  const netOf = G => { if (gross && G === gross) return net; try { if (plan?.salary && ctx) return sweep(plan, ctx, Y, [G])[0].net } catch (e) { /* 前提不足 */ } return net && gross ? G * net / gross : null }

  // ---- 記録の補正（refine.js）：sum はすでに補正後。ここでは補正の中身と、補正後のアプリ制作の時間を見る ----
  const RF = s?.refine || null
  const rawPw = s?.raw ? dimHoursPerWeek(s.raw, map, 28).perWeek : null
  const devH = hasTime ? (pw.dev || 0) : null
  const devAct = s ? Object.values(s.actions).filter(a => !a.virtual && DEV_ACTION.test(a.name)) : []
  const devSrc = devAct.length ? `LifeLog「${devAct.map(a => a.name).join('・')}」${RF ? '＋記録の補正' : ''}` : RF ? `記録の補正（たばこ・準備のうち、ブラウザの履歴で制作していた時間帯${RF.devLast ? `・${RF.devLast.slice(5).replace('-', '/')}まで` : ''}）` : ''

  /* ---- 1. 労働時間 × 年収：年収帯の中での位置と、働き方のシナリオ ---- */
  if (hasTime && pw.work && gross) {
    const job = currentJob(S)
    const mgr = job && MANAGER.test(job.role || '')
    const w = pw.work, mv = pw.move || 0
    const gM = gross / YEN, band = bandOf(gM)
    const sleepW = sl ? sl.h * 7 : (pw.sleep || 49)
    const fixed = (pw.life || 0) + (pw.chores || 0) + (pw.smoke || 0) // 生活の固定時間（食事・家事・たばこ）
    const famLearn = (pw.family || 0) + (learn?.h || 0)
    const fin = fa.fin || 0
    // シナリオ：[名前, 週の労働時間, 額面(円), 通勤の倍率, ひとこと]
    const sc = [
      ['いま', w, gross, 1],
      ['同じ年収で週45h', 45, gross, 1],
      ['同じ年収で週40h', 40, gross, 1],
      [`週100h・${man(Math.round(gM * 1.3 / 100) * 100)}`, 100, Math.round(gM * 1.3 / 100) * 100 * YEN, 1],
      ['週30h・500万円', 30, 500 * YEN, 0.75],
    ].filter((x, i) => i === 0 || Math.abs(x[1] - w) >= 3 || x[2] !== gross)
    const now0 = 168 - sleepW - w - mv - fixed
    const rows = sc.map(([k, h, G, mvk]) => {
      const n = netOf(G)
      const free = 168 - sleepW - h - mv * mvk - fixed
      const sleepNeed = free < 3 ? sleepW + free - 3 : sleepW // 足りないぶんは睡眠を削る
      const bal = spendY != null && n != null ? n - spendY : null
      const bal2 = bal != null ? bal - saveY : null
      let ev
      if (k === 'いま') ev = ['—', '基準']
      else if (sleepNeed < 35 || free < 10) ev = ['×', `睡眠を1日${round(Math.max(0, sleepNeed) / 7, 1)}hまで削っても、家族・学びの時間がほぼゼロ。続けられない`]
      else if (bal != null && bal < 0) ev = ['×', `支出に年${man(-bal / YEN)}足りない。金融資産を${round(fin * YEN / -bal, 1)}年で取り崩す`]
      else if (bal2 != null && bal2 < 0) ev = ['△', `暮らせるが、いまの積立（年${man(saveY / YEN)}）は続けられない`]
      else if (free < famLearn * 0.8) ev = ['△', `家族・学びに使える時間が、いま（${h1(famLearn)}）より少ない`]
      else if (G === gross && h < w) ev = ['◎', `時給が${pc(w / h - 1)}上がり、週${round(w - h)}h が家族・学び・睡眠に戻る`]
      else ev = ['○', `暮らしと積立は保てる。自由な時間 ${free >= now0 ? '+' : '−'}${h1(Math.abs(free - now0))}・手取り ${n >= net ? '+' : '−'}${man(Math.abs(n - net) / YEN)}`]
      return { k, h, G, n, free: Math.max(0, free), hourly: n != null ? n / (h * 52) : null, bal, ev }
    })
    const now = rows[0], r40 = rows.find(r => r.h === 40), hi = rows.find(r => r.h === 100), lo = rows.find(r => r.h === 30)
    const pos = w - band[1]
    const verdict = `週${round(w)}h は年収帯（${band[2]}）の目安 約${band[1]}h ${Math.abs(pos) < 2.5 ? 'とほぼ同じで、年収に見合った範囲' : pos > 0 ? `より${round(pos)}h 長め` : `より${round(-pos)}h 短く、効率がいい`}。${hi && hi.ev[0] === '×' ? '時間を増やして年収を上げる方向は成り立たず、' : ''}${lo && lo.ev[0] === '×' ? '年収を大きく下げる方向もいまの暮らしを支えられません。' : ''}いちばん効くのは「同じ年収のまま時間を減らす」方向です。`
    add({ key: 'work-pay', area: '時間 × お金', title: '労働時間と年収：年収帯の中での位置と、働き方のシナリオ',
      sev: pos > 6 ? 'high' : pos > 2.5 ? 'mid' : 'info', verdict,
      supersedes: /長時間労働|仕事の時間が長め/,
      metrics: [['仕事（補正後）', `${h1(w)}/週`], ['年収（額面）', `${man(gM)}（給与所得者の${rankOf(gM)}）`], [`年収帯の労働時間の目安`, `約${band[1]}h/週（${band[2]}）`], ['手取り', man(net / YEN)], ['時給（手取り）', yen(now.hourly)], ['1年の支出', spendY != null ? man(spendY / YEN) : '—'], ['自分の積立（今年の実績）', `${man(saveY / YEN)}/年`], ['家族＋学び（いま）', `${h1(famLearn)}/週`]],
      table: { head: ['働き方', '週の労働', '額面', '手取り', '時給（手取り）', '支出をまかなうと', '自由な時間', '評価'],
        rows: rows.map(r => [r.k, h1(r.h), man(r.G / YEN), r.n != null ? man(r.n / YEN) : '—', r.hourly != null ? yen(r.hourly) : '—', r.bal != null ? `${r.bal >= 0 ? '+' : '−'}${man(Math.abs(r.bal) / YEN)}/年` : '—', h1(r.free), `${r.ev[0]} ${r.ev[1]}`]),
        note: `自由な時間＝168h −睡眠（いまの${h1(sleepW)}）−仕事−通勤（${h1(mv)}）−食事・家事・たばこ（${h1(fixed)}）。家族・学び・運動・余暇はここから出ます。手取りはいまの給与の形と税の前提で計算。労働時間の目安は年収帯ごとの概算です。` },
      comment: `【位置】年収${man(gM)}は給与所得者の${rankOf(gM)}。年収と労働時間には正の相関があり、この年収帯の目安は週${band[1]}h 前後です。週${round(w)}h は${Math.abs(pos) < 2.5 ? 'その真ん中あたりで、「年収のわりに働きすぎ」とまでは言えません' : pos > 0 ? `それより${round(pos)}h 長く、年収帯の中でも長く働いている側です` : 'それより短く、時間あたりの稼ぎは同じ年収帯の中で高い側です'}。
【同じ年収で時間を減らす】${r40 ? `週40h にできれば時給は${pc(w / 40 - 1)}上がり、週${round(w - 40)}h が戻ります。` : ''}${mgr ? `いまの役割（${job.role}）は管理職で、年収は時間ではなく役割と評価で決まるため、理屈の上では可能です。現実の壁は「いること」を評価する文化と、任せられる部下・仕組みがあるか。まずは週45h（−${round(Math.max(0, w - 45))}h）を、会議を減らす・任せる・やめる で狙うのが現実的です。` : '残業代がつく働き方だと、時間を減らすと年収も減ります。'}
${hi ? `【時間を増やして年収を上げる】週100h で${man(hi.G / YEN)}になっても、手取りの増え方は累進課税で鈍く（+${man((hi.n - net) / YEN)}）、${hi.ev[1] || '家族・学び・睡眠の時間がなくなります'}。
` : ''}${lo ? `【年収を下げて時間をとる】週30h・500万円だと手取りは${man(lo.n / YEN)}。${lo.bal != null ? (lo.bal < 0 ? `いまの支出（${man(spendY / YEN)}）に年${man(-lo.bal / YEN)}足りず、金融資産${man(fin)}を${round(fin * YEN / -lo.bal, 1)}年で使い切ります。住宅・食費・教育の中身を変えない限り、この暮らしは続けられません。` : '支出はまかなえます。') : '支出のデータがないため、暮らせるかは判定できません。'}` : ''}` })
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
    const per = (n, sl2) => Math.round(free * 60 / Math.max(1, sl2))
    const keep = rates.filter(x => x.r >= 0.3), top7 = [...rates].reverse().slice(0, 7)
    const slotsOf = xs => sum(xs.map(x => x.h.target || 7))
    const hrows = [['いま', rates], ['3割未満をやめる', keep], ['よく続く7つに絞る', top7]].filter(([, xs], i) => i === 0 || (xs.length && xs.length < rates.length))
    const hv = hs.length >= 12 && total != null && total < 0.6 ? `習慣${hs.length}個・週${slots}回は、自由な時間（週${round(free)}h）に対して多すぎます。${keep.length < hs.length ? `3割未満の${low.length}個を外すと、1回に使える時間が${per(0, slotsOf(keep))}分に増えます。` : ''}` : total != null && total >= 0.75 ? '習慣の数と使える時間のバランスはとれています。' : `習慣は回っていますが、達成率${total != null ? pc(total) : '—'}。数を絞ると残りの質が上がります。`
    add({ key: 'habits', verdict: hv, supersedes: /習慣の達成率が下がっている/,
      table: { head: ['習慣の組み方', '習慣の数', '週の約束', '1回に使える時間', '見込みの達成率'], rows: hrows.map(([k, xs]) => [k, `${xs.length}個`, `${slotsOf(xs)}回`, `${per(0, slotsOf(xs))}分`, xs.length ? pc(avg(xs.map(x => x.r))) : '—']), note: '1回に使える時間＝自由な時間 ÷ 週の約束の回数。見込みの達成率は、残す習慣の直近4週の達成率の平均です。' }, area: '時間 × 習慣', title: `習慣の数（${hs.length}個）と使える時間`,
      sev: hs.length >= 12 && total != null && total < 0.6 ? 'mid' : total != null && total >= 0.75 ? 'good' : 'low',
      metrics: [['習慣', `${hs.length}個・週${slots}回の約束`], ['1日あたり', `${round(slots / 7, 1)}回`], ['自由に使える時間の目安', `${h1(free)}/週`], ['達成率（4週）', total != null ? pc(total) : '—'], ['3割未満の習慣', `${low.length}個`]],
      comment: `睡眠・仕事・移動・生活・家事を除くと、自由に使える時間は週${round(free)}時間ほど。そこに週${slots}回の習慣を入れているので、1回あたり使えるのは平均${Math.round(free * 60 / Math.max(1, slots))}分です。${low.length ? `達成率が3割未満の習慣（${low.slice(0, 4).map(x => x.h.name).join('・')}${low.length > 4 ? ' ほか' : ''}）は、いまの生活に入りきっていないサインかもしれません。` : ''}${rates.length >= 3 ? `よく続いているのは「${rates.slice(-3).reverse().map(x => x.h.name).join('」「')}」。` : ''}`,
      question: `${hs.length}個のうち、本当に効いている3つはどれですか？ 3割未満の習慣は「やめる」「回数を減らす」「別の習慣とまとめる」のどれにしますか？`, go: ['log'] })
  }

  /* ---- 3. 記録の補正（自動）：LifeLog の粒度の荒さを、ほかのデータとの整合から分け直した結果 ---- */
  if (hasTime && RF && rawPw) {
    const wk = m => m / 60 / covered * 7 // 4週の分 → h/週
    const mv = Object.entries(RF.moves || {}).filter(([, m]) => wk(m) >= 0.1)
    const ba = (label, k) => [label, `${h1(rawPw[k] || 0)} → ${h1(pw[k] || 0)}/週`]
    add({ key: 'refine', area: '記録の補正', title: 'LifeLog の記録を補正して集計しています（自動）', sev: 'info',
      metrics: [...mv.map(([k, m]) => [k, `${h1(wk(m))}/週`]), ba('たばこ', 'smoke'), ba('準備・家事', 'chores'), ba('家族', 'family'), ba('睡眠', 'sleep'), ba('アプリ制作', 'dev')],
      comment: `たばこは1回${RF.cfg.smokeMax}分まで、準備・家事は${RF.cfg.choresMax}分までをそのまま数え、超えた分のうちアプリ制作をしていた時間帯（ブラウザの履歴）と重なるところはアプリ制作に、重ならないたばこの延長は「内容不明」にしています。家族の記録の${RF.cfg.bedtime}時〜${RF.cfg.wake}時は寝かしつけのまま眠っている時間として睡眠に、夜の記録のないすき間も睡眠にしています。ツイン・ライフDD・時間と習慣・第2領域・この複合評価は、どれも補正後の時間です。${RF.devLast ? `ブラウザの履歴は${RF.devLast.slice(5).replace('-', '/')}までなので、それより後のたばこの延長は「内容不明」になります（履歴を取り込み直すと分け直します）。` : ''}`,
      go: ['log', 'time'] })
  }
  /* ---- 4. アプリ制作：成長（自己投資）として数える ---- */
  if (devH != null && devH > 0.2) {
    const lh = learn?.h
    const asLearn = RF?.cfg?.devAsLearn !== false
    add({ key: 'dev', area: '時間 × 成長', title: `アプリ制作 週${round(devH, 1)}時間を${asLearn ? '自己投資（学び）として数えています' : '分けて数えています'}`,
      sev: asLearn ? 'good' : 'info',
      metrics: [['アプリ制作', `${h1(devH)}/週`], ['出どころ', devSrc], ['自己投資（学び）の合計', lh != null ? `${h1(lh)}/週` : '—']],
      comment: asLearn ? 'AI と開発のスキルを磨く時間として、学び（自己投資）・ツインの「成長」「時間の使い方」・第2領域に入れています。いまのキャリア（市場 × IT）とも重なる投資です。学びに入れたくない場合は、時間と習慣の「記録の補正」で外せます。'
        : 'アプリ制作は学び（自己投資）に入れず、分けて数えています。',
      go: ['log', 'time'] })
  }

  /* ---- 6. 年収 × 投資・貯蓄：前提の積立額ではなく、記録した実績（資産の区分の月次・持株会の月次）で ---- */
  if (plan && net) {
    const B = plan.buckets || {}
    const F = finReady ? investFlowsYear(S, B, Y) : null
    const dcCo = (Number(B.dc?.company) || 0) * 12
    const own = F ? F.invest.total + F.espp.own + F.dc.own : ((Number(B.invest?.monthly) || 0) * 12 + (Number(B.invest?.bonus) || 0) + (Number(B.espp?.monthly) || 0) * 12 + (Number(B.espp?.bonus) || 0) + (Number(B.dc?.monthly) || 0) * 12)
    const rate = own * YEN / net
    const bb = bucketBalances(S.ld_accounts, S.ld_balances)
    const keep = Number(B.cash?.keep) || 0
    const idle = keep && bb.cash > keep * 1.5 ? bb.cash - keep : 0
    const left = spendY != null ? net - spendY - own * YEN : null
    const nisa = F?.nisa
    const src = F ? `記録：${F.note}` : '前提の積立額（実績の記録を読み込む前）'
    const fmtRest = x => (x.rest ? `（うち${x.restMonths}か月は前提の額）` : '')
    add({ key: 'invest', area: 'お金', title: `${Y}年に投資に回したお金（実績）`,
      verdict: `${Y}年は手取りの${pc(rate)}（${man(own)}）を投資に回しています${F?.invest.spot ? `。証券口座へは積立 ${man(F.invest.monthly)}・スポット ${man(F.invest.spot)}` : ''}${nisa?.used != null ? `、NISA の年間枠は ${man(nisa.used)}／${man(nisa.cap)} を使用` : ''}。`,
      sev: rate < 0.1 ? 'mid' : rate >= 0.2 ? 'good' : 'low',
      metrics: [['手取り（年）', man(net / YEN)],
        ['証券口座へ（積立＋スポット）', F ? `${man(F.invest.total)}${fmtRest(F.invest)}` : `${man((Number(B.invest?.monthly) || 0) * 12)}（前提）`],
        ...(nisa?.used != null ? [['NISA の年間枠', `${man(nisa.used)}／${man(nisa.cap)}${nisa.note ? `（${nisa.note}）` : ''}`]] : []),
        ['持株会（自分の拠出）', F ? `${man(F.espp.own)}${fmtRest(F.espp)}` : `${man((Number(B.espp?.monthly) || 0) * 12 + (Number(B.espp?.bonus) || 0))}（前提）`],
        ...(F?.espp.incentive ? [['持株会の奨励金（会社から）', man(F.espp.incentive)]] : []),
        ['DC（自分の掛金）', F ? man(F.dc.own) : man((Number(B.dc?.monthly) || 0) * 12)], ...(dcCo ? [['DC（会社の掛金）', man(dcCo)]] : []),
        ['手取りに対する投資', pc(rate)], ['現預金', man(bb.cash)], ...(keep ? [['手元に置く額（前提）', man(keep)]] : [])],
      table: F ? { head: ['行き先', '積立（毎月）', 'スポット・賞与', '合計', '出どころ'], rows: [
        ['証券口座（NISA・特定）', man(F.invest.monthly), man(F.invest.spot), man(F.invest.total), '運用.xlsx の拠出・Moneytree の入金'],
        ['持株会', man(F.espp.monthly), man(F.espp.bonus), man(F.espp.own), `持株会の月次${F.espp.rest ? `（${F.espp.restMonths}か月は前提）` : ''}`],
        ['DC（自分）', man(F.dc.own), '—', man(F.dc.own), '資産の区分の DC の掛金'],
        ['合計', man(F.invest.monthly + F.espp.monthly + F.dc.own), man(F.invest.spot + F.espp.bonus), man(own), '']],
        note: `${src}。NISA の枠の使用は証券口座へ入れたお金と同じではありません（特定口座や旧NISA を売って NISA で買い直すと、新しいお金がなくても枠を使います）。${nisa?.used != null && nisa.used > F.invest.total ? `今年は NISA の枠（${man(nisa.used)}）が証券口座へ入れたお金（${man(F.invest.total)}）より${man(nisa.used - F.invest.total)}多く、その分は口座の中の売却・現金からの買い直しです。` : ''}` } : null,
      comment: `${left != null ? (left > 0 ? `支出（家計の12か月）と投資のあとに、年${man(left / YEN)}が現預金に残る計算です。` : `支出と投資で手取りを${man(-left / YEN)}超えていて、現預金を取り崩しています。`) : ''}${idle ? `現預金が「手元に置く額」より${man(idle)}多くあります。` : ''}${F && F.espp.own > F.invest.total * 0.5 ? '持株会は自由に取り崩せないお金なので、使える資産の計算では分けて見ています（資産ポートフォリオの項目）。' : ''}`,
      question: `${Y + 1}年の NISA の枠（360万円）を、何で埋めますか（毎月の積立・賞与・特定口座からの移し替え）？ 持株会の拠出は今のままにしますか？`, go: ['money', 'assets'] })
  }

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
      const liquid = bb.cash + bb.invest, locked = bb.espp + bb.dc
      add({ key: 'portfolio', area: 'お金', title: '資産ポートフォリオ：自由に使えるお金と、勤め先への集中',
        sev: sh('espp') > 0.3 ? 'high' : sh('espp') > 0.15 || sh('cash') > 0.5 ? 'mid' : 'good',
        metrics: [['金融資産', man(finTot)], ['自由に使える（現預金＋証券）', `${man(liquid)}（${pc(liquid / finTot)}）`], ['すぐには使えない（持株会＋DC）', `${man(locked)}（${pc(locked / finTot)}）`],
          ['現預金', `${man(bb.cash)}（${pc(sh('cash'))}）`], ['証券（NISA・特定）', `${man(bb.invest)}（${pc(sh('invest'))}）`], ['持株会', `${man(bb.espp)}（${pc(sh('espp'))}）`], ['DC（60歳まで引き出せない）', `${man(bb.dc)}（${pc(sh('dc'))}）`],
          ...(fa.debt ? [['負債（住宅ローンなど）', man(fa.debt)]] : []), ...(living ? [['現預金は生活費の', `${round(bb.cash / living, 1)}か月分`]] : [])],
        comment: `持株会は自由に取り崩せないお金として、使える資産から分けています。すぐに使えるのは現預金と証券の${man(liquid)}（金融資産の${pc(liquid / finTot)}）。${sameCo ? `持株会は金融資産の${pc(sh('espp'))}で、給料と同じ会社の株です。業績が悪いときに「収入」と「資産」が同時に傷む二重の集中で、しかもすぐには売れません。新しく入れるお金の行き先は、持株会の「毎月3万円：持株会か、NISA・特定か」で比べています。` : ''}${sh('cash') > 0.4 ? `現預金が${pc(sh('cash'))}と厚め。` : ''}`,
        question: `持株会の比率は、何％までなら許容できますか？ その比率を超えたら、拠出を減らしますか？`, go: ['money', 'espp'] })
    }
  }

  /* ---- 9. 時間の使い方ポートフォリオ（記録の補正込み） ---- */
  if (hasTime) {
    // 睡眠はヘルスケアがあればそれ（なければ補正後の LifeLog）。学びはアプリ制作を含めて数えているので、行では制作を分けて出す
    const sleepReal = sl ? sl.h * 7 : (pw.sleep || 0)
    const fam = pw.family || 0
    const asLearn = RF?.cfg?.devAsLearn !== false
    const learnOnly = Math.max(0, (learn?.h ?? pw.growth ?? 0) - (asLearn ? devH || 0 : 0))
    const rows = [
      ['仕事', pw.work || 0], ['通勤・移動', pw.move || 0], ['睡眠', sleepReal], ['家族', fam], ['学び（制作以外）', learnOnly],
      ['運動', exercise?.h ?? pw.health ?? 0], ['アプリ制作', devH || 0], ['たばこ', pw.smoke || 0], ['生活・家事', (pw.life || 0) + (pw.chores || 0)], ['余暇', pw.leisure || 0], ['内容不明（記録の延長）', pw.other || 0],
    ]
    const known = sum(rows.map(r => r[1])), rest = Math.max(0, 168 - known)
    const q2 = learnOnly + (devH || 0) + (exercise?.h || 0) + fam
    add({ key: 'time-portfolio', area: '時間', title: '時間の使い方ポートフォリオ（1週間168時間）',
      sev: (pw.work || 0) + (pw.move || 0) > 60 && sleepReal < 45 ? 'mid' : 'info', portfolio: [...rows, ['記録なし・その他', rest]],
      metrics: [['仕事＋移動', `${h1((pw.work || 0) + (pw.move || 0))}（${pc(((pw.work || 0) + (pw.move || 0)) / 168)}）`], ['睡眠', `${h1(sleepReal)}（1日${round(sleepReal / 7, 1)}h${sl ? `・${sl.src}` : '・補正後'}）`], ['未来への投資（学び＋運動＋家族＋制作）', `${h1(q2)}/週`], ['記録なし', h1(rest)]],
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
      const n55 = g55 ? netOf(g55) : null, n55c = g55 ? netOf(g55 * (1 - cut)) : null
      const yrows = g55 && spendY != null ? [['役職定年の前', g55, n55], ['役職定年の後', g55 * (1 - cut), n55c]].map(([k, G, n]) => [k, man(G / YEN), n != null ? man(n / YEN) : '—', man(spendY / YEN), n != null ? `${n >= spendY ? '+' : '−'}${man(Math.abs(n - spendY) / YEN)}/年` : '—']) : null
      const gapY = n55c != null && spendY != null ? n55c - spendY : null
      if (age != null && age < yAge + 3) add({ key: 'yakushoku', area: 'キャリア', title: `役職定年（${yAge}歳・${yY}年）に何が重なるか`,
        verdict: gapY != null ? (gapY < 0 ? `役職定年の後は、いまの支出のままだと年${man(-gapY / YEN)}の赤字。${ra - yAge}年で約${man(-gapY / YEN * (ra - yAge))}を資産から取り崩す計算です。` : `役職定年の後も、いまの支出はまかなえます（年${man(gapY / YEN)}の余り）。`) : `${yY - Y}年後の収入減に、学費・ローンが重なるかを確かめておきたい時期です。`,
        ...(yrows ? { table: { head: ['', '額面', '手取り', '支出（いまのまま）', '差'], rows: yrows, note: `${yY}年の給与の前提に、役職定年の減額（${Math.round(cut * 100)}%）を当てた概算。支出は家計簿の直近12か月で、物価・学費の変化は含めません。` } } : {}),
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
    const eh = exercise?.h || 0
    const devIn = RF?.cfg?.devAsLearn !== false ? devH || 0 : 0, lh = Math.max(0, (learn?.h || 0) - devIn) // 学び（制作以外）
    add({ key: 'self-invest', area: '自己投資', title: '自己投資のバランス：頭（スキル）と体（健康）',
      sev: lh >= 5 && eh < 1.5 ? 'mid' : lh >= 5 && eh >= 2 ? 'good' : 'low',
      metrics: [['学び', `${h1(lh)}/週`], ['アプリ制作', devH ? `${h1(devH)}/週` : '—'], ['運動', `${h1(eh)}/週`], ...(st ? [['歩数', `${Math.round(st.v).toLocaleString()}歩/日`]] : []), ...(sl ? [['睡眠', `${round(sl.h, 1)}h/日`]] : []),
        ...(book ? [['学びへの支出（12か月）', man(studyMoney / YEN)], ['健康への支出（12か月）', man(healthMoney / YEN)]] : [])],
      comment: `${lh + (devH || 0) > eh * 3 ? `頭への投資（学び＋制作 週${round(lh + (devH || 0), 1)}h）に比べて、体への投資（運動 週${round(eh, 1)}h）が薄めです。` : ''}${book && studyMoney > healthMoney * 3 ? `お金も学び（${man(studyMoney / YEN)}）に偏り、健康（${man(healthMoney / YEN)}）は少なめ。` : ''}40代後半からは、体力・睡眠が仕事と学びの両方の土台になります。`,
      question: '10年後も今のペースで学び・働くために、体に投資するとしたら週に何を何時間しますか？', go: ['learn'] })
  }

  /* ---- 14. 7つの習慣で見ると ---- */
  if (hasTime || S.profile.mission) {
    const fam = pw.family || 0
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

  return { items: I, ...summarize(I) }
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

// ライフDD に複合評価の視点を足す：かけ合わせの項目を所見として加え、単線の所見のうち複合評価で読み替えたものは置き換える
const DD_AREA = { '時間 × お金': '仕事', '時間 × 習慣': '習慣', '時間 × 成長': '成長', '時間': '時間の使い方', 'お金': 'お金', 'キャリア': '仕事', '保険': '保険・保障', '自己投資': '成長', '7つの習慣': '心' }
export function mergeDD(F, R) {
  const xs = (R?.items || []).filter(x => x.key !== 'refine')
  const sup = xs.map(x => x.supersedes).filter(Boolean)
  const base = F.filter(f => !sup.some(re => re.test(f.title)))
  const cross = xs.map(x => ({ sev: x.sev === 'info' ? 'low' : x.sev, area: DD_AREA[x.area] || x.area, title: x.title, cross: true,
    evidence: x.metrics.slice(0, 3).map(([k, v]) => `${k} ${v}`).join('・'), hint: x.verdict || (x.comment || '').replace(/^【[^】]*】/, '').split('。')[0] + '。' }))
  const ord = { high: 0, mid: 1, low: 2, good: 3 }
  return [...base, ...cross].sort((a, b) => ord[a.sev] - ord[b.sev])
}

/* その年に投資に回したお金（万円）。資産の区分の月次（運用.xlsx・Moneytree の拠出）と持株会の月次の実績。
   記録のない月は前提（plan.buckets）の毎月の額で埋めて、埋めた月数を返す */
export function investFlowsYear(S, B = {}, Y) {
  const n = v => Number(v) || 0
  const AM = (S.ld_asset_months || []).filter(r => String(r.ym).slice(0, 4) === String(Y))
  const nowM = new Date().getFullYear() === Y ? new Date().getMonth() + 1 : 12
  const rec = b => AM.filter(r => r.bucket === b && (r.contrib != null || r.bonus != null))
  // 証券口座：contrib＝積立、bonus＝スポット（マイナスは取り崩し）
  const iv = rec('invest'), ivMonths = new Set(iv.map(r => String(r.ym).slice(5, 7)))
  const ivRest = Math.max(0, nowM - ivMonths.size)
  const invest = { monthly: iv.reduce((a, r) => a + n(r.contrib), 0) + ivRest * n(B.invest?.monthly), spot: iv.reduce((a, r) => a + n(r.bonus), 0), rest: ivRest > 0, restMonths: ivRest }
  invest.total = invest.monthly + invest.spot
  // 持株会：ld_espp_months（自分の拠出・賞与の拠出・奨励金）。記録の後ろの月は前提の毎月・賞与月の額
  const EM = (S.ld_espp_months || []).filter(r => String(r.ym).slice(0, 4) === String(Y))
  const emMonths = new Set(EM.map(r => Number(String(r.ym).slice(5, 7))))
  const bm = String(B.espp?.bonusMonths || '6,12').split(',').map(Number)
  let restM = 0, restB = 0
  for (let m = 1; m <= 12; m++) if (!emMonths.has(m)) { restM += n(B.espp?.monthly); if (bm.includes(m)) restB += n(B.espp?.bonus) / bm.length }
  const ip = n(B.espp?.incentivePct || 10) / 100
  const espp = { monthly: EM.reduce((a, r) => a + n(r.contrib), 0) + restM, bonus: EM.reduce((a, r) => a + n(r.bonus), 0) + restB, rest: emMonths.size < 12, restMonths: 12 - emMonths.size }
  espp.own = espp.monthly + espp.bonus
  espp.incentive = EM.reduce((a, r) => a + n(r.incentive), 0) + (restM + restB) * ip
  // DC：資産の区分の DC の掛金（本人）。記録のない月は前提の本人掛金
  const dc0 = rec('dc'), dcRest = Math.max(0, 12 - dc0.length)
  const dc = { own: dc0.reduce((a, r) => a + n(r.contrib), 0) + dcRest * n(B.dc?.monthly) }
  // NISA の年間枠の使用（証券会社の画面の値。Moneytree では取れないので、記録したもの）
  const nu = (S.ld_fin_settings?.[0]?.asset_plan?.nisa_use || {})[Y]
  const nisa = nu ? { used: n(nu.used), cap: n(nu.cap || 360), note: nu.note || '' } : null
  const note = [`証券は${Y}年${iv.length}か月分`, `持株会は${emMonths.size}か月分`, `DC は${dc0.length}か月分`].join('・')
  return { invest, espp, dc, nisa, note }
}
