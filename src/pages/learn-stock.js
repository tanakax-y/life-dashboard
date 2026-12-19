// 学び → LearnStock：別アプリ LearnStock の記録（取り込んだ記事・用語・カード・毎日の XP）を読むだけで並べる
import { html, useState, useMemo, fmtDate, round, dayKey, addDays } from '../lib.js'
import { Card, Empty, Stat, Tabs, useLocal } from '../ui.js'
import { StackedColumns } from '../charts.js'
import { Icon } from '../icons.js'
import { useLearnStock, reloadLearnStock, LS_URL } from '../learnstock.js'

const KIND = { article: '記事', video: '動画', research: 'リサーチ', transcript: '文字起こし', pdf: 'PDF', book: '本', podcast: 'Podcast' }
const STATUS = { queued: '未処理', processing: '処理中', ready: '要約済み' }
const n = v => (Number(v) || 0).toLocaleString()

export function LearnStockTab() {
  const ls = useLearnStock()
  const [span, setSpan] = useLocal('learn.lsSpan', 30)
  const [metric, setMetric] = useLocal('learn.lsMetric', 'act')
  const d = ls.data
  const agg = useMemo(() => {
    if (!d) return null
    const byTopic = {}, bySrc = {}
    for (const it of d.all) { for (const t of it.topic_ids || []) byTopic[t] = (byTopic[t] || 0) + 1; const k = it.source || '（なし）'; bySrc[k] = (bySrc[k] || 0) + 1 }
    const topics = d.topics.map(t => ({ ...t, n: byTopic[t.id] || 0 })).filter(t => t.n).sort((a, b) => b.n - a.n)
    const srcs = Object.entries(bySrc).sort((a, b) => b[1] - a[1])
    const st = Object.fromEntries(d.stats.map(r => [r.day, r]))
    const d30 = dayKey(addDays(new Date(), -29)), last30 = d.stats.filter(r => r.day >= d30)
    const sum = k => last30.reduce((t, r) => t + (Number(r[k]) || 0), 0)
    const added30 = d.all.filter(it => (it.captured_at || '').slice(0, 10) >= d30).length
    return { topics, srcs, st, s30: { xp: sum('xp'), read: sum('items_read'), consumed: sum('items_consumed'), cards: sum('cards_reviewed'), correct: sum('cards_correct'), terms: sum('terms_added'), days: last30.filter(r => r.xp > 0).length }, added30 }
  }, [d])
  if (ls.error) return html`<div class="card errbox"><b>LearnStock の記録を読めませんでした</b><p>${ls.error}</p></div>`
  if (!d) return html`<div class="loading">LearnStock の記録を読み込み中…</div>`
  if (!d.all.length && !d.stats.length) return html`<${Empty} icon="📚" title="LearnStock の記録はまだありません" text="LearnStock で記事や動画を取り込むと、ここに新着・用語・毎日の学習量が出ます。" action=${html`<a class="btn" href=${LS_URL} target="_blank" rel="noopener">LearnStock を開く ↗</a>`} />`
  const days = []; for (let i = span - 1; i >= 0; i--) days.push(dayKey(addDays(new Date(), -i)))
  const keys = metric === 'xp' ? [{ key: 'xp', label: 'XP', color: 'var(--s5)' }]
    : [{ key: 'items_read', label: '読んだ', color: 'var(--s1)' }, { key: 'cards_reviewed', label: 'カード復習', color: 'var(--s3)' }, { key: 'terms_added', label: '用語', color: 'var(--s7)' }]
  const rows = days.map(k => ({ label: `${+k.slice(5, 7)}/${+k.slice(8)}`, dk: k, values: Object.fromEntries(keys.map(x => [x.key, Number(agg.st[k]?.[x.key]) || 0])) }))
  const s = agg.s30
  return html`
    <div class="toolbar"><span class="muted small">別アプリ LearnStock の記録を読むだけ（ここでは書き換えません）</span><span style="flex:1"></span>
      <button class="icon-btn" onClick=${reloadLearnStock} title="読み直す"><${Icon} name="refresh" /></button>
      <a class="btn small" href=${LS_URL} target="_blank" rel="noopener">LearnStock を開く ↗</a></div>
    <div class="stats">
      <${Stat} label="取り込んだもの" value=${`${n(d.all.length)}件`} sub=${`直近30日 ${n(agg.added30)}件`} />
      <${Stat} label="用語" value=${`${n(d.nTerms)}語`} sub=${`直近30日 ${n(s.terms)}語`} />
      <${Stat} label="カード" value=${`${n(d.nCards)}枚`} sub=${`直近30日の復習 ${n(s.cards)}回${s.cards ? `・正解 ${Math.round(s.correct / s.cards * 100)}%` : ''}`} />
      <${Stat} label="直近30日" value=${`${n(s.xp)} XP`} sub=${`${s.days}日・読んだ ${n(s.read)}件`} />
    </div>
    <${Card} title="日ごとの学習量" right=${html`<div style="display:flex;gap:8px;flex-wrap:wrap"><${Tabs} small tabs=${[['act', '件数'], ['xp', 'XP']]} value=${metric} onChange=${setMetric} /><${Tabs} small tabs=${[[30, '30日'], [60, '60日'], [120, '120日']]} value=${span} onChange=${setSpan} /></div>`}>
      <${StackedColumns} keys=${keys} rows=${rows} height=${200} yFmt=${v => `${Math.round(v)}`} tipTitle=${r => fmtDate(r.dk)} />
    <//>
    <div class="grid g-2">
      <${Card} title="新着（取り込んだ記事・動画）" sub="Google ドライブのリサーチは除く" pad=${false}>
        <ul class="ls-list">${d.recent.map(it => html`<li>
          <a href=${it.url || LS_URL} target="_blank" rel="noopener noreferrer"><b>${it.title || '（タイトルなし）'}</b></a>
          <small class="muted">${[fmtDate((it.captured_at || '').slice(0, 10)), it.source, KIND[it.kind] || it.kind, STATUS[it.status] || it.status, it.importance >= 4 && '★'.repeat(it.importance - 3)].filter(Boolean).join('・')}</small>
          ${it.tldr && html`<small class="ls-tldr">${it.tldr}</small>`}</li>`)}</ul>
      <//>
      <div style="display:grid;gap:12px;align-content:start">
        <${Card} title="トピック" sub="取り込んだものの数">
          <div class="ls-topics">${agg.topics.slice(0, 18).map(t => html`<span class="pill">${t.name}<b>${n(t.n)}</b></span>`)}</div>
          <p class="small muted" style="margin:8px 0 0">取り込み元：${agg.srcs.slice(0, 6).map(([k, v]) => `${k} ${n(v)}`).join('・')}</p>
        <//>
        <${Card} title="最近ふえた用語" pad=${false}>
          <ul class="ls-list">${d.terms.slice(0, 12).map(t => html`<li><b>${t.starred ? '⭐ ' : ''}${t.name}</b>${t.meaning_ja && html` <span class="muted small">${t.meaning_ja}</span>`}
            ${t.definition && html`<small class="ls-tldr">${t.definition.length > 90 ? t.definition.slice(0, 90) + '…' : t.definition}</small>`}</li>`)}</ul>
        <//>
      </div>
    </div>
    ${d.feed.length > 0 && html`<${Card} title="フィードの注目（重要度4以上）" pad=${false}>
      <ul class="ls-list">${d.feed.map(f => html`<li><a href=${f.url} target="_blank" rel="noopener noreferrer"><b>${f.title}</b></a>
        <small class="muted">${[f.published_at ? String(f.published_at).slice(0, 10) : fmtDate((f.created_at || '').slice(0, 10)), '★'.repeat(Math.max(0, (f.importance || 0) - 3)), f.status === 'new' && '未読'].filter(Boolean).join('・')}</small>
        ${f.digest && html`<small class="ls-tldr">${f.digest.length > 140 ? f.digest.slice(0, 140) + '…' : f.digest}</small>`}</li>`)}</ul>
    <//>`}`
}
