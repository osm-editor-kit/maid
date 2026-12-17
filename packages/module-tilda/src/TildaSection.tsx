// The inspector section "TILDA bike infrastructure" of a highway: how TILDA classifies the way and each side, the open
// question that makes an incomplete category exact, "Change to" with the tags to reach a chosen category, the
// checklist of the attributes the Radnetz dataset needs, reminders, and "Verified". The UX of the TILDA box of the iD
// Radnetz Berlin fork; the logic is in cards.ts and the @tilda-geo packages.
import { Cog6ToothIcon, PencilIcon } from '@heroicons/react/16/solid'
import type { Editor } from '@osm-editor-kit/maid-core'
import { getLocale } from '@osm-editor-kit/maid-i18n'
import { actionChangeTags, type OsmEntity } from '@osm-editor-kit/maid-model'
import {
  DirectionIcon,
  DisclosureChevron,
  type DirectionIconShape,
  FIELD_OPTION,
  FIELD_OPTION_GROUP,
  FIELD_ROW_BUTTON,
  INPUT_CLASS,
  notify,
  TagDiff,
  type InspectorSectionProps,
  useBearing,
} from '@osm-editor-kit/maid-ui'
import { loadSvgUrl, SignImage } from '@osm-editor-kit/osm-traffic-sign-field'
import { isIncompleteCategoryId, type CategoryGap } from '@tilda-geo/bicycle-infrastructure'
import {
  ATTRIBUTE_STATE_TEXTS,
  MAPPING_OPTION_LABELS,
  MAPPING_TARGET_GROUP_LABELS,
  applyCategoryPlan,
  attributeFeedsText,
  attributeLabel,
  attributeNote,
  groupMappingKinds,
  lifecycleForSide,
  mappingChoiceForCategory,
  mappingChoiceLabel,
  mappingKindLabel,
  mappingOptionRows,
  normalizeMappingChoice,
  optionMeaningText,
  reminderText,
  renderPlanConflict,
  renderPlanReason,
  type MappingChoice,
  type OptionMeaningText,
  type RequiredAttribute,
  type RequirementsProfile,
  type ResultSide,
} from '@tilda-geo/bicycle-infrastructure-tagging'
import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  attributeDone,
  attributeRank,
  attributeSeverity,
  attributeUpdate,
  bothSidesKey,
  buildCards,
  confirmed,
  gapUpdate,
  mergeSides,
  onewayToMove,
  openChoices,
  openCount,
  reminderCheck,
  toTagChange,
  TRAFFIC_MODE_FOOT_CHECK,
  VERIFIED,
  type CheckOf,
  type SideCard,
  type Tags,
  type TagsUpdate,
  type TildaCheck,
  valueForTwin,
} from './cards.ts'
import { checkIn, tildaChecksActions, useTildaChecks } from './checks-store.ts'
import { footwayNextTo } from './footway.ts'
import { m } from './messages.ts'
import { profileActions, useShownProfileId } from './profile-store.ts'
import { gapQuestions, type GapQuestion } from './questions.ts'
import { lineRelationOf } from './side-road.ts'
import {
  answerSignPart,
  answerText,
  categoryName,
  shortCategoryName,
  normalizeWidthInput,
  packageLanguage,
  planTextOptions,
  profileHint,
  profileName,
  questionText,
  requiredHeader,
  tildaValueLabel,
} from './texts.ts'

/** Values as buttons up to this many; more go into a free input with suggestions */
const MAX_BUTTONS = 6
/** Mixed traffic checklist: a missing tag that gets a one-click answer (no cycleway on either side) */
const MIXED_TRAFFIC_QUICK_VALUES: Readonly<Record<string, string>> = { 'cycleway:both': 'no' }

const STATE_ICON: Record<RequiredAttribute['state'], string> = {
  ok: '✓',
  inherited: '✓',
  guess: '?',
  assumed: 'i',
  ignored: '✗',
  missing: '!',
}

// the buttons follow docs/design/buttons.md
/** The card's ✎ in its title line: blue while the "Change to" box is open */
const EDIT_BUTTON = `${FIELD_ROW_BUTTON} aria-pressed:bg-zinc-950/5 aria-pressed:text-blue-600 dark:aria-pressed:bg-white/10 dark:aria-pressed:text-blue-400`
const PRIMARY =
  'inline-flex h-8 touch:h-11 items-center rounded-md bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50'
/** "✓ Checked", "Verified", "No footway": an answer that is on or off */
const CHECK = `${FIELD_OPTION} gap-1`
const QUESTION =
  'flex flex-col gap-1.5 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm dark:border-amber-700 dark:bg-amber-950/40'
const MUTED = 'text-xs text-zinc-600 dark:text-zinc-400'
const STATE_TONE: Record<string, string> = {
  required: 'text-orange-600 dark:text-orange-400',
  optional: 'text-yellow-600 dark:text-yellow-400',
  done: 'text-emerald-600 dark:text-emerald-400',
  info: 'text-blue-600 dark:text-blue-400',
}

export type TildaSectionProps = InspectorSectionProps & {
  /** The profiles of the switch, the app's default first */
  profiles: readonly RequirementsProfile[]
  defaultProfile: RequirementsProfile
}

/** A side can have two cards (a lane and a sidewalk bicycles may use): the prefix keeps them apart */
const cardKey = (card: SideCard) => `${card.twin ? 'both' : card.side}:${card.result._prefix ?? ''}`

/** The section; keyed by the way, so a newly selected way starts with nothing chosen */
export function TildaSection(props: TildaSectionProps) {
  return <TildaBox key={props.entity.id} {...props} />
}

/**
 * The screen direction of the selected way, along its first segment, in degrees clockwise from east, with the map's
 * turn taken off: the oneway choices show the line's drawing direction with it, so the person checks it before saying
 * "with the line" (Tobias, 2026-11-26). The first segment, not the first-to-last chord, which misleads on a U-shaped or
 * closed way. Undefined for a feature that is not a way.
 */
const LineAngle = createContext<number | undefined>(undefined)

function lineAngleOf(entity: OsmEntity | undefined, graph: Editor['history']['staging']['graph']) {
  if (!entity || entity.type !== 'way') return undefined
  const nodes = (entity as OsmEntity & { nodes: readonly string[] }).nodes
  const first = graph.hasEntity(nodes[0] ?? '')
  const last = graph.hasEntity(nodes[1] ?? '')
  const a = first && 'loc' in first ? (first.loc as [number, number]) : undefined
  const b = last && 'loc' in last ? (last.loc as [number, number]) : undefined
  if (!a || !b || (a[0] === b[0] && a[1] === b[1])) return undefined
  // east-west distances shrink with the latitude; the screen's y runs down, so north is -90°
  const dx = (b[0] - a[0]) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)
  const dy = b[1] - a[1]
  return (Math.atan2(-dy, dx) * 180) / Math.PI
}

/** A geographic angle (north up) as it is on a map turned by `bearing` degrees */
function screenAngle(angle: number | undefined, bearing: number) {
  return angle === undefined ? undefined : angle - bearing
}

/** The marker of a oneway value, by what the tag value means for the line: `yes` with it, `-1` against it, `no` both */
const ONEWAY_SHAPE: Record<string, DirectionIconShape | undefined> = {
  yes: 'with',
  '-1': 'against',
  no: 'both',
}

function stateText(id: string) {
  return ATTRIBUTE_STATE_TEXTS[packageLanguage()][id] ?? id
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(getLocale())
}

/** The category with its state when it is not built (`im Bau`, `temporär`) */
function categoryWithLifecycle(tags: Tags, card: SideCard) {
  const lifecycle = lifecycleForSide({ ...tags }, card.side, card.result.category)
  const labels: Record<string, string> = MAPPING_OPTION_LABELS[packageLanguage()]
  const state = lifecycle ? labels[lifecycle] : undefined
  const name = categoryName(card.result.category)
  return state ? `${name}, ${state}` : name
}

function sideTitle(card: SideCard) {
  if (card.twin) return m.tilda_side_both()
  if (card.side === 'left') return m.tilda_side_left()
  if (card.side === 'right') return m.tilda_side_right()
  return m.tilda_side_self()
}

/** Keys whose value differs from the downloaded data */
function editedKeys(editor: Editor, id: string, tags: Tags) {
  const base = editor.history.base.graph.hasEntity(id)
  const baseTags: Tags = base?.tags ?? {}
  return new Set(Object.keys(tags).filter((key) => tags[key] !== baseTags[key]))
}

function TildaBox({
  entity,
  editor,
  readOnly,
  onFieldFocus,
  revealField,
  fieldKeys,
  profiles,
  defaultProfile,
}: TildaSectionProps) {
  const wayId = entity.id
  const tags = entity.tags
  const [choices, setChoices] = useState<ReadonlyMap<ResultSide, MappingChoice>>(new Map())
  const [editing, setEditing] = useState<ReadonlySet<ResultSide>>(new Set())
  const [selfExpanded, setSelfExpanded] = useState<boolean | undefined>(undefined)
  const [showIntro, setShowIntro] = useState(false)
  const [showProfiles, setShowProfiles] = useState(false)
  // the profile the URL sync shows (profile-sync.ts); the default until it ran
  const shownProfileId = useShownProfileId()
  const profile = profiles.find((each) => each.id === shownProfileId) ?? defaultProfile
  const [showDone, setShowDone] = useState<ReadonlySet<string>>(new Set())

  const checks = useTildaChecks()
  // the map's turn: the line-direction arrows point as on the screen
  const bearing = useBearing()
  const checkOf: CheckOf = (check) => checkIn(checks, wayId, check)
  const graph = editor.history.staging.graph
  const current: OsmEntity | undefined = graph.hasEntity(wayId)
  const version = current?.version === undefined ? undefined : String(current.version)
  // a new way has no OSM id yet: a check would not find it again after the upload
  const isNew = wayId.startsWith('w-')
  const locked = readOnly?.(wayId) ?? entity.readOnly
  const checkDisabled = isNew ? m.tilda_disabled_new_way() : undefined

  // the footway next to a cycleway: walks the loaded ways, so only when the data or the tags change
  // the staging graph changes in place: its version says when the data changed
  const graphVersion = graph.v
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- graphVersion stands for the graph's content
  const footway = useMemo(() => footwayNextTo(graph, wayId), [graph, graphVersion, wayId])
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- graphVersion stands for the graph's content
  const lineRelation = useMemo(() => lineRelationOf(graph, wayId), [graph, graphVersion, wayId])

  // choices that the tags reach now are done: the card shows the new category
  const open = openChoices(tags, choices)
  const list = buildCards(tags, {
    profile,
    choices: open,
    edited: editedKeys(editor, wayId, tags),
    ...(lineRelation ? { lineRelation } : {}),
    ...(footway
      ? {
          footway: {
            side: footway.side,
            answered: checkOf(TRAFFIC_MODE_FOOT_CHECK) !== undefined,
          },
        }
      : {}),
  })
  const cards = mergeSides(list, checkOf, (card) => categoryWithLifecycle(tags, card), editing)

  /** One undo step for the way; refused on a read-only way */
  const change = (update: TagsUpdate) => {
    if (locked) {
      notify.failed(m.tilda_read_only())
      return
    }
    const latest = editor.history.staging.graph.hasEntity(wayId)
    if (!latest) return
    const { set, remove } = toTagChange(update)
    const next: Record<string, string> = { ...latest.tags, ...set }
    for (const key of remove) delete next[key]
    editor.history.perform(actionChangeTags(wayId, next))
    editor.history.commit({ annotation: m.tilda_annotation(), selectedIDs: [wayId] })
  }

  const toggleCheck = (check: string, answer: string) =>
    tildaChecksActions.toggle(wayId, check, answer, version)

  const showSide = (card: SideCard | undefined) => {
    if (!onFieldFocus) return
    if (card && !card.twin && (card.side === 'left' || card.side === 'right'))
      onFieldFocus({
        fieldId: 'tilda',
        key: `cycleway:${card.side}`,
        value: undefined,
        side: card.side,
      })
    else onFieldFocus(null)
  }
  // a card that goes away under the pointer gets no leave event: its side on the map ends when the cards change
  const endSide = useEffectEvent(() => onFieldFocus?.(null))
  const cardKeys = cards.map(cardKey).join()
  useEffect(() => () => endSide(), [cardKeys])

  const setChoice = (side: ResultSide, next: MappingChoice | undefined) => {
    const copy = new Map(choices)
    if (next) copy.set(side, normalizeMappingChoice(next, side))
    else copy.delete(side)
    setChoices(copy)
  }

  const toggleEditing = (card: SideCard) => {
    const copy = new Set(editing)
    if (copy.has(card.side) || card.choice) {
      copy.delete(card.side)
      setChoice(card.side, undefined)
    } else {
      copy.add(card.side)
      if (card.collapsible) setSelfExpanded(true)
    }
    setEditing(copy)
  }

  const toggleDone = (listId: string) => {
    const copy = new Set(showDone)
    if (copy.has(listId)) copy.delete(listId)
    else copy.add(listId)
    setShowDone(copy)
  }

  const verified = checkOf(VERIFIED)
  const changedSince =
    verified?.wayVersion !== undefined && version !== undefined && verified.wayVersion !== version

  return (
    <LineAngle value={screenAngle(lineAngleOf(current, graph), bearing)}>
      <div className="flex flex-col gap-2 text-sm" data-testid="tilda-section">
        <div className="flex justify-between gap-2">
          <button
            type="button"
            className="flex cursor-pointer items-center gap-1 text-xs text-blue-700 hover:underline dark:text-blue-400"
            aria-expanded={showProfiles}
            data-tilda-profile={profile.id}
            onClick={() => setShowProfiles(!showProfiles)}
          >
            <Cog6ToothIcon aria-hidden="true" className="size-3.5" />
            {m.tilda_profile_button({ name: profileName(profile.id) })}
          </button>
          <button
            type="button"
            className="flex cursor-pointer items-center gap-1 text-xs text-blue-700 hover:underline dark:text-blue-400"
            aria-expanded={showIntro}
            onClick={() => setShowIntro(!showIntro)}
          >
            {m.tilda_info()}
            <DisclosureChevron
              open={showIntro}
              className="size-3.5 text-current dark:text-current"
            />
          </button>
        </div>
        {showProfiles && (
          <ProfileSwitch
            profiles={profiles}
            chosen={profile.id}
            onChoose={(id) => profileActions.choose(id)}
          />
        )}
        {showIntro && (
          <div className="rounded-md bg-blue-50 p-2 text-xs dark:bg-blue-950/40">
            <p>{m.tilda_intro()}</p>
            <p className="mt-1">{m.tilda_checks_local()}</p>
          </div>
        )}
        {cards.map((card) => {
          const collapsed = card.collapsible && !(selfExpanded ?? !!card.choice)
          const count = openCount(card, checkOf)
          const isEditing = editing.has(card.side) || !!card.choice
          return (
            <div
              key={cardKey(card)}
              data-tilda-card={card.twin ? 'both' : card.side}
              className="rounded-lg border border-zinc-950/10 dark:border-white/15"
              onPointerEnter={() => showSide(card)}
              onPointerLeave={() => showSide(undefined)}
            >
              <CardHeader
                card={card}
                tags={tags}
                collapsed={collapsed}
                count={count}
                isEditing={isEditing}
                onToggleCollapsed={() => card.collapsible && setSelfExpanded(collapsed)}
                onEdit={() => toggleEditing(card)}
              />
              {!collapsed && (
                <div className="flex flex-col gap-2 p-2">
                  {card.footway && (
                    <FootwayQuestion
                      card={card}
                      stored={checkOf(TRAFFIC_MODE_FOOT_CHECK)}
                      disabled={checkDisabled}
                      onAnswer={(side) => change({ [`traffic_mode:${side}`]: 'foot' })}
                      onNo={() => toggleCheck(TRAFFIC_MODE_FOOT_CHECK, 'no')}
                    />
                  )}
                  <GapQuestions
                    card={card}
                    tags={tags}
                    onAnswer={(gap, value) => change(gapUpdate(gap, card, value))}
                  />
                  {isEditing && (
                    <ChangeTo
                      card={card}
                      tags={tags}
                      onChoice={(next) => setChoice(card.side, next)}
                      onApply={change}
                    />
                  )}
                  <Checklist
                    attributes={card.attributes}
                    card={card}
                    tags={tags}
                    checkOf={checkOf}
                    header={
                      card.target && card.target !== card.result.category
                        ? requiredHeader(profile.id, categoryName(card.target))
                        : requiredHeader(profile.id)
                    }
                    showDone={showDone.has(`${card.side}-attributes`)}
                    onToggleDone={() => toggleDone(`${card.side}-attributes`)}
                    checkDisabled={checkDisabled}
                    onChange={change}
                    onCheck={toggleCheck}
                    revealField={revealField}
                    fieldKeys={fieldKeys}
                  />
                  <Checklist
                    attributes={card.roadAttributes}
                    card={card}
                    tags={tags}
                    checkOf={checkOf}
                    quickValues={MIXED_TRAFFIC_QUICK_VALUES}
                    showDone={showDone.has(`${card.side}-road`)}
                    onToggleDone={() => toggleDone(`${card.side}-road`)}
                    checkDisabled={checkDisabled}
                    onChange={change}
                    onCheck={toggleCheck}
                    revealField={revealField}
                    fieldKeys={fieldKeys}
                  />
                  {card.reminders.map((id) => (
                    <Reminder
                      key={id}
                      id={id}
                      stored={checkOf(reminderCheck(id))}
                      disabled={checkDisabled}
                      onCheck={() => toggleCheck(reminderCheck(id), '')}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={CHECK}
            aria-pressed={!!verified}
            disabled={checkDisabled !== undefined}
            title={
              checkDisabled ?? (verified ? m.tilda_unverify_tooltip() : m.tilda_verify_tooltip())
            }
            onClick={() => toggleCheck(VERIFIED, '')}
          >
            ✓ {m.tilda_verify()}
          </button>
          <span className={MUTED}>
            {verified
              ? m.tilda_verified_on({ date: formatDate(verified.at) }) +
                (changedSince ? ` (${m.tilda_changed_since()})` : '')
              : m.tilda_not_verified()}
          </span>
        </div>
      </div>
    </LineAngle>
  )
}

function CardHeader({
  card,
  tags,
  collapsed,
  count,
  isEditing,
  onToggleCollapsed,
  onEdit,
}: {
  card: SideCard
  tags: Tags
  collapsed: boolean
  count: number
  isEditing: boolean
  onToggleCollapsed: () => void
  onEdit: () => void
}) {
  const category = card.result.category
  const choiceLabel = card.choice ? mappingChoiceLabel(card.choice, packageLanguage()) : undefined
  const tone =
    category === 'needsClarification' || isIncompleteCategoryId(category)
      ? 'text-amber-700 dark:text-amber-400'
      : card.result._infrastructureExists
        ? 'text-zinc-950 dark:text-white'
        : 'text-zinc-500 dark:text-zinc-400'
  return (
    <div className="flex flex-col gap-0.5 rounded-t-lg bg-zinc-50 px-2 py-1.5 dark:bg-zinc-800/60">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex items-center gap-1 text-xs font-semibold tracking-wide text-zinc-600 uppercase enabled:cursor-pointer disabled:cursor-default dark:text-zinc-400"
          disabled={!card.collapsible}
          aria-expanded={card.collapsible ? !collapsed : undefined}
          onClick={onToggleCollapsed}
        >
          {sideTitle(card)}
          {card.collapsible ? <DisclosureChevron open={!collapsed} className="size-3.5" /> : null}
        </button>
        {collapsed && <span className={MUTED}>{m.tilda_collapsed_hint()}</span>}
        <span className="ml-auto" />
        <span
          className={`text-xs font-medium ${count ? STATE_TONE.required : STATE_TONE.done}`}
          title={count ? undefined : m.tilda_nothing_open()}
          data-tilda-open={count}
        >
          {count ? m.tilda_open_count({ n: count }) : '✓'}
        </span>
        <button
          type="button"
          className={EDIT_BUTTON}
          aria-pressed={isEditing}
          title={m.tilda_edit()}
          aria-label={m.tilda_edit()}
          onClick={onEdit}
        >
          <PencilIcon aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-1">
        <span
          className={`font-medium ${tone}`}
          title={
            category
              ? `${categoryName(category)}\n${m.tilda_category_id({ id: category })}`
              : undefined
          }
        >
          {category ? categoryWithLifecycle(tags, card) : m.tilda_mixed_traffic()}
        </span>
        {choiceLabel && (
          <span className="text-blue-700 dark:text-blue-400" title={choiceLabel}>
            → {choiceLabel}
          </span>
        )}
      </div>
    </div>
  )
}

/** The open question about the footway next to the cycleway: it makes the category, so it sits first */
function FootwayQuestion({
  card,
  stored,
  disabled,
  onAnswer,
  onNo,
}: {
  card: SideCard
  stored: TildaCheck | undefined
  disabled: string | undefined
  onAnswer: (side: 'left' | 'right') => void
  onNo: () => void
}) {
  const question = card.footway
  if (!question) return null
  const noButton = (
    <button
      type="button"
      className={CHECK}
      aria-pressed={!!stored}
      disabled={disabled !== undefined}
      title={disabled ?? (stored ? m.tilda_uncheck_tooltip() : m.tilda_foot_no_tooltip())}
      onClick={onNo}
    >
      {m.tilda_foot_no()}
    </button>
  )
  if (question.answered && stored)
    return (
      <div className={`flex flex-wrap items-center gap-2 ${MUTED}`}>
        {noButton}
        <span>{m.tilda_checked_on({ date: formatDate(stored.at) })}</span>
      </div>
    )
  const sideText =
    question.side === 'left'
      ? m.tilda_foot_side_left()
      : question.side === 'right'
        ? m.tilda_foot_side_right()
        : m.tilda_foot_side_unknown()
  const sides: ('left' | 'right')[] =
    question.side === 'left' ? ['left', 'right'] : ['right', 'left']
  return (
    <div className={QUESTION} data-tilda-question="footway">
      <div className="font-medium">{m.tilda_foot_title()}</div>
      <div className="text-xs">{m.tilda_foot_text({ side: sideText })}</div>
      <div className={FIELD_OPTION_GROUP}>
        {sides.map((side) => (
          <button
            key={side}
            type="button"
            className={FIELD_OPTION}
            title={
              side === 'left'
                ? `traffic_mode:left=foot\n${m.tilda_foot_left_hint()}`
                : 'traffic_mode:right=foot'
            }
            onClick={() => onAnswer(side)}
          >
            <span className="truncate">
              {side === 'left' ? m.tilda_foot_left() : m.tilda_foot_right()}
            </span>
          </button>
        ))}
        {noButton}
      </div>
      {question.side === 'left' && <div className={MUTED}>{m.tilda_foot_left_hint()}</div>}
    </div>
  )
}

/**
 * The open question that makes an incomplete category exact. The tags that would settle it are grouped per key into
 * questions in plain words; the answers are buttons named by the category they lead to, as in the TILDA box of the
 * Radnetz editor, where this is in use. Below them, small, what each answer means and the tag it sets. Several
 * questions are alternatives: one answer is enough.
 */
function GapQuestions({
  card,
  tags,
  onAnswer,
}: {
  card: SideCard
  tags: Tags
  onAnswer: (gap: CategoryGap, value: string) => void
}) {
  if (card.gaps.length === 0) return null
  const questions = gapQuestions(tags, card)
  const many = questions.length > 1
  return (
    <div className={QUESTION} data-tilda-question="gap">
      {many && (
        <div>
          <div className="font-medium">{m.tilda_q_title_many()}</div>
          <div className={MUTED}>{m.tilda_q_title_many_hint()}</div>
        </div>
      )}
      {questions.length === 0 && <div className="text-xs">{m.tilda_q_none()}</div>}
      {questions.map((question) => {
        const labels = answerLabels(question)
        return (
          <div
            key={question.key}
            className="flex flex-col gap-1"
            data-tilda-gap-key={question.key}
            role="group"
            aria-label={questionText(question.key)}
          >
            <div className={many ? 'text-xs font-medium' : 'font-medium'}>
              {questionText(question.key)}
            </div>
            <div className={FIELD_OPTION_GROUP}>
              {question.answers.map((answer, i) => {
                const sign = answerSignPart(question.key, answer.value)
                return (
                  <button
                    key={answer.value}
                    type="button"
                    className={`${FIELD_OPTION} gap-1.5 ${sign ? 'pl-1' : ''}`}
                    title={`${answerText(question.key, answer.value)}\n${question.writeKey}=${answer.value}`}
                    onClick={() => onAnswer(answer.gap, answer.value)}
                  >
                    {sign && <SignImage load={loadSvgUrl} country="DE" part={sign} size="size-6" />}
                    <span className="truncate">{labels[i]?.button}</span>
                  </button>
                )
              })}
            </div>
            <ul className="flex flex-col gap-0.5 px-1 text-xs leading-snug text-zinc-600 dark:text-zinc-400">
              {question.answers.map((answer, i) => (
                <li key={answer.value}>
                  {m.tilda_q_answer_hint({
                    category: labels[i]?.category ?? '',
                    answer: answerText(question.key, answer.value),
                  })}{' '}
                  <span className="font-mono break-words text-zinc-500">
                    {m.tilda_q_sets({ tag: `${question.writeKey}=${answer.value}` })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

/**
 * The button names of a question: the category each answer leads to (an incomplete one without its note in brackets,
 * the next question says what is open), without a start all of them share (`Getrennter Rad- und Gehweg, `). Two
 * answers with the same category (sign 237 and no sign: both a cycleway) get the answer added.
 */
function answerLabels(question: GapQuestion) {
  const labels = question.answers.map((answer) =>
    isIncompleteCategoryId(answer.category)
      ? shortCategoryName(answer.category)
      : categoryName(answer.category),
  )
  const first = labels[0] ?? ''
  const cut = first.lastIndexOf(', ') + 2
  const shared =
    cut > 1 && labels.length > 1 && labels.every((label) => label.startsWith(first.slice(0, cut)))
  const short = shared ? labels.map((label) => label.slice(cut)) : labels
  return short.map((category, i) => {
    const answer = question.answers[i]
    const button =
      answer && short.indexOf(category) !== short.lastIndexOf(category)
        ? `${category} – ${answerText(question.key, answer.value)}`
        : category
    return { category, button }
  })
}

/** "Change to": the kind of infrastructure, its options as buttons, and the tags that reach it */
function ChangeTo({
  card,
  tags,
  onChoice,
  onApply,
}: {
  card: SideCard
  tags: Tags
  onChoice: (choice: MappingChoice | undefined) => void
  onApply: (update: TagsUpdate) => void
}) {
  const lang = packageLanguage()
  const choice = card.choice && normalizeMappingChoice(card.choice, card.side)
  const currentKind = mappingChoiceForCategory(card.result.category)?.kind
  const rows = choice ? mappingOptionRows(choice, card.side, lang) : []
  const plan = card.plan
  const textOptions = planTextOptions()
  const after = plan ? applyCategoryPlan({ ...tags }, plan) : undefined
  const afterTags: Record<string, string> = {}
  if (after)
    for (const [key, value] of Object.entries(after))
      if (value !== undefined) afterTags[key] = value
  // a planned tag with choices (the separation of a protected lane: bollard, flex_post, ...): the value picked here, else
  // one of them that is tagged already, else the package's default (iD-Radnetz with tagging 0.3.0)
  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({})
  const withChoices = plan
    ? [...plan.add, ...plan.change].filter((entry) => entry.choices?.length)
    : []
  for (const entry of withChoices) {
    const tagged = tags[entry.key]
    const value =
      picked[entry.key] ??
      (tagged !== undefined && entry.choices?.includes(tagged) ? tagged : undefined)
    if (value !== undefined) afterTags[entry.key] = value
  }
  const changes = plan
    ? [
        ...plan.remove.map((key) => ({ key, reason: m.tilda_remove_reason() })),
        ...plan.add
          .filter((entry) => tags[entry.key] !== entry.value)
          .map((entry) => ({ key: entry.key, reason: renderPlanReason(entry, lang, textOptions) })),
        ...plan.change.map((entry) => ({
          key: entry.key,
          reason: renderPlanReason(entry, lang, textOptions),
        })),
      ]
    : []
  const update: TagsUpdate = {}
  for (const key of new Set([...Object.keys(tags), ...Object.keys(afterTags)]))
    if (tags[key] !== afterTags[key]) update[key] = afterTags[key]
  const canApply = !!plan && plan.aligned && Object.keys(update).length > 0

  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-blue-200 p-2 dark:border-blue-900">
      <label className="flex flex-col gap-1">
        <span className="text-xs font-semibold">{m.tilda_target()}</span>
        <select
          name="tilda-infrastructure"
          className={INPUT_CLASS}
          value={choice?.kind ?? ''}
          onChange={(event) => {
            const kind = event.currentTarget.value
            // the options that are still possible stay
            onChoice(kind ? { kind, sign: choice?.sign, lifecycle: choice?.lifecycle } : undefined)
          }}
        >
          <option value="">{m.tilda_choose_kind()}</option>
          {groupMappingKinds(card.side).map((group) => (
            <optgroup key={group.id} label={MAPPING_TARGET_GROUP_LABELS[lang][group.id]}>
              {group.kinds.map((kind) => (
                <option key={kind.id} value={kind.id}>
                  {mappingKindLabel(kind.id, lang)}
                  {kind.id === currentKind ? ` (${m.tilda_current()})` : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {choice &&
        rows.map((row) => (
          <div
            key={row.axis}
            role="radiogroup"
            aria-label={row.label}
            className={FIELD_OPTION_GROUP}
          >
            <span className={`${MUTED} w-full`}>{row.label}</span>
            {row.values.map((value) => (
              <button
                key={value.value ?? ''}
                type="button"
                role="radio"
                className={FIELD_OPTION}
                aria-checked={value.value === row.current}
                onClick={() => onChoice({ ...choice, [row.axis]: value.value })}
              >
                {value.label}
              </button>
            ))}
          </div>
        ))}
      {withChoices.map((entry) => (
        <div
          key={entry.key}
          role="radiogroup"
          aria-label={entry.key}
          className={FIELD_OPTION_GROUP}
        >
          <code className={`${MUTED} w-full`}>{entry.key}</code>
          {entry.choices?.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              className={FIELD_OPTION}
              aria-checked={afterTags[entry.key] === value}
              onClick={() => setPicked({ ...picked, [entry.key]: value })}
            >
              {value}
            </button>
          ))}
        </div>
      ))}
      {plan && (
        <>
          {after && Object.keys(update).length > 0 && (
            <div title={changes.map((entry) => `${entry.key}: ${entry.reason}`).join('\n')}>
              <TagDiff before={tags} after={afterTags} />
            </div>
          )}
          {plan.conflicts.map((conflict) => (
            <div
              key={conflict.key}
              className="rounded-md bg-red-50 p-2 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300"
            >
              {renderPlanConflict(conflict, lang, textOptions)}
            </div>
          ))}
          {canApply && (
            <button
              type="button"
              className={`${PRIMARY} self-start`}
              onClick={() => onApply(update)}
            >
              {m.tilda_apply_all()}
            </button>
          )}
        </>
      )}
    </div>
  )
}

/**
 * The checklist of tags the dataset needs: open rows first (what TILDA cannot use or misses, then guesses, then
 * defaults to confirm); rows in order fold into one line. A missing tag gets the values TILDA accepts as buttons, a
 * free input when there are none or too many.
 */
function Checklist({
  attributes,
  card,
  tags,
  checkOf,
  header,
  quickValues = {},
  showDone,
  onToggleDone,
  checkDisabled,
  onChange,
  onCheck,
  revealField,
  fieldKeys,
}: {
  attributes: RequiredAttribute[]
  card: SideCard
  tags: Tags
  checkOf: CheckOf
  header?: string
  quickValues?: Readonly<Record<string, string>>
  showDone: boolean
  onToggleDone: () => void
  checkDisabled: string | undefined
  onChange: (update: TagsUpdate) => void
  onCheck: (check: string, answer: string) => void
} & FieldJump) {
  if (attributes.length === 0) return null
  const open = attributes
    .filter((attribute) => !attributeDone(attribute, checkOf))
    .sort((a, b) => attributeRank(a) - attributeRank(b))
  const done = attributes.filter((attribute) => attributeDone(attribute, checkOf))
  const rows = showDone ? [...open, ...done] : open
  return (
    <div className="flex flex-col gap-1">
      {header && <div className="text-xs font-semibold">{header}</div>}
      {rows.map((attribute) => (
        <AttributeRow
          key={`${attribute.id}-${attribute.key}`}
          attribute={attribute}
          twin={card.twins?.get(attribute)}
          tags={tags}
          checkOf={checkOf}
          quickValue={quickValues[attribute.key]}
          checkDisabled={checkDisabled}
          onChange={onChange}
          onCheck={onCheck}
          revealField={revealField}
          fieldKeys={fieldKeys}
        />
      ))}
      {done.length > 0 && (
        <button
          type="button"
          className="flex cursor-pointer items-center gap-1 self-start text-xs text-zinc-600 hover:underline dark:text-zinc-400"
          aria-expanded={showDone}
          onClick={onToggleDone}
        >
          {showDone ? m.tilda_done_hide() : m.tilda_done_rows({ n: done.length })}
          <DisclosureChevron open={showDone} className="size-3.5 text-current dark:text-current" />
        </button>
      )}
    </div>
  )
}

/** The way from a checklist row to its field in the inspector */
type FieldJump = Pick<InspectorSectionProps, 'revealField' | 'fieldKeys'>

/** `traffic_sign=none`, on the way or a side: "there is no sign" as an answer */
function isNoSign(key: string, value: string) {
  return value === 'none' && /(^|:)traffic_sign$/.test(key)
}

function AttributeRow({
  attribute,
  twin,
  tags,
  checkOf,
  quickValue,
  checkDisabled,
  onChange,
  onCheck,
  revealField,
  fieldKeys,
}: {
  attribute: RequiredAttribute
  twin: RequiredAttribute | undefined
  tags: Tags
  checkOf: CheckOf
  quickValue: string | undefined
  checkDisabled: string | undefined
  onChange: (update: TagsUpdate) => void
  onCheck: (check: string, answer: string) => void
} & FieldJump) {
  const lang = packageLanguage()
  const check = confirmed(attribute, checkOf)
  const severity = attributeSeverity(attribute)
  const isDone = attributeDone(attribute, checkOf)
  const moved = onewayToMove(attribute)
  const tone = check || isDone ? STATE_TONE.done : severity ? STATE_TONE[severity] : STATE_TONE.info
  const tagged = [...attribute.tagged, ...(twin?.tagged ?? [])]
    .map((tag) => `${tag.key}=${tag.value}`)
    .filter((tag, i, all) => all.indexOf(tag) === i)
  const bothKey = twin ? bothSidesKey(attribute.key, twin.key) : undefined
  const note = attributeNote(
    { ...attribute, tilda: tildaValueLabel(attribute.id, attribute.tilda) },
    lang,
  )
  const needsInputs = attribute.state !== 'ok' && attribute.state !== 'inherited'
  const quick = attribute.state === 'missing' ? quickValue : undefined
  // values that need words (oneway): each with what it means here, from the package
  const meanings =
    moved || quick || !needsInputs || !attribute.optionMeanings
      ? undefined
      : attribute.options.flatMap((value) => {
          const text = optionMeaningText(attribute, value, lang)
          return text ? [{ value, text }] : []
        })
  const oneway = meanings && meanings.length > 0 ? meanings : undefined
  const buttons: string[] = moved
    ? [moved]
    : quick
      ? [quick]
      : oneway
        ? []
        : needsInputs
          ? attribute.options.slice(0, MAX_BUTTONS)
          : []
  const freeInput =
    needsInputs &&
    attribute.state !== 'assumed' &&
    !moved &&
    !quick &&
    (attribute.options.length === 0 || attribute.options.length > MAX_BUTTONS)
  const write = (value: string) => onChange(attributeUpdate(tags, attribute, value, twin))
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const value = event.currentTarget.value.trim()
    if (event.key !== 'Enter' || !value) return
    event.preventDefault()
    write(normalizeWidthInput(attribute.key, value))
    event.currentTarget.value = ''
  }
  // a card for both sides: the field for both first, so the value goes to both
  const jumpKeys = twin ? [...(bothKey ? [bothKey] : []), attribute.key, twin.key] : [attribute.key]
  const toField = () => {
    if (!revealField?.(jumpKeys)) notify.info(m.tilda_no_field({ key: bothKey ?? attribute.key }))
  }
  // the buttons are only the short answers: the way to every other value is said in words
  const linkText =
    tagged.length > 0 || check || !jumpKeys.some((key) => fieldKeys?.has(key))
      ? undefined
      : attribute.state === 'missing'
        ? attribute.optional
          ? m.tilda_fill_field_optional()
          : m.tilda_fill_field()
        : attribute.state === 'assumed'
          ? m.tilda_to_field()
          : undefined
  const listId = `tilda-options-${attribute.key.replace(/[^\w-]/g, '_')}`

  return (
    <div
      className="flex gap-2 rounded-md px-1 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
      data-tilda-attribute={attribute.key}
      data-tilda-state={check ? 'checked' : attribute.state}
      title={attributeFeedsText(attribute, lang)}
    >
      <span className={`w-3 shrink-0 text-center font-bold ${tone}`} aria-hidden="true">
        {check ? STATE_ICON.ok : STATE_ICON[attribute.state]}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span>
          <button
            type="button"
            className="cursor-pointer text-left font-medium hover:underline"
            title={m.tilda_to_field()}
            onClick={toField}
          >
            {attributeLabel(attribute, lang)}
          </button>
          {tagged.length === 0 && attribute.state !== 'inherited' && (
            <span className={tone}>
              {' '}
              {stateText(attribute.state === 'assumed' ? 'not_tagged' : 'missing')}
            </span>
          )}
          {linkText && (
            <>
              {' · '}
              <button
                type="button"
                className="cursor-pointer text-blue-700 underline dark:text-blue-400"
                data-tilda-to-field
                onClick={toField}
              >
                {linkText}
              </button>
            </>
          )}
        </span>
        <span className="flex flex-wrap gap-1 font-mono text-xs break-all">
          {tagged.length > 0 ? (
            tagged.map((tag) => <code key={tag}>{tag}</code>)
          ) : (
            <code>{bothKey ?? attribute.key}</code>
          )}
        </span>
        {(note || check) && (
          <span className={MUTED}>
            {check ? `${m.tilda_checked_on({ date: formatDate(check.at) })}. ` : ''}
            {note}
          </span>
        )}
        {(buttons.length > 0 || oneway || freeInput || attribute.state === 'assumed') && (
          <span className={FIELD_OPTION_GROUP}>
            {attribute.state === 'assumed' && (
              <button
                type="button"
                className={CHECK}
                aria-pressed={!!check}
                disabled={checkDisabled !== undefined}
                title={
                  checkDisabled ?? (check ? m.tilda_uncheck_tooltip() : m.tilda_check_tooltip())
                }
                onClick={() => {
                  if (attribute.default) onCheck(attribute.key, attribute.default)
                  if (twin?.default && !!confirmed(twin, checkOf) === !!check)
                    onCheck(twin.key, twin.default)
                }}
              >
                ✓ {m.tilda_check()}
              </button>
            )}
            {oneway && <DrawnDirection />}
            {oneway?.map((choice) => (
              <OnewayButton
                key={choice.value}
                value={choice.value}
                text={choice.text}
                // a value only this side offers (left with the line, contraflow) leaves the twin alone
                onClick={() =>
                  onChange(
                    attributeUpdate(
                      tags,
                      attribute,
                      choice.value,
                      twin && valueForTwin(attribute, twin, choice.value) ? twin : undefined,
                    ),
                  )
                }
              />
            ))}
            {buttons.map((value) => (
              <ValueButton
                key={value}
                value={value}
                moved={moved === value ? attribute.key : undefined}
                label={isNoSign(attribute.key, value) ? m.tilda_no_sign() : undefined}
                tag={`${bothKey ?? attribute.key}=${value}`}
                onClick={() => write(value)}
              />
            ))}
            {freeInput && (
              <>
                <input
                  name="tilda-value"
                  type="text"
                  className={INPUT_CLASS}
                  placeholder={m.tilda_enter_value()}
                  aria-label={attributeLabel(attribute, lang)}
                  list={attribute.options.length ? listId : undefined}
                  onKeyDown={onKey}
                />
                {attribute.options.length > 0 && (
                  <datalist id={listId}>
                    {attribute.options.map((option) => (
                      <option key={option} value={option} />
                    ))}
                  </datalist>
                )}
              </>
            )}
          </span>
        )}
      </div>
    </div>
  )
}

/** A value with what it means here (the package's `optionMeaningText`): the value, and the meaning in words */
function OnewayButton({
  value,
  text,
  onClick,
}: {
  value: string
  text: OptionMeaningText
  onClick: () => void
}) {
  // turned like the way on the map, so the arrow points where the riding would go
  const angle = use(LineAngle)
  const shape = ONEWAY_SHAPE[value]
  return (
    <button type="button" className={`${FIELD_OPTION} gap-1`} title={text.hint} onClick={onClick}>
      {shape && <DirectionIcon shape={shape} className="size-4 shrink-0" rotate={angle} />}
      <span className="truncate">
        <code>{value}</code> · {text.label}
      </span>
    </button>
  )
}

/** "Line direction: →": the selected way's drawing direction, turned as on the map, before the oneway choices */
function DrawnDirection() {
  const angle = use(LineAngle)
  if (angle === undefined) return null
  return (
    <span
      className="inline-flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-300"
      title={m.tilda_line_direction_hint()}
      data-testid="tilda-line-direction"
    >
      {m.tilda_line_direction()}
      <DirectionIcon shape="drawn" className="size-4" rotate={angle} />
    </span>
  )
}

function ValueButton({
  value,
  moved,
  label,
  tag: written,
  onClick,
}: {
  value: string
  /** The key `oneway` moves to, when this button moves it */
  moved: string | undefined
  /** The value in words, where the bare value says too little (`none` for a sign) */
  label: string | undefined
  /** The tag a click writes: the tooltip of a button with a `label` */
  tag: string
  onClick: () => void
}): ReactNode {
  const tag = moved ? `${moved}=${value}` : undefined
  return (
    <button
      type="button"
      className={FIELD_OPTION}
      title={
        tag
          ? m.tilda_move_oneway_tooltip({ tag, old: `oneway=${value}` })
          : label
            ? written
            : undefined
      }
      onClick={onClick}
    >
      <span className="truncate">{tag ? m.tilda_move_oneway({ tag }) : (label ?? value)}</span>
    </button>
  )
}

/** A hint without a tag to check: look for it; "Checked" says someone looked */
function Reminder({
  id,
  stored,
  disabled,
  onCheck,
}: {
  id: string
  stored: TildaCheck | undefined
  disabled: string | undefined
  onCheck: () => void
}) {
  const text = reminderText(id, packageLanguage())
  return (
    <div className="flex gap-2 px-1 py-1" data-tilda-reminder={id}>
      <span
        className={`w-3 shrink-0 text-center font-bold ${stored ? STATE_TONE.done : STATE_TONE.info}`}
        aria-hidden="true"
      >
        {stored ? STATE_ICON.ok : STATE_ICON.assumed}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">{text?.title ?? id}</span>
        <span className={MUTED}>
          {stored ? m.tilda_checked_on({ date: formatDate(stored.at) }) : (text?.text ?? '')}
        </span>
        <span>
          <button
            type="button"
            className={CHECK}
            aria-pressed={!!stored}
            disabled={disabled !== undefined}
            title={disabled ?? (stored ? m.tilda_uncheck_tooltip() : m.tilda_reminder_tooltip())}
            onClick={onCheck}
          >
            ✓ {m.tilda_check()}
          </button>
        </span>
      </div>
    </div>
  )
}

/**
 * The profile switch: one of a few, so a radio group of options (docs/design/buttons.md rule 1). The choice is written
 * to the URL and remembered (profile-sync.ts).
 */
function ProfileSwitch({
  profiles,
  chosen,
  onChoose,
}: {
  profiles: readonly RequirementsProfile[]
  chosen: string
  onChoose: (id: string) => void
}) {
  return (
    <div
      className="flex flex-col gap-2 rounded-md bg-blue-50 p-2 text-xs dark:bg-blue-950/40"
      data-tilda-profiles
    >
      <p className="font-medium">{m.tilda_profile_title()}</p>
      <div role="radiogroup" aria-label={m.tilda_profile_title()} className={FIELD_OPTION_GROUP}>
        {profiles.map((each) => (
          <button
            key={each.id}
            type="button"
            role="radio"
            aria-checked={each.id === chosen}
            className={FIELD_OPTION}
            title={profileHint(each.id)}
            onClick={() => onChoose(each.id)}
          >
            {profileName(each.id)}
          </button>
        ))}
      </div>
      {profileHint(chosen) && <p>{profileHint(chosen)}</p>}
      <p className="text-zinc-600 dark:text-zinc-400">{m.tilda_profile_hint()}</p>
    </div>
  )
}
