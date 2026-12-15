import { ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid'
import { getLocale } from '@osm-editor-kit/maid-i18n'
import {
  osmChangesetUrl,
  osmObjectHistoryUrl,
  toLongOsmType,
} from '@osm-editor-kit/osm-editor-links'
import type { Absence } from './absence.ts'
import { m } from './messages.ts'
import type { TaskStatus } from './status.ts'

const PRIMARY =
  'cursor-pointer self-start rounded-lg bg-blue-600 px-2.5 py-1 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500'
const LINK =
  'inline-flex items-center gap-1 font-medium text-blue-700 underline decoration-blue-700/30 underline-offset-2 hover:decoration-blue-700 dark:text-blue-300 dark:decoration-blue-300/40 dark:hover:decoration-blue-300'

/** `w12` as the link package names it: `{ osmType: 'way', osmId: '12' }` */
function osmObject(id: string) {
  return { osmType: toLongOsmType(id[0] ?? ''), osmId: id.slice(1) }
}

/** The day of an API timestamp in the app's language, or undefined for one that is not a date */
function dayOf(timestamp: string | undefined): string | undefined {
  if (!timestamp) return undefined
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return undefined
  return date.toLocaleDateString(getLocale(), { dateStyle: 'medium' })
}

/**
 * Why a task's feature is not on the map, in place of "select the feature": deleted in OSM (who and when, links to
 * its history and the changeset that deleted it), not in OSM at all, or not loaded because of an error (with "Try
 * again"). The next step for a task whose features are all gone is to ignore it: the task can no longer be done on
 * them, and the ignored tasks go back to whoever made the list ("Copy ignored"), who can leave them out of the next
 * one. "Done" would claim a fix that nobody made, "Skip" would bring the task back for nothing. If something else
 * replaced the feature, the mapper sees that on the map, which already shows the task's place.
 */
export function AbsenceNotice({
  absent,
  status,
  website,
  several,
  onIgnore,
  onRetry,
}: {
  /** The task's elements that are not in the data, with why */
  absent: readonly { id: string; absence: Absence }[]
  status: TaskStatus
  /** The OSM website the links go to */
  website: string
  /** The task names more than one element: each line says which */
  several: boolean
  /** Shown when every element of the task is gone and the task is not handled yet */
  onIgnore?: () => void
  onRetry: (id: string) => void
}) {
  if (absent.length === 0) return null
  const handled = status === 'done' || status === 'ignored'
  const gone = absent.filter(
    ({ absence }) => absence.kind === 'deleted' || absence.kind === 'not-found',
  )
  return (
    <div
      data-testid="tasks-absence"
      role="status"
      className="flex flex-col gap-2 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-950 ring-1 ring-amber-600/20 ring-inset dark:bg-amber-950/40 dark:text-amber-100 dark:ring-amber-400/25"
    >
      {absent.map(({ id, absence }) => (
        <div
          key={id}
          data-testid={`tasks-absence-${id}`}
          data-kind={absence.kind}
          className="flex flex-col gap-1"
        >
          <p className={absence.kind === 'checking' ? '' : 'font-medium'}>
            {several && <span className="mr-1 font-mono text-xs">{id}</span>}
            {absence.kind === 'checking'
              ? m.tasks_gone_checking()
              : absence.kind === 'deleted'
                ? m.tasks_gone_deleted()
                : absence.kind === 'not-found'
                  ? m.tasks_gone_not_found()
                  : m.tasks_gone_failed({ reason: absence.reason })}
          </p>
          {absence.kind === 'deleted' && <Deletion id={id} absence={absence} website={website} />}
          {absence.kind === 'failed' && (
            <button
              type="button"
              data-testid={`tasks-absence-retry-${id}`}
              onClick={() => onRetry(id)}
              className={PRIMARY}
            >
              {m.tasks_gone_retry()}
            </button>
          )}
        </div>
      ))}
      {gone.length > 0 && !handled && (
        <p className="text-xs">
          {gone.some(({ absence }) => absence.kind === 'deleted')
            ? m.tasks_gone_advice()
            : m.tasks_gone_not_found_advice()}
        </p>
      )}
      {onIgnore && gone.length === absent.length && !handled && (
        <button
          type="button"
          data-testid="tasks-absence-ignore"
          onClick={onIgnore}
          className={PRIMARY}
        >
          {m.tasks_gone_ignore()}
        </button>
      )}
    </div>
  )
}

function Deletion({
  id,
  absence,
  website,
}: {
  id: string
  absence: Extract<Absence, { kind: 'deleted' }>
  website: string
}) {
  const day = dayOf(absence.timestamp)
  const history = osmObjectHistoryUrl(osmObject(id), website)
  return (
    <>
      {absence.user && day && (
        <p className="text-xs" data-testid={`tasks-absence-by-${id}`}>
          {m.tasks_gone_deleted_by({ user: absence.user, date: day })}
        </p>
      )}
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {history && (
          <a
            href={history}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`tasks-absence-history-${id}`}
            className={LINK}
          >
            {m.tasks_gone_history()}
            <ArrowTopRightOnSquareIcon aria-hidden="true" className="size-3.5" />
          </a>
        )}
        {absence.changeset !== undefined && (
          <a
            href={osmChangesetUrl(absence.changeset, website)}
            target="_blank"
            rel="noopener noreferrer"
            className={LINK}
          >
            {m.tasks_gone_changeset({ id: String(absence.changeset) })}
            <ArrowTopRightOnSquareIcon aria-hidden="true" className="size-3.5" />
          </a>
        )}
      </p>
    </>
  )
}

/** The short mark of a row whose task's feature is known to be gone, or nothing */
export function AbsenceMark({ absences }: { absences: readonly (Absence | undefined)[] }) {
  const kind = absences.some((each) => each?.kind === 'deleted')
    ? 'deleted'
    : absences.some((each) => each?.kind === 'not-found')
      ? 'not-found'
      : undefined
  if (!kind) return null
  const label = kind === 'deleted' ? m.tasks_row_deleted() : m.tasks_row_not_found()
  const hint = kind === 'deleted' ? m.tasks_row_deleted_hint() : m.tasks_row_not_found_hint()
  return (
    <span
      data-testid="tasks-row-absence"
      data-kind={kind}
      title={hint}
      className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
    >
      {label}
    </span>
  )
}
