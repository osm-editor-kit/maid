import { ArrowUturnLeftIcon, TrashIcon } from '@heroicons/react/16/solid'
import { device, m } from '@osm-editor-kit/maid-i18n'
import type { Field, Tags } from '@osm-editor-kit/maid-presets'
import { showsDirectionRotateHint } from '@osm-editor-kit/maid-renderer'
import { useId, useLayoutEffect, useState } from 'react'
import { ChangeDot } from '../../ChangeDot.tsx'
import { InfoPopover, type ReferenceLoader } from '../../InfoPopover.tsx'
import type { FieldChange } from '../../tag-changes.ts'
import {
  isModified,
  isPresent,
  keysWithValue,
  removeEdits,
  revertEdits,
  valueSignature,
  type TagEdit,
} from '../logic.ts'
import { FallbackField, MixedField } from './Fallback.tsx'
import { handlesSeveral, mixedKeysOf, mixedSignature } from './mixed-logic.ts'
import { RelatedAddButtons, RelatedDetails, type RelatedRow } from './Related.tsx'
import type {
  AddressContext,
  CombinedTags,
  FieldComponent,
  FieldMeasure,
  FieldProps,
  IconRenderer,
} from './shared.ts'
import { HINT, LABEL, REVEAL, ROW_BUTTON, TITLE, writeEdits } from './shared.ts'

/**
 * The "i" among the row's buttons, in their square look. It fades in while the pointer or the
 * focus is in this field's row (the group is named, so a group around all rows does not count),
 * stays while its panel is open, and is always there on touch.
 */
export const INFO_BUTTON = `rounded touch:size-11 ${REVEAL}`

/**
 * The "Measure on the map" button: as the "i", it fades in with the row, and it stays while the
 * measure it started is under way (aria-pressed).
 */
const MEASURE_BUTTON = `${ROW_BUTTON} ${REVEAL} aria-pressed:bg-zinc-950/5 aria-pressed:text-blue-600 dark:aria-pressed:bg-white/10 dark:aria-pressed:text-blue-400`

/** Revert and remove: as the other buttons of the label bar, they show with the row */
export const ACTION_BUTTON = `${ROW_BUTTON} ${REVEAL}`

/** A ruler on a diagonal with its ticks, 16 px, in the colour of the text (the row's icons are 16 px too) */
function RulerIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 9.5 9.5 2.5l4 4-7 7-4-4Z" />
      <path d="M4.25 7.75 6 9.5M6 6l1.75 1.75M7.75 4.25 9.5 6" />
    </svg>
  )
}

const STEADY_TYPES = new Set([
  'semiCombo',
  'multiCombo',
  'manyCombo',
  'directionalCombo',
  'localized',
  'address',
  // keeps the rows added with its "+" (each row starts over when its own value changes)
  'access',
  // fields that modules bring and that keep their own rows and inputs
  'streetImages',
  'surfaceSmoothness',
  'trafficSign',
  'parkingRestriction',
  'maxspeed',
])

/**
 * Yes-or-no fields (iD's check types): the box and its value sit on the title's line, and the row's
 * buttons go at the line's right end. The line never wraps: the control is as wide as its longest value (Check.tsx),
 * so a wrap would move the row's buttons to a line of their own; in a narrow sidebar the value text is cut instead.
 */
const COMPACT_TYPES = new Set(['check', 'defaultCheck', 'onewayCheck'])

/**
 * Whether the row's control gave `id` to an element a `<label for>` can name. A field of several inputs or of buttons (a
 * module's own field, radios) has none, and its control knows that, not the row: so the row looks after each render.
 * A label that points at nothing is an error of the page (Chrome's Issues panel) and names nothing for a screen reader.
 */
function useLabelTarget(id: string): boolean {
  const [found, setFound] = useState(true)
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- every render: the control can change with the tags
  useLayoutEffect(() => {
    const target = document.getElementById(id)
    // oxlint-disable-next-line react/set-state-in-effect -- it reads the page: only a control that ignores `id` renders twice
    setFound(target !== null && 'labels' in target)
  })
  return found
}

export function FieldRow(props: {
  field: Field
  tags: Tags
  /** Several features: how each key is over them (FieldProps.combined). Absent for one feature. */
  combined?: CombinedTags
  /** Several features: each feature's own tags (FieldProps.features). Absent for one feature. */
  features?: readonly Tags[]
  /** The tags before any edit. Without them there is no revert button. */
  baseTags?: Tags
  /** What the edits changed in the field (the edits display): a dot after the label. Absent: none. */
  change?: FieldChange
  onChange: FieldProps['onChange']
  /** Several tags as one change (FieldProps.onChangeTags). Absent: `onChange` per key. */
  onChangeTags?: FieldProps['onChangeTags']
  /** Several features: each feature's own edits, and the map highlight (FieldProps). Absent for one feature. */
  onChangeTagsEach?: FieldProps['onChangeTagsEach']
  onHighlight?: FieldProps['onHighlight']
  registry: Record<string, FieldComponent>
  /** The related tags below the field (lines, add buttons, editors). Absent: none. */
  related?: RelatedRow
  /** Finds the wiki documentation for the "i" after the label, when the field has a reference. Called on opening only. */
  loadReference?: ReferenceLoader
  /** The measuring tape: the "Measure on the map" button, for the keys that have one. Absent: none. */
  measure?: FieldMeasure
  /** The address field's country and nearby features (FieldProps.address). Absent: none. */
  address?: AddressContext
  /** The icons of the values (FieldProps.renderIcon). Absent: none. */
  renderIcon?: IconRenderer
  /** Keys the control must not take (FieldProps.excludedKeys). Absent: none. */
  excludedKeys?: readonly string[]
  /** A part of the field above (`cycleway:width` under `width`, part-fields-logic.ts): a sub row, `↳` and the name */
  part?: boolean
}) {
  const {
    field,
    tags,
    combined,
    features,
    baseTags,
    change,
    onChange,
    onChangeTags,
    onChangeTagsEach,
    onHighlight,
    registry,
    related,
    loadReference,
    measure,
    address,
    renderIcon,
    excludedKeys,
    part,
  } = props
  const id = useId()
  const labelId = useId()
  // the label bar's container for the control's own buttons: set by a callback ref, so no ref is read in render
  const [labelActions, setLabelActions] = useState<HTMLElement | null>(null)
  const key = field.key
  const labelled = useLabelTarget(id)
  // The keys of this row that the features differ on (several features only; none for one feature)
  const mixedKeys = mixedKeysOf(field, combined)
  // A type with no several-values control of its own gets the generic mixed control over a mixed key
  const generic = mixedKeys.length > 0 && !handlesSeveral(field.type)
  // A multi-key field shows only once one of its keys has a value
  const Control = generic
    ? key !== undefined
      ? MixedField
      : FallbackField
    : (registry[field.type] ?? FallbackField)
  // yes-or-no fields: the control goes on the title's line (COMPACT_TYPES)
  const compact = key !== undefined && !generic && COMPACT_TYPES.has(field.type)
  // a field over several keys that has no component of its own only shows the keys in use
  if (
    Control === FallbackField &&
    key === undefined &&
    keysWithValue(field, tags).length === 0 &&
    mixedKeys.length === 0
  )
    return null
  // the label bar repeats nothing the control shows: a combo's input shows its option's label already
  const hint = mixedKeys.length > 0 ? m.ui_field_mixed_hint() : undefined
  // a mixed key has no value in the tags, but removing the field removes it from every feature
  const present = isPresent(field, tags) || mixedKeys.length > 0
  // and a mixed key has no single base value to go back to, so there is no revert
  const modified = baseTags !== undefined && isModified(field, tags, baseTags)
  // revert and remove can touch several keys of the field: one change
  const apply = (edits: TagEdit[]) => writeEdits({ onChange, onChangeTags }, edits)
  const control = (
    <Control
      // Most controls keep a draft and start over when the tag changes elsewhere. The chip fields
      // show the tags as they are and keep the focus in their input while values are added.
      key={
        STEADY_TYPES.has(field.type)
          ? field.id
          : `${valueSignature(field, tags)}|${mixedSignature(field, combined)}`
      }
      id={id}
      field={field}
      tags={tags}
      combined={combined}
      features={features}
      onChange={onChange}
      onChangeTags={onChangeTags}
      onChangeTagsEach={onChangeTagsEach}
      onHighlight={onHighlight}
      labelActions={labelActions}
      loadReference={loadReference}
      excludedKeys={excludedKeys}
      address={field.type === 'address' ? address : undefined}
      renderIcon={renderIcon}
    />
  )
  // a title that names no single control names the row as a group
  const grouped = key === undefined || !labelled
  return (
    <div
      role={grouped ? 'group' : undefined}
      aria-labelledby={grouped ? labelId : undefined}
      className="group/field grid min-w-0 gap-1"
    >
      <div
        className={
          compact
            ? 'flex min-w-0 items-center gap-x-2'
            : 'flex min-w-0 items-center justify-between gap-2'
        }
      >
        <div className={`flex min-w-0 items-center gap-1 ${compact ? 'shrink-0' : ''}`}>
          {part ? (
            <span aria-hidden="true" className="shrink-0 pr-0.5 text-zinc-400 dark:text-zinc-500">
              ↳
            </span>
          ) : null}
          {grouped ? (
            <span id={labelId} className={part ? LABEL : TITLE}>
              {field.label}
            </span>
          ) : (
            <label htmlFor={id} className={part ? LABEL : TITLE}>
              {field.label}
            </label>
          )}
          {change ? <ChangeDot {...change} /> : null}
        </div>
        {compact ? <div className="max-w-full min-w-0">{control}</div> : null}
        <div className={`flex min-w-0 items-center gap-1 ${compact ? 'ml-auto shrink-0' : ''}`}>
          {hint ? <span className={HINT}>{hint}</span> : null}
          {/* the control's own buttons (FieldProps.labelActions), with the others on the right; hidden while empty */}
          <span
            ref={setLabelActions}
            className={`flex shrink-0 items-center gap-1 empty:hidden ${REVEAL}`}
          />
          {field.reference ? (
            <InfoPopover
              label={field.label}
              reference={field.reference}
              load={loadReference}
              buttonClassName={INFO_BUTTON}
              hint={
                showsDirectionRotateHint({ key, fieldType: field.type })
                  ? m.direction_rotate_hint({ key: 'R', ...device() })
                  : undefined
              }
            />
          ) : null}
          {onChange && key !== undefined && measure?.can(key) ? (
            <button
              type="button"
              aria-label={m.ui_measure_named({ label: field.label })}
              aria-pressed={measure.active === key}
              title={m.ui_measure_on_map_hint()}
              className={MEASURE_BUTTON}
              onClick={() => measure?.start(key)}
            >
              <RulerIcon />
            </button>
          ) : null}
          {onChange && related ? <RelatedAddButtons field={field} related={related} /> : null}
          {onChange && modified && baseTags && mixedKeys.length === 0 ? (
            <button
              type="button"
              aria-label={m.ui_revert_named({ label: field.label })}
              title={m.ui_revert_named({ label: field.label })}
              className={ACTION_BUTTON}
              onClick={() => apply(revertEdits(field, tags, baseTags))}
            >
              <ArrowUturnLeftIcon aria-hidden="true" className="size-4" />
            </button>
          ) : null}
          {onChange && present ? (
            <button
              type="button"
              aria-label={m.ui_remove_named({ label: field.label })}
              title={m.ui_remove_named({ label: field.label })}
              className={ACTION_BUTTON}
              onClick={() =>
                apply([
                  ...removeEdits(field, tags),
                  ...mixedKeys.map((tagKey) => ({ key: tagKey, value: undefined })),
                ])
              }
            >
              <TrashIcon aria-hidden="true" className="size-4" />
            </button>
          ) : null}
        </div>
      </div>
      {compact ? null : control}
      {related ? (
        <RelatedDetails field={field} tags={tags} related={related} onChange={onChange} />
      ) : null}
    </div>
  )
}
