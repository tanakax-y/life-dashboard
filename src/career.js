// キャリア：質問票・ワークシートの定義と、採点・保存・セカンドキャリアの試算
// 質問はどれも、出典の考え方を参考にこのアプリ用に自分の言葉で書き起こしたもの（原典の質問文は載せていない）
import { todayKey, avg, round, ageAt, uuid, keyToDate, daysBetween } from './lib.js'
import { S, api } from './store.js'
import { computeSim } from './derived.js'

export const T = 'ld_career_items'

/* ================= 保存（ld_career_items） =================
   kind: sheet（ワークシートの答え。title がシートの名前）・check（質問票の回答。title が質問票の名前、data.day が回答日）
         asset（キャリア資産）・action（行動計画 What/Why/How）・change（変えたいこと）・scenario（セカンドキャリアの案） */
export const itemsOf = (s, kind) => (s[T] || []).filter(r => r.kind === kind)
export const sheetOf = (s, key) => (s[T] || []).find(r => r.kind === 'sheet' && r.title === key)?.data || {}
export function saveSheet(key, patch) {
  const row = (S[T] || []).find(r => r.kind === 'sheet' && r.title === key)
  if (row) return api.update(T, row.id, { data: { ...row.data, ...patch } })
  return api.add(T, { kind: 'sheet', title: key, data: patch })
}
const byDay = (a, b) => (a.data.day > b.data.day ? 1 : a.data.day < b.data.day ? -1 : 0)
export const checksOf = (s, key) => itemsOf(s, 'check').filter(r => r.title === key).sort(byDay)
export const latestCheck = (s, key) => { const l = checksOf(s, key); return l[l.length - 1] || null }
export function scoreCheck(inst, answers) {
  const out = {}
  for (const d of inst.dims) { const xs = inst.items.filter(i => i.dim === d.key).map(i => answers[i.id]).filter(v => v != null); out[d.key] = xs.length ? round(avg(xs), 2) : null }
  return out
}
// 同じ日にもう一度答えたら、その日の記録を上書きする
export function saveCheck(inst, answers, note = '') {
  const data = { day: todayKey(), answers, scores: scoreCheck(inst, answers), note }
  const same = checksOf(S, inst.key).find(r => r.data.day === data.day)
  return same ? api.update(T, same.id, { data }) : api.add(T, { kind: 'check', title: inst.key, data })
}
// 点の高い順（同点は定義の順）
export const rankDims = (inst, scores) => inst.dims.filter(d => scores?.[d.key] != null).sort((a, b) => scores[b.key] - scores[a.key] || inst.dims.indexOf(a) - inst.dims.indexOf(b))
export const answeredCount = (inst, answers = {}) => inst.items.filter(i => answers[i.id] != null).length

/* ================= 質問票 =================
   1〜5 で答える。dims の色は系列色を決まった順に使う（--s1 から） */
const AGREE = ['まったく違う', 'あまり違う', 'どちらとも', 'やや当てはまる', 'とても当てはまる']
const ABLE = ['苦手', 'やや苦手', 'ふつう', '得意', 'いちばんの強み']
const WANT = ['やりたくない', 'あまり', 'どちらとも', 'ややしたい', 'ぜひしたい']
const STRONG = ['まだ弱い', 'やや弱い', 'ふつう', 'やや強い', 'とても強い']
const q = (dim, ...texts) => texts.map(text => ({ dim, text }))
const mk = (key, def, groups) => ({ key, ...def, items: groups.flat().map((x, i) => ({ id: `${key}${i + 1}`, ...x })) })

export const CHECKS = {
  anchor: mk('anchor', {
    title: 'キャリア・アンカー', short: 'アンカー',
    sub: '仕事でどうしても手放したくないもの（錨＝いかり）。上位の1〜2つが、仕事選びの軸になります',
    source: '参考：E.H.シャイン「キャリア・アンカー」の8つの分類。質問はこのアプリ独自の言い回しで、原典の自己診断とは別物です',
    scale: AGREE, chart: 'radar',
    dims: [
      { key: 'tf', label: '専門を極める', desc: 'ある分野の腕と専門性を磨き続けたい', fit: '専門職・顧問・講師・技術アドバイザー' },
      { key: 'gm', label: '組織を率いる', desc: '人と組織をまとめて大きな成果を出したい', fit: '経営幹部・事業責任者・地方企業の経営参画' },
      { key: 'au', label: '自分のやり方で', desc: '進め方や時間を自分で決めたい', fit: 'フリーランス・業務委託・複業' },
      { key: 'se', label: '安心・安定', desc: '先の見通しと、安定した収入・雇用を大切にしたい', fit: '再雇用・公的機関・安定した組織での専門職' },
      { key: 'ec', label: '新しく生み出す', desc: '自分のアイデアで事業や商品を起こしたい', fit: '起業・新規事業・スモールビジネス' },
      { key: 'sv', label: '人や社会の役に立つ', desc: '誰かの暮らしや社会をよくしている実感がほしい', fit: 'NPO・教育・医療福祉・地域の仕事' },
      { key: 'ch', label: '難題に挑む', desc: '難しい問題ほど燃える。勝ち目の薄い挑戦に惹かれる', fit: '再建・立ち上げ・プロジェクト型の仕事' },
      { key: 'ls', label: '暮らしとの両立', desc: '家族や自分の時間と、仕事とのバランスを大切にしたい', fit: '時間や場所を選べる働き方・地方移住' },
    ],
  }, [
    q('tf', 'ある分野で「この人に聞けば間違いない」と言われる存在でいたい', '専門から離れる昇進なら、断るかもしれない', '腕を磨き続けられる仕事に、いちばん満足を感じる'),
    q('gm', '人や組織をまとめて、大きな成果を出すことにやりがいを感じる', 'いずれは組織全体の責任を負う立場に就きたい', 'いろいろな部署の力を束ねて決める役割が向いている'),
    q('au', '仕事の進め方や時間は、できるだけ自分で決めたい', '細かい指示や規則に縛られると、力が出ない', '収入が多少減っても、自由に働けるほうを選ぶ'),
    q('se', '先の見通しが立つ、安定した仕事や職場を大切にしたい', '収入や雇用が安定していることは、仕事選びで外せない', '大きく環境が変わる異動や転居は、できれば避けたい'),
    q('ec', '自分のアイデアで、新しい事業や商品を立ち上げたい', '自分の名前で何かを生み出し、世に残したい', 'リスクがあっても、自分で事業を起こすことに惹かれる'),
    q('sv', '人や社会の役に立っている実感が、働く理由の中心にある', '自分の価値観に合わない仕事なら、条件がよくても選ばない', '誰かの暮らしをよくする仕事なら、多少の負担はいとわない'),
    q('ch', '難しい問題ほど、燃えてくる', '勝ち目が薄い挑戦に、あえて挑みたくなる', '簡単にこなせる仕事が続くと、すぐに退屈する'),
    q('ls', '家族や自分の時間と、仕事とのバランスを何より大切にしたい', '暮らしの事情に合わせて、働き方を変えられることが大事だ', '仕事だけで自分の人生を語られたくない'),
  ]),
  riasec: mk('riasec', {
    title: '興味のタイプ（RIASEC）', short: '興味',
    sub: 'どんな活動にわくわくするか。上位3つの頭文字が「興味のコード」になり、合う仕事の環境の目安になります',
    source: '参考：J.L.ホランドの6つの興味のタイプ（六角形モデル）。質問はこのアプリ独自で、職業を決める診断ではありません',
    scale: WANT, chart: 'radar',
    dims: [
      { key: 'R', label: '現実的（R）', short: 'R 現実的', desc: 'ものづくり・機械・からだを動かす', fit: '技術・製造・農業・現場の仕事' },
      { key: 'I', label: '研究的（I）', short: 'I 研究的', desc: '調べる・分析する・深く考える', fit: '研究・分析・データ・専門職' },
      { key: 'A', label: '芸術的（A）', short: 'A 芸術的', desc: '表現する・新しいものをつくる', fit: '企画・デザイン・文章・発信' },
      { key: 'S', label: '社会的（S）', short: 'S 社会的', desc: '教える・支える・人を助ける', fit: '教育・人材育成・医療福祉・相談' },
      { key: 'E', label: '企業的（E）', short: 'E 企業的', desc: '人を動かす・率いる・交渉する', fit: '経営・営業・事業開発・起業' },
      { key: 'C', label: '慣習的（C）', short: 'C 慣習的', desc: '整える・正確に進める・管理する', fit: '経理・事務・品質・管理部門' },
    ],
  }, [
    q('R', '機械や道具を使って、ものを作ったり直したりする', '屋外や現場で、からだを動かして働く', '手を動かして、形のある成果を出す'),
    q('I', 'データや仕組みを調べて、原因を突き止める', '難しい理論や新しい知識を、深く学ぶ', '仮説を立てて、確かめる'),
    q('A', '文章・デザイン・音楽などで表現する', '決まった型にとらわれず、新しいアイデアを形にする', '感性を活かして、人の心を動かすものを作る'),
    q('S', '人の相談に乗ったり、教えたりする', 'チームや地域で、人の成長を支える', '困っている人の役に立つ'),
    q('E', '人を説得して、物事を前に進める', '目標を掲げて、組織やプロジェクトを率いる', '商売や交渉で、成果を競う'),
    q('C', '数字や書類を、正確に整理する', '決まった手順で、着実に仕事を進める', '計画やルールを整えて、ミスを防ぐ'),
  ]),
  adapt: mk('adapt', {
    title: 'キャリア・アダプタビリティ', short: '適応力',
    sub: '変化に合わせてキャリアを組み立て直す力を、4つの面で見ます',
    source: '参考：M.L.サビカス「キャリア・アダプタビリティ」の4つの次元（関心・統制・好奇心・自信）。質問はこのアプリ独自',
    scale: STRONG, chart: 'radar',
    dims: [
      { key: 'concern', label: '関心（先を見る）', desc: '将来に目を向け、準備する', tip: '1年後・3年後の自分を書き出し、今月やることを1つ決める' },
      { key: 'control', label: '統制（自分で決める）', desc: 'キャリアを自分のものとして決める', tip: '小さな選択を自分で決める。迷ったら判断の基準を書き出す' },
      { key: 'curiosity', label: '好奇心（可能性を探る）', desc: 'いろいろな選択肢を探る', tip: '違う職種・業界の人の話を、月に1回聞きにいく' },
      { key: 'confidence', label: '自信（やり遂げる）', desc: '壁を越えられると信じる', tip: '乗り越えた経験を3つ書き出す。小さな成功を積む' },
    ],
  }, [
    q('concern', '数年先の自分の働き方を考えることがある', 'いまの選択が将来どうつながるかを意識している', 'これから必要になる準備に、すでに手をつけている'),
    q('control', 'キャリアのことは、最終的に自分で決めると思っている', '迷っても、自分で判断して動ける', 'うまくいかないとき、人のせいにせず次の手を考える'),
    q('curiosity', 'いまと違う仕事や働き方に興味がある', '新しい分野の人や情報に、自分から触れにいく', '自分にどんな選択肢があるか、調べることがある'),
    q('confidence', '新しいことでも、学べばできるようになると思える', '壁にぶつかっても、乗り越えられると思える', 'これまでの経験は、次の場所でも活きると思える'),
  ]),
  assets: mk('assets', {
    title: '見えない資産', short: '見えない資産',
    sub: 'お金のように目には見えないけれど、長い人生を支える3つの資産。弱いところが、いま手を入れる場所です',
    source: '参考：L.グラットン、A.スコット『LIFE SHIFT』の無形資産（生産性資産・活力資産・変身資産）。質問はこのアプリ独自',
    scale: STRONG, chart: 'bars',
    dims: [
      { key: 'prod', label: '生産性資産', desc: 'スキル・知識・評判・仕事仲間。稼ぐ力', tip: '市場で通用するスキルを1つ決め、学ぶ時間を毎週とる（学びのロードマップへ）' },
      { key: 'vital', label: '活力資産', desc: '健康・家族やパートナーとの関係・友人。元気の源', tip: '睡眠と運動を整え、家族や友人と過ごす時間を予定に入れる' },
      { key: 'trans', label: '変身資産', desc: '自分を知ること・多様な人とのつながり・新しい経験に開かれていること。移る力', tip: '社外の集まりに顔を出し、小さく試す（複業・ボランティア・学び直し）' },
    ],
  }, [
    q('prod', '社外でも通用するスキルや知識がある', '仕事の実績や評判を、人に示せる', '仕事で助け合える仲間や人脈がある', '学び直しの時間を、定期的にとれている'),
    q('vital', '心身ともに健康で、体力に自信がある', '家族やパートナーとの関係が良好だ', '仕事以外に、元気をもらえる友人や居場所がある', '疲れをためずに、きちんと休めている'),
    q('trans', '自分が何を大切にしているか、よく分かっている', '会社の外にも、いろいろな人とのつながりがある', '新しい経験に、自分を開いておける', 'これまでに、環境を大きく変えた経験がある'),
  ]),
  happen: mk('happen', {
    title: '偶然を活かす力', short: '偶然を活かす',
    sub: 'キャリアの多くは予想外の出来事で決まります。偶然をチャンスに変える5つの行動のくせを見ます',
    source: '参考：J.D.クランボルツ「計画的偶発性理論」の5つの行動特性（好奇心・持続性・柔軟性・楽観性・冒険心）。質問はこのアプリ独自',
    scale: AGREE, chart: 'bars',
    dims: [
      { key: 'cur', label: '好奇心', desc: '新しいことに目を向ける', tip: '興味をもったら、その週のうちに1つ調べるか試す' },
      { key: 'per', label: '持続性', desc: 'うまくいかなくても続ける', tip: '目標を小さく区切り、続けた日を記録する' },
      { key: 'flx', label: '柔軟性', desc: '状況に合わせてやり方を変える', tip: '「こうあるべき」を1つ手放してみる' },
      { key: 'opt', label: '楽観性', desc: '機会はきっと来ると考える', tip: '予想外だった出来事が、あとで役立った経験を思い出す' },
      { key: 'risk', label: '冒険心', desc: '結果が分からなくても動く', tip: '失っても困らない範囲で、小さな挑戦を1つ決める' },
    ],
  }, [
    q('cur', '興味をもったことは、まず調べたり試したりする', '専門外の話にも、面白さを見つけられる'),
    q('per', 'うまくいかなくても、簡単にはあきらめない', 'すぐに成果が出なくても、続けられる'),
    q('flx', '予定が変わっても、気持ちを切り替えられる', 'こだわりを手放して、やり方を変えられる'),
    q('opt', '新しい機会は、きっと自分にも来ると思える', '予想外の出来事も、チャンスになりうると考える'),
    q('risk', '結果が分からなくても、やってみる', '失敗しても学べるなら、挑戦を選ぶ'),
  ]),
  transition: mk('transition', {
    title: '移る準備（4S）', short: '移る準備',
    sub: '転職・独立・定年後など、大きく移るときの備えを4つの面で点検します',
    source: '参考：N.K.シュロスバーグの転機を乗り越えるための「4S」（状況・自己・支援・戦略）。質問はこのアプリ独自',
    scale: AGREE, chart: 'bars',
    dims: [
      { key: 'sit', label: '状況', desc: '時期や理由を選べるか・ほかの負担', tip: '移る時期の候補と、重なりそうな負担（介護・住宅・教育費）を年表に並べる' },
      { key: 'self', label: '自己', desc: '前向きさ・お金と健康の余裕', tip: '生活費の何か月分の蓄えがあるかを確かめる（お金のシミュレーションへ）' },
      { key: 'sup', label: '支援', desc: '家族・相談相手・社外のつながり', tip: '家族と話す場をつくる。相談できる先輩や専門家を1人見つける' },
      { key: 'str', label: '戦略', desc: '具体的な行動・代わりの案・ストレスへの対処', tip: '行動計画に What/Why/How で書き、代わりの案も1つ用意する' },
    ],
  }, [
    q('sit', '移る時期や理由を、自分で選べる見込みがある', '同時に抱える大きな負担（介護・住宅・教育費など）は少ない', '変化がどのくらい続くか、見通せている'),
    q('self', '変化に前向きに向き合える', '移ったあとの自分の役割を、イメージできる', 'お金と健康に、ある程度の余裕がある'),
    q('sup', '家族が、自分の変化を応援してくれる', '相談できる人（先輩・仲間・専門家）がいる', '紹介や情報をくれる、社外のつながりがある'),
    q('str', '必要な準備を、具体的な行動に分けている', 'うまくいかないときの、代わりの案がある', 'ストレスとうまく付き合う方法を持っている'),
  ]),
  portable: mk('portable', {
    title: 'ポータブルスキル', short: 'ポータブル',
    sub: '業種や職種が変わっても持ち運べる力。「仕事のし方」と「人との関わり方」の9つで見ます',
    source: '参考：厚生労働省「ポータブルスキル」（仕事のし方5要素・人との関わり方4要素）。説明はこのアプリで言い換えたもの',
    scale: ABLE, chart: 'bars',
    dims: [
      { key: 'p1', label: '現状の把握', group: '仕事のし方', desc: '課題を決めるために、情報を集めて分析できる' },
      { key: 'p2', label: '課題の設定', group: '仕事のし方', desc: '事業・組織・仕事の進め方などで、取り組むべき課題を立てられる' },
      { key: 'p3', label: '計画の立案', group: '仕事のし方', desc: '課題を解くための、実行できる計画を立てられる' },
      { key: 'p4', label: '課題の遂行', group: '仕事のし方', desc: '計画を、周りを巻き込みながら最後までやり切れる' },
      { key: 'p5', label: '状況への対応', group: '仕事のし方', desc: '予定外の出来事や変化に、柔軟に対処できる' },
      { key: 'p6', label: '社内対応', group: '人との関わり方', desc: '他部署や経営層の理解と協力を得られる' },
      { key: 'p7', label: '社外対応', group: '人との関わり方', desc: '顧客や取引先と利害を調整し、合意できる' },
      { key: 'p8', label: '上司対応', group: '人との関わり方', desc: '上司に、報告・相談や意見をうまく伝えられる' },
      { key: 'p9', label: '部下マネジメント', group: '人との関わり方', desc: 'メンバーの持ち味に合わせて任せ、育てられる' },
    ],
  }, ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9'].map((k, i) => [{ dim: k, text: ['課題を決めるために、情報を集めて分析する', '事業・組織・仕事の進め方などで、取り組むべき課題を立てる', '課題を解くための、実行できる計画を立てる', '計画を、周りを巻き込みながら最後までやり切る', '予定外の出来事や変化に、柔軟に対処する', '他部署や経営層の理解と協力を得る', '顧客や取引先と利害を調整し、合意する', '上司に、報告・相談や意見をうまく伝える', 'メンバーの持ち味に合わせて任せ、育てる'][i] }])),
  kiso: mk('kiso', {
    title: '社会人基礎力', short: '基礎力',
    sub: '年齢や仕事を問わず、人と働くための土台の力。3つの力・12の要素で見ます',
    source: '参考：経済産業省「人生100年時代の社会人基礎力」（前に踏み出す力・考え抜く力・チームで働く力）。説明はこのアプリで言い換えたもの',
    scale: ABLE, chart: 'bars',
    dims: [
      { key: 'k1', label: '主体性', group: '前に踏み出す力', desc: '言われなくても、自分から動く' },
      { key: 'k2', label: '働きかけ力', group: '前に踏み出す力', desc: '周りの人を巻き込む' },
      { key: 'k3', label: '実行力', group: '前に踏み出す力', desc: '目的を決めて、確実に行動する' },
      { key: 'k4', label: '課題発見力', group: '考え抜く力', desc: '現状を分析して、課題をはっきりさせる' },
      { key: 'k5', label: '計画力', group: '考え抜く力', desc: '解決までの道筋を描く' },
      { key: 'k6', label: '創造力', group: '考え抜く力', desc: '新しい価値を生み出す' },
      { key: 'k7', label: '発信力', group: 'チームで働く力', desc: '自分の意見を分かりやすく伝える' },
      { key: 'k8', label: '傾聴力', group: 'チームで働く力', desc: '相手の意見を丁寧に聴く' },
      { key: 'k9', label: '柔軟性', group: 'チームで働く力', desc: '違う意見や立場を理解する' },
      { key: 'k10', label: '情況把握力', group: 'チームで働く力', desc: '自分と周りの人や物事との関係をつかむ' },
      { key: 'k11', label: '規律性', group: 'チームで働く力', desc: 'ルールや約束を守る' },
      { key: 'k12', label: 'ストレスコントロール力', group: 'チームで働く力', desc: 'ストレスの原因に向き合い、対処する' },
    ],
  }, Array.from({ length: 12 }, (_, i) => [{ dim: `k${i + 1}`, text: null }])),
}
// 社会人基礎力は要素の説明をそのまま問いにする
for (const it of CHECKS.kiso.items) it.text = CHECKS.kiso.dims.find(d => d.key === it.dim).desc
export const CHECK_KEYS = Object.keys(CHECKS)
export const riasecCode = scores => rankDims(CHECKS.riasec, scores).slice(0, 3).map(d => d.key).join('')

/* ================= ワークシート ================= */
// キャリア構成インタビュー（5つの質問）
export const INTERVIEW = [
  { key: 'model', q: '子どもの頃（6歳前後）に憧れた人は？　実在でも、物語の登場人物でも。その人のどこに惹かれましたか', reveals: 'なりたい自分の姿', ph: '例：『〇〇』の主人公。仲間を信じて、最後まで投げ出さないところ' },
  { key: 'media', q: 'いま定期的に見ている雑誌・番組・サイト・動画は？　どこが好きですか', reveals: '居心地のいい場・環境', ph: '例：ビジネス系の対談番組。現場の人の話が聞けるところ' },
  { key: 'story', q: 'いま好きな本や映画の物語は？　あらすじを人に話すように書いてみてください', reveals: 'これからの筋書き', ph: '例：落ちこぼれのチームが、新しいリーダーのもとで立て直していく話' },
  { key: 'motto', q: '好きな言葉・座右の銘は？', reveals: 'いまの自分への助言', ph: '例：やってみなはれ' },
  { key: 'memory', q: '思い出せるいちばん古い記憶は？（できれば3つ）　そのときの気持ちと、新聞の見出しのような一言もつけてください', reveals: 'いま向き合っているテーマ', ph: '例：弟と迷子になり、手を引いて家まで帰った。「6歳、弟を守って帰還」', note: 'つらい記憶に触れることもあるので、無理に書かなくて大丈夫です' },
]
// 働く目的（何のために働くか）
export const WORK_PURPOSES = [
  ['living', '生活の糧（収入）'], ['growth', '成長・学び'], ['contrib', '人や社会への貢献'], ['bond', '仲間・つながり'],
  ['express', '自己表現・創造'], ['recog', '認められること'], ['freedom', '自由・裁量'], ['challenge', '挑戦・達成感'],
]
// 価値観カード
export const VALUE_CARDS = [
  '家族', '健康', '成長', '挑戦', '安定', '自由', '収入', '社会貢献', '専門性', '創造性', '仲間', '評価されること',
  '影響力', '誠実', '学び続けること', '趣味・余暇', '地域とのつながり', '冒険', '美しさ', '秩序', '自立', '多様性',
  'リーダーシップ', '安心', '楽しさ', '意味・使命', '感謝', '柔軟な働き方', '名誉', '伝統', '自然・環境', 'スピード',
]
// 在りたい姿（3〜5年後）
export const VISION_Q = [
  { key: 'role', q: 'どんな仕事・役割をしていますか', ph: '例：事業会社で新規事業の責任者。週1日は社外のスタートアップを手伝っている' },
  { key: 'day', q: 'どんな1日を過ごしていますか', ph: '例：朝は学びの時間、昼は現場、夜は家族と夕食' },
  { key: 'with', q: '誰と、どこで働いていますか', ph: '例：社内外の混成チームと。週2日は在宅' },
  { key: 'money', q: '収入と働き方は？', ph: '例：いまと同じくらい。時間の3割は自分で選んだ仕事' },
  { key: 'said', q: '周りからどんな人だと言われていますか', ph: '例：「新しいことを形にする人」' },
]
// 人生100年時代の社会人基礎力：3つの視点
export const KISO_VIEWS = [
  ['purpose', '目的：どのように活躍したいか', '例：会社の外でも通用する「事業を立て直す人」として、70歳まで働く'],
  ['learn', '学び：何を学ぶか', '例：AI・データの使い方と、英語'],
  ['integ', '統合：経験や力をどう組み合わせるか', '例：財務の知識 × 現場の経験 × AI で、中小企業の経営を手伝う'],
]
export const CHANGE_TYPES = [['stop', 'やめる'], ['less', '減らす'], ['keep', '続ける'], ['more', '増やす'], ['start', '始める']]
export const ACTION_STATUS = [['todo', '未着手'], ['doing', '進行中'], ['done', '完了']]

/* ================= キャリア資産（社内／社外 × ワーク／ライフ） ================= */
export const QUADS = [
  { key: 'in-work', side: 'in', area: 'work', label: '社内 × ワーク', ex: '社内での専門・実績・評価、社内の人脈、任された役割' },
  { key: 'out-work', side: 'out', area: 'work', label: '社外 × ワーク', ex: '業界の人脈、資格、社外での実績・発信、副業・顧問の経験' },
  { key: 'in-life', side: 'in', area: 'life', label: '社内 × ライフ', ex: '社内の友人・同期、部活やコミュニティ、使える制度（休職・学び直し支援）' },
  { key: 'out-life', side: 'out', area: 'life', label: '社外 × ライフ', ex: '家族・地域・趣味の仲間、健康、学校や地域での役割' },
]
export const ASSET_KINDS = [['skill', 'スキル・知識'], ['people', '人脈・仲間'], ['record', '実績・評判'], ['vital', '健康・活力'], ['place', '居場所・役割'], ['other', 'その他']]

/* ================= セカンドキャリアの案 ================= */
export const SC_COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s7)']
export const SC_RATE = [['income', '収入'], ['meaning', 'やりがい'], ['freedom', '自由度'], ['stable', '安定'], ['life', '健康・家族の時間']]
export const ROLES = [['work', '仕事', 'var(--s1)'], ['learn', '学び', 'var(--s3)'], ['home', '家庭', 'var(--s5)'], ['community', '地域・社会', 'var(--s4)'], ['leisure', '余暇・趣味', 'var(--s7)']]
export const nextScColor = list => SC_COLORS.find(c => !list.some(x => x.data?.color === c)) || SC_COLORS[list.length % SC_COLORS.length]
export const newStage = (from, to) => ({ id: uuid(), from, to, title: '', income: 0, roles: { work: 3, learn: 1, home: 2, community: 1, leisure: 1 } })
export const normName = x => String(x || '').replace(/[\s・()（）]/g, '').toLowerCase()
export const skillLevel = (s, name) => { const n = normName(name); const k = s.ld_skills.find(x => normName(x.name) === n); return k ? k.level : null }


/* ================= 経歴の中身を、ほかのシートで使う =================
   写しは作らず、ld_career をそのつど読む（経歴を直す・消すと、どのシートもそのまま変わる） */
// 経歴の「身についたスキル」を名前でまとめる。years は、そのスキルを書いた期間の長さ（重なる期間は1回だけ数える）
export function careerSkills(rows) {
  const m = new Map(), today = todayKey()
  for (const c of [...rows].filter(x => x.start_date).sort(byStart)) for (const raw of c.skills || []) {
    const name = String(raw).trim(), n = normName(name)
    if (!n) continue
    if (!m.has(n)) m.set(n, { key: n, name, rows: [] })
    const k = m.get(n)
    if (!k.rows.includes(c)) k.rows.push(c)
  }
  for (const k of m.values()) {
    let days = 0, to = ''
    for (const c of k.rows) {
      const end = c.end_date && c.end_date < today ? c.end_date : today, from = c.start_date > to ? c.start_date : to
      // 終わりの日も在籍に数える（4/1〜3/31 で1年）
      if (end > from) { days += daysBetween(keyToDate(from), keyToDate(end)) + (from === to ? 0 : 1); to = end }
    }
    k.years = Math.round(days / 36.525) / 10
  }
  return m
}
export const yearsText = y => (y < 1 ? `${Math.max(1, Math.round(y * 12))}ヶ月` : `${Math.round(y)}年`)
// 経験の長さから置く、レベルの仮の値（本人が直す前提）
export const levelGuess = y => (y < 1 ? 1 : y < 3 ? 2 : y < 7 ? 3 : 4)
export const skillFromCareer = k => { const level = levelGuess(k.years); return { name: k.name, category: '', level, target_level: level, note: '' } }
// 経歴にあって、保有スキルにまだない（レベルをつけていない）もの
export const unratedSkills = s => { const own = new Set(s.ld_skills.map(k => normName(k.name))); return [...careerSkills(s.ld_career).values()].filter(k => !own.has(k.key)).sort((a, b) => b.years - a.years) }
// 成果・学びの文章を1つずつに分ける（改行と「／」で区切る）
export const splitLines = x => String(x || '').split(/\n|／/).map(t => t.replace(/^[\s　・•●\-]+/, '').trim()).filter(Boolean)
export const careerLines = (rows, key) => [...rows].sort(byStart).reverse().flatMap(c => splitLines(c[key]).map(text => ({ text, c })))
export const roleName = c => [c.org, c.role].filter(Boolean).join('・')
// 満足度の高かった仕事（8以上。なければ、いちばん高いもの）
export function bestJobs(rows) {
  const xs = rows.filter(c => kindOf(c) === 'job' && c.satisfaction).sort((a, b) => b.satisfaction - a.satisfaction || byStart(b, a))
  const hi = xs.filter(c => c.satisfaction >= 8)
  return (hi.length ? hi : xs.slice(0, 1)).slice(0, 4)
}

// 案の収入で「お金」の前提を組み替えて試算する（本人の勤労収入を、案の段階ごとの収入に置き換える）
export function scenarioPlan(plan, sc, age0) {
  const p = JSON.parse(JSON.stringify(plan))
  const st = (sc.data.stages || []).filter(x => x.from != null && x.to != null).sort((a, b) => a.from - b.from)
  if (!st.length) return p
  const first = Math.max(age0, Number(st[0].from))
  const self = i => i.who === 'self' && i.type === 'work'
  p.incomes = (p.incomes || []).map(i => (self(i) ? { ...i, to: Math.min(Number(i.to), first - 1) } : i)).filter(i => !self(i) || Number(i.from) <= Number(i.to))
  for (const x of st) if (Number(x.income)) p.incomes.push({ id: x.id, name: `キャリア：${x.title || '働き方'}`, who: 'self', type: 'work', amount: Number(x.income), from: Number(x.from), to: Number(x.to), growth: 0 })
  if (sc.data.lumpAge != null && sc.data.lumpAmount != null && sc.data.lumpAge !== '' && sc.data.lumpAmount !== '') {
    p.oneoffs = (p.oneoffs || []).filter(o => !/退職/.test(o.name))
    p.oneoffs.push({ id: 'lump', name: '退職金（この案）', age: Number(sc.data.lumpAge), amount: Number(sc.data.lumpAmount) })
  }
  return p
}
// 本人の勤労収入（いま〜）の合計
export function workIncomeTotal(plan, age0) {
  let t = 0
  for (const i of plan.incomes || []) {
    if (!(i.who === 'self' && i.type === 'work')) continue
    for (let a = Math.max(age0, Number(i.from)); a <= Number(i.to); a++) t += Number(i.amount || 0) * (1 + (Number(i.growth) || 0) / 100) ** Math.max(0, a - Math.max(Number(i.from), age0))
  }
  return t
}
export function incomeAt(plan, age, age0) {
  let t = 0
  for (const i of plan.incomes || []) if (i.who === 'self' && i.type === 'work' && age >= Number(i.from) && age <= Number(i.to)) t += Number(i.amount || 0) * (1 + (Number(i.growth) || 0) / 100) ** Math.max(0, age - Math.max(Number(i.from), age0))
  return t
}
export function scenarioMoney(s, plan, sc) {
  const age0 = ageAt(s.profile.birthday) ?? 40
  const p = sc ? scenarioPlan(plan, sc, age0) : plan
  const r = computeSim(s, p, { n: 400 })
  const ra = s.profile.retire_age || 65
  const at = a => r.det.rows.find(x => x.age === a)?.assets ?? null
  return { plan: p, det: r.det, mc: r.mc, at65: at(65), atRetire: at(ra), end: r.det.endAssets, endAge: r.det.endAge, dep: r.det.dep, work: workIncomeTotal(p, age0), age0 }
}

/* ================= 進め方（まとめの画面に出すチェックリスト） ================= */
export function progress(s) {
  const has = k => !!latestCheck(s, k)
  const sh = k => Object.values(sheetOf(s, k)).some(v => (typeof v === 'string' ? v.trim() : v && Object.keys(v).length))
  return [
    { tab: 'history', label: 'これまでの経歴を書き出す', done: s.ld_career.length > 0, note: `${s.ld_career.length}件` },
    { tab: 'skills', label: '保有スキルと持ち運べる力を棚卸しする', done: s.ld_skills.length > 0 && (has('portable') || has('kiso')), note: `スキル ${s.ld_skills.length}件` },
    { tab: 'self', label: '目的・物語・軸・価値観・興味を知る', done: sh('purpose') && sh('interview') && has('anchor') && sh('values') && has('riasec') },
    { tab: 'adapt', label: '変化に適応する力と見えない資産を測る', done: has('adapt') && has('assets') && has('happen') },
    { tab: 'assets', label: 'キャリア資産を4つの面で並べる', done: itemsOf(s, 'asset').length > 0, note: `${itemsOf(s, 'asset').length}件` },
    { tab: 'plan', label: '3〜5年後の在りたい姿と行動計画を書く', done: sh('vision35') && itemsOf(s, 'action').length > 0 },
    { tab: 'second', label: 'セカンドキャリアの案を比べ、移る準備を点検する', done: itemsOf(s, 'scenario').length > 0 && has('transition'), note: `${itemsOf(s, 'scenario').length}案` },
  ]
}
export const ageText = (s, age) => { const b = s.profile.birthday; if (!b) return ''; return `${keyToDate(b).getFullYear() + Number(age)}年` }

/* ================= 経歴の種類と、在籍のまとまり（ld_career.kind） =================
   job＝仕事、edu＝学歴、other＝その他（留学・休職・ボランティアなど）。kind のない古い行は仕事として扱う */
export const CAREER_KINDS = [['job', '仕事'], ['edu', '学歴'], ['other', 'その他（留学・休職・ボランティアなど）']]
export const kindOf = c => c.kind || 'job'
const byStart = (a, b) => (a.start_date > b.start_date ? 1 : a.start_date < b.start_date ? -1 : 0)
// 同じ会社名で続く仕事は「異動」として1つの在籍にまとめる（前の役割の終わりから3か月より空いたら、再入社として別の在籍に）
export function careerStints(rows) {
  const stints = []
  for (const c of rows.filter(x => kindOf(x) === 'job' && x.start_date).sort(byStart)) {
    const last = stints[stints.length - 1], prev = last?.roles[last.roles.length - 1]
    const same = last && normName(last.org) === normName(c.org) && (!prev.end_date || daysBetween(keyToDate(prev.end_date), keyToDate(c.start_date)) <= 92)
    if (same) last.roles.push(c); else stints.push({ org: c.org, roles: [c] })
  }
  for (const st of stints) { const l = st.roles[st.roles.length - 1]; st.start = st.roles[0].start_date; st.end = st.roles.some(r => !r.end_date) ? null : l.end_date; st.id = st.roles[0].id }
  return stints
}
// 人生曲線に重ねる経歴：1行＝1つの期間。score は仕事の満足度（1〜10）を気持ちと同じ −5〜+5 に直したもの（未入力は null）
// whole は、ほかの役割を2つ以上まるごと含む期間（会社の在籍全体を1行で、部署を別の行で書いたときの、在籍全体の行）
export const satToScore = v => round((v - 5.5) * 10 / 9, 1) // 1→−5、10→+5
export function careerPeriods(rows) {
  const today = todayKey()
  const ps = rows.filter(c => c.start_date && c.start_date < today).sort(byStart).map(c => {
    const ongoing = !c.end_date || c.end_date >= today, job = kindOf(c) === 'job'
    return { c, job, ongoing, start: c.start_date, end: ongoing ? today : c.end_date, score: job && c.satisfaction ? satToScore(c.satisfaction) : null }
  })
  const inside = (q, p) => q !== p && q.start >= p.start && q.end <= p.end && (q.start > p.start || q.end < p.end)
  for (const p of ps) p.whole = ps.filter(q => inside(q, p)).length >= 2
  return ps
}
// 図の帯に書く短い名前：会社の種類や「入社」などを除いた、最初のひと区切り（「営業部　東京」は「営業部」）
const shortOrg = x => String(x || '').replace(/(株式|有限|合同|合資|合名)会社|[（(][株有][)）]/g, ' ').trim().split(/[\s　]+/)[0] || String(x || '')
// 帯の段分け：続いている同じ名前は1つにまとめ、期間が重なるものは次の段へ。whole（在籍全体）は下の段に分ける
export function careerBlocks(periods) {
  const lanes = []
  for (const whole of [false, true]) {
    const mine = []
    for (const p of periods.filter(x => x.whole === whole)) {
      const label = shortOrg(p.c.org)
      const last = mine.map(l => l.blocks[l.blocks.length - 1]).find(k => k.label === label && daysBetween(keyToDate(k.end), keyToDate(p.start)) <= 92)
      if (last) { last.items.push(p); if (p.end > last.end) last.end = p.end; continue }
      const block = { label, start: p.start, end: p.end, items: [p] }
      const lane = mine.find(l => l.blocks[l.blocks.length - 1].end <= p.start)
      if (lane) lane.blocks.push(block); else mine.push({ whole, blocks: [block] })
    }
    lanes.push(...mine)
  }
  return lanes
}
const noteOf = c => [c.summary, c.achievements && `成果：${splitLines(c.achievements).join('／')}`].filter(Boolean).join('　')
// 年表に出す節目：入社・異動・退職、入学・卒業、その他の始まりと終わり
export function careerMilestones(rows) {
  const out = []
  for (const st of careerStints(rows)) {
    st.roles.forEach((c, i) => out.push({ id: 'cs:' + c.id, date: c.start_date, row: c, category: 'career', mark: i ? 'move' : 'join',
      title: i ? `異動：${c.role || '役割が変わる'}（${c.org}）` : `${c.org} 入社${c.role ? `（${c.role}）` : ''}`, note: noteOf(c) }))
    if (st.end) out.push({ id: 'ce:' + st.roles[st.roles.length - 1].id, date: st.end, row: st.roles[st.roles.length - 1], category: 'career', mark: 'leave', title: `${st.org} 退職`, note: '' })
  }
  for (const c of rows.filter(x => kindOf(x) !== 'job' && x.start_date)) {
    const edu = kindOf(c) === 'edu', cat = edu ? 'learning' : 'career'
    out.push({ id: 'cs:' + c.id, date: c.start_date, row: c, category: cat, mark: 'start', title: edu ? `${c.org} 入学${c.role ? `（${c.role}）` : ''}` : `${c.org}${c.role ? '・' + c.role : ''}`, note: noteOf(c) })
    if (c.end_date) out.push({ id: 'ce:' + c.id, date: c.end_date, row: c, category: cat, mark: 'end', title: edu ? `${c.org} 卒業` : `${c.org} 終わり`, note: '' })
  }
  return out
}
