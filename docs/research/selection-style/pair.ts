const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = (h: string) => {
  const [r, g, b] = hex(h).map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const con = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
const bgs = {
  'aerial dark': '#2a2f27',
  'aerial roof': '#8a6f63',
  'aerial light': '#b9b3a3',
  'dark base': '#1f2125',
  'light base': '#f2efe9',
  'iD building fill': '#ecc2bc',
  'parking no-stop line': '#ff0000',
  'bike sidepath line': '#174ed9',
}
for (const [n, h, e] of [
  ['A', '#f6634f', '#ffffff'],
  ['B', '#ffd60a', '#1b1b1b'],
  ['C', '#00e5ff', '#0b1f33'],
])
  console.log(
    n,
    'hue/edge',
    con(h, e).toFixed(1),
    Object.entries(bgs)
      .map(([k, b]) => `${k} ${Math.max(con(h, b), con(e, b)).toFixed(1)}`)
      .join('; '),
  )
