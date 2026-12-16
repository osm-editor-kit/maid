import {
  ArrowTopRightOnSquareIcon,
  CameraIcon,
  CheckCircleIcon,
  ChevronUpIcon,
} from '@heroicons/react/20/solid'
import type { Editor } from '@osm-editor-kit/maid-core'
import type { EntityInfo } from '@osm-editor-kit/maid-renderer'
import {
  actionOf,
  applyOption,
  createGeometryOf,
  deleteTargetsOf,
  diffOption,
  isApplied,
  tagTargetsOf,
  type Task,
  type TaskOption,
} from '@osm-editor-kit/maid-tasks'
import {
  DisclosureChevron,
  TagDiff,
  TASKS_CARD,
  TASKS_FOOTER,
  TASKS_QUOTE,
  TASKS_TEXT,
} from '@osm-editor-kit/maid-ui'
import { formatShortcut, isApplePlatform } from '@osm-editor-kit/maid-ui'
import { Markdown, type MarkdownContext, type OnOsmRef } from '@osm-editor-kit/maid-ui'
import { useState } from 'react'
import type { Absence } from './absence.ts'
import { AbsenceNotice } from './AbsenceNotice.tsx'
import {
  applyTaskOption,
  operationLabel,
  operationsRefusal,
  createTaskFeature,
  deleteTaskFeatures,
  type DeleteOutcome,
} from './apply.ts'
import { TASK_KEYS } from './keys.ts'
import { type LinkKind, linkKind } from './links.ts'
import { entityIdOfRef } from './list.ts'
import { m } from './messages.ts'
import type { TaskStatus } from './status.ts'
import { type AppliedTask, type TasksStore, useTasks } from './store.ts'
import { useApplyKey } from './use-task-key.ts'

/** The shape of a button in the closing bar, without colours: each colour set below is complete on its own */
const BAR_BUTTON =
  'cursor-pointer rounded-lg border px-2.5 py-1 text-sm focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-default disabled:opacity-50'
/** A status button in the closing bar: white on the olive, so it reads as a button */
const STATUS_BUTTON = `${BAR_BUTTON} border-olive-700/20 bg-white hover:bg-olive-50 dark:border-white/15 dark:bg-zinc-900 dark:hover:bg-zinc-800`
/**
 * "Next" where the status was just set: blue. Not STATUS_BUTTON plus blue classes: two background classes on one
 * element are decided by the order in the stylesheet, not in the class list, and white won (white text on white).
 */
const NEXT_HERE_BUTTON = `${BAR_BUTTON} inline-flex items-center gap-1.5 border-blue-600 bg-blue-600 text-white hover:bg-blue-700 dark:border-blue-500 dark:hover:bg-blue-500`
/** As the other buttons in a group's heading (Copy tags) */
const ICON_LINK =
  'grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-zinc-950/5 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white'

/** A link of a task as a small labelled chip: what it points to is readable without opening it */
const LINK_CHIP =
  'inline-flex max-w-56 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-zinc-600 hover:bg-zinc-950/5 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white'

/** The short word before a link's label: where it goes */
const LINK_PREFIX: Record<LinkKind['kind'], string | undefined> = {
  osm: 'OSM',
  wiki: 'Wiki',
  other: undefined,
}

/** More links than this and the heading shows only the first LINKS_FOLDED of them, with a button for the rest */
const LINKS_MAX = 4
const LINKS_FOLDED = 3

/**
 * The links of a task (and its Mapillary images) for the heading of a task, short: "OSM", "Wiki", or the host of
 * anything else; the element or page and the whole address are the tooltip (Tobias, 2026-11-26). A task can have 20
 * photos, which left no room for the title: the rest waits behind "+17", which opens all of them in rows of their own
 * under the title. Opened once, it stays open for the next tasks. The parent is a wrapping flex row.
 */
export function TaskLinks({ task }: { task: Task }) {
  const [open, setOpen] = useState(false)
  const { links = [], mapillary = [] } = task.properties
  const count = links.length + mapillary.length
  if (count === 0) return null
  const folds = count > LINKS_MAX
  const unfolded = folds && open
  const shown = folds && !open ? LINKS_FOLDED : count
  return (
    <span
      className={`flex items-center ${unfolded ? 'order-last basis-full flex-wrap' : 'shrink-0'}`}
      data-testid="tasks-links"
    >
      {links.slice(0, shown).map((link) => {
        const { kind, label } = linkKind(link)
        // only the kind on the chip ("Wiki", "OSM"); which page or element is in the tooltip
        const short = LINK_PREFIX[kind] ?? label
        return (
          <a
            key={link}
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            title={`${label}\n${link}`}
            aria-label={m.tasks_open_link({ link })}
            data-link-kind={kind}
            className={LINK_CHIP}
          >
            <span className="truncate font-semibold">{short}</span>
            <ArrowTopRightOnSquareIcon aria-hidden="true" className="size-3.5 shrink-0" />
          </a>
        )
      })}
      {mapillary.slice(0, Math.max(0, shown - links.length)).map((id) => (
        <a
          key={id}
          href={`https://www.mapillary.com/app/?pKey=${id}`}
          target="_blank"
          rel="noopener noreferrer"
          title={m.tasks_mapillary_link({ id })}
          aria-label={m.tasks_mapillary_link({ id })}
          className={ICON_LINK}
        >
          <CameraIcon aria-hidden="true" className="size-4" />
        </a>
      ))}
      {folds && (
        <button
          type="button"
          data-testid="tasks-links-more"
          aria-expanded={open}
          aria-label={open ? m.tasks_links_less() : m.tasks_links_more({ count })}
          title={open ? m.tasks_links_less() : m.tasks_links_more({ count })}
          onClick={() => setOpen(!open)}
          className={`${LINK_CHIP} h-7 cursor-pointer font-semibold`}
        >
          {open ? (
            <ChevronUpIcon aria-hidden="true" className="size-4" />
          ) : (
            `+${count - LINKS_FOLDED}`
          )}
        </button>
      )}
    </span>
  )
}

/** The description from the file, set apart as a quote; it folds away under its label */
function TaskDescription({
  store,
  text,
  context,
  onOsm,
}: {
  store: TasksStore
  text: string
  context: MarkdownContext
  onOsm?: OnOsmRef
}) {
  // folded once, folded for every task of the list (store.descriptionsFolded)
  const open = !useTasks(store, (state) => state.descriptionsFolded)
  const setOpen = (next: boolean) => store.getState().actions.setDescriptionsFolded(!next)
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex cursor-pointer items-center gap-1 self-start text-xs font-medium text-zinc-500 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-400 dark:hover:text-white"
      >
        {m.tasks_description()}
        <DisclosureChevron open={open} className="size-3.5 text-current dark:text-current" />
      </button>
      {open && (
        <blockquote data-testid="tasks-description" className={TASKS_QUOTE}>
          <Markdown text={text} context={context} onOsm={onOsm} />
        </blockquote>
      )}
    </div>
  )
}
const DANGER =
  'cursor-pointer rounded-lg bg-red-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 disabled:cursor-default disabled:opacity-50'
const PRIMARY =
  'cursor-pointer rounded-lg bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-default disabled:opacity-50'

/** The text of a status, for badges, counts and the filter */
export function statusLabel(status: TaskStatus): string {
  switch (status) {
    case 'open':
      return m.tasks_status_open()
    case 'done':
      return m.tasks_status_done()
    case 'ignored':
      return m.tasks_status_ignored()
    case 'skipped':
      return m.tasks_status_skipped()
  }
}

const BADGE: Record<TaskStatus, string> = {
  open: 'bg-orange-100 text-orange-900 dark:bg-orange-950/50 dark:text-orange-200',
  done: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200',
  ignored: 'bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-200',
  skipped: 'bg-blue-100 text-blue-900 dark:bg-blue-950/50 dark:text-blue-200',
}

/** A small label with the status of a task */
export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[status]}`}>
      {statusLabel(status)}
    </span>
  )
}

const ACTIONS: readonly { status: TaskStatus; label: () => string }[] = [
  { status: 'done', label: () => m.tasks_btn_done() },
  { status: 'ignored', label: () => m.tasks_btn_ignore() },
  { status: 'skipped', label: () => m.tasks_btn_skip() },
  { status: 'open', label: () => m.tasks_btn_reopen() },
]

type TaskContentProps = {
  store: TasksStore
  index: number
  entity?: EntityInfo
  editor: Editor
  /** The filters' read-only answer for a feature (the dock and the inspector pass it) */
  readOnly?: (id: string) => boolean
  /** The task names OSM elements (so an absent `entity` means "not selected" and not "no feature") */
  hasRefs: boolean
  /** Selects a feature: an element reference in the text (`way/123`) calls it */
  select?: (selection: string | readonly string[] | null) => void
  /** Gives a feature the map's hover (a feature named beside an action), null clears it */
  hover?: (id: string | null) => void
  /** Draws the title, the status and the links; `false` where a heading around it shows them (the dock) */
  headed?: boolean
  /** Goes to the next open task: the action bar offers it, and in place of a status just set here */
  onNext?: () => void
  /** Whether there is another open task for `onNext` */
  hasNext?: boolean
  /** The task's elements that are not in the data, with why (absence.ts); the dock passes them */
  absent?: readonly { id: string; absence: Absence }[]
  /** The OSM website of the links to a deleted element's history */
  website?: string
  /** Looks an element up again after a failed load */
  onRetry?: (id: string) => void
}

/**
 * One task as the person works on it: title and status, the description, links, Mapillary links, the options (each
 * with the tag diff against the feature and an Apply button) and the status buttons, in the dock's task list (the
 * inspector only points there, TaskSection). Without a feature (`entity` absent) the options are shown without Apply. Shift+A applies an
 * option (keys.ts).
 */
export function TaskContent(props: TaskContentProps) {
  const task = useTasks(props.store, (state) => state.list?.file.features[props.index])
  const status = useTasks(props.store, (state) => state.statuses[props.index])
  if (!task || status === undefined) return null
  return <TaskBody {...props} task={task} status={status} />
}

function TaskBody({
  store,
  index,
  entity,
  editor,
  readOnly,
  hasRefs,
  select,
  hover,
  headed = true,
  onNext,
  hasNext = false,
  absent = [],
  website,
  onRetry,
  task,
  status,
}: TaskContentProps & { task: Task; status: TaskStatus }) {
  const applied = useTasks(store, (state) => state.applied)
  const [message, setMessage] = useState<string>()
  // the status set with the action bar in this card: its button then offers the next task
  const [closedHere, setClosedHere] = useState<TaskStatus | null>(null)
  const p = task.properties
  const setStatus = (next: TaskStatus) => store.getState().actions.setStatus(index, next)

  const refuse = (reason: Exclude<DeleteOutcome, { ok: true }>['reason']) =>
    setMessage(
      reason === 'read-only'
        ? m.tasks_read_only()
        : reason === 'missing'
          ? m.tasks_missing()
          : reason === 'applied'
            ? m.tasks_applied()
            : reason === 'part_of_relation'
              ? m.tasks_delete_part_of_relation()
              : reason === 'incomplete_relation'
                ? m.tasks_delete_incomplete()
                : m.tasks_delete_wikidata(),
    )
  const done = (change: AppliedTask['change'], option: TaskOption) => {
    setMessage(undefined)
    store.getState().actions.addApplied({ index, optionId: option.id, change, before: status })
    setStatus('done')
  }
  const annotation = (option: TaskOption) => m.tasks_annotation({ label: option.label })

  const apply = (option: TaskOption) => {
    const action = actionOf(option)
    // an answer without a change: the choice is the result
    if (action === 'none') {
      done({ kind: 'none' }, option)
      return
    }
    if (action === 'create') {
      const geometry = createGeometryOf(task, option)
      if (!geometry) return
      const created = createTaskFeature(
        editor.history,
        geometry,
        option.set ?? {},
        annotation(option),
      )
      done({ kind: 'create', entityId: created.id }, option)
      return
    }
    if (action === 'delete') {
      const ids = deleteTargetsOf(task, option).map(entityIdOfRef)
      const outcome = deleteTaskFeatures(
        editor.history,
        ids,
        annotation(option),
        (id) => readOnly?.(id) ?? false,
      )
      if (outcome.ok) done({ kind: 'delete', entityIds: ids }, option)
      else refuse(outcome.reason)
      return
    }
    // an option that names its features changes those, else the selected feature; the selection stays
    const ids = tagIdsOf(option, entity)
    if (ids.length === 0) return
    const locked = (id: string) =>
      (id === entity?.id && entity.readOnly) || (readOnly?.(id) ?? false)
    const outcome = applyTaskOption(
      editor.history,
      ids,
      option,
      annotation(option),
      locked,
      entity ? [entity.id] : undefined,
    )
    if (!outcome.ok) {
      if (outcome.reason === 'operation') setMessage(outcome.message)
      else refuse(outcome.reason)
      return
    }
    // an option with operations is followed by the shape it gave, a plain one by its tags
    if (option.operations?.length) done({ kind: 'edit', edit: editor.history.stable }, option)
    else done({ kind: 'tag', entityIds: ids, option }, option)
  }
  /** Whether this session applied a create or delete option of this task and it is still done */
  const appliedHere = (option: TaskOption) =>
    status === 'done' && applied.some((each) => each.index === index && each.optionId === option.id)
  const onOsm = select && ((ref: string) => select(entityIdOfRef(ref)))
  const hasTagOption = (p.options ?? []).some((option) => actionOf(option) === 'tag')
  // the options Shift+A can apply, in their order: the first press picks the first of them
  const keyed = (p.options ?? []).filter(
    (option) =>
      optionState({
        option,
        entity,
        editor,
        appliedHere: appliedHere(option),
        taskDone: status === 'done',
      }).ready,
  )
  const pendingId = useApplyKey(
    keyed.map((option) => option.id),
    (id) => {
      // only while it can still be applied: the options may have changed since the press
      const option = keyed.find((each) => each.id === id)
      if (option) apply(option)
    },
  )

  return (
    <section
      data-testid={`tasks-content-${p.task_id}`}
      data-status={status}
      className="flex flex-col gap-3"
    >
      {headed && (
        <header className="flex flex-wrap items-start gap-x-1 gap-y-1">
          <h3 className="min-w-40 flex-1 text-sm/5 font-semibold break-words">{p.title}</h3>
          <TaskLinks task={task} />
          <StatusBadge status={status} />
        </header>
      )}
      {website && onRetry && (
        <AbsenceNotice
          absent={absent}
          status={status}
          website={website}
          several={(p.osm?.length ?? 0) > 1}
          onIgnore={() => {
            setStatus('ignored')
            // as the footer's Ignore: its place offers the next task
            setClosedHere('ignored')
          }}
          onRetry={onRetry}
        />
      )}
      {p.description && (
        <TaskDescription store={store} text={p.description} context={p} onOsm={onOsm} />
      )}
      {p.options && p.options.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {m.tasks_options()}
          </h4>
          {!entity && hasTagOption && absent.length === 0 && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {hasRefs ? m.tasks_select_feature() : m.tasks_no_feature()}
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {p.options.map((option) => (
              <OptionCard
                key={option.id}
                task={task}
                option={option}
                entity={entity}
                editor={editor}
                context={p}
                onOsm={onOsm}
                select={select}
                hover={hover}
                appliedHere={appliedHere(option)}
                taskDone={status === 'done'}
                onApply={() => apply(option)}
                keyRank={keyRank(keyed, option)}
                pending={pendingId === option.id}
              />
            ))}
          </ul>
        </div>
      )}
      {message && (
        <p
          role="alert"
          data-testid="tasks-message"
          className="text-sm text-red-700 dark:text-red-300"
        >
          {message}
        </p>
      )}
      <footer
        className={`flex flex-wrap items-center gap-1.5 ${TASKS_FOOTER}`}
        aria-label={m.tasks_finish()}
      >
        <span className={`mr-1 text-xs font-medium ${TASKS_TEXT}`}>{m.tasks_finish()}</span>
        {ACTIONS.map((action) => {
          // the status just set here becomes "Next" in the same place: a second click there goes on, without
          // moving the hand (Tobias, 2026-11-26); "Done" itself does not jump
          const goOn =
            onNext !== undefined && closedHere === action.status && status === action.status
          return goOn ? (
            <button
              key={action.status}
              type="button"
              data-testid="tasks-next-here"
              disabled={!hasNext}
              title={hasNext ? nextKeyHint() : m.tasks_none_open()}
              aria-keyshortcuts={TASK_KEYS.next}
              onClick={onNext}
              className={NEXT_HERE_BUTTON}
            >
              {m.tasks_next_short()} →
              <ShortcutKey shortcut={TASK_KEYS.next} tone="on-color" />
            </button>
          ) : (
            <button
              key={action.status}
              type="button"
              data-testid={`tasks-status-${action.status}`}
              data-task-id={p.task_id}
              aria-pressed={status === action.status}
              disabled={status === action.status}
              onClick={() => {
                setStatus(action.status)
                setClosedHere(action.status === 'open' ? null : action.status)
              }}
              className={STATUS_BUTTON}
            >
              {action.label()}
            </button>
          )
        })}
        {onNext && (
          <button
            type="button"
            data-testid="tasks-next"
            disabled={!hasNext}
            title={hasNext ? nextKeyHint() : m.tasks_none_open()}
            aria-keyshortcuts={TASK_KEYS.next}
            onClick={onNext}
            className={`${STATUS_BUTTON} ml-auto inline-flex items-center gap-1.5`}
          >
            {m.tasks_next()}
            <ShortcutKey shortcut={TASK_KEYS.next} />
          </button>
        )}
      </footer>
    </section>
  )
}

/** The place of an option among the ones Shift+A can apply (1-based), or undefined */
function keyRank(keyed: readonly TaskOption[], option: TaskOption): number | undefined {
  const at = keyed.indexOf(option)
  return at < 0 ? undefined : at + 1
}

/** The tooltip of an Apply button: which presses apply it */
function applyKeyHint(rank: number): string {
  const keys = formatShortcut(TASK_KEYS.apply, isApplePlatform())
  return rank === 1 ? m.tasks_key_apply({ keys }) : m.tasks_key_apply_again({ keys, count: rank })
}

/** The tooltip of a Next button */
export function nextKeyHint(): string {
  return m.tasks_key_next({ keys: formatShortcut(TASK_KEYS.next, isApplePlatform()) })
}

/**
 * A shortcut on its button, as the platform writes it (⇧A, Shift+A); `times` repeats it (2×⇧A). Hidden on a touch device
 * until a keyboard is known (`nokeys`, shell styles). `on-color` is for a coloured button.
 */
export function ShortcutKey({
  shortcut,
  times = 1,
  tone = 'plain',
}: {
  shortcut: string
  times?: number
  tone?: 'plain' | 'on-color'
}) {
  const label = formatShortcut(shortcut, isApplePlatform())
  return (
    <kbd
      data-testid="tasks-key"
      className={`font-sans text-[11px] font-normal nokeys:hidden ${tone === 'on-color' ? 'text-white/80' : 'text-zinc-500 dark:text-zinc-400'}`}
    >
      {times > 1 ? `${times}×${label}` : label}
    </kbd>
  )
}

/** The features a tag option changes: the ones it names, else the selected one */
function tagIdsOf(option: TaskOption, entity: EntityInfo | undefined): string[] {
  const named = tagTargetsOf(option).map(entityIdOfRef)
  if (named.length > 0) return named
  return entity ? [entity.id] : []
}

/** "This way" and its kin, for the selected feature beside an action */
function thisFeature(id: string): string {
  if (id.startsWith('n')) return m.tasks_this_node()
  if (id.startsWith('r')) return m.tasks_this_relation()
  return m.tasks_this_way()
}

/**
 * A feature an action is about. The selected one says "this way"; any other is its id (`w123`): the pointer on it
 * gives the feature the map's hover, a click selects it. Without `select` it is plain text.
 */
function FeatureChip({
  id,
  selected,
  unsure = false,
  select,
  hover,
}: {
  id: string
  selected: boolean
  /** The file does not say which of the task's features the option is for: it takes the selected one */
  unsure?: boolean
  select?: (selection: string | readonly string[] | null) => void
  hover?: (id: string | null) => void
}) {
  const chip = 'rounded-md px-1.5 py-0.5 text-xs'
  if (selected && unsure)
    return (
      <span
        data-testid={`tasks-feature-${id}`}
        data-selected="true"
        data-unsure="true"
        title={m.tasks_feature_unsure()}
        className={`${chip} bg-amber-100 font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-100`}
      >
        {m.tasks_selected_feature()}
      </span>
    )
  if (selected)
    return (
      <span
        data-testid={`tasks-feature-${id}`}
        data-selected="true"
        title={id}
        className={`${chip} bg-blue-100 font-medium text-blue-900 dark:bg-blue-950/60 dark:text-blue-100`}
      >
        {thisFeature(id)}
      </span>
    )
  const plain = `${chip} font-mono text-zinc-600 dark:text-zinc-300`
  if (!select) return <span className={`${plain} bg-zinc-950/5 dark:bg-white/10`}>{id}</span>
  return (
    <button
      type="button"
      data-testid={`tasks-feature-${id}`}
      onClick={() => {
        hover?.(null)
        select(id)
      }}
      onPointerEnter={() => hover?.(id)}
      onPointerLeave={() => hover?.(null)}
      onFocus={() => hover?.(id)}
      onBlur={() => hover?.(null)}
      className={`${plain} cursor-pointer bg-zinc-950/5 hover:bg-blue-100 hover:text-blue-900 focus-visible:outline-2 focus-visible:outline-blue-500 dark:bg-white/10 dark:hover:bg-blue-950/60 dark:hover:text-blue-100`}
    >
      {id}
    </button>
  )
}

/** What a new feature becomes, from its geometry */
function createdKind(task: Task, option: TaskOption): string {
  const geometry = createGeometryOf(task, option)
  if (geometry?.type === 'Point') return m.tasks_creates_point()
  if (geometry?.type === 'Polygon') return m.tasks_creates_area()
  return m.tasks_creates_line()
}

/** What an option offers now: shared by its card and the keys, which count the options that can be applied */
function optionState({
  option,
  entity,
  editor,
  appliedHere,
  taskDone,
}: {
  option: TaskOption
  entity?: EntityInfo
  editor: Editor
  appliedHere: boolean
  taskDone: boolean
}) {
  const action = actionOf(option)
  const lookup = (id: string) =>
    id === entity?.id ? entity : editor.history.staging.graph.hasEntity(id)
  // the features a tag option changes: the ones it names, else the selected one
  const tagIds = action === 'tag' ? tagIdsOf(option, entity) : []
  const tagged = tagIds.map(lookup)
  const loaded = tagged.flatMap((each) => (each ? [each] : []))
  // the diff of the selected one when it is among them, else of the first that still needs the change
  const shown =
    loaded.find((each) => each.id === entity?.id) ??
    loaded.find((each) => !isApplied(each.tags, option)) ??
    loaded[0]
  const before = action === 'tag' ? (shown?.tags ?? {}) : {}
  const operations = option.operations ?? []
  // an option with operations is applied when this session applied it: its shape cannot be read from the tags
  const applied =
    action === 'tag' && operations.length === 0
      ? loaded.length > 0 && loaded.every((each) => isApplied(each.tags, option))
      : appliedHere
  // why its operations cannot run on the features now (iD's sentence), asked on a copy of the graph
  const refusal =
    operations.length > 0 && loaded.length === tagIds.length
      ? operationsRefusal(editor.history.staging.graph, tagIds, operations, (operation) =>
          m.tasks_operation_not_for({ operation }),
        )
      : undefined
  // an option that adds, deletes or reshapes cannot tell from the data that it ran: on a done task it is not offered
  // again (a second Reverse would turn the way back); a tag option without operations can, and is
  const blocked = (action !== 'tag' || operations.length > 0) && !applied && taskDone
  const canApply = action !== 'tag' || (tagIds.length > 0 && loaded.length === tagIds.length)
  // its Apply button is there and enabled
  const ready = !applied && canApply && !blocked && refusal === undefined
  return { action, tagIds, before, operations, applied, refusal, blocked, canApply, ready, lookup }
}

function OptionCard({
  task,
  option,
  entity,
  editor,
  appliedHere,
  taskDone,
  onApply,
  context,
  onOsm,
  select,
  hover,
  keyRank,
  pending = false,
}: {
  task: Task
  option: TaskOption
  entity?: EntityInfo
  editor: Editor
  context: MarkdownContext
  onOsm?: OnOsmRef
  select?: (selection: string | readonly string[] | null) => void
  hover?: (id: string | null) => void
  /** A create or delete option this session applied (its edit has no state to compare with) */
  appliedHere: boolean
  /** A create or delete option of a done task is not offered: it would add or delete a second time */
  taskDone: boolean
  onApply: () => void
  /** Its place among the options Shift+A can apply (1 is the first), absent when it has none */
  keyRank?: number
  /** Shift+A has picked it and waits for the keys to pause */
  pending?: boolean
}) {
  const [open, setOpen] = useState(false)
  const { action, tagIds, before, operations, applied, refusal, blocked, canApply, lookup } =
    optionState({ option, entity, editor, appliedHere, taskDone })
  const changes = action === 'delete' ? [] : diffOption(before, option)
  // the features named beside the label: what a tag option changes, what a delete option deletes
  const named =
    action === 'tag'
      ? tagIds
      : action === 'delete'
        ? deleteTargetsOf(task, option).map(entityIdOfRef)
        : []
  const targets =
    action === 'delete'
      ? deleteTargetsOf(task, option).map((ref) => ({
          ref,
          entity: lookup(entityIdOfRef(ref)),
        }))
      : []
  const chips =
    named.length > 0 ? (
      <span className="flex max-w-1/2 shrink-0 flex-wrap justify-end gap-1">
        {named.map((id) => (
          <FeatureChip
            key={id}
            id={id}
            selected={id === entity?.id}
            // a tag option without osm on a task of several features: the file leaves the feature open
            unsure={
              action === 'tag' &&
              tagTargetsOf(option).length === 0 &&
              (task.properties.osm?.length ?? 0) > 1
            }
            select={select}
            hover={hover}
          />
        ))}
      </span>
    ) : null
  const description = option.description && (
    <Markdown text={option.description} context={context} onOsm={onOsm} />
  )

  if (applied)
    // done: folded to one row with the green check; unfolded it shows what the action did
    return (
      <li
        data-testid={`tasks-option-${option.id}`}
        data-action={action}
        data-applied="true"
        className="flex flex-col gap-1.5 rounded-lg bg-emerald-100/80 p-2.5 dark:bg-emerald-950/50"
      >
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            aria-expanded={open}
            data-testid={`tasks-applied-${option.id}`}
            title={m.tasks_applied()}
            onClick={() => setOpen(!open)}
            className="flex min-w-0 cursor-pointer items-start gap-1.5 text-left text-sm font-medium break-words focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <CheckCircleIcon
              aria-label={m.tasks_applied()}
              className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            />
            <span className="min-w-0">{option.label}</span>
            <DisclosureChevron open={open} className="mt-0.5" />
          </button>
          {chips}
        </div>
        {open && (
          <>
            {description}
            {action === 'create' && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {createdKind(task, option)}
              </p>
            )}
            {action === 'tag' && <TagDiff before={appliedBefore(before, option)} after={before} />}
          </>
        )}
      </li>
    )

  const button = canApply && !blocked && (
    <button
      type="button"
      data-testid={`tasks-apply-${option.id}`}
      onClick={onApply}
      disabled={refusal !== undefined}
      title={refusal ?? (keyRank === undefined ? undefined : applyKeyHint(keyRank))}
      aria-keyshortcuts={keyRank === 1 ? TASK_KEYS.apply : undefined}
      className={`inline-flex shrink-0 items-center gap-1.5 self-start ${action === 'delete' ? DANGER : PRIMARY}`}
    >
      {action === 'create'
        ? m.tasks_apply_create()
        : action === 'delete'
          ? m.tasks_apply_delete()
          : action === 'none'
            ? m.tasks_apply_none()
            : m.tasks_apply()}
      {keyRank !== undefined && (
        <ShortcutKey shortcut={TASK_KEYS.apply} times={keyRank} tone="on-color" />
      )}
    </button>
  )
  return (
    <li
      data-testid={`tasks-option-${option.id}`}
      data-action={action}
      data-pending={pending || undefined}
      className={`flex flex-col gap-1.5 rounded-lg p-2.5 ${TASKS_CARD} ${pending ? 'ring-2 ring-blue-500 dark:ring-blue-400' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm font-medium break-words">{option.label}</div>
        {chips}
      </div>
      {description}
      {action === 'create' && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{createdKind(task, option)}</p>
      )}
      {action === 'delete' && (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {m.tasks_deletes({ count: targets.length })}
          </p>
          <ul className="flex flex-col gap-1">
            {targets.map(({ ref, entity: target }) => (
              <li key={ref} className="flex flex-col gap-0.5 text-xs">
                <span className="font-mono">{ref}</span>
                {target ? (
                  <TagDiff before={target.tags} after={{}} />
                ) : (
                  <span className="text-zinc-500 dark:text-zinc-400">{m.tasks_not_loaded()}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {operations.length > 0 && (
        <p data-testid={`tasks-operations-${option.id}`} className="text-xs">
          <span className="text-zinc-500 dark:text-zinc-400">{m.tasks_operations()} </span>
          <span className="font-medium">
            {operations.map(({ op }) => operationLabel(op)).join(', ')}
          </span>
          {refusal !== undefined && (
            <span className="block text-red-700 dark:text-red-300">{refusal}</span>
          )}
        </p>
      )}
      {blocked && (
        <p
          data-testid={`tasks-done-${option.id}`}
          className="text-xs text-zinc-500 dark:text-zinc-400"
        >
          {m.tasks_reopen_to_apply()}
        </p>
      )}
      {changes.length > 0 ? (
        // the button beside the diff, so the change and its trigger read as one
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <TagDiff before={before} after={applyOption(before, option)} />
          </div>
          {button}
        </div>
      ) : (
        button
      )}
    </li>
  )
}

/**
 * What the tags looked like before a tag option that is applied now: its `set` keys gone, its `remove` keys there.
 * The removed values are not known any more, so they show as "…".
 */
function appliedBefore(
  tags: Readonly<Record<string, string>>,
  option: TaskOption,
): Record<string, string> {
  const before: Record<string, string> = { ...tags }
  for (const key of Object.keys(option.set ?? {})) delete before[key]
  for (const key of option.remove ?? []) before[key] = '…'
  return before
}
