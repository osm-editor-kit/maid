/**
 * The pin a traffic sign from photos is drawn on: a black plate with a tip that points at the sign's place. The signs of
 * the map styles (tagged in OSM) are the bare sign on their road; the pin says "seen in a photo" (Tobias, 2026-12-15).
 * A thin light edge keeps it apart from dark roads and imagery. The plate is above the place, so only the tip is on the
 * road. All sizes in CSS px at icon size 1.
 */

/** The plate's side, and the height and half width of the tip below it */
const PLATE = 26
const TIP = 6
const TIP_HALF = 5
const CORNER = 5
/** The light edge around the pin */
const EDGE = 1
/** The sign's largest side on the plate */
const SIGN = 20
/** The mark around the pin (hover, selected): its outer edge, from the pin's own */
const MARK = 3.5
/** The room around the pin in the image of a mark */
const MARK_PAD = 4

/** Images are drawn at twice their size, sharp on a 2× screen */
export const PIN_PIXEL_RATIO = 2
/** Moves a mark's image (anchor: bottom) so that it lies around the pin's */
export const MARK_OFFSET: [number, number] = [0, MARK_PAD - EDGE]

const PIN_COLOR = '#111111'
const EDGE_COLOR = '#ffffff'

/** Zoom (MapLibre) and icon size: smaller where many signs are in view */
const SCALE = { from: 15, small: 0.65, to: 18, full: 1 } as const

/** The icon size of the pins and their marks, for the layers */
export const PIN_SIZE = [
  'interpolate',
  ['linear'],
  ['zoom'],
  SCALE.from,
  SCALE.small,
  SCALE.to,
  SCALE.full,
] satisfies unknown[]

/** The icon size at a zoom: `PIN_SIZE` as a number */
export function pinScale(zoom: number) {
  const part = Math.min(Math.max((zoom - SCALE.from) / (SCALE.to - SCALE.from), 0), 1)
  return SCALE.small + (SCALE.full - SCALE.small) * part
}

/**
 * Whether a point is on the pin: `dx`, `dy` px from the sign's place on the screen (y down). The box MapLibre finds an
 * icon by has empty corners beside the tip, and there the road is to be reached.
 */
export function onPin(dx: number, dy: number, scale: number) {
  const x = Math.abs(dx) / scale
  const up = -dy / scale
  if (up < -EDGE || up > TIP + PLATE + 2 * EDGE) return false
  if (up >= TIP) return x <= PLATE / 2 + EDGE
  return x <= (TIP_HALF * Math.max(up, 0)) / TIP + 2 * EDGE
}

/** The pin's outline with its plate's corner at `at`, `at` */
function pinPath(at: number) {
  const path = new Path2D()
  const right = at + PLATE
  const middle = at + PLATE / 2
  path.moveTo(at + CORNER, at)
  path.arcTo(right, at, right, right, CORNER)
  path.arcTo(right, right, middle, right, CORNER)
  path.lineTo(middle + TIP_HALF, right)
  path.lineTo(middle, right + TIP)
  path.lineTo(middle - TIP_HALF, right)
  path.arcTo(at, right, at, at, CORNER)
  path.arcTo(at, at, right, at, CORNER)
  path.closePath()
  return path
}

/** A canvas for the pin with `pad` px around it, drawn at the pixel ratio; undefined where there is no canvas */
function canvasFor(pad: number) {
  const canvas = document.createElement('canvas')
  canvas.width = (PLATE + 2 * pad) * PIN_PIXEL_RATIO
  canvas.height = (PLATE + TIP + 2 * pad) * PIN_PIXEL_RATIO
  const context = canvas.getContext('2d')
  if (context === null) return undefined
  context.scale(PIN_PIXEL_RATIO, PIN_PIXEL_RATIO)
  context.lineJoin = 'round'
  const pixels = () => context.getImageData(0, 0, canvas.width, canvas.height)
  return { context, pixels }
}

/** The pin with the sign on it, or with a plain white triangle while the sign's icon is not there (or never comes) */
export function pinImage(icon?: HTMLImageElement): ImageData | undefined {
  const drawing = canvasFor(EDGE)
  if (!drawing) return undefined
  const { context, pixels } = drawing
  const path = pinPath(EDGE)
  context.strokeStyle = EDGE_COLOR
  context.lineWidth = 2 * EDGE
  context.stroke(path)
  context.fillStyle = PIN_COLOR
  context.fill(path)
  const middle = EDGE + PLATE / 2
  if (icon) {
    // some signs are not square; an SVG without a size of its own is drawn square
    const { naturalWidth: w, naturalHeight: h } = icon
    const ratio = w > 0 && h > 0 ? w / h : 1
    const width = ratio >= 1 ? SIGN : SIGN * ratio
    const height = ratio >= 1 ? SIGN / ratio : SIGN
    context.drawImage(icon, middle - width / 2, middle - height / 2, width, height)
  } else {
    context.beginPath()
    context.moveTo(middle, middle - 7)
    context.lineTo(middle + 8, middle + 6)
    context.lineTo(middle - 8, middle + 6)
    context.closePath()
    context.strokeStyle = EDGE_COLOR
    context.stroke()
  }
  return pixels()
}

/** The mark around a pin: a line in `color` outside its light edge */
export function pinMarkImage(color: string): ImageData | undefined {
  const drawing = canvasFor(MARK_PAD)
  if (!drawing) return undefined
  const { context, pixels } = drawing
  const path = pinPath(MARK_PAD)
  context.strokeStyle = color
  context.lineWidth = 2 * MARK
  context.stroke(path)
  context.globalCompositeOperation = 'destination-out'
  context.lineWidth = 2 * EDGE
  context.stroke(path)
  context.fill(path)
  return pixels()
}
