// 番組の「回」を Web から取ってくる（Supabase Edge Function ld-episodes を呼ぶ）
//   ・番組の data.feed（Apple Podcasts・RSS・YouTube のチャンネル）から新しい回を足す。毎朝 5:40 にも自動で動く
//   ・ブラウザからは RSS を直接読めない（CORS）ので、サーバーの関数に任せる
//   ・デモでは Web に出ない
import { sb, S, api, toast } from './store.js'
import { T } from './learnitems.js'

const FN = 'ld-episodes'
export const STALE_H = 12 // これより古ければ、番組タブを開いたときに取り直す

async function call(body) {
  if (S.backend?.demo) throw new Error('デモでは Web から回を取ってきません（ログインすると使えます）')
  const { data, error } = await sb.functions.invoke(FN, { body })
  if (error) {
    let msg = error.message || String(error)
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error } catch { /* 本文なし */ }
    throw new Error(msg)
  }
  if (data?.error) throw new Error(data.error)
  return data
}

// 新しい回を取ってくる。program_id を渡すとその番組だけ
export async function refreshEpisodes(programId, { quiet } = {}) {
  try {
    const r = await call({ mode: 'refresh', ...(programId ? { program_id: programId } : {}) })
    await api.reload(T)
    const ps = r.programs || [], added = ps.reduce((n, p) => n + p.added, 0), errs = ps.filter(p => p.error)
    if (!quiet || added || errs.length) {
      if (!ps.length) toast('Web から取る番組がありません。番組の「回の取得元」を設定してください')
      else toast(`${added ? `新しい回を ${added} 件足しました` : '新しい回はありませんでした'}${errs.length ? `（取れなかった番組：${errs.map(p => p.title).join('・')}）` : ''}`, errs.length && !added ? 'error' : 'info')
    }
    return r
  } catch (e) { if (!quiet) toast(e.message || String(e), 'error'); return null }
}
export const searchPodcasts = term => call({ mode: 'search', term }).then(r => r.results || [])
export const previewFeed = (feed, filter) => call({ mode: 'preview', feed, filter })

// タブを開いたとき：取得元のある番組で、最後に取ってから STALE_H 時間たっていれば取り直す（1回の表示で1度だけ）
let autoAt = 0
export function autoRefresh(programs) {
  if (S.backend?.demo || Date.now() - autoAt < 30 * 60e3) return
  const old = programs.filter(p => canFeed(p) && (!p.data?.feed_at || Date.now() - Date.parse(p.data.feed_at) > STALE_H * 3600e3))
  if (!old.length) return
  autoAt = Date.now()
  refreshEpisodes(old.length === 1 ? old[0].id : null, { quiet: true })
}

// 取得元の書き方 → 見出し
const one = f => (/^apple:|podcasts\.apple\.com|itunes\.apple\.com/i.test(f) ? 'Apple Podcasts' : /^youtube:|youtube\.com/i.test(f) ? 'YouTube' : /^tver:|tver\.jp/i.test(f) ? 'TVer' : /^newspicks:|newspicks\.com/i.test(f) ? 'NewsPicks' : 'RSS')
export function feedLabel(feed) {
  const list = String(feed || '').split(/\n+/).map(x => x.trim()).filter(Boolean)
  return [...new Set(list.map(one))].join('・')
}
// 取得元が未設定でも、番組の URL・リンクが読めるもの（TVer・NewsPicks・Apple Podcasts・YouTube）なら Web から取れる
export const AUTO_FEED = /tver\.jp\/series\/sr|newspicks\.com\/movie-series\/\d+|podcasts\.apple\.com\/.*\bid\d+|youtube\.com\/(?:channel\/UC|@)|[?&]list=PL/i
export const canFeed = p => !!(p.data?.feed || [p.url, ...(p.links || []).map(l => l?.url)].some(u => typeof u === 'string' && AUTO_FEED.test(u)))

// タイトルからシリーズを読む
//   【COTEN RADIO ピーター・ティール編8】→ ピーター・ティール編 / 【COTEN RADIOショート ゴッホ編3】→ ゴッホ編（ショート）
//   【番外編 #62】→ 番外編 / 【特別編 …】→ 特別編 / ほかの番組も「…編12】」の形なら拾う
export function seriesOf(title) {
  const t = String(title || '').normalize('NFKC')
  let m = t.match(/【COTEN RADIO\s*(ショート)?\s*([^【】]+?編)\s*\d*\s*】/)
  if (m) return m[1] ? `${m[2].trim()}（ショート）` : m[2].trim()
  if (/^\s*【番外編/.test(t)) return '番外編'
  if (/^\s*【特別編/.test(t)) return '特別編'
  m = t.match(/【([^【】#]+?(?:編|シリーズ))\s*#?\d+\s*】/)
  return m ? m[1].trim() : ''
}
