import { CommandLineIcon } from '@heroicons/react/20/solid'
import { m } from '@osm-editor-kit/maid-i18n'
import { paletteActions, toolButtonClass, Tooltip, usePaletteOpen } from '@osm-editor-kit/maid-ui'
import { AnimatePresence } from 'motion/react'
import { Palette } from './Palette'

/**
 * The command palette over the map (Cmd/Ctrl+K, useShortcuts). Its content is there only while it is open.
 * Not a lazy chunk: the letters typed right after the key must reach the field, not the map's shortcuts.
 */
export function PaletteSlot() {
  const open = usePaletteOpen()
  return <AnimatePresence>{open && <Palette key="palette" />}</AnimatePresence>
}

/** The top bar's button for it. Not on a phone: the bar has no room, and the keys are what it is for. */
export function PaletteButton() {
  const open = usePaletteOpen()
  return (
    <Tooltip label={m.palette_button()} shortcut="Mod+K" placement="bottom">
      <button
        type="button"
        aria-label={m.palette_button()}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => paletteActions.setOpen(true)}
        className={`${toolButtonClass(false, open)} max-sm:hidden`}
      >
        <CommandLineIcon aria-hidden="true" className="size-5" />
      </button>
    </Tooltip>
  )
}
