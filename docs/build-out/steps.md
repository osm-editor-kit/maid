# Build-out: from proof of concept to editor

Started 2026-10-12. Iteration 1 showed that MapLibre can render and edit OSM data fast enough ([report](../iteration-1/report.md)). This plan moves the app onto the new base, [`maid-model`](../../packages/model/README.md) and [`maid-core`](../../packages/core/README.md), and then builds the editor on it, one step at a time.

## How the steps work

- A step is about one hour of orchestrated work and ends in one commit (or a few, if it has clear parts).
- Every step ends with **one thing for Tobias to test**, written under the step when it is done. The next step starts after he has looked at it, unless he says to run ahead.
- `bun run check` passes after every step. Steps that touch loading, drawing or editing also run `bun run bench-smoke` and compare with the run before; a clear regression stops the step.
- Work is handed to subagents as [AGENTS.md](../../AGENTS.md) describes: Haiku at high effort by default, one folder per agent, a command that proves "done".
- The order can change. A step that turns out to be two is split here, not stretched.

Decisions the steps rest on are in [docs/architecture](../architecture/README.md).

## Part A: the app on the new base

- [x] **A1. The model loads fast enough.** Geometry is computed on first access and not on load (the agreed departure from Rapid). The load time is measured in Chrome, not only in Bun.
      Result (2026-10-12): loading the dense scene into the model in Chrome went from 587 ms to 211 ms; the proof-of-concept store needs about 30 ms there. Geometry of nodes, ways and relations is deferred; 1540 tests pass, one of Rapid's tests was adjusted because it encoded a side effect of computing geometry on load. The largest remaining part is the parser (about 90 ms), which builds an intermediate object per element. Not done: sharing parent sets between graphs (the agent could not prove it safe). Numbers move by up to 20% between runs. Details in the [data store chapter](../architecture/05-data-store.md).
      **Test for Tobias:** run `bun run bench-model`. It prints one line per scene; `total` for `dense` was around 210 at the end of this step (587 before it). Since the review at the end of part A the script times only the path the app uses (`entities` and `merge`), and `total` for `dense` is around 180.
- [x] **A2. The renderer draws from the model.** Data from the API goes into `EditHistory` and its graph. The feature builder reads entities from the graph. The proof-of-concept store is deleted.
      Result (2026-10-12): done. All three scenes match the state before in a pixel and count comparison (`bun run check-render a2-before`). Benchmark before and after, two runs each: loading, panning, zooming, hover and vertex drag are within run-to-run noise (load of the dense scene 1.2 to 1.3 s before, 1.3 to 1.5 s after; drag stays at 60 fps). **Memory is up by 20 to 30%** (dense scene 66 MB to 84 MB of JS heap), because entities are heavier than the plain objects before. Moving a vertex and changing a tag already go through the history, so A3 is only undo and redo. Entities are created straight from the API's JSON (`entitiesFromOsmJson`), and the history runs without a spatial index, so loading computes no geometry.
      **Test for Tobias:** `bun run dev`, then open <http://localhost:5173/?scene=dense>, <http://localhost:5173/?scene=medium> and <http://localhost:5173/?scene=small>. Everything should look and feel as before: pan, zoom, hover, select, drag a vertex, change a tag.
- [x] **A3. Edits go through the history.** Dragging a vertex and changing a tag are actions on the staging graph, committed on release. The renderer redraws from the `Difference`. Undo and redo with buttons and keys.
      Result (2026-10-12): done. One redraw path for edits, undo and redo, driven by the entities in the history's difference. Buttons at the top centre with the name of the step in their tooltip; Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z and Ctrl+Y, not while typing in a field. `bun run check-undo` moves a vertex, changes a tag, undoes twice and redoes, and compares the data and what the map shows after every step (42 checks, small and dense scene). Only changes to existing objects are handled; creating and deleting comes with B3.
      **Test for Tobias:** open <http://localhost:5173/?scene=small>, drag a vertex of a road, select the road and change its `name`, then press Cmd+Z twice and Shift+Cmd+Z once. The road and the tag list should follow each step, and the tooltip of the undo button should name it.
- [x] **A4. The app is built with `createEditor`.** `apps/maid` is a config object plus a shell. Model, history and renderer hang on the editor. The first two extension points exist with one real use each.
      Result (2026-10-12): done. `createEditor` owns the data (`editor.context`, `editor.history`); the engine is given the editor. [`apps/maid/src/maid.config.ts`](../../apps/maid/src/maid.config.ts) lists the modules. Two extension points: `map.layer` (declared by the renderer, drawn by `ModuleLayers`) and `inspector.section` (declared by the app for now; it moves to the UI package when there is one). Two modules in `apps/maid/src/modules/` use them and import nothing from the app except the section's type: `elementInfo` (id, version and upload state of the selected object) and `sceneBounds` (outline of the area the fixture covers). The fixtures carry only the version, so changeset, user and timestamp show a dash. Found while doing it: a module that fills `inspector.section` needs that type from the app, which is the reason the point has to move into a package before the first external module.
      **Test for Tobias:** open <http://localhost:5173/?scene=small> and select a road: below the tags there is a section "Element". Zoom out until the dashed outline of the data area shows. Then comment out the two module lines in `apps/maid/src/maid.config.ts`, one after the other: the section and the outline disappear without a reload of your own, everything else keeps working.

Review after part A (2026-10-12): the switches of the iteration-1 experiments are gone from the engine and the URL (`update`, `edit`, `highlight`, `serial`, `coalesce`; the engine always sends diffs to twin sources and highlights with feature state). A tag change on a vertex no longer rebuilds the ways that use it. An entity creates its geometry object and its cache on first use, which takes about 16% off the JS heap of the dense scene after load (measured by the agent, three runs each, not repeated). `bun run bench-model` times only the load path the app uses. `bun run check-render` tolerates the one or two on-screen features that differ between runs of the same code.

## Part B: an editor people can use

- [x] **B1. The shell.** Top bar, sidebar, map controls and the bottom dock from Tailwind Plus components; light, dark and system theme.
      Result (2026-10-12): done. New package [`maid-ui`](../../packages/ui/README.md) with the layout and its pieces; the app fills them in `apps/maid/src/App.tsx`. The sidebar is always there (with a hint when nothing is selected) and no longer floats over the map, so the map is narrower by 320 px; the render reference for the new layout is `b1`. Undo and redo sit in the top bar, the theme switch at its right. The dock has one view, "Data" (what is loaded and from where), and is closed at first. The theme is kept in the browser and follows the system setting live when set to "system". `inspector.section` moved from the app into `maid-ui`, so a module no longer imports a type from the app. `ui=0` still shows the map alone. Not done: the map itself has no dark variant (iD's colours on black, as before), nothing collapses the sidebar, and the layout is not made for phones.
      **Test for Tobias:** open <http://localhost:5173/?scene=small>, switch between the three themes at the top right, select a road, open "Data" at the bottom. Say what looks wrong or is in the wrong place.
- [x] **B2. Presets.** Preset matching on the tagging schema; the inspector shows the preset with icon and name, its fields (text, number, combo, check, and the plain-text fallback for the rest) and the raw tag editor below. The schema lookup of the model gets its real presets (`matchTags`, area keys).
      Result (2026-10-12): done. New headless package `maid-presets`: iD's matching (scores, wildcards, `addTags`, index by geometry and first key, generic fallback), field resolution (inheritance, templates, geometry and prerequisite filters), English names and option labels, area keys; 25 tests against the real data of `@openstreetmap/id-tagging-schema`. The presets are part of the editor's config (`presets: defaultPresets`), so a fork can pass a changed set; `editor.presets` serves the renderer (pin icons, the inspector's preset) and the model's schema lookup. The simplified matcher and its generated preset list in `maid-style` are removed. Field components are in `maid-ui` (`PresetFields` with a table from field type to component, ready to become the field-type extension point). Checked in the browser: Enter and leaving a field apply, an empty field removes the tag, Escape restores without deselecting, "not set" in a choice removes the tag, fields and tag list follow each other and undo and redo; text typed in one field survives a change to another. Cost: creating the presets takes about 12 ms at start, 50,000 icon lookups 13 ms; the render check against `b1` passes. The JavaScript bundle grows by the schema data (about 760 kB of JSON before compression).
      Not done, in order of how much it will be missed: fields whose key is a prefix (`payment:*`, multi-selects), language variants of `name`, `locationSet` (country-specific presets and fields show everywhere), fields for several keys only show the keys that have a value (address, access), a field from "more fields" disappears when its value is removed, Rapid's rulesets for the model's area check are not loaded (matters from B3 on), and names are English only.
      **Test for Tobias:** open <http://localhost:5173/?scene=small>, select a café or shop, a residential road and a building. Are name and fields what you expect from iD? Change a field, see the tag list follow, undo.
- [x] **B3. Modes and new points.** A mode system (browse, select, add point, drag). Add a point with a preset, delete an object, with the keys people know from iD.
      Result (2026-10-12): done. The engine has a mode (`browse`, `add-point`; drawing adds its own in B4) and three new edits, each one undo step: `addPoint`, `deleteEntity` (iD's rules: a way takes along the nodes nothing else uses, a node leaves its ways) and `setTags`. All edits, undo and redo now share one path that redraws from the history's differences, including created and deleted entities and the vertices of a way that came or went. The renderer's lookups (ways per node, way ends, multipolygon members) follow every change of the history, which closes the finding from the review after part A. Top bar: "Point" (key 1) and delete (Cmd/Ctrl+Backspace or Delete); Escape leaves the mode first, then the selection. A new point is selected at once and the sidebar asks for its type: a search over iD's presets with icons (name, alias, term, tag value; iD's ranking without the fuzzy tier), keyboard-driven. "Change feature type" does the same for an existing feature and swaps the old preset's tags for the new one's. New check `bun run check-edit` (20 checks on the small and the dense scene): data, lookups and the map's sources after add, change, delete, undo and redo. Found while testing in the browser: a new point without tags was not drawn; points added here are now always drawn.
      Not done: deleting does not ask or warn (iD warns about large deletions and relations), nothing is selected by a box or with Shift, a point cannot be dragged (only vertices), and Rapid's rulesets are still not loaded.
      **Test for Tobias:** open <http://localhost:5173/?scene=small>, press 1, click the map, type "bench", Enter. Select a tree and delete it. Undo both with Cmd+Z, twice each as needed.
- [x] **B4. Drawing lines and areas.** Draw, continue and close, with snapping to nodes and ways.
      Result (2026-10-12): done. Drawing works as in iD: the way is real data in the history's work in progress and its last node follows the pointer, so the preview (line, fill, later the look of its tags) comes from the normal redraw at the speed of a vertex drag. A click fixes the node and adds the next. Snapping within 8 px: onto an existing node (the node is reused), onto the line of a way (a new node is inserted there), not onto the fill of an area. A line that starts on the end of exactly one existing line continues that line. Finish with Enter, a click on the last node (a double click does that) or, for an area, on the first node; Escape drops everything. One undo step per way ("Added a line", "Added an area", "Continued a line"); undo and redo are blocked while drawing. Top bar: Line (2) and Area (3). The finished way is selected and the sidebar asks for its type. For tools and the operations of B5 the engine has a public `change(step)`: run actions, commit or revert inside, and what changed is redrawn. New check `bun run check-draw` uses real key presses and clicks (15 checks). Found by it: a click inside an area snapped to its outline; fixed.
      Not done: Backspace to take back the last node, a visible mark on the node or way that will be snapped to, snapping to the middle of the way being drawn, and the check runs on the small scene only (the others have no open ground in view).
      **Test for Tobias:** open <http://localhost:5173/?scene=small&map=19/52.389/13.4>. Press 2, click three times, end one click on a road, press Enter and choose "Footway". Press 3, draw a building, close it on its first node, choose "Building". Undo both.
- [x] **B5. Operations.** The edit menu and its shortcuts on top of the ported actions: move, rotate, split, merge, reverse, straighten, square, circularise, disconnect, extract, copy and paste.
      Result (2026-10-12): partly done; the interactive ones are open. New headless package [`maid-operations`](../../packages/operations/README.md): eight operations (reverse V, split X, merge C, straighten S, square Q, make round O, disconnect D, extract E) as data and functions on the graph, each with iD's rule for when it is offered, a sentence for why it cannot run now, and one undo step (29 tests). They reach the editor through a new extension point, `edit.operation`, filled by `operations(defaultOperations)` in the config. The sidebar shows the ones that apply to the selection as an "Edit" menu with their keys; one that cannot run is grey and says why. Several features can be selected with Shift-click (the URL holds `id=w1,w2` as in iD), which merge needs. New check `bun run check-ops` (13 checks, small and dense scene): square a building, split a road at a vertex, merge the parts, undo, with data and map compared after each step. Found by it: the selection after a split did not contain the new way, because its id is only known after the action ran; the contract now asks for the selection with the resulting graph.
      **Not done:** move (M), rotate (R), reflect, copy and paste: they need the pointer or a clipboard and are the next step for this part. Also open: merging a point into a line or area, selecting with a box, and a context menu on the map.
      **Test for Tobias:** open <http://localhost:5173/?scene=small&map=19/52.389/13.4>. Select a building and press Q. Select a vertex in the middle of a road and press X. Shift-click both parts and press C. Undo all three.
- [x] **B5b. Move, rotate, reflect, copy and paste, and iD's keys and gestures.** The operations of B5 that need the pointer or a clipboard: move (M) and rotate (R) as modes that follow the pointer, reflect, Cmd+C and Cmd+V. With it a pass over keyboard, mouse and touch against iD ([comparison](../research/interactions-vs-id.md)).
      Result (2026-10-12): done. M moves and R rotates the selection with the pointer, a click puts it down, Escape puts it back; both are in the edit menu too. T and Y flip along the long and the short axis (two more operations in `maid-operations`). Cmd/Ctrl+C copies, Cmd/Ctrl+V pastes with the middle of the copy at the pointer. Keys are registered with TanStack Hotkeys (`packages/shell/src/useShortcuts.ts`) and follow iD: while drawing, Space places a node at the pointer, Enter **and Escape** finish (Escape dropped the way before), Backspace takes back the last node, Delete drops the way; A continues the selected line; arrow keys pan, + and - zoom. Fixed from Tobias's test: a double click that closes a drawn area no longer zooms; Shift-click works because MapLibre's Shift-drag zoom is off; the nodes of a selected way are shown, can be picked, selected and dragged (areas had no draggable nodes); standalone points can be dragged; a double click on the line of a way adds a node there. One finger drags a node on a touch screen. New check `bun run check-interactions` with real mouse, key and touch events (19 checks).
      Not done, from the comparison: a dragged node is not connected to the node or way it is dropped on, no midpoints to drag, no edit menu on right click or long press, no lasso (Shift-drag), Alt does not switch snapping off while drawing, and the layout is not made for phones yet.
      **Test for Tobias:** open <http://localhost:5173/?scene=small&map=19/52.389/13.4>. Draw an area and close it with a double click. Select a building, drag a corner, press M and move it, R and turn it, Cmd+C, Cmd+V. Shift-click two roads.
- [x] **B6. Relations.** Membership list in the inspector, add to and remove from a relation, multipolygons draw correctly while edited. Turn restrictions come later.
      Result (2026-10-12): done. Relations are a module (`apps/maid/src/modules/relations.tsx`) with two inspector sections: "Members" for a selected relation (select a member, change its role, remove it; the first 50) and "Relations" for any feature (its memberships with role and remove, and "Add to a relation" with the relations that are loaded). The module edits through `editor.history` alone, which works because the engine now redraws every change of the history, not only its own; `engine.change` groups several changes into one redraw. A section is given `select` to jump to another entity. The area of a multipolygon is rebuilt when a member way or one of its nodes changes. Relations can change their tags and feature type like nodes and ways (they were read-only). Browser checks share their page setup in `tools/bench/check-page.ts`; new check `bun run check-relations` (12 checks on the dense scene; the small one has no multipolygon in view and skips that part).
      Not done then: reordering members, creating a relation, the member list beyond 50, relations that are not loaded cannot be chosen, and turn restrictions. The first three were built later (Part F); the members moved to the relation column on 2026-10-17.
      **Test for Tobias:** open <http://localhost:5173/?scene=small&id=w1425553512> and scroll the sidebar to "Relations": remove the road from the bus route, undo, then change its role. Click the route's name to see its members.
- [x] **B7. Filters.** Filters as ordered config data with three states: editable, read-only, hidden. A filter panel in the UI, state in the URL.
      Result (2026-10-12): done, as [the filters chapter](../architecture/06-filters.md) proposes. New headless package [`maid-filters`](../../packages/filters/README.md): a filter is a rule (tag conditions as data, a function where needed) and a starting state; the first match decides; iD's 17 categories are the default list with iD's ids (53 tests; 200,000 decisions take 26 ms). Filters are part of the editor's config (`filters: defaultFilters`). The feature builder asks them: a hidden object gets no feature, so it is not drawn, hit, snapped to or held in the map's memory; a read-only one is drawn and can be selected, but tag changes, deleting, dragging and operations are refused and the sidebar says why. A vertex goes with its ways. Changing a state builds all features again from the data without loading anything. The dock has a "Filters" view with a three-way switch per filter, the number of hidden objects, a mark on what differs from the editor's defaults and "Reset". The URL keeps what differs (`filters=buildings:readonly,boundaries:hidden`); iD's `disable_features` is read as hidden. New check `bun run check-filters` (10 checks). Load time and frame rates on the dense scene are unchanged with the default filters (load 1.2 s, 60 fps).
      Not done: read-only features look like the others on the map (the chapter leaves that open), the selected feature is not kept when its filter hides it, an untagged outline of a multipolygon does not take the relation's filter, the render-stage filters of the chapter (search, "only my changes") do not exist yet, and snapping still reaches read-only features.
      **Test for Tobias:** open <http://localhost:5173/?scene=small>, open "Filters" under the map, hide buildings, then make them read-only and try to change one. Reload: the link kept your choice.
- [x] **B8. Validation.** The rule engine and a first set of rules ported from Rapid; issues in the inspector and in a pane; fixes as actions.
      Result (2026-10-12): done. New headless package [`maid-validation`](../../packages/validation/README.md): a validator that runs rules over the entities it is given, and three rules ported from Rapid: missing tags, a road that is not connected, and two ways that cross without a junction (26 tests; five ways against 5,000 take about 2 ms). An issue is a sentence, its entities, a place and fixes; a fix is a list of actions and becomes one undo step. The editor uses it through a module (`validation({ rules: defaultRules })` in the config): after every finished edit, undo and redo it checks what was changed here, and only that. The issues show in a new inspector section and in a dock view "Issues", where a click selects the feature. For that the dock got its extension point, `dock.view`. New check `bun run check-validation` (8 checks, small and dense scene): a footway across a road is reported twice, "Connect the features" resolves both, undo brings them back. Found by it: the lists did not follow the validator, because the React Compiler memoised the read; the hook now passes a version, as `useEngine` does.
      Not done: only three rules, no issues on the map itself (no marker at the place), no counter on the "Issues" tab, nothing is checked before saving because there is no saving yet, and the texts are English only.
      **Test for Tobias:** open <http://localhost:5173/?scene=small&map=19/52.389/13.4>, press 2 and draw a line across a road without clicking on the road, choose "Footway". Open "Issues" under the map: the crossing and "not connected" are listed. Click "Connect the features".

## Part B2: the UI pass

Asked for by Tobias on 2026-10-12 after testing part B. One item per step, a review in between.

- [x] **U1. Right click.** The edit menu at the pointer as in iD: on a feature (selects it first), on a selection, on open ground ("Paste"), by long press on a touch screen; not while drawing.
      Result (2026-10-12): done. `ContextMenu` in `maid-ui`; the sidebar's edit menu, the right-click menu and the keys share one list of commands (`apps/maid/src/commands.ts`). Covered by `bun run check-interactions` (26 checks now).
- [x] **U2. The inspector's head.** First row in iD's style for the feature (icon, name), a click on it changes the feature type in the panel that slides in as now. The line with geometry and id goes behind it. Third row: the edit commands as icon-only buttons in a button group, the same as on right click, each with a tooltip that shows what it does and its key.
      Result (2026-10-12): done. The head is one button with the preset's icon, the name and "type · nodes · id"; it opens the type search below it. The edit commands are a bar of iD's operation icons (`CommandBar`), the same list as on right click; the tooltip names the command, its key, and why it cannot run.
- [x] **U3. Tooltips and motion.** A tooltip component with Motion for React as in tilda-geo; panels animate as there.
      Result (2026-10-12): `Tooltip` in `maid-ui` (Floating UI for the place, Motion for the animation, tilda-geo's spring), used by the top bar, the map controls and the command bar. The dock opens and closes animated. Not done: the sidebar's content does not animate yet (`FadeSlideIn` is there for it).
- [x] **U6. Resizable panels.** Sidebar width and dock height can be dragged, in tilda-geo's style.
      Result (2026-10-12): done with tilda-geo's handle and pointer capture: the sidebar between 280 and 640 px, the dock up to 70% of the window; a double click resets, the size is kept in the browser. Not checked by a person in a browser yet: that the map follows while dragging.
- [x] **U4. "Element" as a disclosure.** The element's properties stay in the sidebar (not a floating panel as in iD) but fold away.
      Result (2026-10-12): done. An inspector section can say `disclosure: 'open' | 'closed'`; "Element" starts folded.
- [x] **U5. No footer bar.** The status line at the bottom goes; what matters from it moves elsewhere (zoom hint, data source, attribution).
      Result (2026-10-12): done. "Zoom in to load data" is a pill on the map, the attribution sits in the map's corner, zoom and data source are in the dock's "Data" view. `StatusBar` is gone from `maid-ui`. The render reference for this layout is `u5`.
- [ ] **U7. Fields one by one.** Every field type of iD's sidebar: read its behaviour in iD, write the spec down, rebuild it in Maid.
      Spec (2026-10-12): [docs/research/fields-vs-id.md](../research/fields-vs-id.md): all 29 field types of the schema with iD's behaviour, Maid's state and a build order of 20 steps.
      Done so far: step 1 (each field's row has "remove" and, when it differs from the loaded value, "revert"; values are trimmed, normalised and cut to 255 characters; a counter near the limit; "Unknown" as placeholder), step 4 (check fields are a three-state box; `defaultCheck` has no "No"; one-way shows what the road type implies), and multi-line fields are a real text area. The fields are one file per family under `packages/ui/src/inspector/fields/`.
      Also done: step 3 (combo: a real list with iD's keys, labels shown and values written, snake case and lower case by the field's settings), step 5 and 11 (number with steppers, `minValue`, decimal comma, compass words for directions; speed with km/h or mph; height in metres or feet and inches), steps 6 and 7 (url and identifier with an open button, email, tel with its several keys, date with picker and "set to today", colour with a swatch and picker). Seen working in a headless browser for combo, number and check; the date and colour pickers and the open buttons were not exercised.
      Also done (2026-10-13): step 2 (an "Add field" input under the rows offers the preset's further fields and the general ones; a picked field shows at once and gets its default), steps 8 and 9 (values as chips: `semiCombo` joined with `;`, `multiCombo` as `key:value=yes` with a yes/no toggle, `manyCombo` over its keys; the bug that wrote a tag named `payment:` is gone), step 10 (radio as a group of buttons without free text; structure with the layer for bridge and tunnel) and step 13 (access: one row per mode with the implied value as placeholder). Seen working in a headless browser: adding a cuisine twice with the focus kept, "Add field", choosing "Bridge" (writes `bridge=yes`, `layer=1`), the access rows.
      Open: steps 12 (directionalCombo), 14 (localized), 15 (address), 16 (one-way reverse), 17 (locked fields), and 18 to 20, which need the decisions in section 5 of the spec (taginfo suggestions, the info button, Wikidata, restrictions). Known gaps: remove and revert on a field with several keys make one undo step per key; the default unit of speed and height does not follow the country; no inline autocomplete in the combo; the bridge and tunnel type combo is not wired; access labels and options are fixed English lists; "related tags below their field" (Radnetz feature 25) is not started.
- [x] **U8. Foreshadowing.** A preview of the result on the map while a command is hovered (make round, square, flip, ...) and iD's helper lines, in iD's look, a little modernised.
      Result (2026-10-12): the preview is done. While the pointer or the focus is on a command in the sidebar's bar or in the right-click menu, the map shows the outline the selected ways would get (square, make round, straighten, flip, ...), dashed in iD's selection red on a light glow. Nothing is changed for it: the operation runs on a copy of the graph (`engine.previewOperation`). Commands that move no node show nothing. Checked in `bun run check-ops`. Not done: helper lines (the axis of a flip, the centre of a rotation); iD at the pinned commit was not found to draw such a preview, so the look is Maid's own.
      Test for Tobias: select a building, move the pointer over "Make round" and "Square" in the sidebar, then choose one.
- [x] **U9. Phones.** The layout for small screens as tilda-geo does it: the properties panel behind a button at the bottom right, and so on.
      Result (2026-10-12): done in `maid-ui`. Below 640 px (`useBreakpoint('sm')`) the sidebar is a `BottomSheet` (Motion, drag down to close, Escape) behind a round button at the bottom right; it opens when something is selected. The top bar's tool buttons lose their text there and the middle scrolls sideways; buttons are 40 px on touch screens. On the desktop the sidebar's content fades in when its kind changes. Seen in a headless phone-sized browser, not on a real phone. Not done: focus does not move into the sheet; the sheet and the inspector each have a close button; no backdrop (the map stays usable).
      Test for Tobias: open Maid on a phone or at 375 px, tap a road, drag the sheet down, open it again with the button.
- [x] **U11. Direction arrows on lines.** iD draws arrows along one-way roads, waterways and other ways with a direction, and on the selected way. Read how iD decides and draws them and do the same.
      Result (2026-10-12): done. `direction.ts` in the renderer has iD's rules: `oneway` yes, -1, reversible and alternating, and the tags that imply a direction (motorway, roundabout, rivers and streams, aerialways, ...). Arrows every 36 px along the line as in iD, turned for -1, double-headed for both ways, lighter on rail and pedestrian ways; side markers for cliffs, coastlines, retaining walls and the like. From zoom 15, off with `icons=0`. Not done: iD also shows the arrows on any selected way; closed sided ways (a coastline ring) get no markers; the side markers were not compared with iD on screen.
      Test for Tobias: look at a one-way street and a stream on the dense scene; the arrows point along the direction of travel or flow.
      Follow-up (2026-10-28, Tobias: "die Punkte haben immer Priorität"): no arrow covers a vertex. The arrows (`line-oneway`, `highlight-direction`) are symbols along the line now, not line patterns; invisible keep-out squares on the vertices and on the selection's shape points (`arrow-keepout-*`) are placed before them, so MapLibre leaves out an arrow that would cover one. The arrows still block nothing, so labels stay where they were; an arrow under a line label is left out too. Side markers give way the same way, as symbols with one marker per icon (Tobias, same day: "wenn sie überlagern ja, sonst nein"): cliffs, kerbs, walls and guard rails reach the line, and embankments and cuttings, 7 px off it, still reach a vertex with an icon (9 px). The selection's copies of these layers start at OSM 16 like the layers (before, a selected one-way showed arrows at every zoom below the data floor). Known: the spacing grows between integer zooms (MapLibre lays line symbols out per tile zoom); a dragged vertex leaves a gap in the arrows at its old place until the drag ends. MapLibre does not turn a line icon's collision box with the line, so the arrows' box is a square and a marker's box spans both sides of the line. Also fixed on the way: the level picker read the shown selection late (`engine.changed()` when it changes).
      Test for Tobias: on the dense scene at zoom 19-20, look at a one-way street with crossings and select a two-way street; no arrow lies on a node, and the gap next to a node is one arrow at most. Then a kerb with crossing nodes: no triangle on a node, and the triangles stay on their side.
- [x] **U12. Flyouts.** Large panels with an arrow and a shadow, in the look of Tailwind Plus's flyout menus, tried as a pattern: the feature type, the filters (out of the dock, a button at the right of the top bar), and an account button that holds log in, log out and light or dark.
      Result (2026-10-12): done. `Flyout` in `maid-ui` (Floating UI for place and arrow, Motion for the animation). The feature type opens to the right of the inspector's head with larger rows; "Filters" is a button at the right of the top bar with a count of what differs; the account button next to it is a stand-in until C2 (it talks to no server) and holds the theme switch. The dock keeps "Issues" and "Data".
      Test for Tobias: open "Filters" and hide buildings; select a feature and click its head; open "Log in" and switch to dark.
- [ ] **U10. Component library.** Fewer components with a smaller surface, shared between their uses.

## Part C: keeping and sending work

- [x] **C1. Unsaved work survives.** A journal of edits in the browser (Dexie), restored on reload, safe with two tabs. Settings with the agreed precedence (default, config, stored, URL, user).
      Test: edit, reload, the edits are back; decline the restore once.
      Result (2026-10-12): done. `maid-journal` writes one record per edit to IndexedDB (Dexie), with the base state of what the edit touched, so a restore works before the data is loaded. On load the app asks "Restore your edits?" over the map (`RestorePrompt`); undo and redo work after a restore as before the reload. One journal per data source (`maid:scene:<name>`, `maid:osm`). A second tab gets a notice that its edits are not kept (Web Locks). Checked by `bun run check-journal` (small and dense). Settings: the rule "default, config, stored, URL, user" is `startSetting` and `writesStored` in `maid-core`; the filters are the first setting on it: a change is stored as the user's own, a link's filters hold for the session only, and the filter panel then offers "Use mine" and "Keep these as mine".
      Not done: `commitAppend` is not handled by the journal (Maid does not call it); write failures and the real Web Locks path have no test; the stored filters are not written into the URL at load, so a link copied before the first change lacks them; no age limit for a restore.
      Test for Tobias: move a node and change a tag, reload, choose "Restore", press undo twice. Reload again and choose "Discard". Then set "Buildings" to hidden, reload: still hidden. Open the page with `&filters=water:hidden`: the panel says the filters come from the link.
- [ ] **C2. Login and upload, locally.** `osm-oauth` and `osm-changeset` behind the config; the save flow with changeset comment, hashtags and review of changes; conflicts reported. Uploads go to a local stand-in only. This needs one decision first: core rule 1 says the mock API rejects writes, so either the mock gets an in-memory write mode for tests, or a second local tool does it.
      Decided by Tobias on 2026-10-12: no local stand-in; a person tests against the OSM development server (AGENTS.md, core rule 1).
      Status (2026-10-13): built, not yet tested by a person. Login is in be2a71d, saving in 62d9183 and the tag cleaning before an upload in 7472084; this step is not ticked until Tobias has run the test below.
      Done so far (2026-10-12), login: `apps/maid/src/auth.ts` on `osm-api` (OAuth 2, PKCE, popup, `public/land.html`), against the development server only, with the client id from `VITE_OSM_DEV_CLIENT_ID`. The account button in the top bar logs in and out and shows the name. Nothing is requested before a person clicks "Log in"; switched off under automation. The dev server now listens on 127.0.0.1 (the redirect URI), port 5173 fixed. Not tried by anyone yet: an agent may not log in.
      Test for Tobias: open http://127.0.0.1:5173 (not localhost), press "Log in", approve in the popup; the button shows your name; reload, still there; "Log out".
      Done (2026-10-12), saving: "Save" in the top bar opens a flyout with what changed (created, changed, deleted, the first twelve listed), the changeset comment (hashtags are taken from it as in iD) and "Upload to the development server". The upload is one changeset through `osm-api`; a conflict or another refusal shows the server's message. Afterwards the stored edits are forgotten and the map is loaded again. Saving needs `?api=dev` (data read from the development server) and a login; on a fixture the button explains that, because the fixture's ids do not exist on that server. `?api=osm` (the real API, reading) can never save. The conversion (`apps/maid/src/save/osm-change.ts`) has unit tests; the upload itself has been run by nobody yet.
      Test for Tobias: open http://127.0.0.1:5173/?api=dev&map=17/52.5/13.4 (the development server's database is nearly empty there), log in, add a point with a tag, press "Save", write a comment, upload, follow the link to the changeset. One or two small changesets are enough.
      Open: nothing is tried against a server; no merge of conflicts (the message only); upload progress for large changesets; the review list has no map highlight.
      Test: save three edits against the local stand-in and read the changeset it received.
- [ ] **C3. Live data, by hand.** The opt-in mode against the real API for a person: reading first, then saving to the dev API. Never from automation.
      Test: Tobias loads his neighbourhood and saves one edit on the dev server.

## Part D: core modules and the first fork

- [x] **D1. Backgrounds.** The existing package `maplibre-editor-layer-index` does the work: background list, overlays, offset. `maid-module-imagery` is only the adapter that puts it into Maid (a Maid module of a few files that registers the layers, the panel and the settings on the extension points). What is missing for Maid is added to the existing package, not built a second time here.
      Result (2026-10-13): `maid-module-imagery` on `@osm-editor-kit/maplibre-editor-layer-index` 0.1.14: "Background" in the top bar lists the backgrounds for the view (best first), overlays as checkboxes, brightness; the chosen one is drawn under the OSM data with its attribution. The list is bundled in the package; tiles are requested only for what a person chose. A stored choice is restored on the next visit and loads its tiles without a new click: confirmed by Tobias on 2026-10-13. Off in automated browsers. Seen: the panel opens in a headless browser, where it is off; no background was looked at by anyone. Not done: offset (the package has none). Draft requests for the package: a country filter from a point, a zoom option, a ranking, smaller data chunks.
      Test for Tobias: open "Background", choose an aerial image, change the brightness, switch an overlay on.
- [x] **D2. Street-level photos.** The same: the existing packages `street-imagery` and `street-imagery-react` do the work, with the viewer in the dock; `maid-module-street-imagery` is the adapter.
      Result (2026-10-13): `maid-module-street-imagery` on `street-imagery` alpha.8 and `street-imagery-react` alpha.10: "Photos" in the top bar switches Panoramax and (with `VITE_MAPILLARY_TOKEN`) Mapillary on, with the packages' date and flat/360° filters; photos and tracks are drawn over the OSM data; a click on a photo opens it in the dock's "Photos" view with its view cone on the map and does not select the feature under it. Everything is off until a person switches a provider on; off in automated browsers. Seen: the panel opens. Nobody has seen photos, the click or the viewer yet. Not done: the dock does not open by itself on a click. Draft requests for the packages: an optional Mapillary token, a stylesheet, a viewport hook.
      Test for Tobias: open "Photos", switch Panoramax on at zoom 15 or more, click a photo point, open the dock's "Photos" tab.
- [x] **D3. Notes and data layers.** OSM notes; user GeoJSON, PMTiles and vector tiles.
      Result (2026-10-13): two modules. `maid-module-data-layers`: "Data layers" in the top bar adds GeoJSON (file or URL), PMTiles and vector tiles, each with a colour and a switch, drawn under the OSM data; URL layers are stored, file layers last until a reload; an editor's config can bring layers. `maid-module-notes`: "Notes" in the top bar shows the OSM notes of the API the data comes from as markers, with the chosen note and its comments in the dock; read-only. The mock API serves invented notes (`fixtures/notes/`). Seen in a headless browser: the notes markers and list on the small scene. Not seen: any data layer. Not done: writing notes, a click on a data-layer feature, a tag filter for data layers.
      Test for Tobias: add a GeoJSON file under "Data layers"; switch "Show notes" on and click a marker.
- D4 (tasks and MapRoulette) moved to "Not planned yet" on 2026-10-13.
- [x] **D5. Lenses and user styles.** A second prepare step, style export and import.
      Result (2026-10-13): `maid-module-lenses`: "Map style" in the top bar switches a lens on: Surface, Lit, Max speed, each with a legend; what no rule matches is dimmed. A lens is data (rules of tags to colour, width, dash) and can be imported and exported as JSON. The renderer has `engine.setLens`, which builds the features again; without a lens nothing changes. Seen in a headless browser: "Surface" on the small scene; a change of lens takes 0.4 to 0.9 s on the dense scene. Not done: points cannot be recoloured, labels and pins are not dimmed, the style export of the architecture note.
      Test for Tobias: choose "Surface" and "Max speed", export a lens, change a colour in the file, import it.
- [x] 2026-11-26: **Maid standard is iD in every app; an editor's own look is its lens** (Tobias). A drawing over all features in view (parking sides, bicycle infrastructure, the lanes' street drawing, dwelling counts, golf hole numbers) is drawn only while that editor's lens is the active one (`options.lenses: lensChoice` of the module, `LensSource` in `packages/style`, `whileLens` in the renderer); aids tied to the selection or a task (the bands of the selected road, tasks, notes, photos) stay in every style. `lenses({ defaultLook })` is removed. Under automation no lens is on at the first visit, so `check-bike-style` and `check-lanes` ask for it in the URL (`lens=bike-infrastructure`, `lens=lanes`) and report that `lens=none` draws nothing of it.
- [ ] **D6. Radnetz Berlin as an app.** `apps/radnetz-berlin`: a config and its own modules, with no change to a package. This is the measure of success from the [extensibility plan](../extensibility-plan.md).
      What it takes over from the fork, feature by feature, with a proposal for each: [radnetz-features.md](radnetz-features.md). To be confirmed by Tobias before D6 starts.

Each of these gets its test line when it is planned in detail.

## Part E: from the comparison with iD and the fork (Tobias, 2026-10-13)

Asked for in one session; worked by parallel agents, one folder each. The reports of the test comparison are in [docs/research/id-tests](../research/id-tests/). State as of the last edit of this list.

Done and committed:

- [x] iD's 2196 unit tests accounted for per area (covered, adopted, todo with a feature, not applicable).
- [x] Points and vertices show hover and selection.
- [x] Delete as an operation with iD's rules; the neighbour is selected after a vertex is deleted.
- [x] Eight more validation rules (11 of iD's 14).
- [x] Related tags under their field; favourite feature types with number keys.
- [x] Photos: dark mode, the shared button look, details, link to the provider; comparison with Mapillary.

In work (an agent each):

- [x] Times shown local and relative, with the other form in the tooltip (date-fns, `@date-fns/tz`).
      Result (2026-10-13): built in bfe6595: times in the browser's time zone, relative where recent (date-fns in `packages/ui`). The tooltip form was not checked.
- [x] Bugs: a point that becomes a vertex is summarised as deleted; neighbours are not validated again after a deletion.
      Result (2026-10-13): built in c9e1408: a point that becomes part of a way counts as changed, and neighbours are checked again after a deletion.
- [x] Relations: review against iD, strong tests for member order, improvements in the inspector; then the map side (highlight members, load a relation in full).
      Result (2026-10-13): built in 0cddca7 (inspector), 52a3502 (member order), 439f17b (tests), b4208b4 (map side) and e9e688c (joins and splits).
- [x] Preset changes from an editor's config (`withChanges`), with an example and documentation.
      Result (2026-10-13): built in c756bc9: `withChanges` in `packages/presets`, an example in `apps/maid/src/preset-changes.example.ts`, the package README.
- [x] An info popover for fields and feature types (the tag's description from the OSM wiki, on a person's click only).
      Result (2026-10-13): built in c756bc9 (`packages/ui/src/InfoPopover.tsx`): the wiki is asked only on a click, once per tag in 30 days.
- [x] Address field as in iD.
      Result (2026-10-13): built in c756bc9.
- [x] Direction markers: short ways, the selected way's direction, one-sided line styles, view cones of points.
      Result (2026-10-13): built in 229963b and 99cdfb9. The view cones of points are not checked (unverified, 2026-10-13).

Waiting for the renderer to be free (one after the other):

- [x] Points: iD draws the pin only; Maid always draws a dot under it. House numbers on address points and buildings, as close to iD as MapLibre allows.
      Result (2026-10-13): built in 7a5e7f9 (the pin is the point) and 1a46967 (house numbers on plaques).
- [x] Things on top of each other: the first is selected as in iD, a small marker says there are more, a list switches between them; also on right click. For lines and points.
      Result (2026-10-13): built in bbda5ba.
- [x] Side indicator and width band on the map while a field has the focus.
      Result (2026-10-13): built in 1f5cb67; the band going away after a value is confirmed and when the pointer leaves the fields is fixed in 4ea65cd and c637528.
- [x] Measuring tape for width fields.
      Result (2026-10-13): built in f7d5431: a button in the label line of every width field, two clicks on the map, the ground distance to one decimal as one undo step; Escape cancels.
      Test for Tobias: select a road, add the field "Width", hover its label, click the ruler, click the two kerbs.
- [x] Validation: measure the speed of all rules on the dense scene; decide between the main thread, a worker and WASM from the numbers.
      Result (2026-10-13): measured in 919405b (an edit is checked in 4 ms on the dense scene). The decision is in [validation-performance.md](../research/validation-performance.md): main thread, no worker, no WASM for now.

Waiting for preset changes and field types from modules:

- [ ] Traffic sign field with `@osm-traffic-signs/id-field`.
      Result (2026-10-13): partly, in c9f7fa2: the module has the presets and a plain text field, not switched on. The package's sign picker is not mounted (it is built for iD), so the item is not done.
- [x] Image fields for all image keys (no infra3D: that is a module of its own).
      Result (2026-10-13): built in 0ef2a8b: a field for the image tags, and "Use this photo" in the viewer.
- [x] Surface and smoothness by photo with `@osm-editor-kit/surface-smoothness-data`.
      Result (2026-10-13): built in 4c9f6b8 as a module that is not switched on (the data package is GPL-3.0-or-later and Maid is ISC: a decision is needed before it is in the default editor).

At the end:

- [x] One or two code reviews for speed and for simpler code, with the findings applied.
      Result (2026-10-13): one review each, [review-performance.md](../research/review-performance.md) (14 findings, 7 applied) and [review-cleanup.md](../research/review-cleanup.md) (20 findings, 5 applied and 3 in part). Biggest gains, measured headless: moving 300 buildings 34 ms per pointer move instead of 647 ms; a commit after 50 tag edits is validated in 0.6 ms instead of 20 ms; a redraw of a moved 519-node way 0.13 ms instead of 9.6 ms. The open findings are listed at the top of each file. Not shown in a browser benchmark: there is no earlier dense run of the same state to compare with.
- [x] One list of all missing features from the area reports.
      Result (2026-10-13): [missing-features.md](../research/missing-features.md) (c637528). Built from it since: reverse and orthogonalize keep data (72bd175), midpoint handles (2a36487), move keeps the neighbours' shape (194a5f8).

Waiting for a decision by Tobias: bugs in the model that lose data (reverse with semicolon values) need a change to code that is kept identical to Rapid; field defaults when a type is chosen; hide a feature only when all its filter categories are hidden; trimming of `note`, `description`, `fixme`; restore the last map position; combo option order; emptying a translation's code; seven favourites with fixed keys.

## Not planned yet

A local fix list from another project (asked by Tobias through the tilda-geo session on 2026-10-29: Markdown text, select the element, apply a tag change after a click) is covered by the private task lists (section "Private task lists" below); skill `maid-task-file` tells other projects how to write the file, including from MapRoulette's `.geojsonl` Tag Fix form, which Maid does not read itself.

Editing beyond 85°S (the Antarctic plateau), where Web Mercator ends: possible with MapLibre's experimental `addProjection` and a polar CRS, but without imagery, since no background Maid offers is cut in that CRS. iD and Rapid cannot either ([projections-and-coordinates.md](../research/projections-and-coordinates.md), 2026-11-11).

GPX, measurement and history panels, keyboard shortcut help, the published npm packages and their release routine. They are listed so that nobody assumes they are covered. (Translations and turn restrictions stood here until 2026-10-13: both are in work now, see Part F.)

## Not doing

- **The walkthrough** (iD's interactive tutorial). Decided by Tobias on 2026-10-12: Maid will not have one.

## Log

Results are written under the step. Longer findings go to `docs/research/`, decisions to `docs/adr/` or the architecture chapters.

## Part F: the queue after 2026-10-13

Everything that was decided or asked for on 2026-10-13 and is not built yet, so that nothing is lost between sessions. The decisions are in [ADR 0009](../adr/0009-decisions-of-2026-10-13.md); the studies are named per item. Order inside a group is the proposed order of work.

Built since the queue was written, with the commit and a line on what to try, is listed first. Items that are only partly built stay open, with what is built noted on them.

### Done since the queue was written

- [x] 2026-10-17: the relation column. "Open" on a relation (in a feature's Relations section, or in a relation's Members section) shows its members in a column beside the inspector; the inspector becomes a card inside it and keeps the selected feature. A member row selects that member, the column's head selects the relation itself (its tags, help and Reroute are then in the inspector). The selected row docks onto the card like a tab, group headings stick and stack, "Fly to" for members out of view, "Add it" for a selected feature that is not a member. Closing: the head's ✕, "Close" on the card, Escape or a click on open ground. Prototype: [relations-sidecar.html](../prototypes/relations-sidecar.html); route tagging read from the wiki once: [route-relations-recommendations.md](../research/route-relations-recommendations.md). New check `bun run check-relation-column` (scene `relations`, 31 checks with reordering and removing, all three apps).
      Test for Tobias: Maid Bicycle on the relations scene, select Müggelheimer Straße, open "Relations" in the inspector and click "Open" on Bus 162; click members, the head, "Fly to"; select a road that is not on the route and use "Add it".

- [x] The night of 2026-10-15 to 16: relations (everything decided, see [relation-handling.md](../research/relation-handling.md), "Done in the night"), the way table in maid-bicycle ([way-table.md](../research/way-table.md)), rerouting a route in maid-bicycle, issues in data the person did not edit ([issue-scope-ux.md](../research/issue-scope-ux.md)), all iD URL parameters ([08-url-state.md](../architecture/08-url-state.md)), the background offset, grouped directional fields, the parking quick buttons that cycle, three apps on GitHub Pages ([deploying.md](../deploying.md)).
      Test for Tobias: <https://osm-editor-kit.github.io/maid/>, then Maid Bicycle: select a road and open "Way table" in the dock; select a bicycle route and use "Reroute a stretch"; select a route and see its gaps and arrows on the map.

- [x] The shell is a package, and `apps/maid` is a config and an entry (steps 0 to 4 of the [shell plan](../research/shell-package-plan.md)); an app is `mountEditor(root, app)`.
      Result (2026-10-13): built in 5251d50 (the 82 files moved, although that commit's message names only operations), a1eb73e (`apps/maid` as config and entry) and a383355 (the app as an argument). Test for Tobias: `bun run dev`, then open <http://localhost:5173> and <http://localhost:5176>. Both start with their own settings and journal. Login on 5176 says it is unavailable until its redirect is registered.
- [x] `apps/maid-bicycle` as a second editor on port 5176, with the default modules and the traffic sign module.
      Result (2026-10-13): built in a383355. Test for Tobias: open <http://localhost:5176/?scene=small>. The top bar says "Maid Bicycle", a placeholder name. The Radnetz features are not in it yet.
- [x] Operations refuse a feature that is less than 80 % in view ("too large", as iD and Rapid).
      Result (2026-10-13): built in 5251d50. Test for Tobias: zoom in until a long road runs off the screen, select it and try Straighten, Square, Make round, Disconnect, Extract, Flip or Delete. Each is refused with "not enough of it is currently visible". There is no power-user switch.
- [x] A custom background, as in the Radnetz fork: add, name, edit and delete from a tile URL template; stored as a list.
      Result (2026-10-13): built in 05afc8b. Test for Tobias: in the Background panel, add a custom background from a z/x/y template, rename it, change it and delete it. The panel has not been looked at in a browser yet.
- [x] A background from a link holds for the visit: `background=custom:<template>` shows that background and stores nothing. A refused template gives a toast with the reason.
      Result (2026-10-13): built in 3bb1edd. Test for Tobias: open the editor with `background=custom:` and a template. The background shows; after a reload the stored choice is back.
- [x] Presets, fields and defaults that are bound to countries apply only there. The address field takes its layout from the country and offers streets, places, cities, postcodes and house numbers from features within 200 m.
      Result (2026-10-13): built in 9279de9 (presets and the address logic) and 3bb1edd (the inspector and the field). iD writes `crossing:markings=yes` in every country; the country only changes which field is shown and which options it lists. Test for Tobias: select a footway crossing in the small scene (Berlin). Its marking field lists the Germany options, and the tags written are the same as before. Type a street name near a building in the address field and see the suggestions.
- [x] Key and value suggestions from taginfo in the tags sheet, as iD.
      Result (2026-10-13): built in 7a7d1cb. Test for Tobias: in the tags sheet, type three characters of a key. Taginfo's suggestions appear; choose one with the arrow keys. Not tried against the real service yet (see Waiting for Tobias).
- [x] A test forbids requests that bypass the editor's fetch, and a wiki's `maxlag` refusal waits 5 seconds before the retry.
      Result (2026-10-13): built in 2c4b73b. Test for Tobias: nothing on screen. `bun run check` runs the scan in `packages/core/src/fetching/no-direct-fetch.test.ts`; a direct request outside the editor's fetch makes it fail.
- [x] The map can be turned: Alt or Control with a drag on open map; Shift with the left and right arrows in steps of 2.5 degrees; two fingers on a touch screen; a compass button and the key N set north up again; a link and the stored position keep the turn. A zoom to a feature keeps a turned map turned.
      Result (2026-10-13): built in be55541, and the zoom to a feature in 3bb1edd. Test for Tobias: hold Alt and drag on open map, press Shift+Right, then press N. Tilting is not built; the map is only turned.

- [x] "Too large" with a turned map: the share in view is measured against the view itself, not the larger box around it. With north up the result is the same as before.
      Result (2026-10-13): built in 827a9f8. Test for Tobias: turn the map with Alt and a drag, zoom in until a long road runs off the screen, select it and try Straighten. It is refused as it is with north up.
- [x] Several features in the inspector: a list (click selects one, x takes one out), the type or "Multiple types", the fields all of them have, the tags all of them share with "Multiple values". A change goes to all as one undo step; a read-only feature in the selection refuses the change, and a toast says so.
      Result (2026-10-13): built in fc45983 and d0d7c6d. d0d7c6d adds: a typed value in the tags sheet goes to all; renaming a key keeps each feature's own value; removing a row removes it everywhere; the type of several can be changed, each keeps its own other tags, in one undo step, and the list offers only types that fit every geometry; the issues of all selected features, in iD's order. New browser check `bun run check-multi` (11 steps). Fixed in passing: changing a filter after an edit caused an error in the map library.
      Test for Tobias: select three features with Shift-click. See the list, the shared fields and tags; change a shared value and undo it. Then select two features of different types and change the type of both.
- [x] Checks for each app: every check takes `--app maid|bicycle`. `bun run check-all` runs the eleven checks, compares their counts with the expected ones and writes a report. `bun run check-config` tests both editors' configs without a browser: unique module ids, known extension points, fixed ports.
      Result (2026-10-13): built in 2a3e9be; both editors pass all eleven checks.
      Test for Tobias: run `bun run check-all` and read the report it names; run `bun run check-config`. Both exit 0 when all is well.
- [x] Saving again without a reload: after a successful upload the edit history is emptied and the view loads again after 2.5 seconds, as in iD and Rapid. A selected new feature stays selected under its new id. The save button is no longer blocked after a save, and edits made after it are kept for a restore again.
      Result (2026-10-13): built in dce9e86. Not yet tried on the development server by a person (see Waiting for Tobias).
      Test for Tobias, five steps: (1) on the development server, with `?api=dev`, log in and add a bench; (2) save; a toast shows and the map loads again after about 2.5 seconds; (3) move the bench; (4) save again; (5) changeset B must contain exactly one changed node, with the id from changeset A.
- [x] Map zoom: below the load zoom (16) the loaded lines, areas and points stay drawn down to zoom 12, without vertices and labels; below 12 only the selection is drawn. New data still loads only from zoom 16. A switch in the top bar, "show only the selection", works at any zoom for the visit. The camera stops at the world view, as in iD and Rapid.
      Result (2026-10-13): built in 56a497f.
      Test for Tobias: with data loaded, zoom out step by step. At 12 to 15 lines and areas stay, points show as dots, no vertices or labels. Below 12 only the selected feature is drawn. Turn on "show only the selection" in the top bar. Zoom out to the world view and no further.

### Order after the parking editor (decided by Tobias, 2026-10-13)

1. A performance round on the current state: all three editors measured again, bottlenecks found and fixed. The aim is to be faster than Rapid in every scenario. Zooming out being slower is accepted for now.
2. Count the comparison with iD again ([missing-features.md](../research/missing-features.md)) and strike what was built.
3. Finish the translations.
4. The gaps in editing (turn restrictions, Wikidata and Wikipedia fields, "ignore this issue", lasso, field defaults on "Add field").
5. Cleanup (`/unslop-code` phases 3 to 10, the remaining native tooltips, splitting `engine.ts`).
6. The Radnetz modules for the bicycle editor, after the parking editor: both need the same parts (side fields, an app's own operations and validation rules).

Notes for the parking and the bicycle editor: a TILDA notes module used by both. Its config names the region and the folder id, so that switching it on for a project is one line.

### Where things stand at the end of 2026-10-13

Three editors run from this repository: `apps/maid` (5173), `apps/maid-bicycle` (5176) and `apps/maid-parking` (5177). `bun run check` is green, the three apps build, and `bun run check-all --app <name>` passes for each (eleven browser checks, twelve for parking). Nothing is pushed.

Built after the lists below were written, each with its commit:

- The parking editor: presets, quick-tag buttons, side lines, the restriction field, nine validation rules, three operations, reviewed and corrected (f488630, 8b2a72d; the brief and the review are working documents kept outside this repository).
- Imagery series: one row per series with its dates as buttons; the layer index package at 0.2.0 (69647e2).
- The measuring magnifier, and the width band hidden while measuring (6f2f871).
- New features are exempt from "too large"; `created_by` names the app and its version (15a52b6).
- Loading: country checks without area maths, marker images on demand, pins from zoom 18, the pin of a hovered or selected point from its own source, the inspector and the panels after the first picture, the presets after the map is ready (d1158bc, 5c12424, 6539299, 4b01b0e). The analysis and every measurement are in [performance-2026-10-13.md](../research/performance-2026-10-13.md).
- The benchmark: each app, a lens, edit latency for all three editors, budgets as warnings, a watchdog per phase, "map drawn" apart from "everything fetched" (15b9f1e, 838438e, ddcced1).

What the day's measurements say (quiet machine, medians; the last full comparison is the run labelled `final` in `reports/`):

- Maid loads, pans, zooms and edits faster than Rapid in every measured number, and faster than iD everywhere except "ready", where the two are within a few tens of milliseconds.
- An edit (dragging a node, changing a tag) is on screen after one frame on every scene; iD takes 75 to 100 ms on the medium and the dense scene, Rapid two frames.
- Rust is not needed for anything measured: validation costs 0.2 to 0.5 ms per edit. The one candidate would be a check of everything loaded, which Maid does not do.

Open from today, beyond the lists below:

- One benchmark run in 17 stalled for five minutes while loading the dense scene (before the watchdog existed). Not explained. The hover-phase hang was a race in the benchmark's probe and is fixed.
- The presets chunk is fetched with `prefetch`; whether a real host serves it from the cache on the later import is unchecked (the local preview sends `no-cache`).
- Two build flags mark `packages/ui/src` and `packages/presets/src` as free of import-time effects. A file there that is imported only for an effect would be dropped from the build without a warning; a check for that is missing.
- "Select until the inspector shows it" still misses some clicks in Maid and Rapid; the report shows the misses.
- The parking editor: nobody has mapped with it. Open in it: German for the lens legend, the undo texts of the buttons and iD's own preset names; rules that need a distance (an area next to a road); "parking area from this side"; sign to tags; the cost of the side lines in the browser; whether the 14 rows of buttons should fold.
- Resolved 2026-10-13: the surface data package is MIT from 0.1.0 and has no GPL icons; the emoji replace them ([surface-data-licence.md](../research/surface-data-licence.md)).

Recommended order from here: a person maps with the parking editor and saves once on the development server; finish the translations; the TILDA notes module; the Radnetz modules; count the comparison with iD again; cleanup (`/unslop-code` phases 3 to 10, split `engine.ts`).

### Decided by Tobias on 2026-10-13, evening

- Our own packages (`@osm-editor-kit/*`, `@osm-traffic-signs/*`) are exempt from the five-day wait in `bunfig.toml`, so that a new version lands at once.
- Language: the link's `lang=`, then the stored choice, then the browser's language, as iD. An app's own default comes last.
- Pins appear from zoom 18 (MapLibre), not 17.5: the map prepares a layer from the whole zoom level below its start, so 17.5 made every pin image at zoom 17 before one was drawn.
- "Too large": features created in this session and not yet saved are exempt, as in Rapid. No power-user switch.
- `created_by` in a changeset is the app's name and version ("Maid Parking 0.1.0").
- Resolved 2026-10-13: the surface and smoothness data is MIT from 0.1.0 (the question of where it comes from and how we use it is answered in [surface-data-licence.md](../research/surface-data-licence.md)). The translated texts are plain texts; the pictures have their own licence.
- Performance: no synthetic scene of 500,000 nodes. Test what is realistic in OSM, and cap what nobody can work with instead. Next: "ready" faster than iD, the CPU time while zooming, and the time from an edit (drag, typing a tag) to the picture, measured for all three editors. Rust: measure first, then decide.
- Performance budgets are warnings. The crisis is being slower than Rapid or iD. A cost that buys a feature is decided case by case; a feature of one editor (parking) must not slow the others.
- The benchmark covers each app, and a lens switched on.

### Decided by Tobias on 2026-10-13, night (from the recount of the comparison with iD)

Build now, from the ten gaps that matter most ([missing-features.md](../research/missing-features.md)):

- Recently used presets and preset categories in the type picker.
- Labels for `ref`, routes and networks, not only names.
- Combo fields: completion while typing, Escape and Enter.
- Deprecated tags are reported, with the fix that upgrades them.
- Wikipedia and Wikidata fields.
- Relations: create a new relation, load one missing member, nearby relations first.
- "Ignore this issue" for warnings, kept in the browser's storage.
- Turn restrictions, as a module of its own (`packages/module-turn-restrictions`), built so that its parts serve other cases; built by one agent and reviewed by another.
- Search for coordinates, OSM ids and places: a button with a flyout in the top bar, Ctrl/Cmd+F (Cmd+K is kept for a later action bar).

Not wanted: iD's keys for stepping along a way's vertices and for parent and child (`[`, `]`, Ctrl+arrows). Maid has its own way to pick among features.

Also decided: the editor is deployed to GitHub Pages by a workflow, a fork chooses the app in `deploy.env`; the deployed editor reads the real map read-only by default and can be switched to the development server in the account menu. The Mapillary token is a commented constant (`apps/mapillary-token.ts`). The street space editor of osm-editor-kit is reviewed for what Maid can adopt ([street-space-editor-review.md](../research/street-space-editor-review.md)).

### Waiting for Tobias

- [ ] Saving on the development server (dce9e86): the five steps under Done. Not yet tried by a person.
- [ ] C2: try login at `http://127.0.0.1:5173` and saving with `?api=dev`.
- [x] Licences: surface and smoothness by photo is switched on (decided 2026-10-13). Resolved 2026-10-13: the data package is MIT from 0.1.0, and the GPL icons are replaced by emoji.
- [ ] Look at on screen (nobody has): the ruler icon, the red state of a too long value, the favourite number fields, the toasts on a narrow window, the three places with the shared segmented control, the address dots.
- [ ] A real background with a minimum zoom: offered and drawn from `#map=<minzoom>`, not one level later (cannot be checked offline).
- [ ] Turned map on a Mac: Ctrl-click on open map no longer opens the menu, because Ctrl with a drag turns the map. Needs a person's test. [rotate-and-tilt.md](../research/rotate-and-tilt.md)
- [ ] Turned map: Shift+Right turns clockwise, as in Rapid. This reverses MapLibre's default; to confirm.
- [ ] Custom background: nobody has drawn a real custom background yet.
- [ ] Second OAuth redirect for port 5176 (a second OAuth app, or a second redirect on Maid's app). Login on 5176 is "unavailable" until then. [shell-package-plan.md](../research/shell-package-plan.md)
- [ ] Taginfo suggestions: not tried against the real service yet.
- [ ] "Too large": Rapid's power-user switch and its exemption for unsaved features are not adopted (iD has neither). Tobias may decide.

### Editing and data

- [x] 2026-10-27: the route overview. A route relation's column starts with a line diagram like a Wikipedia railway sidebar: start, stops and platforms, guideposts and other points, junctions with the loaded network (waymarked routes only), gaps, side lines as lanes, the end; a km column; "Schematic" or "To scale". Members the line cannot place (not loaded, sub-relations, unknown roles, points far from the line) are groups below it that open to list them. Every issue has an (i) with what it is and what to do; "Remove the duplicate" is the one fix. Hover works both ways (a row lights the member on the map, a member under the pointer lights its row; `engine.subscribeHover`). The analysis is the new package `packages/route-analysis` (plain data, ready for a worker), with generated routes and mutations for a fuzz test; `bun run bench-route-analysis`: 1,000 ways in about 10 ms, 20,000 in about 300 ms; no worker or WebAssembly yet (reasons and trigger in [relation-overview.md](../research/relation-overview.md)). New check `bun run check-route-overview` (28 checks, all three apps). A code review (2026-10-28) fixed: state carried to the next relation, the column jumping away from the diagram on a click, focus in the notes, analysis on every selection, hover lighting, the overview folds and scrolls in itself.
      Not done: real large routes (the fixtures hold the members inside their box only; a full fixture waits for Tobias's choice), a junction next to a guidepost is still two rows, sticky group headings.
      Test for Tobias: Maid on the relations scene, open Bus 162 (r6783678) and the Müggel-Spree-Weg (r3001299) in the relation column; switch "To scale", hover rows and the route on the map, open the (i) notes, open "Not loaded".
- [ ] Next for relations (parked by Tobias, 2026-10-21): the column only for route-like relations; area relations (building multipolygons, `type=building`) list their members in the inspector, with the data of members that have tags of their own. Measurements and plan: [area-relation-members.md](../research/area-relation-members.md).
- [ ] Relation column, open: edit roles in the column (today in the member's Relations section); load all missing members at once (one at a time works); dim the rest of the map while a relation is open (needs the tool layers moved above a wash and about ten redraw layers, see the renderer's focus layers); an arrow at the map's edge for a hovered member out of view; the column in the phone's bottom sheet (it is desktop only); Reroute next to the route's ways; help texts per relation type from [route-relations-recommendations.md](../research/route-relations-recommendations.md); the dock reduced to the way table behind a tab at the map's bottom edge (prototype), with Issues, Photos, Notes and Data moved elsewhere. Built since: drag and Alt+arrow reordering in the column, the open relation in the URL (`relation=`), selecting a relation opens it, all members listed (a group of more than 1000 has its own "Show all"). Nested relations: a path of the parents above the head (the way the person came first, "Also in" for other parents), a sub-relation in the list is entered, selecting another relation switches the column, and the open relation's own memberships live in the path instead of the inspector.

- [ ] Notes from zoom 14, with a toast when the limit cut the list. Editing below the load zoom, the selection at every zoom, the switch and the world view are built (see Done: 5251d50, 56a497f).
- [ ] Zoom, open: point dots at zoom 12 to 15 keep their size and crowd the map (to tune); 34 more layers (114 instead of 80), cost not measured on the dense scene; hover and relation-member highlights are not drawn below the floors; `check-render` references need a review before saving new ones; pan timing at zoom 12, 14 and 16 on the dense scene is not measured.
- [ ] Several features at once: the "Multiple values" state in every field; Shift-click on open ground keeps the selection; lasso. Base built in 49fe526; the inspector for several, mixed tags, the type change, shared issues and the read-only refusal are built in fc45983 and d0d7c6d (see Done). [multi-selection.md](../research/multi-selection.md)
- [ ] Several features, open: relation membership for several; the type picker's empty search shows the first 50 types by name (iD shows its defaults); the issue list for several is ordered by type as in iD, while the single list is ordered by severity; `check-multi` does not cover the type change and the issues yet; a pasted `key=*` on a mixed tag is refused with a message (iD skips it silently).
- [ ] Tags as a sheet: the React grid and `TagSheet`, the browser check `check-tags`, the inspector switched over (the old tag rows go), suggestions. Core built in b7535df; the mixed state built in d0d7c6d (see Done). [sheet-design.md](../research/sheet-design.md)
- [ ] Countries: the restore list has no position for ways and relations; multipolygon holes are ignored in "inside the building"; a child app's own presets and fields cannot carry a location set; the country data costs about 0.25 MB gzip at startup, and the first use of large sets about 140 ms (warm when idle?).
- [ ] Custom background: a key inside a path segment is not redacted in the cited name; the mark on the Background button when a link sets the background is open.
- [ ] "Too large": point-to-area has no rule.
- [ ] Wikidata and Wikipedia fields as iD.
- [ ] Turn restrictions field as iD (large).
- [ ] "Ignore this issue" on warnings, as iD, in Maid's UI.
- [ ] "Add field" writes the field's default as iD does (found by the presets comparison).
- [x] 2026-10-28, Tobias: a dragged vertex snaps onto the vertices of its own ways too, as in iD (`snap-aim.ts`). A corner that two areas share can be dropped on the next corner of the second area: the two nodes merge, the older id survives, tags and ways go to it ("Merged two neighbouring nodes of a way"; a line closed or looped onto itself: "Connected a way to itself"). The old refusal "joined to its neighbour" is gone; a drop is refused when a way would be left with too few nodes (the last edge of a line, a corner of a triangle, a line of three nodes closed on itself) or an area would touch itself at one node (a corner dropped on the opposite corner). Alt still moves the node without a snap. Check: `check-interactions` (new: neighbour merge, shared corner onto the next corner, undo). Test for Tobias: select two buildings that share a corner, drag that corner onto the next corner of one of them: one node is left at that corner, both buildings use it; Cmd+Z puts it back. The same drag with Alt held just moves the corner.

### Loading and storing

- [ ] Fetching with TanStack Query: one client, reference data fetched once per session, a gate per service (Wikimedia one request at a time), at most two retries and none on 4xx, a pause with a standing toast on 429 and 509, map data tiles with a time limit, cancelling and a wait after an error, street-level photo queries keyed per tile, the photo layer off until switched on, one switch that stops every remote request in automated runs. [fetching-audit.md](../research/fetching-audit.md) Built so far: the no-direct-fetch test and the 5 seconds on `maxlag` (2c4b73b, see Done above).
- [ ] Fetching, open: requests made inside third-party packages (street-level photos, PMTiles, MapLibre tiles) are outside the editor's fetch; the sprite loader in the shell is on the allow list with a TODO.
- [ ] Taginfo, open: the suggestion list does not scroll the highlighted option into view; keystrokes can queue several requests behind a pause.
- [ ] Turned map: tiles, notes and imagery load for the box around the view, which is larger than the view (more requests). The "too large" rule with a turned map is built (827a9f8).
- [ ] What a link may do: the URL wins and never writes storage; the filter banner goes; the first change a person makes is stored; a mark at the control when the view differs from the stored choice; the last map position as a fallback; iD's link parameters act for the visit. Built so far: a `background=custom:` link holds for the visit (3bb1edd). [state-storage-and-url.md](../research/state-storage-and-url.md)

- [ ] Saving, open: a large upload split into several changesets can duplicate the first part when a later part fails and the person retries (present before dce9e86, not fixed). The 2.5 second wait after an upload is copied from iD and Rapid and may be too short for the server (`REPLICATION_DELAY_MS` in `packages/shell/src/save/after-upload.ts`).

### Translations

- [x] Step 1: `packages/i18n` with Paraglide (pinned to 2.25.4), English, German (informal "Du"), French, Spanish; the language choice; the preset texts as one JSON file per language made from the tagging schema; the UI's texts; a script that lists missing keys. [paraglide-study.md](../research/paraglide-study.md)
      Built: Paraglide for the app and per module, the language choice, `i18n-check` ([ARCHITECTURE.md](../../ARCHITECTURE.md#texts-and-languages)).
      Done 2026-11-28: the preset texts in de, fr, es. The tagging schema's translation file of the app's language (`dist/translations/<lang>.min.json`, as it is) is a chunk of its own (de 105 kB, fr 98 kB, es 116 kB gzipped), loaded in parallel with the presets chunk (`presetTranslations()` in each app's `maid.config.ts`); English loads nothing more, and the entry and presets chunks are unchanged. Preset names, field labels, placeholders, option labels, terms, role labels and category names are looked up in that language, then English (`PresetData.localized`, `packages/presets/src/localized.test.ts`). "Add field" and the type search match the shown texts. Texts a module adds or replaces with `withChanges` stay English (the schema's translation of a replaced text is dropped). Not read: language variants (`de-CH`).
      Test for Tobias: open Maid with `?lang=de`, select a cycleway: the type reads "Radweg", the fields "Breite (Meter)", "Struktur" with the option "Brücke"; in "Feld hinzufügen" type "Beleu" and "Beleuchtung" is offered. With `?lang=en` everything is English as before.
- [ ] Step 2: validation, operations and undo labels return a message id with values; the journal stores those.

### The module system

- [ ] Shell plan, steps 5 and 6: the checks for each app (`--app`) and `bun run check-config` are built (2a3e9be, see Done). Open: a contract test per module, and the dev-only `?modules=` page, which can be done in each app's entry alone and is not built. [shell-package-plan.md](../research/shell-package-plan.md)
- [ ] Shell, open points: the six settings stores keep fixed names, not one set per app. (`created_by` names the app and its version since 15a52b6.) Browser checks run against both apps since 2a3e9be.
- [x] Deploying several apps (Tobias, 2026-10-15): `MAID_APP` takes one app or a comma list; several apps go to their own folders with a page of links, and share the `land.html` at the path for the login (`VITE_LOGIN_BASE`). Built with `bun run pages-build` (`tools/deploy/build-pages.ts`). Open: the settings stores have fixed names, so apps on one address share background, theme and the like.
- [ ] Radnetz modules: the TILDA bike infrastructure section with its checklist and rule; "extract a side into its own way" and "merge a cycleway and a footway"; age colours and a way's images for the photo layer; infra3D links; the traffic sign field as a Maid field on `@osm-traffic-signs/converter`.

- [x] 2026-11-12: the overview page of the deployed site as a product page (Tobias): a tile per editor with its screenshot and a button to a good place for its topic, the numbers of the benchmark, the strengths, a comparison of 47 features with iD and Rapid (checked in their code; the Maid columns follow each app's config), a thank-you to iD and Rapid and a list of the projects Maid is built with (`tools/deploy/showcase/`). The same data writes the feature index [docs/features.md](../features.md) (`bun run features-doc`). READMEs for the 18 packages that had none.
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/>: the tiles and their buttons, the table on a phone (it scrolls sideways inside its box), light and dark.

### Architecture follow-ups

From the check of the code against [ARCHITECTURE.md](../../ARCHITECTURE.md) on 2026-10-17. Small fixes were made then (stale key comments, an unused dependency, one `.gitignore` line for all Paraglide output, presets imported by name in the validation tests, a dead query key). These need a design or a larger change:

- [x] **Texts not through Paraglide.** Done 2026-11-26: the texts of `packages/ui`, `packages/shell` and the eight modules without texts (imagery, lenses with their legends, notes, data layers, surface, levels, traffic signs, turn restrictions) go through Paraglide in en, de, fr, es; traffic signs and turn restrictions have their own `messages/`. Still English: the street-imagery preset text (needs the presets API change), the filter names (`packages/filters`), MapRoulette's status names (`packages/maproulette`), the editions' brand detail in `maid.config.ts`, and the headless sentences below. French and Spanish are agent drafts.
- [x] **Headless packages return sentences.** Done 2026-12-02 another way than ADR 0009 item 5: `operations`, `validation` and `renderer` have inlang projects of their own and make their sentences with `m` when they are made (labels are getters), in en, de, fr, es. The same day: the filter names (by id in `packages/ui`), the preset texts modules add with `withChanges` (getters), the apps' brand details, lens legend words and address placeholders. Words: `packages/i18n/GLOSSARY.md`; what is left and why: `reports/i18n-inventory.json`. Test for Tobias: `?lang=de`, open the edit menu, undo a change, the Issues dock and the map filters. French and Spanish are agent drafts.
- [ ] **The shell imports three modules.** `maid-module-lenses` (`connectLenses` in `shell.ts`, `lensChoice` in `bench.ts`), `maid-module-notes` (`NOTES_LAYER_IDS` in `MapView.tsx`, the `NoteSelection` type and the item id `'notes'` in `selection.ts`) and `maid-module-street-imagery` (`streetImageryClick` in `MapView.tsx`). Each needs an extension point: a map click handler, layers that take clicks, a style hook for the engine.
- [ ] **The ui and the shell name module field types and providers.** `STEADY_TYPES` in `packages/ui/src/inspector/fields/Row.tsx` and `HANDLES_SEVERAL` in `mixed-logic.ts` list `streetImages`, `surfaceSmoothness`, `trafficSign`, `parkingRestriction`: a flag on the `inspector.field` item would replace them. `FetchPauses.tsx` names Mapillary and Panoramax. `field-overlay.ts` has a branch for `parking:*` side keys (an OSM key, maybe acceptable).
- [ ] **Packages that reach into `tools/`.** `packages/shell/src/config.ts` imports `tools/ports.ts`, `bench.ts` the bench API types from `tools/refs`; the renderer bench imports the fixtures and the mock API. The ports could move into a small package.
- [ ] **Re-checked on 2026-11-20** (after the editions golf, climbing, buildings, MapRoulette): the five items above are still open. New:
  - **The ui names MapRoulette.** `packages/ui/src/maproulette-tone.ts` holds MapRoulette's teal, and `dock.view`'s `tone` is the union `'tasks' | 'maproulette'` (`Dock.tsx`). Proposal: the tones become data (a `tone` object of class names that the module passes, or a small list of named accents in ui that does not name a module), and the teal moves into `module-maproulette`.
  - [x] (done 2026-11-26, see above) **Eight modules without texts of their own**: imagery, lenses, notes, data layers, surface, levels (new, English only), and traffic signs and turn restrictions, whose texts live in `packages/i18n` (against "a module never adds its texts to `packages/i18n`").
  - **An app's name is written into about ten lists**: `tools/ports.ts`, `APPS` in `tools/bench/args.ts`, the expected counts in `tools/checks/check-all.ts`, `docs/logo/build.ts`, the `dev` scripts in `package.json`, `deploy.env`, `tools/deploy/showcase/features.ts`. Proposal: one list `tools/apps.ts` (folder, short name, port, colour, icon) that the others read, and a `bun run dev` that starts every app in it, so a new edition is the app folder plus one line.
  - **Screenshots of the overview page are made by hand** (`tools/deploy/showcase/shots/README.md`), and golf, climbing, buildings and MapRoulette have none. Proposal: `bun run showcase-shots`, from the queries in that README and each `overview.json`.
  - **The app versions were never raised**: all nine are `0.1.0`, so `created_by` does not tell a changeset of October from one of November. Proposal: raise an app's minor version when it gets a feature mappers can see, in the commit that adds it.
  - Fixed then: ARCHITECTURE.md (stale app counts, `beta` and `favourites` in the config table, the one hook in use, the full list of steps for a new app, a table of where each topic is kept), the app lists in README, deploying.md, deploy.env, AGENTS.md and three module READMEs replaced by links, and `check-config` compiles the texts first (it failed on a fresh clone).
- [ ] Smaller: `packages/core/src/schema.test.ts` reads a JSON file from the model's `src` (needs an export); `packages/renderer/src/build.ts` has a width for `amenity-parking_space` in code instead of the style data; `apps/maid/src/preset-changes.example.test.ts` is a test inside an app. (Every package has a README since 2026-11-12.)

### Drawing tools (parking)

- [x] Five drawing tools as modules for the parking app (Tobias, 2026-10-16): three-click rectangle, Shift angle snap, merge areas, cut an area, divide into rows and columns. Research, plan, status and what to test: [drawing-tools/README.md](../research/drawing-tools/README.md). Hooks: [ADR 0011](../adr/0011-drawing-tool-hooks.md). Checks: `check-rectangle`, `check-angle-snap`, `check-merge`, `check-cut`, `check-divide`.
- [ ] Open:
  - A favourite that starts the rectangle tool.
  - A Shift hint in the help.
  - Merge of multipolygons, and of three or more areas.
  - A cut through a concave shape.
  - A touch alternative to Shift.
- [x] 2026-10-24: **Resize** (module `resize()` in `packages/module-shapes`, on in the parking app). Research: [7-resize.md](../research/drawing-tools/7-resize.md). K or "Resize" in the edit menu and the inspector's command bar puts a box with eight handles around the selection (areas, lines, multipolygons, groups with points), in the shape's own axes (the dominant direction, as Flip long/short), so a stretched building keeps its right angles. Shift keeps the proportions, Alt the centre, both together both; a key pressed during a drag takes effect without a move. The panel shows width × height in metres and the factor, and has the two toggles for touch (a held key turns its toggle round). The map draws the features as they would be over the unchanged data (the selection, the ways connected to it and the points), nodes shared with other features move along as with Rotate; each side stays at least 0.5 m and the box never flips. The data changes once: Enter, Apply or a click outside keeps it as one undo step ("Resized a feature"). Escape, undo, another selection or a change to the box's nodes from outside end it with nothing changed; K during a Move finishes the move first. Refused: a straight line (too thin), a relation with a member that is not loaded, too little in view. New in core: a module mode's drag callbacks get the modifier keys (`ModuleModeDragInfo`), a mode can let undo end it without a step (`ModuleMode.endsOnUndo`), an operation can list its modifier keys for its tooltip (`Operation.hints`, in the command bar's and the edit menu's tooltip). 44 unit tests in the module; check `bun run check-resize --app parking` (32). Reworked on 2026-10-28 after the code review: the preview instead of the work in progress (7-resize.md, "Drawing"). Test for Tobias: `bun run dev-parking`, open http://localhost:5177, draw a building (3, or 33 for a rectangle), press K (or hover the new button in the inspector, or Resize in the right-click menu, to see the tooltip), drag the handles with and without Shift and Alt, on a turned map too, then Enter and undo; try Escape, Ctrl+Z during a resize, and a building that shares a wall or a node with another feature.
  - Decided by Tobias on 2026-10-24: Shift = proportions and Alt = from the centre, the key K, the box in the shape's own axes, shared nodes moving along as in a manual drag (no replacement vertex as M adds), 0.5 m minimum without flipping, the live size, the name "Resize". He still has to try the modifiers and the orientation by hand. Not built: iD's Shift + `+`/`-` steps inside the mode, rounding the size to 0.1 m, a check against hidden connected features (Move and Rotate do not check it either), the help list of keys.
- [x] 2026-11-10: **Extrude** (module `extrude()` in `packages/module-shapes`, on in the parking app only), as JOSM's Extrude from a Mastodon post Tobias shared. Plan: [9-extrude.md](../research/drawing-tools/9-extrude.md). J or "Extrude" in the edit menu and the inspector's command bar on one way puts a handle in the middle of each side; a drag pulls the side out or in at a right angle, the panel shows the distance. New corners by default (a bump), but a corner whose neighbouring side already runs along the pull moves instead, so a rectangle gets longer without a node on a straight line; the toggle "Move side" or a held Shift moves the side without new corners, its ends sliding along the neighbouring sides. A click on the outline adds a corner. Each pull and each corner is one undo step and the mode stays on; Escape, Enter, Done, a click away or another selection end it, and so does undo, which takes back the last pull. 23 unit tests; check `bun run check-extrude --app parking` (20).
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid-parking/?api=osm&map=19/52.38531/13.39869&id=w45898997> (a parking lot in Lichtenrade): press J, pull a side; click twice on a side, pull the part between; Shift; undo. Not saving is fine.
  - 2026-11-12, after Tobias tried it: the panel says that two clicks on the outline give the part between its own grip; the handles of Extrude and Resize's edges are grips (a short bar with three lines, laid along the side) and Resize's corners squares, so they no longer look like nodes (`shared/handle-images.ts`); the pulled side snaps into line with a corner of the way or of a feature within 80 m when it is within 8 px, with a dashed guide from that corner, and Alt pulls freely; the distance label sits just below the grip at every zoom. `check-extrude` 22, `check-resize` 32.
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid-parking/?api=osm&map=20/52.38531/13.39869&id=w45898997>: J, click twice on a side, pull the part out; then make a second bump next to it and pull it close to the first one's height: it snaps with a guide; try Alt. K shows the same grips on Resize.
  - Open for Tobias: the name "Extrude" (de "Extrudieren"), the key J, one undo step per pull; later "as a new area" (JOSM's Alt) and distance steps for parking space depths (9-extrude.md §5).
- [x] 2026-11-12: **Key chips wait for a keyboard** (Tobias, from an iPad: Resize named ⇧ and ⌥ with no key to press). A page cannot ask for a keyboard, and an iPad with a keyboard but no trackpad counts as `touch`, so the key chips (Resize's and Extrude's toggles, tooltips, menus, search, the favourites hint) hide with `nokeys:hidden` until `data-keys` is on `<html>`: at once with a fine pointer, on a touch device at its first key that only a hardware keyboard sends (`packages/shell/src/hardware-keys.ts`, 4 unit tests; ADR 0012 amended). The toggles themselves are what a finger uses; the texts still follow `data-input`.
      **Test for Tobias:** on the iPad without keyboard <https://osm-editor-kit.github.io/maid/maid-parking/#map=20/52.38686/13.40190&id=w36336450>, "Größe ändern" in the edit menu: the toggles show no ⇧ or ⌥ and switch with a tap; attach the keyboard and press Shift once, the keys appear. On a desktop `?device=touch` shows the same until a key is pressed.
- [x] 2026-11-12: the focus ring waits for a keyboard as well (Tobias: the edit menu's first row "Move" had a blue ring on the iPad): without `data-keys` no `:focus-visible` outline (`styles.css`) and no ring on a focused menu row (`ROW_FOCUS` is `keys:focus:`).
      **Test for Tobias:** on the iPad without keyboard <https://osm-editor-kit.github.io/maid/maid-parking/#map=20/52.38686/13.40190&id=w36336450>, open the edit menu: no row has a ring; with the keyboard, press an arrow key and the ring moves through the rows.
- [x] 2026-11-12: **Rotate on touch** (Tobias, from an iPad: in Rotate nothing to touch, a finger panned the map, two fingers turned the map or both). Beside the move handle a second button opens the edit menu (`MoveHandle.tsx`). In the rotate mode both are gone: a round handle on a circle around the pivot with a dashed blue line to it turns the selection, two fingers that turn turn it too (as Go Map!!; the map's touch rotation is off in this mode, a pinch still zooms), and a panel at the top centre as Extrude's has a hint, Cancel and Done; a tap on the map is Done and no longer turns the selection to the tap (`RotateHandle.tsx`). Check: `bun run check-rotate-handle` (22 ok, maid and parking).
      **Test for Tobias:** on the iPad without keyboard <https://osm-editor-kit.github.io/maid/maid/#map=20/52.38686/13.40190&id=w36336450>: tap ⋯ beside the move handle, Rotate; drag the blue handle around, then turn with two fingers; Done, undo; again with Cancel and with a tap on the map.
  - Open: Move in the edit menu on touch still starts the mouse's move mode, which a finger cannot use (the move handle does it); hide it there or let it show the move handle.
- [ ] Open: the keys that still have no touch way: the rectangle's rounding and the room's 45° and 10° steps (a long press is Shift only while drawing lines and areas and dragging a vertex, not in a module mode), and Alt for a free drag. Proposal: a chip row in those modes on touch, as Resize's toggles.

### Cleanup

- [ ] `/unslop-code` phases 3 to 10 (re-exports, legacy paths, the skill reviews, component location, decision lift, semantic HTML, leftovers, texts). Phases 1 and 2 are done (44674af, 16129c3, fb0c7eb). When it is finished: a memory entry on what it changed.
- [ ] The editor's own tooltip on every icon button. Done: the top bar's buttons and the tool rows (Point/Line/Area, undo and redo, the theme switch) share one tooltip group (`TooltipGroup`, `tools/bench/tooltips-check.ts`), with the shortcut in a kbd. Left: about 100 native `title` attributes in `packages` and `apps` (`grep -rn 'title=' packages apps`), most of them in the inspector and the modules.
- [ ] Open findings of the two reviews ([review-performance.md](../research/review-performance.md), [review-cleanup.md](../research/review-cleanup.md)), the largest being the split of `engine.ts`.
- [ ] Small: a length counter in the raw tag rows and the multi-value lists; the upload adding spaces after `;` can push a value over 255; the benchmark handle is exposed in every build; the pill of overlapping features has no animation; a second-tab case in `check-journal`; messages next to their control tied with `aria-describedby`; after undo of a node move the way keeps its cached shape in the model (effect not examined).
- [ ] Checks: a click on a building edge that lies on another area's fill picked the other area. The check now avoids such places; the pick order there is not examined. The journal timing unit test is flaky under load.
- [ ] A benchmark of Maid against iD and Rapid on the dense scene at the current state.

### Indoor and levels (started 2026-10-21)

Research: [indoor/README.md](../research/indoor/README.md). Order decided by Tobias on 2026-10-21: the level basics, then the level mode, then 3D.

- [x] 2026-10-21: the indoor scene (`indoor`, Berlin Hauptbahnhof, cut from the local Berlin extract with Tobias's permission) and the package `levels`: `level`, `repeat_on`, `min_level`/`max_level` read with their problems, the floors of a set of features (45 tests on every level value of the fixtures).
- [x] 2026-10-21: prototype OSM2World (`bun run osm2world-prototype`): the station in 3D, offline; one level takes 10 to 12 s to convert, so it fits a panel for one building, not a live view ([3d-osm2world.md](../research/indoor/3d-osm2world.md) section 8).
- [x] 2026-10-21: the level mode (module `levels`, then in the maid and bicycle apps, since 2026-11-03 in maid-indoor): a floor picker on the map's right edge lists the floors in view (from zoom 17, as MapComplete), choosing one dims the other levels (a global-state paint expression, no rebuild) and locks them (no pick, read-only), new points and lines get the level, `level=` in the URL; "3D" tilts the map and extrudes rooms, floors, stairs and elevator shafts by level, cut at the chosen level. Check `bun run check-levels` (14). Test for Tobias: the links in the chat of 2026-10-21.
- [x] 2026-10-21: features without a level: on a level they are locked and shown dimmed, the eye of the picker's "none" row hides them, and "none" edits only them (the others hidden), to find and fix them; a count of the features in view per level; the pointer on a level that shows makes its features stand out; rule `missing_level` (a station or shop with `layer` but no `level`, fix: set the layer's value). `layer` is never read as a level: it only says what is drawn above what (11 features in the indoor scene have a layer other than their level).
- [x] 2026-10-22: stairs, escalators and ramps between two levels: the "Set level" menu offers the pair of the levels at their ends (and sets `incline` in the way's direction); rules `stairs_level_missing` (fix: both levels and the direction) and `stairs_level_unreached`; in 3D a flight of eight steps along the way, stair areas over all their levels; a "Level" section at the top of the inspector (one level, or "from → to" on stairs with a swap of the direction), whose buttons open the same menu. True slopes would need a custom WebGL layer: MapLibre's fill-extrusion has one base and one top.
- [x] 2026-11-03: indoor is an editor of its own, `apps/maid-indoor` (Maid Indoor, port 5178, Tobias): the level mode with its three level rules and the drawing tools of `module-shapes` (angle snap with lengths, rectangle, merge, cut, divide, resize); turn restrictions and the surface photos are left out. Maid and Maid Bicycle no longer have the level mode. `check-all --app indoor` runs `levels` (34 ok) and the drawing checks; in the agent's Linux Chromium they give the same counts as the parking app, with the known Meta+z undo failures (see Selection highlight). The overview page lists it with its own row. Proposal for the next tool, rooms drawn against the walls: [8-draw-against-walls.md](../research/drawing-tools/8-draw-against-walls.md), waiting for Tobias.
      **Test for Tobias:** `bun run dev`, then <http://127.0.0.1:5178/?scene=indoor>: the floor picker and 3D are there; on <http://127.0.0.1:5173/?scene=indoor> they are not. For a local login add `http://127.0.0.1:5178/land.html` to both OAuth apps.
- [x] 2026-11-03: the room tool of Maid Indoor (Tobias): a button "Room" after Area, on while one building is selected; a click on a wall, clicks for the corners (Shift 45°, Shift+Alt 10°, from the wall), a click on a wall or Enter along the guide back to the start wall make an `indoor=room` on the edited level that shares its wall nodes with the building ([8-draw-against-walls.md](../research/drawing-tools/8-draw-against-walls.md)). New in the core: `draw.tool` items with `placement: 'button'` and `unavailable`; a building outline without a level stands on every level in the level mode. `check-room` 21 ok.
      **Test for Tobias:** `bun run dev`, <http://127.0.0.1:5178/?scene=indoor>, choose a level, select a building (a building part of the station, or a building beside it), click "Room", click a wall, two corners with Shift, a wall again.
- [ ] Next for stairs: snapping across levels while drawing (a flight drawn on level 0 ends on a way of level 1 and gets `level=0;1`).
- [ ] Open: the picker's texts in the i18n files; the level a new feature gets is not yet confirmed by the person (MapComplete asks); levels above 3 come from building levels and make the list long (filter to indoor features?); validation rules from [tagging-model.md](../research/indoor/tagging-model.md) (the parser already reports the problems); OSM2World as a panel for the selected building.

### Upstream sync (started 2026-10-23)

The log of iD and Rapid changes since the pins, with the decisions: [docs/upstream/sync/](../upstream/sync/README.md). Skill `upstream-sync`.

- [ ] Move the iD pin to `develop` (1f6118d or later), `bun run refs-setup`, `bun run style-generate`, then `compare`, `bench-smoke`, `check-render`. Brings iD's CSS for `ford` on roads, `waterway=dam` (and port its stacking exception in `OsmWay.ts` and `classes.ts`), `railway=platform_edge`, the updated Font Awesome icons and pinhead 16 (intents id-21, id-24, id-44, id-49, id-58).
- [x] 2026-11-12: Square merges very close points, and the `close_nodes` rule for the points of a way (Tobias). Square (`actionOrthogonalize`) first merges two consecutive points of the way closer than 20 cm (`SQUARE_MERGE_METERS`; the one that goes has no tags, no other way and no relation; not in ways under 1.5 m), the point left on a straight edge then goes as before, and the outline with such a pair is no longer "already square". iD does not do this: it keeps both points, even at the same place (iD #9155), and a step of a few centimetres counts as two right angles; the adopted iD test now expects the merge. The rule (`packages/validation/src/rules/close-nodes.ts`, iD's thresholds: building 5 cm, path 10 cm, indoor 1 cm, others 20 cm, no boundaries) warns "Two points of … are very close together (3 cm)" with "Merge these points", and the map shows an amber ring with "Very close points" (from z17) at each such pair (`validation-map.tsx`): a pair a few centimetres apart looks like one point. `check-close-nodes` 8 ok.
      **Test for Tobias:** on the deployed Maid, pull an edge with Extrude level with its neighbour so two points almost meet: the ring appears, Square is offered and leaves a clean rectangle.
- [x] 2026-11-12: Square on several buildings that share walls (Tobias: the wall between two buildings was not squared, and in a row of four it moved right on every press). iD squares the selected ways one after the other, so a shared node is moved by each of its buildings in turn. Now selected ways that share nodes are squared together (`actionOrthogonalizeWays`, as JOSM): one common direction, every edge near it or across it lined up with the mean of its nodes, so each building, the shared walls and the outline end square, nodes move a few centimetres, and a second press says "already square". Tested on Tobias's two rows in the small fixture (`test/maid/orthogonalize-ways.test.ts`): no node moves more than 30 cm, the second press moves nothing.
      **Test for Tobias:** the two links from the thread on the deployed Maid Parking, press Q, then Q again: the wall between the buildings is square, and the second press says the buildings can't be made more square.
- [ ] The other half of `close_nodes`: a separate point too close to another point, with iD's exception for a different `layer`, `level` or `addr:floor` (iD 70b17d9, intent id-20; Tobias, 2026-10-23). Needs a query for the points near a point in the rules.
- [ ] A circle from `diameter`, `radius` or `circumference` around a selected point, in metres (iD #9732, intent id-4; Tobias, 2026-10-23).
- [ ] Later, to optimise: drop a GeoJSON or GPX file on the map. Rapid built a DragAndDropSystem for it; Maid builds its own (intent rapid-6; Tobias, 2026-10-23).

### Radnetz fork sync (started 2026-11-20)

Tobias, 2026-11-20: apply the upstream sync to FixMyBerlin's iD fork (`radnetz-mapping`): take its generic improvements into Maid Bicycle, leave the campaign's decisions out. Log and rules: [id-radnetz.json](../upstream/sync/id-radnetz.json), [README](../upstream/sync/README.md#the-radnetz-fork-fixmyberlinid-radnetz-mapping).

- [x] 2026-11-20: 309 commits since iD `32c05ed6f` sorted into 37 intents (5 adopted, 20 already in Maid, 4 later, 4 rejected as campaign-specific, 4 not relevant). Adopted: TILDA packages 0.2.0 → tagging 0.7.0 / core 0.4.0. A cycle track with `cycleway:<side>:segregated=yes` is merged with the sidewalk into a segregated foot and cycle path ("Extract right cycle track" runs "Extract + merge" there); without a sidewalk way it becomes a segregated path of its own; when only one of road and sidewalk is under construction both stay as two lines. Roads under construction count as roads. The bike direction of a way people walk on too writes `oneway:bicycle` and `oneway=no`. "Change to" shows the choices of a planned tag (the separation of a protected lane). The traffic sign field drops `none` once a sign is added. `check-sidepaths` 15 ok, `check-bike-style` 45 ok.
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid-bicycle/#map=19/52.52033/13.40458&id=w4773465> (Spandauer Straße, `cycleway:right:segregated=yes`), right click, "Extract right cycle track": the sidewalk becomes a segregated foot and cycle path (`segregated=yes`), no new way.
- [x] 2026-11-20: the TILDA checklist of Maid Bicycle uses the package's `tilda-geo` profile by default, not `radnetz-berlin` (Tobias): only what TILDA reads; no part widths of segregated paths, no `dual_carriageway`, no reminders for damage signs and barriers. A campaign app passes `tilda({ profile: radnetzBerlin })`.
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid-bicycle/#map=19/52.52033/13.40458&id=w4773465>, section "TILDA": the checklist of the right side no longer asks for `dual_carriageway` or a reminder for damage signs.
- [ ] Widths of shared paths (intent radnetz-width-tools): fields for the cycleway and footway part of a segregated path, a warning when a part is as wide as the whole or the parts do not add up, widths from counted sett stones, a decimal comma in width inputs.
- [ ] Shortcuts `.` and `,` select the next and previous way of the line, with the way table's continuation (intent radnetz-next-way-shortcuts).
- [ ] Side prerequisites: a field per side only where its parent field allows it (`{side}` in `prerequisiteTag`), its value removed when the parent changes (intent radnetz-side-prerequisites).

### osmChange files (started 2026-10-23)

Research and design: [osmchange-upload/README.md](../research/osmchange-upload/README.md) (Kyle Hensel's iD work, iD's conflict check, StreetComplete). Decided by Tobias on 2026-10-23: the base version comes from the OSM history (`<type>/<id>/<version>`), in tests from hand-written older versions in the mock (`tools/mock-osm-api/history/`); a delete of an element changed since is a decision that starts on "keep"; both moved a node less than 3 m apart → the file's position, further → a decision; the entry is in the account menu, the review in the dock with the changes on the map in OSMCha's colours; unsaved changes here to an element of the file refuse the file.

- [x] 2026-10-23: module `osmchange` (`packages/module-osmchange`, in the bicycle app): "Load changes from a file…" in the account menu (new extension point `account.item`) reads an osmChange file, asks the server (the mock in development) for the current state and the base version of each element, merges per key and per geometry (three-way), and lists in the dock what needs a decision (open), what was merged and why (folded, with the reason), what applies as it is and what has nothing to do. "Apply" writes one undo step; the person uploads it with the normal save. After loading, the map flies to the elements to decide (else the merged ones, else the rest), or to the first of them when they are more than 2 km apart. 50 unit tests on hand-written files whose ids exist in `fixtures/small`; check `bun run check-osmchange --app bicycle` (29). Test for Tobias: on the dev server, export a few changes from Go Map!! (or JOSM: File → Save as .osc), change one of the same elements on the dev server meanwhile, load the file in Maid Bicycle, decide, apply, look at the result in the upload list, then upload.
- [x] 2026-10-23, after Tobias's first test: what needs no decision is written on loading (one undo step named after the file), each decision as its own step when it is made (a changed decision replaces it); no "Apply" button, the review only shows and highlights ("Show on the map" switches the colours). The groups are disclosures with their count (only "To decide" open; new elements and unchanged ones apart), each row says what the file changed ("only moved, 2.1 m", "tags: surface", "nodes of the way") and the versions only where they differ; the map icon of "Fly to" shows the element. Check (27).
- [x] 2026-10-23: the changeset says where the changes came from (Tobias): `osmchange:created_by=<the file's generator>` (no OSM pattern for this was known; the wiki was not asked, core rule 1), and the save form starts with "Changes from Go Map!! 6.2.1, merged with the current map in Maid", while the editor holds changes of the file. New extension point `changeset.tags`. Check (29).
- [x] 2026-10-23: new elements against the server (match.ts): Maid asks the server for small boxes around the file's new nodes (`map?bbox`). A new node with the same tags within 0.5 m, or a new way with the same tags over the same nodes, is on the server already (the file read again after its upload): not created again, and the file's references go to it, so the changes around it compare equal. A new point of interest near an existing one with the same main tag that was added after the file's element (its timestamp, else the last 24 hours) is a decision: create it too, or use the existing one. After an upload the review is cleared (new hook `changeset.uploaded`). Review texts as Tobias asked (a short list, "Highlight differences", the groups with check marks), no "Close". Dock: only the tabs that show something (Issues with issues, Notes with a chosen note, Way table with a selected way, Photos with an open photo, the import with a file); "Data" is gone; the tabs float on the map's edge. Check (31).
- [x] 2026-11-04: the file's own changeset tags (`<changeset><tag …/></changeset>`, as osm-api writes them) reach the save form (Tobias): its `comment` follows Maid's suggestion ("… merged with the current map in Maid. Comment of the file: …"), its `source` fills an empty source field. `changeset.tags` items may suggest a `source`. `check-rectangle` passes again (24): open ground ignores the hover and selection halos, a far corner keeps clear of every node of the data (not only the drawn vertices), undo is Ctrl+Z off macOS. Check `check-osmchange` (31). Test for Tobias: load a file with a `<changeset>` block in Maid Bicycle and open the save form.
- [ ] Open: duplicates cannot be checked in the browser, as the fixtures have no timestamps (unit tests only); "Issues" hidden without issues also hides the switch for existing issues; an undo of one decision is not seen by the review (the map loses the change, the list still shows the choice as made; an undo of the load step is seen: a notice, and the decisions are locked); relation members are compared as a whole list (no diff3); a delete only knows the ways and relations the map has loaded (the server's `if-unused` catches the rest at upload); the new untagged nodes of a new way are rows of their own; the map layer shows no relation geometry; a file is read in one go, with no progress for large files (up to 10 000 elements). French and Spanish texts are agent drafts.

### OpenAerialMap (started 2026-10-25)

Asked by Tobias on 2026-10-25: list HOT's OpenAerialMap images in the background panel, live rather than as a weekly package. Plan: [Claude doc](https://claude.ai/artifact/FgXsrgY9bQDPi3oD4RYJZg).

- [x] 2026-10-25: the layer index gets an `/oam` entry (osm-editor-kit/maplibre-editor-layer-index#16): `searchOam` by view and `getOamItem` against HOT's STAC API, raster specs from HOT's TiTiler. Maid's `module-imagery` lists the images from zoom 12 in a group "OpenAerialMap" after the aerial photos, `bg=oam:<item id>` draws one (`oam.ts`, `oam-rows.ts`), and the layer index goes from 0.2.0 to 0.5.0 (its first release with `/oam`). Test for Tobias: open Mont Sainte-Odile (`#map=19/48.4378/7.4052`), open Background, choose "Mont Sainte-Odile Abbey…" from 2026-10-24; the image is drawn, the link keeps `bg=oam:…`, and a reload shows it again.
- [x] 2026-10-25, after Tobias's first look: the images are overlays above the chosen background (they are small, the background gives the context), in their own section "OpenAerialMap" with a checkbox each; no thumbnail; "Attribution" links to the image's page in HOT's STAC Browser. `bg=oam:` from older links still draws. Test for Tobias: at Mont Sainte-Odile with an aerial background, open Background, tick "Mont Sainte-Odile Abbey…": the drone image is drawn over the aerial photo, the link has `overlays=oam:…`, and "Attribution" opens the STAC Browser page.
- [ ] Open: measure CORS once with `bun run oam:probe` in the layer index (the agent's network blocks api.imagery.hotosm.org; HOT's ingress turns CORS on); the image's footprint as an outline on the map; HOT's global mosaic `global.imagery.hotosm.org` proposed to ELI (`docs/upstream/`).

### Selection highlight (started 2026-10-28)

Tobias, 2026-10-28: a selected point, above all in a multi-selection, must show clearly that it is selected, as in iD; check the other geometry types too.

- [x] 2026-10-28: a hovered or selected pin gets iD's shadow around the whole pin (iD's 16 px stroke of the pin's outline, `svg/points.js` `.shadow`), 0.7 when selected and 0.4 on hover, instead of a small glow at the pin's tip that the pin covered. An address plaque gets the same shadow, stretched around its house number. Both draw from the active source (the hovered and selected points), whose copies now say whether they are selected (`sel`); below the symbol floor and in selection-only mode their twins on the selection source draw them. The images are `shadow-pin` and `shadow-plaque` (`packages/shell/src/images.ts`). Lines, areas and vertices already had iD's shadow (0.7 selected, 0.4 hover, iD's vertex radii), in single and multi-selection alike: unchanged. Test for Tobias: in the dense scene, Shift-click three points (a tree, a shop, a vending machine) and two house numbers: each has an orange ring; hover another point: a fainter ring.
- [x] 2026-10-29, after Tobias's look: selected nodes that are only shape points (two corners of a four-corner house, untagged) had no shadow, as the data's vertex source does not hold them. The shape points now mark a selected node `halo` when the map draws no shadow for it already, and `highlight-halo-shape` draws iD's vertex shadow (0.7, 6 px, 8 px from OSM 17) under it. Test for Tobias: Shift-click two corners of a house: both have an orange ring, the other two corners none.
- [x] 2026-10-29: review fixes before main. The plaque of a hovered or selected address is always drawn (`active-point-address`), so its shadow is never empty, and the circle glow is left to dots without a plaque. Merge areas keeps iD's survivor (the existing, oldest way) and takes the tags from the tagged one; a tagged way in a relation still survives. Route overview: a route whose loop the greedy walk left behind is ordered with Hierholzer's walk; the order warning compares only the ways the line has; the grids of the line and the guideposts reach a point's full radius away from their mean latitude; the overview's scroll mark is cleared by every selection change; `route-analysis` uses the router's sphere (`packages/routing` geo); its bench report is git-ignored. Checks: `check-merge` expects the older area to survive.
- [ ] Open: in the agent's Linux Chromium, `check-interactions` fails three steps (corner click, undo of the corner, undo of the added node) and `check-merge`, `check-merge-polygon` fail their undo and redo steps (the checks press Meta+z), the same on `main` before these changes.

### Private task lists (started 2026-10-27)

Asked by Tobias on 2026-10-27: work through a list of features to check, like MapRoulette but alone and inside the editor; the progress in the OSM user preferences. Plan: [Claude doc](https://claude.ai/artifact/5eZvjatFtJyfb1B6b6JRE5). Decisions: [ADR 0013](../adr/0013-task-lists-in-user-preferences.md).

- [x] 2026-10-27: `packages/tasks` (format, `bun run tasks-check`, the LLM spec `FORMAT.md`, fixture `fixtures/tasks/small.tasks.geojson`), `packages/osm-prefs` (2-bit statuses, 255-character chunks, two slots, cleanup after 30 days), `module-tasks` in all three apps (account menu "Load task list…", `?tasks=<url>`, dock "Tasks", the task in the inspector with Markdown, options with their diff and Apply, map colours by status), the mock's user preferences, `write_prefs` in the login, `check-tasks`. Test for Tobias: `bun run dev`, open `http://127.0.0.1:5173/?api=dev&tasks=http://localhost:8090/tasks/small.tasks.geojson` and log in again (the login now asks for `write_prefs`: first tick "Modify user preferences" for the OAuth app on the development server, or the login fails); select a task, apply an option, ignore another; the dock says "Saved to your OSM account (dev)"; reload in another browser after logging in there: the same tasks are done and ignored.
- [x] 2026-10-28: options can add and delete features (Tobias, 2026-10-28; moving and changing geometry not yet): `"action": "create"` adds a node, a way or a closed way with the tags of `set` at the option's or the task's geometry, `"action": "delete"` deletes the task's nodes and ways as iD's Delete does (refused for a route member, an outer ring, a Wikidata tag); each one undo step, undo also reopens the task; `FORMAT.md` and the checker know both. Test for Tobias: write a task file with a `create` option on a Point task and a `delete` option on a task with a `node/...` in `osm` (example in `packages/tasks/FORMAT.md`), check it with `bun run tasks-check`, load it, apply both, undo both.
- [x] 2026-11-26: the progress is kept only in the browser; the OSM preferences sync, `packages/osm-prefs` and `write_prefs` are removed (`read_prefs` stays for `user/details`) (Tobias: no value for one person on one device). How to build it again and the gotchas: [ADR 0016](../adr/0016-task-progress-only-in-the-browser.md), last commit with the sync 9da9360.
- [x] 2026-12-15: the list is sorted as "Next open task" walks it (Tobias: the list and "Next" had different orders, the last task was hard to find again), "Previous" in the task's heading, "Sort again from here" in the list menu; the hint "Belongs to a task" shows again when the list opens after the selection and for several selected ways, in one row per task. The order no longer follows a way reversed in this session (it would shuffle the list). `check-tasks` 39 checks. Test for Tobias: open a list, click a task in the middle, then "Next" a few times: the rows go down one by one; "Previous" goes back; reload: the same order. Select a way of another task: the hint on the left names it.
- [ ] Open: a click on a task geometry on the map; a notice when the browser's copy no longer fits a changed file.
- [-] Dropped with ADR 0016 (2026-11-26), kept as an idea: `packages/osm-prefs` in its own repository with an "audit your preferences" page on GitHub Pages: every preference of the account grouped by app (iD, StreetComplete, Maid, ...), Maid's decoded, single keys deletable (`write_prefs`). Asked by Tobias on 2026-10-28. The package stays focused on statuses as a bit field in numbered 255-character chunks (Tobias, 2026-10-28): no general store for any JSON value; if one is needed later, it is designed then. Add a hash of the whole value to the meta, so that a read detects mixed chunks (two devices saving at once); not the content-addressed chunks of osm-api-js PR #33, whose root of hashes caps a value at 28 chunks (about 7 KB).

### Dependencies (2026-10-31)

Tobias, 2026-10-31: update the packages to the newest, above all the editor-kit packages, now all 1.0.

- [x] 2026-10-31: the editor-kit packages on 1.0.0 (`street-imagery`, `street-imagery-react`, `maplibre-editor-layer-index`, `osm-editor-links`, `surface-smoothness-data`), `@osm-traffic-signs/converter` 0.8.0, and every other dependency on the newest version the five-day cooldown allows (React 19.3.1, Vite 8.3.5, TanStack Query 5.105, react-hotkeys 0.17, paraglide 2.29, oxlint 1.89, oxfmt 0.74, Playwright 1.64, motion 14.6, …). Code changes: `useMapViewportBbox` follows the map itself since 1.0 (no second argument; `module-street-imagery/src/map.tsx`); a hotkey cast to `RegisterableHotkey` (`shell/src/useShortcuts.ts`); a test's types for the converter's optional `recodgnizedSign`; oxfmt 0.74 reformatted six files. `osm-editor-links` 1.0 pulls `@osm-editor-kit/osm-data` (for types only), added to the cooldown exceptions in `bunfig.toml`; its 1.0.1 has no dependencies any more, so axios is gone from the lockfile. `@types/node` is pinned at the root, because Bun now hoisted mapillary-js's `@types/node` 14 and broke the Buffer types. maplibre-gl 6.12.0 → 6.16.0: the tile race is still in 6.16 (`tools/maplibre-repro`: untouched 20 of 20 runs fail), so `patches/maplibre-gl@6.16.0.patch` carries the same two fixes (load order and wheel-zoom delay, ADR 0006), and the repro passes 30 of 30. `bun run check` 7403 pass, as before; the three app builds and `check-config` pass. `check-all` for maid, bicycle and parking: the same checks fail with the same ok counts on untouched `main` in the agent's Linux Chrome (interactions, draw, ops, merge-polygon, tooltips; in parking also rectangle, angle-snap, merge, cut: undo through Meta+Z and a few clicks), so nothing new.
      **Test for Tobias:** `bun install`, `bun run dev`, then on <http://localhost:5176/> switch "Photos" on, pan and zoom: photos load after each move, a click opens one in the dock. Open Background at Mont Sainte-Odile (`#map=19/48.4378/7.4052`) and tick the OpenAerialMap image. Select a way: the Links section lists iD, JOSM and the others. Drag a vertex and wheel-zoom in the dense scene: it feels as before. On your Mac, `bun run check-all` should now pass what it passed before.

Tobias, 2026-11-05: long relations are only shown well when fully loaded, and the API loads by box. Load a preview of the whole relation from Postpass on demand (one query, simplified on the server), keep it for 24 hours with its time and a small reload button; a click on a preview row loads the real member. Show a superroute as a group of its routes, with an order view when a group is dragged. Test data from Postpass, kept locally.

- [x] 2026-11-05: the route preview and route groups. One Postpass query (route-analysis `routePreviewSql`) brings a relation, two levels of sub-relations and every way and node member with tags, end nodes and a line simplified to about 5 m; `withPreview` fills the members that are not loaded, loaded data always wins, so the analysis chains both. The overview has "Load preview of the N missing members" above and below its line; afterwards "Preview from …" with a reload button; preview rows and stretches are muted and dashed, a click loads the real member and goes to it; the map draws the preview thin and dashed under the OSM data, strong while its row is hovered. The preview store (shell `route-overview/preview-store.ts`) asks only on a press, through the new `postpass` service (one at a time), keeps answers in IndexedDB for a day, and only for OpenStreetMap's data or the mock (`/postpass/api/interpreter` serves `fixtures/postpass/route-<id>.json`); the development server has no preview. A `superroute` or `route_master` lists its routes as groups (head with name, state, km; its line below; a head opens the route); the handle opens the order view (all folded, drag or up and down, one undo step each). `bun run fixtures-postpass` cuts preview fixtures (a person only). `check-route-overview` 55 checks in all apps, the preview included. Found by it: the map drew the preview only after some hover (the layer looked the store up once, before the overview made it); fixed. Postpass fixtures (2026-11-05, eleven requests with Tobias's OK): the four routes of the `relations` scene, the Rheinsteig, the Westweg, EuroVelo 15 and the Elbe Cycle Route; sizes and times in [relation-overview.md](../research/relation-overview.md) (EuroVelo 15: 10,652 ways, 5.2 MB, 4.6 s). `fixtures-postpass --find` asks `planet_osm_rels`, since `postpass_line` has no route relations.
      **Test for Tobias:** `bun run dev`, scene `relations`, open Bus N65 (r17822) in the relation column: two variants as groups with their lines; press the handle of one, "↓", Cmd+Z, "Done". With `?api=osm`, open a long route (the Spreeradweg, r6102) and press "Load preview": the stages fill in, dashed; a preview row loads the real way. Without a login, from the mock's fixtures: open the Müggel-Spree-Weg (r3001299), press "Load preview of the … missing members": the line fills in, the map shows it thin and dashed when you zoom out; reload the page and open it again: the preview is there at once.
- [x] 2026-11-05: junctions folded in the route overview (Tobias: the list of junctions made the overview far too long, and must not lead people to map guideposts that are not there). Two or more junctions without a guidepost in a row are one row "N junctions with no guidepost in the relation" with two rings as its mark; a click opens it and lists the junctions below it; its (i) explains the list and says it is no error, with "Show the junctions" / "Hide the junctions". The hints of the folded junctions sit on that row (route-analysis `layoutOverview`, `openJunctions`). An open note below a short line gets room instead of being cut off. Also: the browser checks press `ControlOrMeta` instead of `Meta` (Maid binds Mod as iD: Cmd on a Mac, Ctrl elsewhere), so they pass on Linux; `check-ops` waits for the map instead of 300 ms; the Control-click check is Mac-only. `check-route-overview` 63 checks.
      **Test for Tobias:** `bun run dev`, scene `relations`, open the Müggel-Spree-Weg (r3001299): one row "51 junctions with no guidepost in the relation"; click it, it opens; its (i) and "Hide the junctions".


### Quiet map below zoom 18 (2026-11-08)

Issue 6 (a comment): nodes clutter the view on farther zoom levels. Tobias, 2026-11-08: further out the map is for finding your way; no nodes where lines and areas already show the shape, except when selected; points only as small hints; no house number boxes.

- [x] 2026-11-08: below OSM 18 (`VERTEX_ZOOM`) untagged nodes on ways (junctions, ends, corners) are drawn only for the selected way; nodes with tags, points and addresses are small grey hint dots without outline; house number plaques start at OSM 18. A node shared by several ways is a junction only when one of them is a tagged line (iD `isConnected`), so the shared corners of row houses and garages are gone at every zoom. Decision in [ADR 0014](../adr/0014-quiet-map-below-zoom-18.md). `bun run check` passes; `check-all` for maid: 20 of 21, and `interactions` fails only its step "stepping with the key", which fails on `main` too. The snapping check now picks buildings whose corners are well apart, and the stack-menu check a place away from the nodes of its ways (both relied on the corners that are no longer drawn).
      **Test for Tobias:** `bun run dev`, scene `medium` at `#map=16/52.5228/13.4023`: no white circles, only small grey dots; no house number boxes until zoom 18. Click a road at zoom 16: its nodes show. Zoom to 18: everything as before, except no dots on the shared corners of buildings.

### Viewfield cones on pins and discs (2026-11-10)

Tobias, 2026-11-10: the cones end under the map pin; look at both, the circle and the pin.

- [x] 2026-11-10: a cone comes out from under what its node is drawn as. On a pin (from OSM 19, or always with `pins: 'all'`) it turns about the centre of the pin's head, moved up on the screen (`icon-translate`, viewport) by `PIN_HEAD_ABOVE`, and starts at the head's edge; iD draws such a point as a vertex instead. On a vertex disc with an icon it starts at the disc's edge (image `viewfield-wide`, 9.5 px gap); on a plain circle or dot it keeps iD's 3 px (`viewfield`). The wedge itself is unchanged (iD's shape, 24 px wide, 21 px long).
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid/#map=20/52.52597/13.39853> (a post box with a direction, as a pin): the cone comes out of the pin's head; turn the map (Shift+Left): the cone turns, the pin stays upright and the cone stays on its head. A camera on a building (`#map=20/52.51567/13.40091`): the cone starts at the disc's edge.

### Way table: highlight changes (2026-11-10)

Tobias, 2026-11-10: does Maid have iD's "Highlight changes"? If not, add it; then combine it with the way table: a toggle at the top of the table, before → after per cell in colour, removed tags as inserted rows, added tags highlighted.

- [x] 2026-11-10: the map had it already (key G, the map data panel, `display=edits` in the URL, iD's colours). The way table has a "Highlight changes" button: each cell shows its change in this session against the loaded data (old struck through → new, yellow; added green; removed orange and struck through), a removed key stays as its own row, "Only changed rows" filters to the changes. The button switches the map's edits display with it, and G switches the table (Tobias, 2026-11-10, after the first version had kept them apart); dock views get `display` and `setDisplay`. Details in [way-table.md](../research/way-table.md) 4.4. `check-way-table --app bicycle` 25 ok (12 new).
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid-bicycle/#map=18/52.4450/13.5729&id=w61231309> (Müggelheimer Straße selected), open "Way table", change a value in a neighbour column and remove one (Delete) in another, then press "Highlight changes": the changed cell shows old → new, the removed key is a row again with its old value struck through; tick "Only changed rows".

### Side paths (2026-11-10)

Tobias, 2026-11-10: port iD-Radnetz's extract and merge of side paths to the bicycle editor as an optional module, and add the `sidewalk:*` tags (campaign "Hegemeisterweg Tagging-Fehler": `sidewalk=separate` with attributes that belong on the separate way). Plan, assumptions and measurements: [sidepaths.md](../research/sidepaths.md).

- [x] 2026-11-10: module `sidepaths` (`packages/module-sidepaths`, bicycle editor only): edit menu "Tags to left sidewalk", "… right sidewalk", "… both sidewalks" and the same for cycle tracks. The attributes of a separate side move from the road to the way found on that side (`sidewalk:both:surface=sett` → `surface=sett`); a value the way has otherwise stays on the road. 16 unit tests; `check-sidepaths medium --app bicycle` 8 ok.
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid-bicycle/#map=19/52.51698/13.39521&id=w1171295121> (Bebelplatz, `sidewalk:both:surface=sett`), right click: "Tags to both sidewalks"; the right sidewalk already says `sett`, so the road loses the tag for it, the left one says `paving_stones`, so `sidewalk:left:surface=sett` stays on the road for you to decide.
- [x] 2026-11-11: extract and extract-and-merge as in iD-Radnetz, on TILDA's tagging package and the traffic sign converter: "Extract left cycle track", "… sidewalk", "… as one path", "Extract + merge left|right|both". A step that fails disables the entry with its reason, nothing half done. 19 unit tests; `check-sidepaths medium --app bicycle` 15 ok.
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid-bicycle/#map=19/52.52033/13.40458&id=w4773465> (Spandauer Straße, `cycleway:right=track`), right click: "Extract right cycle track" draws a new cycleway beside the road; undo, then "Extract + merge right" turns the sidewalk into a foot and cycle path with the track's tags.
- [ ] The campaign's examples: run the entries on them, tune the search.

### TILDA section (2026-11-10)

Tobias, 2026-11-10: bring the TILDA box of the iD Radnetz fork, now built on `@tilda-geo/bicycle-infrastructure-tagging`, to the bicycle editor. Maid had no TILDA section before, so it is new (rows 8, 32, 33 of [radnetz-features.md](radnetz-features.md)).

- [x] 2026-11-10: module `tilda` (`packages/module-tilda`, bicycle editor only): a section on every highway with a card per side, the open category question, the footway question, "Change to" with the tag diff, the Radnetz Berlin checklist and reminders, "Checked" and "Verified" kept in the browser. 16 unit tests.
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid-bicycle/#map=18/52.38900/13.40000&id=w30084962> (Bahnhofstraße, Lichtenrade, bike lane on the right), section "TILDA bike infrastructure" below the tags: the right side shows its category and the open rows; press "Checked" on a default, then the pencil on "This way" and choose a kind under "Change to".
- [x] 2026-11-11: the bicycle editor's default look, module `bike-infrastructure` (`packages/module-bike-infrastructure`): every highway classified by TILDA's processing and drawn over iD's style, blue for bicycles alone and pink where people on foot share it (the groups of tilda-geo's styles "Führungsform einfach/detailliert"); road sides beside the road, sidepaths with two thin kerb lines, separately mapped sides dotted, the traffic sign images on the line; a lens "Bicycle infrastructure" with the legend; 20 presets for the categories and subcategories. Made-up scene `bicycle` with 39 cases (`bun run fixtures-bicycle`), `check-bike-style` 45 ok, 55 unit tests.
      **Test for Tobias:** <https://osm-editor-kit.github.io/maid/maid-bicycle/?lens=none&bg=Berlin-2026&overlays=none&map=19.00/52.538108/13.634771&id=w896061943> (the sidewalk with `bicycle=yes` and `DE:239,1022-10`): pink dashed with two kerb lines and the sign, named "Sidewalk, bicycles allowed".
- [x] 2026-11-25: `@tilda-geo/bicycle-infrastructure` 0.6.0 and `-tagging` 0.8.0, which take over Maid's two drafts: the oneway row offers the package's values with its words (`optionMeanings`; a way of its own `yes`/`no`, a road side `no`, on the left of a two-way road also `yes`, the contraflow side of a one-way road open for bicycles also its contraflow value), and the arrows read `_lineReversed` for the way itself too. The kind select of a road side offers "Separate (own line)" (`groupMappingKinds(side)`). Not used yet: the crossing extraction (`plainLanes`) and `TagFix.reverseWay` (Maid does not run the package's rules).
- [ ] Field titles coloured by the checklist. (The checklist's attribute names jump to their field since 2026-12-15, `revealField` of a section's props, with a link "enter it in the field" after "missing".)
- [x] 2026-11-27: The validation rules of `@tilda-geo/bicycle-infrastructure-tagging/validation` as Maid rules (Tobias: `cycleway:both:oneway=yes` was not reported). `tildaTagRules()` in `packages/module-tilda/src/rules.ts` runs the package's `validateTags` on every way with `highway` after an edit, with the profile `radnetz-berlin` (the todos of tilda-geo and the rules of the iD Radnetz fork), one issue per finding with the package's text and fixes; `sidepathDirectionRule` keeps the one rule that needs the geometry. Findings of the severity `info` (missing width, surface, traffic sign, oneway) are left out: Maid has no such level and the TILDA section lists those attributes. 5 unit tests. Not checked in the browser (another session was editing the checkout).
      **Test for Tobias:** in Maid Bicycle, select a road with a bike lane on both sides, add `cycleway:both:oneway=yes`: the inspector's "Issues" shows the warning with the explanation (left side `-1`, right side `yes`) and "Remove cycleway:both:oneway".
- [ ] "Checked" and "Verified" shared through the project's key-value DB (needs the account).

### Lanes (started 2026-11-10)

Tobias, 2026-11-10: lane tooling in a Maid version of its own, in the list of versions, with the focus fully on lanes: on the map, in the diagram and in editing the fields. Background and options in [lanes-ux.md](../research/lanes-ux.md); the lane model and diagram are the street space editor's `osm-lanes` and `osm-lane-diagram`.

- [x] 2026-11-10: `apps/maid-lanes` (port 5179, deployed with the others) with the module `packages/module-lanes`: a section "Lanes" above the fields of a road with the cross-section of the road and the roads before and after it (travel upwards, `sceneToSvg`), and a table with a column per lane (turn, width, bus, bicycle, vehicles, lane change), `+` per direction and `×` per lane. Each change writes only the keys it is about (`edit.ts`; not `serializeWayLanes`, which writes every parsed default back), one undo step; the counts step from the tagged counts, so a cycle lane in the pipes but not in `lanes` stays that way. The model's warnings show under the table (English only, from the package). Lens "Lanes": values per lane green, count only amber, main roads without lane tags pink, residential and service roads without them grey, with a chosen legend. Also on: turn restrictions, traffic signs, way table.
      **Test for Tobias:** the deployed Maid Lanes at `?scene=dense&map=19/52.48057/13.43568&id=w960167546` (Karl-Marx-Straße): the section shows the cross-section and three forward columns with a cycle lane; set a turn, change a width, press `+` on one direction, then undo three times.
- [ ] The lane packages from npm instead of the copy in `packages/osm-lanes` and `packages/osm-lane-diagram`, once the street space editor publishes them (a patch that takes `sidepaths.ts` over was handed over on 2026-11-10; `@tilda-geo/bicycle-infrastructure` is ISC since 0.2.0, Tobias 2026-11-11, so that is no longer a reason).
- [x] 2026-11-11: a diagram of Maid's own (`module-lanes/src/diagram`, React, from the package's scene): turn arrows per lane, the roads before and after dimmed; a lane chosen with a click or the keyboard is marked in its table column and on the map (`hover-store.ts`, `laneFocus`). The map overlay (`src/overlay`, `map.content`): the lanes of the selected road as bands beside its line from zoom 17, metres by latitude, by kind (car grey, bus red, bicycle green), the chosen lane blue. Lane rules in the Issues dock (`src/rules`, four rules with texts in four languages; `lanes=` that does not add up has a fix); the section shows the same texts in place of the package's English warnings. The German cycle lane pattern (in the pipes, not in `lanes`) is not flagged; `placement=left_of:1` is not flagged either (osm-lanes takes it for lane 0). Fixed in `osm-lane-diagram`: `cycleway:lanes:forward` on a two-way road lost the backward lanes (the Sickingenbrücke scenario, Karl-Marx-Straße). `check-lanes` (22 ok) in `check-all --app lanes`.
      **Test for Tobias:** Maid Lanes at `map=20/52.48057/13.43568&id=w960167546`: the diagram shows the backward lane, the cycle lane on the left and the three forward lanes with arrows; choose a lane in the diagram, its column and its band on the map turn blue; set `lanes=5` in the tags and the Issues dock offers "Set lanes=3".
- [x] 2026-11-12 (night): `oneway=-1` reads the lanes in the order of travel with the turns as tagged: osm-lanes `reverseWayTags` in place of osm-way-chain's `mirrorTags`, which reversed the pipes and swapped left and right turns (so `turn:lanes=left|through` became `through|right`); the neighbours drawn the other way round use it too. The bands on the map follow `placement=*`, `placement:forward` and `placement:backward` (lanes counted from the left in their travel). A cycle lane that the diagram builds from `cycleway:lanes` takes the lane model's index at its pipe position, so choosing it marks its table column (Karl-Marx-Straße: `forward/1`); only slot ids changed in the snapshots. Turn arrows on the bands from zoom 18 (`overlay/arrows.ts`, one arrow per turn token from one base, an arrow along travel where no turn is tagged; the icon is drawn on a canvas and added with `addImage`). The diagram is a group of buttons with a name per lane for screen readers ("↑ 2, In the way's direction").
      **Test for Tobias:** Karl-Marx-Straße at `map=20/52.48057/13.43568&id=w960167546`: the bands now sit with the way on the left edge of the first forward lane (`placement:forward=left_of:1`); choosing the green cycle lane in the diagram marks the column "↑ 2".
- [x] 2026-11-12: the lane table is the shared `Sheet` (the tag table's grid): a column per lane, the lane name and `×` in its header. Every Sheet cell with suggestions has a list button that opens all of them (tag table too). The section starts with the road's colour in the "Lanes" lens and what is missing to make it green (`laneStatus` in `lens.ts` reads the lens's own rules, so the two cannot disagree): a main road without lane tags asks for the lanes and then a value per lane, a count alone asks for a value per lane. Generic browser checks run the lanes app with the default filter states (`check-page.ts`). `check-lanes` 27 ok.
      **Test for Tobias:** Karl-Marx-Straße at `map=20/52.48057/13.43568&id=w960167546`: the status line names the colour; the list button in a turn cell shows all turns. A tertiary road without lane tags shows the two steps to green.
- [x] 2026-11-26: Lane Studio (a lane editor built on iD, <https://github.com/MarcelMarzec/LaneStudio>) read and compared in [lane-studio-comparison.md](../research/lane-studio-comparison.md), written to be sent to its developer. Adopted (ISC, credited): three lane rules in `module-lanes/src/rules/value-rules.ts`, a `turn` value the wiki does not know (fix for `straight`, `u_turn` and other clear misspellings), a deprecated `change` value (`only_left` → `not_right`, fix), and a `width` narrower than `width:lanes`, on-street parking and buffers add up to (osm-lanes `reconcileWidths`, which no rule used before). Left out, with reasons in the doc: the model and geometry, UK default widths, assumed lane counts, checks that need the roads around, the UK fixtures, the tag coverage script. `check-lanes` 27 ok.
      **Test for Tobias:** Maid Lanes, Karl-Marx-Straße at `map=20/52.48057/13.43568&id=w960167546`: in the tags set `turn:lanes:forward=straight|through|right`; the Issues dock reports an unknown turn value with "Change "straight" to "through""; the fix writes `through`. Then set `width=5`: the road is reported as narrower than its lanes.
- [x] 2026-11-26 (branch `lanes-street-geometry`, on main 2026-11-26): the whole street on the map. Every lane road of the loaded data with its lanes at their widths, joined at junctions, after Lane Studio's road geometry (Tobias: "die gesamte Straßenlinie sauber als Lane darstellen, auf Basis der OSM-Geometrien"). Geometry in `osm-lane-diagram/street` (arms, bisector cuts, runs and tapers where lanes change, side roads pulled back to the main road's kerb, junction surfaces with kerb curves, roundabout joins), drawn by module-lanes `StreetOnMap` below the OSM lines from zoom 16; a change redraws only the ways around it. Lane Studio's UK examples (Boston, Holdingham, Luton, M5) drawn with it for comparison, not committed (their data). Dense fixture: 1,338 junctions, 57 outlines crossing themselves; first drawing about 110 ms, a drag step about 8 ms. `check-lanes` 29 ok.
      **Test for Tobias:** run `bun run dev-lanes` on the branch, open `?scene=dense#map=19/52.48057/13.43568` (Karl-Marx-Straße) and press W (wireframe): every road shows its lanes, bus lanes red, cycle lanes green, junctions filled; drag a node of Karl-Marx-Straße and watch the lanes follow. Then Hermannplatz at `map=18/52.4868/13.4248`.
- [x] 2026-11-26 (same branch): test cases and the first look. `bun run fixtures-lanes`: a made-up scene `lanes` of 22 cases (L01–L22: roads running on, turn lanes added, T-junction, crossroads, skewed crossing, dual carriageway split and crossed, roundabout, bus and cycle lanes, placement, `oneway=-1`, staggered junction, slip road, merge, small streets, widths per lane), each also as a file in Lane Studio's fixture format (`fixtures/lanes/cases/`), plus eight real places of the dense scene (`fixtures/lanes/places/`, ODbL) with links to Maid, OSM and Lane Studio, to talk about with Lane Studio's developer (`fixtures/lanes/README.md`). `bun run lanes-sheet` draws them into `reports/lanes-cases.html`; `lane-cases.test.ts` checks them. Geometry (with Fable): junctions of several close nodes as one (dense: 1,338 junctions → 762, self-crossing outlines 57 → 9), forks lined up with their lanes (L11, L19, L20). Maid Lanes' first look: other points, shops and buildings hidden, a filter rule `streetPoints` keeps signs, stops, signals, crossings, traffic calming and barriers (read-only); the wireframe on the first visit (`defaultDisplay`, a new app option; the shell now passes the stored W/G choice). `check-lanes` 29 ok.
      **Test for Tobias:** on the branch, `bun run dev-lanes` and open `?scene=lanes#map=16/52.61325/13.3411`: the 22 cases with their names, in the wireframe; then `bun run lanes-sheet` and open `reports/lanes-cases.html`.
- [x] 2026-11-26 (same branch): an edit sends MapLibre only what changed (renderer `IncrementalSource`: `updateData` one update at a time, the whole collection once after the updates stop, because now and then a removed feature stayed in a tile); the URL names every look but the app's default (`display=normal` in Maid Lanes); no spike at sharp bends (L03: two roads at a sharp angle end at their inner kerbs, sharp bends inside a way have their corner cut); guide lines through single-node junctions by turn arrows; the surface of a T-junction is only the mouth. Review fixes before that (Fable): data that arrives is drawn at once, the redraw around a change also covers forks (fuzzed on dense, 0 differences), nodes a centimetre apart are one. Dense: 6 of 763 junction outlines cross themselves. `check-lanes` 31 ok, `check-display` 12 ok (maid and lanes).
      **Test for Tobias:** on the branch, `bun run dev-lanes`, `?scene=lanes#map=19/52.6159576/13.3455366` (L09) at zoom 19 or more: dashed guide lines from each turning lane; press W and look at the URL (`display=normal`); drag a node of Karl-Marx-Straße in `?scene=dense` and watch the lanes follow without the whole map flickering.
- [x] 2026-11-26: review (Fable) and fixes before main. A lane count over 24 or a width over 60 m is drawn as an assumed carriageway (`lanes=20000` froze the tab); cross-sections cached per way, as a split shares the tags object; `IncrementalSource` stops when it unmounts, never drops a removal and sends the whole collection again only after removals; the collector's frame origin is fixed on the first update. A fuzz of 4,000 degenerate inputs and 180 random edits against a full redraw found nothing. `bun run check` 0, `check-lanes --app lanes` 31 ok three times, `check-display` 12 ok for maid and lanes.
      **Test for Tobias:** on the deployed Maid Lanes, zoom to a main road at 18 or more: lanes, junction surfaces and guide lines; add `lanes=500` to a road: it turns into a muted carriageway, the map stays quick.
- [x] 2026-11-27 (branch `claude/cool-haslett-b8b84c`, not merged): a cleaner street drawing on real data. `bun run street-quality` (`tools/bench/street-quality.ts`) draws a fixture without a browser and writes `reports/street-quality.json` with the way, lane and node ids and the place of every outline that crosses itself, and the drawing time. Dense: junction outlines crossing themselves 7 → 0 of 763, lane outlines 27 → 1 of 5,004. Causes, each with a made-up case (L23–L28, `bun run fixtures-lanes`) and an expectation in `lane-cases.test.ts` that fails on the old geometry: lane edges folding back where a road is wider than a short segment is long, inside a way (L23) and at its end before a corner (L24; vec `unfolded`, the folded piece becomes one point, ends stay where the junctions join); the corner between two halves of a main road about in line but of different widths thrown up to 50 m out (L25, now only near the node); a main road's reach measured along an arm that loops back to the node (L26, a turning loop: the corner is looked for in its first 30 m only); the bend corner cut across a T-junction's mouth (L27, skipped where the surface is only the mouth); a side street's end lying askew over the kerb (L28, the few points of that junction drawn as their hull); in junctions of several nodes, `unlooped` gave up on the whole outline when one cut was too big (now per cut, more passes, a corner touching an edge counts). Drawing time on dense the same within the noise: interleaved in Bun, fastest of 20, 116.9 ms before and 116.4 ms after (machine load about 30 from other sessions; about 47 ms in Bun earlier on a quieter machine). `bun run check` 0; `check-lanes --app lanes` 32 ok, 0 FAIL, run against this worktree's app on port 5199 with HMR on 5199 (5179 and 8090 were another worktree's dev servers; the mock API used was that one's, with the same committed fixtures).
      **Test for Tobias:** on the branch, `SHEET_HALF=40 bun run lanes-sheet L23 L24 L25 L26 L27 L28` and open `reports/lanes-cases.html`; then `bun run dev-lanes`, `?scene=dense#map=19/52.48928/13.44452` (a narrow residential T-junction whose kerb was thrown out) and `map=19/52.48764/13.44297` (a turning loop): no sliver of junction surface along the road. `bun run street-quality` prints the counts.
      Unsure: the one lane left (`way/828860143`, a service road ending in a loop whose both ends meet one junction: its two end cuts cross); the hull of L28 fills the mouth a little wider than its kerbs; no made-up case for the `unlooped` change in junctions of several nodes (the dense count shows it: the last 2 of 7); the browser's first drawing (about 110 ms) was not measured again.
- [ ] Next for the street drawing: guide lines in junctions of several nodes and from connectivity relations, a hatched look for fork wedges, the lens colours on top of the street, left-hand traffic, node tags in the input (a merge with signals is a junction), sharing the cases with Lane Studio's developer.
- [x] 2026-11-26: the review's leftovers and guide lines in groups of nodes. `StreetOnMap` reads the layer to draw below again on every style change, so the street never stays above the OSM lines; `IncrementalSource`'s diff and update queue moved to `renderer/src/incremental.ts` with 5 tests against a fake map; a junction of several nodes gets guide lines between the roads leaving it, except along a road that carries on in its own line (L18: an S-curve across the staggered junction, none on the main road). Still open from the review: the cause of MapLibre's stale features after `updateData`.
      **Test for Tobias:** `bun run dev-lanes`, `?scene=lanes`, the case L18 (staggered junction) at zoom 19: a dotted S-curve from one side street across the main road to the other.
- [ ] Later, from Lane Studio: `lanes:bus` counted but not marked, `lanes=0`, turn arrows at a dead end and merges that never end (rules that read the junction).
- [ ] Open: `mirrorTags` in osm-way-chain itself (npm) still mirrors lane pipes and turns, to fix there and hand to a person; whether the plain `placement` of a `oneway=-1` road counts along travel (assumed).
- [ ] The benchmark with the section open.

### Golf (started 2026-11-12)

Tobias, 2026-11-12: a Maid for golf courses with its own favourites, style, dock list, presets, rules and filters; a plan
and a prototype to test locally first. Then (same day) the OSM wiki pages as PDFs, the Carto style of the jgruca diary,
suggested favourites from the config, English and German, and "bring to main as one app". Plan and sources: [docs/research/golf/plan.md](../research/golf/plan.md).

- [x] 2026-11-12: `apps/maid-golf` (port 5180) with `packages/module-golf`: the golf presets first in the type picker,
      the lens "Standard: Golf", the dock view "Holes" (scorecard), eight golf rules with fixes, filters that lock roads
      and buildings, the drawing tools that fit a course, the made-up scene `golf` (`bun run fixtures-golf`), the tile and
      a row on the overview page.
      **Test for Tobias:** `bun run dev-api` and `bun run dev-golf`, then
      http://127.0.0.1:5180/?scene=golf&map=16.6/52.6029/13.3162 : the map style is "Standard: Golf"; open "Holes" in the
      dock, hole 3 says "par" is missing; choose it, the hole is selected; the Issues dock lists the bunker without sand,
      the pond without water, "Hole 3" and sport=golf on the fairway, each with a fix; the type picker for an area starts
      with Green, Fairway, Tee, Bunker.
- [x] 2026-11-12: from the wiki pages Tobias saved: bunkers with `surface=sand` (not `natural=sand`), presets for
      out of bounds and `golf:course`/`golf:par`, three new rules (`golf_hole` instead of `ref`, points = par − 1, a hole
      sharing nodes with a green or fairway), generic names like "18th Hole". The lens in OSM Carto 5.4's colours with hole
      numbers on the map (lens rules can now set `fillColor` and `fillOpacity`). `favourites` in the app config: suggested
      while a person has none (`settingsActions.suggestFavourites`). On `main` and on the overview page.
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid-golf/#map=16/56.3480/-2.8150 : the style colours
      greens, fairways and bunkers like OSM Carto, hole numbers sit on the holes, the star menu has eight golf favourites
      in a browser that had none.
- [ ] The next steps of the plan: a "Hole" section above the fields, drawing a hole in one go, rules that compare
      features, scorecard import, `check-golf`.

### Climbing (started 2026-11-12)

Tobias, 2026-11-12: a Maid for climbing and bouldering, with MapLibre's 3D view and relation editing for crags and routes. Plan and research: [climbing.md](../research/climbing.md).

- [x] 2026-11-12: prototype `apps/maid-climbing` (port 5181) with `packages/module-climbing` (section "Climbing": a crag's routes in rock order with grade, length, bolts; an area's crags; a route's crag, "Add" to a crag within 500 m, "New crag with this route"; the fields of id-tagging-schema PR 2793) and `packages/module-terrain` (panel "Terrain": Off, Relief, 3D from Mapterhorn with heights ×1 to ×2, tilt up to 60°, a notice that Mapterhorn's sources are not all known to be compatible with OSM; nothing requested under automation). Core: `map.view` lets a module raise `maxPitch`; the tilt goes into `map=`. Made-up scene `climbing` (`bun run fixtures-climbing`). ELI has no elevation source with heights, only shaded images, so 3D cannot use it. No browser check yet.
      **Test for Tobias:** `bun run dev-climbing` and `bun run dev-api`, then http://127.0.0.1:5181/?scene=climbing&map=18/47.7547/12.3622&id=r2000000025 (the Ostgipfel: five routes with grades), select "Einsame Linie" east of it and press "Hinzufügen", then undo; open "Gelände" in the top bar and choose 3D (loads Mapterhorn tiles, so it needs the network).
- [x] 2026-11-12: compass shown while the map is tilted too (every app; a click or N turns north and lays flat); BetaWatch's rules read ([betawatch.md](../research/climbing-sources/betawatch.md)); style fields follow PR 2793's head; on `main` and on the overview page.
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid-climbing/?map=17/49.6666/14.2517&id=r14297763&terrain=3d : Velká (Vltavská žula) in 3D with its routes in the section "Klettern"; tilt or turn the map, the compass shows, a click lays it flat.
- [ ] Next (climbing.md, "Next steps"): a climbing lens, batch adding routes, rules, point crag to relation, a per-source terrain notice, a browser check `check-climbing`.

### Traffic sign zones (2026-12-05)

Tobias, 2026-12-05: a Maid that shows the zones of traffic signs, so missing zone tags can be mapped (Rixdorf in
Neukölln: one zone tagged in several ways), linked from a blog post on osm-verkehrswende.org, with the colours of the
traffic sign zone map there (tilda-geo PR 442).

- [x] 2026-12-05: `apps/maid-zones` (port 5185, German by default) with `packages/module-traffic-sign-zones`: the lens
      "Traffic sign zones" (standard) colours every road by its role in TILDA's zone rules (`zone_signals.lua`,
      `trafficSignZones.sql`, run on the loaded ways): tempo, bicycle, living street, pedestrian and parking zones,
      gaps (a residential street in no zone with the same zone at both ends, per segment between junctions),
      candidates (speed from maxspeed only, touching a zone of that speed), assumed zones, and streets the tags say are
      not part of the zone (`maxspeed:type=sign`, another maxspeed, `check_date:maxspeed` as proposed). The section on
      a road names its role and offers the tags: "Add to the zone" in the scheme the neighbouring zone uses most,
      "A sign states the speed", "Checked, not in the zone", "Add zone:maxspeed=…" where a zone mixes ways of tagging,
      "Add maxspeed". Filters: streets of zones and traffic signs editable, main and service roads, buildings, water and
      rail read-only, the rest hidden. Legend in en and de (fr, es drafts). Made-up scene `zones`
      (`bun run fixtures-zones`, one row per case, the script checks each role). Unit tests 28; `check-zones` 30 ok;
      `check-all --app zones`: every check at its count except `display` (9 of 12: its wireframe test expects a 1 px stroke, and the core draws read-only lines 1 px and the rest 1.5 px; Maid Golf fails the same way, a follow-up of the check).
      **Test for Tobias:** `bun run dev-zones` and `bun run dev-api`, open
      <http://127.0.0.1:5185/?scene=zones&map=18/52.6015/13.3612>: the rows from top to bottom are the cases of
      `tools/fixtures/zones.ts` (name = case id). Select G1 (orange, a gap): the section "Verkehrszeichen-Zonen" offers
      "Zur Zone hinzufügen" with `maxspeed=30` + `zone:maxspeed=DE:30`; click, the line turns blue; undo. Select M1:
      "2 der 3 verbundenen Straßen … nutzen zone:maxspeed=DE:…". Then on OSM:
      <https://osm-editor-kit.github.io/maid/maid-zones/?map=17/52.4746/13.4447> (Rixdorf) after the deploy.
- [x] 2026-12-05: public service roads (no driveway, parking aisle, drive-through, no private access) belong to the
      zone: editable under the zone filters, part of the road network, can be gaps and assumed zones (TILDA leaves them
      out). Cases S1–S3 in the scene; unit tests 31; `check-zones` 35 ok. And in every Maid with the traffic sign
      module: a sign as a point (`highway/traffic_sign`, `traffic_sign`) has the sign picker with images, as ways do.
      **Test for Tobias:** select a public service road at Richardplatz (`api=osm`): editable, coloured by its role;
      a driveway stays read-only. Select a traffic sign node: the field "Verkehrszeichen" shows the sign images.
- [x] 2026-12-05: the rules of tilda-geo commit `ada8cf1eb`: a sign along the road (`maxspeed:type=sign`,
      `source:maxspeed=sign`) or another `maxspeed` makes a street no gap and no assumed zone; `check_date:maxspeed`
      counts no more (the button "Checked, not in the zone" is gone, "A sign states the speed" stays). An assumed zone
      needs a whole block: its streets make up 90 % of the border of a face of the loaded road network (`blocks.ts`). A
      part without one within 50 m of a zone of its speed (80 m between the streets) is a candidate, farther away a
      street with a speed limit (no role, hint "limit"). TILDA's zone areas, gaps and candidates from its public
      PMTiles archive (Berlin and Brandenburg) under the OSM data, styled as on osm-verkehrswende.org, while the lens is
      on and never under automation (`areas`, `TILDA_ZONE_AREAS`). Bicycle and living street colours now TILDA's.
      Cases V1 (block), V2 (alone, none), C2 (44 m from a zone) in a second column of the scene; unit tests 37;
      `check-zones` 37 ok. Differs from TILDA: parts are joined through shared nodes only (TILDA also through
      touching 15 m bands), and distances are between streets, not areas.
      **Test for Tobias:** <http://127.0.0.1:5185/?scene=zones&map=17/52.6035/13.3645>: the right column: V1's ring
      dashed blue (assumed), V2 without colour (its section: "eine Straße mit Tempolimit"), C2 dashed dark blue
      (candidate). On OSM data in Berlin: the pale areas of the website's map under the lines.
- [x] Both keys, the speed limit field, Maid Bicycle (2026-12-15, Tobias): the zones read `maxspeed:type` and `source:maxspeed`
      alike, in every spelling, bicycle zones too. Without a majority in the neighbouring zone "Add to the zone" writes
      `maxspeed:type=DE:zone30` (the keys are used about equally in Germany: [counts](../research/maxspeed-tagging-wiki.md)).
      Maid Zones has the speed limit field; Maid Bicycle has the map style "Traffic sign zones", its section shows only
      with it. Unit tests 44; `check-zones` 40 ok, `check-bike-style` 80 ok.
      **Test for Tobias:** <http://127.0.0.1:5185/?scene=zones&map=18/52.6015/13.3612>: row B3 (bicycle zone in
      `maxspeed:type`) is green, Z7 (`source:maxspeed=DE:zone`) blue; select Z3: the speed limit field says zone 30. Then
      Maid Bicycle, "Map style" → "Traffic sign zones", select a residential street.
- [x] Bicycle zones and zone areas (2026-12-16, Tobias): "Add to the zone" gives a bicycle zone `maxspeed=30` +
      `maxspeed:type=DE:bicycle_zone`. The zone areas come from TILDA's vector tiles instead of the PMTiles file
      (`atlas_generalized_trafficsignzones`, all of Germany). Data layers read MapLibre Tiles as well as Mapbox Vector Tiles.
- [ ] The zone tiles are not on tiles.tilda-geo.de yet (404 on 2026-12-16): they come with TILDA's branch
      `traffic-signs-processing`, its deploy and the first nightly run. Then look at the areas in Maid Zones.
- [x] TILDA's zones read `maxspeed:type=DE:bicycle_zone`, `DE:zone` without a number and the other spellings too
      (tilda-geo `c2bd2a465`, 2026-12-16, not deployed yet).
- [x] A card per answer in the section "Traffic sign zones" (2026-12-16, Tobias): heading with "Apply", the tags below, the
      speed of a sign picked in the `maxspeed` row. The cards always write `maxspeed:type`; `zone:maxspeed` only with an
      exception (a sign with another speed, a bicycle road). No card replaces `maxspeed:type=sign` or `DE:bicycle_road`, and
      the hint to tag a zone in one way is gone. `check-zones` 44 ok.
      **Test for Tobias:** <http://127.0.0.1:5185/?scene=zones&map=18/52.6015/13.3612>: select G1 (orange) and pick 10 on
      "Eigenes Schild in der Zone"; O1 offers the zone around it; M1 asks nothing.
- [ ] A screenshot for the overview page (`tools/deploy/showcase/shots/maid-zones.webp`).

### Buildings (started 2026-11-13)

Tobias, 2026-11-13: a Maid for building mapping campaigns: the building presets as favourites, a standard map style that
makes buildings stand out as the iD fork of kaligrafy does, the area tools of the parking editor (rectangle with three
clicks, extrude) and the other building features, the filters set for the job.

- [x] 2026-11-13: `apps/maid-buildings` (port 5182) with `packages/module-buildings`. The lens "Standard: Buildings"
      after kaligrafy/iD (branches `v5`, `feat/quebec-building-styles`): every building salmon, outline and 30 % fill;
      the type in its colour (commercial blue, office crimson, public orange, farm yellow, service teal, industrial violet,
      house, detached, semi-detached, terrace, apartments each their own outline); the number of dwellings
      (`building:flats`, `flats`, `houses`) as a thicker outline from cyan (1) to orange (8), red above, and as a label
      from zoom 17. Every building preset shows levels, levels underground and roof levels (new field `roof_levels`), as
      the fork's `feat/building-levels-always-visible`; the residential ones the number of dwellings. Twelve suggested
      favourites, the building types first in the type picker. From `module-shapes`: rectangle (33), angle snap with
      lengths, extrude (J), resize (K), merge, cut, divide (row houses); Square, the merge of very close points, Move and
      Rotate are in every Maid. Filters: buildings, building parts, addresses, points, landuse editable; roads, paths,
      rail, water, power read-only; indoor, pistes, aerialways, boundaries hidden. Core: `matchesTags` of a lens without
      `Object.entries` (a lens of 80 rules: 11 µs to 1.6 µs per feature). On the overview page with a row. `bun run check`, `check-config` 82 of 82; browser checks for `--app buildings`: all generic ones as expected except the step "stepping with the key" of `interactions`, which fails on `main` too; rectangle 24, angle-snap 35, merge 31, cut 25, divide 23, resize 32, extrude 22, touch 14.
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid-buildings/#map=18/52.38930/13.40160 : buildings
      are red, houses and terraces outlined in their colours, roads faint; the star menu has the building favourites in a
      browser that had none; draw a building with 33 and three clicks, press J and pull a side out; set "Wohnungen" to 4
      and see the outline turn green with "4 WE" on it.
- [ ] Next: a check `check-buildings` (lens colours, labels, favourites), a progress view for a campaign (buildings
      without type, levels or address in view), validation rules for buildings without levels, building:flats on
      non-residential types.

### Maid MapRoulette (2026-11-13)

Tobias, 2026-11-13: an edition with MapRoulette after tordans/iD PR #4, on the overview page: a top bar button with the
challenge's name and description, or a number to open and the challenges nearby; the tasks with their ways on the map
and in the inspector; the statuses sent after the upload (or right away), a block in the save dialog; tag fix. Maid's
design first, close to MapRoulette's new UI; its own colour (teal). The logic apart from the task lists, components
shared. Login: MapRoulette is changing it (maproulette-backend #1288, #1289), so for now a pasted token as
`Authorization: Bearer`, behind `MapRouletteAuth`.

- [x] 2026-11-13: `packages/maproulette` (headless: client, schema, statuses, earmarks, tag fix, mustache, shortcodes,
      nearby challenges, changeset tags), `packages/module-maproulette`, `apps/maid-maproulette` (5183), a made-up
      MapRoulette in the mock (`bun run fixtures-maproulette`: three challenges on `small`, one a tag fix). Core:
      `TopBarPanel.badge`, `ChangesetContribution.component`, `MapContentItem.clickLayers`, the `changeset.uploaded`
      hook's `UploadInfo` (comment, server, user, changeset link), `Markdown` moved to `packages/ui`, the dock tone
      `maproulette`. `bun run check`, `check-config` 91 of 91, `check-maproulette --app maproulette` 14 of 14. The upload
      itself is covered by unit tests only (the mock does not save).
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid-maproulette/#map=16/52.52/13.405 : the MapRoulette
      button lists the challenges with tasks in view (from maproulette.org, if its API answers); open one, "Next task
      nearby" selects the way and shows the task in the sidebar. A status needs a token, which MapRoulette does not
      hand out at the moment.
- [ ] Next: the new login once MapRoulette has it; several options per task from Markdown (own data model); a check of
      the save dialog block against a mock that saves.

### Tasking Manager in Maid Buildings (planned 2026-11-13)

Tobias, 2026-11-13: the HOT Tasking Manager in Maid Buildings, with the mechanics of the MapRoulette edition: a top bar
button with projects, a link with a project and task, the tasks in the dock, the task area on the map, the instructions,
presets and style from the project. Research and plan: [tasking-manager.md](../research/tasking-manager.md).

- [x] 2026-11-13: `packages/module-tasking-manager` (read only) in Maid Buildings: `?tm=<project>/<task>` opens the
      dock tab "Tasking Manager" (project, task status, the task's instructions with `{x}/{y}/{z}`, the project's
      instructions and description, a link to the project's tasks in the TM, since the TM has no link to one task), the
      map moves onto the task once the map is idle (the dock that opens resizes the map and stopped an earlier easing),
      the area of interest dashed, the tasks by status under the OSM data, the current task outlined in HOT red; the save
      form starts with the project's changeset comment. Mock: the made-up project 4242 (`bun run
      fixtures-tasking-manager`, 36 tasks on the small scene) and a private 4243 under `/tasking-manager/api/v2`. Check
      `check-tasking-manager` 11 ok; `check-all --app buildings` 30 of 31, only the step "stepping with the key" of
      `interactions`, which fails on `main` too. Not tried against the real TM (core rule 1): whether
      its API allows requests from GitHub Pages (CORS) is open.
      **Test for Tobias:** pick a building project on https://tasks.hotosm.org/explore and a task number, then open
      `https://osm-editor-kit.github.io/maid/maid-buildings/?tm=<project>/<task>` : the map moves to the task, outlined in
      red, the dock shows its status and instructions, and the save form starts with the project's comment. If the dock
      says the TM is not reachable, the browser's console will name CORS.
- [ ] Later: project list in the top bar, dock tab with the tasks, presets and style from the project.

### Traffic signs and the photo viewer (2026-11-12)

Tobias, 2026-11-12: traffic signs from Mapillary under Mapillary in the photos panel with the same filters, the package's
detail view instead of the dock (the photo did not fit and could not be scrolled), the date chart and the range in the
heading, and colours by age. Research: [traffic-signs-mapillary.md](../research/traffic-signs-mapillary.md).

- [x] 2026-11-12: `mapillary-signs` in `photo_overlay` with icons, group chips with counts and the date filter; a click
      opens the sign's photos by day in the package's floating viewer, turned to the sign with its outline; the viewer
      floats over the map in every app (the dock's Photos tab is gone); photos coloured by age (default) or type with a
      legend; the date slider's chart from the photos in view, the range in the heading. No browser check: photos are
      off in automated browsers (core rule 1).
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid/?map=18/52.49930/13.41850&photo_overlay=mapillary,mapillary-signs :
      the panel "Fotos" shows Verkehrszeichen under Mapillary with chips; click a sign: the viewer shows its days and
      outlines it; the date chart has bars; "Farbe nach" switches age and type.
- [x] 2026-12-15: a click on a road beside a photo selects the road and keeps the open photo (Tobias: the ring of a 360°
      photo took the click, and the open photo was lost). The photo's dot still picks the photo; its ring, its cone and the
      invisible target around the dot come after the map's features, and the hover follows the same rule. The ring is
      small (9.5 px instead of 17 to 24 px in radius when zoomed in). `bun run check-photos`, with made-up photos.
      **Test for Tobias:** Mapillary on, zoom in on a road with 360° photos, open one, click the road where the ring of the
      next photo lies: the road is selected and the photo stays open; a click on the next dot opens that photo.
- [x] 2026-12-15: the photo a click would open is marked on hover (Tobias), with the same thin ring over its dot, its ring
      and its cone; over a road or a note that takes the click it is not. A traffic sign
      gets an outline. It is drawn as a black pin now, its tip at the sign's place, to tell it from the bare signs of
      the bicycle style (tagged in OSM). `bun run check-photos`: 23 ok.
      **Test for Tobias:** Mapillary on, move over the dots and the rings of photos on and beside a road.
- [ ] Next: the fork's sign tagging buttons, auto-show on select, the selected sign in the URL (research doc).

### Rerouting a route from the way's edit menu (2026-11-13)

Tobias, 2026-11-13: the reroute did not work for him: a long route's start and end are never in view, so the action
belongs to the way (right click, choose the route when there are several), then a mode with handles as in a route
planner where nothing else can be clicked, and the changes highlighted as in the way table instead of a dialog. The use
case: move a short stretch around a construction site.

- [x] 2026-11-13: edit menu "Route umlegen" on a way of a bicycle or hiking route, a flyout of the routes when the way is
      in more than one (hovering one marks its ways); the reroute starts with the way's ends as handles. The start and
      the end stay on the route's ways (`snapToWay` in `packages/routing`); a press on the blue line drags a via point
      out of it, a click adds one, Backspace takes the last out (legs joined, a via inside a way splits nothing). The
      panel sits in the map's corner: "Fliegt raus" and "Kommt rein" by street name in the edits display's colours, the
      length and counts, the direction questions folded, Apply, Cancel, "Zwischenpunkte entfernen". The inspector
      section still starts the two-click way and points to the edit menu. An operation with `start` can now show its
      `preview` lines (renderer). `bun run check`; `bun run check-reroute --app bicycle` 23 ok.
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid-bicycle/?map=18/52.44266/13.57677&id=w10780539
      (Kietz in Köpenick, in the Dahme-Radweg): right click the street, "Route umlegen", choose "Dahme Radweg (DRW)";
      drag the two blue handles a few ways further along the route, then drag the blue line onto a street beside it;
      the panel lists what leaves and joins; "Übernehmen", then undo.
- [ ] Next: decide whether Apply should stay or the change go straight into the history with the map's change
      highlight (Tobias' second idea); a spur out and back (a via dragged off a very short stretch) is not flagged yet.

- [x] 2026-11-13: the reroute as a route planner (Tobias: the whole route as the blue line, support points only where it
      turns, drag the route away from where you clicked). The route in view is a blue line with support points at clear
      turns (thinned to one per 35 m); a drag from the line or a support point reroutes the stretch between the
      neighbouring support points and is written at the drop, one undo step, the mode stays (also after Undo, module
      modes may now `staysOnUndo`). The plan splits ways at the node where the route leaves or joins them. The changes
      are in the route's list of ways on the left, not in a window over the map (Tobias): joined green with +, left
      struck through with − where they were (`setRelationMemberMarks` in `packages/ui`); over the map only a small bar
      with Undo and Done. `bun run check`; `bun run check-reroute --app bicycle` 23 ok.
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid-bicycle/?map=18/52.44266/13.57677&id=w10780539
      (Kietz in Köpenick): right click the street, "Route umlegen", "Dahme Radweg (DRW)"; the route column opens on the
      left; drag the blue line from where you clicked onto a street beside it and let go; the list shows the new ways
      green with + and the old ones struck through; undo with the bar or Ctrl+Z, the mode stays; Escape ends.
- [ ] Next: spurs out and back (a point dropped onto a dead end) are written as the router gives them; a warning or a
      snap to through ways would help.

- [x] 2026-11-13: Tobias could not drag the route onto the way under the pointer (a footway): the router used only the
      ways a bicycle may use, so the point snapped elsewhere. The reroute now routes with a mapper's profile
      (`mapperProfile` in `packages/routing`): every highway can be reached, the ways the plain profile leaves out cost
      twelve times a plain road. A way the route also uses outside the stretch is split instead of refused (that member
      becomes both parts there); the plan writes the members itself, as iD's split sorts the points of a route to the
      front. `bun run check`; `bun run check-reroute --app bicycle` 25 ok.
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid-bicycle/?map=18/52.44266/13.57677&id=w10780539 :
      "Route umlegen", then drag the blue line onto a footway or path beside it: the point stays on that way.

### The route sidebar made understandable (2026-11-13)

Tobias, 2026-11-13: in the route overview the ways could not be seen or clicked, nor the gaps; the selected way and its
neighbours were not to be found; a long route was an endless list. Research and proposals:
[route-sidebar-ux.md](../research/route-sidebar-ux.md).

- [x] 2026-11-13: the ways between two rows as stretches (names, length, count; hover both ways; a click selects the way
      or lists the stretch's ways), the selected way or point marked and scrolled to, previous and next way along the
      line, a bar and a line for the stretches in the map's view, gaps and junctions as buttons, the ways beside a gap
      drawn whole, "Guidepost" instead of "tourism=information", "Points" instead of "Stops" for routes without stops.
      `bun run check`; `check-route-overview` 70 of 70, `check-relation-column` 31 of 31.
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid/?map=17/52.4450/13.5729&id=w1433215704&relation=r3001299 :
      the Müggel-Spree-Weg with Freiheit selected; the stretch with "Freiheit" is white, the buttons above walk to the
      way before and after; press "Load the missing members", then open a stretch and click its ways; pan the map and
      watch the blue bar; click a gap.
- [ ] Next: the six open questions in the research doc (one list instead of three, long stretches, objects beside the
      route, map marks, closing a gap with the reroute module, quieter hints).

- [x] 2026-11-13: the edit menu's second level sits flush beside its row on both sides (on the left it was placed for
      the flyout's widest size, which left a gap). The twelve extractions of `module-sidepaths` are one entry
      "Seitenweg extrahieren" with a flyout of those that apply (`operationGroup` in `packages/operations`). The
      sidebar's command bar shows an operation with choices as one dropdown button, icon and chevron like the
      favourites star, instead of a button per choice. `bun run check`; browser checks bicycle: sidepaths 15, reroute
      23, menu 20 ok.
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid-bicycle/?map=19/52.44266/13.57677&id=w10780539
      (Kietz): right click: "Route umlegen ›" opens its routes right beside the menu (also near the right window edge,
      then on the left); in the sidebar the route button with a chevron lists the same routes. On
      https://osm-editor-kit.github.io/maid/maid-bicycle/#map=19/52.52033/13.40458&id=w4773465 (Spandauer Straße)
      right click: "Seitenweg extrahieren ›" with the extractions in a flyout.

### oneway=-1 made visible (2026-11-22)

Tobias, 2026-11-22: the blue lines of the bicycle infrastructure should show their direction, and a way whose traffic
runs against its line (`oneway=-1`) should say so, on the centre line too; the left and right fields were to be checked
for `-1`. Decision and reasons: [ADR 0015](../adr/0015-oneway-minus-one-hook-arrows.md).

- [x] 2026-11-22: a hook instead of iD's mirrored arrow for `oneway=-1` (every app); the blue and pink lines carry the
      riding direction from zoom 17 as TILDA derives it (arrow, hook against the line, double arrow); the directional
      fields and the one-way check say that left and right follow the line. Test cases: the third column of the scene
      `bicycle`. `bun run check`; `check-bike-style` 74 ok (screenshots `reports/bike-style/direction-*.png`).
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid-bicycle/?map=19/52.52860/13.40931&id=w44427219
      (Alte Schönhauser Straße, `oneway=yes` with a contraflow lane on the left): white arrows on the right lane, hooks
      on the left lane. Then in the tag text set `oneway=-1` (do not save): the centre line gets dark hooks and the
      directional field the line "Against the line's direction". Two-way:
      https://osm-editor-kit.github.io/maid/maid-bicycle/?map=19/52.47753/13.43857&id=w47508565 (Karl-Marx-Straße):
      hooks on the left lane, arrows on the right.
- [x] 2026-11-25: `_lineReversed` for the way itself is in the TILDA package (0.6.0); Maid's arrows read only TILDA's
      result now.
- [ ] Next: the iD-Radnetz port of the style, with a performance test.

### Riding and drawing direction as one glyph (2026-11-27)

Tobias, 2026-11-26/27: the hook for `oneway=-1` read as unnatural; the design was settled in two comment rounds.
Decision: [ADR 0017](../adr/0017-line-direction-glyphs.md), overview: [docs/design/line-arrows.md](../design/line-arrows.md).

- [x] 2026-11-27: chevrons for the riding direction of every line, a triangle for the drawing direction on hover and
      selection, one image per anchor; two-way, reversible (`> <`), contraflow and bicycle-only glyphs; size follows
      the line; Maid Bicycle shows two-way lines at rest (`lineFocus`); the bicycle lens uses the same glyphs and marks
      untagged tracks and ways of their own amber. The hook is gone. `bun run check`.
      **Test for Tobias:** `bun run dev`, open <http://localhost:5173/?scene=small> and hover and select a few roads (a
      oneway, a two-way, a roundabout); then Maid Bicycle on <http://localhost:5176/?scene=bicycle> with the lens
      "Bicycle infrastructure": the third column holds the riding-direction cases, the last two are "not tagged".
- [x] 2026-11-27: one glyph in the middle of every line, short ones too (its layers were refused by MapLibre at first:
      a symbol spacing of 0; a test keeps every spacing at 1 or more). The bicycle lens: the road sides cover the
      road's casing (no dark seam), and the halo of a road with sides reaches past them (lens `halo`). The midpoint
      handles are gone (Tobias): a double click on a way adds a node, which a drag moves on, as in iD. `bun run check`;
      `check-interactions` 157 ok, `check-bike-style` 78 ok.
      **Test for Tobias:** Maid Bicycle, select a short crossing and a road with lanes: a glyph in the middle, no seam
      between road and lane, the red halo around the lanes too; double-click a road and drag the new node.
- [x] 2026-11-27: two glyphs side by side on a short line were the middle glyph and a spaced one, not a tile boundary
      (one tile in view; the source's buffer is an eighth of a tile). The spaced glyphs now draw only lines at least two
      spacings long on screen (`len`, metres per zoom), so a short line has its middle glyph alone. `bun run check`,
      `check-bike-style --app bicycle` 78 ok. Open: a stretch of a long way between two junctions can still have none.

### A line drawn from a way takes its tags (2026-10-28, on main 2026-11-25)

- [x] 2026-11-25: select a way, click one of its vertices (or keep the way selected), press 2 and start on that vertex:
      the new line gets all of the way's tags; an area gives none to a line, a favourite still gives its type. A toast
      lists the copied tags and offers "Remove tags" (one undo step). Rebased from the bundle of 2026-10-28 onto main.
      `bun run check`; `check-draw` 18 ok, `check-favourites` 13 ok, `check-undo` 43 ok.
      **Test for Tobias:** https://osm-editor-kit.github.io/maid/maid/?map=19/52.47753/13.43857&id=w47508565
      (Karl-Marx-Straße): click an end vertex, press 2, draw on: the line looks like the street at once, the toast
      names its tags. Do not save.

### Expected vertices in the type picker (2026-12-02)

- [x] 2026-12-02: the schema's `related.expectedVertices` (id-tagging-schema 7.x; Mapache issue 14): the type picker of
      a vertex lists "Expected here" (DE "Typisch an dieser Stelle") with what its ways expect, grouped by how many ways
      list it; a search lifts those presets to the top. 7.3.0 has it on power lines and houses only; the next schema
      release brings waterways, railways, barriers and more without code changes. No validation rule (the lists are not
      exhaustive). [ADR 0018](../adr/0018-expected-vertices-in-the-type-picker.md),
      [research](../research/expected-vertices.md). `bun run check`; `check-expected-vertices --app bicycle` 8 ok,
      `check-favourites --app bicycle` 13 ok (5173 was taken by another project, so the bicycle app on 5176).
      **Test for Tobias:** `bun run dev`, <http://localhost:5173/?scene=small>, click a corner of a house and open the
      type: "Typisch an dieser Stelle" shows Eingang / Ausgang on top; type "e": it is first. On a power line (scene
      `dense` has a `power=minor_line`) the poles and the street lamp come first.

### Save conflicts: a three-way merge instead of the server's message (2026-12-02)

- [x] 2026-12-02: a save that meets a conflict (409 "Version mismatch") reads the current versions of everything it
      changes, merges each with the loaded version as the base, asks only where both sides changed the same part
      (a tag, a position, a way's nodes, a relation's members, deleted on one side), with "Mine" / "Server" per
      question and "All mine" / "All from the server", and uploads again; the merge is one undo step. One merge core
      for the save and osmChange files (`packages/merge`, [ADR 0020](../adr/0020-one-merge-core-for-save-and-osmchange.md),
      [research](../research/save-conflicts.md), compared with Mapache). An upload without an answer blocks saving
      until the mapper checked their changesets. The mock's upload trial (`?mockUpload=1`) answers uploads with a
      conflict on purpose and stores nothing. `bun run check`; `check-save-conflict` 15 ok.
      **Test for Tobias:** `bun run dev`, open <http://localhost:5173/?scene=small&mockUpload=1> (a made-up mapper is
      logged in; nothing leaves your machine). Set `wheelchair=no` on the City Toilette (node 364123000), add
      `material=wood` to the bench node 7599871980, set `lit=no` on footway 25397511. Save, write a comment, upload:
      the flyout lists the toilets' `fee` and the footway's `surface` as merged by itself and asks about `wheelchair`
      and the bench (deleted on the server). Answer, "Merge and upload": the edits are saved.
- [ ] The guard after an upload without an answer survives a reload (the journal restores the edits, the guard is
      gone), and a split upload (over 10 000 elements) does not create the first part's new elements again after a
      conflict in the second.
- [ ] A question of the save conflict shows its element on the map.
- [ ] Tobias: try a conflict on the development server (two tabs, the same object), so far only the mock was used.
- [ ] Tobias decides: should an osmChange file ask, as the save does, when the server deleted an element it changes?

### Task statuses survive a save (2026-12-15)

- [x] 2026-12-15: an upload no longer reopens the tasks Apply set to done, and the statuses are kept by list and task
      id (`maid:task-progress:<listKey>`), written only for the tasks that changed
      ([ADR 0021](../adr/0021-task-statuses-by-task-id.md)). The old entries by place are taken over once; for 30 days a
      toast offers to mark tasks done whose change is already in the server's data. `bun run check`;
      `check-tasks-save` 6 ok, `check-tasks` 20 ok.
      **Test for Tobias:** on the development server open a list, Apply one task, ignore another, save: both stay,
      also after the map loaded again, after Ctrl+Z and after a reload.
- [ ] **On or after 2027-01-15: delete the migration** `packages/module-tasks/src/legacy-2026-12/` (the take-over
      of the old entries and the recovery toast), the three calls marked `legacy-2026-12` in `open.ts`,
      `overview.ts` and `TasksController.tsx`, and the messages `tasks_recovered` and `tasks_recovered_mark`. Then
      `bun run check`.

### Highlight changes in the inspector (2026-12-15)

- [x] 2026-12-15: with "Highlight changes" on (key G), the inspector shows what was edited since loading: a dot after
      the label of each edited field, a tint on each edited tag, and the removed tags under the tag list (yellow
      changed, green added, red removed; the tooltip says what it was before). Also for several selected features. The
      module sections of the inspector have no hints yet. `bun run check`; `check-display` 20 ok in every app.
      **Test for Tobias:** `bun run dev`, open <http://localhost:5173/?scene=small>, select a street, change its name,
      add a tag, remove one, press G: the hints show in the fields and the tags; G again and they are gone.

### The fields of modules with several features (2026-12-15)

- [x] 2026-12-15: with several ways selected the inspector keeps the fields that modules bring. Different traffic signs
      are listed with their pictures and how many ways have each, "No traffic sign" too; a click or a new sign goes to
      all in one undo step, a hovered value highlights its ways. Surface shows the pictures of the values; the parking
      restriction keeps each road's other side; speed limit and photos are plain rows per key while the ways differ
      ([table](../research/multi-selection.md)). `check-multi-fields --app bicycle` 27 ok, `check-parking` 32 ok.
      **Test for Tobias:** `bun run dev`, <http://localhost:5176/?scene=small>, give two streets different traffic
      signs, Shift-click both and a third one: click a sign in the list, then Ctrl+Z.

### Command palette (2026-12-15)

- [x] 2026-12-15: Ctrl/Cmd+K runs commands, adds or changes feature types, sets filters, map styles and backgrounds, and
      goes to features ([how it works](../design/command-palette.md), [ADR 0022](../adr/0022-command-palette.md)).
      `bun run check`; `check-palette` 40 ok in every app.
      **Test for Tobias:** `bun run dev`, <http://localhost:5173/?scene=small>: Ctrl/Cmd+K, "cafe", Enter, click the map.
      Select a house, Ctrl/Cmd+K, "squ": the map shows the squared outline before Enter. Ctrl/Cmd+K, "#", Shift+Enter on
      several filters. Ctrl/Cmd+K, "mapillary", Enter: the photos are on.
- [x] 2026-12-16: Merge (C) says "Merge (create a relation)" when the selected areas become a new multipolygon
      (`Operation.labelFor`); lines, points and areas that join an existing one stay "Merge", as iD.
- [ ] Palette rows of the task modules: next open task, apply, set a status.
- [ ] Tobias decides: should the palette come to the phone, as a bottom sheet?

### The side of a left/right field on the map (2026-12-17)

- [x] 2026-12-17: the mark of a field's side is a dashed helper line with arrows outside the selection's ring, and it shows
      whenever the pointer or the focus is on the field, its title and its dropdown included
      ([design](../design/map-highlights.md#field-side)). It had stopped for three reasons: the TILDA section cleared it
      while the field list took it for shown; a focus in any other field blocked the hover; a way that is not nearly
      straight in view never got it (fixtures, zoom 18.4: 15 to 24 % of the streets). Every form field has an id or a name
      now, and a row's title is a `<label>` only when it names a control (`tools/checks/form-names.test.ts`).
      New: `check-field-sides` 28 ok.
      **Test for Tobias:** `bun run dev-api` and `bun run dev-bicycle`, open
      <http://127.0.0.1:5176/?scene=bicycle&lens=bike-infrastructure&id=w1000000116#map=18/52.60225/13.3045>, move over
      "Bike Lanes", open the right dropdown, pass over the TILDA box and come back. The dashed line stays on the right side.

### Releases: a version per push and a changelog (2026-12-19)

- [x] 2026-12-19: every push to `main` is a release ([ADR 0024](../adr/0024-every-push-a-release.md), research:
      [release management](../research/release-management.md)). `pages-build` gives the apps the version
      `<day>-<hash>` of the commit (Berlin time), shown in the account menu with a link "Changelog ↗" (new tab, filtered
      to the app). Changesets say `created_by=Maid <version>` for every app, with `theme`, `host` and `locale` as
      MapComplete writes them; before, they said `Maid Parking 0.1.0` since October. The changelog is one YAML file per
      entry in `changelog/` (48 first entries for October to December, from this file), checked in `bun run check`,
      made into the page `changelog/` of the site; the overview page links to it. Agents write the entries with the
      change; `bun run changelog-gaps` lists commits that came without one.
      **Test for Tobias:** after the deploy, open the account menu of any editor: it shows the version (today's date and
      the commit) and "Changelog ↗", which opens the changelog of that editor in a new tab. On the overview page,
      "Changelog" in the top bar opens all of them. Save something on the development server and look at the
      changeset's tags: `created_by=Maid <version>`, `theme`, `host`, `locale`.
