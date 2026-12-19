import type { Editor } from '@osm-editor-kit/maid-core'
import { getLocale, m } from '@osm-editor-kit/maid-i18n'
import { type Choice, isGone, type State } from '@osm-editor-kit/maid-merge'
import { discardedTags } from '@osm-editor-kit/maid-presets'
import {
  applyOverrides,
  createValidator,
  osmApiLimits,
  type Issue,
} from '@osm-editor-kit/maid-validation'
import '../hooks'
import { CHANGESET_URL } from '../config'
import { imageryOnMap } from '../imagery-used'
import { overridesFromSearch } from '../modules/validation'
import { clearIgnoredIssues } from '../modules/validation-ignored'
import type { Shell } from '../shell'
import { PRODUCT_NAME } from '../version'
import {
  assignedIds,
  changesetsOf,
  REPLICATION_DELAY_MS,
  selectionAfterUpload,
} from './after-upload'
import { errorSentence } from './blocked'
import type { ChangesetSuggestion, Draft } from './changeset-draft.ts'
import {
  adjustForServer,
  type ApiElement,
  conflictInputs,
  idsToCheck,
  isVersionConflict,
  mergeAction,
  multiFetchUrls,
  type Resolution,
  resolveConflicts,
  serverStates,
} from './conflicts'
import { changesetTags, createdByValue, toOsmChange, type OsmChange } from './osm-change'
import { outcomeUnknown, unsureUpload } from './unsure-upload'

/**
 * The errors the upload would meet: the OSM API limits rule on what is created or changed. It runs
 * on the values as the person made them. clean-tags.ts never cuts a value, but it adds a space after
 * each ';' in opening hours, which this check does not count. Deleted entities carry no tags to check.
 */
export function uploadErrors(editor: Editor, search = globalThis.location?.search ?? ''): Issue[] {
  const changes = editor.history.changes()
  const ids = [...changes.created, ...changes.modified].map((entity) => entity.id)
  const validator = createValidator([osmApiLimits])
  validator.validate(editor.history.stable.graph, ids, [])
  // a link's validation levels apply here too, as in iD (its validator applies them to every issue)
  return applyOverrides(validator.issues(), overridesFromSearch(search)).filter(
    (issue) => issue.severity === 'error',
  )
}

/** What would be uploaded now */
export function pendingChange(editor: Editor) {
  // tags that editors agree never to upload (the tagging schema's list) are left out
  return toOsmChange(editor.history.changes(), discardedTags)
}

/**
 * Uploads the edits as one changeset to the server of the data: OpenStreetMap or its development server
 * (`config.loginServer`, the server `auth` is logged in to), or the mock's upload trial. Only ever called from a
 * person's click (AGENTS.md, core rule 1). A conflict (someone changed an element since it was loaded) rejects with a
 * `SaveConflict` that holds the server's current states (conflicts.ts); nothing is forgotten. `known` are those states
 * after the conflict was resolved: the upload leaves out what the server has already (`adjustForServer`). An upload
 * without an answer marks the outcome unknown (unsure-upload.ts).
 *
 * After a successful upload the editor starts again from the server, as iD and Rapid do: the history
 * is reset (its undo steps are gone, and a running journal clears the stored edits by itself, see
 * packages/journal), and the map loads the view again, after a short wait for the server's replication.
 * The new ids and versions come from the server's answer, so nothing old is sent a second time.
 * Resolves with the changesets (one, unless the upload was chunked) and the selection as the server
 * knows it now, which the caller shows.
 */
/** The tags modules add to the changeset (`changeset.tags`), in module order: a later module's key wins */
export function moduleChangesetTags(editor: Editor) {
  return Object.assign(
    {},
    ...editor
      .registry('changeset.tags')
      .list()
      .map((item) => item.tags?.() ?? {}),
  ) as Record<string, string>
}

/** The comment and the source the first module that has one suggests for the save form (`changeset.tags`) */
export function moduleChangesetSuggestion(editor: Editor): ChangesetSuggestion {
  const suggestion: ChangesetSuggestion = {}
  for (const item of editor.registry('changeset.tags').list()) {
    suggestion.comment ??= item.comment?.() || undefined
    suggestion.source ??= item.source?.() || undefined
  }
  return suggestion
}

export async function uploadEdits(
  shell: Pick<Shell, 'id' | 'config' | 'editor' | 'auth' | 'engine' | 'version'>,
  draft: Draft,
  known?: ReadonlyMap<string, State>,
) {
  const { id, config, editor, auth, engine, version } = shell
  if (config.source === 'mock' && !config.mockUpload) throw new Error(m.shell_save_server_only())
  const [first] = uploadErrors(editor)
  if (first !== undefined) throw new Error(errorSentence(first))
  const change = known ? adjustForServer(pendingChange(editor), known) : pendingChange(editor)
  // created_by names the editor and its build, the same for every app; theme names the app, host the deployment
  // (a fork's too) and locale the language, as MapComplete writes them (ADR 0024)
  const createdBy = createdByValue(PRODUCT_NAME, version)
  const about = {
    theme: id,
    host: typeof location === 'undefined' ? undefined : `${location.origin}${location.pathname}`,
    locale: getLocale(),
  }
  const OSM = await auth.api()
  // the element shape is osm-api's, without the read-only attributes the server sets itself
  type Diff = Parameters<typeof OSM.uploadChangeset>[1]
  // the imagery on the map now, as iD's imagery_used (the background first)
  const tags = changesetTags(
    draft,
    createdBy,
    imageryOnMap(editor).used,
    moduleChangesetTags(editor),
    about,
  )
  if (change.create.length + change.modify.length + change.delete.length === 0) {
    // the merge left nothing of these edits that the server does not have: nothing to send, start again from it
    const selection = engine.selection
    editor.history.reset()
    clearIgnoredIssues()
    engine.reloadAfterUpload(selection, 0)
    return { changesets: [] as number[], selection }
  }
  let result: Awaited<ReturnType<typeof OSM.uploadChangeset>>
  try {
    result = await OSM.uploadChangeset(tags, change as unknown as Diff)
  } catch (error) {
    if (isVersionConflict(error)) throw new SaveConflict(await readConflicts(shell, change))
    if (outcomeUnknown(error)) unsureUpload.mark()
    throw error
  }
  unsureUpload.clear()
  const selection = selectionAfterUpload(engine.selection, change, assignedIds(result))
  editor.history.reset()
  // ignored warnings belong to the edits that were just sent (as in iD)
  clearIgnoredIssues()
  engine.reloadAfterUpload(selection, REPLICATION_DELAY_MS)
  const changesets = changesetsOf(result)
  // modules let go of what they kept about the uploaded edits (hooks.ts)
  editor.hooks.run('changeset.uploaded', changesets, {
    comment: tags.comment ?? draft.comment,
    server: config.loginServer,
    user: auth.getState().user,
    changesetUrl: (id) => `${CHANGESET_URL[config.loginServer]}${id}`,
  })
  return { changesets, selection }
}

/** What a save conflict needs to be resolved: the server's current states of everything the upload changed */
export type ConflictSession = { readonly known: ReadonlyMap<string, State> }

/** The upload met a conflict: the flyout asks the questions and then uploads again (SaveButton.tsx) */
export class SaveConflict extends Error {
  readonly session: ConflictSession
  constructor(session: ConflictSession) {
    super(m.shell_save_conflict_title())
    this.name = 'SaveConflict'
    this.session = session
  }
}

/**
 * Reads the current versions of every element the upload changes or deletes (the API's multi fetch, which answers a
 * deleted one with `visible: false`), and loads the nodes of the server's ways that the editor lacks, so that a merged
 * way can use them. Loading is no edit: they go into the base, as when the map loads.
 */
export async function readConflicts(
  { config, editor, engine }: Pick<Shell, 'config' | 'editor' | 'engine'>,
  change: OsmChange,
): Promise<ConflictSession> {
  const read = async (urls: string[]) => {
    const elements: ApiElement[] = []
    for (const url of urls) {
      const response = await editor.fetch(url)
      if (!response.ok) throw new Error(m.shell_save_conflict_unread({ status: response.status }))
      elements.push(...((await response.json()) as { elements: ApiElement[] }).elements)
    }
    return elements
  }
  const known = serverStates(await read(multiFetchUrls(config.apiUrl, idsToCheck(change))))
  const graph = editor.history.staging.graph
  const missing = new Set<number>()
  for (const state of known.values())
    if (!isGone(state) && state.type === 'way')
      for (const ref of state.nodes ?? []) if (!graph.hasEntity(`n${ref}`)) missing.add(ref)
  if (missing.size > 0) {
    const nodes = await read(
      multiFetchUrls(config.apiUrl, { node: [...missing], way: [], relation: [] }),
    )
    engine.merge(nodes.filter((node) => node.visible !== false) as never)
  }
  return { known }
}

/** The merges of a conflict with the answers so far, against the editor as it is now */
export function conflictResolution(
  editor: Editor,
  session: ConflictSession,
  choices: Readonly<Record<string, Choice>>,
): Resolution {
  return resolveConflicts(conflictInputs(editor.history, session.known), choices)
}

/**
 * Writes a resolved conflict into the editor as one undo step: everything the merge did by itself and every answer.
 * Returns false, writing nothing, while a question has no answer.
 */
export function applyConflict(
  editor: Editor,
  session: ConflictSession,
  choices: Readonly<Record<string, Choice>>,
) {
  const resolution = conflictResolution(editor, session, choices)
  if (!resolution.complete) return false
  if (resolution.merges.length === 0) return true
  editor.history.perform(mergeAction(resolution, editor.context))
  editor.history.commit({ annotation: m.shell_save_conflict_undo(), selectedIDs: [] })
  return true
}
