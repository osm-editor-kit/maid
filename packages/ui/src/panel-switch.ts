/**
 * The quick switch of a top-bar panel (`TopBarPanel.switch`): a double-click on the button switches the panel's feature
 * off, and on again to what the person had last (Tobias, 2026-12-02: the photos on and off again, fast, without a key
 * to remember). Pure: the modules keep the remembered value where they keep their other choices.
 */

/** The next value of a switch, and what to remember for the way back */
export type SwitchStep<T> = { next: T; remember: T }

/**
 * What a double-click does. While the feature is on (`isOn(shown)`), it goes `off`, and `shown` is remembered. While it
 * is off, it goes back to the remembered value, if that one is on. Null: nothing to switch (off, nothing remembered).
 *
 * `switchStep(['panoramax'], [], ids => ids.length > 0, [])` is `{ next: [], remember: ['panoramax'] }`.
 */
export function switchStep<T>(
  shown: T,
  remembered: T | null | undefined,
  isOn: (value: T) => boolean,
  off: T,
): SwitchStep<T> | null {
  if (isOn(shown)) return { next: off, remember: shown }
  if (remembered !== null && remembered !== undefined && isOn(remembered))
    return { next: remembered, remember: remembered }
  return null
}

/**
 * Whether a click is the second of a double-click. The click's `detail` counts the clicks in a row (the browser's
 * double-click time and distance); a keyboard's Enter or Space gives 0, so the key never switches.
 */
export function isSecondClick(event: { detail: number }) {
  return event.detail === 2
}
