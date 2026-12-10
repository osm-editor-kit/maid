// Offline mock of the selection systems: rows are options, columns are backgrounds and lenses. Writes an SVG.
const W = 300,
  H = 210,
  PAD = 14,
  LABEL = 22,
  HEAD = 34
const options = [
  {
    id: 'A',
    name: "A · iD red #f6634f, white edge (today's hotfix, extended)",
    hue: '#f6634f',
    edge: '#ffffff',
  },
  {
    id: 'B',
    name: 'B · signal yellow #ffd60a, dark edge (Rapid lineage)',
    hue: '#ffd60a',
    edge: '#1b1b1b',
  },
  { id: 'C', name: 'C · cyan #00e5ff, dark edge (recommended)', hue: '#00e5ff', edge: '#0b1f33' },
]
type Bg = {
  name: string
  base: string
  extra: string
  road: string
  roadCasing: string
  lens?: 'bike' | 'parking'
}
const aerial = `<rect x="0" y="0" width="${W}" height="${H}" fill="#2a2f27"/><rect x="10" y="12" width="90" height="60" fill="#8a6f63"/><rect x="200" y="140" width="90" height="60" fill="#7a6458"/><circle cx="160" cy="40" r="22" fill="#34402a"/><circle cx="250" cy="50" r="18" fill="#3a4630"/><rect x="0" y="100" width="${W}" height="34" fill="#4a4a48"/>`
const bgs: Bg[] = [
  { name: 'aerial, iD style', base: '#2a2f27', extra: aerial, road: '#ffffff', roadCasing: '#444' },
  {
    name: 'light base, iD style',
    base: '#f2efe9',
    extra: `<rect width="${W}" height="${H}" fill="#f2efe9"/>`,
    road: '#ffffff',
    roadCasing: '#999',
  },
  {
    name: 'aerial, bike lens',
    base: '#2a2f27',
    extra: aerial,
    road: '#9a9a9a',
    roadCasing: '#555',
    lens: 'bike',
  },
  {
    name: 'aerial, parking lens',
    base: '#2a2f27',
    extra: aerial,
    road: '#9a9a9a',
    roadCasing: '#555',
    lens: 'parking',
  },
]
let defs = '',
  n = 0
// a ring around a path with a gap, made of edge / hue / edge (MapLibre: line-gap-width), masked so the inside stays visible
function ring(
  d: string,
  gap: number,
  hue: string,
  edge: string,
  ox: number,
  oy: number,
  thin = false,
  dash = '',
) {
  const id = `m${n++}`
  const e = thin ? 0.75 : 1.25,
    h = thin ? 1.5 : 2.5
  defs += `<mask id="${id}" maskUnits="userSpaceOnUse" x="${ox - 50}" y="${oy - 50}" width="${W + 100}" height="${H + 100}"><rect x="${ox - 50}" y="${oy - 50}" width="${W + 100}" height="${H + 100}" fill="white"/><path d="${d}" transform="translate(${ox},${oy})" stroke="black" stroke-width="${gap}" fill="none" stroke-linecap="round" stroke-linejoin="round"/></mask>`
  const s = (w: number, c: string, extra = '') =>
    `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`
  return `<g mask="url(#${id})" opacity="${thin ? 0.85 : 1}"><g transform="translate(${ox},${oy})">${s(gap + 2 * (2 * e + h), edge)}${s(gap + 2 * (e + h), hue, dash ? `stroke-dasharray="${dash}"` : '')}${s(gap + 2 * e, edge)}</g></g>`
}
// an area's band: outside the outline with a 3 px gap (MapLibre: line-offset on rings turned one way), mitred corners,
// so the area's own edge stays sharp and visible
function outlineOnTop(d: string, hue: string, edge: string) {
  const [x0, y0, x1, y1] = d
    .match(/[0-9.]+/g)!
    .map(Number)
    .slice(0, 4)
  const o = 5.5,
    r = `M${x0 - o} ${y0 - o} H${x1 + o} V${y1 + o} H${x0 - o} Z`
  return `<path d="${r}" stroke="${edge}" stroke-width="5" fill="none" stroke-linejoin="miter"/><path d="${r}" stroke="${hue}" stroke-width="2.5" fill="none" stroke-linejoin="miter"/>`
}
function circleRing(cx: number, cy: number, r: number, hue: string, edge: string) {
  return `<circle cx="${cx}" cy="${cy}" r="${r + 2.5}" fill="none" stroke="${edge}" stroke-width="5"/><circle cx="${cx}" cy="${cy}" r="${r + 2.5}" fill="none" stroke="${hue}" stroke-width="2.5"/>`
}
function panel(bg: Bg, o: (typeof options)[number], ox: number, oy: number) {
  let g = `<g transform="translate(${ox},${oy})"><clipPath id="c${n}"><rect width="${W}" height="${H}" rx="6"/></clipPath><g clip-path="url(#c${n++})">${bg.extra}`
  // buildings in iD style; the right one is selected
  const b1 = 'M20 20 H95 V68 H20 Z',
    b2 = 'M205 146 H285 V196 H205 Z'
  for (const b of [b1, b2])
    g += `<path d="${b}" fill="rgba(224,110,95,0.3)" stroke="#e06e5f" stroke-width="1.5"/>`
  // main road (horizontal) and a side street with a vertex
  g += `<path d="M0 117 H${W}" stroke="${bg.roadCasing}" stroke-width="12"/><path d="M0 117 H${W}" stroke="${bg.road}" stroke-width="9"/>`
  g += `<path d="M150 117 L150 210" stroke="${bg.roadCasing}" stroke-width="9"/><path d="M150 117 L150 210" stroke="${bg.road}" stroke-width="6"/>`
  // footway (hovered)
  g += `<path d="M110 0 L130 100" stroke="#ae8681" stroke-width="3" stroke-dasharray="5 3"/>`
  if (bg.lens === 'bike') {
    g += `<path d="M0 105 H${W}" stroke="#174ed9" stroke-width="3.5"/><path d="M0 129 H${W}" stroke="#174ed9" stroke-width="3.5"/><path d="M0 117 H140" stroke="#0098f0" stroke-width="4"/><path d="M160 117 H${W}" stroke="#e949ac" stroke-width="4"/><path d="M110 0 L130 100" stroke="#f08ed5" stroke-width="3"/>`
  }
  if (bg.lens === 'parking') {
    g += `<path d="M0 105 H90" stroke="#ff0000" stroke-width="4"/><path d="M90 105 H180" stroke="#7fff00" stroke-width="4"/><path d="M180 105 H${W}" stroke="#87cefa" stroke-width="4"/><path d="M0 129 H120" stroke="#1e90ff" stroke-width="4"/><path d="M120 129 H${W}" stroke="#cd7f32" stroke-width="4"/>`
  }
  // the short segment of 6 m (10 px at OSM zoom 17.7), drawn on the main road, selected
  const seg = 'M40 117 H50'
  g += `<path d="${seg}" stroke="#111" stroke-width="2"/><circle cx="40" cy="117" r="2.5" fill="#fff" stroke="#666"/><circle cx="50" cy="117" r="2.5" fill="#fff" stroke="#666"/>`
  // hover on the footway: the thin ring
  g += ring('M110 0 L130 100', 10, o.hue, o.edge, 0, 0, true)
  // selection: short segment
  g += ring(seg, 24, o.hue, o.edge, 0, 0)
  // selection: the right building (area): outline on top, with its corners
  g += outlineOnTop(b2, o.hue, o.edge)
  for (const [x, y] of [
    [205, 146],
    [285, 146],
    [285, 196],
    [205, 196],
  ])
    g += `<circle cx="${x}" cy="${y}" r="3" fill="#fff" stroke="#666"/>`
  // a pin, selected, with a ring around its head
  g += `<path d="M60 90 c-9 0 -14 -6 -14 -13 c0 -9 7 -14 14 -14 c7 0 14 5 14 14 c0 7 -5 13 -14 13 z" fill="#fff" stroke="#444"/><path d="M53 90 L60 100 L67 90 Z" fill="#fff" stroke="#444"/><circle cx="60" cy="77" r="5" fill="#555"/>`
  g += circleRing(60, 77, 15, o.hue, o.edge)
  // a vertex on the side street, selected
  g +=
    `<circle cx="150" cy="165" r="4" fill="#fff" stroke="#666"/>` +
    circleRing(150, 165, 7, o.hue, o.edge)
  // for comparison: an operation preview in blue (dashed), and a relation member in violet
  g += `<path d="M175 20 L285 20" stroke="#fff" stroke-width="5" opacity="0.7"/><path d="M175 20 L285 20" stroke="#2563eb" stroke-width="2.5" stroke-dasharray="6 4"/>`
  g += `<path d="M175 40 L285 40" stroke="#7c3aed" stroke-width="7" opacity="0.6"/><path d="M175 40 L285 40" stroke="${bg.road}" stroke-width="2"/>`
  g += `</g><rect width="${W}" height="${H}" rx="6" fill="none" stroke="#999"/></g>`
  return g
}
let body = ''
const totalW = PAD + bgs.length * (W + PAD),
  totalH = HEAD + options.length * (H + LABEL + PAD) + 40
bgs.forEach((bg, c) => {
  body += `<text x="${PAD + c * (W + PAD)}" y="${HEAD - 10}" font-size="14" font-weight="600">${bg.name}</text>`
})
options.forEach((o, r) => {
  const y = HEAD + r * (H + LABEL + PAD)
  body += `<text x="${PAD}" y="${y + 15}" font-size="14" font-weight="600">${o.name}</text>`
  bgs.forEach((bg, c) => {
    body += panel(bg, o, PAD + c * (W + PAD), y + LABEL)
  })
})
body += `<text x="${PAD}" y="${totalH - 16}" font-size="12" fill="#444">Each panel: selected 6 m segment (left on the road), selected pin, selected vertex (side street), selected building (bottom right), hovered footway (thin ring). Top right for comparison: blue operation preview, violet relation member.</text>`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" font-family="system-ui, sans-serif"><rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>${body}</svg>`
await Bun.write(process.argv[2], svg)
console.log('wrote', process.argv[2])
