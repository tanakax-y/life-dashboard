// 学びの棚（ld_learn_items）：Udemy・オンライン講座・サロンのアーカイブ・番組とその回
//   ・Udemy … udemy.com を開いた画面で小さなスクリプトを動かし、受講中の講座（購入日・最後に開いた日・進捗）をコピー → 貼り付けて取り込む
//   ・サロン … 尾原サロンの「講義対談まとめ」の表をコピー → 貼り付けて取り込む（No で重複しない）
//   ・番組 … 毎週聴く・見る番組を登録し、回ごとに内容・学びを残す
// 取り込みは ext_id（取り込み元の ID）で upsert。学習メモ・ピン・状態は取り込み直しても消えない

export const T = 'ld_learn_items'
export const KEY = 'user_id,kind,ext_id'

export const STATUS = { todo: '未着手', doing: '学習中', done: '完了', skip: '見送り' }
export const STATUS_COLOR = { todo: 'var(--s7)', doing: 'var(--s1)', done: 'var(--s3)', skip: 'var(--muted)' }

// Udemy は進捗から状態を出す（見送りにしたものだけ、自分で決めた状態を使う）
export const statusOf = x => {
  if (x.kind !== 'udemy' || x.status === 'skip') return x.status
  const p = Number(x.progress) || 0
  return p >= 100 ? 'done' : p > 0 ? 'doing' : x.status === 'done' ? 'done' : 'todo'
}

/* ---------- Udemy ---------- */
const UDEMY_FIELDS = 'title,url,image_240x135,visible_instructors,primary_category,primary_subcategory,completion_ratio,enrollment_time,last_accessed_time,num_published_lectures,content_info,favorite_time,archive_time'
// udemy.com で動かすスクリプト（ログイン中の自分の講座を読むだけ。どこにも送らず、クリップボードかファイルに出す）
export const UDEMY_SNIPPET = `(async()=>{let u='/api-2.0/users/me/subscribed-courses/?page_size=100&ordering=-last_accessed&fields[course]=${UDEMY_FIELDS}&fields[user]=title';const out=[];while(u){const r=await fetch(u,{credentials:'include'});if(!r.ok){alert('Udemy にログインした画面（www.udemy.com）で実行してください（'+r.status+'）');return}const j=await r.json();out.push(...j.results);u=j.next}const t=JSON.stringify({type:'udemy-courses',at:new Date().toISOString(),courses:out});try{await navigator.clipboard.writeText(t);alert(out.length+' 講座をコピーしました。LifeDashboard の「Udemy から取り込む」に貼り付けてください')}catch(e){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'application/json'}));a.download='udemy-courses.json';a.click();alert(out.length+' 講座をファイル（udemy-courses.json）に保存しました')}})()`
export const UDEMY_BOOKMARKLET = 'javascript:' + encodeURIComponent(UDEMY_SNIPPET)

export const udemyLink = x => x.url || (x.ext_id ? `https://www.udemy.com/course-dashboard-redirect/?course_id=${x.ext_id}` : 'https://www.udemy.com/home/my-courses/learning/')

// 貼り付けた JSON（スクリプトの出力。API の results の配列そのままでもよい）→ 行
export function parseUdemy(text) {
  let j
  try { j = JSON.parse(String(text || '').trim()) } catch { throw new Error('読み取れませんでした。スクリプトがコピーした文字をそのまま貼り付けてください') }
  const list = Array.isArray(j) ? j : j.courses || j.results
  if (!Array.isArray(list)) throw new Error('講座の一覧が見つかりません')
  return list.filter(c => c && c.id && c.title).map(c => {
    const ratio = c.completion_ratio == null ? null : Math.max(0, Math.min(100, Math.round(Number(c.completion_ratio))))
    return {
      kind: 'udemy', ext_id: String(c.id), source: 'Udemy', title: String(c.title).trim(),
      subtitle: (c.visible_instructors || []).map(i => i.title || i.display_name || i.name).filter(Boolean).join('・'),
      category: c.primary_category?.title || '',
      url: c.url ? new URL(c.url, 'https://www.udemy.com').href : '',
      date: (c.enrollment_time || '').slice(0, 10) || null,
      last_at: c.last_accessed_time || null,
      progress: ratio,
      data: { sub: c.primary_subcategory?.title || '', image: c.image_240x135 || '', lectures: c.num_published_lectures || null, length: c.content_info || '', favorite: !!c.favorite_time, archived: !!c.archive_time },
    }
  })
}

/* ---------- 表の貼り付け（Google スプレッドシートからコピーするとタブ区切り） ---------- */
export function parseTsv(text) {
  const rows = []; let row = [], cell = '', q = false
  const s = String(text || '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"' && cell === '') q = true
    else if (c === '\t') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean))
}

// 尾原サロン「講義対談まとめ」：種類 / No / 投稿日 / タイトル / Campfire URL / ライブQ&A URL / AI
export function parseSalon(text, source = '尾原サロン') {
  const rows = parseTsv(text)
  const h = rows.findIndex(r => r[0] === '種類' && r.includes('タイトル'))
  const col = name => (h >= 0 ? rows[h].findIndex(x => x.replace(/\s/g, '').startsWith(name)) : -1)
  const ix = { kind: Math.max(col('種類'), 0), no: h >= 0 ? col('No') : 1, date: h >= 0 ? col('投稿日') : 2, title: h >= 0 ? col('タイトル') : 3, url: h >= 0 ? col('Campfire') : 4, qa: h >= 0 ? col('ライブQ&A') : 5, ai: h >= 0 ? col('AI') : 6 }
  const out = [], seen = new Set()
  for (const r of rows.slice(h + 1)) {
    const g = k => (ix[k] >= 0 ? r[ix[k]] || '' : '')
    let title = g('title'); if (!title || !/^http/.test(g('url')) && !g('no')) continue
    const supplement = /^[\s　]*┗/.test(title)
    title = title.replace(/^[\s　]*┗[\s　:：]*/, '').trim()
    const act = (g('url').match(/activities\/(\d+)/) || [])[1] || ''
    const no = g('no')
    let ext = no && no !== '-' ? no : act ? 'a' + act : 't' + title.slice(0, 40)
    if (seen.has(ext)) ext += '#' + (act || out.length)
    seen.add(ext)
    const dm = g('date').match(/^(\d{2,4})\/(\d{1,2})\/(\d{1,2})$/)
    const date = dm ? `${dm[1].length === 2 ? '20' + dm[1] : dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}` : null
    const qa = g('qa')
    out.push({
      kind: 'salon', ext_id: ext, source, title, category: g('kind') || 'その他',
      url: g('url').replace(/#.*$/, ''), date,
      links: /^http/.test(qa) ? [{ label: 'ライブQ&A', url: qa.replace(/#.*$/, '') }] : [],
      data: { no, ...(supplement ? { supplement: true } : {}), ...(g('ai') ? { ai: g('ai') } : {}) },
    })
  }
  if (!out.length) throw new Error('行が見つかりません。表の見出し（種類・No・投稿日・タイトル…）を含めてコピーしてください')
  return out
}

/* ---------- リンクの一覧（動画・資料など）を「ラベル URL」の行で編集する ---------- */
export const linksToText = ls => (ls || []).map(l => (l.label ? `${l.label} ${l.url}` : l.url)).join('\n')
export const textToLinks = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean).map(x => {
  const m = x.match(/^(.*?)\s*(https?:\/\/\S+)\s*$/)
  return m ? { label: m[1].replace(/[：:]\s*$/, '').trim(), url: m[2] } : null
}).filter(Boolean)
export const linkLabel = l => l.label || (/youtu|vimeo|zoom|video|動画/i.test(l.url) ? '動画' : /docs\.google|drive|slide|pdf|notion/i.test(l.url) ? '資料' : 'リンク')

// 並べ替え・区切り
// 新しい順（日付のないものは最後）
export const dcmp = (a, b) => (a == null || a === '' ? (b == null || b === '' ? 0 : 1) : b == null || b === '' ? -1 : a < b ? 1 : a > b ? -1 : 0)
export const cmp = (a, b) => (a == null || a === '' ? (b == null || b === '' ? 0 : 1) : b == null || b === '' ? -1 : a < b ? -1 : a > b ? 1 : 0)
export const durationText = s => { const m = String(s || '').match(/([\d.]+)\s*(total hours|時間)/i); return m ? `${m[1]}時間` : s || '' }
