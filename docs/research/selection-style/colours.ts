// deltaE2000 and WCAG contrast of selection candidates against Maid's palettes, normal and CVD-simulated (Machado 2009, severity 1)
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const gam = (c: number) => {
  c = Math.min(1, Math.max(0, c))
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
}
const M: Record<string, number[][]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
}
const sim = (rgb: number[], k: string) => {
  if (k === 'normal') return rgb
  const l = rgb.map(lin),
    m = M[k]
  return m.map((row) => gam(row[0] * l[0] + row[1] * l[1] + row[2] * l[2]))
}
const lab = (rgb: number[]) => {
  const [r, g, b] = rgb.map(lin)
  let x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b,
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29)
  ;[x, y, z] = [f(x), f(y), f(z)]
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
function de00([L1, a1, b1]: number[], [L2, a2, b2]: number[]) {
  const rad = Math.PI / 180,
    C1 = Math.hypot(a1, b1),
    C2 = Math.hypot(a2, b2),
    Cb = (C1 + C2) / 2
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)))
  const ap1 = (1 + G) * a1,
    ap2 = (1 + G) * a2,
    Cp1 = Math.hypot(ap1, b1),
    Cp2 = Math.hypot(ap2, b2)
  const h = (b: number, a: number) => {
    const v = Math.atan2(b, a) / rad
    return v < 0 ? v + 360 : v
  }
  const hp1 = h(b1, ap1),
    hp2 = h(b2, ap2)
  const dL = L2 - L1,
    dC = Cp2 - Cp1
  let dh = hp2 - hp1
  if (Cp1 * Cp2 === 0) dh = 0
  else if (dh > 180) dh -= 360
  else if (dh < -180) dh += 360
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dh / 2) * rad)
  const Lb = (L1 + L2) / 2,
    Cpb = (Cp1 + Cp2) / 2
  let hb = hp1 + hp2
  if (Cp1 * Cp2 !== 0) {
    if (Math.abs(hp1 - hp2) > 180) hb += hb < 360 ? 360 : -360
    hb /= 2
  }
  const T =
    1 -
    0.17 * Math.cos((hb - 30) * rad) +
    0.24 * Math.cos(2 * hb * rad) +
    0.32 * Math.cos((3 * hb + 6) * rad) -
    0.2 * Math.cos((4 * hb - 63) * rad)
  const SL = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2),
    SC = 1 + 0.045 * Cpb,
    SH = 1 + 0.015 * Cpb * T
  const RT =
    -2 *
    Math.sqrt(Cpb ** 7 / (Cpb ** 7 + 25 ** 7)) *
    Math.sin(60 * Math.exp(-(((hb - 275) / 25) ** 2)) * rad)
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH))
}
const lum = (h: string) => {
  const [r, g, b] = hex(h).map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const palette: Record<string, string> = {
  'iD building': '#e06e5f',
  'iD trunk': '#dd2f22',
  'iD motorway': '#cf2081',
  'iD primary': '#f99806',
  'iD secondary': '#f3f312',
  'iD tertiary': '#fff9b3',
  'iD cycleway': '#58a9ed',
  'iD bridleway': '#e06d5f',
  'iD water': '#77d3de',
  'iD grass': '#8cd05f',
  'iD path brown': '#70372f',
  'bike sidepath': '#174ed9',
  'bike on road': '#0098f0',
  'bike shared': '#e949ac',
  'bike shared light': '#f08ed5',
  'bike magenta': '#c026d3',
  'bike violet': '#a97bea',
  'parking no stop': '#ff0000',
  'parking charge': '#cd7f32',
  'parking paid': '#87cefa',
  'parking time': '#1e90ff',
  'parking free': '#7fff00',
  'parking parked': '#16a34a',
  'parking loading': '#e0ffff',
  kerb: '#e6007e',
  'lens red': '#a50026',
  'lens orange': '#f46d43',
  'lens yellow': '#f6c700',
  'lens green': '#1a9850',
  'zones blue': '#60a5fa',
  'zones orange': '#f97316',
  'zones yellow': '#fee13a',
  'Maid preview': '#2563eb',
  'Maid guide': '#2b8ff0',
  'Maid relation': '#7c3aed',
  'edit added': '#85ff67',
  'edit retagged': '#fcde5a',
  'edit moved': '#ff7e2e',
}
const candidates: Record<string, string> = {
  'A iD red': '#f6634f',
  'B signal yellow': '#ffd60a',
  'B2 lemon': '#ffee00',
  'C cyan': '#00e5ff',
  'D white': '#ffffff',
  'E black': '#111111',
  'F hot magenta': '#ff00ff',
  'G aqua green': '#00ffb3',
}
const backgrounds: Record<string, string> = {
  'aerial dark': '#2a2f27',
  'aerial roof': '#8a6f63',
  'aerial light': '#b9b3a3',
  'dark base': '#1f2125',
  'light base': '#f2efe9',
  'iD building fill on light': '#ecc2bc',
}
const kinds = ['normal', 'protan', 'deutan', 'tritan']
const out: any = {}
for (const [cn, c] of Object.entries(candidates)) {
  const row: any = {}
  for (const k of kinds) {
    const cl = lab(sim(hex(c), k))
    const list = Object.entries(palette)
      .map(([pn, p]) => [pn, de00(cl, lab(sim(hex(p), k)))] as const)
      .sort((a, b) => a[1] - b[1])
    row[k] = list
      .slice(0, 3)
      .map(([n, d]) => `${n} ${d.toFixed(1)}`)
      .join('; ')
  }
  row.contrast = Object.entries(backgrounds)
    .map(([n, b]) => `${n} ${contrast(c, b).toFixed(1)}`)
    .join('; ')
  out[cn] = row
}
console.log(JSON.stringify(out, null, 1))
// pairs inside Maid's own signal set

for (const s of ['#f6634f', '#ffd60a', '#00e5ff']) {
  const r = kinds
    .map(
      (k) =>
        k +
        ': ' +
        ['#2563eb', '#7c3aed', '#e06e5f', '#ff0000']
          .map((p) => de00(lab(sim(hex(s), k)), lab(sim(hex(p), k))).toFixed(0))
          .join('/'),
    )
    .join('  ')
  console.log(s, 'vs preview/relation/building/parkingred', r)
}
console.log(
  'relation vs preview',
  kinds
    .map((k) => k + ' ' + de00(lab(sim(hex('#7c3aed'), k)), lab(sim(hex('#2563eb'), k))).toFixed(0))
    .join(' '),
)
