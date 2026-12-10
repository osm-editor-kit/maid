// Offline mock for docs/design/map-highlights.md: helper lines on the bike lens, blue (today) against the white ghost style
const W = 360,
  H = 240,
  PAD = 14,
  HEAD = 22
const HUE = '#00e5ff',
  EDGE = '#0b1f33'
const bg = `<rect width="${W}" height="${H}" fill="#2a2f27"/><rect x="0" y="150" width="${W}" height="36" fill="#4a4a48"/><rect x="200" y="20" width="140" height="70" fill="#8a6f63"/>`
const lens = `<path d="M0 168 H${W}" stroke="#555" stroke-width="12"/><path d="M0 168 H${W}" stroke="#9a9a9a" stroke-width="9"/><path d="M0 155 H${W}" stroke="#174ed9" stroke-width="3.5"/><path d="M0 181 H${W}" stroke="#174ed9" stroke-width="3.5"/><path d="M0 168 H170" stroke="#0098f0" stroke-width="4"/><path d="M190 168 H${W}" stroke="#e949ac" stroke-width="4"/><path d="M60 0 L90 150" stroke="#0098f0" stroke-width="4"/>`
const building = `<rect x="215" y="35" width="70" height="45" fill="rgba(224,110,95,0.3)" stroke="#e06e5f" stroke-width="1.5"/>`
// the ring of the selected road
const sel = [148.5, 187.5]
  .map(
    (y) =>
      `<path d="M0 ${y} H${W}" stroke="${EDGE}" stroke-width="5"/><path d="M0 ${y} H${W}" stroke="${HUE}" stroke-width="2.5"/>`,
  )
  .join('')
type Style = {
  line: (d: string, kind: 'proposed' | 'mark' | 'guide' | 'outline') => string
  handle: (x: number, y: number) => string
  label: (x: number, y: number, t: string) => string
  fill: string
}
const blue: Style = {
  line: (d, k) =>
    k === 'proposed'
      ? `<path d="${d}" stroke="#fff" stroke-width="8" opacity="0.7" fill="none"/><path d="${d}" stroke="#2b8ff0" stroke-width="4" stroke-dasharray="0 8" stroke-linecap="round" fill="none"/>`
      : k === 'mark'
        ? `<path d="${d}" stroke="#fff" stroke-width="10" opacity="0.8" fill="none"/><path d="${d}" stroke="#2563eb" stroke-width="5" fill="none"/>`
        : k === 'guide'
          ? `<path d="${d}" stroke="#2b8ff0" stroke-width="1.5" stroke-dasharray="4 3" fill="none"/>`
          : `<path d="${d}" stroke="#2563eb" stroke-width="2" fill="none"/>`,
  handle: (x, y) =>
    `<circle cx="${x}" cy="${y}" r="5" fill="#fff" stroke="#2563eb" stroke-width="2"/>`,
  label: (x, y, t) =>
    `<rect x="${x - 20}" y="${y - 10}" width="40" height="14" rx="3" fill="#2b8ff0"/><text x="${x}" y="${y}" font-size="10" fill="#fff" text-anchor="middle">${t}</text>`,
  fill: '<rect x="215" y="10" width="70" height="70" fill="#93c5fd" fill-opacity="0.3"/>',
}
// ghost: white on a dark casing; proposed = long dashes, mark = solid band, guide = thin dashes, outline = solid thin
const casing = (d: string, w: number) =>
  `<path d="${d}" stroke="${EDGE}" stroke-width="${w}" fill="none" stroke-linejoin="round" opacity="0.85"/>`
const ghost: Style = {
  line: (d, k) =>
    k === 'proposed'
      ? casing(d, 6) +
        `<path d="${d}" stroke="#fff" stroke-width="3" stroke-dasharray="8 5" fill="none"/>`
      : k === 'mark'
        ? casing(d, 9) + `<path d="${d}" stroke="#fff" stroke-width="5" fill="none"/>`
        : k === 'guide'
          ? casing(d, 3.5) +
            `<path d="${d}" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3" fill="none"/>`
          : casing(d, 5) +
            `<path d="${d}" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="miter"/>`,
  handle: (x, y) =>
    `<circle cx="${x}" cy="${y}" r="5" fill="#fff" stroke="${EDGE}" stroke-width="2"/>`,
  label: (x, y, t) =>
    `<rect x="${x - 20}" y="${y - 10}" width="40" height="14" rx="3" fill="${EDGE}"/><text x="${x}" y="${y}" font-size="10" fill="#fff" text-anchor="middle">${t}</text>`,
  fill: '<rect x="215" y="10" width="70" height="70" fill="#fff" fill-opacity="0.15"/>',
}
function panel(s: Style) {
  let g = bg + lens + building + sel
  // sidewalk extract: the part (mark) on the road and the lines it would add (proposed)
  g +=
    s.line('M20 168 H150', 'mark') +
    s.line('M20 140 H150', 'proposed') +
    s.line('M20 196 H150', 'proposed')
  // make round preview on the building
  g += s.line('M250 0 m-47 57 a47 47 0 1 0 94 0 a47 47 0 1 0 -94 0', 'proposed')
  // extrude tool: outline, fill, handles, guide with length
  g +=
    s.fill +
    s.line('M215 10 H285 V80 H215 Z', 'outline') +
    s.handle(215, 10) +
    s.handle(285, 10) +
    s.line('M215 10 H180 M285 10 H345', 'guide') +
    s.label(250, 24, '4.0 m')
  // a cut line across the cycle path
  g += s.line('M40 90 L120 70', 'proposed')
  return g
}
let body = ''
;(
  [
    ['today: blue helpers', blue],
    ['proposed: white on a dark casing', ghost],
  ] as [string, Style][]
).forEach(([t, s], i) => {
  const x = PAD + i * (W + PAD)
  body += `<text x="${x}" y="${PAD + 12}" font-size="12" font-weight="600">${t}</text><g transform="translate(${x},${PAD + HEAD})"><clipPath id="c${i}"><rect width="${W}" height="${H}" rx="6"/></clipPath><g clip-path="url(#c${i})">${panel(s)}</g></g>`
})
const tw = PAD + 2 * (W + PAD),
  th = PAD + HEAD + H + PAD + 20
body += `<text x="${PAD}" y="${th - 10}" font-size="11" fill="#444">Bike lens on aerial; the road is selected (cyan ring). Sidewalk extract (mark and new lines), "make round", extrude with handles and a guide, a cut line.</text>`
await Bun.write(
  process.argv[2],
  `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}" viewBox="0 0 ${tw} ${th}" font-family="system-ui, sans-serif"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`,
)
console.log('wrote', process.argv[2])
