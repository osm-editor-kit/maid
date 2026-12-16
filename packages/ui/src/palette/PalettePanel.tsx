import { CheckIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { device, m } from '@osm-editor-kit/maid-i18n'
import { motion, useReducedMotion } from 'motion/react'
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { lastInputWasKeyboard } from '../auto-focus.ts'
import { keepFocus, listboxMove, listRow, revealRow } from '../inspector/listbox.ts'
import { FadeSlideIn, UI_SPRING } from '../motion.tsx'
import { PLAIN_INPUT } from '../plain-input.ts'
import { isPaletteOpen } from './palette-store.ts'
import type { PaletteGroup } from './rank.ts'
import type { PaletteEntry, PaletteScope } from './types.ts'

const KBD =
  'rounded border border-zinc-950/15 px-1 font-sans text-xs text-zinc-500 dark:border-white/20 dark:text-zinc-400'

/** The highlight before the person moves it */
const FIRST = { id: null, index: 0 }

/** What the list shows before anything is typed, or undefined for nothing to say */
export type PaletteNote = (text: string, scope: string | null) => string | undefined

/**
 * The command palette: one field and the rows it finds, over the map. In the look of Tailwind Plus's command palettes
 * (the half-transparent one with icons, the groups and the footer of their siblings) with Maid's rows.
 *
 * The field keeps the focus; the arrows and the pointer move one highlight, and the first row has it from the start, so
 * Enter always runs what is marked. The marked row shows on the map what it would do, once the person has typed or moved.
 * Shift+Enter leaves the palette open after a row that allows it (`stays`, a switch), for several filters in a row. A scope narrows the search to one kind:
 * its prefix in the empty field, or its button in the footer; Backspace in the empty field leaves it.
 *
 * Not the native dialog (Dialog.tsx): a row may open a flyout, which takes the focus while this one still fades out, and
 * a modal dialog would hold the page inert until then. Render it inside `AnimatePresence`.
 */
export function PalettePanel(props: {
  scopes: readonly PaletteScope[]
  /** The rows for a text, in a scope or in everything. Called while rendering: pure. */
  groupsOf: (text: string, scope: string | null) => readonly PaletteGroup[]
  /** The line in place of the rows when there are none */
  note: PaletteNote
  scope: string | null
  onScope: (scope: string | null) => void
  onRun: (entry: PaletteEntry) => void
  onClose: () => void
}) {
  const { scopes, groupsOf, note, scope: scopeId, onScope, onRun, onClose } = props
  const reducedMotion = useReducedMotion()
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  // the row the person moved to or ran, with its place: a row that is gone after it ran (a filter's state) leaves the
  // highlight where it was
  const [marked, setMarked] = useState<{ id: string | null; index: number }>(FIRST)
  const [touched, setTouched] = useState(false)
  const scope = scopes.find((each) => each.id === scopeId)
  const groups = groupsOf(text, scopeId)
  const rows = groups.flatMap((group) => group.entries)
  const found = rows.findIndex((row) => row.id === marked.id)
  const active = found >= 0 ? found : Math.min(marked.index, rows.length - 1)
  const activeRow = rows[active]
  const listId = `${id}-list`
  const optionId = (entryId: string) => `${id}-${entryId}`

  const previewed = touched && activeRow?.reason === undefined ? activeRow?.id : undefined
  const startPreview = useEffectEvent((entryId: string) => {
    const preview = rows.find((row) => row.id === entryId)?.preview
    preview?.(true)
    return preview
  })
  // by id, not by entry: a preview changes the map, which makes the entries anew
  useEffect(
    function previewActiveRow() {
      if (previewed === undefined) return
      // kept for the end: the row may be gone from the list by then
      const preview = startPreview(previewed)
      return () => preview?.(false)
    },
    [previewed],
  )

  // the focus goes back where it was, so the editor's keys and a field go on as before. After a click it stays on the
  // page: Safari would ring the button it came from
  useEffect(function holdTheFocus() {
    const before = document.activeElement
    inputRef.current?.focus({ preventScroll: true })
    return () => {
      // a row that opened a flyout has moved the focus there already
      if (document.activeElement !== document.body && document.activeElement !== null) return
      if (before instanceof HTMLElement && before.isConnected && lastInputWasKeyboard()) {
        before.focus({ preventScroll: true })
      }
    }
  }, [])

  const search = (next: string) => {
    setMarked(FIRST)
    setTouched(next !== '')
    setText(next)
  }
  const enterScope = (next: string | null) => {
    onScope(next)
    search('')
    inputRef.current?.focus({ preventScroll: true })
  }
  const type = (next: string) => {
    const prefixed =
      scope === undefined ? scopes.find((each) => next.startsWith(each.prefix)) : undefined
    if (prefixed === undefined) return search(next)
    onScope(prefixed.id)
    search(next.slice(prefixed.prefix.length).trimStart())
  }
  const run = (entry: PaletteEntry, stay: boolean) => {
    // a second click or Enter while the panel fades out would run it twice
    if (entry.reason !== undefined || !isPaletteOpen()) return
    if (entry.opens !== undefined) return enterScope(entry.opens)
    entry.preview?.(false)
    if (stay && (entry.stays || entry.switch))
      setMarked({ id: entry.id, index: rows.findIndex((row) => row.id === entry.id) })
    else onClose()
    onRun(entry)
  }
  const moveTo = (index: number) => {
    const row = rows[index]
    if (!row) return
    setTouched(true)
    setMarked({ id: row.id, index })
    revealRow(optionId(row.id))
  }
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // the editor's keys (on the document) stay off while the palette is open
    event.stopPropagation()
    // 229: Safari's Enter that ends a composition says it is not composing
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      return onClose()
    }
    // its own key again: the palette closes, and the browser has the key (its address bar)
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      if (event.repeat) return event.preventDefault()
      return onClose()
    }
    // the field is the only stop: the rows are reached with the arrows
    if (event.key === 'Tab') return event.preventDefault()
    if (event.key === 'Backspace' && text === '' && scope) {
      event.preventDefault()
      return enterScope(null)
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (activeRow && !event.repeat) run(activeRow, event.shiftKey)
      return
    }
    // Home and End move the caret while there is a text
    if (text !== '' && (event.key === 'Home' || event.key === 'End')) return
    const next = listboxMove(event.key, active, rows.length)
    if (next === undefined) return
    event.preventDefault()
    moveTo(next)
  }

  const placeholder = scope?.placeholder ?? m.palette_placeholder()
  const emptyNote = rows.length === 0 ? note(text.trim(), scopeId) : undefined
  return createPortal(
    <div
      className="fixed inset-0 z-50 text-sm text-zinc-950 dark:text-white"
      onKeyDown={onKeyDown}
      // the field keeps the focus wherever the pointer goes: without it the keys would reach the editor
      onPointerDown={(event) => {
        if (event.target !== inputRef.current) keepFocus(event)
      }}
    >
      {/* light, so what a row previews on the map stays readable */}
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 bg-zinc-950/15 dark:bg-black/35"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: 0.12 } }}
        transition={{ duration: reducedMotion ? 0 : 0.15 }}
        onClick={onClose}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={m.palette_title()}
        data-testid="palette"
        className="absolute inset-x-2 top-2 mx-auto flex max-w-2xl origin-top flex-col overflow-hidden rounded-xl border border-zinc-950/10 bg-white/90 shadow-2xl backdrop-blur-xl sm:top-[12vh] dark:border-white/15 dark:bg-zinc-800/90 dark:shadow-black/60"
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{
          opacity: 0,
          ...(reducedMotion ? {} : { scale: 0.98, y: -4 }),
          transition: { duration: 0.12 },
        }}
        transition={reducedMotion ? { duration: 0 } : UI_SPRING}
      >
        <div className="flex h-12 shrink-0 items-center gap-2.5 px-4">
          <MagnifyingGlassIcon
            aria-hidden="true"
            className="size-5 shrink-0 text-zinc-400 dark:text-zinc-500"
          />
          {scope && (
            <FadeSlideIn key={scope.id} x={-6} className="shrink-0">
              <button
                type="button"
                tabIndex={-1}
                aria-label={`${scope.label}: ${m.palette_scope_leave()}`}
                title={m.palette_scope_leave()}
                onClick={() => enterScope(null)}
                className="flex cursor-pointer items-center gap-1 rounded-md bg-blue-600/15 py-0.5 pr-1 pl-2 font-medium text-blue-700 hover:bg-blue-600/20 dark:bg-blue-400/20 dark:text-blue-300 dark:hover:bg-blue-400/25"
              >
                {scope.label}
                <XMarkIcon aria-hidden="true" className="size-4" />
              </button>
            </FadeSlideIn>
          )}
          <input
            {...PLAIN_INPUT}
            ref={inputRef}
            type="text"
            role="combobox"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-label={placeholder}
            placeholder={placeholder}
            aria-expanded={rows.length > 0}
            aria-controls={rows.length > 0 ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={activeRow ? optionId(activeRow.id) : undefined}
            value={text}
            onChange={(event) => type(event.currentTarget.value)}
            // 16 px on touch: iOS zooms the page into a smaller field
            className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-zinc-400 dark:placeholder:text-zinc-500 touch:text-base"
          />
        </div>
        <GrowingList
          label={placeholder}
          id={listId}
          listKey={scopeId ?? ''}
          empty={
            rows.length === 0 ? (
              <p role="status" className="px-6 py-8 text-center text-zinc-500 dark:text-zinc-400">
                {emptyNote ??
                  (text.trim() === ''
                    ? m.palette_empty_start()
                    : m.palette_empty({ text: text.trim() }))}
              </p>
            ) : undefined
          }
        >
          {groups.map((group) => (
            <div
              key={group.id}
              role="group"
              aria-labelledby={`${id}-group-${group.id}`}
              className="pb-2"
            >
              <div
                id={`${id}-group-${group.id}`}
                className="px-3 pt-2 pb-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400"
              >
                {group.label}
              </div>
              {group.entries.map((entry) => (
                <Row
                  key={entry.id}
                  id={optionId(entry.id)}
                  entry={entry}
                  active={entry.id === activeRow?.id}
                  onPoint={() => {
                    if (entry.id === activeRow?.id && touched) return
                    setTouched(true)
                    setMarked({ id: entry.id, index: rows.indexOf(entry) })
                  }}
                  onRun={(stay) => run(entry, stay)}
                />
              ))}
            </div>
          ))}
        </GrowingList>
        <div className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-1 border-t border-zinc-950/10 bg-zinc-950/[0.03] px-3 py-2 text-xs text-zinc-500 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400">
          {scopes.map((each) => {
            const chosen = each.id === scopeId
            return (
              <button
                key={each.id}
                type="button"
                tabIndex={-1}
                aria-pressed={chosen}
                onClick={() => enterScope(chosen ? null : each.id)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-zinc-950/5 dark:hover:bg-white/10 touch:py-2 ${chosen ? 'font-medium text-blue-700 dark:text-blue-300' : ''}`}
              >
                <kbd
                  className={`${KBD} nokeys:hidden ${chosen ? 'border-blue-500! text-inherit!' : ''}`}
                >
                  {each.prefix}
                </kbd>
                {each.label}
              </button>
            )
          })}
          {device().input === 'keyboard' && (
            <span className="ml-auto flex items-center gap-3 max-sm:hidden">
              <span className="flex items-center gap-1.5">
                <kbd className={KBD}>↵</kbd> {m.palette_run()}
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className={KBD}>⇧↵</kbd> {m.palette_run_stay()}
              </span>
            </span>
          )}
        </div>
      </motion.div>
    </div>,
    document.body,
  )
}

/** The scrolling list. Its height follows its rows with the house spring, so the panel does not jump while typing. */
function GrowingList(props: {
  id: string
  label: string
  /** Another key: another list, which slides in (a scope) */
  listKey: string
  /** Stands in place of the list when it has no rows */
  empty?: React.ReactNode
  children: React.ReactNode
}) {
  const reducedMotion = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | 'auto'>('auto')
  useLayoutEffect(function followTheHeight() {
    const element = ref.current
    if (!element) return
    const measure = () => setHeight(element.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <motion.div
      className="overflow-hidden border-t border-zinc-950/10 dark:border-white/10"
      initial={false}
      animate={{ height }}
      transition={reducedMotion ? { duration: 0 } : UI_SPRING}
    >
      <div
        ref={ref}
        {...(props.empty ? {} : { id: props.id, role: 'listbox', 'aria-label': props.label })}
        className="max-h-[min(26rem,55vh)] scroll-py-8 overflow-y-auto overscroll-contain p-2 pb-0"
      >
        <FadeSlideIn key={props.listKey} x={reducedMotion || props.listKey === '' ? 0 : 12}>
          {props.empty ?? props.children}
        </FadeSlideIn>
      </div>
    </motion.div>
  )
}

function Row(props: {
  id: string
  entry: PaletteEntry
  active: boolean
  onPoint: () => void
  onRun: (stay: boolean) => void
}) {
  const { id, entry, active, onPoint, onRun } = props
  const blocked = entry.reason !== undefined
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      aria-disabled={blocked || undefined}
      aria-checked={entry.on}
      data-entry={entry.id}
      // a move, not an enter: the list scrolls under a pointer that rests on it while the arrows move the highlight
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse') onPoint()
      }}
      onClick={(event) => onRun(event.shiftKey)}
      className={`flex min-h-9 items-center gap-3 px-3 py-1.5 select-none touch:min-h-11 ${listRow({ active })} ${blocked ? 'cursor-default text-zinc-400 dark:text-zinc-500' : 'cursor-pointer'}`}
    >
      <span
        aria-hidden="true"
        className={`flex size-5 shrink-0 items-center justify-center [&>svg]:size-5 ${blocked ? '' : active ? 'text-zinc-950 dark:text-white' : 'text-zinc-500 dark:text-zinc-400'}`}
      >
        {entry.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{entry.label}</span>
        {blocked && <span className="block truncate text-xs">{entry.reason}</span>}
      </span>
      {entry.detail && (
        <span className="max-w-[45%] shrink-0 truncate text-xs text-zinc-500 dark:text-zinc-400">
          {entry.detail}
        </span>
      )}
      {entry.switch && entry.on !== undefined && (
        <span
          className={`shrink-0 text-xs font-medium ${entry.on ? 'text-blue-700 dark:text-blue-300' : 'text-zinc-500 dark:text-zinc-400'}`}
        >
          {entry.on ? m.palette_on() : m.palette_off()}
        </span>
      )}
      {!entry.switch && entry.on && (
        <CheckIcon
          aria-hidden="true"
          className="size-5 shrink-0 text-blue-600 dark:text-blue-400"
        />
      )}
      {entry.shortcut && <kbd className={`${KBD} shrink-0 nokeys:hidden`}>{entry.shortcut}</kbd>}
    </div>
  )
}
