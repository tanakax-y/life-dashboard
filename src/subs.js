// サブスク（定期の支払い）：登録した契約と家計の明細を照合し、明細から候補を拾う。金額は円
export const SUB_CATS = { video: '動画', music: '音楽', books: '本・雑誌', software: 'ソフト・AI', cloud: '保存・クラウド', phone: '通信', game: 'ゲーム', learn: '学び・ニュース', life: '暮らし', health: '健康・美容', other: 'その他' }
export const SUB_STATUS = { active: '使っている', paused: '止めている', cancelled: '解約した', candidate: '候補', ignored: '違う' }
export const CYCLE = { month: '毎月', year: '毎年', week: '毎週', other: 'そのほか' }

// よくあるサブスクの名前（明細の店名から）
const KNOWN = [
  [/NETFLIX/, 'Netflix', 'video'], [/SPOTIFY/, 'Spotify', 'music'], [/APPLE\s*\.?\s*COM\s*\/?\s*BILL|ITUNES|APPLE\s*SERVICES/, 'Apple（App Store・iCloud+ など）', 'software'],
  [/GOOGLE\s*\*?\s*(PLAY|ONE|STORAGE|WORKSPACE)|GOOGLE\s*ONE/, 'Google（One・Play など）', 'cloud'], [/YOUTUBE/, 'YouTube Premium', 'video'],
  [/AMAZON\s*PRIME|プライム会費|PRIME\s*VIDEO/, 'Amazon プライム', 'video'], [/KINDLE\s*UNLIMITED/, 'Kindle Unlimited', 'books'], [/AUDIBLE/, 'Audible', 'books'],
  [/楽天マガジン/, '楽天マガジン', 'books'], [/dマガジン|Dマガジン/, 'dマガジン', 'books'], [/U-?NEXT/, 'U-NEXT', 'video'], [/DAZN/, 'DAZN', 'video'], [/DISNEY/, 'Disney+', 'video'],
  [/HULU/, 'Hulu', 'video'], [/ABEMA/, 'ABEMA', 'video'], [/DMM\s*(TV|プレミアム|PREMIUM)/, 'DMM プレミアム', 'video'], [/dアニメ|Dアニメ/, 'dアニメストア', 'video'], [/AMAZON\s*MUSIC/, 'Amazon Music', 'music'],
  [/NINTENDO|ニンテンドー/, 'Nintendo Switch Online', 'game'], [/PLAYSTATION|SONY\s*NETWORK/, 'PlayStation Plus', 'game'],
  [/ADOBE/, 'Adobe', 'software'], [/MICROSOFT|MSFT|OFFICE\s*365/, 'Microsoft 365', 'software'], [/OPENAI|CHATGPT/, 'ChatGPT', 'software'], [/ANTHROPIC|CLAUDE\.AI/, 'Claude', 'software'],
  [/DROPBOX/, 'Dropbox', 'cloud'], [/ICLOUD/, 'iCloud+', 'cloud'], [/EVERNOTE/, 'Evernote', 'software'], [/NOTION/, 'Notion', 'software'],
  [/日経|NIKKEI/, '日本経済新聞', 'learn'], [/朝日新聞|読売新聞|毎日新聞/, '新聞', 'learn'], [/スタディサプリ|Z会|進研ゼミ|こどもちゃれんじ|RISU/, '通信教育', 'learn'], [/STUDYPLUS|スタディプラス/, 'Studyplus', 'learn'],
  [/DOCOMO|ドコモ|AHAMO/, 'ドコモ', 'phone'], [/^AU\b|KDDI|POVO|UQ/, 'au・UQ・povo', 'phone'], [/SOFTBANK|ソフトバンク|LINEMO|Y!MOBILE|ワイモバイル/, 'ソフトバンク系', 'phone'], [/楽天モバイル/, '楽天モバイル', 'phone'], [/IIJ|マイネオ|MINEO/, '格安SIM', 'phone'],
  [/エアトランク|AIRTRUNK/, 'エアトランク', 'life'], [/NHK/, 'NHK 受信料', 'life'], [/OISIX|オイシックス|生協|コープ/, '食材の定期便', 'life'],
  [/チョコザップ|CHOCOZAP|コナミスポーツ|ジム|FITNESS/, 'ジム', 'health'],
]
export const known = name => { const u = String(name || '').toUpperCase(); for (const [re, nm, cat] of KNOWN) if (re.test(u) || re.test(name || '')) return { name: nm, cat }; return null }

// 明細の名前をそろえる（/NFC・（返品）・楽天市場店・店番号など）
export const normName = s => String(s || '').replace(/（返品）|\/NFC|楽天市場店|\s*\d+号店|\s+[^\s]*店$/g, '').replace(/[\s　]+/g, ' ').trim()
const txName = t => normName(t.merchant || t.item || '')
// サブスクと関係のない日々の買い物（回数が多くても候補にしない）
const NOT_SUB = /セブン|ファミリーマート|ローソン|イオン|西友|DAISO|ダイソー|サイゼリヤ|AMAZON CO JP|^Amazon$|^Kindle|^夕飯|^昼食|^珈琲|宝くじ|^他$|DMM$|^DMM|PASMO|SUICA|薬局|ドラッグ|ふるさと|市$|町$|村$|県/

export const perMonth = s => { const a = Number(s.amount) || 0; return s.cycle === 'year' ? a / 12 : s.cycle === 'week' ? a * 52 / 12 : a }
export const perYear = s => perMonth(s) * 12

const keys = s => String(s.match || s.name || '').split(/[|,、]/).map(x => x.trim().toUpperCase()).filter(Boolean)
// 登録したサブスクの明細（店名・品目に match の文字を含むもの）
export function txsOf(sub, txs) {
  const ks = keys(sub); if (!ks.length) return []
  return txs.filter(t => t.amount < 0 && !t.excluded && ks.some(k => `${t.merchant || ''} ${t.item || ''}`.toUpperCase().includes(k))).sort((a, b) => (a.date < b.date ? 1 : -1))
}
const addCycle = (d, cycle) => { const x = new Date(d); if (cycle === 'year') x.setFullYear(x.getFullYear() + 1); else if (cycle === 'week') x.setDate(x.getDate() + 7); else x.setMonth(x.getMonth() + 1); return x.toISOString().slice(0, 10) }
// 次の請求：入れた日があればそれ（過ぎていれば間隔で進める）、なければ最後の請求から
export function nextDue(sub, last, today = new Date().toISOString().slice(0, 10)) {
  let d = sub.next_date || (last ? addCycle(last.date, sub.cycle) : null)
  if (!d || sub.cycle === 'other') return d
  for (let i = 0; i < 60 && d < today; i++) d = addCycle(d, sub.cycle)
  return d
}

const days = (a, b) => (new Date(b) - new Date(a)) / 864e5
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0 }
// 明細から候補：よく知られたサブスクの名前・家計のサブスク系の分類・毎月（毎年）同じくらいの額の請求
export function detect(txs, subs, cats, today = new Date().toISOString().slice(0, 10)) {
  const catName = Object.fromEntries((cats || []).map(c => [c.id, c.name]))
  const SUBCAT = /サブスク|WEBサービス|携帯|通信|新聞|会費/
  const since = new Date(new Date(today).getTime() - 400 * 864e5).toISOString().slice(0, 10)
  const taken = subs.flatMap(keys)
  const g = new Map()
  for (const t of txs) {
    if (t.amount >= 0 || t.excluded || t.date < since) continue
    const nm = txName(t); if (!nm || /合計/.test(t.memo || '') && !t.merchant) continue
    const k = known(`${t.merchant || ''} ${t.item || ''}`)
    const key = k ? k.name : nm
    if (taken.some(x => `${t.merchant || ''} ${t.item || ''} ${key}`.toUpperCase().includes(x))) continue
    const o = g.get(key) || { key, name: k?.name || nm, cat: k?.cat || 'other', known: !!k, txs: [], cats: new Set(), accounts: new Set(), raw: new Set() }
    o.txs.push(t); o.cats.add(catName[t.category_id] || ''); if (t.account) o.accounts.add(t.account); o.raw.add(t.merchant || t.item)
    g.set(key, o)
  }
  const out = []
  for (const o of g.values()) {
    if (!o.known && NOT_SUB.test(o.name)) continue
    // 住宅・保険・税・教育などは別のタブで管理するので、候補にしない
    if (!o.known && [...o.cats].some(c => /住宅|保険|ローン|税|給与|賞与|教育|保育|子ども|食費|外食/.test(c))) continue
    const ts = o.txs.sort((a, b) => (a.date < b.date ? -1 : 1))
    const amts = ts.map(t => -t.amount), months = new Set(ts.map(t => t.date.slice(0, 7))).size
    const gaps = ts.slice(1).map((t, i) => days(ts[i].date, t.date)).filter(x => x > 3)
    const gap = median(gaps), stable = Math.max(...amts) <= Math.min(...amts) * 1.25
    const monthly = months >= 3 && ts.length / months <= 1.4 && gap >= 24 && gap <= 37 && stable
    const yearly = ts.length >= 2 && gap >= 330 && gap <= 400 && stable
    const inCat = [...o.cats].some(c => SUBCAT.test(c))
    if (!(o.known || monthly || yearly || inCat)) continue
    const last = ts[ts.length - 1]
    const guess = o.known ? o.cat : [...o.cats].some(c => /携帯|通信/.test(c)) ? 'phone' : [...o.cats].some(c => /本|雑誌/.test(c)) ? 'books' : [...o.cats].some(c => /WEB/.test(c)) ? 'software' : o.cat
    out.push({ key: o.key, name: o.name, cat: guess, amount: -last.amount, cycle: yearly ? 'year' : 'month', n: ts.length, months, last: last.date, first: ts[0].date,
      account: [...o.accounts][0] || '', match: [...o.raw][0] || o.name,
      why: [o.known && 'よく知られたサブスクの名前', monthly && `毎月同じくらいの額（${months}か月）`, yearly && '毎年同じくらいの額', inCat && `家計の分類「${[...o.cats].filter(c => SUBCAT.test(c)).join('・')}」`].filter(Boolean).join('・') })
  }
  return out.sort((a, b) => (b.last > a.last ? 1 : -1))
}

// 家計のサブスク系の分類の月平均（明細が月の合計しかない月も含めて）
export function bookMonthly(txs, cats, today = new Date().toISOString().slice(0, 10)) {
  const ids = new Set((cats || []).filter(c => /サブスク|WEBサービス|携帯/.test(c.name)).map(c => c.id))
  const to = today.slice(0, 7), d = new Date(`${to}-01`); d.setMonth(d.getMonth() - 12); const from = d.toISOString().slice(0, 7)
  const by = {}
  for (const t of txs) { if (!ids.has(t.category_id) || t.excluded) continue; const m = t.date.slice(0, 7); if (m < from || m >= to) continue; const c = (cats.find(x => x.id === t.category_id) || {}).name; by[c] = (by[c] || 0) - t.amount }
  return { from, to, by: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v / 12])), total: Object.values(by).reduce((a, b) => a + b, 0) / 12 }
}
