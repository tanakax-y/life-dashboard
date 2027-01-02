// デモモード用のサンプルデータ（架空の人物・家族）。ログインせずに全画面を試せる
import { uuid, dayKey, addDays, rng, startOfDay } from './lib.js'
import { defaultPlan } from './sim.js'
import { defaultCategoryRows, DEFAULT_ITEMS, genPlan } from './fin.js'
import { CHECKS, scoreCheck } from './career.js'

export function buildDemo() { const base = buildBase(); return { ...base, ...demoLearn(base), ld_career_items: demoCareer(base), ...buildPhoneDemo(), ...demoNetwork() } }

// 人脈（架空の人）。近さ・分野・最後の連絡がばらけるように作る
export function demoNetwork() {
  const R = rng(31), now = new Date(), Y = now.getFullYear()
  const day = n => dayKey(addDays(now, -n))
  // [名前, 分野, 近さ, 最後の連絡（日前。null は不明）, 所属, 年代, 住んでいる所, 会ったあと, 役割, これから, 知り合った年]
  const P = [
    ['パートナー', 'family', 1, 0, '', 'peer', 'near', 'plus', ['confide', 'help'], 'keep', Y - 14],
    ['母', 'family', 2, 40, '', 'older2', 'far', 'plus', ['confide'], 'keep', null],
    ['父', 'family', 2, 75, '', 'older2', 'far', 'flat', [], 'grow', null],
    ['姉', 'family', 2, 120, '', 'older', 'region', 'plus', ['help'], 'keep', null],
    ['いとこの健太', 'family', 4, 900, '', 'peer', 'far', 'plus', [], 'ease', null],
    ['高橋さん（高校の親友）', 'school', 1, 20, '地元の市役所', 'peer', 'far', 'plus', ['confide', 'fun'], 'keep', Y - 26],
    ['中村さん（大学のゼミ）', 'school', 2, 200, '外資コンサル', 'peer', 'near', 'plus', ['advice', 'info'], 'grow', Y - 22],
    ['小林さん（部活）', 'school', 3, 400, '', 'peer', 'region', 'plus', ['fun'], 'keep', Y - 25],
    ['加藤さん（大学の寮）', 'school', 4, 1500, '', 'peer', 'abroad', 'plus', ['info'], 'revive', Y - 23],
    ['吉田さん（中学）', 'school', 5, 2400, '', 'peer', 'far', 'flat', [], 'ease', Y - 29],
    ['山本さん', 'friend', 2, 25, '', 'peer', 'near', 'plus', ['confide', 'fun'], 'keep', Y - 12],
    ['松本さん', 'friend', 3, 150, '', 'younger', 'near', 'plus', ['fun'], 'keep', Y - 6],
    ['井上部長', 'work', 2, 3, '本社 経営企画部', 'older', 'near', 'flat', ['sponsor', 'advice'], 'keep', Y - 5],
    ['木村さん', 'work', 3, 2, '本社 経営企画部', 'peer', 'near', 'plus', ['peer'], 'keep', Y - 4],
    ['林さん', 'work', 3, 6, '本社 財務部', 'younger', 'near', 'plus', ['mentee'], 'grow', Y - 3],
    ['清水さん', 'work', 3, 10, '本社 経理部', 'peer', 'near', 'minus', [], 'ease', Y - 8],
    ['山崎さん', 'work', 4, 30, '大阪支社', 'older', 'region', 'flat', ['info'], 'keep', Y - 10],
    ['森さん', 'work', 4, 14, '本社 人事部', 'peer', 'near', 'flat', [], 'keep', Y - 2],
    ['池田さん', 'work', 4, 60, '本社 IT 部', 'younger2', 'near', 'plus', ['info'], 'grow', Y - 1],
    ['橋本さん', 'work', 4, 45, '本社 営業部', 'peer', 'near', 'flat', [], 'keep', Y - 7],
    ['阿部さん', 'work', 4, 90, '名古屋支社', 'older', 'region', 'flat', [], 'keep', Y - 9],
    ['石川さん', 'work', 5, 120, '本社 法務部', 'peer', 'near', 'flat', [], 'keep', Y - 3],
    ['前田さん（前職の上司）', 'exwork', 2, 380, '〇〇銀行', 'older2', 'near', 'plus', ['mentor', 'advice'], 'grow', Y - 18],
    ['藤田さん（前職の同期）', 'exwork', 3, 160, 'スタートアップ CFO', 'peer', 'near', 'plus', ['info', 'connector'], 'keep', Y - 18],
    ['岡田さん（前職）', 'exwork', 4, 1300, '〇〇銀行', 'older', 'region', 'plus', [], 'revive', Y - 17],
    ['後藤さん（前職）', 'exwork', 5, null, '', 'peer', '', '', [], 'keep', Y - 16],
    ['長谷川さん', 'biz', 3, 50, '監査法人', 'older', 'near', 'plus', ['expert', 'info'], 'keep', Y - 6],
    ['村上さん', 'biz', 4, 210, '地方銀行', 'older', 'far', 'flat', [], 'keep', Y - 4],
    ['近藤さん', 'biz', 4, 500, 'M&A 仲介', 'peer', 'near', 'flat', ['connector'], 'grow', Y - 5],
    ['石井さん', 'learn', 3, 35, '中小企業診断士の勉強会', 'younger', 'near', 'plus', ['peer', 'info'], 'grow', Y - 1],
    ['斎藤さん', 'learn', 4, 70, 'AI 勉強会', 'younger2', 'near', 'plus', ['info'], 'grow', Y],
    ['坂本さん', 'local', 3, 20, '長女の保育園', 'peer', 'near', 'plus', ['help'], 'keep', Y - 3],
    ['遠藤さん', 'local', 4, 100, '自治会', 'older2', 'near', 'flat', ['help'], 'keep', Y - 6],
    ['青木さん', 'hobby', 3, 260, 'フットサル', 'younger', 'near', 'plus', ['fun'], 'revive', Y - 9],
    ['藤井さん', 'hobby', 4, 1200, '旅の仲間', 'peer', 'abroad', 'plus', ['fun', 'info'], 'revive', Y - 15],
    ['西村先生', 'pro', 4, 150, 'かかりつけ医', 'older', 'near', 'flat', ['expert'], 'keep', Y - 8],
    ['福田さん', 'pro', 5, 330, '税理士', 'older2', 'region', 'flat', ['expert'], 'keep', Y - 4],
  ]
  const contacts = [], touches = []
  P.forEach(([name, domain, layer, ago, org, age_band, area, energy, roles, intent, met], i) => {
    const id = uuid()
    // 最後の連絡が新しい人は、やりとりの記録から決まるようにし、古い人は「覚えている最後の日」だけを入れる
    const useTouches = ago != null && ago < 400
    contacts.push({ id, name, domain, layer, org, field: '', how_met: '', met_year: met, age_band, area, energy, roles, intent, cadence_days: null,
      last_contact: ago == null || useTouches ? null : day(ago), ended: false, tags: [], note: '', data: {}, position: i + 1, created_at: day(400), updated_at: day(ago ?? 400) })
    if (useTouches) {
      const gap = [0, 12, 28, 80, 200, 400][layer]
      let d = ago
      while (d < 730) {
        touches.push({ id: uuid(), contact_id: id, date: day(d), kind: ['meet', 'call', 'message', 'event'][Math.floor(R() * 4)], note: '', created_at: day(d) })
        d += Math.round(gap * (0.6 + R() * 0.9)) + 1
      }
    }
  })
  return { ld_contacts: contacts, ld_contact_touches: touches }
}
function buildBase() {
  const R = rng(7)
  const now = new Date(), Y = now.getFullYear()
  const id = () => uuid()
  const profile = {
    display_name: 'デモ', birthday: `${Y - 41}-06-15`, life_expectancy: 90, retire_age: 65,
    vision: '家族が笑って過ごせる毎日をつくりながら、学び続け、誰かの役に立つ仕事を60代まで楽しむ',
    mission: '自分の経験と知恵で、関わる人の挑戦を後押しする', annual_theme: '整える、そして挑む',
    core_values: ['家族', '誠実', '好奇心', '健康', '貢献'],
    settings: { bookGoal: 24,
      wcm: { will: '事業を立て直す・新しく立ち上げる仕事。地方の会社の挑戦を手伝いたい', can: '財務分析・事業計画・PMI。数字で状況を整理し、チームを動かす', must: 'AI 時代の業務改革、事業承継が進まない地方企業の経営', core: '財務と現場の両方がわかる立場で、AI を使って地方企業の立て直しを手伝う' },
      reflect: { proud: '買収した会社の統合（PMI）を、誰も辞めずにやり切ったこと', flow: '散らかった数字を整理して、次の打ち手が見えた瞬間', asked: '「この計画、数字で見てもらえる？」とよく頼まれる' } },
  }
  const P = {
    partner: { id: id(), name: 'パートナー', relation: 'partner', birthday: `${Y - 39}-02-03`, color: '#e87ba4', position: 1, data: {} },
    c1: { id: id(), name: '長女', relation: 'child', birthday: `${Y - 6}-05-10`, color: '#eb6834', position: 2, data: {} },
    c2: { id: id(), name: '長男', relation: 'child', birthday: `${Y - 3}-01-20`, color: '#1baf7a', position: 3, data: {} },
    f: { id: id(), name: '父', relation: 'parent', birthday: `${Y - 72}-09-01`, color: '#52514e', position: 4, data: { visits_per_year: 3 } },
    m: { id: id(), name: '母', relation: 'parent', birthday: `${Y - 69}-12-12`, color: '#6250d6', position: 5, data: { visits_per_year: 3 } },
  }
  const ago = y => Y - 41 + y
  const ev = (date, title, category, score, extra = {}) => ({ id: id(), date, title, category, score, cost: null, note: '', prep: [], person_id: null, ...extra })
  const events = [
    ev(`${ago(6)}-04-01`, '小学校入学。サッカーを始める', 'life', 2),
    ev(`${ago(12)}-03-20`, '県大会で準優勝', 'life', 4),
    ev(`${ago(15)}-04-01`, '高校入学', 'learning', 1),
    ev(`${ago(17)}-09-01`, '部活で挫折・退部', 'life', -3),
    ev(`${ago(18)}-04-01`, '大学入学・一人暮らし開始', 'learning', 3),
    ev(`${ago(20)}-08-01`, '初めての海外（バックパック）', 'travel', 4),
    ev(`${ago(22)}-04-01`, '新卒で入社', 'career', 2),
    ev(`${ago(25)}-10-01`, '大きな失注。仕事の進め方を見直す', 'career', -2),
    ev(`${ago(28)}-06-01`, '結婚', 'family', 5),
    ev(`${ago(30)}-04-01`, '転職（コンサルティング会社へ）', 'career', 3),
    ev(`${ago(32)}-11-01`, '激務で体調を崩す', 'health', -4),
    ev(`${ago(34)}-02-01`, '住宅購入', 'home', 2),
    ev(`${Y - 6}-05-10`, '長女誕生', 'family', 5, { person_id: P.c1.id }),
    ev(`${ago(37)}-04-01`, 'マネージャーに昇格', 'career', 3),
    ev(`${Y - 3}-01-20`, '長男誕生', 'family', 5, { person_id: P.c2.id }),
    ev(`${Y - 1}-07-01`, 'AI の勉強を本格的に開始', 'learning', 3),
    // 未来
    ev(`${Y + 1}-08-10`, '家族でハワイ旅行', 'travel', null, { cost: 120, prep: [{ text: 'パスポート更新（子ども2人）', done: false }, { text: '航空券を半年前に予約', done: false }, { text: '旅行用の積立 月10万', done: true }] }),
    ev(`${Y + 2}-03-31`, 'AI 関連の資格・実績で社内異動を実現', 'career', null, { prep: [{ text: '資格の勉強（週5h）', done: false }, { text: '社内プロジェクトに手を挙げる', done: false }] }),
    ev(`${Y + 3}-04-01`, '車の買い替え', 'money', null, { cost: 300 }),
    ev(`${Y + 9}-06-01`, '自宅の外壁・水回りリフォーム', 'home', null, { cost: 400 }),
    ev(`${ago(50)}-06-15`, '50歳で独立・起業を検討', 'career', null, { prep: [{ text: '人脈づくり', done: false }, { text: '生活費2年分の現預金', done: false }] }),
    ev(`${ago(60)}-10-01`, '夫婦で世界一周', 'travel', null, { cost: 600 }),
  ]
  const career = [
    { id: id(), kind: 'edu', start_date: `${ago(15)}-04-01`, end_date: `${ago(18)}-03-31`, org: '県立高校', role: '普通科', summary: 'サッカー部（2年で退部）。数学が得意', achievements: '', learnings: '', skills: [], satisfaction: null },
    { id: id(), kind: 'edu', start_date: `${ago(18)}-04-01`, end_date: `${ago(22)}-03-31`, org: '私立大学', role: '経済学部 経営学科', summary: 'ゼミで中小企業の事業承継を研究', achievements: '学園祭の実行委員長／簿記3級', learnings: '', skills: ['会計の基礎'], satisfaction: null },
    { id: id(), start_date: `${ago(22)}-04-01`, end_date: `${ago(26)}-09-30`, org: '大手メーカー', role: '法人営業部', summary: '法人営業として大手顧客を担当。', achievements: '担当エリア売上 前年比120%を3年連続', learnings: '顧客の課題から逆算する。数字で語る。', skills: ['法人営業', '交渉'], satisfaction: 1 },
    { id: id(), start_date: `${ago(26)}-10-01`, end_date: `${ago(30)}-03-31`, org: '大手メーカー', role: '経営企画部（新規事業）', summary: '社内公募で異動。新規事業の企画と事業計画づくり。', achievements: '新規事業の立ち上げ（社内表彰）', learnings: '小さく試して、数字で判断する。', skills: ['事業企画'], satisfaction: 2 },
    { id: id(), start_date: `${ago(30)}-04-01`, end_date: `${ago(37)}-03-31`, org: 'コンサルティング会社', role: 'コンサルタント', summary: '業務改革・M&A後の統合（PMI）プロジェクト。', achievements: 'PMI プロジェクトを5件リード／財務デューデリジェンスの支援', learnings: '構造化して考える。最悪のシナリオから備える。', skills: ['財務分析', 'PMI', 'プロジェクト管理', '資料作成'], satisfaction: 2 },
    { id: id(), start_date: `${ago(37)}-04-01`, end_date: null, org: '事業会社（現職）', role: '経営企画マネージャー', summary: '中期経営計画・新規事業投資の評価。', achievements: '中計の策定／新規事業3件の投資判断', learnings: 'チームで成果を出す。任せる勇気。', skills: ['経営企画', 'マネジメント', 'AI活用'], satisfaction: 2 },
  ]
  const skills = [
    ['財務分析', '専門', 4, 5], ['事業企画', '専門', 4, 5], ['プロジェクト管理', '専門', 4, 4], ['マネジメント', 'ヒューマン', 3, 4],
    ['英語', '語学', 2, 4], ['AI・データ活用', 'テクノロジー', 2, 4], ['プログラミング', 'テクノロジー', 1, 3], ['プレゼン', 'ヒューマン', 4, 4],
  ].map(([name, category, level, target_level], i) => ({ id: id(), name, category, level, target_level, note: '', position: i }))
  const li = (list, title, extra = {}) => ({ id: id(), list, title, subtitle: '', category: '', status: 'todo', priority: 2, target_date: null, done_at: null, rating: null, note: '', url: '', data: {}, position: R() * 1000, ...extra })
  const lists = [
    li('bucket', 'オーロラを見る', { category: '旅・体験', target_date: `${Y + 4}-12-31` }),
    li('bucket', '子どもとフルマラソンを走る（子が20歳のとき）', { category: '家族', target_date: `${Y + 14}-12-31` }),
    li('bucket', '本を1冊書く', { category: '仕事', target_date: `${Y + 8}-12-31`, priority: 1 }),
    li('bucket', '英語で仕事ができるようになる', { category: '学び', target_date: `${Y + 2}-12-31`, priority: 1, status: 'doing' }),
    li('bucket', '富士山に登る', { category: '旅・体験', status: 'done', done_at: `${Y - 2}-08-05` }),
    li('bucket', '両親を温泉旅行に連れていく', { category: '家族', target_date: `${Y}-03-31`, priority: 1 }),
    li('bucket', '自分の会社をつくる', { category: '仕事', target_date: `${ago(52)}-12-31` }),
    li('bucket', 'ピアノを1曲弾けるようになる', { category: '趣味' }),
    li('bucket', '47都道府県を家族で巡る', { category: '旅・体験', status: 'doing', data: { progress: 19 } }),
    li('bucket', '週末に子どもと料理をする習慣', { category: '家族', status: 'done', done_at: `${Y}-05-01` }),
    li('book', '7つの習慣', { subtitle: 'スティーブン・R・コヴィー', category: '自己啓発', status: 'done', done_at: `${Y}-02-11`, rating: 5, note: '第2領域（緊急ではないが重要）に時間を使う' }),
    li('book', 'DIE WITH ZERO', { subtitle: 'ビル・パーキンス', category: 'お金', status: 'done', done_at: `${Y}-04-20`, rating: 4, note: '経験に投資するタイミング。お金は使ってこそ' }),
    li('book', 'LIFE SHIFT', { subtitle: 'リンダ・グラットン', category: 'キャリア', status: 'done', done_at: `${Y}-06-08`, rating: 4 }),
    li('book', 'イシューからはじめよ', { subtitle: '安宅和人', category: '仕事', status: 'done', done_at: `${Y}-09-02`, rating: 5 }),
    li('book', 'サピエンス全史', { subtitle: 'ユヴァル・ノア・ハラリ', category: '教養', status: 'doing' }),
    li('book', 'エッセンシャル思考', { subtitle: 'グレッグ・マキューン', category: '仕事', priority: 1 }),
    li('book', '夜と霧', { subtitle: 'V・E・フランクル', category: '教養' }),
    li('book', 'ファクトフルネス', { subtitle: 'ハンス・ロスリング', category: '教養' }),
    li('book', '論語と算盤', { subtitle: '渋沢栄一', category: '教養', priority: 1 }),
  ]
  const quotes = [
    { id: id(), kind: 'principle', text: '迷ったら、10年後の自分が誇れるほうを選ぶ', author: '', source: '', category: '生き方', pinned: true, note: '' },
    { id: id(), kind: 'principle', text: '家族との約束は、仕事の約束と同じ重さで守る', author: '', source: '', category: '家族', pinned: true, note: '' },
    { id: id(), kind: 'principle', text: '最悪のシナリオを先に考え、備えたら、あとは楽観的に動く', author: '', source: '', category: 'お金', pinned: false, note: 'コンサル時代の教訓' },
    { id: id(), kind: 'principle', text: '睡眠を削って得た成果は長続きしない', author: '', source: '', category: '健康', pinned: false, note: '32歳で体調を崩した経験から' },
    { id: id(), kind: 'principle', text: '朝の1時間は自分のために使う', author: '', source: '', category: '習慣', pinned: false, note: '' },
    { id: id(), kind: 'principle', text: '任せたら、口を出さずに待つ', author: '', source: '', category: '仕事', pinned: false, note: '' },
    { id: id(), kind: 'quote', text: '終わりを思い描くことから始める', author: 'スティーブン・R・コヴィー', source: '『7つの習慣』', category: '夢・目標', pinned: false, note: '' },
  ]
  const risks = [
    { title: '本人が病気・ケガで長期間働けなくなる', category: 'health', likelihood: 2, impact: 5, status: 'mitigating', mitigation: '就業不能保険を検討中。健康診断の再検査は必ず受ける', indicator: '睡眠6h未満が2週間続く／健康診断の判定' },
    { title: '親の介護が必要になる', category: 'family', likelihood: 3, impact: 4, status: 'open', mitigation: 'きょうだいと役割分担を話す。地域包括支援センターを調べておく', indicator: '親の通院回数・ひとりでの外出頻度' },
    { title: 'AI の進化で今のスキルの価値が下がる', category: 'career', likelihood: 4, impact: 3, status: 'mitigating', mitigation: '毎日AIの勉強。社内のAIプロジェクトに参加', indicator: '社内の業務自動化の進み具合' },
    { title: '大地震（首都直下）', category: 'disaster', likelihood: 3, impact: 4, status: 'mitigating', mitigation: '地震保険・備蓄3日分・家族の集合場所を決める', indicator: '' },
    { title: '住宅ローン金利の上昇', category: 'money', likelihood: 3, impact: 3, status: 'open', mitigation: '繰上げ返済の資金を確保。固定への借り換えを試算', indicator: '長期金利・変動金利の基準金利' },
    { title: '燃え尽き（バーンアウト）', category: 'health', likelihood: 3, impact: 4, status: 'open', mitigation: '週1日は完全オフ。仕事を任せる', indicator: '仕事が週55時間超／習慣の達成率の低下' },
  ].map(r => ({ id: id(), note: '', review_date: null, ...r }))
  const goals = [
    { title: '家族が健康で、毎年1回は家族旅行に行ける暮らし', area: 'family', horizon: 'life', progress: 40, why: 'いちばん大事にしたいことだから' },
    { title: '50代で、好きな仕事を自分の裁量でできる状態に', area: 'work', horizon: '10y', progress: 20, why: '人生の後半は自分で舵を取りたい' },
    { title: '金融資産 5,000万円', area: 'money', horizon: '10y', progress: 32, why: '選択肢を持つため', next_action: '新NISAの積立を満額に' },
    { title: '英語で会議を回せるようになる', area: 'growth', horizon: '3y', progress: 30, next_action: '朝のオーバーラッピングを毎日' },
    { title: '体重を68kgに・フルマラソン完走', area: 'health', horizon: '1y', progress: 55, next_action: '週3回のウォーキングを継続' },
    { title: '本を24冊読む', area: 'growth', horizon: '1y', progress: 50 },
    { title: '子どもと過ごす時間を週14時間以上', area: 'family', horizon: 'q', progress: 70 },
  ].map((g, i) => ({ id: id(), target_date: null, status: 'active', why: '', next_action: '', position: i, ...g }))
  const wheel = [
    { id: id(), day: dayKey(addDays(now, -300)), scores: { health: -2, work: 1, money: 0, family: 2, people: 0, growth: 0, fun: -2, purpose: 0 }, note: '' },
    { id: id(), day: dayKey(addDays(now, -160)), scores: { health: 0, work: 1, money: 1, family: 3, people: 0, growth: 1, fun: -2, purpose: 1 }, note: '' },
    { id: id(), day: dayKey(addDays(now, -20)), scores: { health: 1, work: 2, money: 1, family: 3, people: -2, growth: 2, fun: -3, purpose: 2 }, note: '友人と会う時間が減っている' },
  ]
  const acc = (name, kind, i) => ({ id: id(), name, kind, position: i, archived: false })
  const accounts = [acc('普通預金', 'cash', 1), acc('定期預金', 'cash', 2), acc('新NISA（つみたて・成長）', 'invest', 3), acc('特定口座（株式）', 'invest', 4), acc('iDeCo', 'pension', 5), acc('自宅（時価の目安）', 'realestate', 6), acc('住宅ローン', 'loan', 7)]
  const base = [420, 300, 380, 260, 180, 4200, 2900], drift = [4, 0, 12, 6, 3, -5, -9]
  const balances = []
  for (let m = 11; m >= 0; m--) {
    const d = new Date(Y, now.getMonth() - m, 1); const k = dayKey(d)
    accounts.forEach((a, i) => { const t = 11 - m; const noise = a.kind === 'invest' ? (R() - 0.45) * 30 : (R() - 0.5) * 8; balances.push({ id: id(), account_id: a.id, as_of: k, amount: Math.round(base[i] + drift[i] * t + noise) }) })
  }
  const people = Object.values(P)
  const plan = defaultPlan(profile, people)
  plan.sample = false
  plan.education.courses[P.c1.id] = 'public_priv_univ'
  // デモの世帯：本人の手取り720万・パートナー240万、年金は夫婦で年300万の想定
  plan.incomes[0].amount = 720; plan.incomes[1].amount = 240; plan.incomes[2].amount = 300
  plan.expenses[0].amount = 300; plan.oneoffs[0].amount = 1800
  plan.returnMean = 4
  // 収入と税のデモ：月の額面・賞与・控除（架空）
  plan.salary = { periods: [{ from: `${Y}-01`, monthly: 52 }, { from: `${Y}-07`, monthly: 54 }], bonuses: [{ month: 6, amount: 120 }, { month: 12, amount: 130 }], bonusYear: Y, growth: 1.5, extra: 0,
    history: [{ year: Y - 1, pay: 8700000, social: 1250000, withheld: 312000 }] }
  plan.pension = { joinYm: `${Y - 19}-04`, basicMonths: 468, partner: { basic: 80, kosei: 25 }, kakyuOn: true }
  plan.retirement = { table: [{ age: 45, total: 900, annuity: 400 }, { age: 55, total: 1700, annuity: 750 }, { age: 60, total: 2100, annuity: 950 }], growLump: 50, growAnnuity: 30, extraLump: 0, age: 60, joinYm: `${Y - 19}-04`, dcJoinYm: `${Y - 10}-04`, rate: 1.5 }
  plan.policies = [{ id: id(), name: '個人年金保険（デモ）', kind: 'annuity', currency: 'JPY', premium: 15000, mode: 'month', startYm: `${Y - 8}-04`, payUntil: 60, ded: 'pensionNew', annStart: 60, annYears: 10, annAmount: 600000 },
    { id: id(), name: '米ドル建て終身（デモ）', kind: 'variable', currency: 'USD', premium: 120, mode: 'month', startYm: `${Y - 5}-07`, payUntil: 65, ded: 'generalNew', lumpAge: 70, lumpAmount: 95000 }]
  plan.tax = { rates: {}, lifeIns: { generalNew: 96000, pensionNew: 120000, medical: 36000 }, quake: 18000, medical: 0, spouseIncome: 260, furusatoDefault: 10, housingCap: 21 }

  // 旅の記録（架空）
  const fam = [P.partner.id, P.c1.id, P.c2.id]
  const pl = (name, country, lat, lng, pref = null) => ({ name, country, pref, lat, lng })
  const trip = (status, title, start, end, places, extra = {}) => ({ id: id(), status, title, start_date: start, end_date: end, date_precision: 'day', places, people_ids: [], companions: '', kind: 'family', rating: null, impression: '', note: '', cost: null, photo_url: '', ...extra })
  const trips = [
    trip('done', 'ヨーロッパ周遊（パリ・ローマ）', `${ago(26)}-09-12`, `${ago(26)}-09-20`, [pl('パリ', 'FR', 48.8566, 2.3522), pl('ローマ', 'IT', 41.9028, 12.4964)], { kind: 'friends', companions: '大学の友人2人', rating: 5, impression: 'ルーブルで一日中歩き回った。ローマのトレビの泉でまた来ると誓った。', note: '次は美術館の予約を先に取る' }),
    trip('done', '新婚旅行 ハワイ', `${ago(31)}-06-10`, `${ago(31)}-06-16`, [pl('ホノルル', 'US', 21.3069, -157.8583)], { kind: 'partner', people_ids: [P.partner.id], rating: 5, impression: 'ダイヤモンドヘッドの朝日。ふたりで将来の話をたくさんした。', cost: 70 }),
    trip('done', '台北 弾丸旅行', `${Y - 5}-03-18`, `${Y - 5}-03-20`, [pl('台北', 'TW', 25.033, 121.5654)], { kind: 'partner', people_ids: [P.partner.id], rating: 4, impression: '夜市の小籠包。近いのに異国感がすごい。' }),
    trip('done', '京都 紅葉めぐり', `${Y - 3}-11-22`, `${Y - 3}-11-24`, [pl('京都市', 'JP', 35.0116, 135.7681, '26')], { people_ids: fam, rating: 4, impression: '東福寺の紅葉。長女がお寺にハマった。', note: '朝7時台に行くと空いている' }),
    trip('done', '北海道 夏旅', `${Y - 2}-08-05`, `${Y - 2}-08-09`, [pl('札幌市', 'JP', 43.0618, 141.3545, '01'), pl('富良野市', 'JP', 43.342, 142.3832, '01')], { people_ids: fam, rating: 5, impression: 'ラベンダー畑と、牧場のソフトクリーム。家族の写真がいちばん多い旅。', cost: 45 }),
    trip('done', '箱根 温泉', `${Y - 1}-01-03`, `${Y - 1}-01-04`, [pl('箱根町', 'JP', 35.2324, 139.1069, '14')], { people_ids: [...fam, P.f.id, P.m.id], kind: 'family', rating: 4, impression: '両親と3世代で。父が孫と将棋をしていた。' }),
    trip('done', '沖縄 那覇・石垣島', `${Y - 1}-07-24`, `${Y - 1}-07-28`, [pl('那覇市', 'JP', 26.2124, 127.6809, '47'), pl('石垣島', 'JP', 24.471, 124.2385, '47')], { people_ids: fam, rating: 5, impression: '長男が初めてシュノーケル。海の色が忘れられない。', note: '日焼け止めは多めに' }),
    trip('done', '大阪 出張', `${Y - 1}-10-15`, `${Y - 1}-10-16`, [pl('大阪市', 'JP', 34.6937, 135.5023, '27')], { kind: 'work', rating: 3 }),
    trip('plan', '家族でシンガポール', `${Y + 1}-03-25`, `${Y + 1}-03-30`, [pl('シンガポール', 'SG', 1.3521, 103.8198)], { people_ids: fam, cost: 80, impression: 'マーライオンとナイトサファリ。子どもたちの初めての海外。' }),
    trip('wish', 'アイスランドでオーロラ', null, null, [pl('レイキャビク', 'IS', 64.1466, -21.9426)], { kind: 'partner', impression: '50歳の記念に。' }),
    trip('wish', '屋久島 縄文杉', null, null, [pl('屋久島', 'JP', 30.3581, 130.5281, '46')], { kind: 'family', impression: '子どもが中学生になったら一緒に歩きたい。' }),
  ]

  const out = {
    profile, ld_people: people, ld_trips: trips, ld_events: events, ld_career: career, ld_skills: skills, ld_list_items: lists, ld_quotes: quotes,
    satScale: 5, // 満足度は −5〜+5（store.js の Local.db が、前の 1〜10 のデモと見分ける）
    ld_risks: risks, ld_goals: goals, ld_wheel: wheel, ld_accounts: accounts, ld_balances: balances,
    ld_cf_plans: [{ id: id(), name: '基本プラン', params: plan, is_default: true }],
    lifelog: demoLifelog(R), health: demoHealth(R), tokens: [],
    ld_world_events: demoWorld(), worldTokens: [],
    ld_insurance_policies: demoPolicies(risks),
    ld_subscriptions: [
      { id: id(), name: '携帯電話（家族2回線）', category: 'phone', amount: 6400, cycle: 'month', status: 'active', account: 'カードA', match: '携帯電話', source: 'manual', position: 1 },
      { id: id(), name: '新聞（電子版）', category: 'learn', amount: 4277, cycle: 'month', status: 'active', account: 'カードB', match: '新聞', source: 'manual', note: '家族で読む', position: 2 },
      { id: id(), name: 'ソフトのライセンス', category: 'software', amount: 16800, cycle: 'year', status: 'active', account: 'カードA', match: 'ライセンス', next_date: '2027-01-20', source: 'manual', position: 3 },
      { id: id(), name: '音楽配信', category: 'music', amount: 1080, cycle: 'month', status: 'candidate', source: 'gmail', evidence: 'メールの領収書（毎月）', position: 4 },
      { id: id(), name: '雑誌の読み放題', category: 'books', amount: 418, cycle: 'month', status: 'cancelled', cancelled_on: '2026-06-30', source: 'manual', position: 5 },
    ],
    ld_value_work: demoValueWork(),
  }
  out.ld_loans = [demoLoan(accounts)]
  Object.assign(out, buildFinDemo(out))
  return Object.assign(out, buildMoneyExtraDemo(out))
}

// 家計・資産の月次（架空）。d は既存のデモ（科目・残高に持株会と証券口座の現金を足す）
export function buildFinDemo(d) {
  const R = rng(11), id = () => uuid()
  const today = startOfDay(new Date()), tk = dayKey(today)
  const cats = defaultCategoryRows().map(c => ({ id: id(), ...c, budget: { 食費: 45000, 外食: 25000, 子ども: 30000, 買い物: 20000 }[c.name] ?? null }))
  const C = Object.fromEntries(cats.map(c => [c.name, c.id]))
  const settings = { id: id(), daily_target: 4000, target_by_month: {}, items: DEFAULT_ITEMS.map(([name, cat]) => ({ name, category_id: C[cat] || null })), rules: [{ match: 'AMAZON', category_id: C['買い物'], item: 'Amazon' }, { match: 'KINDLE', category_id: C['本・雑誌'], item: 'Kindle' }, { match: 'スーパー', category_id: C['食費'], item: '西友' }], mf_map: {}, bucket_map: {}, asset_plan: {} }
  const tx = []
  const T = (date, amount, cat, extra = {}) => tx.push({ id: id(), date, amount: Math.round(amount), category_id: C[cat] || null, item: '', merchant: '', memo: '', account: '', source: 'manual', external_id: null, excluded: false, ...extra })
  const rnd = (a, b) => a + R() * (b - a)
  // 直近13か月：明細
  for (let m = 12; m >= 0; m--) {
    const first = new Date(today.getFullYear(), today.getMonth() - m, 1), y = first.getFullYear(), mo = first.getMonth() + 1
    const k = n => dayKey(new Date(y, mo - 1, n))
    const ok = n => k(n) <= tk
    if (ok(25)) T(k(25), 452000 + rnd(-3000, 3000), '給与', { merchant: '給与振込', account: '〇〇銀行' })
    if ((mo === 6 || mo === 12) && ok(10)) T(k(10), 820000, '賞与', { merchant: '賞与振込', account: '〇〇銀行' })
    if (ok(27)) T(k(27), -128000, '住宅', { merchant: '住宅ローン返済・管理費', account: '〇〇銀行' })
    if (ok(15)) { T(k(15), -rnd(7000, 13000), '電気', { merchant: '電力会社', account: 'カードA' }); T(k(15), -rnd(3500, 7000), 'ガス', { merchant: 'ガス会社', account: 'カードA' }) }
    if (mo % 2 === 0 && ok(20)) T(k(20), -rnd(7000, 9000), '水道', { merchant: '水道局', account: '〇〇銀行' })
    if (ok(5)) { T(k(5), -6400, '携帯電話', { merchant: '携帯電話', account: 'カードA', source: 'gmail' }); T(k(5), -980, 'サブスク', { merchant: '動画配信', account: 'カードA', source: 'gmail' }); T(k(6), -1100, 'WEBサービス', { merchant: 'クラウドストレージ', account: 'カードB' }) }
    if (ok(1)) T(k(1), -15800, '生命保険', { merchant: '生命保険料', account: '〇〇銀行' })
    if (ok(12)) T(k(12), -rnd(15000, 40000), '子ども', { merchant: '習い事・学用品', account: 'カードA' })
    if (R() > 0.5 && ok(18)) T(k(18), -rnd(3000, 12000), '衣服', { merchant: '衣料品店', account: 'カードB' })
    if (R() > 0.7 && ok(9)) T(k(9), -rnd(1500, 6000), '病院', { merchant: 'クリニック', account: '現金' })
    if (mo === 12 && ok(20)) T(k(20), -60000, 'ふるさと納税', { merchant: 'ふるさと納税サイト', account: 'カードA' })
    for (let n = 1; n <= new Date(y, mo, 0).getDate(); n++) {
      if (!ok(n)) break
      const wd = new Date(y, mo - 1, n).getDay(), weekday = wd > 0 && wd < 6
      const I = (item, cat, a, merchant, src = 'manual') => T(k(n), -a, cat, { item, merchant, account: src === 'gmail' ? 'カードA' : '現金', source: src })
      if (R() < 0.75) I('珈琲・水', '食費', Math.round(rnd(1, 3)) * 130, 'コンビニ')
      if (weekday && R() < 0.8) I('昼食', '外食', Math.round(rnd(7, 13)) * 100, '社員食堂・定食屋')
      if (R() < 0.25) I('夕飯', '食費', Math.round(rnd(15, 40)) * 100, '惣菜・テイクアウト')
      if (wd === 6) I('西友', '食費', Math.round(rnd(50, 95)) * 100, 'スーパー', 'gmail')
      if (R() < 0.08) I('Kindle', '本・雑誌', Math.round(rnd(5, 18)) * 100 - 1, 'KINDLE', 'gmail')
      if (R() < 0.12) I('Amazon', '買い物', Math.round(rnd(10, 60)) * 100, 'AMAZON.CO.JP', 'gmail')
      if (R() < 0.05) I('DAISO', '消耗品', Math.round(rnd(2, 10)) * 110, '100円ショップ')
      if (R() < 0.08) I('他', '未分類', Math.round(rnd(5, 30)) * 100, '')
      if (R() < 0.3) I('タバコ', 'タバコ', 600, 'コンビニ')
    }
  }
  // それより前の2年：Excel から取り込んだ月合計の形
  const Y = today.getFullYear()
  const monthly = { 住宅: 128000, 電気: 10000, ガス: 5200, 水道: 4000, 携帯電話: 6800, 生命保険: 15800, 食費: 52000, 外食: 21000, 子ども: 22000, 消耗品: 4000, 本・雑誌: 3500, 買い物: 15000, サブスク: 980, 衣服: 6000 }
  for (const y of [Y - 3, Y - 2, Y - 1]) for (let mo = 1; mo <= 12; mo++) {
    const ym = `${y}-${String(mo).padStart(2, '0')}`
    if (`${ym}-01` >= dayKey(new Date(today.getFullYear(), today.getMonth() - 12, 1))) continue
    for (const [name, v] of Object.entries(monthly)) T(`${ym}-01`, -v * (y === Y - 3 ? 0.93 : 0.97) * rnd(0.85, 1.15), name, { source: 'excel', memo: 'Excel の月合計', external_id: `demo:xl:${name}:${ym}` })
    if (mo === 12) T(`${ym}-01`, -55000, 'ふるさと納税', { source: 'excel', memo: 'Excel の月合計', external_id: `demo:xl:furusato:${ym}` })
  }

  // 資産：持株会と証券口座の現金を足し、運用・DC・持株会の計画と拠出を入れる
  const accounts = [...d.ld_accounts]
  const add = (name, kind) => { const a = { id: id(), name, kind, position: accounts.length + 1, archived: false }; accounts.push(a); return a }
  const espp = add('従業員持株会', 'invest'), cash = add('証券口座の現金（MRF）', 'cash'), ins = add('保険（解約返戻金）', 'insurance')
  espp.meta = { unit: 'shares', book: 'espp' }
  ins.meta = { lines: [{ id: 'jpy', name: '円建ての終身保険', ccy: 'JPY', unit: 'amount' }, { id: 'usd', name: '米ドル建ての養老保険', ccy: 'USD', unit: 'amount' }] }
  const balances = [...d.ld_balances]
  const dates = [...new Set(d.ld_balances.map(b => b.as_of))].sort()
  dates.forEach((k, i) => {
    const sh = 2400 + i * 6, pr = 640 + i * 4 + Math.round((R() - 0.5) * 40)
    balances.push({ id: id(), account_id: espp.id, as_of: k, amount: Math.round(sh * pr / 1000) / 10, detail: { shares: sh, price: pr, yen: sh * pr / 10000 } })
    balances.push({ id: id(), account_id: cash.id, as_of: k, amount: Math.round((15 + (R() - 0.5) * 10) * 10) / 10 })
    const jpy = 80 + i * 1.5, usd = 3000 + i * 40, fx = 145 + Math.round((R() - 0.5) * 10)
    balances.push({ id: id(), account_id: ins.id, as_of: k, amount: Math.round((jpy + usd * fx / 10000) * 10) / 10, detail: { fx: { USD: fx }, lines: [{ id: 'jpy', name: '円建ての終身保険', ccy: 'JPY', unit: 'amount', value: jpy, yen: jpy }, { id: 'usd', name: '米ドル建ての養老保険', ccy: 'USD', unit: 'amount', value: usd, yen: usd * fx / 10000 }] } })
  })
  const bucket_map = { [cash.id]: 'cash' }
  const nisa = accounts.find(a => /NISA/.test(a.name)), gen = accounts.find(a => /特定/.test(a.name)), dc = accounts.find(a => a.kind === 'pension')
  const at = (acc, k) => Number(balances.find(b => b.account_id === acc.id && b.as_of === k)?.amount || 0)
  const from = dates[0].slice(0, 7)
  const startInvest = at(nisa, dates[0]) + at(gen, dates[0]) + at(cash, dates[0])
  const months = []
  const plans = {
    invest: genPlan({ from, months: 72, start: startInvest, monthly: 10, bonus: 20, rate: 4 }),
    dc: genPlan({ from, months: 72, start: at(dc, dates[0]), monthly: 2.3, bonus: 0, rate: 3 }),
    espp: genPlan({ from, months: 72, start: at(espp, dates[0]), monthly: 1, bonus: 2, rate: 3 }),
  }
  const lastActual = dates[dates.length - 1].slice(0, 7)
  let shares = 520
  for (const [bucket, rows] of Object.entries(plans)) for (const p of rows) {
    const past = p.ym <= lastActual
    const r = { id: id(), ym: `${p.ym}-01`, bucket, ...p, plan_dist: bucket === 'invest' ? 0.4 : null, source: 'plan', note: '' }
    if (past) {
      r.contrib = p.plan_contrib; r.bonus = p.plan_bonus; r.source = 'manual'
      if (bucket === 'invest') { r.dist = Math.round((0.3 + R() * 0.3) * 100) / 100; r.dist_net = Math.round(r.dist * 0.8 * 100) / 100 }
      if (bucket === 'espp') { r.incentive = Math.round((p.plan_contrib + p.plan_bonus) * 0.1 * 100) / 100; shares += (p.plan_contrib + p.plan_bonus + r.incentive) * 10000 / 2600; r.shares = Math.round(shares * 100) / 100; if (/-0[39]$/.test(p.ym)) { r.dist = Math.round(shares * 45 / 10000 * 100) / 100; r.dist_net = Math.round(r.dist * 0.8 * 100) / 100 } }
    }
    months.push(r)
  }
  settings.asset_plan = { invest: { from, months: 72, start: Math.round(startInvest), monthly: 10, bonus: 20, rate: 4 }, dc: { from, months: 72, start: at(dc, dates[0]), monthly: 2.3, bonus: 0, rate: 3 }, espp: { from, months: 72, start: at(espp, dates[0]), monthly: 1, bonus: 2, rate: 3 } }
  settings.bucket_map = bucket_map
  return { ld_fin_categories: cats, ld_fin_transactions: tx.sort((a, b) => (a.date < b.date ? -1 : 1)), ld_fin_settings: [settings], ld_asset_months: months, ld_accounts: accounts, ld_balances: balances, finTokens: [] }
}

function demoLifelog(R) {
  const A = (name, icon, color) => ({ id: uuid(), name, icon, color, archived: false })
  const a = { sleep: A('睡眠', '😴', '#34495e'), work: A('仕事', '💼', '#2ecc71'), study: A('勉強', '📚', '#3498db'), kids: A('子どもと遊ぶ', '👶', '#e84393'), meal: A('食事', '🍴', '#e67e22'), move: A('移動', '🚃', '#9b59b6'), walk: A('ウォーキング', '🚶', '#27ae60'), chores: A('準備・家事', '🏠', '#f1c40f'), hobby: A('趣味', '🎮', '#e84393'), retro: A('レトロ・振り返り', '🌀', '#2ecc71') }
  const actions = Object.values(a).map((x, i) => ({ ...x, position: i }))
  const logs = []
  const today = startOfDay(new Date())
  const add = (act, s, mins) => { const st = new Date(s); const en = new Date(st.getTime() + mins * 6e4); logs.push({ id: uuid(), action_id: act.id, started_at: st.toISOString(), ended_at: en.toISOString() }); return en }
  for (let d = 120; d >= 1; d--) {
    const day = addDays(today, -d), wd = day.getDay(), weekend = wd === 0 || wd === 6
    const fatigue = d < 21 ? 1 : 0 // 直近3週間は少し忙しい設定
    let t = new Date(day); t.setHours(weekend ? 7 : 6, Math.floor(R() * 40), 0, 0)
    t = add(a.retro, t, 10 + R() * 10)
    if (!weekend && R() > 0.3) t = add(a.walk, t, 25 + R() * 15)
    t = add(a.study, t, weekend ? 60 + R() * 60 : 30 + R() * 30)
    t = add(a.chores, t, 30 + R() * 20)
    t = add(a.meal, t, 20)
    if (!weekend) {
      t = add(a.move, t, 50 + R() * 10)
      t = add(a.work, t, 540 + R() * 120 + fatigue * 90)
      t = add(a.move, t, 50 + R() * 15)
    } else {
      t = add(a.kids, t, 180 + R() * 120)
      t = add(a.meal, t, 60)
      t = add(a.kids, t, 120 + R() * 90)
      if (R() > 0.4) t = add(a.hobby, t, 60 + R() * 60)
    }
    t = add(a.meal, t, 40)
    t = add(a.kids, t, 40 + R() * 40)
    if (R() > 0.5) t = add(a.study, t, 30 + R() * 30)
    t = add(a.sleep, t, (weekend ? 450 : 380) + R() * 60 - fatigue * 50)
  }
  const D = (name, icon, kind, is_habit, target) => ({ id: uuid(), name, icon, kind, is_habit, target, unit: '', hidden: false })
  const dailyItems = [D('朝ウォーキング', '🚶', 'check', true, 5), D('英語リスニング', '🎧', 'check', true, 7), D('筋トレ', '💪', 'check', true, 3), D('日記', '📓', 'check', true, 7), D('読書', '📖', 'check', true, 7), D('起床', '⏰', 'time', false, 0)].map((x, i) => ({ ...x, position: i }))
  const dailyValues = []
  for (let d = 120; d >= 0; d--) {
    const day = dayKey(addDays(today, -d)), recent = d < 10
    dailyItems.forEach((it, i) => {
      if (it.kind === 'time') { dailyValues.push({ item_id: it.id, day, value: `0${6 + (R() > 0.7 ? 1 : 0)}:${String(Math.floor(R() * 60)).padStart(2, '0')}` }); return }
      const p = [0.7, 0.85, 0.45, 0.8, 0.6][i] - (recent ? 0.25 : 0)
      const r = R()
      dailyValues.push({ item_id: it.id, day, value: r < 0.05 ? '-' : r < p ? '1' : '0' })
    })
  }
  // 夕食（文の記録）：日記の「食事など」で見る。乱数の並びを変えないように、日付から決める
  const dinner = { ...D('夕食', '🍽', 'text', false, 0), position: dailyItems.length }; dailyItems.push(dinner)
  const MENU = ['カレー', '焼き魚・味噌汁', '鍋', 'パスタ', '外食（そば）', '生姜焼き', '親子丼']
  for (let d = 60; d >= 0; d--) if (d % 3 !== 2) dailyValues.push({ item_id: dinner.id, day: dayKey(addDays(today, -d)), value: MENU[d % MENU.length] })
  const items = []
  for (let i = 0; i < 90; i++) {
    const c = addDays(today, -Math.floor(R() * 110)), done = R() > 0.3
    items.push({ id: uuid(), content: `タスク ${i + 1}`, done, done_at: done ? addDays(c, Math.floor(R() * 6)).toISOString() : null, created_at: c.toISOString(), due: R() > 0.6 ? dayKey(addDays(c, 7)) : null })
  }
  const memoTexts = ['朝の散歩で頭がすっきり。企画のアイデアが浮かんだ', '長女が自転車に乗れた！', '会議を15分短くするだけで午後が楽になる', '英語のシャドーイング、少しずつ口が回るように', '父と電話。元気そうでよかった', '疲れているときほど早く寝る', '振り返り：今週は家族との時間が少なかった', 'AIで議事録を自動化したら30分浮いた', '長男が初めて「ありがとう」と言った', '読書メモ：第2領域の時間を先に確保する']
  const memos = memoTexts.map((content, i) => ({ id: uuid(), content, created_at: addDays(today, -i * 4 - 1).toISOString() }))
  // たばこの本数（LifeLog の tb_smokes。1本＝1行）。直近60日、少しずつ減っている設定
  const smokes = []
  for (let d = 60; d >= 0; d--) {
    const n = Math.max(0, Math.round(6 - (60 - d) / 20 + (R() - 0.5) * 3))
    for (let i = 0; i < n; i++) { const t = addDays(today, -d); t.setHours(8 + Math.floor(R() * 14), Math.floor(R() * 60)); if (t < new Date()) smokes.push({ id: uuid(), at: t.toISOString() }) }
  }
  smokes.sort((x, y) => (x.at < y.at ? -1 : 1))
  const { columns, items: colItems } = demoBoard(today)
  return { actions, logs, dailyItems, dailyValues, items: [...items, ...colItems], memos, smokes, columns }
}
// LifeLog のタスクボードの列（本棚・名言・欲しいもの・学ぶもの）。ダッシュボードの本棚・言葉・やりたいこと・学びにつながる
export function demoBoard(today = startOfDay(new Date())) {
  const C = (title, position) => ({ id: uuid(), title, position })
  const cols = { todo: C('TODO', 1), books: C('📕本棚', 2), words: C('心構え・名言・', 3), wants: C('欲しいもの', 4), learn: C('🔍学ぶもの・調べるもの・', 5) }
  const I = (col, content, d) => ({ id: uuid(), content, done: false, done_at: null, created_at: addDays(today, -d).toISOString(), due: null, category_id: null, column_id: cols[col].id })
  const items = [
    I('books', 'サピエンス全史 2026/10/3', 60), I('books', '具体と抽象', 20), I('books', 'イシューからはじめよ', 8),
    I('words', '迷ったら、10年後の自分が誇れるほうを選ぶ', 30), I('words', '小さく始めて、毎日続ける', 12),
    I('wants', 'ノイズキャンセリングのヘッドホン', 25), I('wants', '電動アシスト自転車', 5),
    I('learn', 'RAG と検索の仕組み', 15), I('learn', 'TOEIC のパート7の解き方', 9), I('learn', '統計の検定の考え方', 3),
  ]
  return { columns: Object.values(cols), items }
}
function demoHealth(R) {
  const out = []; const today = startOfDay(new Date())
  let w = 72.5
  for (let d = 120; d >= 1; d--) {
    const day = dayKey(addDays(today, -d)); w += (R() - 0.53) * 0.25
    out.push({ day, metric: 'steps', value: Math.round(5500 + R() * 6000), unit: '歩', source: 'demo' })
    out.push({ day, metric: 'sleep_hours', value: Math.round((5.6 + R() * 1.8 - (d < 21 ? 0.6 : 0)) * 10) / 10, unit: 'h', source: 'demo' })
    out.push({ day, metric: 'resting_hr', value: Math.round(58 + R() * 8), unit: 'bpm', source: 'demo' })
    if (d % 2 === 0) out.push({ day, metric: 'weight_kg', value: Math.round(w * 10) / 10, unit: 'kg', source: 'demo' })
    out.push({ day, metric: 'active_kcal', value: Math.round(250 + R() * 350), unit: 'kcal', source: 'demo' })
    out.push({ day, metric: 'heart_rate', value: Math.round(72 + R() * 10), unit: 'bpm', source: 'demo' })
    out.push({ day, metric: 'walking_speed_kmh', value: Math.round((4.5 + R() * 0.8) * 10) / 10, unit: 'km/h', source: 'demo' })
    // 歩行両脚支持時間は 0〜1 で届く形（表示で % に直るかの確認）
    out.push({ day, metric: 'double_support_pct', value: Math.round((0.27 + R() * 0.04) * 1000) / 1000, unit: '%', source: 'demo' })
    if (d % 2 === 0) out.push({ day, metric: 'body_fat_pct', value: Math.round((26 + R()) * 10) / 10, unit: '%', source: 'demo' })
    // 食事（あすけん がヘルスケアに書き込んだ形）。つけ忘れの日もある
    if (d <= 90 && R() > 0.15) {
      const p = 60 + R() * 35, f = 50 + R() * 35, c = 220 + R() * 110
      const meal = { protein_g: p, fat_g: f, carbs_g: c, fiber_g: 11 + R() * 9, diet_kcal: p * 4 + f * 9 + c * 4 }
      for (const [metric, v] of Object.entries(meal)) out.push({ day, metric, value: Math.round(v * 10) / 10, unit: metric === 'diet_kcal' ? 'kcal' : 'g', source: 'demo' })
    }
  }
  return out
}

// 学び（ロードマップ）のサンプル：TOEIC・資格・英語・AI・財務・読書の約4年分。LifeLog の項目はテーマのキーワードで自動でつながる
function demoLearn(base) {
  const R = rng(23)
  const now = new Date(), Y = now.getFullYear(), today = dayKey(now)
  const p2 = n => String(n).padStart(2, '0')
  const M = (y, m) => `${y}-${p2(m)}-01`
  const thisM = M(Y, now.getMonth() + 1)
  const S = (name, color, extra = {}) => ({ id: uuid(), name, color, keywords: [], target_days: null, target_hours: null, archived: false, note: '', ...extra })
  const sb = {
    life: S('Life', '#52514e'), cert: S('資格', '#eb6834'), toeic: S('TOEIC', '#2a78d6', { keywords: ['TOEIC'] }),
    eng: S('英語', '#1baf7a', { keywords: ['英語', '単語', 'リスニング', 'シャドーイング'], target_days: 20 }),
    ai: S('AI・データ', '#6250d6', { keywords: ['AI', '勉強', 'Udemy'], target_hours: 15 }),
    fin: S('財務・会計', '#eda100', { keywords: ['簿記', '会計'] }),
    read: S('読書・教養', '#e87ba4', { keywords: ['読書'], target_days: 15 }),
  }
  const subjects = Object.values(sb).map((x, i) => ({ ...x, position: i }))
  const goal = base.ld_goals.find(g => g.title.includes('英語'))
  const entries = []
  const E = (s, y, m, title, extra = {}) => {
    const day = extra.day || null
    const done = day ? day < today : M(y, m) < thisM
    const e = { id: uuid(), subject_id: s.id, month: day ? `${day.slice(0, 7)}-01` : M(y, m), day, kind: 'plan', title, status: done ? 'done' : 'planned', important: false, score: null, passed: null, detail: '', goal_id: null, list_item_id: null, note: '', position: entries.length, ...extra }
    if (!done && e.kind === 'exam') { e.score = null; e.passed = null; e.status = 'planned' }
    entries.push(e)
  }
  const X = (s, y, m, d, title, extra = {}) => E(s, y, m, title, { kind: 'exam', day: `${y}-${p2(m)}-${p2(d)}`, ...extra })
  // TOEIC：3〜4か月ごとに受けて、少しずつ上がる（先の回は予定）
  const toeic = [[-3, 3, 12, 545], [-3, 6, 18, 590], [-3, 10, 22, 625], [-2, 1, 15, 610], [-2, 5, 21, 680], [-2, 9, 24, 705], [-1, 1, 21, 740], [-1, 6, 16, 765], [-1, 11, 17, 790], [0, 3, 15, 815], [0, 7, 19, 800], [0, 12, 13, 830], [1, 3, 14, 860]]
  toeic.forEach(([dy, m, d, sc], i) => {
    const L = Math.round(sc * 0.53 / 5) * 5
    X(sb.toeic, Y + dy, m, d, 'TOEIC', { score: sc, detail: `#${301 + i} L${L} R${sc - L}`, important: sc >= 800, goal_id: dy >= 0 ? goal?.id || null : null, note: dy === 1 ? '目標 860。ここを超えたら会話の練習に重心を移す' : '' })
  })
  for (const e of entries) if (e.status === 'planned') e.detail = e.detail.replace(/ L.*$/, '')
  X(sb.fin, Y - 3, 11, 19, '日商簿記2級', { passed: true, important: true })
  X(sb.cert, Y - 2, 9, 12, 'FP2級', { passed: true })
  X(sb.cert, Y - 1, 7, 6, 'G検定', { passed: false, note: '統計の問題で時間切れ' })
  X(sb.cert, Y - 1, 11, 9, 'G検定', { passed: true, important: true })
  X(sb.cert, Y + 1, 8, 2, '中小企業診断士 1次', { important: true, note: '7科目。財務・会計と経済学から' })
  E(sb.cert, Y, 10, '診断士の勉強スタート（通信講座）')
  E(sb.fin, Y - 3, 6, '簿記2級のテキスト1周目', { kind: 'book' })
  E(sb.fin, Y - 3, 9, '過去問10回分')
  E(sb.fin, Y, now.getMonth() + 1, '財務・会計（診断士）の過去問', { important: true })
  E(sb.fin, Y + 1, 2, '経済学・経済政策のテキスト', { kind: 'book' })
  E(sb.eng, Y - 3, 4, '文法をやり直す（中学〜高校）')
  E(sb.eng, Y - 3, 7, '単語帳を3周', { kind: 'book' })
  E(sb.eng, Y - 2, 2, 'オーバーラッピング 毎朝15分', { important: true })
  E(sb.eng, Y - 1, 4, 'オンライン英会話 週3回')
  E(sb.eng, Y, 1, '英語で会議のファシリテーション練習', { important: true, goal_id: goal?.id || null })
  E(sb.eng, Y, 9, 'Podcast で多聴（通勤）')
  E(sb.eng, Y + 1, 4, '社内の英語プレゼン', { kind: 'result' })
  E(sb.ai, Y - 1, 7, 'AI の勉強を本格的に開始', { kind: 'result', important: true })
  E(sb.ai, Y - 1, 8, 'Python 入門（Udemy）')
  E(sb.ai, Y - 1, 10, '統計の参考書', { kind: 'book' })
  E(sb.ai, Y, 2, 'AI で議事録を自動化（業務）', { kind: 'result' })
  E(sb.ai, Y, 5, 'RAG のハンズオン')
  E(sb.ai, Y, 8, '社内勉強会で発表', { kind: 'result', important: true })
  E(sb.ai, Y + 1, 1, '小さなアプリを1本公開')
  E(sb.life, Y - 3, 1, '長男誕生（育休1か月）', { kind: 'note' })
  E(sb.life, Y - 2, 4, '経営企画に異動', { kind: 'note' })
  E(sb.life, Y, 4, '長女 小学校入学', { kind: 'note' })
  E(sb.life, Y + 1, 8, '家族でハワイ', { kind: 'note' })
  for (const b of base.ld_list_items.filter(i => i.list === 'book' && (i.status === 'done' || i.status === 'doing'))) {
    const k = b.done_at || today
    E(sb.read, +k.slice(0, 4), +k.slice(5, 7), b.title, { kind: 'book', list_item_id: b.id, status: b.status === 'done' ? 'done' : 'planned', detail: b.subtitle })
  }
  E(sb.read, Y + 1, 1, '夜と霧', { kind: 'book', list_item_id: base.ld_list_items.find(b => b.title === '夜と霧')?.id || null })
  const memos = [
    { start_month: M(Y - 3, 4), end_month: M(Y - 3, 11), subject_id: null, title: '平日は英語、週末は簿記', body: '平日の朝は英語（単語＋リスニング）、通勤は Podcast。\n週末は簿記の過去問とまとめノートづくり', important: false },
    { start_month: M(Y - 1, 1), end_month: M(Y - 1, 6), subject_id: sb.eng.id, title: 'まず文法と読解を固める', body: '文法・読解を終えてから速読へ。単語は毎日、同じ本を3周', important: true },
    { start_month: M(Y - 1, 7), end_month: null, subject_id: sb.ai.id, title: 'AI は手を動かして学ぶ', body: '月に1本、仕事で使う小さなアプリを作る。学んだことは社内で共有する', important: false },
    { start_month: M(Y, 10), end_month: M(Y + 1, 8), subject_id: sb.cert.id, title: '診断士1次まで', body: '平日は朝30分の動画＋問題、週末に過去問1科目。\nTOEIC は維持（月1回の模試だけ）', important: true },
  ].map(m => ({ id: uuid(), ...m }))
  // LifeLog のデイリーに学びの項目を2つ足す（テーマのキーワードで自動でつながる）
  const ll = base.lifelog
  const n0 = ll.dailyItems.length
  const ai = { id: uuid(), name: 'AI勉強', icon: '🤖', kind: 'text', is_habit: false, target: 0, unit: '', hidden: false, position: n0 }
  const words = { id: uuid(), name: '単語アプリ', icon: '📱', kind: 'number', is_habit: false, target: 0, unit: '語', hidden: false, position: n0 + 1 }
  ll.dailyItems.push(ai, words)
  const topics = ['Python 演習', 'RAG の記事', 'Udemy 2本', 'プロンプト整理', 'アプリ改修', '論文の要約', 'なし']
  for (let d = 120; d >= 0; d--) {
    const dt = addDays(startOfDay(now), -d), day = dayKey(dt), wd = dt.getDay()
    if (R() < (wd === 0 || wd === 6 ? 0.7 : 0.45)) ll.dailyValues.push({ item_id: ai.id, day, value: topics[Math.floor(R() * topics.length)] })
    if (R() < 0.8) ll.dailyValues.push({ item_id: words.id, day, value: String(R() < 0.1 ? 0 : 10 + Math.floor(R() * 50)) })
  }
  // 学び → 毎日の記録の手入力（直近2週間に数件）
  const ago = n => { const d = new Date(now); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const logs = [[1, sb.ai, 45, 'Udemy の RAG 講座 2本', 'ベクトル検索の前処理が肝'], [3, sb.eng, 30, 'オンライン英会話', ''], [6, sb.cert, 60, '診断士 過去問（経済学）', '需要曲線のシフトを復習'], [10, sb.ai, 90, 'いけともハンズオンのアーカイブ', '']]
    .map(([n, s, m, title, note]) => ({ id: uuid(), day: ago(n), subject_id: s?.id || null, minutes: m, title, note, created_at: ago(n) }))
  return { ld_learn_subjects: subjects, ld_learn_entries: entries, ld_learn_memos: memos, ld_learn_items: demoLearnItems(now), ld_learn_logs: logs }
}

// 学びの棚のサンプル（架空）：Udemy・オンライン講座・サロンのアーカイブ・番組とその回
function demoLearnItems(now) {
  const R = rng(77), out = []
  const ago = d => dayKey(addDays(startOfDay(now), -d))
  const I = (kind, title, extra = {}) => { const x = { id: uuid(), kind, ext_id: null, parent_id: null, source: '', title, subtitle: '', category: '', url: '', links: [], date: null, last_at: null, progress: null, status: 'todo', pinned: false, rating: null, note: '', data: {}, created_at: new Date(now - out.length * 1000).toISOString(), ...extra }; out.push(x); return x }
  const ud = [['Python で学ぶデータ分析 入門', 'IT・ソフトウェア', 'データ花子'], ['生成AI アプリ開発 実践', '開発', 'AI 太郎'], ['はじめての統計学', 'ビジネス', '数理 次郎'], ['クラウド資格 対策講座', 'IT・ソフトウェア', 'クラウド三郎'], ['Excel 業務効率化', 'オフィス生産性', '表計算 四郎'], ['英語プレゼン 基礎', '自己啓発', 'English Five'], ['SQL 集中講座', '開発', 'データ花子'], ['プロジェクトマネジメント入門', 'ビジネス', '管理 六子']]
  ud.forEach(([t, c, who], i) => {
    const p = [100, 62, 35, 100, 8, 0, 80, 0][i], bought = 40 + i * 70
    I('udemy', t, { ext_id: String(1000 + i), source: 'Udemy', subtitle: who, category: c, url: 'https://www.udemy.com/home/my-courses/learning/', date: ago(bought), last_at: p ? new Date(+startOfDay(now) - (i * 9 + 1) * 864e5).toISOString() : null, progress: p, pinned: i === 1 || i === 2, note: i === 1 ? 'RAG の章まで。社内文書の検索に使えそう' : '', data: { sub: '', length: `${4 + i} total hours`, lectures: 40 + i * 6 } })
  })
  const lec = [['AIエージェント ハンズオン Day1', 3], ['AIエージェント ハンズオン Day2', 4], ['業務自動化ワークショップ', 30], ['データ可視化セミナー', 60]]
  lec.forEach(([t, d], i) => I('lecture', t, { source: i < 3 ? 'サンプル講座' : 'セミナー会社', category: 'AI', date: ago(d), status: i === 0 ? 'done' : i === 1 ? 'doing' : 'todo', pinned: i === 1, links: [{ label: 'アーカイブ動画', url: 'https://example.com/video' }, { label: '資料', url: 'https://example.com/slides' }], note: i === 0 ? '複数の AI に役割を分けて渡すと速い' : '' }))
  ;[['講義', 'K', 12], ['対談', 'T', 18]].forEach(([c, k, n]) => { for (let i = 1; i <= n; i++) I('salon', `${c}サンプル ${i}：これからのビジネスモデル`, { ext_id: `${k}-${i}`, source: '尾原サロン', category: c, date: ago(900 - i * 40 - (k === 'T' ? 10 : 0)), status: R() < 0.3 ? 'done' : 'todo', url: 'https://example.com/salon', data: { no: `${k}-${i}` } }) })
  const prog = I('program', '歴史を学ぶポッドキャスト', { source: 'Spotify', category: '歴史', pinned: true, data: { cadence: '毎週月曜', match: '英語の耳', feed: 'https://example.com/podcast/rss', feed_at: new Date(+now - 3 * 3600e3).toISOString(), feed_title: '歴史を学ぶポッドキャスト', feed_total: 12 }, links: [{ label: 'Spotify', url: 'https://open.spotify.com/' }, { label: 'Apple Podcasts', url: 'https://podcasts.apple.com/' }] })
  const news = I('program', '経済ニュース番組', { source: '動画配信', category: '経済', data: { cadence: '毎週水曜', channels: ['AI ニュース解説'] } })
  // Web（RSS）から取り込んだ形の回：タイトルの【…編N】でシリーズに分かれる
  for (let w = 0; w < 12; w++) { const ser = w < 6 ? ['ナポレオン編', 6 - w] : ['産業革命編', 12 - w]
    I('episode', `第${120 - w}回 世界史のターニングポイント【歴史ラジオ ${ser[0]}${ser[1]}】`, { ext_id: `feed:demo-${120 - w}`, parent_id: prog.id, category: '歴史', url: 'https://example.com/podcast', date: ago(w * 7 + 2), status: w < 4 ? 'done' : 'todo', data: { feed: true, summary: '人物の決断と、その背景にあった社会の変化', duration: 2400 + w * 60 }, note: w === 0 ? '組織の意思決定にも通じる' : '' }) }
  for (let w = 0; w < 3; w++) I('episode', `今週の経済 ${w + 1}`, { parent_id: news.id, category: '経済', date: ago(w * 7 + 4), status: 'done' })
  return out
}

// キャリアのサンプル（架空）：ワークシートの答え・質問票の回答・キャリア資産・行動計画・変えたいこと・セカンドキャリアの案
function demoCareer(base) {
  const R = rng(41)
  const now = new Date(), Y = now.getFullYear()
  const age0 = Y - Number(base.profile.birthday.slice(0, 4)) - (dayKey(now).slice(5) < base.profile.birthday.slice(5) ? 1 : 0)
  const out = []
  let pos = 0
  const put = (kind, title, data) => out.push({ id: uuid(), kind, title, data, position: ++pos })
  // 質問票：要素ごとのねらいの点に、少しぶれをのせて 1〜5 の回答をつくる
  const check = (key, target, daysAgo) => {
    const inst = CHECKS[key], answers = {}
    for (const it of inst.items) answers[it.id] = Math.max(1, Math.min(5, Math.round(target[it.dim] + (R() - 0.5) * 1.6)))
    put('check', key, { day: dayKey(addDays(now, -daysAgo)), answers, scores: scoreCheck(inst, answers), note: '' })
  }
  put('sheet', 'purpose', {
    life: '家族と自分の健康を土台に、人が挑戦できる場をつくり続ける',
    work: { living: 4, growth: 5, contrib: 4, bond: 3, express: 3, recog: 2, freedom: 4, challenge: 5 },
    workWhy: '自分が成長し続け、その力で誰かの挑戦を後押しするため',
    identity: '散らかった状況を整理して、前に進める人', noTitle: '二児の親で、走る人で、AI を学ぶ人',
  })
  put('sheet', 'interview', {
    model: 'サッカー漫画の主人公。下手でも仲間を信じて、最後まで走りきるところ', media: 'ビジネス系の対談番組と、地方の小さな会社を紹介するドキュメンタリー',
    story: '潰れかけた旅館を、外から来た若女将が地元の人と立て直していく話', motto: 'やってみなはれ',
    memory: '弟と迷子になり、手を引いて家まで帰った。「6歳、弟を守って帰還」',
    theme: '仲間を信じて立て直す人が、地方の小さな会社の挑戦を後押しする物語。合言葉は「やってみなはれ」',
  })
  put('sheet', 'values', {
    cards: Object.fromEntries([...['家族', '健康', '成長', '挑戦', '誠実', '学び続けること', '意味・使命', '自由'].map(x => [x, 'core']), ...['収入', '仲間', '安定', '影響力', '楽しさ', '自立'].map(x => [x, 'mid']), ...['名誉', '伝統', 'スピード'].map(x => [x, 'no'])]),
    top: ['家族', '成長', '挑戦', '誠実', '自由'],
  })
  put('sheet', 'vision35', {
    years: 5, headline: '会社の看板がなくても声がかかる「事業を立て直す人」',
    role: '事業会社で新規事業の責任者。週1日は地方企業の経営を手伝っている', day: '朝は学びの時間、昼は現場とチーム、夜は家族と夕食',
    with: '社内外の混成チームと。週2日は在宅', money: 'いまと同じくらい。時間の3割は自分で選んだ仕事', said: '「AI と数字で、事業を前に進める人」',
  })
  put('sheet', 'kiso100', { purpose: '会社の外でも通用する「事業を立て直す人」として、70歳まで働く', learn: 'AI・データの使い方と、英語', integ: '財務の知識 × 現場の経験 × AI で、中小企業の経営を手伝う' })
  put('sheet', 'assets3', {
    prodHave: '財務分析・事業企画の腕／PMI の経験', prodGrow: 'AI・データ活用、英語',
    vitalHave: '家族の応援／週3回の運動', vitalGrow: '睡眠7時間・社外の友人と会う時間',
    transHave: 'コンサル時代の仲間', transGrow: '社外での発信、地方企業とのつながり',
  })
  put('sheet', 'happen', { event: '勉強会でたまたま隣の席になった人が、地方企業の再建をしていた', next: '来月、その会社の現場を見学させてもらう', past: '新卒の配属がたまたま新規事業で、企画の面白さを知った' })
  check('anchor', { tf: 3.3, gm: 3.8, au: 4.2, se: 2.2, ec: 4.0, sv: 3.4, ch: 4.3, ls: 3.6 }, 40)
  check('riasec', { R: 2.0, I: 3.9, A: 2.8, S: 3.4, E: 4.4, C: 2.6 }, 40)
  check('adapt', { concern: 2.8, control: 3.6, curiosity: 3.4, confidence: 3.1 }, 330)
  check('adapt', { concern: 3.7, control: 4.0, curiosity: 4.1, confidence: 3.5 }, 30)
  check('assets', { prod: 3.6, vital: 2.9, trans: 2.4 }, 330)
  check('assets', { prod: 3.9, vital: 3.3, trans: 2.9 }, 30)
  check('happen', { cur: 4.3, per: 3.8, flx: 3.2, opt: 3.6, risk: 2.9 }, 30)
  check('transition', { sit: 3.0, self: 3.6, sup: 2.8, str: 2.5 }, 20)
  check('portable', { p1: 4.4, p2: 4.2, p3: 4.0, p4: 3.8, p5: 3.4, p6: 3.9, p7: 3.6, p8: 4.0, p9: 3.1 }, 60)
  check('kiso', { k1: 4.2, k2: 3.6, k3: 3.9, k4: 4.4, k5: 4.0, k6: 3.4, k7: 3.5, k8: 3.2, k9: 3.6, k10: 3.8, k11: 4.2, k12: 2.8 }, 60)
  for (const [title, side, area, kind, strength, note] of [
    ['経営企画の実績（中期計画の策定）', 'in', 'work', 'record', 5, ''], ['部門長たちとの信頼関係', 'in', 'work', 'people', 4, ''], ['社内 AI 勉強会の主催', 'in', 'work', 'skill', 3, '月1回・参加者30人'],
    ['コンサル時代の仲間', 'out', 'work', 'people', 4, '独立した人が多い'], ['財務の知識（簿記2級）', 'out', 'work', 'skill', 3, ''], ['業界の勉強会', 'out', 'work', 'people', 2, 'まだ顔見知り程度'],
    ['社内のランニング部', 'in', 'life', 'place', 2, ''],
    ['家族の応援', 'out', 'life', 'vital', 5, ''], ['少年サッカーのコーチ', 'out', 'life', 'place', 3, '地域の人とのつながり'], ['週3回の運動習慣', 'out', 'life', 'vital', 3, ''],
  ]) put('asset', title, { side, area, kind, strength, note })
  const due = m => dayKey(new Date(Y, now.getMonth() + m, 0))
  for (const [title, why, how, d, status] of [
    ['AI を使った業務改善の事例を3つ作る', 'AI に仕事を奪われる側ではなく、使いこなす側に回るため', '毎朝30分の学習。月1回社内で発表し、半年で社外にも発信', due(4), 'doing'],
    ['家族とセカンドキャリアの話をする', '独立するなら、家族の理解と生活費の備えが先に要る', '年末に、お金のシミュレーションを一緒に見ながら話す', due(1), 'todo'],
    ['社外の勉強会で年2回登壇する', '社外での実績と、移る力（変身資産）を育てる', '経営企画 × AI のテーマで応募。資料は社内勉強会のものを育てる', due(10), 'todo'],
    ['職務経歴書を書き、市場での評価を聞く', '自分の値段を知って、選べる状態にする', '転職エージェント2社と面談', due(-2), 'done'],
  ]) put('action', title, { why, how, due: d, status })
  for (const [type, t] of [['stop', '惰性の飲み会'], ['stop', '夜遅くのメール返信'], ['less', 'SNS を眺める時間'], ['keep', '朝の学習1時間'], ['keep', '週末の家族時間'], ['more', '社外の人と会う機会'], ['start', '月1本の発信（記事）'], ['start', '小さな複業']]) put('change', t, { type })
  const st = (from, to, title, income, roles) => ({ id: uuid(), from: Math.max(age0, from), to, title, income, roles })
  const R5 = (work, learn, home, community, leisure) => ({ work, learn, home, community, leisure })
  put('scenario', '今の会社で続ける', { color: 'var(--s1)', main: false, summary: '役職定年のあとも再雇用で働き、65歳以降は嘱託・顧問として少しずつ',
    stages: [st(age0, 59, '現職（管理職）', 720, R5(5, 1, 2, 0, 1)), st(60, 64, '役職定年・再雇用', 430, R5(3, 1, 3, 1, 2)), st(65, 69, '嘱託・顧問', 220, R5(1, 1, 3, 2, 3))],
    rate: { income: 3, meaning: 2, freedom: 2, stable: 5, life: 3 }, skills: [{ name: 'マネジメント', level: 4 }, { name: '後進の育成', level: 4 }],
    risks: '役職定年で役割とやりがいが急に減る', first: '再雇用後の役割と待遇を、人事に確かめる' })
  put('scenario', '独立して地方企業の経営顧問', { color: 'var(--s2)', main: true, summary: '50歳で独立。財務と経営企画の経験を活かし、地方の中小企業の経営を手伝う',
    stages: [st(age0, 49, '現職（準備しながら）', 720, R5(5, 2, 2, 0, 1)), st(50, 51, '立ち上げ', 250, R5(5, 3, 1, 1, 0)), st(52, 69, '独立（経営顧問）', 620, R5(4, 2, 2, 2, 1)), st(70, 74, '小さく続ける', 150, R5(1, 1, 3, 2, 3))],
    rate: { income: 3, meaning: 5, freedom: 5, stable: 1, life: 3 }, lumpAge: 50, lumpAmount: 900,
    skills: [{ name: '営業・人脈づくり', level: 4 }, { name: '財務分析', level: 4 }, { name: 'AI・データ活用', level: 4 }, { name: '発信（文章・SNS）', level: 3 }],
    risks: '収入が不安定・立ち上げ期の生活費、子どもの教育費の山と重なる', first: '週末に1件、知り合いの会社の相談を有償で受けてみる' })
  put('scenario', '複業から段階的に移る', { color: 'var(--s3)', main: false, summary: '本業を続けながら複業を育て、55歳から比重を移す',
    stages: [st(age0, 54, '現職＋週末の複業', 760, R5(5, 2, 2, 0, 0)), st(55, 64, '複業を本業に', 520, R5(4, 2, 2, 1, 1)), st(65, 74, '好きな仕事を続ける', 220, R5(2, 2, 3, 2, 2))],
    rate: { income: 4, meaning: 4, freedom: 4, stable: 3, life: 2 }, skills: [{ name: '発信（文章・SNS）', level: 3 }, { name: 'AI・データ活用', level: 3 }, { name: '英語', level: 3 }],
    risks: '時間が足りず、健康や家族の時間を削る', first: '会社の副業ルールを確かめ、小さな複業を1つ始める' })
  return out
}

// Studyplus の記録のサンプル（約3年分。ld_studyplus_records と同じ形）。教材名がテーマのキーワードに合うと、ロードマップの実績に入る
export function buildStudyplusDemo() {
  const R = rng(31)
  const today = startOfDay(new Date())
  const M = (code, title, type, unit, from, to, p, mins, amt) => ({ code, title, type, unit, from, to, p, mins, amt })
  const mats = [
    M('demo-app-1', '英単語アプリ（でる1000問）', 'itunes_app', '問', 1100, 0, 0.75, [10, 25], [20, 60]),
    M('demo-book-1', 'TOEIC 公式問題集 8', 'amazon', 'ページ', 1000, 600, 0.35, [30, 90], [5, 20]),
    M('demo-book-2', 'TOEIC 公式問題集 10', 'amazon', 'ページ', 420, 0, 0.3, [30, 90], [5, 20]),
    M('demo-priv-1', 'Udemy：Python で学ぶデータ分析', 'private', 'レクチャー', 500, 200, 0.4, [20, 60], [1, 4]),
    M('demo-priv-2', 'AI 論文の要約', 'private', '本', 240, 0, 0.25, [15, 45], [1, 2]),
    M('demo-book-3', '日商簿記2級 テキスト', 'amazon', 'ページ', 1100, 900, 0.6, [40, 120], [10, 30]),
    M('demo-book-4', 'はじめての統計学', 'amazon', 'ページ', 700, 520, 0.3, [20, 60], [5, 15]),
    M('demo-priv-3', 'Podcast（英語）', 'private', '本', 800, 0, 0.3, [15, 30], [1, 2]),
  ]
  const out = []
  let id = 900000000
  for (let d = 1100; d >= 1; d--) {
    const day = addDays(today, -d), date = dayKey(day), wk = day.getDay() === 0 || day.getDay() === 6
    for (const m of mats) {
      if (d > m.from || d < m.to || R() > m.p * (wk ? 1.2 : 1)) continue
      const min = Math.round(m.mins[0] + R() * (m.mins[1] - m.mins[0]))
      const hh = wk ? 9 + Math.floor(R() * 10) : R() < 0.5 ? 6 + Math.floor(R() * 2) : 20 + Math.floor(R() * 3)
      out.push({ record_id: ++id, date, start_time: `${String(hh).padStart(2, '0')}:${String(Math.floor(R() * 60)).padStart(2, '0')}:00`, material_code: m.code, material_title: m.title, material_type: m.type,
        duration_sec: min * 60, amount: Math.round(m.amt[0] + R() * (m.amt[1] - m.amt[0])), unit: m.unit, comment: R() < 0.15 ? ['集中できた', '眠かった', '通勤中', '復習多め', '新しい章'][Math.floor(R() * 5)] : '', recorded_at: null })
    }
  }
  return out
}

// 世の中の予定（架空の例。日付は今日からの相対）
function demoWorld() {
  const k = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const w = (n, category, title, extra = {}) => ({ id: uuid(), category, title, start_date: k(n), end_date: null, start_time: null, end_time: null, location: '', url: '', org: '', summary: '', importance: 2, certainty: 'confirmed', recur: '', source: 'auto', external_key: `demo:${category}:${n}`, hidden: false, updated_at: new Date().toISOString(), ...extra })
  return [
    w(3, 'politics', '（例）中央銀行の金融政策決定会合', { end_date: k(4), org: '中央銀行', summary: '金利の見通しが変わると為替・株価に影響', importance: 3 }),
    w(12, 'politics', '（例）主要国首脳会議', { end_date: k(14), location: '海外', summary: 'エネルギー・安全保障・AI の規制が議題に上りそう', importance: 3 }),
    w(40, 'politics', '（例）大統領選挙', { importance: 3, certainty: 'expected' }),
    w(6, 'ai', '（例）クラウド大手の年次カンファレンス', { end_date: k(9), org: 'クラウド大手', location: 'ラスベガス／オンライン', summary: '生成 AI の新サービス・自社チップの発表が見込まれる', importance: 3 }),
    w(20, 'ai', '（例）半導体メーカーの決算発表', { start_time: '06:20', org: '半導体メーカー', summary: 'データセンター向けの売上が AI 投資の温度感を示す' }),
    w(60, 'ai', '（例）検索大手の開発者会議', { end_date: k(61), start_time: '02:00', org: '検索大手', certainty: 'expected', importance: 3 }),
    w(8, 'learn', '（例）生成 AI 活用セミナー（オンライン）', { start_time: '19:00', end_time: '20:30', location: 'オンライン', importance: 1 }),
    w(25, 'learn', '（例）宇宙ビジネス展示会', { end_date: k(27), location: '東京ビッグサイト', summary: '衛星データ・ロケットの展示' }),
    w(18, 'people', '友人Aの誕生日', { start_date: `1985-${k(18).slice(5)}`, recur: 'yearly', source: 'manual', external_key: null }),
    w(33, 'people', 'いとこの結婚式', { start_time: '11:00', location: '横浜', source: 'manual', external_key: null, importance: 3, countdown: true }),
    w(-20, 'mine', '給料日', { start_date: `${k(0).slice(0, 7)}-25`, recur: 'monthly', source: 'manual', external_key: null, countdown: true }),
    w(-20, 'mine', '家計の締め・月次の振り返り', { start_date: `${k(0).slice(0, 7)}-01`, recur: 'monthly_end', source: 'manual', external_key: null, countdown: true }),
  ]
}

// 保険・保障（架空）
function demoPolicies(risks) {
  const rid = re => risks.filter(r => re.test(r.title)).map(r => r.id)
  const base = { archived: false, account_id: null, note: '' }
  return [
    { ...base, id: uuid(), name: '収入保障保険（65歳まで）', insurer: 'サンプル生命', type: 'income', insured: '本人', beneficiary: '配偶者', death_benefit: 3000, hospital_daily: null, other_benefits: '亡くなったとき・高度障害のとき、65歳まで毎月15万円を受け取る（一括なら約3,000万円）', premium: 3800, premium_freq: 'monthly', paid_until: '2046-03-31', coverage_end: '2046-03-31', surrender_value: null, risk_ids: rid(/亡くなる/) },
    { ...base, id: uuid(), name: '医療保険（終身）', insurer: 'サンプル損保', type: 'medical', insured: '本人', beneficiary: '本人', death_benefit: null, hospital_daily: 5000, surgery_benefit: 10, cancer_lump: 100, illness_lump: 50, extra_types: ['cancer'], other_benefits: '先進医療特約（通算2,000万円まで）・三大疾病の一時金は1回限り', premium: 2900, premium_freq: 'monthly', paid_until: '2046-03-31', coverage_end: null, surrender_value: null, risk_ids: rid(/病気・ケガ|健康寿命/) },
    { ...base, id: uuid(), name: '火災保険・地震保険（自宅）', insurer: 'サンプル損保', type: 'earthquake', insured: '自宅', beneficiary: '本人', death_benefit: null, hospital_daily: null, damage_benefit: 2500, liability_benefit: 10000, extra_types: ['fire', 'liability'], other_benefits: '建物2,000万円・家財500万円・地震保険は火災の50%・個人賠償責任特約1億円', premium: 48000, premium_freq: 'yearly', paid_until: null, coverage_end: `${new Date().getFullYear() + 1}-03-31`, surrender_value: null, risk_ids: rid(/地震|事故・賠償/) },
    { ...base, id: uuid(), name: '自動車保険', insurer: 'サンプル損保', type: 'auto', extra_types: ['accident'], insured: '本人・家族', beneficiary: '本人', death_benefit: 3000, disability_benefit: 3000, hospital_daily: null, damage_benefit: 180, liability_benefit: null, other_benefits: '対人・対物は無制限。人身傷害3,000万円（死亡・後遺障害）・車両保険180万円', premium: 62000, premium_freq: 'yearly', paid_until: null, coverage_end: `${new Date().getFullYear() + 1}-06-30`, surrender_value: null, risk_ids: rid(/事故・賠償/) },
    { ...base, id: uuid(), name: '個人年金保険（10年確定）', insurer: 'サンプル生命', type: 'pension', insured: '本人', beneficiary: '本人', death_benefit: null, hospital_daily: null, pension_yearly: 60, pension_start_age: 65, pension_years: 10, other_benefits: '受け取り前に亡くなったときは払込保険料相当額', premium: 15000, premium_freq: 'monthly', paid_until: '2046-03-31', coverage_end: null, surrender_value: 280, risk_ids: rid(/老後|長生き/) },
  ]
}

// スマホ（ログ分析）のサンプル：アプリの開閉の記録（日 × アプリに集計したもの）・スクリーンタイムの週の値・モバイル通信量。すべて架空の値
// 週の値は日曜はじまり。いちばん最近の週はまだ入れていない設定（お知らせと、開閉の記録で補う表示を見られるように）
export function buildPhoneDemo() {
  const R = rng(31), today = startOfDay(new Date())
  const APPS = [['YouTube', 42, 9], ['X', 28, 22], ['Instagram', 22, 14], ['LINE', 18, 30], ['TikTok', 12, 5]]
  const phoneDaily = []
  for (let d = 120; d >= 0; d--) {
    const day = addDays(today, -d), wd = day.getDay(), weekend = wd === 0 || wd === 6
    const busy = d < 21 ? 1.25 : 1 // 直近3週間は忙しく、夜にスマホを見る時間が増えた設定
    const part = d === 0 ? 0.6 : 1  // 今日はまだ途中
    for (const [app, base, opens] of APPS) {
      const m = base * (weekend ? 1.5 : 1) * busy * part * (0.6 + R() * 0.8)
      if (m < 2) continue
      phoneDaily.push({ day: dayKey(day), app, minutes: Math.round(m * 10) / 10, opens: Math.max(1, Math.round(opens * part * (0.6 + R() * 0.8))) })
    }
  }
  // 最近受け取った記録（新しい順）
  const phoneEvents = []
  let t = new Date(); t.setMinutes(t.getMinutes() - 7)
  for (const [app, len, gap] of [['LINE', 2, 25], ['X', 6, 40], ['YouTube', 18, 70], ['Instagram', 4, 15], ['LINE', 1, 30], ['X', 5, 0]]) {
    phoneEvents.push({ app, event: 'close', at: t.toISOString() })
    t = new Date(t.getTime() - len * 6e4); phoneEvents.push({ app, event: 'open', at: t.toISOString() })
    t = new Date(t.getTime() - gap * 6e4)
  }
  // スクリーンタイムの週の値（手入力の形）
  const sun = addDays(today, -today.getDay())
  const ld_screen_time_weeks = []
  for (let i = 17; i >= 2; i--) {
    const ws = addDays(sun, -7 * i), busy = i <= 4 ? 1.2 : 1
    const daily = (250 + R() * 70) * busy
    const apps = [['YouTube', 0.2], ['X', 0.14], ['Safari', 0.12], ['Instagram', 0.1], ['LINE', 0.09]].map(([name, r]) => ({ name, min: Math.round(daily * 7 * r * (0.85 + R() * 0.3)) }))
    ld_screen_time_weeks.push({ id: uuid(), week_start: dayKey(ws), total_min: Math.round(daily * 7), apps, pickups: Math.round(85 + R() * 30), notifications: Math.round(70 + R() * 50), memo: i === 3 ? '出張の週。移動中に動画を見すぎた' : '' })
  }
  // モバイル通信量（月の値）。20GB の架空のプラン、旅行の月は多め
  const ld_mobile_data_months = []
  for (let i = 13; i >= 1; i--) {
    const m = new Date(today.getFullYear(), today.getMonth() - i, 1)
    const trip = m.getMonth() === 7 ? 1.8 : 1
    ld_mobile_data_months.push({ id: uuid(), month: dayKey(m), used_gb: Math.round((6 + R() * 6) * trip * 10) / 10, cap_gb: 20, memo: trip > 1 ? '夏の旅行でテザリング' : '' })
  }
  return { phoneDaily, phoneEvents, ld_screen_time_weeks, ld_mobile_data_months }
}

// 日記（架空の居場所とメモ）。場所は直近5年分、その前の2年は「写真だけ」の日がまばらにある。旅の記録の日は、その旅の場所にする
export function buildDiaryDemo(d = {}) {
  const R = rng(1201), pick = a => a[Math.floor(R() * a.length)]
  const today = startOfDay(new Date()), Y = today.getFullYear(), todayK = dayKey(today)
  const HOME = '東京都杉並区', WORK = '東京都港区'
  const NEAR = ['東京都新宿区', '東京都渋谷区', '東京都世田谷区', '東京都武蔵野市', '東京都中野区', '東京都練馬区', '東京都三鷹市', '神奈川県川崎市中原区']
  const FAR = [['神奈川県鎌倉市', 48], ['埼玉県秩父市', 62], ['千葉県木更津市', 50], ['山梨県南都留郡富士河口湖町', 85], ['栃木県日光市', 118], ['静岡県熱海市', 92]]
  const PREF = { 14: '神奈川県', 27: '大阪府', 47: '沖縄県' }
  const tripDays = new Map()
  for (const t of d.ld_trips || []) {
    if (t.status !== 'done' || !t.start_date) continue
    for (let x = new Date(t.start_date + 'T00:00'), i = 0; dayKey(x) <= (t.end_date || t.start_date) && i < 30; x = addDays(x, 1), i++) {
      const p = t.places?.[Math.min(i, (t.places?.length || 1) - 1)]
      if (p) tripDays.set(dayKey(x), `${PREF[Number(p.pref)] || ''}${p.name}`)
    }
  }
  // 海外（架空）：4年前の秋にパリ
  const paris = new Date(Y - 4, 9, 12)
  for (let i = 0; i < 5; i++) tripDays.set(dayKey(addDays(paris, i)), 'フランス・Paris（Ile-de-France）')
  const rows = []
  for (let x = new Date(Y - 6, 0, 1); dayKey(x) <= todayK; x = addDays(x, 1)) {
    const k = dayKey(x), y = x.getFullYear(), wd = x.getDay(), r = R()
    if (y < Y - 4) { if (r < 0.12) rows.push({ date: k, photos: 1 + Math.floor(R() * 8), source: '写真のみ（位置情報なし）' }); continue }
    const src = y >= Y - 2 ? 'タイムライン＋写真' : '写真の位置情報'
    const trip = tripDays.get(k)
    if (trip) { rows.push({ date: k, place: trip, route: trip, far_km: trip.startsWith('フランス') ? 9700 : 60 + Math.round(R() * 900), far_place: trip, transport: trip.startsWith('フランス') ? '飛行機・電車・徒歩' : '電車・徒歩', photos: 20 + Math.floor(R() * 80), source: src }); continue }
    if (r < 0.1) continue // 記録のない日
    if (wd >= 1 && wd <= 5 && r < 0.78) rows.push({ date: k, place: WORK, route: `${HOME} → ${WORK}`, home_work: '自宅・職場', far_km: 11, transport: '電車・徒歩', photos: Math.floor(R() * 3), source: src })
    else if (wd >= 1 && wd <= 5) rows.push({ date: k, place: HOME, route: HOME, home_work: '自宅', far_km: Math.round(R() * 2), transport: '徒歩', photos: Math.floor(R() * 2), source: src })
    else if (r < 0.2) { const [p, km] = pick(FAR); rows.push({ date: k, place: p, route: `${HOME} → ${p}`, far_km: km, far_place: p, transport: pick(['車', '電車・徒歩']), photos: 10 + Math.floor(R() * 50), source: src }) }
    else { const p = pick(NEAR); rows.push({ date: k, place: p, route: `${HOME} → ${p}`, home_work: '自宅', far_km: 3 + Math.round(R() * 15), transport: pick(['徒歩', '電車・徒歩', '自転車']), photos: 2 + Math.floor(R() * 20), source: src }) }
  }
  const MEMOS = [
    '長女の運動会。リレーで2人抜いて、本人より自分が泣きそうだった', '在宅勤務。昼休みに近所の公園を一周。銀杏が黄色い',
    '久しぶりに大学の友人と飲む。転職の話を聞いて刺激を受けた', '朝から雨。家で読書。読みかけの本を最後まで読んだ',
    '新しいプロジェクトのキックオフ。緊張したけど、なんとか話せた', '家族で鎌倉。大仏の中に入れると知って長男が大喜び',
    '健康診断。体重が去年より2kg減っていた。ランニングの成果？', '初めて10km走れた。ペースは遅いけど、完走できたのがうれしい',
    'パートナーと二人で映画。久しぶりにゆっくり話せた', '仕事でミス。上司に相談して、なんとか収まった。次は確認を2回',
    '大掃除。押し入れから昔の写真が出てきて、手が止まる', '資格試験の申し込みをした。あと3か月、毎朝30分',
    '父と電話。声が元気でほっとした', '長男が自転車の補助輪なしで乗れた', '一日中、子どもと公園。夕焼けがきれいだった',
    '同期の送別会。また一緒に働けたらいいね、と話した',
  ]
  const memoOn = (k, text) => { const i = rows.findIndex(r => r.date === k); if (i >= 0) rows[i].memo = text; else rows.push({ date: k, memo: text }) }
  MEMOS.forEach((m, i) => { const k = dayKey(addDays(today, -(9 + i * 53 + Math.floor(R() * 20)))); memoOn(k, m) })
  // 「過去の今日」に出るように、今日と同じ月日にもいくつか
  const md = todayK.slice(5)
  if (md !== '02-29') {
    memoOn(`${Y - 1}-${md}`, '朝いちばんに散歩。去年の今ごろは何をしていたかな、と思った')
    memoOn(`${Y - 2}-${md}`, '子どもたちと初めてのプラネタリウム。長女は最後まで起きていた')
    memoOn(`${Y - 4}-${md}`, '新しいチームに異動して1か月。少しずつ慣れてきた')
  }
  memoOn(dayKey(addDays(today, -1)), '仕事のあと、久しぶりにジムへ。体が重い')
  return rows.sort((a, b) => a.date.localeCompare(b.date))
}

// 価値観ワーク（架空）。夢・目標 → 価値観ワークの見本。デモのビジョン・価値観（家族・誠実・好奇心・健康・貢献）とそろえてある
function demoValueWork() {
  const now = new Date(), Y = now.getFullYear()
  let pos = 0
  const row = (kind, title, body, data, extra = {}) => ({ id: uuid(), kind, title, body, data, position: ++pos, ...extra })
  return [
    row('model', '祖父', '町の小さな工務店を営みながら、頼まれごとを断らなかった。誰にでも同じ態度で接し、約束の時間に遅れたことがない。', { who: 'near', wwtd: '目の前の人の役に立つことを、まず一つやる。損得は後で考える', values: ['誠実', '貢献', '信頼'] }),
    row('model', '前職の上司（Kさん）', '失敗した部下を責めず「次はどうする？」と聞く人だった。そのうえで、自分は誰よりも勉強していた。', { who: 'near', wwtd: '任せて、待つ。自分は学び続ける背中を見せる', values: ['思いやり', '成長', '学び'] }),
    row('model', '伊能忠敬', '50歳で家業を譲ってから天文学を学び、日本地図をつくった。始めるのに遅すぎることはないと教えてくれる。', { who: 'famous', wwtd: '年齢を理由にせず、いまから学び始める', values: ['好奇心', '挑戦', '学び'] }),
    row('values', '', '', {
      picked: ['家族', '誠実', '好奇心', '健康', '貢献', '信頼', '学び', '成長', '挑戦', '思いやり', '自由', 'ユーモア', '感謝', 'バランス', '経済的自由', '冒険'],
      kept: ['家族', '誠実', '好奇心', '健康', '貢献', '学び', '挑戦', '信頼', '自由', 'ユーモア'],
      notes: {
        家族: { meaning: '家族との時間と約束を、仕事と同じ重さで守る', live: 3 },
        誠実: { meaning: '言ったことはやる。できないことは早めに言う', live: 4 },
        好奇心: { meaning: '知らないことを面白がって、まず触ってみる', live: 4 },
        健康: { meaning: '眠る・動く・食べるを整えて、長く走れる体でいる', live: 2 },
        貢献: { meaning: '自分の経験で、誰かの挑戦を後押しする', live: 3 },
      },
    }),
    row('interview', '自分', '', { rel: 'self', date: dayKey(addDays(now, -50)), insight: '', values: [], answers: {
      strength: '段取りと、数字で整理すること', alive: '新しいことを調べて、人に説明しているとき', value: '約束を守ること', thanks: '', grow: '抱え込みすぎる', future: '独立して、小さな会社の経営を手伝っている' } }),
    row('interview', 'パートナー', '', { rel: 'family', date: dayKey(addDays(now, -45)), insight: '「人の話を聞いているときがいちばん楽しそう」は意外だった。自分では説明する側だと思っていた', values: ['家族', '好奇心', 'つながり'], answers: {
      strength: '最後まで投げ出さないところ。子どもにも同じように接してくれる', alive: '誰かの相談に乗って、一緒に考えているとき', value: '家族との約束。あと、ちゃんと説明すること', thanks: '仕事に復帰するとき、毎朝の送りを全部引き受けてくれた', grow: '疲れているのに「大丈夫」と言うところ', future: '若い人の相談に乗っていそう' } }),
    row('interview', '大学時代の友人', '', { rel: 'friend', date: dayKey(addDays(now, -38)), insight: '「面白がる力」と言われた。好奇心は昔から変わっていないらしい', values: ['好奇心', '冒険'], answers: {
      strength: 'なんでも面白がる力', alive: '旅先で、知らない店に入っていくとき', value: '筋を通すこと', thanks: '転職のとき、夜中まで話を聞いてくれた', grow: '', future: '何か新しいことを始めていそう' } }),
    row('circle', '毎朝30分の英語', '', { ring: 'influence', action: '6時に起きて、オーバーラッピングを1本' }),
    row('circle', '子どもの話を最後まで聞く', '', { ring: 'influence', action: '夕食のときはスマホを別の部屋に置く' }),
    row('circle', '健康診断の再検査を受ける', '', { ring: 'influence', action: '' }),
    row('circle', '会社の業績・方針', '', { ring: 'concern' }),
    row('circle', '景気と金利の先行き', '', { ring: 'concern' }),
    row('circle', '親の体調', '', { ring: 'concern' }),
    row('circle', 'AI で仕事がどう変わるか', '', { ring: 'concern' }),
    row('eulogy', '', '', {
      funeral: {
        family: '忙しくても、家族との約束は必ず守る人でした。子どもたちの「やってみたい」を、いつも一番に面白がってくれました',
        friend: 'いつも何かに夢中で、会うたびに新しい話を聞かせてくれた。困ったときに、黙って話を聞いてくれる友人でした',
        work: '若い人の挑戦を、最後まで信じて任せてくれる人でした。彼のおかげで、今の自分があるという人がたくさんいます',
        community: '',
      },
      epitaph: '人の挑戦を、いちばん近くで応援した人',
      gap: '家族の言葉は書けたのに、いまは平日ほとんど子どもと話せていない。地域の人のスピーチは何も浮かばなかった',
    }),
    row('role', 'パートナー', '', { ideal: 'いちばんの相談相手で、お互いの挑戦を応援し合う', goal: '月に1回、ふたりだけで食事に行く' }),
    row('role', '親', '', { ideal: '子どもが何でも話せる、いちばんの味方でいる', goal: '毎週土曜の朝は子どもと公園に行く' }),
    row('role', '仕事での役割', '', { ideal: 'メンバーの挑戦を任せて、待って、支えるリーダー', goal: 'メンバー全員と隔週で1on1を続ける' }),
    row('role', '子ども（親との関係）', '', { ideal: '両親が安心して暮らせるよう、近況をこまめに知っておく', goal: '' }),
    row('role', '自分自身（刃を研ぐ）', '', { ideal: '学び続け、健康で、機嫌よくいる', goal: '' }),
    row('sharpen', '', '', { body: '週3回のウォーキング、23時には寝る', mind: '月2冊の読書と、毎朝の英語', spirit: '日曜の夜に1週間をふりかえる', social: '月1回は友人と会う' }),
    ...[['締め切り直前の資料づくり', 1], ['子どもの急な発熱の対応', 1], ['毎朝の英語', 2], ['週末の家族の時間', 2], ['メンバーとの1on1', 2], ['ウォーキング', 2], ['定例会議の半分', 3], ['すぐ返さなくてよいメール', 3], ['寝る前の動画', 4], ['なんとなくのネットサーフィン', 4]]
      .map(([t, q]) => row('matrix', t, '', { q })),
    row('share', '', '', { now: { 1: 35, 2: 15, 3: 30, 4: 20 }, ideal: { 1: 25, 2: 40, 3: 20, 4: 15 }, note: '寝る前の動画をやめて、その30分を読書と英語に。定例会議は半分に減らせないか提案する' }),
    row('mission', '', '私は、家族・誠実・好奇心・健康・貢献を大切にし、学び続けて人の挑戦を面白がれる人であり続ける。\n自分の経験と知恵で、関わる人の挑戦を後押しする。\n迷ったときは、10年後の自分が誇れるほうを選ぶ。',
      { be: '学び続けて、人の挑戦を面白がれる人', do: '自分の経験と知恵で、関わる人の挑戦を後押しする', base: '10年後の自分が誇れるほう' }),
    row('mission_v', `${Y - 1}-12-30`, '家族を大切にし、仕事で成果を出し、健康でいる。', {}, { created_at: `${Y - 1}-12-30T03:00:00.000Z` }),
  ]
}

// 住宅ローン（架空）：7年前に 3,500万円・35年・変動。最近の利上げで金利が上がっている
export function demoLoan(accounts = []) {
  const Y = new Date().getFullYear()
  const acc = accounts.find(a => a.kind === 'loan')
  return {
    id: uuid(), name: '住宅ローン（変動）', bank: '〇〇ネット銀行', principal: 35000000, start_date: `${Y - 7}-03-25`, first_payment: `${Y - 7}-04-27`, months: 420, rule: '5y125',
    rates: [{ from: `${Y - 7}-04`, rate: 0.475 }, { from: `${Y - 1}-01`, rate: 0.725 }, { from: `${Y - 1}-07`, rate: 0.975 }, { from: `${Y}-07`, rate: 1.225 }],
    payments: [], actuals: [], prepays: [], scenarios: [{ id: uuid(), name: '1年で2%まで上がり、その後1.5%に', steps: [{ ym: `${Y + 1}-04`, rate: 1.6 }, { ym: `${Y + 1}-10`, rate: 2.0 }, { ym: `${Y + 3}-04`, rate: 1.75 }, { ym: `${Y + 3}-10`, rate: 1.5 }] }],
    scenario_id: 'flat', account_id: acc?.id || null, note: '', archived: false,
  }
}

// 持株会の月次と、資産の区分ごとの評価額・元本（架空）。d は既存のデモ（科目・残高・資産の月次）
export function buildMoneyExtraDemo(d) {
  const R = rng(23), id = () => uuid()
  const now = new Date()
  const ymOf = (y, m) => `${y}-${String(m).padStart(2, '0')}-01`
  // 持株会：3年分。毎月1万円・賞与月（6・12月）に2万円、奨励金10%、配当は3・9月に1株45円（税20.315%を引いて再投資）
  const espp = []
  let shares = 400, cost = 92, price = 2300, avgCostSum = 400 * 2300
  for (let i = 35; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1), y = dt.getFullYear(), m = dt.getMonth() + 1
    price = Math.round(price * (1 + (R() - 0.46) * 0.06))
    const contrib = 1, bonus = m === 6 || m === 12 ? 2 : 0, incentive = Math.round((contrib + bonus) * 0.1 * 100) / 100
    let divGross = 0, divTax = 0
    if (m === 3 || m === 9) { divGross = Math.round(shares * 45 / 100) / 100; divTax = Math.round(divGross * 0.20315 * 100) / 100 }
    const invest = contrib + bonus + incentive + (divGross - divTax)
    const bought = Math.round(invest * 10000 / price * 1000) / 1000
    shares = Math.round((shares + bought) * 1000) / 1000; cost += contrib + bonus; avgCostSum += invest * 10000
    espp.push({ id: id(), ym: ymOf(y, m), contrib, bonus: bonus || null, incentive, shares_bought: bought, shares_total: shares, avg_cost: Math.round(avgCostSum / shares), price, value: Math.round(shares * price / 100) / 100, div_gross: divGross || null, div_tax: divTax || null, div_reinvest: divGross ? Math.round((divGross - divTax) * 100) / 100 : null, note: '', source: 'manual' })
  }
  // 区分ごとの評価額（残高の記録から）と元本
  const acc = d.ld_accounts || [], bal = d.ld_balances || []
  const groupOf = a => (/持株/.test(a.name) ? 'espp' : a.kind === 'pension' ? 'dc' : a.kind === 'invest' || /MRF|証券口座/.test(a.name) ? 'invest' : a.kind === 'cash' ? 'cash' : null)
  const byYm = {}
  for (const b of bal) { const a = acc.find(x => x.id === b.account_id); const g = a && groupOf(a); if (!g) continue; const k = b.as_of.slice(0, 7); ((byYm[k] ||= {})[g] = (byYm[k][g] || 0) + Number(b.amount)) }
  const yms = Object.keys(byYm).sort()
  const book = []
  const costNow = { invest: (byYm[yms[0]]?.invest || 0) * 0.78, dc: (byYm[yms[0]]?.dc || 0) * 0.86 }
  const monthly = { invest: 10, dc: 2.3 }
  yms.forEach((k, i) => {
    const v = byYm[k]
    for (const g of ['invest', 'dc']) { if (i) costNow[g] += monthly[g]; book.push({ id: id(), ym: `${k}-01`, bucket: g, value: Math.round(v[g] * 10) / 10, cost: Math.round(costNow[g] * 10) / 10, flow: i ? monthly[g] : null, income: g === 'invest' ? Math.round((0.3 + R() * 0.3) * 100) / 100 : null, note: '', source: 'manual' }) }
    const e = espp.find(r => r.ym.slice(0, 7) === k)
    const ec = espp.filter(r => r.ym.slice(0, 7) <= k).reduce((x, r) => x + Number(r.contrib || 0) + Number(r.bonus || 0), 92)
    if (e) book.push({ id: id(), ym: `${k}-01`, bucket: 'espp', value: e.value, cost: Math.round(ec * 10) / 10, flow: Number(e.contrib || 0) + Number(e.bonus || 0), income: e.div_gross, note: '', source: 'manual' })
    book.push({ id: id(), ym: `${k}-01`, bucket: 'cash', value: Math.round(v.cash * 10) / 10, cost: Math.round(v.cash * 10) / 10, flow: null, income: null, note: '', source: 'manual' })
  })
  return { ld_espp_months: espp, ld_asset_book: book }
}

// LearnStock（別アプリ）のサンプル：学び → LearnStock 用
export function buildLearnStockDemo() {
  let seed = 23
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const topics = ['AIエージェント', 'AIの社会影響', '半導体', '金融政策', '宇宙', '歴史'].map((name, i) => ({ id: 't' + i, name, parent_id: null }))
  const all = [], stats = []
  for (let i = 0; i < 260; i++) all.push({ id: 'i' + i, source: ['日経', 'note', 'YouTube', 'arXiv', 'Google Drive'][Math.floor(R() * 5)], kind: 'article', status: 'ready', captured_at: day(Math.floor(R() * 120)) + 'T09:00:00Z', topic_ids: [topics[Math.floor(R() * 6)].id] })
  for (let i = 119; i >= 0; i--) { const on = R() > 0.25, c = on ? Math.floor(R() * 25) : 0; stats.push({ day: day(i), xp: on ? Math.floor(80 + R() * 400) : 0, items_consumed: on ? Math.floor(R() * 6) : 0, items_read: on ? Math.floor(R() * 4) : 0, cards_reviewed: c, cards_correct: Math.floor(c * 0.7), terms_added: on ? Math.floor(R() * 30) : 0, creations: 0 }) }
  const titles = ['AIエージェントに仕事を任せる組織の作り方', '中央銀行デジタル通貨の最新動向', '半導体サプライチェーンの地図', '生成AIと著作権：論点の整理', '宇宙ビジネスの10年', 'LLM の推論コストはどこまで下がるか']
  const recent = titles.map((title, i) => ({ id: 'r' + i, title, url: 'https://example.com/' + i, source: ['日経', 'note', 'YouTube'][i % 3], kind: i % 3 === 2 ? 'video' : 'article', status: i ? 'ready' : 'queued', captured_at: day(i) + 'T08:00:00Z', importance: 3 + (i % 3), tldr: i ? `${title}を3行で要約したサンプルです。` : null }))
  const terms = [['A2A', 'エージェント間の通信の決まりごと'], ['CBDC', '中央銀行デジタル通貨'], ['RAG', '検索して答える仕組み'], ['オープンウェイト', '重みが公開されたモデル'], ['HBM', '広帯域メモリ']].map(([name, meaning_ja], i) => ({ id: 'w' + i, name, kind: 'term', meaning_ja, definition: `${name}の説明（サンプル）`, starred: i === 0, created_at: day(i) }))
  const feed = [{ id: 'f0', title: '注目記事のサンプル', url: 'https://example.com/f', importance: 5, digest: 'フィードから見つけた重要な記事の要約（サンプル）', published_at: day(1), status: 'new', created_at: day(1) }]
  return { stats, all, recent, topics, terms, nTerms: 2448, nCards: 8958, feed }
}
