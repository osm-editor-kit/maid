# Command palette: iD's prototype and Mapache

Written 2026-12-02, before Maid had a palette. Describes the state of iD and Mapache on that date. Maid's own palette:
[docs/design/command-palette.md](../design/command-palette.md), decisions in
[ADR 0022](../adr/0022-command-palette.md).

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

**Verdict:** the architecture is right (a registry fed by the owners of the commands) and the UI is quiet, but it is not
a design to copy as it is: a reason, live labels, cleanup and ranking are what an editor needs most.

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

## What Maid took over

- From iD's prototype: the owner of a command registers it; recents first, so that the key and Enter repeat the last
  command.
- From Mapache: the reason on a greyed row, one list for commands and search results, English names in every language,
  places only on request, the preview on the map.
- Tobias's points on the iD PR: the state on a switch's row, rows that open the UI where a setting is, recents for the
  session only.

Open: whether to draft a note for Kyle in `docs/upstream/` with these answers.
