import type { Field, Tags } from '@osm-editor-kit/maid-presets'
import type { ReactNode } from 'react'
import type { ReferenceLoader } from '../../InfoPopover.tsx'
import type { AddressCandidate, Countries } from './address-logic.ts'

/**
 * One key over several features. Mirrors `Combined` in packages/model/src/util/combined-tags.ts (ui does not
 * depend on the model package, so the shape is declared here; keep the two the same).
 * `one`: every feature has the key with this value. `mixed`: the features differ; `values` are the distinct
 * values, most frequent first; `missing` is true when some feature lacks the key.
 */
export type Combined = { kind: 'one'; value: string } | MixedValue
export type MixedValue = { kind: 'mixed'; values: string[]; missing: boolean }
/** The combined tags of several features: a key no feature has is absent. Mirrors `CombinedTags` in the model. */
export type CombinedTags = Readonly<Record<string, Combined>>

export type FieldProps = {
  field: Field
  /** The tags. Several features: the values all of them share (the `one` keys); a mixed key is absent. */
  tags: Tags
  /** Several features only: how each key is over them. Absent for one feature, and then nothing is mixed. */
  combined?: CombinedTags
  /**
   * Several features only: each feature's own tags, in selection order. Only the fields that need a
   * feature's own values (access placeholders, directional sides) read it; the rest use `combined`.
   */
  features?: readonly Tags[]
  /** The id of the control, for the row's label. Set by PresetFields; components may ignore it. */
  id?: string
  /** Sets or (with undefined) removes one tag. Absent: read-only. */
  onChange?: (key: string, value: string | undefined) => void
  /**
   * Sets and removes several tags as one change: one undo step. A control that writes more than one key for one
   * choice (a side that splits `both`, a value with its `:conditional`) uses `writeEdits`, which calls this when the
   * inspector gives it and `onChange` per key otherwise.
   */
  onChangeTags?: (edits: readonly FieldTagEdit[]) => void
  /**
   * Several features only: each feature's own edits, made from its own tags, as one undo step. For a control whose
   * edits depend on what the feature has (a side that splits `both`). Absent for one feature.
   */
  onChangeTagsEach?: (editsOf: (tags: Tags) => readonly FieldTagEdit[]) => void
  /**
   * Several features only: the features whose tags pass the test stand out on the map, until it is called with null
   * (a mixed value's row while it is hovered). Absent for one feature.
   */
  onHighlight?: (has: ((tags: Tags) => boolean) | null) => void
  /**
   * The element for the control's own buttons in the row's label bar, on the right before the "i", revert and
   * trash (the name field's "Add a language", the access field's "+"). A control renders them into it with
   * createPortal. Null or absent: none; controls that ignore it are unaffected.
   */
  labelActions?: HTMLElement | null
  /**
   * Finds the wiki documentation of a key, for a control that has an "i" of its own for a sub key (the maxspeed
   * field's `maxspeed:conditional`). The row's own "i" uses it too. Absent: the "i" shows the key and its wiki link.
   */
  loadReference?: ReferenceLoader
  /**
   * Keys this field must not take: the preset's own tags and the keys of the other fields of the feature (the
   * access field leaves bus=yes of a bus stop and the dog field's dog alone, and does not offer them). Absent: none.
   */
  excludedKeys?: readonly string[]
  /** The address field's place: its country and the features near the feature. Only the address field reads it. */
  address?: AddressContext
  /**
   * Draws a schema icon by its id (`maki-grocery`), given by the shell from its sprites. The combo fields of a
   * field with `icons` draw their values' icons with it. Absent: no icons, and no icon slots.
   */
  renderIcon?: IconRenderer
}
/** The shell's icon for an icon id of the schema (`PresetIcon`); see FieldProps.renderIcon */
export type IconRenderer = (icon: string) => ReactNode
/**
 * The address field's context from the feature: the countries of its centre (an ISO code, `de`, or the territory
 * and the country, `['hk', 'cn']`), and the features near it (address-logic.ts). Absent: the default layout and no
 * suggestions.
 */
export type AddressContext = { country?: Countries; candidates?: readonly AddressCandidate[] }
export type FieldComponent = (props: FieldProps) => ReactNode

/** One edit of one tag: `value` undefined removes the key */
export type FieldTagEdit = { key: string; value: string | undefined }

/** Writes the edits of one choice: as one change where the inspector gives `onChangeTags`, else key by key */
export function writeEdits(
  props: Pick<FieldProps, 'onChange' | 'onChangeTags'>,
  edits: readonly FieldTagEdit[],
) {
  if (edits.length === 0) return
  if (props.onChangeTags) props.onChangeTags(edits)
  else for (const edit of edits) props.onChange?.(edit.key, edit.value)
}

/** The edits as the keys to set and the keys to remove (an empty value removes), as the engine's `changeTags` takes them */
export function tagChangeOf(edits: readonly FieldTagEdit[]) {
  const set: Record<string, string> = {}
  const remove: string[] = []
  for (const { key, value } of edits) {
    if (value === undefined || value === '') remove.push(key)
    else set[key] = value
  }
  return { set, remove }
}

/**
 * The control that has the focus or the pointer on it, as the map needs it (PresetFields
 * onFieldFocus). `key` is the tag the control is about: a directional field's side has its own
 * key (`cycleway:left`) and `side`; a width field has its key and no side.
 */
export type FieldFocus = {
  fieldId: string
  key: string
  /**
   * The control's text (its draft while it is edited), else the tag's value. An option button of the control (a
   * radio's) that says `data-focus-value` gives its own value: the one it would write, whether or not it is chosen.
   */
  value: string | undefined
  /** True when `value` is an option button's own: a preview of a choice, which the pointer shows over the focus */
  option?: boolean
  /**
   * The side of the road the control is about. A module's own field sets it with `data-focus-side` on an element
   * (with `data-focus-key`) around its control; `both` is for a control that covers both sides. A `parking:<side>:*`
   * key needs no `side`: the shell reads it from the key.
   */
  side?: 'left' | 'right' | 'both'
}

/**
 * The measuring tape of the width fields (PresetFields `measure`): `can` says whether a key has the
 * "Measure on the map" button, `start` begins a measure for it, and `active` is the key being
 * measured now (the button is pressed then).
 */
export type FieldMeasure = {
  can: (key: string) => boolean
  start: (key: string) => void
  active?: string
}

const SURFACE =
  'w-full min-w-0 rounded-md border border-zinc-950/10 bg-white text-sm text-zinc-950 hover:border-zinc-950/20 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-default disabled:opacity-60 dark:border-white/10 dark:bg-zinc-950 dark:text-white dark:hover:border-white/20 dark:[color-scheme:dark]'
/** The text input's frame: 32 px, 44 px on a coarse pointer (a finger). Nothing else in the row changes size. */
export const FRAME = `h-8 touch:h-11 ${SURFACE}`
/** A box of chips: the text input's frame without its fixed height, so the chips wrap inside it (Multi, the level section) */
export const CHIP_BOX = `${SURFACE} flex min-h-8 touch:min-h-11 flex-wrap items-center gap-1 p-1 focus-within:outline-2 focus-within:outline-blue-500`
/** One value in a box of chips */
export const CHIP =
  'flex h-6 max-w-full min-w-0 items-center gap-1 rounded-md bg-zinc-950/5 pl-1 pr-0.5 text-sm text-zinc-950 dark:bg-white/10 dark:text-white'
/** A small icon button inside a chip (remove, show): 20 px, inside the chip's 24 px */
export const CHIP_BUTTON =
  'grid size-5 shrink-0 place-items-center rounded text-zinc-500 hover:bg-zinc-950/10 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white'
/**
 * A button that picks a value: one of a few (a radio, `aria-checked`), or one of a set that can be on or off at the
 * same time (weekdays, `aria-pressed`). One look for every field and module of the inspector (docs/design/buttons.md):
 * as high as the text input (32 px, 44 px on a coarse pointer), and when chosen a blue tint with a blue ring, which
 * reads on light and dark and stays calm when most of a row is chosen (Mo–Fr). Several features that differ:
 * `aria-pressed="mixed"`, a lighter blue ring.
 */
export const OPTION =
  'relative inline-flex h-8 touch:h-11 min-w-0 max-w-full items-center justify-center rounded-md bg-white px-2.5 text-sm text-zinc-950 select-none inset-ring-1 inset-ring-zinc-950/10 [-webkit-tap-highlight-color:transparent] enabled:hover:bg-zinc-50 enabled:active:bg-zinc-100 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-60 aria-checked:bg-blue-50 aria-checked:text-blue-950 aria-checked:inset-ring-2 aria-checked:inset-ring-blue-500 aria-pressed:bg-blue-50 aria-pressed:text-blue-950 aria-pressed:inset-ring-2 aria-pressed:inset-ring-blue-500 dark:bg-zinc-800 dark:text-white dark:inset-ring-white/10 dark:enabled:hover:bg-zinc-700 dark:enabled:active:bg-zinc-600 dark:aria-checked:bg-blue-500/25 dark:aria-checked:text-white dark:aria-checked:inset-ring-blue-400 dark:aria-pressed:bg-blue-500/25 dark:aria-pressed:text-white dark:aria-pressed:inset-ring-blue-400 aria-[pressed=mixed]:inset-ring-2 aria-[pressed=mixed]:inset-ring-blue-300 dark:aria-[pressed=mixed]:inset-ring-blue-400/50'
/**
 * A choice shown as a picture (parking quick tags): a square option. The picture (`size-full object-contain`) fills
 * it up to a 2 px edge, rounded 4 px to stay inside the corners. `!`: OPTION's padding comes later in the CSS.
 */
export const OPTION_ICON = `${OPTION} size-8 touch:size-11 shrink-0 p-0.5! *:rounded-sm`
/** An option that is not tagged but understood (a default, a value only some of several features have): dashed */
export const OPTION_UNSET =
  'outline-1 -outline-offset-1 outline-dashed outline-zinc-400 dark:outline-zinc-500'
/** An option that stands for a default the field understands (the speed a zone implies), not chosen: dashed, blue */
export const OPTION_DEFAULT =
  'outline-1 -outline-offset-1 outline-dashed outline-blue-500 text-blue-700 dark:outline-blue-400 dark:text-blue-300'
/** The row of options: they wrap, 4 px apart */
export const OPTION_GROUP = 'flex min-w-0 flex-wrap items-center gap-1'
export const INPUT = `${FRAME} px-2 placeholder:text-zinc-400 read-only:cursor-default dark:placeholder:text-zinc-500`
export const TEXTAREA = `${SURFACE} px-2 py-1.5 leading-5 placeholder:text-zinc-400 read-only:cursor-default dark:placeholder:text-zinc-500`
/** Over the length limit a text control has a red border and ring. useLengthLimit sets aria-invalid. */
export const LIMITED =
  'aria-[invalid=true]:border-red-500 aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-red-500 dark:aria-[invalid=true]:border-red-400 dark:aria-[invalid=true]:ring-red-400'
export const LABEL = 'min-w-0 truncate text-sm text-zinc-700 dark:text-zinc-300'
/** The title of a field (a row of the list): a little heavier than the names of its sub rows and access rows, so a group reads as one under its title */
export const TITLE = `${LABEL} font-medium text-zinc-800 dark:text-zinc-200`
/**
 * A small icon button in a row's label bar (revert, remove, add a language). On a coarse pointer it is 44 px, not a
 * hit area: the buttons of a label bar sit 4 px apart and the input is 4 px below, so an enlarged hit area would take
 * the taps of the neighbour (Revert next to Remove) and of the input's top edge.
 */
export const ROW_BUTTON =
  'grid size-5 touch:size-11 shrink-0 place-items-center rounded text-zinc-500 hover:bg-zinc-950/5 hover:text-zinc-950 active:bg-zinc-950/10 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white dark:active:bg-white/15'
export const HINT = 'min-w-0 truncate text-xs text-zinc-500 dark:text-zinc-400'

/**
 * For the buttons of a row's label bar: they fade in while the pointer or the focus is in the row
 * (the row is the named group `field`), stay while their panel is open or they are pressed, and
 * are always there on touch.
 */
export const REVEAL =
  'opacity-0 transition-opacity duration-200 group-focus-within/field:opacity-100 group-hover/field:opacity-100 aria-expanded:opacity-100 aria-pressed:opacity-100 has-[[aria-expanded=true]]:opacity-100 touch:opacity-100'
