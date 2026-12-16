# Mapache compared with Maid

[Mapache](https://github.com/oxcar/mapache) is a new OpenStreetMap editor by Óscar ("oxcar"). This note compares it with Maid: what it can do, what Maid could adopt, and how both draw streets lane by lane. It is about ideas and UX, not a code review.

Read on 2026-12-02 at Mapache `6099a4565` (release 2026.12.2), pinned in `tools/refs/mapache/pin.json` (`bun run refs-setup` clones it into `.reference/mapache`, source only). Its changes from here on are tracked in [docs/upstream/sync/mapache.json](../upstream/sync/mapache.json). Mapache was not built or run: running it needs OSM servers or a country extract. Everything comes from its code, README and user guide, read by subagents. The main claims were checked a second time against the code; anything marked *unconfirmed* was not.

## What Mapache is

- **A native desktop app** for macOS, Windows and Linux, written in Rust (about 115,000 lines in 23 crates), with a GPU-drawn map (egui and wgpu). GPL-3.0. In beta.
- **New:** the code went public on 2026-11-29 as one import commit; four releases followed in four days.
- **iD's presets inside** (about 1,700), and JOSM preset files on top.
- **No modes:** what the mouse does decides select, move, draw or pan. A right click opens a radial menu, and a tool column next to the map shows the tools that fit the selection. About 35 tools, closer to JOSM than to iD (extend, trim, parallel, mirror, distribute, purge…).
- **One action registry:** every command has a stable id. Menus, the command palette (Ctrl+K), shortcuts, recorded macros, a CLI and an MCP server for AI agents all call the same actions. Agents can never upload.
- **Optional modules**, off until turned on: lanes, sidewalks and crossings, turn restrictions, buildings with a 3D view, opening hours, brands (NSI), precision shapes; early: analysis, ontologies, public transport.
- **Data quality first:** live checks with one-click fixes, a review of every change on the map before upload, a three-way conflict merge.
- **Safe default:** it starts on the OSM development server; production needs a deliberate switch. Maid does the same with `?api=`.

![Mapache: a junction drawn lane by lane, with the lanes panel](https://raw.githubusercontent.com/oxcar/mapache/6099a45659776508bdb33f9ec5ce28d5e96bc1e5/docs/images/mapache.webp)

*Screenshot from Mapache's README (GPL-3.0, © Mapache contributors; map data © OpenStreetMap contributors).*

## Side by side

| Area | Mapache | Maid |
| --- | --- | --- |
| Platform | Desktop app; opens `.osm`, `.osm.pbf`, small-country extracts | Web app on MapLibre; loads by view; works on phones and tablets |
| Editors | One editor, modules switched on in settings | Several focused editors from one config (bicycle, parking, lanes, indoor, golf, climbing…) |
| Map style | Dark, light, wireframe, MapCSS and JOSM paint styles | iD's look plus lenses (import and export as files) |
| Hide or dim | Typed query filters (`building -name`, `modified`), quick chips, levels | Filters set per editor in the config; lenses recolour |
| Loading | Box download (key D), Overpass queries, "download along a line" | By view; no box download |
| Selection | Click, Shift+click, box drag, Alt lasso | Click, Shift+click; no lasso or box select |
| Tools | About 35, with a hover preview and an "Adjust" card to rerun with new values | iD's operations plus module-shapes; hover preview and reasons on greyed commands |
| Command palette | Ctrl+K: actions, presets, tags, ids, coordinates, places | Ctrl/Cmd+K: commands, presets, filters, map styles, backgrounds, ids, coordinates; places in the search flyout |
| Shortcuts | Rebindable, with a JOSM preset | Fixed keys, no shortcut help |
| Tags | Session changes coloured with the old value, "often with" chips, "already implied" notes, find and replace with regex | Tag table with taginfo suggestions and edits highlighted |
| Tag docs | Wiki card for any key (book icon) | Wiki info for Wikidata fields only |
| Opening hours | Week calendar; leaves values it cannot parse untouched | iD's text field |
| Brands | NSI panel and a "missing brand tags" check | Not ported |
| Lanes | Lanes on the map with paint, connectivity relations, stop lines, parking strips | Street drawing with junctions, cross-section, table, lens (see below) |
| Sidewalks | Per-side panel; generates a sidewalk network with crossings | Move or extract sidewalks (module-sidepaths) |
| Turn restrictions | Own editor, seven checks | iD's editor and a rule |
| Buildings | 3D view on terrain, building parts, glb export | Levels and roof levels; rooms in 3D (module-levels) |
| Routes | Early PTv2 route builder | Route overview, reroute, route gaps, Postpass previews |
| Checks | About 20 checks plus module checks; each can be turned off; JOSM MapCSS rules and own rules | 22 rules with fixes and ignore; "issues in existing data" setting |
| Before upload | Chips by created, modified, deleted; old shape on hover; Upload says why it is off | Save flyout with block reasons and warnings |
| Changeset comment | Suggested from the changes ("Added 3 buildings…") | Suggested from earlier comments, as iD |
| Upload a part | "Only the selection" | Everything |
| Conflicts | Three-way merge per tag, position, nodes, members | Three-way merge on save and for `.osc` files, one core (2026-12-02, [save-conflicts](save-conflicts.md)) |
| History | Clickable list of steps with tag diffs | Undo and redo |
| Notes | Create, comment, resolve | Read only |
| Tasks | Tasking Manager boundary as a layer, warns about changes outside it | Tasking Manager, MapRoulette, private task lists |
| Automation | Macros, CLI, MCP server, JOSM remote control on port 8111 | `window.__maid` in dev and bench builds |
| Languages | English, Spanish (German arrived 2026-12-01) | English, German, French, Spanish |

## Ideas for Maid, ranked

Ranked by what they bring a mapper against their size in a web editor.

1. **Command palette (Ctrl+K).** One box for commands, presets, ids, coordinates and places; commands that cannot run stay in the list, greyed with their reason. Maid's `Command` objects (`packages/shell/src/commands.ts`) already carry the reason, shortcut and preview a palette needs. *Medium.* **Done 2026-12-15:** [command palette](../design/command-palette.md), [ADR 0022](../adr/0022-command-palette.md).
2. **Review before upload, on the map.** Chips for created / modified / deleted filter the list; hovering a changed object draws its old shape over the new one. This is the last chance to catch a stray node drag. Maid has the flyout and the edit highlight (key G) to build on. *Medium.*
3. **A changeset comment written from the changes.** "Added 3 buildings, 1 bench; edited 2 residential roads", in the mapper's language; typing replaces it, a button brings it back. *Small.*
4. **Conflict merge on a normal save.** Today a conflict leaves the mapper with the server's message. Maid already has three-way merge code for `.osc` files (`packages/module-osmchange/src/merge.ts`). *Medium.* **Done 2026-12-02:** one merge core for both, [save-conflicts](save-conflicts.md), [ADR 0020](../adr/0020-one-merge-core-for-save-and-osmchange.md).
5. **Opening hours as a week calendar**, with Mapache's rule that a value it cannot show is left untouched. `opening_hours` is one of the most error-prone tags. *Medium.*
6. **History list.** The steps of the session with their tag changes; a click goes back to that point. It shows what an undo will take back. *Medium.*
7. **Tag wiki card** on a key or field label: description, status, usage, implied tags. Maid has the wiki service for Wikidata fields already. *Small to medium; the wiki is OSM infrastructure, so tests use a fixture.*
8. **Shortcut help**, built from `Command.shortcut`; rebinding later. *Small.*
9. **"Often with" and "already implied" hints** under the tags. *Medium; needs a data source.*
10. **Presets that fit the vertex first**: on a node of a road, "usual on these ways" comes first, and presets for another geometry are greyed with the reason. *Small.* **First part done 2026-12-02** (Mapache issue 14, the schema's `expectedVertices`: [ADR 0018](../adr/0018-expected-vertices-in-the-type-picker.md)); greying presets of another geometry is open.
11. **Turn single checks on and off.** Topic editors can quiet rules that do not concern them. *Small.*
12. **Warning for changes outside the Tasking Manager task**, with a button to select them. *Small.*
13. **Find and replace in tags**, with a live list of what would change and one undo step. Useful for clean-ups in the topic editors. *Medium.*
14. **Upload only the selection**, to split unrelated work into separate changesets. *Medium.*
15. **Brands from the Name Suggestion Index.** iD has it, Maid does not. *Medium; the data is large, load it lazily.*

Smaller UX details worth copying: the "aim" tool that points a `direction` tag at a clicked place; direction wedges for `camera:direction` and `traffic_sign:direction`; a one-time hint offering two-finger panning after a trackpad zoom; a leave dialog that offers "review and upload" next to "discard".

## Where Maid is ahead

- It runs in the browser, on phones and tablets too.
- Several focused editors from one config, with lenses as files.
- Routes: overview, reroute like a route planner, route gaps.
- Task lists, MapRoulette and Tasking Manager in the editor.
- Topic fields: surface by photo, traffic signs with pictures, a measuring tape, the road side being edited highlighted.
- Indoor with a floor picker.
- Four interface languages.
- Lane drawing that is measured and tested (next section).

## Not for Maid

- Opening PBF files and country extracts: a browser cannot hold that much; Maid loads by view.
- JOSM remote control, an MCP server, a CLI and macros: a web page cannot listen on a port, and Maid's automation is for tests.
- Overpass queries and public GPS traces: heavy requests to OSM-run services.
- JOSM MapCSS paint styles and rule files: a large engine; lenses cover restyling.
- The precision-shapes window and the 3D viewer with export: desktop-sized features; module-shapes, module-terrain and module-levels cover Maid's needs.
- The radial menu: Maid's edit menu and command bar show the same tools.

## Lane rendering

Both editors draw streets lane by lane on the map. Mapache paints them like a road (dark asphalt, white paint); Maid draws a diagram (grey bands, colour per lane kind) with real junction outlines.

![Mapache's lanes on a junction in Cuéllar, with the lanes panel](https://raw.githubusercontent.com/oxcar/mapache/6099a45659776508bdb33f9ec5ce28d5e96bc1e5/docs/guide/images/lanes.jpg)

*Mapache's lanes module (screenshot from its user guide, GPL-3.0; map data © OpenStreetMap contributors).*

![Maid's street drawing on the 28 lane cases](mapache/maid-lane-cases.png)

*Maid's street drawing on the made-up lane cases L01–L28 (`bun run lanes-sheet`, offline).*

### How they compare

| Aspect | Mapache (`crates/mod-lanes`, `crates/app/src/lanes_mesh.rs`) | Maid (`packages/module-lanes`, `osm-lanes`, `osm-lane-diagram`) |
| --- | --- | --- |
| Untagged roads | No lanes drawn; a total alone is split half and half and flagged as guessed | Lanes assumed by road class, drawn muted; nothing is written to the tags |
| Driving side | Tag, then a user setting, then a country polygon | Tag, else right-hand (`packages/osm-lanes/src/driving-side.ts`, TODO) |
| Widths | `width` ÷ lanes (2.2–5 m), else 3.2 m; bike lane 1.5 m; parking 2.0 / 4.5 / 5.0 m by orientation | 3.0 m car and bus, 1.5 m bike; the rest of `width` shared out |
| Where ways meet | Mitred on the bisector; the narrower road widens to the wider, never narrows | Cut on the bisector; a missing lane narrows to nothing over 25 m |
| Junctions | Each node alone (osm2streets / SUMO style), kerb radius 1 m; close nodes overlap; a self-crossing outline falls back to the convex hull | Nodes closer than 25 m become one outline with holes for islands; the through road runs on, side arms are pulled back |
| Turns | `type=connectivity` relations read, edited, drawn and checked; else `turn:lanes` | Guide lines from `turn:lanes` only |
| Paint | Dashed lines within a direction, solid edges, a yellow centre line from `divider`, `change:lanes` pairs, arrows on the road, BUS lettering, stop lines, zebras | All lane and centre lines the same white dash; colour per lane kind; arrows from zoom 18 |
| Parking, bike | Parking strips with stall ticks, bike strips with a glyph | Cycle lanes drawn; parking and sidewalks only as width hints |
| Editing | Counts, turns, bus, access, width, change, parking, divider, placement, cycleways; split the way at a click ("change lanes from here"); snap kerbs to the drawn edge | Table: turn, width, bus, bicycle, vehicles, change; add and remove lanes; no placement, parking or divider |
| Tests | Unit tests per file; no catalogue of cases, nothing counts broken outlines | 28 named cases, 8 real places, a test that no outline crosses itself, `bun run street-quality` |
| Robustness | Not measured | `dense` fixture: 0 of 763 junction outlines and 1 of 5,004 lane outlines cross themselves |

### What Mapache does better

- **Paint that means something.** Because solid, dashed and centre lines differ, a wrong `change:lanes` or `divider` shows on the map. In Maid those tags are invisible.
- **Driving side by country.** Maid draws British or Japanese roads mirrored unless the way has `driving_side`.
- **Connectivity relations**, as data and as drawing.
- **Stop lines**, placed from the road that goes through and, since 2026.12.2, from a nearby signal, stop or give-way node.
- **It never invents a taper.** Where tags do not say a lane ends, the narrower road widens instead of narrowing. A deliberate choice: the drawing shows only what the tags state.
- **Parking strips** give the drawn road its real width.
- **Map tools tied to lanes:** split the way where the lanes change, snap the kerbs, line up the centre line with the next way.

### Where Maid is ahead

- Close junctions merged into one outline, with islands as holes; Mapache's asphalt overlaps there.
- Robustness measured and tested; Mapache's hull fallback hides a broken outline and may cover a concave corner (*inferred*).
- Assumed lanes on untagged roads, muted, so a street reads as a whole without writing a guess.
- One cross-section source for the diagram, the table and the map; a source per field (tagged, inferred, default).
- More keys: `surface:lanes`, `smoothness:lanes`, `lane_markings`, `placement` with `transition`.

### Ideas for Maid's street drawing

1. **Line kinds.** Split the street's line kinds into dashed lane line, solid lane line, edge and centre, from `change:lanes`, the carriageway edge and `divider`, each with its own paint in `StreetOnMap.tsx`. Cases L01, L05, L09, L22 and a new one for `change:lanes`. *Medium.*
2. **Driving side from the country.** Replace the right-hand fallback in `getDrivingSideFromTags` with a lookup by position (check whether Maid already bundles country data), then allow left-hand traffic in the street geometry. New case: a left-hand crossroads. *Medium.*
3. **Stop lines.** Reuse the street's through-pair score to draw stop lines where a side arm with lanes meets a junction; then from signal and give-way nodes. Cases L08, L09, L10, L18. *Small, then medium.*
4. **A safety net for junction outlines.** If an outline still crosses itself, fall back to the hull of the arm ends, as Mapache does, and count it as `hullFallbacks` in `street-quality.json` so a regression stays visible. *Small.*
5. **The last broken lane outline** (w828860143 in `dense`): clamp the end cuts of a way whose two ends meet at the same node, as Mapache limits holds and tapers to a share of the way's length. Case L26 and a new case cut from that way; street-quality lane crossings from 1 to 0. *Small to medium.*
6. **Parking strips** beside the carriageway, with Mapache's depths by orientation, muted and without lane lines. Watch that junction outlines stay clean when roads get wider. *Medium.*
7. **Connectivity relations as guides**, preferred over the turn-arrow guess. Editing can come later. Cases L09, L12, L13. *Medium.*
8. **Placement editing** and "line up the centre line with the next way". Cases L16, L06, L25. *Medium.*
9. **Decide the taper policy** (a decision for Tobias, then an ADR): keep Maid's narrowing, switch to Mapache's "never narrow", or keep it but draw a taper muted when no `change:lanes` or `placement=transition` backs it. Cases L04, L06, L14, L25.
10. **A "tidy lane tags" fix**: `:forward` keys on one-way roads become plain keys; redundant directional counts go. *Small to medium.*

Open: how often Mapache's hull fallback fires on real data is unknown; comparing it with Maid's numbers would need Mapache built and run on the `dense` fixture, which this pass did not do.

## Mapache's changes so far

The first public commit (2026-11-29) holds the whole app. What changed after it, up to the pin:

- **2026.11.30:** the mapper's own GPS traces and public traces in view as reference layers; "script" renamed to "macro"; a warning about automated edits in the docs; a smaller, faster release build.
- **2026.12.1:** Overpass with a fallback list of instances and a "Count" before downloading; a start window (recover autosaves, last session, recent files, tips); a dialog on quit with unsaved edits (save, review and upload, discard); a JOSM shortcut preset; iD-style drag to pan and two-finger pan as settings; crossings typed from `crossing:signals` and `crossing:markings`.
- **2026-12-01:** a German translation from a contributor.
- **2026.12.2:** stop lines from nearby signal, stop and give-way nodes; centre turn lanes; lane opacity as a setting; the aim tool and direction wedges; access fields and vertex presets; an opt-in update check; pull requests are no longer merged, good changes are taken over by hand with credit.

The next sync reads the commits after `6099a4565` with skill `upstream-sync`; the log is [docs/upstream/sync/mapache.json](../upstream/sync/mapache.json).
