/**
 * Whether Shift is held, for a menu whose rows say what a click with Shift does. The keys alone are not enough: a key let
 * go in another window is never seen. So a window that loses the focus counts as let go, and every pointer move says
 * how the key is now.
 */
import { useEffect, useState } from 'react'

/** The events that tell; only their own `shiftKey` counts (on the keyup of one Shift it is true while the other is down) */
const EVENTS = ['keydown', 'keyup', 'pointermove', 'pointerdown'] as const

export function shiftAfter(event: { type: string; shiftKey?: boolean }) {
  return event.type !== 'blur' && event.shiftKey === true
}

/** Listens only while `active`; not held otherwise */
export function useShiftHeld(active: boolean) {
  const [held, setHeld] = useState(false)
  useEffect(
    function followShift() {
      if (!active) return
      const read = (event: Event) => setHeld(shiftAfter(event))
      // in the capture phase: a control that stops a key's event does not hide it
      for (const type of EVENTS) window.addEventListener(type, read, { capture: true })
      // not in the capture phase: there it would also be the blur of every control, as when Shift+Tab moves the focus
      window.addEventListener('blur', read)
      return () => {
        for (const type of EVENTS) window.removeEventListener(type, read, { capture: true })
        window.removeEventListener('blur', read)
        setHeld(false)
      }
    },
    [active],
  )
  return held
}
