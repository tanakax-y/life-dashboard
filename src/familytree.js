// 家系図の計算：どの系統の人か（classify）・並べ方（layout まとめて／layoutSplit 系統で分ける）・線（lines）。画面は src/pages/network-family.js
export const BOX = { w: 132, h: 54, gap: 18, pgap: 26, row: 96, pad: 24, top: 30 }
export const parentsOf = p => (Array.isArray(p.parent_ids) ? p.parent_ids : []).filter(Boolean)
const genOf = r => Number(r.gen) || 0
const mean = a => a.reduce((x, y) => x + y, 0) / a.length

// 行どうしのつながり
function graph(rows) {
  const byId = new Map(rows.map(r => [r.id, r])), kids = new Map(), mates = new Map(rows.map(r => [r.id, new Set()]))
  for (const r of rows) {
    for (const p of parentsOf(r)) if (byId.has(p)) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(r.id) }
    if (r.partner_id && byId.has(r.partner_id)) { mates.get(r.id).add(r.partner_id); mates.get(r.partner_id).add(r.id) }
  }
  const ps = id => parentsOf(byId.get(id)).filter(x => byId.has(x))
  // 父・母（性別がわからなければ、書いてある順）
  const faMo = id => {
    const l = ps(id).map(x => byId.get(x))
    if (l.length === 1) return l[0].sex === 'f' ? [null, l[0].id] : [l[0].id, null]
    if (l.length > 1 && (l[0].sex === 'f' || l[1].sex === 'm') && l[0].sex !== l[1].sex) l.reverse()
    return [l[0]?.id || null, l[1]?.id || null]
  }
  const walk = (ids, next) => { const out = new Set([...ids].filter(id => byId.has(id))); for (const id of out) for (const x of next(id)) out.add(x); return out }
  return { byId, ps, faMo, kids: id => kids.get(id) || [], mates: id => [...mates.get(id)], up: ids => walk(ids, ps), down: ids => walk(ids, id => kids.get(id) || []) }
}

/* ---------- 系統 ----------
   自分から見て、祖父母それぞれの家（FF 父方の祖父・FM 父方の祖母・MF 母方の祖父・MM 母方の祖母）、
   祖父母の2人から下りる人（Fc 父ときょうだい・Mc 母ときょうだい）、自分の家（S）、配偶者の家（W）、どこにもつながらない人（X）。
   婿・嫁とその実家は、つながっている相手と同じ系統に入れる。親がわからない祖父母は、家を分けずに子と同じ系統に入れる */
const ORDER = ['FF', 'Fc', 'FM', 'S', 'MF', 'Mc', 'MM', 'W', 'X']
export function classify(rows) {
  const self = rows.find(r => r.is_self)
  if (!self) return null
  const G = graph(rows), cat = new Map(), head = {}
  const put = (ids, k) => { for (const id of ids) if (!cat.has(id)) cat.set(id, k) }
  const [fa, mo] = G.faMo(self.id)
  put(G.down([self.id]), 'S')
  put([...G.down([fa, mo].filter(Boolean))].filter(id => id !== fa && id !== mo), 'S')
  const sides = [['F', fa], ['M', mo]].filter(([, p]) => p && G.ps(p).length)
  for (const [k, p] of sides) put([...G.down(G.ps(p))].filter(x => !G.ps(p).includes(x)), k + 'c')
  for (const [k, p] of sides) G.faMo(p).forEach((g, i) => {
    if (!g) return
    if (G.ps(g).length) { head[k + 'FM'[i]] = g; put(G.down(G.up([g])), k + 'FM'[i]) } else put([g], k + 'c')
  })
  put([fa, mo].filter(Boolean), 'S')
  const mate = self.partner_id && G.byId.has(self.partner_id) ? self.partner_id : G.mates(self.id)[0]
  if (mate) put(G.ps(mate).length ? G.down(G.up([mate])) : [mate], G.ps(mate).length ? 'W' : 'S')
  const q = [...cat.keys()]
  for (const id of q) for (const x of [...G.mates(id), ...G.kids(id), ...G.ps(id)]) if (!cat.has(x)) { cat.set(x, cat.get(id)); q.push(x) }
  put(rows.map(r => r.id), 'X')
  const nm = id => G.byId.get(id).name
  const sideName = k => ({ F: '父', M: '母' }[k])
  const label = k => k === 'S' ? '自分の家' : k === 'X' ? 'つながりのない人' : k === 'W' ? `${{ f: '妻', m: '夫' }[G.byId.get(mate).sex] || '配偶者'}の家`
    : k[1] === 'c' ? `${sideName(k[0])}ときょうだい` : `${sideName(k[0])}方の${k[1] === 'F' ? '祖父' : '祖母'}の家`
  const count = {}; for (const k of cat.values()) count[k] = (count[k] || 0) + 1
  const list = ORDER.filter(k => count[k]).map(k => ({ k, label: label(k), who: head[k] ? nm(head[k]) : '', n: count[k] }))
  // その系統だけを出すとき、自分までのつながりとして一緒に出す人
  const link = k => {
    const p = k[0] === 'F' ? fa : k[0] === 'M' ? mo : null
    if (p) return [self.id, p, ...G.ps(p)]
    return k === 'X' ? [] : k === 'S' ? [fa, mo, mate].filter(Boolean) : [self.id]
  }
  const both = new Set(sides.map(x => x[0]))
  // 系統で分けるときの列。片方の親の実家しかわからなければ、自分の家は、わかっているほうの親の列に入れる
  const home = both.size === 1 ? [...both][0] + 'c' : 'S'
  return { cat, head, list, self: self.id, link, lane: k => (k === 'S' || k === 'W' ? home : k) }
}
export const only = (rows, C, k) => { const keep = new Set(C.link(k)); return rows.filter(r => C.cat.get(r.id) === k || keep.has(r.id)) }

// 再婚：いちばん多くつながる人を真ん中に、前の配偶者を左、今の配偶者を右に
function hubOrder(comp) {
  const deg = x => comp.filter(o => o !== x && (o.partner_id === x.id || x.partner_id === o.id)).length
  const hub = comp.slice().sort((a, b) => deg(b) - deg(a))[0]
  const rest = comp.filter(x => x !== hub)
  return [...rest.filter(x => hub.partner_id !== x.id), hub, ...rest.filter(x => hub.partner_id === x.id)]
}

/* ---------- まとめて：世代ごとに詰めて並べる ---------- */
// 何回か並べ直す：1回目の子の位置を手がかりに、親のいない夫婦（婿・嫁の実家など）を子の真上に寄せる
export function layout(rows) {
  const kidsOf = new Map()
  for (const r of rows) for (const p of parentsOf(r)) { if (!kidsOf.has(p)) kidsOf.set(p, []); kidsOf.get(p).push(r.id) }
  let L = layoutOnce(rows, null)
  for (let i = 0; i < 3; i++) {
    const hint = id => { const xs = (kidsOf.get(id) || []).map(k => L.pos.get(k)).filter(Boolean).map(q => q.x + BOX.w / 2); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null }
    L = layoutOnce(rows, hint)
  }
  return L
}
function layoutOnce(rows, hint) {
  const byId = new Map(rows.map(r => [r.id, r]))
  const gens = [...new Set(rows.map(r => Number(r.gen) || 0))].sort((a, b) => a - b)
  const pos = new Map() // id → { x（左端）, y }
  let maxX = 0
  gens.forEach((g, gi) => {
    const y = BOX.top + gi * BOX.row
    const ppl = rows.filter(r => (Number(r.gen) || 0) === g)
    // 親の真ん中（親が上に置けていれば）
    const want = r => {
      const xs = parentsOf(r).map(id => pos.get(id)).filter(Boolean).map(q => q.x + BOX.w / 2)
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null
    }
    // 単位：本人＋同じ世代の配偶者
    const seen = new Set(), units = []
    for (const r of ppl) {
      if (seen.has(r.id)) continue
      // 配偶者でつながる人をまとめる（再婚なら3人以上。前の配偶者は配偶者の欄がこの人を指している）
      const comp = [r]; seen.add(r.id)
      for (let i = 0; i < comp.length && comp.length < 5; i++) {
        const m = comp[i]
        for (const o of ppl) {
          if (seen.has(o.id)) continue
          if (o.id === m.partner_id || o.partner_id === m.id) { comp.push(o); seen.add(o.id) }
        }
      }
      let u
      if (comp.length <= 2) {
        u = comp
        // 親が上にいる人を左に（婿・嫁は右に並ぶ。自分は左）
        u.sort((a, b) => (a.is_self ? -1 : b.is_self ? 1 : 0) || (want(a) == null) - (want(b) == null) || (want(a) ?? 0) - (want(b) ?? 0))
      } else {
        u = hubOrder(comp)
      }
      const ws = u.map(want).filter(x => x != null)
      // 親が上にいなければ、前の回の子の真ん中の上に
      const hs = hint ? u.map(x => hint(x.id)).filter(x => x != null) : []
      const hk = hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : null
      units.push({ u, key: ws.length ? Math.min(...ws) : hk, pkey: parentsOf(u.find(x => parentsOf(x).length) || u[0]).slice().sort().join(','), pos: Math.min(...u.map(x => x.position || 0)) })
    }
    units.sort((a, b) => (a.key == null) - (b.key == null) || (a.key ?? 0) - (b.key ?? 0) || a.pos - b.pos)
    // 同じ親のきょうだいをまとめて、親の真ん中の下に寄せる（重なるときは右へ押す）
    const groups = []
    for (const u of units) { const last = groups[groups.length - 1]; if (last && u.pkey && last.pkey === u.pkey) last.units.push(u); else groups.push({ pkey: u.pkey, units: [u], key: u.key }) }
    const uw = u => u.u.length * BOX.w + (u.u.length - 1) * BOX.pgap
    let cur = BOX.pad
    for (const gr of groups) {
      const width = gr.units.reduce((s, u) => s + uw(u), 0) + (gr.units.length - 1) * BOX.gap
      let x = gr.key != null ? Math.max(cur, gr.key - width / 2) : cur
      for (const u of gr.units) {
        u.u.forEach((p, i) => pos.set(p.id, { x: x + i * (BOX.w + BOX.pgap), y }))
        x += uw(u) + BOX.gap
      }
      cur = x + BOX.gap
      maxX = Math.max(maxX, x)
    }
  })
  // 親がまだ置けていない（下の世代に親がいる）ときのため、はみ出しを左に詰める
  const minX = Math.min(...[...pos.values()].map(p => p.x), BOX.pad)
  for (const p of pos.values()) p.x += BOX.pad - minX
  const W = Math.max(...[...pos.values()].map(p => p.x + BOX.w), 300) + BOX.pad
  const H = BOX.top + gens.length * BOX.row - (BOX.row - BOX.h) + BOX.pad
  return { pos, gens, W, H }
}

/* ---------- 系統で分ける：系統ごとに縦の列に分ける ----------
   祖父の家は左、祖母の家は右、2人の子（親ときょうだい）は間の列。列の中は、段ごとの並び順を先に決めてから（order）、
   親子ができるだけ真上・真下に来る位置を探す（place） */
const LANE = { gap: 20, pad: 16, fam: 40, head: 40 }
export function layoutSplit(rows, C) {
  const G = graph(rows)
  const gens = [...new Set(rows.map(genOf))].sort((a, b) => a - b)
  const pos = new Map(), lanes = []
  const top = BOX.top + LANE.head
  let x0 = BOX.pad
  for (const k of ORDER) {
    const mem = rows.filter(r => C.lane(C.cat.get(r.id)) === k)
    if (!mem.length) continue
    const xs = place(order(mem, G, C, k), G)
    const lo = Math.min(...xs.values()), hi = Math.max(...xs.values()) + BOX.w
    for (const [id, x] of xs) pos.set(id, { x: x - lo + x0 + LANE.pad, y: top + gens.indexOf(genOf(G.byId.get(id))) * BOX.row })
    const w = hi - lo + LANE.pad * 2
    lanes.push({ k, x: x0, w, gens: new Set(mem.map(genOf)) })
    x0 += w + LANE.gap
  }
  return { pos, gens, lanes, top, W: x0 - LANE.gap + BOX.pad, H: top + gens.length * BOX.row - (BOX.row - BOX.h) + BOX.pad }
}

// 列の中の、段ごとの並び順（線が交わらないように、父の側 → きょうだい → 母の側の順にたどる）
function order(mem, G, C, lane) {
  const inLane = new Set(mem.map(r => r.id)), seen = new Set(), busy = new Set(), out = new Map()
  const free = id => id && inLane.has(id) && !seen.has(id)
  const push = id => { seen.add(id); const g = genOf(G.byId.get(id)); if (!out.has(g)) out.set(g, []); out.get(g).push(id) }
  const anchor = C.head[lane], spine = anchor ? G.up([anchor]) : new Set()
  const toSelf = G.up([C.self])
  const at = id => G.byId.get(id).position || 0
  // きょうだいは登録した順。自分につながる人は右端（配偶者の実家を右に続けるため）
  const sibs = l => [...new Set(l)].sort((a, b) => toSelf.has(a) - toSelf.has(b) || at(a) - at(b))
  const above = q => { const [a, b] = G.faMo(q); if (!free(a) && !free(b)) return; if (free(a)) up(a, 'end', b); if (free(b)) up(b, 'start', a); for (const x of sibs([a, b].filter(Boolean).flatMap(G.kids))) down(x) }
  // 先祖をさかのぼる。夫は自分のきょうだいの右端、妻は左端に置いて、隣り合わせにする
  function up(p, side, main) {
    if (!free(p) || busy.has(p)) return
    busy.add(p) // 親子が輪になっているデータでも止まるように
    const [a, b] = G.faMo(p)
    const extra = G.mates(p).filter(q => q !== main && free(q) && !spine.has(q))
    const rest = sibs([a, b].filter(Boolean).flatMap(G.kids)).filter(x => x !== p)
    const grp = x => { const q = G.ps(x); return (!q.includes(b) ? 0 : !q.includes(a) ? 2 : 1) }
    if (a && b) rest.sort((x, y) => grp(x) - grp(y))
    if (side === 'end') extra.forEach(q => G.faMo(q).forEach((z, i, l) => free(z) && up(z, i ? 'start' : 'end', l[1 - i])))
    if (free(a)) up(a, 'end', b)
    if (side === 'end') { rest.forEach(down); extra.filter(free).forEach(push); push(p) } else { push(p); extra.filter(free).forEach(push); rest.forEach(down) }
    if (free(b)) up(b, 'start', a)
    if (side !== 'end') extra.forEach(q => G.faMo(q).forEach((z, i, l) => free(z) && up(z, i ? 'start' : 'end', l[1 - i])))
  }
  // 本人と配偶者を置いて、子孫をたどる
  function down(x) {
    if (!free(x) || (spine.has(x))) return
    const g = genOf(G.byId.get(x)), comp = [x]
    for (const m of comp) for (const q of G.mates(m)) if (comp.length < 5 && free(q) && !spine.has(q) && !comp.includes(q) && genOf(G.byId.get(q)) === g) comp.push(q)
    const u = comp.length > 2 ? hubOrder(comp.map(id => G.byId.get(id))).map(r => r.id) : comp
    u.forEach(push)
    const mid = k => mean(G.ps(k).map(p => u.indexOf(p)).filter(i => i >= 0))
    sibs(u.flatMap(G.kids)).sort((a, b) => mid(a) - mid(b)).forEach(down)
    for (const q of u) if (q !== x) above(q)
  }
  if (anchor) up(anchor, lane[1] === 'F' ? 'end' : 'start', null)
  const left = mem.slice().sort((a, b) => (C.cat.get(a.id) === 'W') - (C.cat.get(b.id) === 'W') || genOf(a) - genOf(b) || toSelf.has(a.id) - toSelf.has(b.id) || (a.position || 0) - (b.position || 0))
  for (const r of left) if (!G.ps(r.id).some(free) && free(r.id)) down(r.id)
  for (const r of left) if (free(r.id)) { spine.delete(r.id); down(r.id) }
  return out
}

// 並び順を変えずに、親子が上下にそろう横の位置を求める（段ごとに、行きたい位置との差の2乗がいちばん小さくなるように置くのを繰り返す）
function place(rowsOf, G) {
  const x = new Map()
  const rows = [...rowsOf.keys()].sort((a, b) => a - b).map(g => {
    // 隣り合う夫婦は1つのかたまりとして動かす
    const bl = []
    for (const id of rowsOf.get(g)) {
      const last = bl[bl.length - 1]
      if (last && G.mates(id).includes(last.ids[last.ids.length - 1])) last.ids.push(id)
      else bl.push({ ids: [id] })
    }
    const pk = b => b.ids.flatMap(G.ps)
    let c = 0
    bl.forEach((b, i) => {
      if (i) { const p = bl[i - 1], sib = pk(b).some(q => pk(p).includes(q)); c += p.ids.length * (BOX.w + BOX.pgap) - BOX.pgap + (sib ? BOX.gap : LANE.fam) }
      b.off = c; b.x = c
    })
    return bl
  })
  const put = b => b.ids.forEach((id, i) => x.set(id, b.x + i * (BOX.w + BOX.pgap)))
  rows.forEach(r => r.forEach(put))
  const fams = new Map()
  for (const id of x.keys()) { const ps = G.ps(id).filter(p => x.has(p)); if (ps.length) { const k = ps.slice().sort().join(); if (!fams.has(k)) fams.set(k, { ps, kids: [] }); fams.get(k).kids.push(id) } }
  const famsOf = new Map()
  for (const f of fams.values()) for (const id of [...f.ps, ...f.kids]) { if (!famsOf.has(id)) famsOf.set(id, []); famsOf.get(id).push(f) }
  // きょうだいは、いちばん詰めて並べたとき（off）の形のまま、親の真ん中の下へ。親は、子の端と端の真ん中の上へ
  const off = new Map(rows.flat().flatMap(b => b.ids.map((id, i) => [id, b.off + i * (BOX.w + BOX.pgap)])))
  const mid = a => (Math.min(...a) + Math.max(...a)) / 2
  for (const f of fams.values()) f.mid = mid(f.kids.map(k => off.get(k)))
  const shift = (id, dir) => (famsOf.get(id) || []).filter(f => (dir > 0 ? f.ps : f.kids).includes(id)).map(f => {
    const pc = mean(f.ps.map(p => x.get(p)))
    return dir > 0 ? mid(f.kids.map(k => x.get(k))) - pc : pc + off.get(id) - f.mid - x.get(id)
  })
  const settle = (row, wKid, wPar) => {
    const st = [] // 右へ並ぶ順を守った最小2乗（隣とぶつかったら、まとめて平均の位置へ）
    for (const b of row) {
      const kd = b.ids.flatMap(id => shift(id, 1)), pd = b.ids.flatMap(id => shift(id, -1))
      const w = (kd.length ? wKid : 0) + (pd.length ? wPar : 0)
      const want = b.x + (w ? ((kd.length ? mean(kd) * wKid : 0) + (pd.length ? mean(pd) * wPar : 0)) / w : 0)
      st.push({ w: w || 0.05, v: want - b.off, bs: [b] })
      while (st.length > 1 && st[st.length - 2].v > st[st.length - 1].v) {
        const q = st.pop(), p = st[st.length - 1]
        p.v = (p.v * p.w + q.v * q.w) / (p.w + q.w); p.w += q.w; p.bs.push(...q.bs)
      }
    }
    for (const s of st) for (const b of s.bs) { b.x = s.v + b.off; put(b) }
  }
  for (let i = 0; i < 60; i++) {
    for (const r of rows) settle(r, 0.3, 1)
    for (const r of rows.slice().reverse()) settle(r, 1, 0.3)
  }
  return x
}

/* ---------- 線 ---------- */
export function lines(rows, pos, C) {
  const out = [], done = new Set()
  const byY = new Map()
  for (const p of pos.values()) { if (!byY.has(p.y)) byY.set(p.y, []); byY.get(p.y).push(p) }
  // 2人の間に別の人がいる夫婦は、線を箱の下に通す
  const blocked = (a, b) => byY.get(a.y).some(q => q.x > Math.min(a.x, b.x) + 1 && q.x < Math.max(a.x, b.x) - 1)
  const LOW = BOX.h + 8
  for (const r of rows) {
    const p = r.partner_id && pos.get(r.partner_id), a = pos.get(r.id)
    if (!p || !a || Math.abs(p.y - a.y) > 1) continue
    const k = [r.id, r.partner_id].sort().join('|'); if (done.has(k)) continue; done.add(k)
    const [l, rr] = a.x < p.x ? [a, p] : [p, a]
    const lx = l.x + BOX.w - 24, rx = rr.x + 24, b = l.y + BOX.h
    out.push({ k: 'm' + k, cls: 'ft-mar', d: blocked(l, rr)
      ? `M${lx} ${b}V${l.y + LOW + 3}H${rx}V${b}M${lx + 6} ${b}V${l.y + LOW - 3}H${rx - 6}V${b}`
      : `M${l.x + BOX.w} ${l.y + BOX.h / 2 - 3}H${rr.x}M${l.x + BOX.w} ${l.y + BOX.h / 2 + 3}H${rr.x}` })
  }
  // 親子：同じ親の組ごとに、親（2人なら間）から下りて横の線、子へ
  const fam = new Map()
  for (const r of rows) {
    const ps = parentsOf(r).filter(id => pos.get(id)); if (!ps.length || !pos.get(r.id)) continue
    const k = ps.slice().sort().join(','); if (!fam.has(k)) fam.set(k, { ps, kids: [] }); fam.get(k).kids.push(r.id)
  }
  const buses = new Map()
  const all = [...fam].map(([k, f]) => {
    const pp = f.ps.map(id => pos.get(id)).sort((a, b) => a.x - b.x), kids = f.kids.map(id => pos.get(id))
    const xs = kids.map(c => c.x + BOX.w / 2), ky = Math.min(...kids.map(c => c.y))
    let sx = mean(pp.map(p => p.x + BOX.w / 2)), sy = Math.max(...pp.map(p => p.y)) + BOX.h
    if (pp.length === 2 && Math.abs(pp[0].y - pp[1].y) < 1) {
      const low = blocked(pp[0], pp[1])
      sy = pp[0].y + (low ? LOW : BOX.h / 2) + 3
      // 離れている夫婦は、2人の間でいちばん子に近いところから下ろす
      if (pp[1].x - pp[0].x > BOX.w + BOX.pgap + 1) sx = Math.max(pp[0].x + BOX.w + 8, Math.min(pp[1].x - 8, mean([Math.min(...xs), Math.max(...xs)])))
    }
    // ひとりっ子で、ほとんど真下なら、折らずにまっすぐ下ろす
    if (xs.length === 1 && Math.abs(sx - xs[0]) < (pp.length === 1 ? 40 : 11)) sx = xs[0]
    return { k, f, kids, xs, ky, sx, sy, lo: Math.min(sx, ...xs), hi: Math.max(sx, ...xs) }
  }).sort((a, b) => a.lo - b.lo)
  for (const { k, f, kids, xs, ky, sx, sy, lo, hi } of all) {
    // 別の家族の横の線と重なるときは、高さをずらして見分けられるように
    if (!buses.has(ky)) buses.set(ky, [])
    const used = buses.get(ky), lv = [18, 25, 11]
    const free = lv.find(h => !used.some(u => u.h === h && u.lo < hi + 6 && lo < u.hi + 6)) ?? 18
    used.push({ h: free, lo, hi })
    const bus = ky - free
    out.push({ k: 'f' + k, cls: 'ft-kid', cat: C?.cat.get(f.kids[0]), d: `M${sx} ${sy}V${bus}M${lo} ${bus}H${hi}${kids.map((c, i) => `M${xs[i]} ${bus}V${c.y}`).join('')}` })
  }
  return out
}
