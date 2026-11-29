/**
 * LifeDashboard：Gmail のカード利用通知から支出を取り込む Google Apps Script
 *
 * 自分の Google アカウントで動きます。メールの本文は送らず、読み取った「日付・金額・店名・カード名」だけを
 * LifeDashboard の受け口（Supabase Edge Function fin-ingest）に送ります。同じメールを何度送っても二重にはなりません。
 *
 * ■ 入れ方
 *  1. https://script.google.com/ →「新しいプロジェクト」→ このファイルの中身を貼って保存
 *  2. 左の「プロジェクトの設定（歯車）」→「スクリプト プロパティ」に次の2つを追加
 *       INGEST_URL   = https://aowozgaddvxfrmxvhdms.supabase.co/functions/v1/fin-ingest
 *       INGEST_TOKEN = LifeDashboard の お金 → 取り込み → Gmail で発行したキー（ldf_ で始まる）
 *  3. 上の関数の選択で dryRun を選んで「実行」。初回は Gmail を読む許可を求められるので許可する
 *     →「実行ログ」に、見つかったメールと読み取った 日付・金額・店名 が出る（この段階では何も送らない）
 *  4. 正しく読めていたら backfill を実行（過去60日分を送る）
 *  5. install を実行すると、30分ごとに run（直近3日分）が自動で動く。止めるときは uninstall
 *
 * ■ カードを足す・直す
 *  下の CARDS に { name, query } を足す。query は Gmail の検索と同じ書き方。
 *  読み取れないメールがあれば dryRun のログに「読めませんでした」と出るので、件名と本文の形（金額などの行）を見て
 *  PATTERNS にラベルを足してください。
 */

// この日より前の利用は送らない（それより前は LifeDashboard に取り込み済み。backfill で二重にしないため）
const SINCE = '2026-11-29'
// 家族カードの利用（「利用者: 家族」）は送らない。家族の分も入れるなら false
const SKIP_FAMILY = true

const CARDS = [
  { name: '三井住友カード', query: 'from:(vpass.ne.jp OR smbc-card.com OR contact.vpass.ne.jp) subject:(ご利用のお知らせ OR 利用通知)' },
  // 速報版は店名がなく、後から届く確定版と二重になるので読まない
  { name: '楽天カード', query: 'from:(rakuten-card.co.jp) subject:(カード利用のお知らせ) -subject:速報版' },
  { name: 'JCB', query: 'from:(jcb.co.jp) subject:(ご利用 OR 利用通知)' },
  { name: 'セゾンカード', query: 'from:(saisoncard.co.jp OR saison.co.jp) subject:(ご利用 OR 利用通知)' },
  { name: 'PayPayカード', query: 'from:(paypay-card.co.jp) subject:(ご利用)' },
  { name: 'イオンカード', query: 'from:(aeon.co.jp) subject:(ご利用)' },
  { name: 'エポスカード', query: 'from:(eposcard.co.jp) subject:(ご利用)' },
  { name: 'dカード', query: 'from:(docomo.ne.jp) subject:(dカード ご利用)' },
]

// ラベル（「利用日：」「ご利用金額】」など）。全角は半角に直してから当てる
const PATTERNS = {
  date: /(?:ご?利用日時?|ご?利用年月日|取引日時?|お取引日)\s*(?:\(日本時間\))?\s*[:：】\]]?\s*(\d{4})[\/年.\-](\d{1,2})[\/月.\-](\d{1,2})/g,
  amount: /(?:ご?利用金額|ご?請求金額|お支払い?金額|お取引金額|金額)\s*(?:\(円\))?\s*[:：】\]]?\s*([-−▲]?)\s*[¥￥]?\s*([\d,]+)\s*(?:円|JPY)?/,
  merchant: /(?:ご?利用先|ご?利用店名?|ご?利用店舗|加盟店名?|ご?利用場所|店舗名|ご?利用内容|お店)\s*[:：】\]]?\s*([^\n]+)/,
  refund: /取消|取り消し|返品|キャンセル|返金/,
}

function props_() {
  const p = PropertiesService.getScriptProperties()
  const url = p.getProperty('INGEST_URL'), token = p.getProperty('INGEST_TOKEN')
  if (!url || !token) throw new Error('スクリプト プロパティに INGEST_URL と INGEST_TOKEN を入れてください')
  return { url: url, token: token }
}
const pad_ = n => String(n).padStart(2, '0')
const ymd_ = d => d.getFullYear() + '-' + pad_(d.getMonth() + 1) + '-' + pad_(d.getDate())

// 本文から明細を読む（1通に複数の明細があれば、利用日のラベルごとに区切る）
function parseMessage_(subject, body, mailDate) {
  const text = String(body || '').normalize('NFKC').replace(/\r/g, '')
  const starts = []
  let m
  PATTERNS.date.lastIndex = 0
  while ((m = PATTERNS.date.exec(text))) starts.push({ i: m.index, date: m[1] + '-' + pad_(m[2]) + '-' + pad_(m[3]) })
  const blocks = starts.length ? starts.map((s, k) => ({ date: s.date, text: text.slice(s.i, k + 1 < starts.length ? starts[k + 1].i : text.length) })) : [{ date: ymd_(mailDate), text: text }]
  const out = []
  for (const b of blocks) {
    if (SKIP_FAMILY && /利用者\s*[:：]\s*家族/.test(b.text)) continue
    // 金額のラベルが利用日より前にある書式もあるので、見つからなければ全文から
    const a = PATTERNS.amount.exec(b.text) || (blocks.length === 1 ? PATTERNS.amount.exec(text) : null)
    if (!a) continue
    let amount = Number(a[2].replace(/,/g, ''))
    if (!amount) continue
    if (a[1] || PATTERNS.refund.test(subject) || PATTERNS.refund.test(b.text.slice(0, 200))) amount = -amount
    const mm = PATTERNS.merchant.exec(b.text) || (blocks.length === 1 ? PATTERNS.merchant.exec(text) : null)
    // 同じ行に次のラベル（金額・利用日など）が続く書式では、その手前で切る
    const merchant = mm ? mm[1].split(/\s*(?:[◇■【]|ご?利用金額|ご?請求金額|金額|ご?利用日|ご?利用取引|支払方法|ご?利用者)/)[0].trim().slice(0, 100) : ''
    out.push({ date: b.date, amount: amount, merchant: merchant })
  }
  return out
}

// Amazon の Kindle 注文メール（digital-no-reply@amazon.co.jp）。店名は「Kindle：書名」で送り、
// LifeDashboard の自動分類ルール（「Kindle：」→ 項目 Kindle）で毎日の支出の Kindle 列に入る
const KINDLE_QUERY = 'from:digital-no-reply@amazon.co.jp subject:ご注文'
function parseKindle_(subject, body) {
  const text = String(body || '').normalize('NFKC')
  const d = text.match(/注文日\s*[:：]\s*(\d{4})年(\d{1,2})月(\d{1,2})日/)
  const a = text.match(/総計\s*[:：]\s*[¥￥]?\s*([\d,]+)/)
  if (!d || !a) return null
  const title = String(subject || '').normalize('NFKC').replace(/^.*?ご注文\s*[:：]\s*/, '').trim().slice(0, 80)
  return { date: d[1] + '-' + pad_(d[2]) + '-' + pad_(d[3]), amount: Number(a[1].replace(/,/g, '')), merchant: 'Kindle：' + title }
}

function collect_(days) {
  const items = [], misses = []
  for (const card of CARDS) {
    const threads = GmailApp.search(card.query + ' newer_than:' + days + 'd', 0, 200)
    for (const th of threads) for (const msg of th.getMessages()) {
      if ((Date.now() - msg.getDate().getTime()) / 864e5 > days + 1) continue
      const found = parseMessage_(msg.getSubject(), msg.getPlainBody(), msg.getDate())
      if (!found.length) { if (!SKIP_FAMILY || !/家族会員ご利用分\)$/.test(msg.getSubject())) misses.push(card.name + '｜' + msg.getSubject() + '｜' + ymd_(msg.getDate())); continue }
      found.forEach((x, i) => { if (x.date >= SINCE) items.push({ date: x.date, amount: x.amount, merchant: x.merchant, account: card.name, external_id: 'gmail:' + msg.getId() + ':' + i }) })
    }
  }
  for (let start = 0; start < 1000; start += 100) {
    const threads = GmailApp.search(KINDLE_QUERY + ' newer_than:' + days + 'd', start, 100)
    for (const th of threads) for (const msg of th.getMessages()) {
      const x = parseKindle_(msg.getSubject(), msg.getPlainBody())
      if (!x) { misses.push('Kindle｜' + msg.getSubject() + '｜' + ymd_(msg.getDate())); continue }
      if (x.date >= SINCE && x.amount) items.push({ date: x.date, amount: x.amount, merchant: x.merchant, account: 'Amazon（Kindle）', external_id: 'gmail:' + msg.getId() + ':0' })
    }
    if (threads.length < 100) break
  }
  return { items: items, misses: misses }
}

function send_(items) {
  const p = props_()
  let saved = 0, dup = 0
  for (let i = 0; i < items.length; i += 200) {
    const res = UrlFetchApp.fetch(p.url, { method: 'post', contentType: 'application/json', headers: { 'x-ingest-token': p.token }, payload: JSON.stringify({ items: items.slice(i, i + 200) }), muteHttpExceptions: true })
    const code = res.getResponseCode(), body = res.getContentText()
    if (code !== 200) throw new Error('送信に失敗しました（' + code + '）: ' + body)
    const j = JSON.parse(body); saved += j.saved || 0; dup += j.duplicates || 0
  }
  return { saved: saved, duplicates: dup }
}

/** 送らずに、読み取れるかだけを確かめる（過去30日） */
function dryRun() {
  const r = collect_(30)
  r.items.forEach(x => console.log([x.date, x.amount + '円', x.merchant, x.account].join('　')))
  r.misses.forEach(x => console.log('読めませんでした：' + x))
  console.log('読み取り ' + r.items.length + '件・読めなかったメール ' + r.misses.length + '通（何も送っていません）')
}
/** 直近3日分を送る（タイマーから呼ばれる） */
function run() {
  const r = collect_(3)
  if (!r.items.length) return
  const s = send_(r.items)
  console.log('送信 ' + r.items.length + '件（新規 ' + s.saved + '・取り込み済み ' + s.duplicates + '）')
}
/** 過去60日分をまとめて送る（最初に1回） */
function backfill() {
  const r = collect_(60)
  const s = send_(r.items)
  console.log('送信 ' + r.items.length + '件（新規 ' + s.saved + '・取り込み済み ' + s.duplicates + '）・読めなかったメール ' + r.misses.length + '通')
}
/** 30分ごとに run を動かす */
function install() {
  uninstall()
  ScriptApp.newTrigger('run').timeBased().everyMinutes(30).create()
  console.log('30分ごとに動くようにしました')
}
function uninstall() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'run').forEach(t => ScriptApp.deleteTrigger(t))
}

/** パーサーの自己テスト（架空のメール本文） */
function testParser() {
  const samples = [
    ['ご利用のお知らせ【三井住友カード】', '◇利用日：2026/11/27 12:34\n◇利用先：ＡＭＡＺＯＮ．ＣＯ．ＪＰ\n◇利用取引：買物\n◇利用金額：1,234円'],
    ['カード利用のお知らせ(本人ご利用分)', '■利用日: 2026/11/27\n■利用先: ｾﾌﾞﾝｲﾚﾌﾞﾝ\n■利用者: 本人\n■支払方法: 1回\n■利用金額: 540 円'],
    ['JCBカード／ショッピングご利用のお知らせ', '【ご利用日時(日本時間)】 2026/11/27 08:15\n【ご利用金額】 3,300円\n【ご利用先】 ＪＲ東日本'],
  ]
  samples.forEach(s => console.log(JSON.stringify(parseMessage_(s[0], s[1], new Date()))))
  console.log(JSON.stringify(parseMessage_('カード利用のお知らせ(本人・家族会員ご利用分)', '■利用日: 2026/11/27\n■利用先: 家族の店\n■利用者: 家族\n■利用金額: 900 円\n\n■利用日: 2026/11/27\n■利用先: 本人の店\n■利用者: 本人\n■利用金額: 1,200 円', new Date())))
  console.log(JSON.stringify(parseKindle_('Amazon.co.jpでのご注文: 架空の本', '注文日: 2026年11月30日(月曜日)\n商品の小計: ￥ 499\n*総計: ￥ 494')))
}
