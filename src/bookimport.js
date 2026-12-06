// 本棚の取り込みとジャンル分け
// ・Amazon のデータ（「データのリクエスト」で届く Your Orders の CSV）から本だけを取り出して本棚に入れる
// ・書名・Cコードからジャンルを推定する（未分類の本の自動分けにも使う）
import { api, S } from './store.js'
import { toIsbn13, toIsbn10, normTitle } from './links.js'

/* ---------- ジャンル ---------- */
export const GENRES = ['コンピュータ・IT', 'ビジネス・経済', 'お金・投資', '自己啓発', '心理・脳', '哲学・思想・宗教', '歴史', '社会・政治', '科学', '数学', '医学・健康', '語学', '教育・子育て', '旅行・地理', '趣味・実用', '芸術', '文学・小説', 'マンガ', '雑誌', '洋書', '学習参考書', '児童書']

// Cコード（4桁）の3・4桁目＝内容。1桁目＝読者対象（6・7 学参、8 児童）
const CC = { '04': 'コンピュータ・IT', '10': '哲学・思想・宗教', '11': '心理・脳', '12': '哲学・思想・宗教', '14': '哲学・思想・宗教', '15': '哲学・思想・宗教', '16': '哲学・思想・宗教', '20': '歴史', '21': '歴史', '22': '歴史', '23': '歴史', '25': '旅行・地理', '26': '旅行・地理', '30': '社会・政治', '31': '社会・政治', '32': '社会・政治', '33': 'ビジネス・経済', '34': 'ビジネス・経済', '36': '社会・政治', '37': '教育・子育て', '39': '社会・政治', '40': '科学', '41': '数学', '42': '科学', '43': '科学', '44': '科学', '45': '科学', '47': '医学・健康', '50': '科学', '55': 'コンピュータ・IT', '63': 'ビジネス・経済', '70': '芸術', '71': '芸術', '72': '趣味・実用', '73': '芸術', '74': '芸術', '75': '趣味・実用', '76': '趣味・実用', '77': '趣味・実用', '79': 'マンガ', '80': '語学', '81': '語学', '82': '語学', '84': '語学', '85': '語学', '87': '語学', '90': '文学・小説', '91': '文学・小説', '92': '文学・小説', '93': '文学・小説', '95': '文学・小説', '97': '文学・小説', '98': '文学・小説' }
// 書名のことば → ジャンル（上から順に見て、最初に当たったもの）
const WORDS = [
  ['雑誌', /\d{4}年\s*\d{1,2}月号|月号|週刊|増刊号|臨時増刊/],
  ['マンガ', /コミックス|コミック|漫画|マンガ|まんが|comics/i],
  ['科学', /ブルーバックス/],
  ['旅行・地理', /地球の歩き方|るるぶ|まっぷる|ことりっぷ|旅行|紀行|ひとり旅|街道|散歩|ガイドブック|観光/],
  ['語学', /英語|英会話|英単語|英文法|TOEIC|TOEFL|英検|韓国語|中国語|フランス語|ドイツ語|スペイン語|イタリア語|ハングル|漢字検定|漢検|古文|漢文|単語|辞典|字源|漢和|国語/i],
  ['数学', /数学|数理|統計|確率|微分|積分|線形代数|幾何|代数|整数論|数論|算数|フーリエ|解析|パズル/],
  ['コンピュータ・IT', /Python|プログラミング|プログラマ|エンジニア|ChatGPT|生成AI|\bAI\b|ＡＩ|人工知能|機械学習|深層学習|ディープラーニング|データ分析|データサイエンス|\bSQL\b|Linux|Unix|Windows|iPhone|Android|AWS|Azure|GCP|クラウド|Kubernetes|Docker|JavaScript|TypeScript|React|Java\b|PHP\s?\d|PHP入門|PHPプログラ|\bRuby\b|\bPerl\b|C\+\+|HTML|Excel|エクセル|LLM|Claude|Copilot|GPT|\bGit\b|アルゴリズム|プロンプト|ソフトウェア|コンピュータ|コンピューター|セキュリティ|ネットワーク|ブロックチェーン|イーサリアム|ビットコイン|暗号資産|データ|通信|\bDX\b|Web|アプリ|システム開発/i],
  ['コンピュータ・IT', /\bIT\b|ＩＴ/], // 大文字だけ（英語の it に当てないため）
  ['お金・投資', /投資|株式|株価|資産|お金|金持ち|儲|マネー|NISA|iDeCo|FIRE|節約|年金|税金|節税|相続|不動産|家計|億り人|配当|為替|オプション|先物|デリバティブ|スワップ|債券|\bFX\b|トレード|相場|テクニカル分析/i],
  ['医学・健康', /医学|医療|医者|名医|病気|健康|睡眠|食事|栄養|ダイエット|筋トレ|運動|がん|老化|薬|ストレッチ|腸|免疫|漢方|ヨガ|整体|姿勢|自律神経|美容|美顔|スキンケア/],
  ['心理・脳', /心理|脳|精神分析|認知|メンタル|感情|内向|HSP|気質|性格|無意識|アドラー|ユング|フロイト|自己肯定感/],
  ['哲学・思想・宗教', /哲学|思想|倫理|仏教|仏陀|ブッダ|宗教|禅|聖書|論語|ソクラテス|ニーチェ|カント|ヘーゲル|マルクス|神学|五輪書|歎異抄|親鸞|空海|般若|神道|老子|荘子|孔子|キリスト|イスラム|神話/],
  ['歴史', /歴史|日本史|世界史|戦国|幕末|明治|古代|中世|近代|天皇|三国志|文明|帝国|戦争|昭和史|現代史|通史|人類史|文化史|史観|年史|大河ドラマ|王朝|[^\s女]史(?=[\s　(（〈上中下0-9０-９]|$)/],
  ['科学', /物理|化学|生物|宇宙|天文|天体|地球|進化|量子|科学|遺伝|ゲノム|気候|恐竜|素粒子|相対性|昆虫|動物|植物|生命|細胞|微生物|ウイルス|地震|人類/],
  ['教育・子育て', /子育て|育児|子ども|子供|中学受験|受験|教育|勉強法|学習法|PTA|試験|合格|資格|検定/],
  ['ビジネス・経済', /経営|ビジネス|マーケティング|戦略|仕事|会社|経済|リーダー|マネジメント|営業|起業|組織|働き方|キャリア|転職|コンサル|会計|財務|金融|銀行|恐慌|交渉|プレゼン|課長|部長|上司|部下|管理職|人事|ブランディング|数字|事業|企業|リスキリング|時事/],
  ['自己啓発', /習慣|人生|幸せ|幸福|成功|生き方|考え方|やる気|モチベーション|時間術|話し方|伝え方|自分を|自信|引き寄せ|知的|思考|理解力|教養|読書|コツ|整理学|コミュニケーション|人づきあい|言いかえ|ひと言|文章|集中|才能|天風|記憶|聞く|伝える|ロジカル|論理的/],
  ['社会・政治', /政治|社会|国家|民主|選挙|法律|憲法|外交|地政学|メディア|格差|貧困|安全保障|紛争|事件|犯罪|裁判|結婚|恋愛|家族|ジェンダー|環境|脱炭素|原発|エネルギー/],
  ['趣味・実用', /料理|レシピ|写真|カメラ|デッサン|スケッチ|イラスト|将棋|囲碁|釣り|アクアリウム|めだか|メダカ|園芸|手芸|刺しゅう|刺繍|DIY|ゲーム|収納|掃除|占い|タロット|ホロスコープ|星よみ|風水/],
  ['芸術', /アート|美術|音楽|映画|建築|デザイン|絵画|邦楽|音曲|楽器|歌舞伎|落語|茶道|書道|演劇|写真集|画家/],
  ['文学・小説', /小説|文学|全集|作品集|詩集|物語|ミステリ|随筆|エッセイ|短編|[（(〈]\s*[上中下]\s*[）)〉]|上巻|下巻|[上下]の巻|前編|後編/],
  // 短い書名＋巻数（「火の鳥　9」）は、たいていマンガ
  ['マンガ', /^[^\s　(（]{1,15}[\s　]+\d{1,3}$/],
]
// title：書名、cc：Cコード、kind：単行本・新書・文庫・雑誌など
export function guessGenre(title, cc = '', kind = '') {
  const t = String(title || '')
  if (kind === '雑誌') return '雑誌'
  // 洋書：「English Edition」か、英字だけで4語以上の書名（「DIE WITH ZERO」のような短い英字の邦訳書は外す）
  if (/English Edition/i.test(t) || (/^[\x20-\x7E’“”–—…]+$/.test(t) && t.trim().split(/\s+/).length >= 4)) return '洋書'
  const c = String(cc || '').replace(/\D/g, '')
  if (c.length === 4) {
    if (c[0] === '6' || c[0] === '7') return '学習参考書'
    if (c[0] === '8') return '児童書'
    if (CC[c.slice(2)]) return CC[c.slice(2)]
  }
  for (const [g, re] of WORDS) if (re.test(t)) return g
  return ''
}

/* ---------- CSV ---------- */
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += ch }
    else if (ch === '"') q = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const [head, ...body] = rows
  return body.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])))
}

/* ---------- Amazon のデータ → 取り込む本 ---------- */
// 取り込む本の形（短い名前）：t 書名、au 著者、a ASIN、i ISBN-13、d 買った日、f 'paper'|'ebook'、s 購入元、k 判型、p 価格、cc Cコード
const jstDay = iso => { const d = new Date(iso); return isNaN(d) ? '' : new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10) }
const KINDS = { 'Tankobon Hardcover': '単行本', 'Tankobon Softcover': '単行本', Hardcover: '単行本', 'Paperback Shinsho': '新書', 'Paperback Bunko': '文庫', Paperback: 'ペーパーバック', 'JP Oversized': '大型本', Mook: 'ムック', 'Print Magazine': '雑誌' }
const SKIP_DIGITAL = /^(デスクトップ版)?Amazon Music|テレビ番組をスマホで|\[ダウンロード\]|\[Fire TV\]|^Not Applicable$|^Kindle\+|Kindle Unlimited|Audible/

// 古い注文の書名は、UTF-8 を Latin-1（Windows-1252）として読んだ文字化けになっているので、バイトに戻して読み直す
const CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F }
export function fixMojibake(s) {
  if (!/[ÃÂãâäåæçèé][\u0080-ÿŒ-™]/.test(s)) return s
  const b = []
  for (const ch of s) { const c = ch.codePointAt(0); if (c < 256) b.push(c); else if (CP1252[c]) b.push(CP1252[c]); else return s }
  const t = new TextDecoder().decode(new Uint8Array(b))
  return t.includes('�') ? s : t
}
// 書名の後ろの「  by 著者」「[単行本]」「...」を外す（古い注文の形）。著者は au に
export function tidyItem(x) {
  let t = fixMojibake(String(x.t || '')), au = x.au || ''
  const m = /^(.+?)\s{2,}by\s+(.+)$/.exec(t)
  if (m) { t = m[1]; au ||= m[2].trim() }
  t = t.replace(/\s*\[(単行本|大型本|文庫|新書|ペーパーバック|ムック|ハードカバー|コミック|オンデマンド|雑誌)[^\]]*\]\s*/g, ' ').replace(/\s*\.\.\.\s*$/, '').trim()
  return t === x.t && au === (x.au || '') ? x : { ...x, t, au }
}
// files：[{ name, text }]（Order History.csv・Digital Content Orders.csv・Digital Returns.csv。ほかは無視）
export function itemsFromAmazon(files) {
  const by = re => files.find(f => re.test(f.name))
  const out = []
  const returned = new Set((by(/Digital Returns/i) ? parseCsv(by(/Digital Returns/i).text) : []).map(r => r.ASIN))
  const dig = by(/Digital Content Orders/i)
  if (dig) {
    const m = new Map()
    for (const r of parseCsv(dig.text)) {
      if (r['Component Type'] !== 'Price Amount' || r['Order Status'] !== 'SUCCESS' || r['Subscription Order Type'] !== 'Not Applicable') continue
      if (/Amazon\.com Sales|AudibleJP|アマゾンジャパン/.test(r['Seller of Record']) || SKIP_DIGITAL.test(r['Product Name']) || returned.has(r.ASIN)) continue
      const d = jstDay(r['Order Date']), p = Math.round(Number(r.Price) || 0), x = m.get(r.ASIN)
      if (!x) m.set(r.ASIN, { t: r['Product Name'], a: r.ASIN, d, f: 'ebook', s: 'Kindle', p })
      else { if (d < x.d) x.d = d; x.p = Math.max(x.p, p) }
    }
    out.push(...m.values())
  }
  const oh = by(/Order History/i)
  if (oh) {
    const m = new Map()
    for (const r of parseCsv(oh.text)) {
      if (r['Order Status'] === 'Cancelled' || !KINDS[r.Department]) continue
      const d = jstDay(r['Order Date']), x = m.get(r.ASIN)
      if (!x) m.set(r.ASIN, { t: r['Product Name'], a: r.ASIN, i: toIsbn13(r.ASIN), d, f: 'paper', s: 'Amazon', k: KINDS[r.Department], p: Math.round(Number(String(r['Unit Price']).replace(/[^\d.]/g, '')) || 0) })
      else if (d < x.d) x.d = d
    }
    out.push(...m.values())
  }
  return out
}

/* ---------- openBD（著者・表紙・Cコード）。読めなくても止めない ---------- */
// 古い本は著者が「Akerlof,GeorgeA,1940- ほか」の形なので、生年を落として読める形に
export const who = a => /[ぁ-んァ-ン一-龥]{2}/.test(a.replace(/ほか/g, '')) ? a.replace(/／/g, ' ') : a.replace(/,\s*\d{4}-(\d{4})?/g, '').split(/\s+/).filter(Boolean).join('、').replace(/,/g, ' ')
export async function openbdMeta(isbns) {
  const out = new Map()
  for (let i = 0; i < isbns.length; i += 100) {
    const part = isbns.slice(i, i + 100)
    try {
      const r = await fetch(`https://api.openbd.jp/v1/get?isbn=${part.join(',')}`, { signal: AbortSignal.timeout(20000) }).then(r => r.json())
      ;(r || []).forEach((x, j) => {
        if (!x?.summary) return
        const cc = [].concat(x.onix?.DescriptiveDetail?.Subject || []).find(s => s?.SubjectSchemeIdentifier === '78')?.SubjectCode || ''
        out.set(part[j], { author: who(x.summary.author || ''), thumb: x.summary.cover || '', cc })
      })
    } catch (e) { console.warn('openBD', e) }
  }
  return out
}

/* ---------- 本棚に入れる ---------- */
// すでに本棚にある本（ASIN・ISBN・書名が同じ）は入れない
export function planImport(items, books) {
  const have = new Set()
  for (const b of books) {
    if (b.data?.asin) have.add('a:' + b.data.asin)
    const i = toIsbn13(b.data?.isbn); if (i) have.add('i:' + i)
    const t = normTitle(b.title); if (t) have.add('t:' + t + '|' + (b.data?.format || ''))
  }
  const fresh = [], dup = []
  for (const raw of items) {
    const x = tidyItem(raw)
    const keys = [x.a && 'a:' + x.a, x.i && 'i:' + x.i, x.a && toIsbn10(x.a) && 'i:' + toIsbn13(x.a), 't:' + normTitle(x.t) + '|' + (x.f || '')].filter(Boolean)
    const known = keys.some(k => have.has(k)) || keys.some(k => k.startsWith('t:') && have.has(k.replace(/\|.*$/, '|')))
    if (known) { dup.push(x); continue }
    keys.forEach(k => have.add(k)); fresh.push(x)
  }
  return { fresh, dup }
}
export const toRow = (x, status = 'todo', tag = '') => ({
  list: 'book', title: String(x.t || '').trim(), subtitle: x.au || '', category: x.g || guessGenre(x.t, x.cc, x.k), status, priority: 2, done_at: null, note: '',
  data: { isbn: x.i || '', asin: x.a || '', format: x.f || '', store: x.s || '', kind: x.k || '', bought_at: x.d || '', price: x.p ?? null, ...(x.cc ? { cc: x.cc } : {}), ...(x.src ? { src: x.src } : {}), ...(tag ? { imported: tag } : {}) },
})
// items を本棚に入れる。著者のない紙の本は openBD で補う。onStep(済んだ数, 全体)
export async function importItems(items, { status = 'todo', tag = 'import', onStep } = {}) {
  const books = S.ld_list_items.filter(b => b.list === 'book')
  const { fresh, dup } = planImport(items, books)
  const need = [...new Set(fresh.filter(x => x.i && !x.au).map(x => x.i))]
  if (need.length) {
    const meta = await openbdMeta(need)
    for (const x of fresh) { const m = x.i && meta.get(x.i); if (m) { x.au ||= m.author; x.cc ||= m.cc } }
  }
  const rows = fresh.map(x => toRow(x, status, tag))
  let added = 0
  for (let i = 0; i < rows.length; i += 500) {
    const part = rows.slice(i, i + 500)
    if (!(await api.addMany('ld_list_items', part))) break
    added += part.length; onStep?.(added, rows.length)
  }
  return { added, dup: dup.length, failed: rows.length - added }
}
