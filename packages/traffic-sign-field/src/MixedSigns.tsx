import { useEffect, useEffectEvent } from 'react'
import type { Country } from './catalogue.ts'
import { parseSignValue, resolveCountry, signTitle } from './sign-value.ts'
import { SignImage } from './SignImage.tsx'
import type { TrafficSignTexts } from './texts.ts'
import { useCatalogue } from './use-catalogue.ts'
import type { LoadSvg } from './use-sign-image.ts'

/** What some of several features have: their sign values, and how many of them have exactly these */
export type SignVariant = {
  /** One per key; with a label when the keys stand for directions ("→ Forward"). Empty: these features have no sign. */
  parts: readonly { value: string; label?: string }[]
  count: number
}

/** Pictures of one value shown at most; the rest is counted */
const MAX_IMAGES = 3

// dashed: a value that only some of the features have (Maid's docs/design/buttons.md)
const ROW =
  'flex w-full min-w-0 items-center gap-2 rounded-md border border-dashed border-zinc-400 bg-white p-1 text-left text-zinc-950 dark:border-zinc-500 dark:bg-zinc-950 dark:text-white'
const ROW_BUTTON = `${ROW} cursor-pointer hover:bg-zinc-50 active:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-zinc-900 dark:active:bg-zinc-800`

/**
 * Several features with different signs: a row per distinct value with its pictures, its names and how many features
 * have it. A click on a row gives its value to all of them (`onTake`); without it the rows are only shown.
 */
export function MixedSigns({
  variants,
  country,
  load,
  texts,
  onTake,
  onHighlight,
}: {
  variants: readonly SignVariant[]
  country: Country
  load: LoadSvg
  texts: TrafficSignTexts
  onTake?: (index: number) => void
  onHighlight?: (index: number | null) => void
}) {
  // a row can go while the pointer is on it (a choice, an undo): no leave event tells then
  const clearHighlight = useEffectEvent(() => onHighlight?.(null))
  useEffect(() => () => clearHighlight(), [])

  const total = variants.reduce((sum, variant) => sum + variant.count, 0)
  return (
    <div className="grid min-w-0 gap-1">
      {onTake ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{texts.takeOverHint({ total })}</p>
      ) : null}
      <ul aria-label={texts.mixed} className="grid max-h-96 min-w-0 gap-1 overflow-y-auto">
        {variants.map((variant, index) => {
          const key = variant.parts.map((part) => `${part.label ?? ''}${part.value}`).join('\n')
          const face = (
            <>
              <span className="grid min-w-0 flex-1 gap-1">
                {variant.parts.length === 0 ? (
                  <span className="flex min-w-0 items-center gap-2">
                    <SignImage load={load} country={country} part={undefined} mark="–" />
                    <span className="min-w-0 truncate text-sm">{texts.untagged}</span>
                  </span>
                ) : (
                  variant.parts.map((part) => (
                    <SignValue
                      key={`${part.label ?? ''}${part.value}`}
                      value={part.value}
                      label={part.label}
                      country={country}
                      load={load}
                      texts={texts}
                    />
                  ))
                )}
              </span>
              <span className="shrink-0 pr-1 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                {texts.countOf({ count: variant.count, total })}
              </span>
            </>
          )
          return (
            <li
              key={key}
              data-sign-variant={index}
              className="min-w-0"
              onPointerEnter={() => onHighlight?.(index)}
              onPointerLeave={() => onHighlight?.(null)}
              onFocus={() => onHighlight?.(index)}
              onBlur={() => onHighlight?.(null)}
            >
              {onTake ? (
                <button
                  type="button"
                  title={texts.takeOver({ total })}
                  className={ROW_BUTTON}
                  onClick={() => onTake(index)}
                >
                  {face}
                </button>
              ) : (
                <div className={ROW}>{face}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** One value: the pictures of its signs, their names and the value as it is tagged */
function SignValue({
  value,
  label,
  country: defaultCountry,
  load,
  texts,
}: {
  value: string
  label: string | undefined
  country: Country
  load: LoadSvg
  texts: TrafficSignTexts
}) {
  const country = resolveCountry(value, defaultCountry)
  const catalogue = useCatalogue(country)
  const entries = parseSignValue(value, country, catalogue ?? [])
  const names = entries
    .map(({ sign, part }) =>
      sign ? signTitle(sign) : part === 'none' ? texts.noSign : texts.unknownSign,
    )
    .join(' + ')
  const pictures = entries.slice(0, MAX_IMAGES)
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="flex shrink-0 items-center gap-0.5">
        {pictures.map((entry, index) => (
          <SignImage
            key={index}
            load={load}
            country={country}
            part={entry.sign ? entry.part : undefined}
            mark={entry.sign || catalogue === undefined ? '' : '?'}
            size={entries.length > 1 ? 'size-7' : 'size-9'}
          />
        ))}
        {entries.length > MAX_IMAGES ? (
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            +{entries.length - MAX_IMAGES}
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        {label ? (
          <span className="block truncate text-xs text-zinc-600 dark:text-zinc-300">{label}</span>
        ) : null}
        <span className="block truncate text-sm">
          {catalogue === undefined ? texts.loading : names}
        </span>
        <span className="block truncate font-mono text-xs text-zinc-500 dark:text-zinc-400">
          {value}
        </span>
      </span>
    </span>
  )
}
