// Offline mock: option C with the helper lines, shape tools and relations it has to live with. Writes an SVG.
const W = 300,
  H = 220,
  PAD = 14,
  HEAD = 22
const HUE = '#00e5ff',
  EDGE = '#0b1f33',
  RED = '#f6634f',
  BLUE = '#2563eb',
  GUIDE = '#2b8ff0',
  VIOLET = '#7c3aed'
let defs = '',
  n = 0
const bg = `<rect width="${W}" height="${H}" fill="#2a2f27"/><rect x="0" y="150" width="${W}" height="30" fill="#4a4a48"/><circle cx="40" cy="40" r="24" fill="#34402a"/>`
const building = (x: number, y: number, w: number, h: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="rgba(224,110,95,0.3)" stroke="#e06e5f" stroke-width="1.5"/>`
const corners = (x: number, y: number, w: number, h: number) =>
  [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]
    .map(([a, b]) => `<circle cx="${a}" cy="${b}" r="3" fill="#fff" stroke="#666"/>`)
    .join('')
const band = (x: number, y: number, w: number, h: number, o = 5.5, dash = '') =>
  `<rect x="${x - o}" y="${y - o}" width="${w + 2 * o}" height="${h + 2 * o}" fill="none" stroke="${EDGE}" stroke-width="5" stroke-linejoin="miter"/><rect x="${x - o}" y="${y - o}" width="${w + 2 * o}" height="${h + 2 * o}" fill="none" stroke="${HUE}" stroke-width="2.5" stroke-linejoin="miter" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`
const covering = (x: number, y: number, w: number, h: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${EDGE}" stroke-width="5" stroke-linejoin="round"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${HUE}" stroke-width="2.5" stroke-linejoin="round"/>`
const road = (d: string, c = '#fff') =>
  `<path d="${d}" stroke="#444" stroke-width="10" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${c}" stroke-width="7" fill="none" stroke-linecap="round"/>`
function ring(d: string, gap: number, opts: { thin?: boolean; dash?: string; hue?: string } = {}) {
  const id = `m${n++}`,
    e = opts.thin ? 0.75 : 1.25,
    h = opts.thin ? 1.5 : 2.5,
    hue = opts.hue ?? HUE
  defs += `<mask id="${id}" maskUnits="userSpaceOnUse" x="-50" y="-50" width="${W + 100}" height="${H + 100}"><rect x="-50" y="-50" width="${W + 100}" height="${H + 100}" fill="white"/><path d="${d}" stroke="black" stroke-width="${gap}" fill="none" stroke-linecap="round" stroke-linejoin="round"/></mask>`
  const s = (w: number, c: string, x = '') =>
    `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${x}/>`
  return `<g mask="url(#${id})">${s(gap + 2 * (2 * e + h), EDGE)}${s(gap + 2 * (e + h), hue, opts.dash ? `stroke-dasharray="${opts.dash}"` : '')}${s(gap + 2 * e, EDGE)}</g>`
}
const label = (x: number, y: number, t: string) =>
  `<text x="${x}" y="${y}" font-size="10" fill="#fff" stroke="#000" stroke-width="2.5" paint-order="stroke">${t}</text>`
const panels: [string, () => string][] = [
  [
    '1 · building: band on the edge vs. outside',
    () =>
      bg +
      building(30, 70, 100, 60) +
      covering(30, 70, 100, 60) +
      corners(30, 70, 100, 60) +
      label(30, 60, 'on the edge: corner hidden') +
      building(170, 70, 100, 60) +
      band(170, 70, 100, 60) +
      corners(170, 70, 100, 60) +
      label(170, 60, 'outside: edge stays sharp'),
  ],
  [
    '2 · extrude running: tool owns the shape',
    () =>
      bg +
      building(70, 60, 120, 70) +
      corners(70, 60, 120, 70) +
      `<rect x="70" y="20" width="120" height="110" fill="#93c5fd" fill-opacity="0.3" stroke="${BLUE}" stroke-width="2"/>` +
      `<path d="M70 20 H40 M190 20 H260" stroke="${GUIDE}" stroke-width="1.5" stroke-dasharray="4 3"/>` +
      [
        [70, 20],
        [190, 20],
      ]
        .map(
          ([a, b]) =>
            `<circle cx="${a}" cy="${b}" r="5" fill="#fff" stroke="${BLUE}" stroke-width="2"/>`,
        )
        .join('') +
      `<rect x="110" y="27" width="40" height="14" rx="3" fill="${GUIDE}"/><text x="130" y="37" font-size="10" fill="#fff" text-anchor="middle">4.0 m</text>` +
      label(70, 150, 'selection band off while the tool owns the shape'),
  ],
  [
    '3 · "make round" preview: today / proposed',
    () =>
      bg +
      building(30, 60, 90, 90) +
      band(30, 60, 90, 90) +
      `<circle cx="75" cy="105" r="52" fill="none" stroke="#fff" stroke-width="5" opacity="0.7"/><circle cx="75" cy="105" r="52" fill="none" stroke="${RED}" stroke-width="2" stroke-dasharray="3 2"/>` +
      label(30, 30, 'today') +
      building(180, 60, 90, 90) +
      band(180, 60, 90, 90) +
      `<circle cx="225" cy="105" r="52" fill="none" stroke="#fff" stroke-width="5" opacity="0.7"/><circle cx="225" cy="105" r="52" fill="none" stroke="${BLUE}" stroke-width="2" stroke-dasharray="3 2"/>` +
      label(180, 30, 'proposed'),
  ],
  [
    '4 · sidewalk extract: mark and helper',
    () =>
      bg +
      road('M0 165 H300') +
      ring('M0 165 H300', 26) +
      `<path d="M0 165 H300" stroke="#fff" stroke-width="10" opacity="0.8"/><path d="M0 165 H300" stroke="${BLUE}" stroke-width="5"/>` +
      `<path d="M0 140 H300 M0 190 H300" stroke="#fff" stroke-width="8" opacity="0.5"/><path d="M0 140 H300 M0 190 H300" stroke="${GUIDE}" stroke-width="4" stroke-dasharray="0 8" stroke-linecap="round"/>` +
      label(10, 120, 'ring = selected, blue = what the command does'),
  ],
  [
    '5 · route relation selected: members dashed',
    () =>
      bg +
      road('M0 165 H140 L220 90 L300 90') +
      ring('M0 165 H140 L220 90 L300 90', 24, { dash: '6 4' }) +
      `<circle cx="140" cy="165" r="4" fill="#fff" stroke="#666"/><circle cx="140" cy="165" r="11.5" fill="none" stroke="${EDGE}" stroke-width="5" stroke-dasharray="5 3"/><circle cx="140" cy="165" r="11.5" fill="none" stroke="${HUE}" stroke-width="2.5" stroke-dasharray="5 3"/>` +
      building(30, 40, 70, 50) +
      band(30, 40, 70, 50, 5.5, '6 4') +
      label(10, 210, 'dashed = part of the selected relation (iD: selected-member)'),
  ],
  [
    '6 · relation open: focus glow, hovered member',
    () =>
      bg +
      `<path d="M0 165 H140 L220 90 L300 90" stroke="${VIOLET}" stroke-width="22" opacity="0.55" fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#blur)"/>` +
      road('M0 165 H140 L220 90 L300 90') +
      ring('M140 165 L220 90', 20, { thin: true, hue: VIOLET }) +
      label(10, 210, 'violet = relation; same form as hover, other colour'),
  ],
]
const cols = 2,
  rows = Math.ceil(panels.length / cols)
let body = ''
panels.forEach(([t, f], i) => {
  const x = PAD + (i % cols) * (W + PAD),
    y = PAD + Math.floor(i / cols) * (H + HEAD + PAD)
  body += `<text x="${x}" y="${y + 12}" font-size="12" font-weight="600">${t}</text><g transform="translate(${x},${y + HEAD})"><clipPath id="c${i}"><rect width="${W}" height="${H}" rx="6"/></clipPath><g clip-path="url(#c${i})">${f()}</g></g>`
})
defs += `<filter id="blur"><feGaussianBlur stdDeviation="3"/></filter>`
const tw = PAD + cols * (W + PAD),
  th = PAD + rows * (H + HEAD + PAD)
await Bun.write(
  process.argv[2],
  `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}" viewBox="0 0 ${tw} ${th}" font-family="system-ui, sans-serif"><rect width="100%" height="100%" fill="#fff"/><defs>${defs}</defs>${body}</svg>`,
)
console.log('wrote', process.argv[2])
