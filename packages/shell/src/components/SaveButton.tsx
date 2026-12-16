import { ArrowUpTrayIcon, CheckIcon, ExclamationTriangleIcon } from '@heroicons/react/20/solid'
import { m } from '@osm-editor-kit/maid-i18n'
import { chooseAll, type Choice } from '@osm-editor-kit/maid-merge'
import {
  Flyout,
  notify,
  SemiComboField,
  SuggestTextarea,
  toolButtonClass,
  Tooltip,
  useFlyoutRequest,
} from '@osm-editor-kit/maid-ui'
import { osmcha2ChangesetUrl, osmchaChangesetUrl } from '@osm-editor-kit/osm-editor-links'
import { useQueryStates } from 'nuqs'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../auth'
import { CHANGESET_URL } from '../config'
import { featureName, saveBlocked } from '../save/blocked'
import { draftHashtags, linksOf, type Draft } from '../save/changeset-draft'
import { useChangesetDraft, useChangesetDraftActions } from '../save/changeset-draft-store'
import { changesetHistoryActions } from '../save/changeset-history-store'
import {
  commentSuggestions,
  hasSource,
  sourceChips,
  sourceField,
  sourceLabel,
  toggleSource,
} from '../save/changeset-suggestions'
import { changesetWarnings, COPYRIGHT_URL, type ChangesetWarning } from '../save/changeset-warnings'
import type { Question, Resolution } from '../save/conflicts'
import { summaryOf, type ChangeElement, type OsmChange } from '../save/osm-change'
import {
  applyConflict,
  conflictResolution,
  type ConflictSession,
  moduleChangesetSuggestion,
  pendingChange,
  SaveConflict,
  uploadEdits,
  uploadErrors,
} from '../save/save'
import { unsureUpload, useUnsureUpload } from '../save/unsure-upload'
import { useRecentChangesetValues } from '../save/use-recent-changesets'
import { useSelection } from '../selection'
import { useEngine, useShell } from '../shell-context'
import { stateParams } from '../url/params'

/** The changeset values a link can prefill (iD's hash parameters `comment`, `hashtags`, `source`) */
const linkParams = {
  comment: stateParams.comment,
  hashtags: stateParams.hashtags,
  source: stateParams.source,
}

/** Where to look at an uploaded changeset again, beside its page on OpenStreetMap (Tobias, 2026-11-26) */
const REVIEW_LINKS: readonly { label: string; url: (id: number | string) => string }[] = [
  { label: 'OSMCha', url: osmchaChangesetUrl },
  { label: 'OSMCha2', url: osmcha2ChangesetUrl },
]

/** The look of the changeset's text fields */
const FIELD =
  'w-full rounded-md border border-zinc-950/10 bg-white px-2 py-1.5 text-sm placeholder:text-zinc-400 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-white/10 dark:bg-zinc-950 dark:placeholder:text-zinc-500'

/** A chip that is one click: a recent source, filled when it is in the changeset's source */
const SOURCE_CHIP =
  'inline-flex h-6 max-w-full cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500'
const SOURCE_CHIP_OFF =
  'border-zinc-950/15 text-zinc-700 hover:bg-zinc-950/5 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/10'
const SOURCE_CHIP_ON =
  'border-blue-600/40 bg-blue-600/10 font-medium text-blue-800 hover:bg-blue-600/20 dark:border-blue-400/40 dark:bg-blue-400/15 dark:text-blue-200 dark:hover:bg-blue-400/25'

/** What the panel shows before the draft starts (a single frame, see `SavePanel`) */
const NO_DRAFT: Draft = { comment: '' }

export const LISTED = 12

/** Marks where the changeset links go in the message of a successful upload */
const CHANGESETS_HERE = '\u0000'

export function describe(element: ChangeElement) {
  const tags = Object.entries(element.tags)
  const main = tags.find(([key]) => key !== 'name' && !key.includes(':'))
  const what = element.tags.name ?? (main ? `${main[0]}=${main[1]}` : m.shell_save_no_tags())
  return element.id < 0
    ? m.shell_save_element_new({ type: element.type, what })
    : m.shell_save_element({ type: element.type, id: element.id, what })
}

/** One line of a change list: what happened ("Created", "Changed", "Deleted") and the element */
export type ChangeRow = readonly [kind: string, element: ChangeElement]

/** The rows of an upload: created, then changed, then deleted, as the save flyout lists them */
export function rowsOf(change: OsmChange): ChangeRow[] {
  return [
    ...change.create.map((e) => [m.shell_save_created(), e] as const),
    ...change.modify.map((e) => [m.shell_save_changed(), e] as const),
    ...change.delete.map((e) => [m.shell_save_deleted(), e] as const),
  ]
}

/**
 * The list of changed elements: the kind, then the element as `describe` writes it. `limit` lists
 * that many rows and counts the rest; `icon` puts a symbol before each element.
 */
export function ChangeRows(props: {
  rows: readonly ChangeRow[]
  limit?: number
  className?: string
  icon?: (element: ChangeElement) => ReactNode
}) {
  const { rows, limit = LISTED, icon } = props
  const className =
    props.className ??
    'max-h-44 overflow-y-auto rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-white/5'
  return (
    <ul className={className}>
      {rows.slice(0, limit).map(([kind, element]) => (
        <li key={`${element.type}${element.id}`} className="flex gap-2 py-0.5">
          <span className="w-14 shrink-0 font-medium text-zinc-500 dark:text-zinc-400">{kind}</span>
          {icon?.(element)}
          <span className="min-w-0 truncate font-mono">{describe(element)}</span>
        </li>
      ))}
      {rows.length > limit && (
        <li className="py-0.5 text-zinc-500 dark:text-zinc-400">
          {m.shell_save_and_more({ count: rows.length - limit })}
        </li>
      )}
    </ul>
  )
}

/** The warnings under a field that names a product OSM must not copy from. They never block the upload. */
function Warnings(props: { id: string; items: readonly ChangesetWarning[] }) {
  if (props.items.length === 0) return null
  return (
    <ul id={props.id} className="flex flex-col gap-1 text-xs text-amber-700 dark:text-amber-300">
      {props.items.map((warning) => (
        <li key={warning.id} className="flex gap-1.5">
          <ExclamationTriangleIcon aria-hidden="true" className="mt-px size-4 shrink-0" />
          <span>
            {warning.text}{' '}
            <a className="underline" href={COPYRIGHT_URL} target="_blank" rel="noopener noreferrer">
              {m.shell_save_copyright()}
            </a>
          </span>
        </li>
      ))}
    </ul>
  )
}

/** What a question is about, in words: the tag, the position, the nodes, the members, or the deletion */
function partLabel(question: Question) {
  switch (question.kind) {
    case 'tag':
      return m.shell_save_conflict_part_tag({ key: question.key })
    case 'position':
      return m.shell_save_conflict_part_position({ metres: question.metres })
    case 'nodes':
      return m.shell_save_conflict_part_nodes()
    case 'members':
      return m.shell_save_conflict_part_members()
    case 'existence':
      return m.shell_save_conflict_part_existence()
  }
}

/** The value one side has, for the questions that have one to show */
function sideValue(question: Question, side: Choice) {
  if (question.kind === 'tag') return question[side] ?? m.shell_save_conflict_none()
  if (question.kind === 'existence')
    return question[side] === 'deleted'
      ? m.shell_save_conflict_deleted()
      : m.shell_save_conflict_edited()
  return undefined
}

/** What the merge did by itself, as a sentence (the merge core's note codes) */
function noteText(note: Resolution['notes'][number]) {
  const values = note.values ?? {}
  switch (note.code) {
    case 'server_tags':
      return m.shell_save_conflict_note_server_tags({ keys: String(values.keys ?? '') })
    case 'server_moved':
      return m.shell_save_conflict_note_server_moved({ metres: Number(values.metres ?? 0) })
    case 'moved_close':
      return m.shell_save_conflict_note_moved_close({ metres: Number(values.metres ?? 0) })
    case 'server_nodes':
      return m.shell_save_conflict_note_server_nodes()
    case 'nodes_merged':
      return m.shell_save_conflict_note_nodes_merged()
    case 'server_members':
      return m.shell_save_conflict_note_server_members()
    case 'deleted_on_server':
      return m.shell_save_conflict_note_deleted_on_server()
    case 'already_deleted':
      return m.shell_save_conflict_note_already_deleted()
  }
}

const SIDE_BUTTON =
  'min-w-0 flex-1 cursor-pointer truncate rounded-md border px-2 py-1 text-left text-xs focus-visible:outline-2 focus-visible:outline-blue-500'

/**
 * A save that met a conflict (save/conflicts.ts): what the merge did by itself, and a question for each part both
 * sides changed, answered with "Mine" or "Server", or all at once. Nothing is written until the upload button.
 */
function ConflictPanel(props: {
  resolution: Resolution
  choices: Readonly<Record<string, Choice>>
  onChoices: (choices: Record<string, Choice>) => void
}) {
  const { resolution, choices, onChoices } = props
  const { questions, notes } = resolution
  return (
    <section
      data-testid="save-conflict"
      className="flex flex-col gap-2 rounded-lg border border-amber-600/30 bg-amber-50 p-3 text-xs dark:border-amber-400/30 dark:bg-amber-400/10"
    >
      <p className="font-medium text-amber-900 dark:text-amber-100">
        {m.shell_save_conflict_title()}
      </p>
      {notes.length > 0 && (
        <div>
          <p className="font-medium">{m.shell_save_conflict_merged()}</p>
          <ul data-testid="save-conflict-notes" className="list-disc pl-4">
            {notes.map((note) => (
              <li key={`${note.element}-${note.code}`}>
                {featureName(note.element)}: {noteText(note)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {questions.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="font-medium">{m.shell_save_conflict_questions()}</p>
          <ul className="flex flex-col gap-2">
            {questions.map((question) => (
              <li key={question.id} data-testid="save-conflict-question" data-id={question.id}>
                <p>
                  <span className="font-mono">{featureName(question.element)}</span>:{' '}
                  {partLabel(question)}
                </p>
                <div role="group" aria-label={partLabel(question)} className="mt-1 flex gap-1.5">
                  {(['mine', 'theirs'] as const).map((side) => {
                    const on = choices[question.id] === side
                    const value = sideValue(question, side)
                    const name =
                      side === 'mine'
                        ? m.shell_save_conflict_mine()
                        : m.shell_save_conflict_theirs()
                    return (
                      <button
                        key={side}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onChoices({ ...choices, [question.id]: side })}
                        className={`${SIDE_BUTTON} ${on ? SOURCE_CHIP_ON : SOURCE_CHIP_OFF}`}
                      >
                        {value === undefined ? name : `${name}: ${value}`}
                      </button>
                    )
                  })}
                </div>
              </li>
            ))}
          </ul>
          <div className="flex gap-1.5">
            {(['mine', 'theirs'] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => onChoices(chooseAll(questions, side))}
                className={`${SOURCE_CHIP} ${SOURCE_CHIP_OFF}`}
              >
                {side === 'mine'
                  ? m.shell_save_conflict_all_mine()
                  : m.shell_save_conflict_all_theirs()}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

/**
 * The inside of the save flyout: what changed, the changeset comment, and the upload. A successful
 * upload closes the flyout (`onSaved`), and the toast tells the changeset. A failure stays here.
 */
function SavePanel(props: {
  uploading: boolean
  onUploading: (uploading: boolean) => void
  onSaved: () => void
}) {
  const shell = useShell()
  const { config, editor } = shell
  const { uploading, onUploading, onSaved } = props
  const auth = useAuth()
  const { select } = useSelection()
  // the changeset's comment, hashtags and source: a draft that starts when the flyout opens (SaveButton, changeset-draft-store.ts)
  const draft = useChangesetDraft() ?? NO_DRAFT
  const {
    edit: editDraft,
    commit: commitDraftFields,
    reset: resetDraft,
  } = useChangesetDraftActions()
  const [failure, setFailure] = useState<string>()
  // a conflict of the last upload, and the answers to its questions so far (save/conflicts.ts)
  const [conflict, setConflict] = useState<{
    session: ConflictSession
    choices: Record<string, Choice>
  }>()
  const unsure = useUnsureUpload()
  const noteId = useId()
  const commentId = useId()
  const sourceId = useId()
  const warningsId = useId()
  // what the person uploaded with before, and their recent changesets on the server (as iD's comment and source lists)
  const recent = useRecentChangesetValues()
  const sourceInput = sourceField(editor.presets?.field('source'), recent.sources)
  const warnings = changesetWarnings(draft)
  // read again after every edit
  const change = useEngine(() => pendingChange(editor))
  // the OSM API limits on what is changed: a tag too long for the API blocks the upload
  const errors = useEngine(() => uploadErrors(editor))
  const blocked = saveBlocked({
    source: config.source,
    mockUpload: config.mockUpload,
    loggedIn: auth.user !== undefined,
    errors,
    unsure,
  })
  // read again after every edit, so that an edit made meanwhile is merged as it is now
  const resolution = useEngine(() =>
    conflict ? conflictResolution(editor, conflict.session, conflict.choices) : undefined,
  )
  const toOsm = config.loginServer === 'osm'
  const rows = rowsOf(change)
  const hashtags = draftHashtags(draft)

  // a message about this form: the block, or the failed upload. It stays here, next to the button.
  const note = blocked ?? failure
  /** Uploads; a conflict without questions is merged and uploaded again once by itself, else the panel asks */
  function upload(known: ConflictSession['known'] | undefined, retried: boolean) {
    onUploading(true)
    setFailure(undefined)
    uploadEdits(shell, draft, known).then(
      ({ changesets, selection }) => {
        onUploading(false)
        // the comment and the sources are offered again next time
        changesetHistoryActions.remember(draft)
        // the next changeset starts again from the links (iD's clearSaved and flush)
        resetDraft()
        onSaved()
        // the features have the ids the server gave them: the URL and the selection follow
        select(selection)
        if (changesets.length === 0) {
          notify.done(m.shell_save_conflict_nothing_left())
          return
        }

        // the one message of a success: a toast, with the changesets linked. The links stand where the
        // message has its `{changesets}`: the text before and after them is the message split there
        const sentence = (toOsm ? m.shell_save_done_osm : m.shell_save_done_dev)({
          count: changesets.length,
          changesets: CHANGESETS_HERE,
        }).split(CHANGESETS_HERE)
        notify.done(
          <>
            {sentence[0]}
            {changesets.map((id, i) => (
              <span key={id}>
                {i > 0 && ', '}
                <a
                  className="font-medium underline"
                  href={`${CHANGESET_URL[config.loginServer]}${id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {id}
                </a>
              </span>
            ))}
            {sentence[1]}
            {/* review tools read OpenStreetMap only, not the development server */}
            {toOsm && (
              <span className="mt-1 flex flex-wrap gap-x-3">
                {changesets.flatMap((id) =>
                  REVIEW_LINKS.map(({ label, url }) => (
                    <a
                      key={`${label}-${id}`}
                      className="font-medium underline"
                      href={url(id)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {changesets.length === 1 ? label : `${label} ${id}`}
                    </a>
                  )),
                )}
              </span>
            )}
          </>,
          // the changeset link is worth opening later: it stays, and closes with its ×
          { lasting: true },
        )
      },
      (error: unknown) => {
        onUploading(false)
        if (error instanceof SaveConflict) {
          const { session } = error
          if (!retried && conflictResolution(editor, session, {}).questions.length === 0) {
            applyConflict(editor, session, {})
            upload(session.known, true)
            return
          }
          setConflict({ session, choices: {} })
          return
        }
        setFailure(error instanceof Error ? error.message : m.shell_save_upload_failed())
      },
    )
  }

  return (
    <form
      className="flex flex-col gap-3 p-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (blocked || uploading || rows.length === 0 || !draft.comment.trim()) return
        if (conflict) {
          // the answers and what the merge did by itself, as one undo step; then the upload goes again
          if (!applyConflict(editor, conflict.session, conflict.choices)) return
          setConflict(undefined)
          upload(conflict.session.known, true)
        } else upload(undefined, false)
      }}
    >
      <div>
        <h2 className="text-base font-semibold">{m.topbar_save_edits()}</h2>
        <p className="text-zinc-500 dark:text-zinc-400">
          {rows.length === 0 ? m.shell_save_nothing_yet() : summaryOf(change)}
        </p>
      </div>
      {rows.length > 0 && <ChangeRows rows={rows} />}
      {/* what modules add to the upload (`changeset.tags` with a component): MapRoulette's tasks */}
      {editor
        .registry('changeset.tags')
        .list()
        .map((item) => item.component && <item.component key={item.id} editor={editor} />)}
      {conflict && resolution && (
        <ConflictPanel
          resolution={resolution}
          choices={conflict.choices}
          onChoices={(choices) => setConflict({ ...conflict, choices })}
        />
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={commentId} className="font-medium">
          {m.shell_save_comment_label()}
        </label>
        <SuggestTextarea
          id={commentId}
          label={m.shell_save_recent_comments()}
          rows={3}
          maxLength={255}
          value={draft.comment}
          suggestions={commentSuggestions(recent.comments, draft.comment)}
          onChange={(comment) => editDraft({ comment })}
          onBlur={() => commitDraftFields(Date.now())}
          placeholder={m.shell_save_comment_placeholder()}
          className={FIELD}
          describedBy={warnings.comment.length > 0 ? `${warningsId}-comment` : undefined}
        />
        {hashtags && (
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {m.shell_save_hashtags({ hashtags })}
          </span>
        )}
        <Warnings id={`${warningsId}-comment`} items={warnings.comment} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={sourceId} className="font-medium">
          {m.shell_save_source()}
        </label>
        <SemiComboField
          id={sourceId}
          field={sourceInput}
          tags={draft.source === undefined ? {} : { source: draft.source }}
          onChange={(_key, source) => {
            editDraft({ source })
            commitDraftFields(Date.now())
          }}
        />
        {recent.sources.length > 0 && (
          <div
            role="group"
            aria-label={m.shell_save_recent_sources()}
            className="flex flex-wrap gap-1.5"
          >
            {sourceChips(recent.sources).map((value) => {
              const on = hasSource(draft.source, value)
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={on}
                  title={value}
                  onClick={() => {
                    editDraft({ source: toggleSource(draft.source, value) })
                    commitDraftFields(Date.now())
                  }}
                  className={`${SOURCE_CHIP} ${on ? SOURCE_CHIP_ON : SOURCE_CHIP_OFF}`}
                >
                  {on && <CheckIcon aria-hidden="true" className="-ml-1 size-3.5 shrink-0" />}
                  <span className="min-w-0 truncate">{sourceLabel(sourceInput, value)}</span>
                </button>
              )
            })}
          </div>
        )}
        <Warnings id={`${warningsId}-source`} items={warnings.source} />
      </div>
      <button
        type="submit"
        disabled={
          blocked !== undefined ||
          uploading ||
          rows.length === 0 ||
          !draft.comment.trim() ||
          (resolution !== undefined && !resolution.complete)
        }
        aria-describedby={note ? noteId : undefined}
        className="w-full cursor-pointer rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 enabled:hover:bg-blue-500 disabled:cursor-default disabled:opacity-50"
      >
        {uploading
          ? m.shell_save_uploading()
          : conflict
            ? m.shell_save_conflict_upload()
            : toOsm
              ? m.shell_save_upload_osm()
              : m.shell_save_upload_dev()}
      </button>
      {note && (
        <p id={noteId} role="status" className="text-xs text-amber-700 dark:text-amber-300">
          {note}
        </p>
      )}
      {unsure && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <a
            className="font-medium underline"
            href={`${CHANGESET_URL[config.loginServer].replace(/changeset\/$/, '')}user/${encodeURIComponent(auth.user ?? '')}/history`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {m.shell_save_unsure_changesets()}
          </a>
          <button
            type="button"
            onClick={unsureUpload.clear}
            className={`${SOURCE_CHIP} ${SOURCE_CHIP_OFF}`}
          >
            {m.shell_save_unsure_checked()}
          </button>
        </div>
      )}
    </form>
  )
}

/** The top bar's save button: shows that there are edits and opens the save flyout */
export function SaveButton() {
  const { editor } = useShell()
  // iD reads the address's comment, hashtags and source once, at load, and removes them from it (behavior/hash.js)
  const [links, setLinks] = useQueryStates(linkParams, { history: 'replace' })
  const { readLinks, open: openDraft } = useChangesetDraftActions()
  // read once, at the first render of the page: later changes of the address are not read again
  const linksRead = useRef(false)
  useEffect(
    function readAddressLinks() {
      if (linksRead.current) return
      linksRead.current = true
      readLinks(linksOf(links))
      if (links.comment !== null || links.hashtags !== null || links.source !== null) {
        void setLinks({ comment: null, hashtags: null, source: null })
      }
    },
    [links, readLinks, setLinks],
  )
  const hasChanges = useEngine(() => editor.history.hasChanges())
  const [open, setOpen] = useState(false)
  // while an upload runs the flyout cannot close, so its panel stays and no second upload can start
  const [uploading, setUploading] = useState(false)
  useEffect(
    function warnBeforeClosingWhileUploading() {
      if (!uploading) return
      // an open changeset would be left behind if the tab closed now, so the browser asks first
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        event.preventDefault()
      }
      window.addEventListener('beforeunload', onBeforeUnload)
      return () => window.removeEventListener('beforeunload', onBeforeUnload)
    },
    [uploading],
  )
  const change = (next: boolean) => {
    if (uploading) return
    // the draft starts when the flyout is opened, once per opening (iD's initChangeset), not on each render
    // a module may suggest the comment and the source (`changeset.tags`: a loaded osmChange file says where it
    // came from)
    if (next) openDraft(Date.now(), moduleChangesetSuggestion(editor))
    setOpen(next)
  }
  // the palette opens the form
  useFlyoutRequest('save', () => {
    if (hasChanges) change(true)
  })
  const auth = useAuth()
  // Nobody can save before logging in, so the button is not shown then (the hooks above stay: the address links are read either way)
  if (auth.user === undefined) return null
  return (
    <Tooltip
      label={hasChanges ? m.topbar_save_edits() : m.topbar_nothing_to_save()}
      placement="bottom"
      disabled={!hasChanges}
    >
      <Flyout
        label={m.topbar_save_edits()}
        placement="bottom-end"
        className="w-[26rem]"
        open={open}
        onOpenChange={change}
        trigger={
          <button type="button" disabled={!hasChanges} className={toolButtonClass(true)}>
            <ArrowUpTrayIcon aria-hidden="true" className="size-5" />
            <span className="max-sm:sr-only">{m.topbar_save()}</span>
            {hasChanges && (
              // on the corner, so the button keeps its width when the dot comes and goes
              <span
                aria-label={m.shell_save_unsaved_edits()}
                className="absolute -top-1 -right-1 size-2.5 rounded-full bg-blue-600 ring-2 ring-white dark:ring-zinc-900"
              />
            )}
          </button>
        }
      >
        <SavePanel
          uploading={uploading}
          onUploading={setUploading}
          onSaved={() => {
            setOpen(false)
          }}
        />
      </Flyout>
    </Tooltip>
  )
}
