# 0022: The command palette lists what is registered, with one extension point for the rest

Date: 2026-12-15. Asked for by Tobias: a palette in the core, for people who switch between functions quickly. How it
works now: [docs/design/command-palette.md](../design/command-palette.md). What we looked at before:
[docs/research/command-palette.md](../research/command-palette.md).

## Decision

- **The palette reads the extension points that exist.** Operations, drawing tools, panels and dock views already have
  a label, a key and a reason. Registering them a second time would let the two drift.
- **One extension point for the rest, `palette.source`**: a function that returns the rows as they are now. A row is plain
  data, so a label, a state or a reason is never stale, and a fixed command and a search result have the same shape.
- **A row that cannot run stays, greyed, with its reason.** The person learns what is missing before running it.
- **The search flyout (Ctrl/Cmd+F) stays.** Places come from Nominatim, so they are searched only on request; the
  palette hands the text over.
- **Feature types that only look like the text are offered in the `+` scope alone.** Among the commands, Enter on a typo
  would change the type of the selection.
- **The palette is in the main chunk.** With a lazy chunk, the letters typed right after the key ran shortcuts of the map.
- **Not a native modal `<dialog>`**: a row may open a flyout, which needs the focus while the palette still fades out.
- **The highlight does not animate**, the panel does (`UI_SPRING`): it has to keep up with a held arrow key.

## Consequences

- A new operation, tool, panel or dock view is in the palette without work.
- The browser check uses the real keys; there is no `window.__maid.palette`.
- Not built: rows of the task modules, a bottom sheet for phones ([steps](../build-out/steps.md)), keys that a person can
  change.
