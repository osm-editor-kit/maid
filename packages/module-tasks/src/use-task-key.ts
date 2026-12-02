import { useEffect, useEffectEvent, useState } from 'react'
import { createApplySequence, type TaskKey, taskKeyOf } from './keys.ts'

/**
 * Listens for a task key (keys.ts) while the component is mounted: the dock's task view, so the keys act only while a
 * task list is shown. `run` returns false when the key has nothing to do; the browser then keeps the key.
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
      window.addEventListener('keydown', listener)
      return () => window.removeEventListener('keydown', listener)
    },
    [key],
  )
}

/**
 * Shift+A for the options of a task: `count` options can be applied now, `apply(rank)` applies the one at that place
 * (1-based). Returns the option Shift+A has picked while it waits for the keys to pause, or null.
 */
export function useApplyKey(count: number, apply: (rank: number) => void): number | null {
  const [pending, setPending] = useState<number | null>(null)
  const onApply = useEffectEvent((rank: number) => apply(rank))
  const readCount = useEffectEvent(() => count)
  useEffect(function listenForApplyKey() {
    const sequence = createApplySequence({ apply: (rank) => onApply(rank), pending: setPending })
    const listener = (event: KeyboardEvent) => {
      if (taskKeyOf(event) !== 'apply') return
      const now = readCount()
      if (now === 0) return
      event.preventDefault()
      event.stopPropagation()
      sequence.press(now)
    }
    window.addEventListener('keydown', listener)
    return () => {
      window.removeEventListener('keydown', listener)
      sequence.cancel()
    }
  }, [])
  return pending
}
