import { ArrowUturnLeftIcon, TrashIcon } from '@heroicons/react/16/solid'
import { device, m } from '@osm-editor-kit/maid-i18n'
import type { Field, Tags } from '@osm-editor-kit/maid-presets'
import {
  HELPER_CASING_PAD,
  HELPER_COLOUR,
  HELPER_DASHED,
  HIGHLIGHT_EDGE,
  SIDE_ARROW,
  showsDirectionRotateHint,
} from '@osm-editor-kit/maid-renderer'
import { useId, useState } from 'react'
import { useBearing } from '../../bearing.ts'
import { ChangeDot } from '../../ChangeDot.tsx'
import { InfoPopover, type ReferenceLoader } from '../../InfoPopover.tsx'
import type { FieldChange } from '../../tag-changes.ts'
import { useWayHeading } from '../../way-heading.ts'
import { isModified, isPresent, removeEdits, revertEdits, type TagEdit } from '../logic.ts'
import { shownText } from './combo-logic.ts'
import { disabledSubSides, type SidedRow } from './directional-group-logic.ts'
import { directionalKeys, sideStates, type DirectionalSide } from './directional-logic.ts'
import { DIRECTIONAL_SIDES, ReversedHint, SideComboInput, sideLabel } from './Directional.tsx'
import { mixedKeysOf } from './mixed-logic.ts'
import { RelatedAddButtons, RelatedDetails, type RelatedRow } from './Related.tsx'
import { ACTION_BUTTON, INFO_BUTTON } from './Row.tsx'
import { LABEL, writeEdits, type CombinedTags, type FieldProps } from './shared.ts'
import { sideCompass, type CompassPoint } from './side-compass.ts'
import { sideOffError } from './side-off.ts'

type BlockProps = {
  tags: Tags
  /** Several features: how each key is over them (FieldProps.combined) */
  combined?: CombinedTags
  /** Several features: each feature's own tags (FieldProps.features) */
  features?: readonly Tags[]
  /** The tags before any edit: a field that differs from them has a revert button */
  baseTags?: Tags
  /** What the edits changed in a field (the edits display): a dot after its name */
  changeOf?: (field: Field) => FieldChange | undefined
  onChange: FieldProps['onChange']
  onChangeTags?: FieldProps['onChangeTags']
  loadReference?: ReferenceLoader
  /** The related tags of a field (PresetFields). Absent: none. */
  related?: (field: Field) => RelatedRow
}

/** The look of "Left" and "Right" in a title line: quieter than the field's name, so the name stands out */
const SIDE_WORD = 'shrink-0 text-xs leading-5 text-zinc-500 dark:text-zinc-400'

/**
 * The inset of a side word from its column's edge: the combo's text inset (ComboInput's px-2), so "Left" ends where the
 * left value can end and "Right" starts where the right value starts
 */
const SIDE_INSET = { left: 'pr-2', right: 'pl-2' } as const

/**
 * A field that has a left and a right side (bike lanes, sidewalks, parking, …), with its sub fields (parking
 * orientation) as rows under it, at the field's place in the list (Tobias, 2026-11-27). A row is a title line, then the
 * two sides side by side, each the field's combo over that side (SideComboInput). The title line is the head of the two
 * columns: "Parking Left" over the left one, "Right" over the right one, the name once. A sub row's name starts with
 * an arrow and runs over both columns, without Left and Right (the row above names the sides); a side its parent does
 * not use is disabled and says why. While a side's combo has the focus, the right end of the title line shows which
 * side that is on the map (SidePiece). The related tags of each field are shown once below the block.
 */
export function SidedFieldBlock(props: BlockProps & { rows: readonly SidedRow[] }) {
  const { rows, tags, features, onChange, related } = props
  return (
    <div className="grid min-w-0 gap-2.5" data-sided-field>
      {rows.map((row) => (
        <SidedFieldRow key={row.field.id} row={row} {...props} />
      ))}
      <ReversedHint tags={tags} features={features} />
      {related
        ? rows.map((row) => (
            <RelatedDetails
              key={row.field.id}
              field={row.field}
              tags={tags}
              related={related(row.field)}
              onChange={onChange}
            />
          ))
        : null}
    </div>
  )
}

/** One field: the title line (name and Left, Right, the side piece and the buttons), then a combo per side */
function SidedFieldRow(props: BlockProps & { row: SidedRow }) {
  const { row, tags, combined, features, onChange, onChangeTags } = props
  const { field, parent } = row
  const change = props.changeOf?.(field)
  const unused = unusedReasonsOf(row, tags, combined, features)
  // the side whose combo has the focus: the title line shows it on the piece of the way
  const [focused, setFocused] = useState<DirectionalSide | undefined>(undefined)
  const ids = { left: useId(), right: useId() }
  // the words and the space around them show the side on the map too, not only the inputs (PresetFields onFieldFocus)
  const keys = field.key === undefined ? undefined : directionalKeys(field.key)
  const about = (side: DirectionalSide | 'both') => ({
    'data-focus-key': side === 'both' ? field.key : keys?.[side],
    'data-focus-side': side,
  })
  // the side piece while a side has the focus, and the field's buttons, at the end of the title line
  const buttons = (
    <span className="ml-auto flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1 self-center">
      {focused ? <SidePiece side={focused} /> : null}
      <RowActions {...props} field={field} />
    </span>
  )
  return (
    // the row is the named group `field`: its buttons show while the pointer or the focus is in it
    <div
      role="group"
      aria-label={field.label}
      data-field-id={field.id}
      data-sub-row={parent ? '' : undefined}
      // between the cells: the field as a whole
      {...about('both')}
      className="group/field grid min-w-0 grid-cols-2 items-center gap-x-2"
      onFocus={(event) => {
        const side = (event.target as Element).closest<HTMLElement>('[data-focus-side]')?.dataset
          .focusSide
        setFocused(side === 'left' || side === 'right' ? side : undefined)
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(undefined)
      }}
    >
      {parent ? (
        // a sub row: its name runs over both columns, without Left and Right; the words of the row above say it
        <div className="col-span-2 flex min-w-0 items-baseline gap-1.5 pb-1">
          <span aria-hidden="true" className="shrink-0 text-zinc-400 dark:text-zinc-500">
            ↳
          </span>
          <label htmlFor={ids.left} className={`${LABEL} truncate`} title={field.label}>
            {field.label}
          </label>
          {change ? (
            <span className="self-center">
              <ChangeDot {...change} />
            </span>
          ) : null}
          {buttons}
        </div>
      ) : (
        <>
          <div
            {...about('left')}
            data-side-title
            className="flex min-w-0 items-baseline self-baseline pb-1"
          >
            <label
              htmlFor={ids.left}
              // "Left" at the end of its column, next to "Right": the two side words face each other across the gap
              className={`${LABEL} flex min-w-0 flex-1 items-baseline justify-between gap-1.5`}
            >
              <span className="flex min-w-0 items-center gap-1">
                <span
                  className="truncate font-medium text-zinc-800 dark:text-zinc-200"
                  title={field.label}
                >
                  {field.label}
                </span>
                {change ? <ChangeDot {...change} /> : null}
              </span>
              <span className={`${SIDE_WORD} ${SIDE_INSET.left}`}>{sideLabel('left')}</span>
            </label>
          </div>
          <div
            {...about('right')}
            data-side-title
            className="flex min-w-0 items-baseline gap-1 self-baseline pb-1"
          >
            <label htmlFor={ids.right} className={`${SIDE_WORD} ${SIDE_INSET.right} truncate`}>
              {sideLabel('right')}
            </label>
            {buttons}
          </div>
        </>
      )}
      {DIRECTIONAL_SIDES.map((side) => (
        <SideCell
          key={side}
          id={ids[side]}
          field={field}
          side={side}
          unusedReason={unused[side]?.reason}
          staleHint={unused[side]?.staleHint}
          tags={tags}
          combined={combined}
          features={features}
          onChange={onChange}
          onChangeTags={onChangeTags}
        />
      ))}
    </div>
  )
}

/** Why a side of a sub row is not used, and what to do about a value left there */
type UnusedSide = {
  /** The parent's value there, as its option label */
  reason: string
  /** Remove it (no, none) or move it to the separately mapped way (separate), as the Tags sheet says it */
  staleHint: string
}

/**
 * The sides of a sub row that are not used: the parent's side is off (no, none, separate) and the sub field is not one
 * that stays valid there (disabledSubSides, the list of the Tags sheet). A side that is used has no entry.
 */
function unusedReasonsOf(
  row: SidedRow,
  tags: Tags,
  combined: CombinedTags | undefined,
  features: readonly Tags[] | undefined,
): Record<DirectionalSide, UnusedSide | undefined> {
  const { parent, field } = row
  if (parent?.key === undefined) return { left: undefined, right: undefined }
  const parentKeys = directionalKeys(parent.key)
  // the parent's sides as the parent reads them; a side that several features differ on is mixed, so it is used
  const sides = sideStates(parentKeys, tags, combined, features)
  const disabled = disabledSubSides(parent, field, sides)
  const unused = (side: DirectionalSide): UnusedSide | undefined => {
    const off = disabled[side]
    if (off === undefined) return undefined
    return {
      reason: m.directional_unused_hint({
        field: parent.label,
        value: shownText(parent, sides[side].value).text,
      }),
      staleHint: sideOffError(off, parentKeys[side]),
    }
  }
  return { left: unused('left'), right: unused('right') }
}

/** A side's combo; its label is the title line's word over it, "<field>, <side>" for a screen reader */
function SideCell(props: {
  id: string
  field: Field
  side: DirectionalSide
  unusedReason: string | undefined
  staleHint: string | undefined
  tags: Tags
  combined?: CombinedTags
  features?: readonly Tags[]
  onChange: FieldProps['onChange']
  onChangeTags?: FieldProps['onChangeTags']
}) {
  const { field, side, unusedReason } = props
  const key = field.key
  if (key === undefined) return <span />
  const keys = directionalKeys(key)
  return (
    <div
      className="min-w-0"
      // the side's own key, for the map (PresetFields onFieldFocus); the innermost one counts
      data-focus-key={side === 'left' ? keys.left : keys.right}
      data-focus-side={side}
      title={unusedReason}
    >
      <SideComboInput label={`${field.label}, ${sideLabel(side)}`} {...props} />
    </div>
  )
}

/** The long name of a compass point in the app's language */
function compassName(point: CompassPoint): string {
  const names = {
    n: m.compass_n,
    ne: m.compass_ne,
    e: m.compass_e,
    se: m.compass_se,
    s: m.compass_s,
    sw: m.compass_sw,
    w: m.compass_w,
    nw: m.compass_nw,
  }
  return names[point]()
}

/** The map's mark of a side (renderer field-side.ts), drawn smaller: three dashes and one arrow fit in the side piece */
const PIECE_SCALE = 0.58
/** Half of three dashes and the two gaps between them */
const PIECE_HALF = (3 * HELPER_DASHED.dash + 2 * HELPER_DASHED.gap) / 2

/**
 * Which side the focused combo is on, as a piece of the way, 24 px: a grey line with an arrow head in the drawing
 * direction, and beside it what the map draws there, the dashed white helper line on navy with the arrow away from the
 * way. It turns as the selected way runs on screen (useWayHeading: the main direction of the part in view), so it turns
 * with the map. Its description names the compass point the side faces. Without a heading (several features, the way
 * out of view) it points up, as the drawing direction, and has no compass point.
 */
export function SidePiece(props: { side: DirectionalSide }) {
  const { side } = props
  const heading = useWayHeading()
  const bearing = useBearing()
  const shown = sideCompass(heading, bearing, side)
  const rotation = shown?.rotation ?? 0
  const description = shown
    ? m.sided_head_title({ side: sideLabel(side), direction: compassName(shown.compass) })
    : sideLabel(side)
  const line = `M0 ${PIECE_HALF} V${-PIECE_HALF}`
  return (
    <span
      // larger than the line's buttons, without making the line taller
      className="-my-0.5 grid size-6 shrink-0 place-items-center"
      title={description}
      data-side-piece={side}
      data-compass={shown?.compass}
      data-rotation={rotation}
    >
      <svg
        role="img"
        aria-label={description}
        viewBox="-12 -12 24 24"
        className="size-6 overflow-visible text-zinc-500 dark:text-zinc-400"
      >
        {/* drawn for the right side of a way that runs up; the left one is its mirror image */}
        <g transform={`rotate(${rotation}) scale(${side === 'left' ? -1 : 1} 1)`} fill="none">
          <g stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M-7 10 V-10" />
            <path d="M-10 -7 L-7 -10 L-4 -7" />
          </g>
          <g
            transform={`translate(1 0) scale(${PIECE_SCALE})`}
            stroke={HIGHLIGHT_EDGE}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={line} strokeWidth={HELPER_DASHED.width + 2 * HELPER_CASING_PAD} />
            <path
              d={SIDE_ARROW.path}
              transform="rotate(90)"
              fill={HELPER_COLOUR}
              strokeWidth={2 * HELPER_CASING_PAD}
              paintOrder="stroke"
            />
            <path
              d={line}
              stroke={HELPER_COLOUR}
              strokeWidth={HELPER_DASHED.width}
              strokeDasharray={`${HELPER_DASHED.dash} ${HELPER_DASHED.gap}`}
              strokeLinecap="butt"
            />
          </g>
        </g>
      </svg>
    </span>
  )
}

/** A field's info, related-tag, revert and remove buttons, as FieldRow shows them on the field's row */
function RowActions(props: BlockProps & { field: Field }) {
  const { field, tags, combined, baseTags, onChange, onChangeTags, loadReference, related } = props
  // revert and remove touch the whole field, as on its own row; a mixed key has no single base value to revert to
  const mixedKeys = mixedKeysOf(field, combined)
  const present = isPresent(field, tags) || mixedKeys.length > 0
  const modified = baseTags !== undefined && isModified(field, tags, baseTags)
  const apply = (edits: TagEdit[]) => writeEdits({ onChange, onChangeTags }, edits)
  return (
    <>
      {field.reference ? (
        <InfoPopover
          label={field.label}
          reference={field.reference}
          load={loadReference}
          buttonClassName={INFO_BUTTON}
          hint={
            showsDirectionRotateHint({ key: field.key, fieldType: field.type })
              ? m.direction_rotate_hint({ key: 'R', ...device() })
              : undefined
          }
        />
      ) : null}
      {onChange && related ? <RelatedAddButtons field={field} related={related(field)} /> : null}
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
    </>
  )
}
