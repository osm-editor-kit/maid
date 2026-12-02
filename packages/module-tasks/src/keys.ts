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

/** The task key of a press, or undefined: Shift with A or N alone, outside a text field, not a held key */
export function taskKeyOf(press: TaskKeyPress): TaskKey | undefined {
  if (!press.shiftKey || press.altKey || press.ctrlKey || press.metaKey) return undefined
  if (press.repeat || press.isComposing || isTextField(press.target)) return undefined
  const key = press.key.toLowerCase()
  if (key === 'a') return 'apply'
  if (key === 'n') return 'next'
  return undefined
}

/** A text input, text area, select or editable element: it keeps the letters typed in it */
function isTextField(target: unknown): boolean {
  const element = target as { tagName?: unknown; isContentEditable?: unknown } | null | undefined
  if (element?.isContentEditable === true) return true
  return (
    typeof element?.tagName === 'string' &&
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName)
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
 * Counts the presses of Shift+A. `press(count)` takes one press with `count` actions that can be applied now; it calls
 * `pending(n)` with the action picked so far (1-based, null when the choice ends) and `apply(n)` when the choice is
 * made. After the last action the next press starts at the first again.
 */
export function createApplySequence({
  apply,
  pending,
  pause = SEQUENCE_PAUSE_MS,
  timer = WINDOW_TIMER,
}: {
  apply: (rank: number) => void
  pending?: (rank: number | null) => void
  pause?: number
  timer?: Timer
}) {
  let rank = 0
  let handle: unknown
  const stop = () => {
    if (handle !== undefined) timer.clear(handle)
    handle = undefined
    rank = 0
    pending?.(null)
  }
  const run = () => {
    const chosen = rank
    stop()
    apply(chosen)
  }
  return {
    press(count: number) {
      if (count <= 0) return stop()
      if (handle !== undefined) timer.clear(handle)
      handle = undefined
      rank = rank >= count ? 1 : rank + 1
      if (rank === count) return run()
      pending?.(rank)
      handle = timer.set(run, pause)
    },
    /** Ends a choice without applying (another task, the dock closes) */
    cancel: stop,
  }
}
