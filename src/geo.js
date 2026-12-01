// 地図と地名：世界地図（world-atlas）・日本の都道府県（jpn-atlas）・地名検索（OpenStreetMap Nominatim）
// 地図データと d3 は「旅の記録」を開いたときだけ読み込む（サービスワーカーが CDN を端末に保存する）
import { round } from './lib.js'

// ISO 3166-1 数字コード（world-atlas の id）→ 2文字コード。i18n-iso-countries の codes.json から作成
const CODES = '004AF008AL010AQ012DZ016AS020AD024AO028AG031AZ032AR036AU040AT044BS048BH050BD051AM052BB056BE060BM064BT068BO070BA072BW074BV076BR084BZ086IO090SB092VG096BN100BG104MM108BI112BY116KH120CM124CA132CV136KY140CF144LK148TD152CL156CN158TW162CX166CC170CO174KM175YT178CG180CD184CK188CR191HR192CU196CY203CZ204BJ208DK212DM214DO218EC222SV226GQ231ET232ER233EE234FO238FK239GS242FJ246FI248AX250FR254GF258PF260TF262DJ266GA268GE270GM275PS276DE288GH292GI296KI300GR304GL308GD312GP316GU320GT324GN328GY332HT334HM336VA340HN344HK348HU352IS356IN360ID364IR368IQ372IE376IL380IT384CI388JM392JP398KZ400JO404KE408KP410KR414KW417KG418LA422LB426LS428LV430LR434LY438LI440LT442LU446MO450MG454MW458MY462MV466ML470MT474MQ478MR480MU484MX492MC496MN498MD499ME500MS504MA508MZ512OM516NA520NR524NP528NL531CW533AW534SX535BQ540NC548VU554NZ558NI562NE566NG570NU574NF578NO580MP581UM583FM584MH585PW586PK591PA598PG600PY604PE608PH612PN616PL620PT624GW626TL630PR634QA638RE642RO643RU646RW652BL654SH659KN660AI662LC663MF666PM670VC674SM678ST682SA686SN688RS690SC694SL702SG703SK704VN705SI706SO710ZA716ZW724ES728SS729SD732EH740SR744SJ748SZ752SE756CH760SY762TJ764TH768TG772TK776TO780TT784AE788TN792TR795TM796TC798TV800UG804UA807MK818EG826GB831GG832JE833IM834TZ840US850VI854BF858UY860UZ862VE876WF882WS887YE894ZM983XK'
export const NUM2A2 = {}, A22NUM = {}
for (let i = 0; i < CODES.length; i += 5) { const n = CODES.slice(i, i + 3), a = CODES.slice(i + 3, i + 5); NUM2A2[n] = a; A22NUM[a] = n }

const dn = (() => { try { return new Intl.DisplayNames(['ja'], { type: 'region' }) } catch { return null } })()
export function countryName(a2) { if (!a2) return ''; try { return dn?.of(a2) || a2 } catch { return a2 } }
let countryOpts
export const countryOptions = () => (countryOpts ||= Object.keys(A22NUM).filter(a => a !== 'AQ' && a !== 'BV' && a !== 'HM').map(a => [a, countryName(a)]).sort((x, y) => x[1].localeCompare(y[1], 'ja')))

// 都道府県（index + 1 が都道府県コード）
export const PREFS = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県',
  '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県']
export const prefName = code => PREFS[Number(code) - 1] || ''
const bare = s => String(s || '').trim().replace(/[都道府県]$/, '')
export function prefCode(name) {
  if (!name) return null
  let i = PREFS.indexOf(String(name).trim())
  if (i < 0) i = PREFS.findIndex(p => bare(p) === bare(name))
  return i < 0 ? null : String(i + 1).padStart(2, '0')
}

/* ---------- 地名検索（ボタンを押したときだけ。1回1リクエスト） ----------
   日本語の地名は Nominatim（OpenStreetMap）が強い。つながらないときは Open-Meteo の地名検索で代わりに探す */
const placeLabel = (pref, country, region) => [pref ? prefName(pref) : region, country === 'JP' ? (pref ? '' : '日本') : countryName(country)].filter(Boolean).join('・')
export async function searchPlaces(q) {
  q = String(q || '').trim()
  if (!q) return []
  const seen = new Set(), dedupe = rows => rows.filter(r => { const k = `${r.name}|${r.country}|${r.pref}`; if (seen.has(k)) return false; seen.add(k); return true })
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=6&accept-language=ja`)
    if (r.ok) {
      const rows = (await r.json()).map(x => {
        const ad = x.address || {}, country = (ad.country_code || '').toUpperCase() || null
        const region = ad.province || ad.state || ''
        const pref = country === 'JP' ? prefCode(region) : null
        return { name: x.name || String(x.display_name || '').split(',')[0], country, pref, lat: round(Number(x.lat), 4), lng: round(Number(x.lon), 4), label: placeLabel(pref, country, region) }
      }).filter(x => x.name && isFinite(x.lat) && isFinite(x.lng))
      if (rows.length) return dedupe(rows)
    }
  } catch { /* 次の検索先へ */ }
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=ja&format=json`)
    if (r.ok) {
      const rows = ((await r.json()).results || []).map(x => {
        const country = x.country_code || null, pref = country === 'JP' ? prefCode(x.admin1) : null
        return { name: x.name, country, pref, lat: round(x.latitude, 4), lng: round(x.longitude, 4), label: placeLabel(pref, country, x.admin1 || '') }
      })
      return dedupe(rows)
    }
  } catch { /* 見つからない扱い */ }
  return []
}

/* ---------- 地図データ ---------- */
let libP
const lib = () => (libP ||= Promise.all([import('https://esm.sh/d3-geo@3.1.1'), import('https://esm.sh/topojson-client@3.1.0')])
  .then(([d3, topo]) => ({ d3, topo })).catch(e => { libP = null; throw e }))
const getJson = url => fetch(url).then(r => { if (!r.ok) throw new Error(`地図データを読めませんでした（${r.status}）`); return r.json() })

// いちばん大きい陸地の中心（フランス本土など。海外領土に引っぱられないように）
function mainCentroid(d3, f) {
  const g = f.geometry
  if (g?.type !== 'MultiPolygon') return d3.geoCentroid(f)
  let best = null, area = -1
  for (const coords of g.coordinates) { const p = { type: 'Polygon', coordinates: coords }, a = d3.geoArea(p); if (a > area) { area = a; best = p } }
  return d3.geoCentroid(best)
}

// 世界地図は「平面（経度を回して横にスライドできる）」と「地球儀（ドラッグで回す）」の2通りで描く。
// どちらも向き（回転）が変わるたびに描き直すので、ここでは国の形と投影の作り方だけを返す
let worldP
export function loadWorld() {
  return (worldP ||= Promise.all([lib(), getJson('https://unpkg.com/world-atlas@2.0.2/countries-110m.json')]).then(([{ d3, topo }, w]) => {
    const feats = topo.feature(w, w.objects.countries).features.filter(f => f.id !== '010') // 南極は描かない
    const W = 960, H = 480
    const fit = d3.geoEqualEarth().fitExtent([[4, 4], [W - 4, H - 4]], { type: 'FeatureCollection', features: feats })
    const scale = fit.scale(), translate = fit.translate()
    const countries = feats.map(f => {
      const a2 = NUM2A2[f.id] || null
      return { id: f.id, a2, name: a2 ? countryName(a2) : f.properties?.name || '', f }
    })
    const centroid = {}; for (const c of countries) if (c.a2) centroid[c.a2] = mainCentroid(d3, c.f) // [経度, 緯度]
    const grat = d3.geoGraticule10()
    const draw = projection => {
      const path = d3.geoPath(projection)
      return { countries: countries.map(c => ({ a2: c.a2, name: c.name, d: path(c.f) })), graticule: path(grat), project: (lng, lat) => projection([lng, lat]), path }
    }
    // 平面：lng0 は中央に来る経度のずらし量（度）
    const flatAt = lng0 => draw(d3.geoEqualEarth().scale(scale).translate(translate).rotate([lng0, 0]))
    // 地球儀：rot = [経度, 緯度] の回転（度）、k = 拡大率
    const R = H / 2 - 12
    const globeAt = (rot, k) => {
      const p = d3.geoOrthographic().scale(R * k).translate([W / 2, H / 2]).rotate(rot).clipAngle(90)
      const out = draw(p)
      const center = [-rot[0], -rot[1]]
      return { ...out, R: R * k, sphere: out.path({ type: 'Sphere' }), visible: (lng, lat) => d3.geoDistance([lng, lat], center) < Math.PI / 2 - 0.01 }
    }
    return { W, H, centroid, flatAt, globeAt, R }
  }).catch(e => { worldP = null; throw e }))
}

let japanP
export function loadJapan() {
  return (japanP ||= Promise.all([lib(), getJson('https://unpkg.com/jpn-atlas@1.0.2/japan/japan.json')]).then(([{ d3, topo }, j]) => {
    // jpn-atlas は SVG 座標に投影済み（850×760 ほど）。id は都道府県コード "01"〜"47"
    const fc = topo.feature(j, j.objects.prefectures)
    const path = d3.geoPath()
    const prefs = fc.features.map(f => ({ code: String(f.id).padStart(2, '0'), d: path(f), c: path.centroid(f) }))
    const [[x0, y0], [x1, y1]] = path.bounds(fc)
    return { prefs, box: [Math.floor(x0) - 4, Math.floor(y0) - 4, Math.ceil(x1 - x0) + 8, Math.ceil(y1 - y0) + 8] }
  }).catch(e => { japanP = null; throw e }))
}
