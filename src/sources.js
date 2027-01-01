// 取り込み元の一覧（ソース台帳）。どこから・いつ・どのテーブルにデータが入るかを1か所に書く
// 「データ連携」のページ、お知らせの「更新漏れ」は、ここから作る（docs/redesign-2026-12.md 5-1）
import { todayKey, keyToDate, daysBetween, dayKey, addDays, fmtDate } from './lib.js'

// stale … この日数データが来なければ「止まっている」とみなす（monthly は毎月1日に前の月の末日付けで入るもの）
// col / ts … 日付の列（ts は時刻つきの列。日にちに直して比べる）
// where（Supabase の条件）と keep（端末の中の行の条件）は同じ意味にする
// go … データを見るボード、setup … 受け口のキー・取り込みの設定がある場所
export const SOURCES = [
  { id: 'studyplus', label: 'Studyplus', table: 'ld_studyplus_records', col: 'date', stale: 4,
    how: 'PC の定期タスク（組み込みブラウザで読み取り）', when: '毎朝 4:20',
    fix: '勉強していない日が続いているか、毎朝の取り込みが止まっています。組み込みブラウザで Studyplus にログインし直して、タスクを「今すぐ実行」してください',
    go: ['learn', 'studyplus'], setup: ['learn', 'studyplus', '学び → Studyplus'] },
  { id: 'balances', label: 'Moneytree の残高', table: 'ld_balances', col: 'as_of', monthly: true,
    how: 'PC の定期タスク（組み込みブラウザで読み取り）', when: '毎月1日 4:40',
    fix: '毎月1日の自動記録（Moneytree）が動いていないかもしれません。Moneytree にログインして、タスクを「今すぐ実行」してください',
    go: ['money', 'bs'] },
  { id: 'kakei', label: 'お金の明細', table: 'ld_fin_transactions', col: 'date', stale: 7,
    how: 'Gmail のカード通知（毎朝のタスク）・Excel・手入力', when: '毎朝 4:30',
    fix: '取り込みを確かめてください',
    go: ['money', 'tx'], setup: ['money', 'import', 'お金 → 取り込み'] },
  { id: 'health', label: 'ヘルスケア', table: 'health_metrics_daily', col: 'day', stale: 3,
    where: q => q.gt('value', 0), keep: h => Number(h.value) > 0,
    how: 'iPhone のショートカット → health-ingest', when: '毎朝',
    fix: 'iPhone のショートカットの自動実行を確かめてください（ロック中は送れません）',
    go: ['health'], setup: ['settings', 'health', '設定 → ヘルスケア連携'] },
  { id: 'lifelog', label: 'LifeLog（時間）', table: 'tb_logs', col: 'started_at', ts: true, stale: 2,
    how: 'LifeLog アプリ（同じ Supabase。読むだけ）', when: '随時',
    fix: 'LifeLog で時間の記録をつけていないか、LifeLog が動いていません',
    go: ['log', 'time'], setup: ['settings', 'lifelog', '設定 → LifeLog との連携'] },
  { id: 'smokes', label: 'LifeLog（たばこ）', table: 'tb_smokes', col: 'at', ts: true,
    how: 'LifeLog アプリ（同じ Supabase。読むだけ）', when: '随時', go: ['health', 'smoke'] },
  { id: 'world', label: '世の中の予定', table: 'ld_world_events', col: 'updated_at', ts: true, stale: 2,
    where: q => q.eq('source', 'auto'), keep: e => e.source === 'auto',
    how: 'claude.ai の定期タスク → world-ingest', when: '毎朝 4:00',
    fix: '毎朝4時の自動更新（claude.ai の定期タスク）を確かめてください',
    go: ['world'], setup: ['world', 'auto', '世の中の予定 → 自動更新'] },
  // スマホ：週・月の手入力は、お知らせ（notify.js の screentime・mobiledata）が週・月の区切りで見る
  { id: 'screentime', label: 'スクリーンタイム（週）', table: 'ld_screen_time_weeks', col: 'week_start',
    how: '週1回の手入力（iPhone の設定 → スクリーンタイム）', when: '毎週', go: ['digital', 'phone'] },
  { id: 'phoneapps', label: 'アプリの開閉', table: 'ld_phone_app_events', col: 'at', ts: true,
    how: 'iPhone のショートカット → phone-ingest', when: '随時', go: ['digital', 'phone'], setup: ['digital', 'phone', 'デジタル → スマホ'] },
  { id: 'mobiledata', label: 'モバイル通信量', table: 'ld_mobile_data_months', col: 'month',
    how: '月1回の手入力（携帯会社のアプリ）', when: '毎月', go: ['digital', 'phone'] },
  // デジタル：Takeout の書き出し（2か月ごとの定期エクスポートを手で取り込む）。Chrome の履歴は直近9か月ほどしか入らないので、止まると抜けが出る
  { id: 'youtube', label: 'YouTube の再生', table: 'ld_yt_watches', col: 'watched_at', ts: true,
    how: 'Google データエクスポート（Takeout）の取り込み', when: '2か月ごと', go: ['digital', 'yt'], setup: ['digital', 'import', 'デジタル → 取り込み'] },
  { id: 'chrome', label: 'Chrome の閲覧', table: 'ld_web_days', col: 'day', stale: 75,
    how: 'Google データエクスポート（Takeout）の取り込み', when: '2か月ごと',
    fix: 'Drive の Takeout フォルダに届いた書き出しを、デジタル → 取り込み で取り込んでください（Chrome の履歴は9か月ほどで消えます）',
    go: ['digital', 'web'], setup: ['digital', 'import', 'デジタル → 取り込み'] },
  { id: 'diary', label: '日記の場所', table: 'ld_diary_days', col: 'date',
    how: 'タイムライン・写真の位置情報の取り込み', when: '随時', go: ['diary'] },
]
export const SOURCE = Object.fromEntries(SOURCES.map(x => [x.id, x]))

// 値（日付・時刻）を日にち（YYYY-MM-DD）に直す
export const lastDayOf = (x, v) => (!v ? null : x.ts ? dayKey(new Date(v)) : String(v).slice(0, 10))

// 前の月の末日（毎月1日の自動記録は、この日付で入る）
export function prevMonthEnd(today = todayKey()) {
  const pm = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 0)
  return dayKey(pm)
}

// 状態：none（まだ1件もない）・ok・stale（止まっている）・manual（予定のない取り込み）
export function sourceState(x, lastDay, today = todayKey()) {
  if (!lastDay) return { state: 'none', days: null }
  const days = daysBetween(keyToDate(lastDay), keyToDate(today))
  if (x.monthly) return { state: lastDay < prevMonthEnd(today) && Number(today.slice(8)) >= 2 ? 'stale' : 'ok', days }
  if (!x.stale) return { state: 'manual', days }
  return { state: days >= x.stale ? 'stale' : 'ok', days }
}

// お知らせの「更新漏れ」の1件。止まっていなければ null
export function staleNotice(x, lastDay, today = todayKey()) {
  const { state, days } = sourceState(x, lastDay, today)
  if (state !== 'stale') return null
  if (x.monthly) {
    const pe = prevMonthEnd(today), m = Number(pe.slice(5, 7))
    return { kind: 'stale', rule: x.id, page: x.go[0], key: `stale:${x.id}:${pe}`, at: dayKey(addDays(keyToDate(pe), 2)), title: `${m}月末の${x.label.replace(/^.*の/, '')}がまだです`, text: `${x.fix}（最後の記録：${fmtDate(lastDay)}）`, go: x.go }
  }
  return { kind: 'stale', rule: x.id, page: x.go[0], key: `stale:${x.id}:${lastDay}`, at: dayKey(addDays(keyToDate(lastDay), x.stale)), title: `${x.label}${/[A-Za-z]$/.test(x.label) ? ' ' : ''}の記録が${days}日ありません`, text: `最後は${fmtDate(lastDay, false)}です。${x.fix || ''}`, go: x.go }
}
