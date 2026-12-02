import { useEffect, useEffectEvent, useState } from 'react'
import { createApplySequence, type TaskKey, taskKeyOf } from './keys.ts'

/**
 * Listens for a task key (keys.ts) while the component is mounted: the dock's task view, so the keys act only while a
 * task list is shown. `run` returns false when the key has nothing to do; the browser then keeps the key. The listener
 * captures, so it runs before the shell's hotkeys (on `document`) and a key it takes goes no further.
 */
export function useTaskKey(key: TaskKey, run: (event: KeyboardEvent) => boolean | void) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (taskKeyOf(event) !== key) return
    if (run(event) === false) return
    event.preventDefault()
    event.stopPropagation()
  })
  useEffect(
    function listenForTaskKey() {
      const listener = (event: KeyboardEvent) => onKey(event)
      window.addEventListener('keydown', listener, true)
      return () => window.removeEventListener('keydown', listener, true)
    },
    [key],
  )
}

/**
 * Shift+A for the options of a task: `ids` are the options that can be applied now, in order; `apply(id)` applies one.
 * The choice is kept by id (createApplySequence): the caller applies `id` only while it can still be applied.
 * Returns the id of the option Shift+A has picked while it waits for the keys to pause, or null.
 */
export function useApplyKey(ids: readonly string[], apply: (id: string) => void): string | null {
  const [pending, setPending] = useState<string | null>(null)
  const onApply = useEffectEvent((id: string) => apply(id))
  const readIds = useEffectEvent(() => ids)
  useEffect(function listenForApplyKey() {
    const sequence = createApplySequence({ apply: (id) => onApply(id), pending: setPending })
    const listener = (event: KeyboardEvent) => {
      if (taskKeyOf(event) !== 'apply') return
      const now = readIds()
      if (now.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      sequence.press(now)
    }
    window.addEventListener('keydown', listener, true)
    return () => {
      window.removeEventListener('keydown', listener, true)
      sequence.cancel()
    }
  }, [])
  return pending
}
