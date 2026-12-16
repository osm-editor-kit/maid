# Command palette

How the palette works, for changing it or adding rows. Why it is built this way:
[ADR 0022](../adr/0022-command-palette.md). What iD's prototype and Mapache do:
[research note](../research/command-palette.md).

One field over the map, opened with Ctrl/Cmd+K or the button in the top bar. It runs commands, adds or changes feature
types, sets filters and goes to features.

## Adding rows

Nothing to do for an `edit.operation`, a `draw.tool`, a `topbar.panel` or a `dock.view`: the palette lists them with their
label, key and reason. A panel with a `switch` also gets a row that turns its layer on and off.

Anything else a module offers: register a `palette.source`.

```ts
api.register('palette.source', {
  id: 'lanes',
  subscribe: store.subscribe, // only if the rows change while the palette is open
  entries: () => [
    {
      id: 'lanes:bands', // unique in the palette, the same at every opening
      group: { id: 'lanes', label: m.lanes_title() },
      label: m.lanes_bands(),
      keywords: [m.lanes_bands({}, { locale: 'en' })], // the English name finds it in every language
      on: store.getState().bands,
      switch: true, // the row says On or Off, and is found with these words
      run: () => store.getState().actions.toggleBands(),
    },
  ],
})
```

The fields are documented in `packages/ui/src/palette/types.ts`. Examples: `packages/module-lenses/src/palette.tsx`
(a choice), `packages/module-street-imagery/src/palette.ts` (switches), `packages/module-imagery/src/palette.ts` (loads its
rows when the palette opens).

Rules for a row:

- It cannot run now: give `reason`, do not leave it out.
- Long lists: `searchOnly` keeps them out of the empty palette, `weight` (0 to 3) ranks them below commands of the same
  word.
- `stays` on a row that only changes a setting: Shift+Enter then leaves the palette open. A `switch` has it already.
- A label may say what the row does now ("Undo: Moved a feature"), but the `id` never changes.
- `shortcut` is only shown. The owner binds the key.
- `opens` goes into a scope instead of running.
- No request to OSM infrastructure, and none at all under `isAutomated()`.

## Behaviour

| What | How |
| --- | --- |
| Scopes | `>` commands, `+` feature types, `@` features on the map, `#` filters: typed in the empty field or chosen in the footer. Backspace in the empty field leaves. |
| Empty field | The last four commands that can run now, then every group. Recents last until the page is loaded again. |
| With a text | Per group at most six matches, all of them in a scope. Rows that can run come first, then the better match (`rank.ts`), then the more recent one. The place search is always the last row. |
| Enter | Runs the marked row; the first one is marked from the start. Shift+Enter leaves the palette open after a row that only changes a setting. |
| Preview | The marked row shows on the map what it would do, once the person typed or moved. |
| Feature types | Nothing selected: start adding one. A selection: change its type. Types that only look like the text are offered in `+` alone. Before a text, `+` lists the favourites that fit, then the defaults of the type picker. |
| Places | Handed to the search flyout (Ctrl/Cmd+F). The palette itself never asks Nominatim. |
| The same key again | Closes the palette and is left to the browser. |
| A dialog is open | The key does nothing: the dialog waits for an answer. |
| Focus | Stays in the field wherever the pointer goes; else the keys would reach the editor. |
| Phone | No button; the key works. |

## Code

| Where | What |
| --- | --- |
| `packages/ui/src/palette/` | The panel, the ranking (pure), the open state, the types |
| `packages/ui/src/open-request.ts` | Opens a flyout of the top bar from elsewhere |
| `packages/shell/src/palette/` | `Palette.tsx` puts the rows together; `commands.tsx`, `types.tsx`, `filters.tsx` make the shell's own |

In code it is always `palette`: `CommandBar` is the row of operations in the sidebar.

Checks: `bun test packages/ui/src/palette packages/module-imagery packages/module-street-imagery`, `bun run check-palette`.
