import {
  ArrowsRightLeftIcon,
  ChartBarIcon,
  ChevronDownIcon,
  CodeBracketIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/16/solid'
import { WEEKDAYS, type Weekday } from '@osm-editor-kit/maid-conditional/condition'
import {
  addRange,
  conditionFromEditor,
  editorFromCondition,
  removeRange,
  setRangeEdge,
  toggleDay,
  type EditorState,
} from '@osm-editor-kit/maid-conditional/condition-editor'
/**
 * The speed limit field: every maxspeed key of a way in one place.
 *
 * - The week as bars (per direction when they differ), as TILDA's inspector shows it.
 * - The speed, per direction or for both, with buttons for the usual values.
 * - The rules of `:conditional`: a speed and when it applies, with weekday buttons and times, or as text where the
 *   condition has a form the buttons cannot show. Templates for the usual German signs (school times, nights, wet).
 * - The reason (`maxspeed:reason`) and the kind of limit (`maxspeed:type`; a kind-of-limit value in `source:maxspeed` is read too).
 * - What is wrong or old in the tags, with one button that cleans it up (findings of @osm-editor-kit/maid-maxspeed).
 *
 * Every change writes all keys of the field as one edit (one undo step).
 */
import {
  cleanup,
  findings,
  impliedSpeed,
  readMaxspeed,
  REASON_KEY,
  readTimes,
  otherMaxspeedKeys,
  formatSpeedRules,
  parseSpeedRules,
  SOURCE_KEY,
  speedKey,
  TYPE_KEY,
  typeOf,
  conditionalKey,
  type Direction,
  type Finding,
  type MaxspeedModel,
  type SpeedRule,
  type Tags,
} from '@osm-editor-kit/maid-maxspeed'
import type { FieldComponent, FieldProps, ReferenceLoader } from '@osm-editor-kit/maid-ui'
import {
  FIELD_INFO_BUTTON,
  FIELD_LABEL,
  FIELD_ROW_BUTTON,
  InfoPopover,
  INPUT_CLASS,
  PLAIN_INPUT,
  Tooltip,
  writeEdits,
} from '@osm-editor-kit/maid-ui'
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { chartActions, useChartOpen } from './chart-store.ts'
import { CHIP, ChoiceChips } from './ChoiceChips.tsx'
import {
  RULE_TEMPLATES,
  editsOf,
  REASONS,
  rulesOf,
  setDirectionRules,
  setSplit,
  setSpeed,
  setType,
  suggestedSpeeds,
  SUGGESTED_RULES,
  TYPES,
  type RuleTemplate,
} from './field-logic.ts'
import { m } from './messages.ts'
import { OpeningHoursCheck } from './opening-hours-check.tsx'
import { useSignPhoto } from './SignPhoto.tsx'
import { TimeRangeField } from './TimeRangeField.tsx'
import { dayName, speedLabel, WeekChart } from './WeekChart.tsx'

export const MAXSPEED_FIELD_TYPE = 'maxspeed'

const HINT = 'min-w-0 text-xs text-zinc-500 dark:text-zinc-400'
const LABEL = 'text-xs font-medium text-zinc-700 dark:text-zinc-300'
/** An action without a frame ("+ Uhrzeit"): it does something, it does not pick a value (docs/design/buttons.md) */
const BUTTON =
  'h-8 touch:h-11 shrink-0 rounded-md px-2 text-sm text-zinc-700 hover:bg-zinc-950/5 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-white/10'
/** A square icon button as high as the time field and the options (32 px), the icon in its middle */
const ICON_BUTTON =
  'flex size-8 touch:size-11 shrink-0 items-center justify-center rounded text-zinc-600 hover:bg-zinc-950/5 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100'

/** A text field as high as the time field and the options (32 px) */
const SMALL_INPUT =
  'h-8 touch:h-11 rounded-md border border-zinc-950/15 bg-white px-2 text-sm tabular-nums text-zinc-950 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 focus:outline-none read-only:opacity-70 dark:border-white/15 dark:bg-zinc-950 dark:text-white'

/**
 * A part of the field as a sub row, the way a field's sub fields are shown (parking with its orientation, SidedField):
 * `↳` and the name, the part's buttons and its "i" on the right, the part below. No key on the line: as in every
 * field, the "i" names the key. `hint` goes into the "i".
 */
function SubRow(props: {
  label: string
  tagKey: string
  load: ReferenceLoader | undefined
  hint?: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <div role="group" aria-label={props.label} className="grid min-w-0 gap-1">
      <div className="flex min-w-0 items-center gap-1.5">
        <span aria-hidden="true" className="shrink-0 text-zinc-400 dark:text-zinc-500">
          ↳
        </span>
        <span className={FIELD_LABEL} title={props.label}>
          {props.label}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {props.actions}
          <InfoPopover
            label={props.label}
            reference={{ key: props.tagKey }}
            load={props.load}
            buttonClassName={FIELD_INFO_BUTTON}
            hint={props.hint}
          />
        </span>
      </div>
      {props.children}
    </div>
  )
}

type Write = ((model: MaxspeedModel) => void) | undefined

export const MaxspeedField: FieldComponent = (props: FieldProps) => {
  const { tags } = props
  const model = readMaxspeed(tags)
  const readOnly = props.onChange === undefined && props.onChangeTags === undefined
  const write: Write = readOnly ? undefined : (next) => writeEdits(props, editsOf(tags, next))
  const setTag = readOnly
    ? undefined
    : (key: string, value: string | undefined) => writeEdits(props, [{ key, value }])
  const found = findings(tags)
  const others = otherMaxspeedKeys(tags)
  const implied = impliedSpeed(tags)
  const chartOpen = useChartOpen()
  // a reason without a speed says nothing; an existing one stays visible, so that it can be removed
  const tagged = (['both', 'forward', 'backward'] as const).some(
    (direction) => model[direction].speed !== '' || model[direction].rules.length > 0,
  )
  return (
    <div id={props.id} className="grid min-w-0 gap-3">
      {chartOpen ? <Charts model={model} implied={implied?.speed} /> : null}
      {/* what to check comes first, above the editors: at the end it went unseen (Tobias, 2026-12-08) */}
      {found.length > 0 ? (
        <Findings
          found={found}
          onCleanup={
            readOnly || !found.some((finding) => finding.changes)
              ? undefined
              : () =>
                  writeEdits(
                    props,
                    Object.entries(cleanup(tags)).map(([key, value]) => ({ key, value })),
                  )
          }
        />
      ) : null}
      {props.labelActions
        ? createPortal(
            <>
              <Tooltip label={m.maxspeed_chart_toggle()}>
                <button
                  type="button"
                  aria-label={m.maxspeed_chart_toggle()}
                  aria-pressed={chartOpen}
                  className={`${FIELD_ROW_BUTTON} aria-pressed:text-blue-600 dark:aria-pressed:text-blue-400`}
                  onClick={() => chartActions.toggle()}
                >
                  <ChartBarIcon aria-hidden="true" className="size-4" />
                </button>
              </Tooltip>
              {write ? (
                <Tooltip label={m.maxspeed_per_direction()}>
                  <button
                    type="button"
                    aria-label={m.maxspeed_per_direction()}
                    aria-pressed={model.split}
                    className={`${FIELD_ROW_BUTTON} aria-pressed:text-blue-600 dark:aria-pressed:text-blue-400`}
                    onClick={() => write(setSplit(model, !model.split))}
                  >
                    <ArrowsRightLeftIcon aria-hidden="true" className="size-4" />
                  </button>
                </Tooltip>
              ) : null}
            </>,
            props.labelActions,
          )
        : null}
      {model.split ? (
        <>
          {(['forward', 'backward'] as const).map((direction) => (
            <DirectionEditor
              load={props.loadReference}
              key={direction}
              model={model}
              direction={direction}
              highway={tags.highway}
              implied={model.both.speed === '' ? implied : undefined}
              write={write}
              tags={tags}
              setTag={setTag}
              labelActions={props.labelActions}
            />
          ))}
          {model.both.speed !== '' ? (
            <DirectionEditor
              load={props.loadReference}
              model={model}
              direction="both"
              highway={tags.highway}
              write={write}
              tags={tags}
              setTag={setTag}
              labelActions={props.labelActions}
            />
          ) : null}
        </>
      ) : (
        <DirectionEditor
          load={props.loadReference}
          model={model}
          direction="both"
          highway={tags.highway}
          implied={implied}
          write={write}
          tags={tags}
          setTag={setTag}
          labelActions={props.labelActions}
        />
      )}
      {tagged || model.reason !== '' ? (
        <ReasonEditor model={model} write={write} load={props.loadReference} />
      ) : null}
      <TypeEditor tags={tags} model={model} write={write} load={props.loadReference} />
      {others.length > 0 ? (
        <p className={HINT}>
          {m.maxspeed_other_keys()}{' '}
          {others.map((key) => (
            <code key={key} className="mr-1 font-mono">
              {key}={tags[key]}
            </code>
          ))}
        </p>
      ) : null}
    </div>
  )
}

function Charts({ model, implied }: { model: MaxspeedModel; implied: string | undefined }) {
  if (!model.split) {
    const speed = model.both.speed || (implied ?? '')
    if (speed === '' && model.both.rules.length === 0) return null
    return <WeekChart speed={speed} rules={model.both.rules} />
  }
  return (
    <div className="grid gap-2">
      {(['forward', 'backward'] as const).map((direction) => (
        <WeekChart
          key={direction}
          title={directionTitle(direction)}
          speed={model[direction].speed || model.both.speed || (implied ?? '')}
          rules={[...model.both.rules, ...model[direction].rules]}
        />
      ))}
    </div>
  )
}

function directionTitle(direction: Direction): string {
  if (direction === 'forward') return `→ ${m.maxspeed_forward()}`
  if (direction === 'backward') return `← ${m.maxspeed_backward()}`
  return m.maxspeed_both_directions()
}

function DirectionEditor(props: {
  model: MaxspeedModel
  direction: Direction
  highway: string | undefined
  load: ReferenceLoader | undefined
  /** The speed the kind of limit stands for, shown as the default while no speed is tagged */
  implied?: { speed: string; key: string; type: string }
  write: Write
  /** The feature's tags, for the photo of the sign */
  tags: Tags
  /** Sets or removes one tag (the sign's photo); absent: read-only */
  setTag: ((key: string, value: string | undefined) => void) | undefined
  /** The field's title bar, for the camera while the speed is one for both directions */
  labelActions: HTMLElement | null | undefined
}) {
  const { model, direction, write } = props
  const photo = useSignPhoto({ direction, tags: props.tags, onChange: props.setTag })
  const own = model[direction]
  // the speed: the field's own value when the directions are one; a sub row per direction when they differ
  const speed = (
    <SpeedInput
      value={own.speed}
      suggestions={suggestedSpeeds(props.highway)}
      implied={own.speed === '' ? props.implied : undefined}
      ariaLabel={`${m.maxspeed_speed()} ${speedKey(direction)}`}
      placeholder={direction === 'both' && model.split ? m.maxspeed_both_placeholder() : ''}
      onChange={write ? (next) => write(setSpeed(model, direction, next)) : undefined}
    />
  )
  return (
    <>
      {model.split ? (
        <SubRow
          label={m.maxspeed_speed_of({ direction: directionTitle(direction) })}
          tagKey={speedKey(direction)}
          load={props.load}
          actions={photo.button}
        >
          {speed}
          {photo.line}
        </SubRow>
      ) : (
        <>
          {props.labelActions && photo.button
            ? createPortal(photo.button, props.labelActions)
            : null}
          {speed}
          {photo.line}
        </>
      )}
      {model.split && direction === 'both' ? null : (
        <RulesRow model={model} direction={direction} load={props.load} write={write} />
      )}
    </>
  )
}

/**
 * The rules of a direction (`maxspeed:conditional`) as a sub row. Its title line holds the two ways to edit them, as
 * the tags have the list and the text: the rules with buttons, or the tag's value as text. "+" lists the common rules
 * to start from and an own one; a chosen one is added and edited like any other.
 */
function RulesRow(props: {
  model: MaxspeedModel
  direction: Direction
  load: ReferenceLoader | undefined
  write: Write
}) {
  const { model, direction, write } = props
  const rules = rulesOf(model, direction)
  const [asText, setAsText] = useState(false)
  const [adding, setAdding] = useState(false)
  const label = model.split
    ? m.maxspeed_rules_of({ direction: directionTitle(direction) })
    : m.maxspeed_rules()
  const add = (template: RuleTemplate) => {
    setAdding(false)
    setAsText(false)
    write?.(setDirectionRules(model, direction, [...rules, { ...RULE_TEMPLATES[template] }]))
  }
  const textLabel = asText ? m.maxspeed_as_buttons() : m.maxspeed_as_text()
  return (
    <SubRow
      label={label}
      tagKey={conditionalKey(direction)}
      load={props.load}
      actions={
        <>
          {rules.length > 0 ? (
            <Tooltip label={textLabel}>
              <button
                type="button"
                aria-label={m.maxspeed_as_text()}
                aria-pressed={asText}
                className={`${FIELD_ROW_BUTTON} aria-pressed:text-blue-600 dark:aria-pressed:text-blue-400`}
                onClick={() => setAsText(!asText)}
              >
                <CodeBracketIcon aria-hidden="true" className="size-4" />
              </button>
            </Tooltip>
          ) : null}
          {write ? (
            <Tooltip label={m.maxspeed_rule_add()}>
              <button
                type="button"
                aria-label={m.maxspeed_rule_add()}
                aria-expanded={adding}
                className={`${FIELD_ROW_BUTTON} aria-expanded:text-blue-600 dark:aria-expanded:text-blue-400`}
                onClick={() => setAdding(!adding)}
              >
                <PlusIcon aria-hidden="true" className="size-4" />
              </button>
            </Tooltip>
          ) : null}
        </>
      }
    >
      {adding && write ? (
        <div
          role="group"
          aria-label={m.maxspeed_rule_add()}
          className="flex flex-wrap items-center gap-1"
        >
          <span className={HINT}>{m.maxspeed_suggestions()}</span>
          {SUGGESTED_RULES.map((template) => (
            <button key={template} type="button" className={CHIP} onClick={() => add(template)}>
              {templateLabel(template)}
            </button>
          ))}
          <button type="button" className={CHIP} onClick={() => add('empty')}>
            {m.maxspeed_rule_own()}
          </button>
        </div>
      ) : null}
      {asText ? (
        <RulesText
          rules={rules}
          ariaLabel={conditionalKey(direction)}
          onChange={write ? (next) => write(setDirectionRules(model, direction, next)) : undefined}
        />
      ) : (
        rules.map((rule, index) => (
          <RuleEditor
            // the rule's text is its identity; a changed rule starts its drafts over
            key={`${index} ${rule.speed} @ ${rule.condition}`}
            rule={rule}
            onChange={
              write
                ? (next) =>
                    write(
                      setDirectionRules(
                        model,
                        direction,
                        rules.map((current, position) => (position === index ? next : current)),
                      ),
                    )
                : undefined
            }
            onRemove={
              write
                ? () =>
                    write(
                      setDirectionRules(
                        model,
                        direction,
                        rules.filter((_, position) => position !== index),
                      ),
                    )
                : undefined
            }
          />
        ))
      )}
    </SubRow>
  )
}

/** The rules as the tag's value, one line of text; a condition the checker cannot read is explained below */
function RulesText(props: {
  rules: readonly SpeedRule[]
  ariaLabel: string
  onChange: ((rules: SpeedRule[]) => void) | undefined
}) {
  const text = formatSpeedRules(props.rules)
  const unreadable = props.rules.filter(
    (rule) => rule.condition !== '' && readTimes(rule.condition).kind === 'unreadable',
  )
  return (
    <>
      <DraftText
        key={text}
        value={text}
        ariaLabel={props.ariaLabel}
        placeholder="30 @ (Mo-Fr 07:00-17:00)"
        className="w-full font-mono"
        small
        invalid={unreadable.length > 0}
        onCommit={props.onChange ? (next) => props.onChange?.(parseSpeedRules(next)) : undefined}
      />
      {unreadable.map((rule) => (
        <OpeningHoursCheck key={rule.condition} condition={rule.condition} />
      ))}
    </>
  )
}

function templateLabel(template: (typeof SUGGESTED_RULES)[number]): string {
  switch (template) {
    case 'school':
      return m.maxspeed_template_school()
    case 'day':
      return m.maxspeed_template_day()
    case 'night':
      return m.maxspeed_template_night()
    case 'wet':
      return m.maxspeed_template_wet()
  }
}

/** A speed: the usual speeds of the road class as buttons (with the default of the kind of limit), "Other" for text */
function SpeedInput(props: {
  value: string
  suggestions: readonly string[]
  /** The default of the kind of limit: marked (dashed) while no speed is tagged; choosing it tags it */
  implied?: { speed: string; key: string; type: string }
  ariaLabel: string
  placeholder?: string
  onChange: ((speed: string) => void) | undefined
}) {
  const { implied } = props
  const speeds =
    implied && !props.suggestions.includes(implied.speed)
      ? [...props.suggestions, implied.speed]
      : props.suggestions
  return (
    <ChoiceChips
      value={props.value}
      choices={speeds.map((speed) =>
        implied?.speed === speed
          ? {
              value: speed,
              label: m.maxspeed_default_label({ speed: speedLabel(speed) }),
              title: m.maxspeed_default_title({ key: implied.key, type: implied.type }),
              isDefault: true,
            }
          : { value: speed, label: speedLabel(speed) },
      )}
      ariaLabel={props.ariaLabel}
      placeholder={props.placeholder || m.maxspeed_other_placeholder()}
      textWidth="w-28"
      onChange={props.onChange}
    />
  )
}

/**
 * A rule as a small card in two columns: its speed and the day buttons, the times, a condition as text on the left;
 * the trash of each line on the right, one under the other (Tobias, 2026-12-09)
 */
function RuleEditor(props: {
  rule: SpeedRule
  onChange: ((rule: SpeedRule) => void) | undefined
  onRemove: (() => void) | undefined
}) {
  const { rule, onChange, onRemove } = props
  const editor = editorFromCondition(rule.condition)
  const reading = rule.condition === '' ? undefined : readTimes(rule.condition)
  const speed = (
    <span className="mr-2 flex shrink-0 items-center gap-1">
      <DraftText
        value={rule.speed}
        ariaLabel={m.maxspeed_speed()}
        className="w-12"
        small
        onCommit={onChange ? (next) => onChange({ ...rule, speed: next }) : undefined}
      />
      <span className={`${HINT} whitespace-nowrap`}>km/h</span>
    </span>
  )
  const trash = <TrashButton label={m.maxspeed_remove()} onClick={onRemove} />
  return (
    <div
      className={`${CARD_GRID} rounded border border-zinc-950/5 bg-zinc-950/[0.02] p-1.5 dark:border-white/5 dark:bg-white/[0.03]`}
    >
      {editor === undefined ? (
        <>
          <div className="flex min-w-0 items-center gap-1.5">
            {speed}
            <DraftText
              value={rule.condition}
              ariaLabel={m.maxspeed_condition()}
              placeholder="Mo-Fr 07:00-17:00"
              className="min-w-0 flex-1 font-mono"
              small
              invalid={reading?.kind === 'unreadable'}
              onCommit={onChange ? (condition) => onChange({ ...rule, condition }) : undefined}
            />
          </div>
          {trash}
          {rule.condition !== '' ? (
            <p className={`${HINT} col-span-2`}>{m.maxspeed_not_structured()}</p>
          ) : null}
          {reading?.kind === 'unreadable' ? (
            <div className="col-span-2">
              <OpeningHoursCheck condition={rule.condition} />
            </div>
          ) : null}
        </>
      ) : (
        <ConditionButtons
          lead={speed}
          trailing={trash}
          state={editor}
          onChange={
            onChange
              ? (state) => onChange({ ...rule, condition: conditionFromEditor(state) })
              : undefined
          }
        />
      )}
    </div>
  )
}

/** The rule card's columns: the lines on the left, their trash buttons on the right */
const CARD_GRID = 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-1 gap-y-1.5'

function TrashButton(props: { label: string; onClick: (() => void) | undefined }) {
  return (
    <button
      type="button"
      className={ICON_BUTTON}
      aria-label={props.label}
      title={props.label}
      disabled={!props.onClick}
      onClick={props.onClick}
    >
      <TrashIcon aria-hidden="true" className="size-4" />
    </button>
  )
}

/** The lines of a rule in the card's two columns (a fragment: the card is the grid) */
function ConditionButtons(props: {
  /** Shown before the day buttons, on their line (the rule's speed) */
  lead?: ReactNode
  /** On the right of the day buttons' line (the rule's trash) */
  trailing?: ReactNode
  state: EditorState
  onChange: ((state: EditorState) => void) | undefined
}) {
  const { state, onChange } = props
  const addTime = (
    <button
      type="button"
      className={BUTTON}
      disabled={!onChange}
      onClick={() => onChange?.(addRange(state))}
    >
      {m.maxspeed_add_time()}
    </button>
  )
  return (
    <>
      <div
        role="group"
        aria-label={m.maxspeed_days()}
        className="flex min-w-0 flex-wrap items-center gap-1"
      >
        {props.lead}
        {WEEKDAYS.map((day: Weekday) => (
          <button
            key={day}
            type="button"
            className={CHIP}
            aria-pressed={state.days.includes(day)}
            disabled={!onChange}
            onClick={() => onChange?.(toggleDay(state, day))}
          >
            {dayName(day)}
          </button>
        ))}
        {state.days.length === 0 ? <span className={HINT}>{m.maxspeed_every_day()}</span> : null}
      </div>
      {props.trailing ?? <span />}
      {state.ranges.map((range, index) => (
        <div key={`${index} ${range.from} ${range.to}`} className="contents">
          <div className="min-w-0">
            <TimeRangeField
              from={range.from}
              to={range.to}
              onChange={
                onChange
                  ? (from, to) =>
                      onChange(
                        setRangeEdge(setRangeEdge(state, index, 'from', from), index, 'to', to),
                      )
                  : undefined
              }
              // "+ time" right of the last time, where the next one goes
              trailing={index === state.ranges.length - 1 ? addTime : undefined}
            />
          </div>
          <TrashButton
            label={m.maxspeed_remove()}
            onClick={onChange ? () => onChange(removeRange(state, index)) : undefined}
          />
        </div>
      ))}
      {state.ranges.length === 0 ? (
        <div className="col-span-2 flex items-center gap-1">
          <span className={HINT}>{m.maxspeed_all_day()}</span>
          {addTime}
        </div>
      ) : null}
    </>
  )
}

function ReasonEditor({
  model,
  write,
  load,
}: {
  model: MaxspeedModel
  write: Write
  load: ReferenceLoader | undefined
}) {
  return (
    <SubRow label={m.maxspeed_reason()} tagKey={REASON_KEY} load={load}>
      <ChoiceChips
        value={model.reason}
        choices={REASONS.map((reason) => ({ value: reason, label: reason }))}
        ariaLabel={m.maxspeed_reason()}
        placeholder={m.maxspeed_reason_placeholder()}
        textWidth="w-40"
        onChange={write ? (reason) => write({ ...model, reason }) : undefined}
      />
    </SubRow>
  )
}

/**
 * The kind of limit. Read from `maxspeed:type`, else from `source:maxspeed` when that names a kind of limit; written to
 * `maxspeed:type` (Tobias, 2026-12-08), see `setType`.
 */
function TypeEditor({
  tags,
  model,
  write,
  load,
}: {
  tags: Tags
  model: MaxspeedModel
  write: Write
  load: ReferenceLoader | undefined
}) {
  const read = typeOf(tags)
  const value = read.value
  const known = (TYPES as readonly string[]).includes(value)
  const info =
    read.key === SOURCE_KEY
      ? m.maxspeed_type_from_source({ value: model.source })
      : read.key === TYPE_KEY && model.source !== '' && model.source !== value
        ? m.maxspeed_type_and_source({ source: model.source })
        : undefined
  return (
    <SubRow label={m.maxspeed_type()} tagKey={TYPE_KEY} load={load} hint={info}>
      <div className="relative min-w-0">
        <select
          aria-label={m.maxspeed_type()}
          className={`${INPUT_CLASS} appearance-none pr-8`}
          value={value}
          disabled={!write}
          onChange={(event) => write?.(setType(model, event.target.value))}
        >
          <option value="">{'–'}</option>
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {`${typeLabel(type)} (${type})`}
            </option>
          ))}
          {!known && value !== '' ? <option value={value}>{value}</option> : null}
        </select>
        <ChevronDownIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-zinc-500 dark:text-zinc-400"
        />
      </div>
    </SubRow>
  )
}

function typeLabel(type: (typeof TYPES)[number]): string {
  switch (type) {
    case 'sign':
      return m.maxspeed_type_sign()
    case 'DE:urban':
      return m.maxspeed_type_urban()
    case 'DE:rural':
      return m.maxspeed_type_rural()
    case 'DE:zone30':
      return m.maxspeed_type_zone30()
    case 'DE:zone20':
      return m.maxspeed_type_zone20()
    case 'DE:zone10':
      return m.maxspeed_type_zone10()
    case 'DE:bicycle_zone':
      return m.maxspeed_type_bicycle_zone()
    case 'DE:bicycle_road':
      return m.maxspeed_type_bicycle_road()
    case 'DE:living_street':
      return m.maxspeed_type_living_street()
    case 'DE:motorway':
      return m.maxspeed_type_motorway()
  }
}

function Findings(props: { found: readonly Finding[]; onCleanup: (() => void) | undefined }) {
  return (
    <section className="grid min-w-0 gap-1 rounded-md border border-amber-500/40 bg-amber-50 p-2 dark:bg-amber-950/30">
      <div className="flex items-center justify-between gap-2">
        <span className={LABEL}>{m.maxspeed_findings()}</span>
        {props.onCleanup ? (
          <button
            type="button"
            className="h-8 shrink-0 rounded-md bg-blue-600 px-2.5 text-sm font-medium text-white hover:bg-blue-700 touch:h-11"
            onClick={props.onCleanup}
          >
            {m.maxspeed_cleanup()}
          </button>
        ) : null}
      </div>
      <ul className="grid gap-1">
        {props.found.map((finding, index) => (
          <li
            key={`${finding.id} ${finding.key} ${index}`}
            className="text-xs break-words text-zinc-800 dark:text-zinc-200"
          >
            {finding.changes ? '✓ ' : '• '}
            {findingText(finding)}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function findingText(finding: Finding): string {
  const values = { key: finding.key, from: finding.from ?? '', to: finding.to ?? '' }
  switch (finding.id) {
    case 'speedSpelling':
      return m.maxspeed_finding_speed_spelling(values)
    case 'conditionalSpelling':
      return m.maxspeed_finding_conditional_spelling(values)
    case 'conditionalKeyOrder':
      return m.maxspeed_finding_key_order(values)
    case 'countryValueInMaxspeed':
      return m.maxspeed_finding_country_value(values)
    case 'typeSpelling':
      return m.maxspeed_finding_type_spelling(values)
    case 'reasonIsType':
      return m.maxspeed_finding_reason_is_type(values)
    case 'reasonLanguageKey':
      return m.maxspeed_finding_reason_language_key(values)
    case 'sameBothDirections':
      return m.maxspeed_finding_same_both(values)
    case 'sameConditionalBothDirections':
      return m.maxspeed_finding_same_conditional_both(values)
    case 'deprecatedKey':
      return m.maxspeed_finding_deprecated_key(values)
    case 'deprecatedValue':
      return m.maxspeed_finding_deprecated_value(values)
    case 'unreadableCondition':
      return m.maxspeed_finding_unreadable(values)
    case 'conditionalWithoutSpeed':
      return m.maxspeed_finding_without_speed(values)
    case 'ruleRepeatsSpeed':
      return m.maxspeed_finding_repeats_speed(values)
    case 'unknownSpeed':
      return m.maxspeed_finding_unknown_speed(values)
  }
}

/** A time of the day: written on blur, and only a whole time */
/** A text input that writes on blur (Enter too) when the text changed. Absent `onCommit`: read-only. */
function DraftText(props: {
  value: string
  ariaLabel: string
  placeholder?: string
  className: string
  invalid?: boolean
  autoFocus?: boolean
  /** As high as the day buttons and the time field (32 px), for the rule cards */
  small?: boolean
  onCommit: ((text: string) => void) | undefined
}) {
  const { value, ariaLabel, placeholder, className, invalid, onCommit } = props
  const [text, setText] = useState(value)
  return (
    <input
      {...PLAIN_INPUT}
      type="text"
      aria-label={ariaLabel}
      aria-invalid={invalid ? true : undefined}
      placeholder={placeholder}
      // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened by a click on "Other", the person wants to type
      autoFocus={props.autoFocus}
      className={`${props.small ? SMALL_INPUT : INPUT_CLASS} ${className} ${invalid ? 'border-red-500 dark:border-red-400' : ''}`}
      value={text}
      readOnly={!onCommit}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        if (text !== value) onCommit?.(text.trim())
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
    />
  )
}
