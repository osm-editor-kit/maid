import { ArrowsRightLeftIcon } from '@heroicons/react/16/solid'
import {
  FIELD_ROW_BUTTON,
  FieldSubRow,
  hasVariant,
  mixedOf,
  PLAIN_INPUT,
  tagVariants,
  Tooltip,
  writeEdits,
} from '@osm-editor-kit/maid-ui'
/**
 * The sidebar field for `traffic_sign*` keys.
 *
 * The sign picker is `TrafficSignField` from `@osm-editor-kit/osm-traffic-sign-field` (no Maid import there; texts
 * and the country come in as props). It is loaded on first use with `lazy`, so the sign code and the country's
 * catalogue are not in the editor's first load. While it loads, and for a feature it cannot show, the plain text
 * input below stands in. Nothing is requested from the network: the catalogue and the SVGs are bundled chunks.
 */
import type { InspectorFieldType } from '@osm-editor-kit/maid-ui'
import type { Country } from '@osm-editor-kit/osm-traffic-sign-field'
import { lazy, Suspense, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  directionEdits,
  directionValue,
  isFolded,
  isSplit,
  SIGN_DIRECTIONS,
  signKey,
  splitEdits,
  WAY_SIGN_KEYS,
  type SignDirection,
} from './directions.ts'
import { m } from './messages.ts'
import { shownValues, takeOverEdits } from './mixed.ts'
import { applySignTagChanges } from './tag-changes.ts'
import { trafficSignTexts } from './texts.ts'

export type FieldComponent = InspectorFieldType['component']
export type FieldProps = Parameters<FieldComponent>[0]
/** `country` is the country the signs of the field are read from (`DE` by default) */
export type SignFieldProps = FieldProps & { country: string }

const INPUT_CLASS =
  'h-8 w-full min-w-0 rounded-md border border-zinc-950/10 bg-white px-2 text-sm text-zinc-950 placeholder:text-zinc-400 hover:border-zinc-950/20 focus-visible:outline-2 focus-visible:outline-blue-500 read-only:cursor-default dark:border-white/10 dark:bg-zinc-950 dark:text-white dark:placeholder:text-zinc-500 dark:hover:border-white/20 dark:[color-scheme:dark]'

const SignPicker = lazy(async () => {
  const { TrafficSignField: Picker } = await import('@osm-editor-kit/osm-traffic-sign-field')
  return { default: Picker }
})

/**
 * The field. The way's field holds its directions too (its `keys` name `traffic_sign:forward`): a button in its title
 * line splits it into one sign per direction, as the maxspeed field does, and joins them again (directions.ts).
 */
export function TrafficSignField(props: SignFieldProps) {
  const key = props.field.key ?? props.field.id
  const directional = props.field.keys?.includes(signKey('forward')) ?? false
  const keys = directional ? WAY_SIGN_KEYS : [key]
  // several ways that differ: the list of what they have. The directions are set again once they all have the same.
  if (props.features && keys.some((each) => mixedOf(props.combined, each)))
    return <MixedSignInput {...props} features={props.features} keys={keys} signKey={key} />
  if (!directional) return <SignInput {...props} signKey={key} />
  return <DirectionalSignField {...props} />
}

function DirectionalSignField(props: SignFieldProps) {
  const { tags } = props
  const writable = props.onChange !== undefined || props.onChangeTags !== undefined
  // split without a sign yet: nothing in the tags says so, the field remembers it while it is shown
  const [opened, setOpened] = useState(false)
  const split = opened || isSplit(tags)
  const toggle = () => {
    writeEdits(props, splitEdits(tags, !split))
    setOpened(!split)
  }
  const row = (direction: SignDirection, id?: string) => (
    <FieldSubRow
      key={direction}
      // the field's name is the title above: the sub row names only the direction, so it is not cut off
      label={directionTitle(direction)}
      tagKey={signKey(direction)}
      load={props.loadReference}
    >
      {direction === 'both' ? (
        <SignInput {...props} id={id ?? `${props.id}-${direction}`} signKey={signKey(direction)} />
      ) : (
        <SignInput
          {...props}
          id={id ?? `${props.id}-${direction}`}
          signKey={signKey(direction)}
          // a folded field shows the way's one sign in each direction (directions.ts directionValue)
          tags={withValue(tags, signKey(direction), directionValue(tags, direction))}
          onChange={
            props.onChange
              ? (_key, value) => {
                  // the field stays split while it is shown, also when the edit folds both directions into one sign
                  setOpened(true)
                  writeEdits(props, directionEdits(tags, direction, value))
                }
              : undefined
          }
        />
      )}
    </FieldSubRow>
  )
  return (
    <div className="grid min-w-0 gap-3">
      {props.labelActions && writable
        ? createPortal(
            <Tooltip label={m.traffic_sign_per_direction()}>
              <button
                type="button"
                aria-label={m.traffic_sign_per_direction()}
                aria-pressed={split}
                className={`${FIELD_ROW_BUTTON} aria-pressed:text-blue-600 dark:aria-pressed:text-blue-400`}
                onClick={toggle}
              >
                <ArrowsRightLeftIcon aria-hidden="true" className="size-4" />
              </button>
            </Tooltip>,
            props.labelActions,
          )
        : null}
      {split ? (
        <>
          {row('forward', props.id)}
          {row('backward')}
          {/* a sign for both directions next to the split ones stays visible, so that it can be moved or removed */}
          {tags[signKey('both')] && !isFolded(tags) ? row('both') : null}
        </>
      ) : (
        <SignInput {...props} signKey={signKey('both')} />
      )}
    </div>
  )
}

/** The tags with one key's value replaced, or left out */
function withValue(tags: SignFieldProps['tags'], key: string, value: string | undefined) {
  const { [key]: _, ...rest } = tags
  return value ? { ...rest, [key]: value } : rest
}

function directionTitle(direction: SignDirection): string {
  if (direction === 'forward') return `→ ${m.traffic_sign_forward()}`
  if (direction === 'backward') return `← ${m.traffic_sign_backward()}`
  return m.traffic_sign_both()
}

/**
 * The picker for one key. The value is committed on blur or Enter, like Maid's text fields. The row keeps this control
 * while the value changes (`trafficSign` is in Row.tsx's STEADY_TYPES): the picker follows its `value` prop.
 */
function SignInput(props: SignFieldProps & { signKey: string }) {
  const { tags, id, onChange, country, signKey: key } = props
  return (
    <Suspense fallback={<PlainSignInput {...props} />}>
      <SignPicker
        id={id}
        value={tags[key]}
        // the module option is any string; the picker falls back to DE for a country it has no data for
        country={country as Country}
        readOnly={!onChange}
        texts={trafficSignTexts()}
        onChange={onChange ? (value) => applySignTagChanges({ [key]: value }, onChange) : undefined}
      />
    </Suspense>
  )
}

/**
 * Several ways that differ in a key of the field: each distinct value with its signs and how many ways have it, and the
 * search for a new one. A choice is written to all of them as one undo step: the keys of the field then are the same on
 * every way (mixed.ts). Nothing is written before.
 */
function MixedSignInput(
  props: SignFieldProps & {
    features: NonNullable<SignFieldProps['features']>
    keys: readonly string[]
    signKey: string
  },
) {
  const { id, features, keys, signKey: key, onHighlight } = props
  const variants = tagVariants(features, keys)
  const total = features.length
  const set = (values: Readonly<Record<string, string>>) => {
    onHighlight?.(null)
    writeEdits(props, takeOverEdits(values, keys))
  }
  return (
    <Suspense fallback={<PlainMixedInput {...props} />}>
      <SignPicker
        id={id}
        value={undefined}
        country={props.country as Country}
        readOnly={!props.onChange}
        mixed={{
          variants: variants.map((variant) => ({
            count: variant.count,
            parts: shownValues(variant, keys).map(({ key: own, value }) => ({
              value,
              // named only where a way has a sign per direction
              label: isSplit(variant.values) ? directionTitle(directionOf(own)) : undefined,
            })),
          })),
          onTake: (index) => {
            const variant = variants[index]
            if (variant) set(variant.values)
          },
          onHighlight: onHighlight
            ? (index) => {
                const variant = index === null ? undefined : variants[index]
                onHighlight(variant ? (tags) => hasVariant(tags, keys, variant.values) : null)
              }
            : undefined,
        }}
        texts={{ ...trafficSignTexts(), addPlaceholder: m.traffic_sign_add_for_all({ total }) }}
        onChange={props.onChange ? (value) => value && set({ [key]: value }) : undefined}
      />
    </Suspense>
  )
}

function directionOf(key: string): SignDirection {
  return SIGN_DIRECTIONS.find((direction) => signKey(direction) === key) ?? 'both'
}

/** The stand-in while the picker loads: that the ways differ, with nothing to type into */
function PlainMixedInput({ id }: SignFieldProps) {
  return (
    <input id={id} readOnly className={INPUT_CLASS} value="" placeholder={m.traffic_sign_mixed()} />
  )
}

/** The text input of the value: the stand-in while the picker loads */
function PlainSignInput({
  tags,
  id,
  onChange,
  signKey: key,
}: SignFieldProps & { signKey: string }) {
  const current = tags[key] ?? ''

  return (
    <input
      {...PLAIN_INPUT}
      id={id}
      type="text"
      dir="auto"
      className={INPUT_CLASS}
      defaultValue={current}
      readOnly={!onChange}
      placeholder={m.traffic_sign_placeholder_example({ example: 'DE:274-30' })}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
      onBlur={(event) => {
        if (!onChange) return
        const value = event.currentTarget.value.trim()
        if (value === current) return
        applySignTagChanges({ [key]: value }, onChange)
      }}
    />
  )
}

/** The component the module registers: the field with the country it reads its signs from */
export function signFieldComponent(country: string): FieldComponent {
  return (props) => <TrafficSignField {...props} country={country} />
}
