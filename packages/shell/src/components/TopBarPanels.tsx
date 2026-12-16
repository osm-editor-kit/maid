import { useExtensionPoint } from '@osm-editor-kit/maid-core/react'
import { device, m } from '@osm-editor-kit/maid-i18n'
import {
  Flyout,
  isSecondClick,
  toolButtonClass,
  Tooltip,
  useFlyoutRequest,
  type PanelSwitchState,
  type TopBarPanel,
} from '@osm-editor-kit/maid-ui'
import { useEffect, useState, type MouseEvent } from 'react'
import { panelSwitchActions } from '../panel-switches'
import { useShell } from '../shell-context'

/** The panels of modules (`topbar.panel`): one icon button each, opening a flyout */
export function TopBarPanels() {
  const { editor } = useShell()
  const panels = useExtensionPoint(editor, 'topbar.panel')
  return panels.map((panel) =>
    panel.switch ? (
      <panel.switch key={panel.id} editor={editor}>
        {(state) => <PanelButton panel={panel} state={state} />}
      </panel.switch>
    ) : (
      <PanelButton key={panel.id} panel={panel} />
    ),
  )
}

/**
 * One panel's button and flyout. A panel with a switch (`TopBarPanel.switch`) shows its feature as on, with the icon in
 * the accent colour and a dot, and a double-click switches it (panel-switch.ts in maid-ui).
 *
 * The double-click: the first click opens the flyout at once, as any click does; the second click of the pair closes
 * it again (the flyout's own toggle) and switches the feature, and the flyout is held closed. No delay on a single
 * click, so opening stays as fast as on the other buttons; the price is a flyout that shows for a moment before it
 * closes. A key (Enter, Space) never switches: its click has no count. Touch: a double tap switches where the browser
 * counts the taps as a double-click; there is no long press (it opens the flyout's text selection on iOS, and the
 * flyout is one tap away).
 */
function PanelButton({ panel, state }: { panel: TopBarPanel; state?: PanelSwitchState }) {
  const { editor, engine } = useShell()
  const [open, setOpen] = useState(false)
  const active = state?.active === true
  const toggle = state?.toggle
  // the palette opens the panel by its id, and switches it
  useFlyoutRequest(`panel:${panel.id}`, () => setOpen(true))
  useEffect(
    function reportSwitch() {
      if (!toggle) return
      panelSwitchActions.set(panel.id, { active, toggle })
      return () => panelSwitchActions.remove(panel.id)
    },
    [panel.id, active, toggle],
  )
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!toggle || !isSecondClick(event)) return
    toggle()
    // after the flyout's own click handler, whichever order the handlers run in: the switch leaves it closed
    queueMicrotask(() => setOpen(false))
  }
  const label = active ? m.shell_panel_on({ label: panel.label }) : panel.label
  const hint = toggle
    ? active
      ? m.shell_panel_switch_off({ ...device() })
      : m.shell_panel_switch_on({ ...device() })
    : undefined
  return (
    <Tooltip label={label} shortcut={panel.shortcut} description={hint} placement="bottom">
      <Flyout
        label={panel.label}
        placement="bottom-end"
        className={panel.width}
        open={open}
        onOpenChange={setOpen}
        trigger={
          <button
            type="button"
            aria-label={label}
            data-panel={panel.id}
            data-active={active ? '' : undefined}
            className={toolButtonClass(panel.badge !== undefined)}
            onClick={onClick}
          >
            <span
              aria-hidden="true"
              className={`inline-flex [&>svg]:size-5 ${active ? 'text-blue-600 dark:text-blue-400' : ''}`}
            >
              {panel.icon}
            </span>
            {panel.badge && <panel.badge editor={editor} />}
            {active && (
              // the feature is on: a dot in the corner, in the style of the filter button's marks
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 size-2.5 rounded-full bg-blue-600 ring-2 ring-white dark:bg-blue-400 dark:ring-zinc-900"
              />
            )}
          </button>
        }
      >
        <panel.component editor={editor} engine={engine} />
      </Flyout>
    </Tooltip>
  )
}
