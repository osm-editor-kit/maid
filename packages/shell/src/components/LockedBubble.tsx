import { EyeSlashIcon, PencilIcon, XMarkIcon } from '@heroicons/react/16/solid'
import { m } from '@osm-editor-kit/maid-i18n'
import { filterLabel } from '@osm-editor-kit/maid-ui'
import { useEffect, useRef, useState } from 'react'
import { closeLockedBubble, useLockedBubble } from '../locked-bubble'
import { useSelection } from '../selection'
import { useEngine, useShell } from '../shell-context'
import { useFilterChange } from './FilterButton'
import { geometryLabel } from './geometry-label'
import { PresetIcon } from './PresetIcon'

/** How many tags the bubble lists before "n more tags" */
const TAGS_SHOWN = 8
/** The bubble sits below and to the right of the click, so it does not cover the feature at the pointer */
const OFFSET = { x: 12, y: 12 }
const BUTTON =
  'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-zinc-900 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-100 dark:hover:bg-zinc-700'

/**
 * The bubble of a read-only feature (locked-bubble.ts): its preset, name, the filter that locks it and its tags, with
 * three ways on: edit it once (engine.unlockOnce: until it leaves the selection), make its filter editable, or hide its
 * filter. Opened by a click or a tap on the feature; Escape, a click elsewhere, a move of the map, a selection or a mode closes it.
 * Keyboard: the first button has the focus when it opens, Tab walks the buttons, Escape closes it.
 */
export function LockedBubble() {
  const { engine } = useShell()
  const bubble = useLockedBubble()
  const { select } = useSelection()
  const changeFilter = useFilterChange()
  const first = useRef<HTMLButtonElement>(null)
  // "n more tags" was chosen for this bubble; a new bubble starts short again
  const [allFor, setAllFor] = useState<typeof bubble>(null)
  const showAll = bubble !== null && allFor === bubble
  // the entity and its filter, read again when the data or the filters change. None once the bubble is out of date: the
  // feature is no longer read-only (its filter changed in the panel, it was opened), something got selected (search, the
  // list, the URL) or a mode started (drawing, moving)
  const info = useEngine((e) => {
    if (!bubble) return null
    if (!e.isLockedFeature(bubble.id) || e.selected().length > 0 || e.mode !== 'browse') return null
    const entity = e.entity(bubble.id)
    if (!entity) return null
    return {
      entity,
      filter: e.filters.filterOf(entity.tags, entity.geometry, e.filterParents(entity.id)),
    }
  })
  const stale = bubble !== null && info === null
  useEffect(
    function closeAnOutOfDateBubble() {
      if (stale) closeLockedBubble()
    },
    [stale],
  )

  useEffect(() => {
    if (!bubble) return
    first.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      closeLockedBubble()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [bubble])

  const map = engine.map
  if (!bubble || !info || !map) return null
  const { entity, filter } = info
  const box = map.getCanvas().getBoundingClientRect()
  const point = map.project([bubble.lon, bubble.lat])
  const tags = Object.entries(entity.tags).sort(([a], [b]) => a.localeCompare(b))
  const shown = showAll ? tags : tags.slice(0, TAGS_SHOWN)
  const title = entity.tags.name ?? entity.preset?.name ?? geometryLabel(entity.geometry)
  const filterName = filter ? filterLabel(filter) : ''

  return (
    <div
      role="dialog"
      aria-label={m.shell_locked_label()}
      data-locked-bubble
      className="fixed z-40 w-72 rounded-lg bg-white p-2 text-zinc-900 shadow-lg ring-1 ring-zinc-950/10 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-white/10"
      // below and right of the click; in the lower half above it, near the right edge left of it, so it stays whole
      style={{
        left:
          point.x > box.width - 320
            ? box.left + point.x - OFFSET.x - 288
            : box.left + point.x + OFFSET.x,
        top: box.top + point.y + (point.y > box.height / 2 ? -OFFSET.y : OFFSET.y),
        transform: point.y > box.height / 2 ? 'translateY(-100%)' : undefined,
      }}
    >
      <div className="flex items-start gap-2 px-1 pt-1">
        <PresetIcon
          icon={entity.preset?.icon}
          className="mt-0.5 size-5 shrink-0 fill-zinc-700 dark:fill-zinc-200"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
            {entity.tags.name && entity.preset?.name ? `${entity.preset.name} · ` : ''}
            {entity.id}
          </p>
        </div>
        <button
          type="button"
          aria-label={m.shell_locked_close()}
          className="cursor-pointer rounded-sm p-0.5 text-zinc-500 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:text-white"
          onClick={closeLockedBubble}
        >
          <XMarkIcon className="size-4" aria-hidden />
        </button>
      </div>
      {filter && (
        <p className="mx-1 mt-2 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          {m.shell_locked_reason({ filter: filterName })}
        </p>
      )}
      <dl className="mx-1 mt-2 max-h-40 overflow-auto font-mono text-xs">
        {shown.map(([key, value]) => (
          <div key={key} className="flex gap-1">
            <dt className="shrink-0 text-zinc-500 dark:text-zinc-400">{key}=</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {!showAll && tags.length > TAGS_SHOWN && (
        <button
          type="button"
          className="mx-1 mt-1 cursor-pointer text-xs text-blue-600 hover:underline dark:text-blue-400"
          onClick={() => setAllFor(bubble)}
        >
          {m.shell_locked_more_tags({ count: tags.length - TAGS_SHOWN })}
        </button>
      )}
      <div className="mt-2 border-t border-zinc-950/5 pt-1 dark:border-white/10">
        <button
          ref={first}
          type="button"
          className={BUTTON}
          onClick={() => {
            closeLockedBubble()
            engine.unlockOnce(entity.id)
            select(entity.id)
          }}
        >
          <PencilIcon className="size-4 shrink-0 text-zinc-500" aria-hidden />
          <span>
            <span className="block font-medium">{m.shell_locked_edit_once()}</span>
            <span className="block text-xs text-zinc-500 dark:text-zinc-400">
              {m.shell_locked_edit_once_about()}
            </span>
          </span>
        </button>
        {filter && (
          <>
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                closeLockedBubble()
                changeFilter(filter.id, 'editable')
                select(entity.id)
              }}
            >
              <PencilIcon className="size-4 shrink-0 text-zinc-500" aria-hidden />
              {m.shell_locked_make_editable({ filter: filterName })}
            </button>
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                closeLockedBubble()
                changeFilter(filter.id, 'hidden')
              }}
            >
              <EyeSlashIcon className="size-4 shrink-0 text-zinc-500" aria-hidden />
              {m.shell_locked_hide({ filter: filterName })}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
