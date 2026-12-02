# Command palette (Ctrl+K): Kyle's iD prototype and a design for Maid

Written 2026-12-02. Review and design only: no Maid code changed.

A command palette is one box, opened with a key, where you type what you want to do and pick it from a list. Maid has
the pieces for one (commands with a reason, a key and a preview; a search for places, ids and coordinates), but no
palette. This note looks at the one prototype iD has, tries it, and proposes how Maid should build its own so that
every module adds its own entries.

## The pull request

[openstreetmap/iD#11999](https://github.com/openstreetmap/iD/pull/11999), "create a command bar UI", by Kyle Hensel
(`k-yle`). It closes [openstreetmap/iD#8801](https://github.com/openstreetmap/iD/issues/8801) ("Add `command+k` action
shortcut", opened by Tobias). It is the only fitting PR: searches for "command palette", "kbar", "k-bar", "cmdk" and
"registry" by `k-yle` and by anyone find only this one.

- State: draft, opened 2026-03-11, last touched 2026-05-10, label `bluesky`, no reviews. Two commits on top of iD
  2.39.0-dev (`70d52a9`), +539 / −112 in 18 files.
- Kyle calls it "an early prototype to get feedback" with few commands, more to follow in later PRs. He says the hard
  part is not the code but the usability and the architecture.

### What it adds

1. **`CommandRegistry`** (`modules/core/command_registry.ts`, 33 lines), one instance on the context:
   `context.commands`. A command is

   ```ts
   interface Command {
     id: string
     categoryId: 'background' | 'panels' | 'behavior' // a fixed list in the registry file
     label: string                                     // already translated when registered
     action(event: KeyboardEvent | MouseEvent): void
     terms?: string[]                                  // more words to match (not used yet)
     keyboardShortcut?: CmdSequence                    // only shown, not bound
   }
   ```

   `register(...commands)` stores them in an object by id (a second one with the same id replaces the first);
   `getAll()` returns them. There is no unregister: `behaviorPaste.off()` does `delete context.commands.registry.paste`.
2. **`uiCommandBar`** (`modules/ui/command_bar.ts`, 159 lines): a native `<dialog>` opened with `showModal()` on ⌘K
   (Ctrl+K off the Mac). An input, a list of "Category: Label" rows with the key on the right, and a footer with ↑↓,
   ↵ and Esc. Without a query the last 8 commands used come first (memory only, gone on reload), with a line below
   them. With a query, rows whose label contains the text (case-insensitive) stay.
3. **`uiCmdSequence`** (`modules/ui/cmd_sequence.ts`): the drawing of a key sequence moved out of the keyboard
   shortcuts screen, so the palette and the help draw keys the same way. A good refactor on its own.
4. **Registrations** in five places: the five side panes (`pane.js`, from their label and key), the info panels
   (`info.js`), the data layers (`sections/data_layers.js`), zoom in and out (`zoom.js`) and paste (`behavior/paste.js`).

### Discussion on the PR

- The key. In Firefox Ctrl+K focuses the browser's search bar (Dimitar5555). 1ec5: most web apps take it anyway;
  Discourse opens its chooser on the first ⌘K and lets the second one through to the browser; macOS apps use ⇧⌘O.
  Kyle suggests Ctrl+P, as VS Code. Not settled.
- Tobias (2026-03-12) asked for: the current state in a toggle's label ("Mapillary (on)"); commands that need another
  one first doing both (turn Mapillary on, then filter to 360°); commands that open the UI where the setting is
  instead of acting; labels of their own ("Mapillary: only 360° imagery"); recent commands, maybe only for the session.
- Kyle: static labels are faster to search than 1,000 label functions, "but it probably doesn't matter"; a toggle
  could read "Enable Mapillary" / "Disable Mapillary"; recents are useful (VS Code: Ctrl+P, Enter repeats the last
  command); he prefers no animation and a plain text list.
- aditya1010-max showed an earlier prototype of their own and asked about GSoC; not on the 2026 list.

## How it felt in use

Built from the PR head in a scratch folder, as `tools/refs/id/setup.ts` builds iD: every runtime endpoint pointed at
localhost (`ID_API_CONNECTION_URL` at the mock API's `small` scene, taginfo and Nominatim at a black hole, the preset
and index CDNs at the local `node_modules`). Served with a copy of `tools/refs/id/serve.ts` on port 8093 and opened in
the browser pane. The page's resource list showed only `localhost:8093` and `localhost:8090`.

**Opening.** ⌘K on the map opens the dialog at once, over a dark backdrop. 14 rows. Fast and quiet; it looks like iD.

![The command bar right after ⌘K: 14 commands, keys on the right](command-palette/id-kbar-open.jpg)

Already here three bugs show: "Behaviour: Zoom in / Zoom out" twice and "… by a lot" twice (the zoom commands are
registered in a loop over `+`/`=` and `-`/`_` with one id per loop, and in and out share one label), and only one of
iD's four info panels ("Toggle measurement panel"): all four register the id `toggle_panel_measurement`, so each
replaces the one before.

**Searching.** "map" leaves three rows. Matching is on the label only: the category and the `terms` are not searched.

![Typing "map": three rows, none highlighted](command-palette/id-kbar-search.jpg)

**Running.** Enter after typing does nothing: no row is highlighted until you press ↓ once. Then Enter runs it, the
dialog closes and the Map Data pane opens.

![After ↓ the first row is highlighted](command-palette/id-kbar-highlighted.jpg)

![Enter ran "Map Data": the pane is open](command-palette/id-kbar-ran-map-data.jpg)

**Disabled commands.** There are none. "Paste copied features" is listed and runs with nothing copied; iD then shows
"No features have been copied." in the footer. The person learns why only after running it. Commands that depend on
the selection (Delete, Move, Reverse, …) are not in the palette at all.

**Recents.** Opened again, the two commands used come first, with a line below them. Escape keeps the typed text for
the next opening; running a command clears it.

![Recent commands first; the footer says nothing was copied](command-palette/id-kbar-recent-and-paste-flash.jpg)

## Review

### Good

- **The registry is the right idea**: the part of iD that owns a command registers it, the palette only reads the
  list. Tobias said so on the PR too. It is what Maid needs as well.
- **Native `<dialog>` with `showModal()`**: focus trap, Escape and backdrop for free, no library.
- **Recents first** when the box is empty: the most used path (⌘K, Enter) repeats the last command.
- **Keys shown with the same component as the help** (`uiCmdSequence`): one way to draw keys.
- Small, fast, no animation, a plain list. `content-visibility: auto` on rows.

### Weak

- **No "can it run now"**: no `disabled` and no reason. Every row looks runnable. For an editor this is the main gap:
  most commands depend on the selection, the mode or the data.
- **Static labels, translated at register time.** A change of language does not reach them; a toggle cannot say its
  state. Some labels are English only (`'UI Panels'`, `'Behaviour'`, `` `Toggle ‘…’` `` with `// TODO: i18n`).
- **Registration is spread through render code** (`data_layers.js` registers inside a D3 `each`, every redraw) and has
  no unregister, so callers delete from the object by hand. Ids collide silently (zoom, info panels). `data_layers.js`
  passes `keyboardShortcuts`, a field the type does not have (a `.js` file, so nothing caught it).
- **Categories are a fixed list in the registry file**: every new kind of command edits core.
- **Search**: substring of the label only. `terms` exist but are not read. No ranking, no typo tolerance, no
  English fallback when iD runs in another language.
- **Keyboard**: no first row selected, so typing and Enter does nothing. Hover and keyboard selection are two
  different highlights. `keyboardShortcut` is display only, separate from the real key binding, so the two can drift.
- **Scope**: no selection commands (the operations), no presets, no search for places or ids.
- **No tests.**

### Open points on the PR

The key (⌘K against Firefox, ⌘P, ⇧⌘O), static against live labels, how a command says it cannot run, how toggles show
their state, whether commands may open UI instead of acting, and how the categories are extended. None is decided.
The PR has had no review in almost nine months and no commit since March; nothing suggests it will land soon.

**Verdict:** a good start on the architecture (a registry fed by the owners of the commands) and a nice, quiet UI, but
not a design to copy as it is. For Maid the missing parts (a reason, live labels, scoped registration with cleanup,
module groups, search sources) are exactly the parts that matter.

## Mapache's palette, for comparison

Mapache (`.reference/mapache/crates/app/src/palette.rs`, `crates/editor/src/actions.rs`; notes in
[mapache-comparison.md](mapache-comparison.md), idea 1) has one field for everything:

- **One action registry**: every editor action is an `ActionSpec` (id, name, category, description, shortcut, icon,
  params, what it may reach: files, network, upload). Core actions plus each enabled module's `actions()` plus one per
  drawing tool. Menus, keys, the palette, macros, the CLI and the MCP server for agents all call the same actions.
- **`editor.check(id)`** returns why an action cannot run now; the palette shows the row greyed with that text and
  sorts disabled rows after enabled ones.
- **Search sources in one list**: coordinates ("Go to …"), an OSM id (go there if loaded, else download it), a tag
  query ("Select: highway=*"), a wiki card for a tag, app commands, editor actions, presets ("Apply preset: …",
  disabled without a selection), and places from Nominatim only on Enter.
- Names match in the interface language and in English. Hovering a drawing tool previews it on the map.
- Weaker: app commands are a hard-coded list in the palette file, with special cases ("3D only with a 3D module").

## Proposed design for Maid

### Principles

1. **The shell owns the registry and the UI; modules own their entries.** A module registers palette entries in
   `setup(api)` with `api.register`, like everything else. No "if lanes then" in the shell.
2. **Register once, show everywhere.** Most entries are not new: an `edit.operation`, a `draw.tool`, a
   `topbar.panel`, a `dock.view` already have an id, a label, a key and (for operations and tools) a reason. The
   palette lists them without the module doing anything. A module registers palette entries only for what has no
   other surface yet.
3. **A row that cannot run stays, greyed, with its reason** (Maid's `Command.reason`, Mapache's `check`). Sorted after
   the rows that can run.
4. **Live, translated labels**: functions or getters read when the palette draws, as `dock.view`'s `label` getter and
   paraglide's `m.*()` already do. Searching 200 short strings per keystroke is nothing; Kyle's worry does not apply.
5. **Agent-first**: the registry is also the command API for checks and agents (`window.__maid.palette`), as Mapache's
   registry feeds its CLI and MCP server.

### Two new extension points

Declared in `packages/ui/src/extension-points.ts` (the UI reads them, as `topbar.panel`). The palette component lives
in `packages/ui`; the shell wires it (the key, the built-in sources, the operations).

**`palette.command`**: one thing to do.

```ts
export type PaletteCommand = {
  /** Unique in the point; by convention `<module>.<name>`: 'tasks.next', 'lanes.bands' */
  id: string
  /** Read each time the palette draws: translated, and may say a state ("Lane bands: on") */
  label: () => string
  /** The heading it is listed under; a module's own group is just a new string with its label */
  group: { id: string; label: () => string }
  /** More words that find it: the English label, tag keys, old names */
  keywords?: () => readonly string[]
  /** The key as shortcut-label.ts writes it ('Mod+Shift+L'); shown only, the owner binds it */
  shortcut?: string
  icon?: ReactNode
  /** A switch: shown as on or off after the label */
  state?: (context: PaletteContext) => 'on' | 'off' | undefined
  /** Why it cannot run now; the row is greyed with this text. Absent or undefined: it can run */
  reason?: (context: PaletteContext) => string | undefined
  /** Left out of the list entirely (a command that makes no sense in this app or mode). Prefer `reason`. */
  hidden?: (context: PaletteContext) => boolean
  /** Shows on the map what it would do while the row is highlighted */
  preview?: (on: boolean, context: PaletteContext) => void
  /** Runs it. Returning a source id opens that source as a sub-list in the palette ("Go to task…") */
  run: (context: PaletteContext) => void | { open: string }
  /** As DockView.available: tells the palette to read `label`, `state`, `reason` again while it is open */
  subscribe?: (listener: () => void) => () => void
}

export type PaletteContext = {
  editor: Editor
  engine: MaidEngine
  selected: readonly string[]
  select: (selection: string | readonly string[] | null) => void
}
```

**`palette.source`**: results for what was typed (places, ids, presets, tasks).

```ts
export type PaletteSource = {
  id: string
  /** Heading of its rows */
  label: () => string
  /** Local and fast, called on each keystroke; at most `limit` rows */
  find: (query: string, context: PaletteContext) => readonly PaletteResult[]
  /** A slow or remote search, run only on Enter or its own row ("Search places for …"), as search/places.ts */
  remote?: {
    label: (query: string) => string
    search: (query: string, signal: AbortSignal) => Promise<readonly PaletteResult[]>
  }
  /** Only shown inside its sub-list, or when the query starts with this ('#' for tasks?) */
  scoped?: boolean
  prefix?: string
  minQuery?: number
}

/** A result is a command with a detail line; the same row, reason and preview */
export type PaletteResult = Omit<PaletteCommand, 'group' | 'subscribe' | 'keywords'> & { detail?: string }
```

### What fills it

| Where it comes from | Group | Who registers | Notes |
| --- | --- | --- | --- |
| `useEditCommands()` (all `edit.operation`s, Move, Rotate, Copy, Copy tags, Paste tags) | Selection | nobody new | Already `Command` with `reason`, `shortcut`, `preview`, `submenu`. `submenu` choices become their own rows ("Split: at node n12"). |
| `draw.tool` | Draw | nobody new | `unavailable` is the reason; `start` is run. |
| `topbar.panel` | Panels | nobody new | "Open Imagery", its `shortcut`; with a `switch`, also "Imagery: on/off". |
| `dock.view` | Panels | nobody new | "Show Tasks" while `available` says so. |
| The shell's own (undo, redo, save, wireframe W, colours G, north N, zoom, language, help, search) | Map, Edit, View | shell | The keys of `useShortcuts` that have no surface yet. |
| `palette.command` of a module | the module's group | the module | Only what is not above. |
| `palette.source`: coordinates, OSM ids, loaded features, places | Go to | shell | The parsers of `packages/shell/src/search/` (parse.ts, loaded.ts, places.ts) as sources; places only on Enter, as today (Nominatim is OSM infrastructure: never under automation). |
| `palette.source`: presets | Feature type | shell | "Change type to Bench" with a selection, "Add Bench" without (starts drawing). |
| `palette.source` of a module | its own | the module | Tasks, MapRoulette challenges, saved task lists. |

Examples of module entries:

- **module-tasks**: `tasks.next` / `tasks.previous` (reason "No task list open"), `tasks.done`, `tasks.skip`
  (reason "Select a task first"), `tasks.open-file`, and a scoped source `tasks` ("Go to task…" opens it: each task a
  row, its status as detail). The task keys stay bound by `useTaskKey`; the palette shows them.
- **module-lanes**: a switch for the lane bands on the map ("Lane bands: on"), `lanes.open-section` (opens the
  inspector's lanes section for the selected road; reason "Select a road").
- **module-notes, module-street-imagery**: nothing new: their `topbar.panel` with a `switch` already gives "Open
  Notes" and "Notes: on/off", "Open Photos" and "Photos: on/off".
- **module-imagery**: its panel gives "Open Imagery"; a source `imagery` could list the backgrounds ("Background: Esri
  World Imagery").

Tobias's points from the iD PR map onto this: state in the label (`state`), doing both steps (the module's `run` turns
Mapillary on and sets the filter), opening the UI where the setting is (`run` opens the panel or section; a later
`reveal` field could scroll to and mark the control), labels of their own (`label` is the module's, not the form's),
recents (session memory, see below).

### Not a component per entry

A module does not render inside the palette. The palette stays a list with one keyboard model; a sub-list is a source
(`run` returns `{ open: 'tasks' }`, a chip shows "Tasks ›", Backspace in the empty box goes back, as kbar's nested
actions). Anything richer opens the module's own UI (a dock view, a section, a flyout), which already exists. If a
real need comes up later, a `palette.view` with a component can be added then (ARCHITECTURE.md: the first user brings
the extension point).

### UI and keys

- Ctrl+K / Cmd+K opens it from anywhere, text fields included (a chord, so it does not eat typing); a second press
  while open lets the browser have it (1ec5's Discourse compromise for Firefox). A button in the top bar for touch,
  where the palette is a bottom sheet.
- The first row is always highlighted: typing and Enter runs the best match. One highlight, moved by the pointer and the
  arrows alike; the highlighted row previews on the map.
- Empty box: recent commands first (kept for the session, `sessionStorage`), then the selection's commands when
  something is selected, then the groups. With a query: rows that can run first, then greyed ones with their reason.
- Ranking: label prefix, then word start, then substring, then keywords; in the UI language and in English (Mapache).
  A pure function `rankEntries(entries, query, recents)`, unit tested.
- The existing search flyout (Ctrl+F) keeps working; its sources move into the palette. Whether Ctrl+F then opens the
  palette scoped to "Go to" is an open question.
- Name in code: `palette`, not "command bar": Maid's `CommandBar` (`packages/ui/src/CommandBar.tsx`) is already the
  operations bar in the sidebar.

### Checks

- `check-config`: palette ids unique, every `label`, `reason`, `state` and `find('')` runs headless without a network
  request.
- A browser check `check-palette`: open with the key, find "wire", run it, the display is wireframe; a greyed row
  shows its reason; Enter after typing runs the first row; Escape closes. Through
  `window.__maid.palette.list(query)` and `.run(id)`, which agents can use too.
- No Nominatim under `isAutomated()`, as the search today.

### Size

Medium, in steps of about an hour each: (1) the two points, the ranking and the UI with the built-in entries from
operations, tools, panels and dock views; (2) the shell's own commands and the search sources; (3) presets; (4) the
first module entries (tasks, lanes) and `check-palette`.

## Open questions for Tobias

1. **The key**: Ctrl/Cmd+K (Firefox's search bar; second press passes through) or another one.
2. **One box or two**: does the palette replace the Ctrl+F search flyout, or do both stay, sharing sources?
3. **Should the registry bind keys too?** Today each owner binds its own (`useShortcuts`, `useTaskKey`, …) and the
   palette only shows them. One keymap from the registry (as Mapache's `keymap.rs`) would let people change keys, but
   is a bigger change.
4. **Recents**: per session (Tobias on the iD PR) or kept across sessions.
5. **Hand this back to iD?** The design questions on the PR (reason, live labels, scoped registration) are the same.
   A note for Kyle could be drafted in `docs/upstream/` for Tobias to post; nothing is posted from here.
