import type { Field, Tags } from '@osm-editor-kit/maid-presets'
import {
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type LazyExoticComponent,
  type ReactNode,
} from 'react'
import type { ReferenceLoader } from '../InfoPopover.tsx'
import { splitBoth } from '../sheet/tags/tag-sides.ts'
import { fieldChangeOf, tagChangesOf } from '../tag-changes.ts'
import {
  addableFields,
  addPicked,
  defaultOnPick,
  pickedFields,
  rowFields,
} from './add-field-logic.ts'
import { AddField } from './AddField.tsx'
import { shownFieldFocus, type FieldPointers } from './field-focus.ts'
import { accessFieldKeys } from './fields/access-logic.ts'
import { AccessField } from './fields/Access.tsx'
import { AddressField } from './fields/Address.tsx'
import { CheckField } from './fields/Check.tsx'
import { ComboField } from './fields/Combo.tsx'
import { ColourField, DateField } from './fields/DateColour.tsx'
import {
  groupDirectionalFields,
  openedSubFields,
  sidedRowsOf,
} from './fields/directional-group-logic.ts'
import { DirectionalComboField } from './fields/Directional.tsx'
import { FallbackField } from './fields/Fallback.tsx'
import { EmailField, IdentifierField, TelField, UrlField } from './fields/Link.tsx'
import { LocalizedField } from './fields/Localized.tsx'
import { ManyComboField, MultiComboField, SemiComboField } from './fields/Multi.tsx'
import { NumberField, RoadHeightField, RoadSpeedField } from './fields/Number.tsx'
import { partsOfFields } from './fields/part-fields-logic.ts'
import { RadioField, StructureRadioField } from './fields/Radio.tsx'
import { FieldRow } from './fields/Row.tsx'
import type {
  AddressContext,
  CombinedTags,
  FieldComponent,
  FieldFocus,
  FieldMeasure,
  FieldProps,
  IconRenderer,
} from './fields/shared.ts'
import { SidedFieldBlock } from './fields/SidedField.tsx'
import { TextField, TextareaField } from './fields/Text.tsx'
import { fieldKeys } from './logic.ts'
import { assignRelatedTags, relatedBaseKeys, relatedButtonKeys } from './related-logic.ts'
import { revealFieldRow, rowForKey } from './reveal-row.ts'

// The Wikipedia and Wikidata fields are loaded on first use, not on the start path. Until the chunk is in, the
// key is a plain text input (FallbackField), as it is when no lookup source is given.
const WikipediaFieldLazy = lazy(() =>
  import('./fields/WikiFields.tsx').then((loaded) => ({ default: loaded.WikipediaField })),
)
const WikidataFieldLazy = lazy(() =>
  import('./fields/WikiFields.tsx').then((loaded) => ({ default: loaded.WikidataField })),
)

function lazyField(Component: LazyExoticComponent<FieldComponent>): FieldComponent {
  return function LazyField(props): ReactNode {
    return (
      <Suspense fallback={<FallbackField {...props} />}>
        <Component {...props} />
      </Suspense>
    )
  }
}

/** iD field type → component. Types not listed use FallbackField. */
export const defaultFieldComponents: Record<string, FieldComponent> = {
  wikipedia: lazyField(WikipediaFieldLazy),
  wikidata: lazyField(WikidataFieldLazy),
  text: TextField,
  // iD draws both with its text input (ui/fields/input.js): opening hours and times, whole numbers
  schedule: TextField,
  textarea: TextareaField,
  url: UrlField,
  email: EmailField,
  tel: TelField,
  identifier: IdentifierField,
  localized: LocalizedField,
  directionalCombo: DirectionalComboField,
  date: DateField,
  colour: ColourField,
  number: NumberField,
  integer: NumberField,
  roadspeed: RoadSpeedField,
  roadheight: RoadHeightField,
  combo: ComboField,
  typeCombo: ComboField,
  networkCombo: ComboField,
  semiCombo: SemiComboField,
  multiCombo: MultiComboField,
  manyCombo: ManyComboField,
  radio: RadioField,
  structureRadio: StructureRadioField,
  access: AccessField,
  address: AddressField,
  check: CheckField,
  defaultCheck: CheckField,
  onewayCheck: CheckField,
}

/**
 * The preset's fields, one row each, then the picked fields, then the "Add field" input for the
 * rest of `moreFields`. Renders nothing when there is no row and nothing to add. Give it a `key` per
 * feature: the picked fields are state of this component and are forgotten with it.
 */
export function PresetFields(props: {
  fields: Field[]
  /** The tags. Several features: the values they all share; a mixed key is absent (see `combined`). */
  tags: Tags
  /**
   * Several features only: how each key is over them (combined tags). Absent for one feature, and then every
   * row behaves as it always did. A mixed key shows "Multiple values"; see fields/mixed-logic.ts.
   */
  combined?: CombinedTags
  /** Several features only: each feature's own tags, for the rows that need them (access, directional sides). */
  features?: Tags[]
  /** The tags before any edit. Given, the rows get a revert button for what differs from them. */
  baseTags?: Tags
  /**
   * The edits display: each feature's tags before the edits (one for one feature, else in the order of `features`; no
   * tags for a new feature). An edited field has a dot after its label then (ChangeDot). Absent: no dots.
   */
  before?: readonly Tags[]
  onChange?: (key: string, value: string | undefined) => void
  /** Several tags as one change, one undo step (FieldProps.onChangeTags). Absent: `onChange` per key. */
  onChangeTags?: FieldProps['onChangeTags']
  /** Several features only: each feature's own edits as one undo step (FieldProps.onChangeTagsEach) */
  onChangeTagsEach?: FieldProps['onChangeTagsEach']
  /** Several features only: the features of a hovered value stand out on the map (FieldProps.onHighlight) */
  onHighlight?: FieldProps['onHighlight']
  /** Overrides or adds components per field type */
  components?: Record<string, FieldComponent>
  /** The fields the "Add field" list offers (presets.moreFieldsFor). No list without onChange. */
  moreFields?: Field[]
  /** Finds the wiki documentation for each row's "i". Called only when one is opened. */
  loadReference?: ReferenceLoader
  /**
   * Told when the focus or the pointer moves onto a control of one key, with its value (the draft,
   * while it is typed), and with null when it leaves. Of the focus and the pointer the newer one counts
   * (field-focus.ts). Delegated from the list: a control only needs its row's data attributes (data-focus-key,
   * data-focus-side).
   */
  onFieldFocus?: (focus: FieldFocus | null) => void
  /** Whether the map has something to show for a control; one without is passed over. Absent: every one has. */
  showsFieldFocus?: (focus: FieldFocus) => boolean
  /** The measuring tape of the width fields: their "Measure on the map" button (fields/shared.ts FieldMeasure) */
  measure?: FieldMeasure
  /** The address field's country and the features near the feature (fields/shared.ts AddressContext) */
  address?: AddressContext
  /** Draws the icons of the values of the combo fields (FieldProps.renderIcon). Absent: no icons. */
  renderIcon?: IconRenderer
  /**
   * The preset's own tags (its `tags`). The access field leaves their keys alone (bus=yes of a bus stop is no
   * access row). Absent: none, as for several features.
   */
  presetTags?: Tags
  /**
   * A key whose field is to be shown (a jump from a module's section): its row comes into view, takes the focus and
   * flashes; a field of `moreFields` becomes a row first. `onRevealed` is called when that is done.
   */
  reveal?: { readonly key: string }
  onRevealed?: () => void
}) {
  const {
    tags,
    combined,
    features,
    baseTags,
    onChange,
    onChangeTags,
    onChangeTagsEach,
    onHighlight,
    components,
    loadReference,
    onFieldFocus,
    showsFieldFocus,
    measure,
    address,
    renderIcon,
    presetTags,
  } = props
  // The access field's keys for this feature (accessFieldKeys): its defaults and the access keys that are set,
  // without the preset's own tags and the keys of the other fields
  const accessExcluded = [
    ...Object.keys(presetTags ?? {}),
    ...[...props.fields, ...(props.moreFields ?? [])]
      .filter((field) => field.type !== 'access')
      .flatMap((field) => fieldKeys(field, tags)),
  ]
  const withAccessKeys = (field: Field): Field =>
    field.type === 'access'
      ? {
          ...field,
          keys: accessFieldKeys(field.keys ?? [], {
            tags,
            features,
            baseTags,
            combinedKeys: Object.keys(combined ?? {}),
            excluded: new Set(accessExcluded),
          }),
        }
      : field
  const fields = props.fields.map(withAccessKeys)
  const moreFields = (props.moreFields ?? []).map(withAccessKeys)
  // the ids picked from "Add field", in the order picked: they are rows although they have no value
  const [picked, setPicked] = useState<string[]>([])
  // the keys of the related tags whose editor is open: state of this list, a new feature starts with none
  const [editors, setEditors] = useState<string[]>([])
  const openEditor = (key: string) =>
    setEditors((keys) => (keys.includes(key) ? keys : [...keys, key]))
  const closeEditor = (key: string) => setEditors((keys) => keys.filter((open) => open !== key))
  const containerRef = useRef<HTMLDivElement>(null)
  // the row to focus, set by a pick and taken once the row is rendered
  const focusNext = useRef<string | undefined>(undefined)
  useEffect(() => {
    const target = focusNext.current
    if (target === undefined) return
    focusNext.current = undefined
    const rows = containerRef.current?.querySelectorAll<HTMLElement>('[data-field-id]') ?? []
    const row = [...rows].find((element) => element.dataset.fieldId === target)
    row?.querySelector<HTMLElement>('input, textarea, select')?.focus()
  }, [picked])

  // the focused and the hovered control and what the map was last told. Set in the handlers only.
  const pointers = useRef<FieldPointers>({ focused: null, hovered: null, latest: 'hovered' })
  const shownRef = useRef<FieldFocus | null>(null)
  const report = () => {
    const next = shownFieldFocus(pointers.current, showsFieldFocus ?? (() => true))
    if (sameFocus(shownRef.current, next)) return
    shownRef.current = next
    onFieldFocus?.(next)
  }
  const reportLater = useEffectEvent(report)

  // A write remounts the control that had the focus or was under the pointer, and no blur or
  // leave event tells. After every change of the tags, what is no longer focused or hovered is
  // dropped, so the map does not keep showing it.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const now = pointers.current
    if (now.focused && !container.contains(document.activeElement)) now.focused = null
    if (now.hovered && !container.querySelector('[data-focus-key]:hover')) now.hovered = null
    reportLater()
  }, [tags])

  // The pointer can leave the list without a leave event reaching it: when the control under it
  // was just rebuilt, the event goes to an element that is no longer in the page. So the page
  // itself tells when the pointer is over something outside the list.
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const container = containerRef.current
      if (!pointers.current.hovered || !container) return
      if (event.target instanceof Node && container.contains(event.target)) return
      pointers.current.hovered = null
      reportLater()
    }
    document.addEventListener('pointerover', outside)
    return () => document.removeEventListener('pointerover', outside)
  }, [])

  const registry = { ...defaultFieldComponents, ...components }
  // a sided field's choice that opens a sub field (parking on a side: its orientation) shows that sub field at once
  const shown = [...fields, ...openedSubFields(fields, moreFields, tags, combined, features)]
  const rows = rowFields(shown, pickedFields(picked, [...fields, ...moreFields]))
  const offer = onChange ? addableFields(moreFields, new Set(rows.map((field) => field.id))) : []
  // a tag is related to a row when it is about one of the row's keys and no field of its own has that key
  const ownKeys = [...fields, ...moreFields].flatMap((field) => fieldKeys(field, tags))
  const lines = assignRelatedTags(
    rows.map((field) => ({ id: field.id, keys: relatedBaseKeys(field) })),
    tags,
    ownKeys,
  )
  const relatedOf = (field: Field) => ({
    lines: lines.get(field.id) ?? [],
    offers: onChange ? relatedButtonKeys(relatedBaseKeys(field), field.key, tags) : [],
    open: onChange ? editors : [],
    onOpen: openEditor,
    onClose: closeEditor,
  })

  // a field from the list is shown at once; a `default` is written when its key is empty
  const pick = (field: Field) => {
    setPicked((ids) => addPicked(ids, field.id))
    focusNext.current = field.id
    const value = defaultOnPick(field, tags)
    if (field.key !== undefined && value !== undefined) onChange?.(field.key, value)
  }

  // a field from the search that is a row already: its row comes into view, takes the focus and flashes
  const reveal = (field: Field) => {
    const rows = containerRef.current?.querySelectorAll<HTMLElement>('[data-field-id]') ?? []
    const row = [...rows].find((element) => element.dataset.fieldId === field.id)
    if (row) revealFieldRow(row)
  }

  // the edits display: what changed in a field, with `:both` as its two sides, so each side is named by its own change
  const now = (features ?? [tags]).map(splitBoth)
  const earlier = props.before?.map(splitBoth)
  const changes = earlier && tagChangesOf(earlier, now)
  const changeOf = (field: Field) =>
    changes && fieldChangeOf(field, fieldKeys(field, ...earlier, ...now), changes, now)

  const { reveal: wanted, onRevealed } = props
  const revealWanted = useEffectEvent(() => {
    if (!wanted || !containerRef.current) return
    const holds = (field: Field) => fieldKeys(field, tags).includes(wanted.key)
    const field = rows.find(holds) ?? moreFields.find(holds)
    const row = rowForKey(containerRef.current, wanted.key, field?.id)
    if (!row && field && !picked.includes(field.id)) {
      // not a row yet: it becomes one, and this runs again with it
      setPicked((ids) => addPicked(ids, field.id))
      return
    }
    if (row) revealFieldRow(row)
    onRevealed?.()
  })
  useEffect(() => revealWanted(), [wanted, picked])

  // a field with a left and a right side is one block at its place, its sub fields (parking:both:orientation) as rows
  // under it
  const blocks = groupDirectionalFields(rows)
  // a part of another field (`cycleway:width` of `width`) is a sub row under it, not a row at its own place
  const parts = partsOfFields(rows)
  const isPart = new Set([...parts.values()].flat().map((field) => field.id))

  if (rows.length === 0 && offer.length === 0) return null
  return (
    <div
      ref={containerRef}
      // the space between fields is larger than inside one, so a field's sub rows read as its group
      className="flex flex-col gap-5"
      onFocus={(event) => {
        pointers.current.focused = focusOf(event.target, containerRef.current, tags)
        pointers.current.latest = 'focused'
        report()
      }}
      onBlur={() => {
        pointers.current.focused = null
        report()
      }}
      onInput={(event) => {
        if (pointers.current.focused === null) return
        pointers.current.focused = focusOf(event.target, containerRef.current, tags)
        pointers.current.latest = 'focused'
        report()
      }}
      onPointerOver={(event) => {
        pointers.current.hovered = focusOf(event.target, containerRef.current, tags)
        pointers.current.latest = 'hovered'
        report()
      }}
      onPointerLeave={() => {
        pointers.current.hovered = null
        report()
      }}
    >
      {blocks.map((block) => {
        const sided = sidedRowsOf(block)
        // a group is always sided: this is a field on its own
        const single = block.kind === 'field' ? block.field : block.parent
        return sided ? (
          <div key={sided[0]!.field.id} className="empty:hidden">
            <SidedFieldBlock
              rows={sided}
              tags={tags}
              combined={combined}
              features={features}
              baseTags={baseTags}
              changeOf={changeOf}
              onChange={onChange}
              onChangeTags={onChangeTags}
              loadReference={loadReference}
              related={relatedOf}
            />
          </div>
        ) : isPart.has(single.id) ? null : (
          <div key={single.id} className="flex flex-col gap-3 empty:hidden">
            {[single, ...(parts.get(single.id) ?? [])].map((rowField) => (
              <div
                key={rowField.id}
                data-field-id={rowField.id}
                // the row's own key, for the map; a directional side inside it has its own and is the innermost
                data-focus-key={rowField.key}
                // rounded for the ring that marks a row found from the search
                className="rounded-md empty:hidden"
              >
                <FieldRow
                  field={rowField}
                  tags={tags}
                  combined={combined}
                  features={features}
                  baseTags={baseTags}
                  change={changeOf(rowField)}
                  onChange={onChange}
                  onChangeTags={onChangeTags}
                  onChangeTagsEach={onChangeTagsEach}
                  onHighlight={onHighlight}
                  registry={registry}
                  related={relatedOf(rowField)}
                  loadReference={loadReference}
                  measure={measure}
                  address={address}
                  renderIcon={renderIcon}
                  excludedKeys={rowField.type === 'access' ? accessExcluded : undefined}
                  part={rowField !== single}
                />
              </div>
            ))}
          </div>
        )
      })}
      {onChange && (offer.length > 0 || rows.length > 0) ? (
        <AddField fields={offer} shown={rows} onPick={pick} onReveal={reveal} />
      ) : null}
    </div>
  )
}

/**
 * The control under an event's target, for the map: the innermost element with a key (its row, or
 * a directional side), its id and its value. Null outside the list and for a row without a key.
 */
function focusOf(
  target: EventTarget | null,
  container: HTMLElement | null,
  tags: Tags,
): FieldFocus | null {
  if (!(target instanceof Element) || !container?.contains(target)) return null
  const element = target.closest<HTMLElement>('[data-focus-key]')
  const key = element?.dataset.focusKey
  if (!element || !key) return null
  const row = element.closest<HTMLElement>('[data-field-id]')
  const input = element.querySelector<HTMLInputElement>('input')
  const side = element.dataset.focusSide
  // an option button's own value comes before the control's (a radio has no input, but its row may hold one)
  const option = target.closest<HTMLElement>('[data-focus-value]')
  const optionValue = option && element.contains(option) ? option.dataset.focusValue : undefined
  return {
    fieldId: row?.dataset.fieldId ?? '',
    key,
    value: optionValue ?? (input ? input.value : tags[key]),
    ...(optionValue !== undefined ? { option: true } : {}),
    side: side === 'left' || side === 'right' || side === 'both' ? side : undefined,
  }
}

function sameFocus(a: FieldFocus | null, b: FieldFocus | null) {
  if (a === null || b === null) return a === b
  return (
    a.fieldId === b.fieldId &&
    a.key === b.key &&
    a.side === b.side &&
    a.value === b.value &&
    a.option === b.option
  )
}
