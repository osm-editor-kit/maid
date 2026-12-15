/** The layouts of the sign pins and of the marks around them: the tip of the pin at the sign's place. Pure. */
import type { DataDrivenPropertyValueSpecification, SymbolLayerSpecification } from 'maplibre-gl'
import { MARK_OFFSET, PIN_SIZE } from './sign-pin.ts'

type Layout = NonNullable<SymbolLayerSpecification['layout']>

/** The pin of a sign: its image is named by the sign's value (sign-icons.ts) */
export const PIN_LAYOUT: Layout = {
  'icon-image': ['get', 'value'],
  'icon-anchor': 'bottom',
  'icon-size': PIN_SIZE as DataDrivenPropertyValueSpecification<number>,
  'icon-allow-overlap': true,
  'icon-ignore-placement': true,
}

/** A mark around a pin */
export function pinMarkLayout(image: string): Layout {
  return { ...PIN_LAYOUT, 'icon-image': image, 'icon-offset': MARK_OFFSET }
}
