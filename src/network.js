// 人脈：つながりの棚卸（近さの層・どこでのつながり・連絡の間隔・疎遠度・偏り）の計算。画面は pages/network.js
// 参考にした考え方（言い回しはこのアプリ用）：
//   ダンバーの層（5・15・50・150・500人。内側ほど近く、会う回数も多い）、
//   強い紐帯と弱い紐帯（M.グラノヴェッター）、休眠したつながり（D.Z.レヴィン ら。3年以上連絡がない関係を「休眠」とし、
//   今のつながりより新しい情報をくれることが多い）、友人関係は会わないと親族より早く薄れる（S.G.B.ロバーツ と R.ダンバー）、
//   業務・個人・戦略の3つのネットワーク（H.アイバーラ）、人脈の棚卸と「似た人ばかり」の偏り（B.ウッツィ と S.ダンラップ）、
//   多様なネットワーク＝変身資産（L.グラットン と A.スコット『LIFE SHIFT』）、分野ごとに人を書き出す人脈ネットワークシート（厚生労働省）、
//   1人ずつ連絡の間隔を決めて知らせる個人向け CRM（Dex・Clay・Monica など）
import { todayKey, keyToDate, daysBetween, dayKey, addDays } from './lib.js'

// 近さの層（ダンバーの層）。guide は内側の層を含めた人数の目安、cadence は連絡したい間隔の目安（日）
export const LAYERS = [
  { n: 1, label: '支えの輪', guide: 5, cadence: 14, desc: '困ったとき真っ先に頼る・何でも話せる' },
  { n: 2, label: '親しい人', guide: 15, cadence: 30, desc: '月に1回は話したい・何かあれば駆けつける' },
  { n: 3, label: '仲間', guide: 50, cadence: 90, desc: 'よく一緒に何かをする・数か月に1回は会う' },
  { n: 4, label: '友人・知人', guide: 150, cadence: 365, desc: '集まりに呼ぶ・年に1回は連絡したい' },
  { n: 5, label: '顔見知り', guide: 500, cadence: 730, desc: '名前と顔が一致する・用があれば連絡できる' },
]
export const layerOf = n => LAYERS[(Number(n) || 4) - 1] || LAYERS[3]

// どこでのつながり。sphere は キャリア資産と同じ見方：in＝仕事・社内、out＝仕事・社外、life＝暮らし、other
export const DOMAINS = [
  { key: 'family', label: '家族・親族', sphere: 'life', ex: 'パートナー・親・きょうだい・いとこ' },
  { key: 'school', label: '学校の仲間', sphere: 'life', ex: '小中高・大学・部活・ゼミの同期' },
  { key: 'friend', label: '友人', sphere: 'life', ex: '学校や仕事を離れても続いている友人' },
  { key: 'work', label: '今の職場', sphere: 'in', ex: '上司・同僚・部下・社内の他部署' },
  { key: 'exwork', label: '前の職場', sphere: 'out', ex: '元同僚・元上司・同期' },
  { key: 'biz', label: '社外の仕事仲間', sphere: 'out', ex: '取引先・業界の知人・顧客' },
  { key: 'learn', label: '学び・コミュニティ', sphere: 'out', ex: '勉強会・資格の仲間・オンラインの会' },
  { key: 'local', label: '地域・子どもつながり', sphere: 'life', ex: 'ご近所・保護者・自治会' },
  { key: 'hobby', label: '趣味・スポーツ', sphere: 'life', ex: 'サークル・ジム・旅の仲間' },
  { key: 'pro', label: '頼れる専門家', sphere: 'other', ex: 'かかりつけ医・税理士・FP・弁護士' },
  { key: 'other', label: 'その他', sphere: 'other', ex: 'SNS だけの知り合いなど' },
]
export const DOMAIN = Object.fromEntries(DOMAINS.map(d => [d.key, d]))
export const domainOf = k => DOMAIN[k] || DOMAIN.other
export const SPHERES = [['in', '仕事・今の会社'], ['out', '仕事・社外（前職・業界・学び）'], ['life', '暮らし（家族・友人・地域・趣味）'], ['other', '専門家・その他']]

export const AGES = [['older2', '10歳以上 上'], ['older', '少し上'], ['peer', '同年代（±5歳）'], ['younger', '少し下'], ['younger2', '10歳以上 下']]
export const AREAS = [['near', '近く（すぐ会える）'], ['region', '同じ地方'], ['far', '遠く（国内）'], ['abroad', '海外']]
export const ENERGY = [['plus', '元気をもらう'], ['flat', 'ふつう'], ['minus', '疲れることが多い']]
export const INTENTS = [['keep', '今のまま保つ'], ['grow', 'もっと深めたい'], ['revive', 'また会いたい（復活）'], ['ease', '自然にまかせる']]
export const ROLES = [
  ['confide', '何でも話せる・心の支え'], ['advice', '仕事の相談相手'], ['mentor', '師・メンター（教わる）'], ['sponsor', '引き上げ・推薦してくれる'],
  ['connector', '人をつないでくれる'], ['info', '新しい情報・刺激をくれる'], ['peer', '切磋琢磨する仲間'], ['fun', '遊び・息抜きの仲間'],
  ['help', '暮らしの助け合い'], ['expert', '専門家として頼れる'], ['mentee', '自分が支える・教える'],
]
export const ROLE = Object.fromEntries(ROLES)
export const TOUCH_KINDS = [['meet', '会った'], ['call', '電話・ビデオ'], ['message', 'メッセージ・メール'], ['event', '集まり・イベント'], ['sns', 'SNS で反応'], ['other', 'その他']]
export const TOUCH = Object.fromEntries(TOUCH_KINDS)
export const CADENCES = [[7, '毎週'], [14, '2週間'], [30, '1か月'], [60, '2か月'], [90, '3か月'], [182, '半年'], [365, '1年'], [730, '2年']]

export const DORMANT_DAYS = 365 * 3 // 3年以上連絡がない＝休眠（レヴィン らの研究の定義に合わせる）

// 状態（疎遠度）。色は状態の色（よい・注意・重い・深刻）＋アイコンと言葉で、色だけに頼らない
export const STATUS = {
  fresh: { label: '最近', icon: '●', color: 'var(--good)', desc: '目安の間隔の4分の3以内' },
  due: { label: 'そろそろ', icon: '◐', color: 'var(--warning)', desc: '目安の間隔に近づいた' },
  over: { label: '間があいた', icon: '○', color: 'var(--serious)', desc: '目安の間隔を過ぎた（2倍まで）' },
  cold: { label: '疎遠', icon: '✕', color: 'var(--critical)', desc: '目安の間隔の2倍を過ぎた' },
  dormant: { label: '休眠', icon: '❄', color: 'var(--muted)', desc: '3年以上連絡していない' },
  unknown: { label: '不明', icon: '?', color: 'var(--muted2)', desc: '最後に連絡した日がわからない' },
}
export const STATUS_ORDER = ['cold', 'over', 'due', 'dormant', 'unknown', 'fresh']

export const cadenceOf = c => Number(c.cadence_days) || layerOf(c.layer).cadence

// やりとりの記録：人ごとに日付の新しい順
export function touchesBy(touches) {
  const m = new Map()
  for (const t of touches || []) { if (!m.has(t.contact_id)) m.set(t.contact_id, []); m.get(t.contact_id).push(t) }
  for (const a of m.values()) a.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0))
  return m
}

// 1人ずつの見立て：最後の連絡・経過日数・目安の間隔・疎遠度（経過 ÷ 目安）・状態
export function assess(c, byC, today = todayKey()) {
  const ts = byC.get(c.id) || []
  const tLast = ts[0]?.date || null
  const last = [c.last_contact, tLast].filter(Boolean).sort().pop() || null
  const cad = cadenceOf(c)
  const days = last ? Math.max(0, daysBetween(keyToDate(last), keyToDate(today))) : null
  const ratio = days == null ? null : days / cad
  let st = 'unknown'
  if (days != null) st = days >= DORMANT_DAYS ? 'dormant' : ratio <= 0.75 ? 'fresh' : ratio <= 1 ? 'due' : ratio <= 2 ? 'over' : 'cold'
  const y1 = dayKey(addDays(keyToDate(today), -365))
  return { c, last, days, cad, ratio, st, touches: ts, n12: ts.filter(t => t.date > y1).length, next: last ? dayKey(addDays(keyToDate(last), cad)) : null }
}
export function assessAll(s, today = todayKey()) {
  const byC = touchesBy(s.ld_contact_touches)
  return (s.ld_contacts || []).map(c => assess(c, byC, today))
}

export const agoText = days => (days == null ? '不明' : days === 0 ? '今日' : days < 31 ? `${days}日前` : days < 365 ? `${Math.round(days / 30.4)}か月前` : `${Math.floor(days / 365)}年${Math.round((days % 365) / 30.4) ? Math.round((days % 365) / 30.4) + 'か月' : ''}前`)
export const cadText = d => CADENCES.find(x => x[0] === d)?.[1] || (d >= 365 ? `${Math.round(d / 365 * 10) / 10}年` : d >= 30 ? `${Math.round(d / 30.4)}か月` : `${d}日`)

// 経過のくくり（疎遠度の表の列）
export const BUCKETS = [
  { key: 'm1', label: '〜1か月', lo: 0, hi: 31 }, { key: 'm3', label: '〜3か月', lo: 31, hi: 92 }, { key: 'm6', label: '〜半年', lo: 92, hi: 183 },
  { key: 'y1', label: '〜1年', lo: 183, hi: 366 }, { key: 'y3', label: '〜3年', lo: 366, hi: DORMANT_DAYS }, { key: 'y3p', label: '3年以上', lo: DORMANT_DAYS, hi: Infinity },
  { key: 'na', label: '不明', lo: null, hi: null },
]
export const bucketOf = days => (days == null ? 'na' : BUCKETS.find(b => b.lo != null && days >= b.lo && days < b.hi).key)

const share = (n, all) => (all ? n / all : 0)
const pct = x => Math.round(x * 100)

// 偏りと手入れの気づき。level: warn（手を打ちたい）・info（知っておく）・good（よい）
export function findings(list, today = todayKey()) {
  const out = []
  const act = list.filter(a => !a.c.ended)
  const n = act.length
  if (n < 10) out.push({ level: 'info', text: `${n ? `いま${n}人です。` : ''}まず分野ごとに（家族・学校・職場・前の職場・社外・地域・趣味）思い浮かぶ人を書き出しましょう。一覧の「まとめて追加」なら名前を並べるだけで入ります。` })
  if (!n) return out
  const L = k => act.filter(a => Number(a.c.layer) === k).length
  const l1 = L(1)
  if (l1 < 3) out.push({ level: 'warn', text: `支えの輪（困ったとき真っ先に頼れる人）が${l1}人です。目安は5人前後。家族以外にも1〜2人いると、人生の節目で心強くなります。` })
  else if (l1 > 7) out.push({ level: 'info', text: `支えの輪が${l1}人います（目安は5人前後）。本当に近い人を絞ると、手入れの時間を集中できます。` })
  // 近しい人の手入れ
  const near = act.filter(a => Number(a.c.layer) <= 2)
  const lapsed = near.filter(a => a.st === 'over' || a.st === 'cold' || a.st === 'dormant')
  if (lapsed.length) out.push({ level: 'warn', text: `近しい人（支えの輪・親しい人）のうち${lapsed.length}人と、連絡したい間隔を過ぎています：${lapsed.slice(0, 4).map(a => a.c.name).join('、')}${lapsed.length > 4 ? ' など' : ''}。友人の関係は、会わないと親族より早く薄れやすいことがわかっています。` })
  // 分野の偏り
  const byD = {}; for (const a of act) byD[a.c.domain] = (byD[a.c.domain] || 0) + 1
  const top = Object.entries(byD).sort((x, y) => y[1] - x[1])[0]
  if (n >= 10 && top && share(top[1], n) > 0.45) out.push({ level: 'warn', text: `${domainOf(top[0]).label}に${pct(share(top[1], n))}%が集まっています。1つの場所に偏ったつながりは、その場所を離れると一度に細ります。` })
  const domN = Object.keys(byD).length
  if (n >= 10 && domN <= 3) out.push({ level: 'info', text: `つながりのある分野が${domN}つだけです。違う場所の人は、知らない情報や機会を運んできます（弱いつながりの強さ）。` })
  // 社内・社外
  const inN = act.filter(a => domainOf(a.c.domain).sphere === 'in').length, outN = act.filter(a => domainOf(a.c.domain).sphere === 'out').length
  if (inN + outN >= 5 && share(inN, inN + outN) > 0.7) out.push({ level: 'warn', text: `仕事のつながりの${pct(share(inN, inN + outN))}%が今の会社の中です。会社を離れても残る社外のつながりは、LIFE SHIFT でいう「変身資産」（次のキャリアに移る力）になります。` })
  else if (inN + outN >= 5 && share(outN, inN + outN) >= 0.4) out.push({ level: 'good', text: `仕事のつながりの${pct(share(outN, inN + outN))}%が社外です。会社を離れても続くつながりがあります。` })
  // 年代
  const aged = act.filter(a => a.c.age_band)
  if (aged.length >= 8) {
    const peer = aged.filter(a => a.c.age_band === 'peer').length, young = aged.filter(a => /younger/.test(a.c.age_band)).length
    if (share(peer, aged.length) > 0.7) out.push({ level: 'warn', text: `年代がわかる人の${pct(share(peer, aged.length))}%が同年代です。年上からは先の見通し、年下からは新しい道具や感覚がもらえます。` })
    else if (share(young, aged.length) < 0.1) out.push({ level: 'info', text: `年下のつながりが${young}人です。長く働くほど、年下の仲間・教える相手が支えになります。` })
  }
  // 役割の抜け
  const has = r => act.some(a => (a.c.roles || []).includes(r))
  const miss = ['mentor', 'sponsor', 'connector', 'info', 'confide'].filter(r => !has(r))
  if (n >= 8 && miss.length) out.push({ level: 'info', text: `「${miss.map(r => ROLE[r].replace(/（.*/, '')).join('」「')}」の役割の人がまだいません（役割は人ごとに選べます）。誰かが担ってくれていないか、見直してみましょう。` })
  // 新しいつながり
  const Y = Number(today.slice(0, 4)), known = act.filter(a => a.c.met_year)
  if (known.length >= Math.max(5, n / 2)) {
    const fresh3 = known.filter(a => a.c.met_year >= Y - 2).length
    if (share(fresh3, known.length) < 0.1) out.push({ level: 'warn', text: `ここ3年で知り合った人は${fresh3}人（知り合った年がわかる人の${pct(share(fresh3, known.length))}%）。つながりが固まり始めています。勉強会・社外の集まりなど、新しい場に1つ出てみましょう。` })
    else out.push({ level: 'good', text: `ここ3年で${fresh3}人と新しく知り合っています。つながりが入れ替わり続けています。` })
  }
  // 元気をもらう・疲れる
  const closeE = act.filter(a => Number(a.c.layer) <= 3 && a.c.energy)
  const minus = closeE.filter(a => a.c.energy === 'minus')
  if (minus.length && share(minus.length, closeE.length) >= 0.2) out.push({ level: 'warn', text: `近い層（仲間まで）で、会うと疲れることが多い人が${minus.length}人います。会う頻度や距離感を見直す余地があります。` })
  // 休眠のつながり
  const dormant = act.filter(a => a.st === 'dormant')
  const revive = act.filter(a => a.c.intent === 'revive')
  if (dormant.length) out.push({ level: 'info', text: `3年以上連絡していない「休眠したつながり」が${dormant.length}人います。休眠したつながりに連絡し直すと、今のつながりより新しい見方をもらえることが多いと言われます。${revive.length ? `「また会いたい」にした人は${revive.length}人。` : '「また会いたい」人を選んでおきましょう。'}` })
  const unknown = act.filter(a => a.st === 'unknown').length
  if (unknown >= 3) out.push({ level: 'info', text: `最後に連絡した日がわからない人が${unknown}人います。だいたいの年でよいので入れると、疎遠度が出ます。` })
  return out
}

// まとめの数字
export function summary(list, today = todayKey()) {
  const act = list.filter(a => !a.c.ended)
  const close = act.filter(a => Number(a.c.layer) <= 3)
  const kept = close.filter(a => a.st === 'fresh' || a.st === 'due')
  const inN = act.filter(a => domainOf(a.c.domain).sphere === 'in').length, outN = act.filter(a => domainOf(a.c.domain).sphere === 'out').length
  const Y = Number(today.slice(0, 4))
  const y1 = dayKey(addDays(keyToDate(today), -365))
  return {
    n: act.length, close: close.length,
    keptRate: close.length ? kept.length / close.length : null,
    lapsed: act.filter(a => a.st === 'over' || a.st === 'cold').length,
    dormant: act.filter(a => a.st === 'dormant').length,
    outRate: inN + outN ? outN / (inN + outN) : null,
    newOnes: act.filter(a => a.c.met_year >= Y - 1).length, // 去年・今年に知り合った人
    touched12: act.filter(a => a.n12 > 0).length,
  }
}

// いま連絡したい人：近い層ほど・目安を大きく過ぎているほど前に。「また会いたい」の人も混ぜる
export function toReach(list, k = 8) {
  const act = list.filter(a => !a.c.ended && a.c.intent !== 'ease')
  const score = a => {
    if (a.st === 'unknown') return a.c.intent === 'revive' ? 1.5 : 0
    const w = [0, 3, 2.2, 1.6, 1.1, 0.8][Number(a.c.layer) || 4]
    const r = Math.min(a.ratio, 6)
    return (r > 0.9 ? r : 0) * w + (a.c.intent === 'revive' ? 1.5 : a.c.intent === 'grow' ? 0.8 : 0)
  }
  return act.map(a => ({ a, sc: score(a) })).filter(x => x.sc > 1).sort((x, y) => y.sc - x.sc).slice(0, k).map(x => x.a)
}

// 名前を比べる（家族・誕生日の予定とつなぐ）
export const normName = s => String(s || '').normalize('NFKC').replace(/[\s　・]/g, '').replace(/(さん|くん|ちゃん|様|氏)$/, '').toLowerCase()

// 下書きの候補：家族（ld_people）と、取り込んだ誕生日（世の中の予定の bday:名前）のうち、まだ人脈にいない人
export function draftCandidates(s) {
  const have = new Set((s.ld_contacts || []).map(c => normName(c.name)))
  const linkedP = new Set((s.ld_contacts || []).map(c => c.data?.person_id).filter(Boolean))
  const linkedW = new Set((s.ld_contacts || []).map(c => c.data?.world_key).filter(Boolean))
  const out = []
  const relLayer = { partner: 1, child: 1, parent: 2, sibling: 2, other: 3 }
  for (const p of s.ld_people || []) {
    if (linkedP.has(p.id) || have.has(normName(p.name))) continue
    out.push({ key: 'p:' + p.id, name: p.name, domain: 'family', layer: relLayer[p.relation] || 2, from: '家族', data: { person_id: p.id } })
  }
  for (const w of s.ld_world_events || []) {
    const k = w.external_key || ''
    if (!k.startsWith('bday:') || linkedW.has(k)) continue
    const name = k.slice(5) || String(w.title || '').replace(/の誕生日.*$/, '')
    if (!name || have.has(normName(name))) continue
    out.push({ key: 'w:' + k, name, domain: 'friend', layer: 4, from: '誕生日の予定', data: { world_key: k } })
  }
  return out
}

// 誕生日（家族の誕生日・世の中の予定に取り込んだ誕生日）。次の誕生日の日付（今日から days 日以内）を返す
export function nextBirthday(c, s, today = todayKey(), days = 30) {
  let md = null
  if (c.data?.person_id) { const p = (s.ld_people || []).find(x => x.id === c.data.person_id); if (p?.birthday) md = p.birthday.slice(5, 10) }
  if (!md) {
    const nm = normName(c.name)
    const w = (s.ld_world_events || []).find(x => (c.data?.world_key && x.external_key === c.data.world_key) || ((x.external_key || '').startsWith('bday:') && normName(x.external_key.slice(5)) === nm))
    if (w?.start_date) md = w.start_date.slice(5, 10)
  }
  if (!md) return null
  const Y = Number(today.slice(0, 4))
  for (const y of [Y, Y + 1]) {
    const k = `${y}-${md}`
    if (md === '02-29' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))) continue
    const d = daysBetween(keyToDate(today), keyToDate(k))
    if (d >= 0) return d <= days ? { date: k, days: d } : null
  }
  return null
}
