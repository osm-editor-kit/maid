import { isTextField } from '@osm-editor-kit/maid-renderer'

/**
 * The keys of the task list (Tobias, 2026-12-02): Shift+A applies an action of the current task, Shift+N goes to the
 * next open task. Every plain letter is taken by iD's keyboard map, which Maid follows (A continues a line, N turns the
 * map north, U is iD's Map Data pane), so the task keys take Shift; iD has no Shift+A or Shift+N. A and N stand for
 * Apply/Anwenden/Aplicar/Appliquer and Next/Nächste.
 *
 * A task with several actions: Shift+A again picks the next one (Shift+A Shift+A is the second). The action runs when
 * the keys pause, or at once when the press reached the last action; a task with one action runs it at once.
 */

/** The shortcuts in the neutral form of `formatShortcut` (maid-ui) */
export const TASK_KEYS = { apply: 'Shift+A', next: 'Shift+N' } as const

export type TaskKey = keyof typeof TASK_KEYS

/** How long the keys may pause between two Shift+A of one choice */
export const SEQUENCE_PAUSE_MS = 600

/** What the keys read of a key press */
export type TaskKeyPress = {
  key: string
  shiftKey: boolean
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  repeat?: boolean
  isComposing?: boolean
  target: unknown
}

/**
 * The task key of a press, or undefined: Shift with A or N alone, not a held key, and not while the focus is in a text
 * field, a menu or a dialog (a Shift+A there must not apply an option behind it)
 */
export function taskKeyOf(press: TaskKeyPress): TaskKey | undefined {
  if (!press.shiftKey || press.altKey || press.ctrlKey || press.metaKey) return undefined
  if (press.repeat || press.isComposing) return undefined
  if (isTextField(press.target) || inMenuOrDialog(press.target)) return undefined
  const key = press.key.toLowerCase()
  if (key === 'a') return 'apply'
  if (key === 'n') return 'next'
  return undefined
}

/** Inside an open menu, list box or dialog: its keys are its own */
function inMenuOrDialog(target: unknown): boolean {
  const element = target as { closest?: unknown } | null | undefined
  if (typeof element?.closest !== 'function') return false
  return (
    (element as Element).closest(
      '[role="menu"], [role="menubar"], [role="listbox"], [role="dialog"], [role="alertdialog"]',
    ) !== null
  )
}

/** The timer the sequence waits with; tests pass their own */
export type Timer = {
  set: (run: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

const WINDOW_TIMER: Timer = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

/**
 * Counts the presses of Shift+A. `press(ids)` takes one press with the ids of the actions that can be applied now, in
 * order; it calls `pending(id)` with the action picked so far (null when the choice ends) and `apply(id)` when the
 * choice is made. The choice is kept by id from the last press, so a list that changes before the keys pause never
 * moves it onto another action; the caller applies the id only while it can still be applied. After the last action
 * the next press starts at the first again.
 */
export function createApplySequence({
  apply,
  pending,
  pause = SEQUENCE_PAUSE_MS,
  timer = WINDOW_TIMER,
}: {
  apply: (id: string) => void
  pending?: (id: string | null) => void
  pause?: number
  timer?: Timer
}) {
  let rank = 0
  let chosen: string | undefined
  let handle: unknown
  const stop = () => {
    if (handle !== undefined) timer.clear(handle)
    handle = undefined
    rank = 0
    chosen = undefined
    pending?.(null)
  }
  const run = () => {
    const id = chosen
    stop()
    if (id !== undefined) apply(id)
  }
  return {
    press(ids: readonly string[]) {
      if (ids.length === 0) return stop()
      if (handle !== undefined) timer.clear(handle)
      handle = undefined
      rank = rank >= ids.length ? 1 : rank + 1
      chosen = ids[rank - 1]
      if (rank === ids.length) return run()
      pending?.(chosen ?? null)
      handle = timer.set(run, pause)
    },
    /** Ends a choice without applying (another task, the dock closes) */
    cancel: stop,
  }
}
