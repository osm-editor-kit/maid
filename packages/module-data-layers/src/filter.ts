import type { MapLayerItem } from '@osm-editor-kit/maid-renderer'
/**
 * The filter of a data layer: only features with a property are drawn, with any value or with one of a few. Its text is
 * `key=value`, `key=one|two`, or `key` alone (also `key=*`) for any value. The form, the list and the link
 * (`data=…;filter:key=value`, url.ts) use the same text. Pure.
 */
import { z } from 'zod'
import { m } from './messages.ts'

export const dataLayerFilterSchema = z.object(
  {
    key: z
      .string({ error: () => m.data_layers_error_filter() })
      .trim()
      .min(1, { error: () => m.data_layers_error_filter() }),
    /** The values that are drawn; empty for any value */
    values: z.array(z.string(), { error: () => m.data_layers_error_filter() }),
  },
  { error: () => m.data_layers_error_filter() },
)

export type DataLayerFilter = z.infer<typeof dataLayerFilterSchema>

/** The filter of a text; `undefined` for an empty text, `null` for one without a property name (`=x`) */
export function parseFilterText(text: string): DataLayerFilter | undefined | null {
  if (text.trim() === '') return undefined
  const equals = text.indexOf('=')
  const key = (equals < 0 ? text : text.slice(0, equals)).trim()
  if (key === '') return null
  const values = (equals < 0 ? '' : text.slice(equals + 1))
    .split('|')
    .map((value) => value.trim())
    .filter((value) => value !== '')
  return { key, values: values.includes('*') ? [] : [...new Set(values)] }
}

export function filterText(filter: DataLayerFilter): string {
  return filter.values.length === 0 ? filter.key : `${filter.key}=${filter.values.join('|')}`
}

/** The filter of a map layer, as MapLibre's types have it */
export type LayerFilter = NonNullable<
  Extract<MapLayerItem['layers'][number], { type: 'line' }>['filter']
>

/** The condition as a MapLibre expression. Values are compared as text: `3` matches the number 3 of a feature. */
export function filterExpression({ key, values }: DataLayerFilter): LayerFilter {
  const text = ['to-string', ['get', key]]
  // a property that is missing or null is the text ''
  return (values.length === 0 ? ['!=', text, ''] : ['in', text, ['literal', values]]) as LayerFilter
}
