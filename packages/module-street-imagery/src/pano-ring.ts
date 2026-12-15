/**
 * The ring around a 360° photo on the map. The package draws a filled disk of 17 to 24 px around every 360° photo when
 * zoomed in, with no option for its size: it covered the road it lies on. Maid gives that disk no colour
 * (`withoutPanoDisks`) and draws a small ring on the package's source of photos instead (pano-rings.tsx). Pure.
 */
import type {
  CircleLayerSpecification,
  DataDrivenPropertyValueSpecification,
  FilterSpecification,
} from 'maplibre-gl'

type Color = DataDrivenPropertyValueSpecification<string>

/** Width of the ring's line */
const RING_WIDTH = 1.5

/**
 * Radius to the inside of the line, by MapLibre zoom: 6 px at 17 (where the package starts its view shapes), 8 px from
 * 18 on. Outside it is 7.5 and 9.5 px; the package's disk had 8.6 px, then 17 to 24 px. Photo dots are 4 px, 6 px in
 * the open photo's sequence, so the ring stays a ring around them.
 */
const RING_RADIUS = ['interpolate', ['linear'], ['zoom'], 17, 6, 18, 8] satisfies unknown[]

/**
 * The colour for the package's view shapes: none for 360° photos, so its disks are not seen. Only for zooms where it
 * draws the view shapes (VIEWFIELD_MIN_ZOOM): below, the same option colours the dots and the lines.
 */
export function withoutPanoDisks(color: Color): Color {
  return ['case', ['==', ['get', 'isPano'], true], 'rgba(0, 0, 0, 0)', color] as Color
}

/** The 360° photos, without the open one: that has its marker and its view cone */
export function ringFilter(openPhotoId: string | null): FilterSpecification {
  return ['all', ['==', ['get', 'isPano'], true], ['!=', ['get', 'photoId'], openPhotoId ?? '']]
}

/**
 * The ring's paint. While a photo of a sequence is open, the rings of the other sequences are fainter, as the package
 * does with its view shapes.
 */
export function ringPaint(
  color: Color,
  openSequenceId: string | null,
): NonNullable<CircleLayerSpecification['paint']> {
  const strength = (full: number): DataDrivenPropertyValueSpecification<number> =>
    openSequenceId === null
      ? full
      : ['case', ['==', ['get', 'sequenceId'], openSequenceId], full, full * 0.4]
  return {
    'circle-radius': RING_RADIUS as DataDrivenPropertyValueSpecification<number>,
    'circle-color': color,
    'circle-opacity': strength(0.25),
    'circle-stroke-color': color,
    'circle-stroke-width': RING_WIDTH,
    'circle-stroke-opacity': strength(0.9),
  }
}
