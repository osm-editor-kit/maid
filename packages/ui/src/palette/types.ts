import type { ReactNode } from 'react'

/** One row of the palette: something to run, as it is now (its state, why it cannot run) */
export type PaletteEntry = {
  /** Unique in the palette and the same at every opening: the recent entries are kept by it */
  id: string
  label: string
  /** The heading the row is listed under */
  group: { id: string; label: string }
  /** More words that find it: the English name, a value, an abbreviation. Not shown. */
  keywords?: readonly string[]
  /** A quiet word after the label: the preset of a feature, the state of a filter */
  detail?: string
  /** The key that does the same, already written for the platform (`⌘Z`) */
  shortcut?: string
  icon?: ReactNode
  /** A switch or a choice: whether it is on now. Absent: neither. */
  on?: boolean
  /** Running it turns `on` around: the row says On or Off. Without it `on` marks the one chosen of several. */
  switch?: boolean
  /** Why it cannot run now: the row stays, greyed, with this text */
  reason?: string
  /** Not listed in the empty palette, only found by typing or in its scope: for long lists (filter states, languages) */
  searchOnly?: boolean
  /** Added to the rank of the match (rank.ts), so that a long list does not push the commands down. 0 to 3. */
  weight?: number
  /** Shows on the map what it would do, or takes that away again */
  preview?: (on: boolean) => void
  /** Shift+Enter runs it and leaves the palette open: it only changes a setting. A switch always allows that. */
  stays?: boolean
  /** Goes into this scope instead of running and closing ("Change the feature type…") */
  opens?: string
  run: () => void
}

/**
 * Entries of a module in the palette (the extension point `palette.source`). `entries` is asked while the palette is
 * open: at its opening and whenever `subscribe` calls its listener. Texts are read there,
 * in the language of the moment. A key of an entry is only shown: the module binds it itself.
 */
export type PaletteSource = {
  id: string
  entries: () => readonly PaletteEntry[]
  subscribe?: (listener: () => void) => () => void
  /** The palette opened: the moment to load what `entries` lists (the backgrounds of the view) */
  opened?: () => void
}

/** One kind of thing to search in: chosen by its prefix in the empty field, or in the footer */
export type PaletteScope = { id: string; prefix: string; label: string; placeholder: string }
