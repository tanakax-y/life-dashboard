// キャリア：人生100年時代のキャリアを「振り返る → 知る → 備える → 試す」場所
// 経歴・スキル・自分を知る（目的・物語・アンカー・興味・価値観）・適応力・キャリア資産・在りたい姿と行動計画・セカンドキャリアの試算
import { html, useState, useMemo, fmtDate, fmtYM, round, avg, cls } from '../lib.js'
import { useStore, toast } from '../store.js'
import { Card, Tabs, PageHead, Modal, Stat, useLocal, go } from '../ui.js'
import { examGroups } from '../learn.js'
import { CHECKS, CHECK_KEYS, latestCheck, rankDims, riasecCode, sheetOf, itemsOf, progress, kindOf, unratedSkills } from '../career.js'
import { CareerHistory, CareerSkills } from './career-history.js'
import { CareerSelf, CareerAdapt } from './career-self.js'
import { CareerAssets, CareerPlan, CareerSecond } from './career-plan.js'

const TABS = [['summary', 'まとめ'], ['history', '経歴'], ['skills', 'スキル'], ['self', '自分を知る'], ['adapt', '適応力'], ['assets', 'キャリア資産'], ['plan', '在りたい姿・計画'], ['second', 'セカンドキャリア']]

export function Career({ sub }) {
  const s = useStore()
  const [tab, setTab] = useLocal('career.tab', 'summary')
  const t = TABS.some(x => x[0] === sub) ? sub : tab
  const [jc, setJc] = useState(false)
  return html`<div class="page career-page">
    <${PageHead} title="キャリア" sub="これまでを棚卸しし、自分を知り、変化に備えて、次のキャリアを試す場所"
      right=${html`<button class="btn ghost small" onClick=${() => setJc(true)}>ジョブ・カード風にまとめる</button>`} />
    <${Tabs} tabs=${TABS} value=${t} onChange=${k => { setTab(k); if (sub) go('career') }} />
    ${t === 'summary' && html`<${Summary} s=${s} onJobCard=${() => setJc(true)} />`}
    ${t === 'history' && html`<${CareerHistory} s=${s} />`}
    ${t === 'skills' && html`<${CareerSkills} s=${s} />`}
    ${t === 'self' && html`<${CareerSelf} s=${s} />`}
    ${t === 'adapt' && html`<${CareerAdapt} s=${s} />`}
    ${t === 'assets' && html`<${CareerAssets} s=${s} />`}
    ${t === 'plan' && html`<${CareerPlan} s=${s} />`}
    ${t === 'second' && html`<${CareerSecond} s=${s} />`}
    ${jc && html`<${JobCard} s=${s} onClose=${() => setJc(false)} />`}
  </div>`
}

const TAB_OF = { anchor: 'self', riasec: 'self', adapt: 'adapt', assets: 'adapt', happen: 'adapt', transition: 'second', portable: 'skills', kiso: 'skills' }
function checkSay(inst, scores) {
  const r = rankDims(inst, scores)
  if (!r.length) return ''
  if (inst.key === 'riasec') return `コード ${riasecCode(scores)}`
  if (inst.key === 'anchor') return `${r[0].label}${r[1] ? '・' + r[1].label : ''}`
  return `強み ${r[0].label.replace(/（.*/, '')}／伸びしろ ${r[r.length - 1].label.replace(/（.*/, '')}`
}

/* ================= まとめ ================= */
function Summary({ s, onJobCard }) {
  const steps = progress(s)
  const doneN = steps.filter(x => x.done).length
  const v = sheetOf(s, 'vision35'), iv = sheetOf(s, 'interview'), pp = sheetOf(s, 'purpose'), vals = sheetOf(s, 'values')
  const wcm = s.profile.settings?.wcm || {}
  const anchor = latestCheck(s, 'anchor'), ri = latestCheck(s, 'riasec'), ad = latestCheck(s, 'adapt'), as = latestCheck(s, 'assets')
  const acts = itemsOf(s, 'action'), actDone = acts.filter(a => a.data.status === 'done').length
  const scs = itemsOf(s, 'scenario'), main = scs.find(x => x.data.main) || scs[0]
  const gaps = s.ld_skills.filter(k => k.target_level > k.level).length
  const top = (vals.top || []).slice(0, 5)
  const axis = [
    ['在りたい姿', v.headline], ['わたしの物語', iv.theme], ['キャリアの軸（Will・Can・Must）', wcm.core], ['働く目的', pp.workWhy], ['アイデンティティ', pp.identity],
  ]
  return html`
    <div class="grid g-2-1">
      <${Card} title="わたしのキャリアの軸" sub="各タブで書いたことの要点。押すとそのタブへ">
        <div class="cr-axis">${axis.map(([l, x], i) => html`<div class="click" onClick=${() => go('career', i === 0 ? 'plan' : 'self')}><span>${l}</span>${x ? html`<b>${x}</b>` : html`<em class="muted">まだ書いていません</em>`}</div>`)}
          <div class="click" onClick=${() => go('career', 'self')}><span>大切な価値観</span>${top.length ? html`<b>${top.map((x, i) => `${i + 1}. ${x}`).join('　')}</b>` : html`<em class="muted">まだ選んでいません</em>`}</div>
        </div>
      <//>
      <${Card} title="進め方" sub=${`${doneN} / ${steps.length} 済み。上から順にやると、点がつながります`}>
        <ol class="cr-steps">${steps.map((x, i) => html`<li class=${cls('click', x.done && 'ok')} onClick=${() => go('career', x.tab)}><span class="cr-n">${x.done ? '✓' : i + 1}</span><span>${x.label}</span>${x.note && html`<small class="muted">${x.note}</small>`}</li>`)}</ol>
      <//>
    </div>
    <div class="stats">
      <${Stat} label="手放したくないもの（アンカー）" value=${anchor ? rankDims(CHECKS.anchor, anchor.data.scores)[0]?.label : '—'} sub=${anchor ? `${fmtDate(anchor.data.day)} の回答` : '自分を知るで答える'} onClick=${() => go('career', 'self')} />
      <${Stat} label="興味のコード" value=${ri ? riasecCode(ri.data.scores) : '—'} sub=${ri ? rankDims(CHECKS.riasec, ri.data.scores).slice(0, 2).map(d => d.desc.split('・')[0]).join('・') : '自分を知るで答える'} onClick=${() => go('career', 'self')} />
      <${Stat} label="キャリア・アダプタビリティ" value=${ad ? `${round(avg(Object.values(ad.data.scores)), 1)} / 5` : '—'} sub=${ad ? `伸びしろ：${rankDims(CHECKS.adapt, ad.data.scores).slice(-1)[0]?.label.replace(/（.*/, '')}` : '適応力で答える'} onClick=${() => go('career', 'adapt')} />
      <${Stat} label="見えない資産の弱いところ" value=${as ? rankDims(CHECKS.assets, as.data.scores).slice(-1)[0]?.label : '—'} sub=${as ? CHECKS.assets.dims.map(d => `${d.label.slice(0, 2)} ${round(as.data.scores[d.key], 1)}`).join('・') : '適応力で答える'} onClick=${() => go('career', 'adapt')} />
      <${Stat} label="行動計画" value=${acts.length ? `${actDone} / ${acts.length}` : '—'} sub=${acts.length ? '完了 / すべて' : '在りたい姿・計画で書く'} onClick=${() => go('career', 'plan')} />
      <${Stat} label="セカンドキャリアの本命" value=${main ? main.title : '—'} sub=${main ? (main.data.first ? `一歩目：${main.data.first}` : `${scs.length}案を比較中`) : 'セカンドキャリアで試す'} onClick=${() => go('career', 'second')} />
      <${Stat} label="伸ばしたいスキル" value=${`${gaps}件`} sub=${unratedSkills(s).length ? `経歴のスキル ${unratedSkills(s).length}件はレベルがまだ` : '目標に届いていないスキル'} onClick=${() => go('career', 'skills')} />
    </div>
    <${Card} title="質問票の結果" sub="半年に1回くらい答え直すと、変化が見えます">
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>質問票</th><th>最後に答えた日</th><th>結果</th><th></th></tr></thead>
        <tbody>${CHECK_KEYS.map(k => { const inst = CHECKS[k], l = latestCheck(s, k); return html`<tr class="click" onClick=${() => go('career', TAB_OF[k])}>
          <td><b>${inst.title}</b></td><td class="nowrap">${l ? fmtDate(l.data.day) : html`<span class="muted">まだ</span>`}</td><td>${l ? checkSay(inst, l.data.scores) : ''}</td><td class="nowrap"><span class="link">${l ? '見る' : '答える'}</span></td></tr>` })}</tbody>
      </table></div>
    <//>
    <${Card} title="このボードで使っている考え方" sub="質問はどれも出典の考え方を参考にこのアプリ用に書き起こしたもので、原典の質問票そのものではありません">
      <ul class="cr-fw">
        <li><b>キャリア構成インタビュー</b>（M.L.サビカス）… 憧れ・好きな場・物語・言葉・古い記憶から、自分の物語を見つける → 自分を知る</li>
        <li><b>キャリア・アダプタビリティ</b>（M.L.サビカス）… 関心・統制・好奇心・自信 → 適応力</li>
        <li><b>キャリア・アンカー</b>（E.H.シャイン）… 手放したくない8つの軸 → 自分を知る</li>
        <li><b>見えない資産</b>（L.グラットン、A.スコット『LIFE SHIFT』）… 生産性・活力・変身の3つ → 適応力</li>
        <li><b>計画的偶発性</b>（J.D.クランボルツ）… 偶然を活かす5つの行動 → 適応力</li>
        <li><b>Will / Can / Must</b> … やりたい・できる・求められるの重なり → 自分を知る</li>
        <li><b>ポータブルスキル</b>（厚生労働省）／<b>社会人基礎力</b>（経済産業省「人生100年時代の社会人基礎力」）→ スキル</li>
        <li><b>ジョブ・カード</b>（厚生労働省）… キャリア・プラン、職務経歴、資格の3つにまとめる → 右上のボタン</li>
        <li><b>ライフライン</b> … 気持ちの浮き沈みを年齢で描く → 経歴（振り返り・棚卸の人生曲線とつながる）</li>
        <li><b>価値観カード</b>・<b>6つの興味のタイプ</b>（J.L.ホランド RIASEC）→ 自分を知る</li>
        <li><b>ライフ・キャリア・レインボー</b>（D.E.スーパー）… 仕事・学び・家庭・地域・余暇の役割の配分 → セカンドキャリア</li>
        <li><b>4S</b>（N.K.シュロスバーグ）… 状況・自己・支援・戦略で移る準備を点検 → セカンドキャリア</li>
        <li><b>人生の輪</b> … 8つの面の満足度 → 夢・目標の「ライフバランス」</li>
      </ul>
      <div class="row-end"><button class="btn soft small" onClick=${() => go('vision', 'wheel')}>ライフバランス（人生の輪）へ</button><button class="btn soft small" onClick=${() => go('learn')}>学びへ</button><button class="btn soft small" onClick=${() => go('money', 'future')}>お金のシミュレーションへ</button><span style="flex:1"></span><button class="btn ghost small" onClick=${onJobCard}>ジョブ・カード風にまとめる</button></div>
    <//>`
}

/* ================= ジョブ・カード風のまとめ（コピーして使う） ================= */
const Gained = ({ c }) => html`${c.learnings && html`<div class="muted">学び：${c.learnings}</div>`}${(c.skills || []).length > 0 && html`<div class="muted">身についたスキル：${c.skills.join('、')}</div>`}`
const gained = c => `${c.learnings ? `\n  学び：${c.learnings}` : ''}${(c.skills || []).length ? `\n  身についたスキル：${c.skills.join('、')}` : ''}`
function JobCard({ s, onClose }) {
  const d = useMemo(() => {
    const vals = sheetOf(s, 'values'), v = sheetOf(s, 'vision35'), iv = sheetOf(s, 'interview'), pp = sheetOf(s, 'purpose')
    const wcm = s.profile.settings?.wcm || {}
    const ri = latestCheck(s, 'riasec'), po = latestCheck(s, 'portable'), an = latestCheck(s, 'anchor')
    const strengths = [
      ...(po ? rankDims(CHECKS.portable, po.data.scores).filter(x => po.data.scores[x.key] >= 4).map(x => x.label) : []),
      ...s.ld_skills.filter(k => k.level >= 4).map(k => k.name),
    ]
    const groups = examGroups(s.ld_learn_entries || [], s.ld_learn_subjects || [])
    return {
      plan: [
        ['価値観（大切にしたいこと）', (vals.top || []).join('、') || (s.profile.core_values || []).join('、')],
        ['興味・関心', ri ? `${riasecCode(ri.data.scores)}（${rankDims(CHECKS.riasec, ri.data.scores).slice(0, 3).map(x => x.desc).join('／')}）` : ''],
        ['仕事で大切にしたい軸', an ? rankDims(CHECKS.anchor, an.data.scores).slice(0, 2).map(x => x.label).join('・') : ''],
        ['強み', [...new Set(strengths)].join('、') || wcm.can || ''],
        ['自分の物語', iv.theme || ''],
        ['将来取り組みたい仕事・在りたい姿', [v.headline, v.role].filter(Boolean).join('。') || wcm.will || ''],
        ['これからの能力開発', s.ld_skills.filter(k => k.target_level > k.level).map(k => `${k.name}（${k.level}→${k.target_level}）`).join('、')],
        ['行動計画', itemsOf(s, 'action').filter(a => a.data.status !== 'done').map(a => `${a.title}${a.data.due ? `（${fmtDate(a.data.due)}まで）` : ''}`).join('／')],
        ['働く目的', pp.workWhy || ''],
      ],
      jobs: [...s.ld_career].filter(c => kindOf(c) === 'job').sort((a, b) => (a.start_date > b.start_date ? 1 : -1)),
      edu: [...s.ld_career].filter(c => kindOf(c) !== 'job').sort((a, b) => (a.start_date > b.start_date ? 1 : -1)),
      certs: groups.filter(g => g.passed.length).map(g => { const e = g.passed[g.passed.length - 1]; return `${g.name}（${fmtYM(e.day || e.month)} 合格）` })
        .concat(groups.filter(g => !g.passed.length && g.best != null).map(g => `${g.name} ${g.best}`)),
    }
  }, [s])
  const text = () => [
    '■ キャリア・プランシート（様式1 相当）', ...d.plan.map(([l, x]) => `【${l}】${x || '（未記入）'}`), '',
    '■ 職務経歴（様式2 相当）', ...d.jobs.map(c => `${fmtYM(c.start_date)}〜${c.end_date ? fmtYM(c.end_date) : '現在'}　${c.org}　${c.role}\n  職務：${c.summary || ''}\n  成果：${c.achievements || ''}${gained(c)}`), '',
    '■ 免許・資格（様式3-1 相当）', ...(d.certs.length ? d.certs : ['（なし）']), '',
    '■ 学習歴・その他の経歴（様式3-2 相当）', ...(d.edu.length ? d.edu.map(c => `${fmtYM(c.start_date)}〜${c.end_date ? fmtYM(c.end_date) : '在学中'}　${c.org}　${c.role}${c.summary ? `\n  内容：${c.summary}` : ''}${c.achievements ? `\n  活動・成果：${c.achievements}` : ''}${gained(c)}`) : ['（なし）']),
  ].join('\n')
  const copy = async () => { try { await navigator.clipboard.writeText(text()); toast('テキストをコピーしました') } catch { toast('コピーできませんでした', 'error') } }
  return html`<${Modal} wide title="ジョブ・カード風のまとめ" onClose=${onClose} footer=${html`<span class="muted small">公式の様式ではありません。転記用の下書きです</span><span style="flex:1"></span><button class="btn ghost" onClick=${onClose}>閉じる</button><button class="btn" onClick=${copy}>テキストをコピー</button>`}>
    <p class="hint" style="margin-top:0">厚生労働省のジョブ・カード（キャリア・プランシート／職務経歴シート／職業能力証明シート）の項目に沿って、このボードの記録を並べたものです。</p>
    <h4 class="jc-h">キャリア・プランシート（様式1 相当）</h4>
    <dl class="jc">${d.plan.map(([l, x]) => html`<dt>${l}</dt><dd>${x || html`<span class="muted">（未記入）</span>`}</dd>`)}</dl>
    <h4 class="jc-h">職務経歴（様式2 相当）</h4>
    ${d.jobs.length ? html`<dl class="jc">${d.jobs.map(c => html`<dt>${fmtYM(c.start_date)}〜${c.end_date ? fmtYM(c.end_date) : '現在'}</dt><dd><b>${c.org}　${c.role}</b>${c.summary && html`<div>${c.summary}</div>`}${c.achievements && html`<div class="muted">成果：${c.achievements}</div>`}<${Gained} c=${c} /></dd>`)}</dl>` : html`<p class="muted small">経歴のタブで職歴を書くと並びます</p>`}
    <h4 class="jc-h">免許・資格（様式3-1 相当）</h4>
    <p class="small">${d.certs.length ? d.certs.join('、') : html`<span class="muted">学びのロードマップで試験に合格や点数をつけると並びます</span>`}</p>
    <h4 class="jc-h">学習歴・その他の経歴（様式3-2 相当）</h4>
    ${d.edu.length ? html`<dl class="jc">${d.edu.map(c => html`<dt>${fmtYM(c.start_date)}〜${c.end_date ? fmtYM(c.end_date) : '在学中'}</dt><dd><b>${c.org}　${c.role}</b>${c.summary && html`<div>${c.summary}</div>`}${c.achievements && html`<div class="muted">活動・成果：${c.achievements}</div>`}<${Gained} c=${c} /></dd>`)}</dl>` : html`<p class="muted small">経歴のタブで学歴を書くと並びます</p>`}
  <//>`
}
