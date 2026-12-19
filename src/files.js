// 添付ファイル：Supabase Storage の非公開バケット ld-files（自分のフォルダ <user_id>/… だけ読み書きできる）
//   ・行には { name, path, size, type, at } だけを残す。開くときは期限つきの URL（10分）を作る
//   ・デモは端末の中（localStorage）に小さなファイルだけ置く
import { sb, S } from './store.js'

const BUCKET = 'ld-files'
export const MAX_MB = 25
const DEMO_KEY = 'ld_demo_files'
const safe = n => String(n || 'file').normalize('NFKC').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(-80) || 'file'

// file を folder（例：learn/<item id>）に置く
export async function uploadFile(file, folder) {
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`${MAX_MB}MB までのファイルにしてください`)
  const meta = { name: file.name, size: file.size, type: file.type || '', at: new Date().toISOString() }
  if (S.backend?.demo) {
    if (file.size > 1.5 * 1024 * 1024) throw new Error('デモでは 1.5MB までです')
    const url = await new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ng; r.readAsDataURL(file) })
    const path = `demo/${folder}/${Date.now()}-${safe(file.name)}`
    const d = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}'); d[path] = url; localStorage.setItem(DEMO_KEY, JSON.stringify(d))
    return { ...meta, path }
  }
  const path = `${S.backend.userId}/${folder}/${Date.now()}-${safe(file.name)}`
  const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
  if (error) throw error
  return { ...meta, path }
}
// 開く（新しいタブ）。Safari のポップアップ止めに合わせ、先にタブを開いてから URL を入れる
export async function openFile(f) {
  const w = window.open('', '_blank')
  try {
    let url
    if (S.backend?.demo) { const d = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}')[f.path]; url = d && URL.createObjectURL(await (await fetch(d)).blob()) }
    else { const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(f.path, 600); if (error) throw error; url = data.signedUrl }
    if (!url) throw new Error('ファイルが見つかりません')
    if (w) w.location.href = url; else location.href = url
  } catch (e) { w?.close(); throw e }
}
export async function removeFile(f) {
  if (S.backend?.demo) { const d = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}'); delete d[f.path]; localStorage.setItem(DEMO_KEY, JSON.stringify(d)); return }
  const { error } = await sb.storage.from(BUCKET).remove([f.path]); if (error) throw error
}
export const sizeText = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`)
