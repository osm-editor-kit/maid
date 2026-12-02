# OSM Simple 3D Editor compared with Maid

[OSM Simple 3D Editor](https://github.com/FelisPimeja/osm-simple3d-editor) ("S3DE" below) is a web editor for OSM buildings in 3D and for indoor floor plans, in one view, by Aleksandr Petrov (FelisPimeja). This note compares it with Maid, mostly with Maid Indoor (`apps/maid-indoor`, module `levels`) and Maid Buildings: what it does well, what Maid could adopt, and where. It is about ideas and UX, not a code review.

Read on 2026-12-02 at S3DE `5b94f2cc0`, pinned in `tools/refs/simple3d/pin.json` (`bun run refs-setup-simple3d` clones it into `.reference/simple3d`, source only). Its changes from here on are tracked in [docs/upstream/sync/simple3d.json](../upstream/sync/simple3d.json). S3DE was not built or run: it loads from the OSM API and OpenFreeMap tiles and cannot be pointed at our mock without changes to its code. Everything comes from its code, README, feature announcements and the [forum thread](https://community.openstreetmap.org/t/introducing-osm-simple-3d-editor-buildings-and-indoor-floor-plans-in-one-view/148767) (235 posts, 2026-10-13 to 2026-11-29), read by two subagents (Sonnet) and spot-checked against the code. Forum posts are cited as (#12).

## What S3DE is

- **A browser editor without a backend**, on GitHub Pages: MapLibre for the map and three.js as a custom layer for the buildings. Plain TypeScript and DOM, no UI framework; about 65,000 lines, of them 22,000 in `src/main.ts`. ISC licence. Russian and English.
- **Very new and very fast**: first commit 2026-10-06, 1,458 commits in eight weeks, nearly all by the author, written with Claude Code (stated in the README, discussed openly in the forum, #49). Most reported bugs were fixed within a day.
- **Two tagging schemes in one view**: [Simple 3D Buildings](https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings) (parts, `type=building` relations, 24 roof shapes, heights and levels) and [Simple Indoor Tagging](https://wiki.openstreetmap.org/wiki/Simple_Indoor_Tagging) (rooms, corridors, walls, doors, stairs, `level`, `repeat_on`, `level:ref`).
- **Three modes**: the map (all buildings in 3D), a building (double-click: one building, its parts, its floors) and a floor (a floor of that building, cut open).
- **SketchUp-style tools**: push/pull, shape with height handles, split, merge, offset, inner rings, rectangle, circle, n-gon, measure, paint; typed numbers and axis locks while drawing.
- **Around it**: street photos (Panoramax, Mapillary), image underlays for floor plans, OpenHistoricalMap with a date slider, trees, walls and fences, building passages, windows, 3D models from 3dmr, shadows, experimental terrain and bridges. A JOSM plugin shares undo and selection with JOSM; userscripts open S3DE from osm.org, OSMCha, F4map and indoor=.
- **Phones are view-only**, apart from entrances, doors and gates, which are placed with a crosshair in the map centre.

![S3DE: a shopping centre on level -1, cut open, with the building parts, levels, validation and properties panels](https://raw.githubusercontent.com/FelisPimeja/osm-simple3d-editor/5b94f2cc0bfe29f6f605cb0c2ee02394b0e3446b/docs/images/indoor-plan.jpg)

*Screenshot from S3DE's README (ISC, © Aleksandr Petrov; map data © OpenStreetMap contributors). It is the relation r6233785 in Moscow, level -1.*

## The core idea: a floor is a cut through the 3D building

Maid Indoor and S3DE start from opposite ends.

- **Maid Indoor is a flat map with a floor picker.** The chosen floor is edited; the floors next to it are dimmed and locked; "3D" tilts the map and extrudes the rooms of each level, 4 m apart (`packages/module-levels`). The building itself has no 3D shape.
- **S3DE is a 3D building that is cut open.** A floor is a horizontal clipping plane just under that floor's ceiling, in the same scene, with the camera still free. Walls and columns get a dark cut face, rooms are filled by their use, the floors below are pale dashed boxes, and the building's shell is only a dashed line at the cut. So walls come only from indoor data: a missing outer wall on the plan is missing in the data (announcement of 2026-11-13).

The forum liked that this makes gaps visible, and the author holds to it: the editor draws what the schemes say and does not guess (#155, #158, #189).

## Side by side

| Area | S3DE | Maid (Indoor, Buildings) |
| --- | --- | --- |
| Map | MapLibre plus a three.js layer for buildings, trees, bridges | MapLibre layers only; `fill-extrusion` for rooms in Indoor's 3D |
| Buildings in 3D | Simple 3D Buildings: parts, relations, 24 roof shapes, colours, materials, passages, windows | None; Buildings edits levels and roof levels as tags |
| Floors | Panel: "Whole building", floors above and below ground, `level:ref` as label, `name` as subtitle, a warning mark, the floor height | Picker on the map from zoom 17: "3D", the floors in view with counts, "none", "All levels" |
| Floor plan | Clipping plane in 3D, free camera, lower floors as dashed boxes | Flat map, other levels dimmed and locked |
| Neighbours | "Surroundings" (Shift+N): neighbour buildings as grey volumes, cut at the same floor; double-click walks into the next building on the same floor | All features of the level in view, from every building |
| Indoor without a building | Grouped into complexes by connection, dashed outline and a plan badge on the map | Drawn like any other feature on its level |
| Room colours | By use (corridors, shops, food, offices, toilets, private), with a legend; a POI inside an untagged room decides | iD's indoor style |
| Stairs | A line `highway=steps` and a polygon as a pair, edited together, drawn as steps | Section "from → to", swap direction, rules for missing and unreached levels |
| Drawing rooms | Rectangle, circle, polygon, walls as lines or thick polygons, wall buffer, tracing along outlines, offset | "Draw a room" sharing walls with the building, rectangle, cut, divide, merge |
| Doors | "+ Door" on a selected wall, with a preview of the opening; doors and facade entrances stay in sync | Points on the level |
| Heights | Handles for roof and wall height; the tags that will change shown while dragging | Fields |
| Underlays | Own images (plans, facades) aligned by two points, scaled by a known length, kept in the browser | Data layers (GeoJSON, GPX, PMTiles); no image underlay |
| Checks | About 130 messages, many with a one-click fix, "fix all unambiguous" in one step | 22 rules with fixes, plus level rules |
| Phones | View only, crosshair for entrances, doors and gates | Full editing in a phone layout |
| Upload | Rebase per tag, conflict only on the same tags or node position; autosave per tab | Server message on a conflict; edits kept in the journal |
| Settings | Synced to the OSM profile (`simple3d:*` preferences) | Browser; task progress in preferences (ADR 0013) |
| Links | `?edit=r6233785&level=-1`, `#zoom/lat/lon/bearing/pitch` | `level=` and the map in the URL |
| Data | OSM API `/map.json` in z14 tiles, cached in IndexedDB for 24 h; OpenFreeMap buildings as drafts until then | By view from the editor's API; the mock in automation |

## Ideas for Maid, ranked

Ranked by what they bring to Maid Indoor against their size. "Where" names the Maid package or app it would go in.

1. **Lower floors as dashed outlines, the shell as a dashed line.** On a floor, draw the floor below as its `indoor=level` outline (or the union of its rooms) with a dashed line, and the building outline as a thin dashed line, instead of dimming everything. The current floor reads better, and a wall missing from the data shows as a gap. *Where:* the level dimming in `packages/renderer` and `packages/module-levels`. *Small.*
2. **A floor panel instead of a bare list.** One row per floor with `level:ref` as the label ("Floor B1") and `name` under it, a mark for floors with problems, floors above and below ground in two groups, and "Whole building" on top. Settings for counting floors from 0 or 1. It also helps the open item "levels above 3 make the picker long". *Where:* `LevelPicker.tsx` in `packages/module-levels`, the labels from `packages/levels`. *Small to medium.*
3. **Rooms coloured by use, with a legend.** Corridors, shops, food, offices, toilets, private and technical rooms each get a fill; a shop or toilet node inside an untagged room gives the room its colour. A plan becomes readable at a glance, and untagged rooms stand out. *Where:* a lens "Indoor: rooms by use" in Maid Indoor (`packages/module-lenses` format), no code in the renderer. *Small.*
4. **Neighbouring buildings and "walk into the next building".** On a floor, the buildings around keep their own floor at the same height, paler. For stations and airports, where several buildings connect (Frankfurt T3, #87, #176), the mapper follows a corridor across. Maid already shows every feature of the level in view; what is missing is a clear "this building" against "the others", for example the selected building in full colour and the rest pale. *Where:* `packages/module-levels`, with the building as the focus. *Medium.*
5. **Indoor without a building.** Metro entrances, underpasses and platforms have indoor data and no building. S3DE groups them by how they connect (shared walls, doors, stairs between levels) and gives them a dashed outline and a badge. In Maid they are on the map anyway; the badge "floor plan here" at low zoom is the idea, and it works for buildings too: Maid's picker appears only from zoom 17, a badge shows where indoor data exists before that. *Where:* a layer of `packages/module-levels`. *Medium.*
6. **"+ Door" on a selected wall, with a preview.** Select a wall or room side, press "+ Door", and the door is placed on that wall with its width shown before the click; on touch, a crosshair in the map centre snaps to the wall and "Done" places it. The same for entrances on the building outline and gates on barriers. *Where:* `packages/module-shapes` (a tool next to `drawRoom`), the touch part in `packages/shell`. *Medium.*
7. **Stairs as a pair.** A flight is mapped as a line `highway=steps` and an area `stairs=yes` on the same levels. S3DE matches them by shape and level and moves, resizes and deletes them together. S3DE's design note `docs/indoor-stairs.md` sums up the community debate and is worth reading before Maid touches stairs. *Where:* the connector helpers in `packages/module-levels` (`level-section.ts`), a rule in `packages/validation`. *Medium.*
8. **Floor openings and double-height rooms, drawn as such.** `level=0;1` on a room means one tall room (floor only at the lowest level); an inner ring in the `indoor=level` outline means "no floor here", which is how S3DE maps atriums (#111, #114). Maid's 3D view could leave those floors out instead of stacking slabs. The tagging is still argued about (#104 to #117), so Maid should draw what is there and not write new tags. *Where:* `extrusion.ts` in `packages/module-levels`. *Small.*
9. **Image underlays for floor plans.** Drop a picture of an evacuation plan, align it by two point pairs, scale it by a known length; it stays in the browser and is never uploaded. The forum warned that most plans are copyrighted (#145, #231, #233), so the feature needs a clear note on what may be traced. *Where:* `packages/module-data-layers` (a new kind of layer). *Medium.* Needs Tobias's decision because of the copyright question.
10. **Show the tags a handle changes while dragging.** S3DE shows `roof:height: 3 → 4.5` next to the handle. Maid's resize and extrude handles change geometry only today, but the level section's "Swap the direction" and any future height handle could say the same. *Where:* `packages/module-shapes`, `packages/renderer` (a label next to the cursor). *Small.*
11. **Inherited values as grey hints in fields.** A part without `roof:colour` shows the building's value in grey; Tab takes it. The same works for rooms that inherit `level` from the level outline, or doors that inherit from the wall. *Where:* the fields in `packages/ui`. *Small to medium.*
12. **A floor link that opens one building.** `?edit=r6233785&level=-1` opens the relation, flies there and selects the floor. Maid has `level=`; together with the existing selection link this already works, and a "Copy a link to this floor" in the panel would make it visible. *Where:* `packages/module-levels/src/url.ts`. *Small.*
13. **Fix all unambiguous problems in one step.** S3DE's check panel has a button that applies every fix that needs no choice, as one undo step. *Where:* `packages/validation` and its panel. *Small to medium.*
14. **Simple 3D Buildings in Maid Buildings.** Parts and roof shapes in 3D is S3DE's main feature and the one the forum loved most (#2, #38, #82). In Maid it would be a 3D view of the selected building, in the way the research already describes for OSM2World ([3d-osm2world.md](indoor/3d-osm2world.md), option b), or MapLibre `fill-extrusion` for flat roofs only. Roof shapes need a roof builder (S3DE uses a straight skeleton). *Where:* a new module for Maid Buildings, next to the OSM2World prototype. *Large;* only if Maid Buildings is meant to map 3D buildings, not only to count levels and dwellings.

Smaller details worth copying: the floor-height field on the level (`height` on `indoor=level`, read only between 2 and 10 m); `editor:mode` (desktop, tablet, mobile) on the changeset, which shows how much mapping happens on phones; the changeset `source` filled only from photo services whose photos were actually opened; settings stored as OSM preferences so they follow the mapper; a helper that suggests the next entrance `ref` and the `addr:flats` range from the neighbours (#222).

## What Maid does not copy

- **Writing estimates as data.** S3DE first wrote `height` when a roof shape changed; mappers objected and the author reverted it (#88, #107, #110). Generated windows are drawn but never written. Maid should do the same: show defaults, write only what the mapper enters.
- **Guessing structure.** The author declined to split volumes into parts automatically ("many valid splits exist", #189) and to draw the outline when parts exist. Both are good reasons for Maid to stay out of geometry guessing too.
- **A view-only phone.** Maid edits on phones; S3DE's crosshair for placing points (idea 6) is the part to take, not the limit.
- **One large file.** `src/main.ts` has 22,000 lines and every floor change rebuilds the whole floor (0.75 s for 1,500 objects, `PLAN.md`). Maid's modules and the MapLibre layers keep that cost apart.
- **Its own tags.** `wall=counter` and the reading of building passages from highway tags are the author's own, stated as such (#101, #188). Maid follows the wiki and iD's presets.
- **The error report token in the bundle.** On a rejected upload S3DE opens a GitHub issue with a token shipped in its JavaScript. Maid sends nothing on its own (core rule 1, and the no-public-communication rule).

## Where Maid is ahead

- **Levels as data**: one parser for `level`, `repeat_on`, `min_level`/`max_level` with tests on every value of the fixtures (`packages/levels`). S3DE does not read `min_level`, `max_level` or `non_existent_levels` yet (its `PLAN.md`).
- **Editing on a level**: other levels are locked, new features get the level, the "Set level" menu suggests a level with reasons. S3DE has no equivalent of the suggestions.
- **Phones and tablets** can edit, not only view.
- **Focused editors from one config**, with lenses as files: an indoor style is a file, not code.
- **The rest of OSM**: Maid edits everything iD edits. The forum said that for anything but buildings mappers still go to JOSM or iD (#84).
- **Clear states**: tests and agents never touch OSM servers; S3DE has unit tests but no fixtures or mock API.

## What the forum said

- **Praise** went to editing directly in 3D (shape, push/pull, split, merge), the rare roof shapes, the floor plans with neighbours ("Being able to see the connected building makes it much easier", #178), the street photos, and the speed of fixes. westnordost called it "probably the most advanced indoor & 3D buildings editor for OpenStreetMap" (#82). Several mappers missed Streets GL, which stopped updating, and saw S3DE as its successor (#38).
- **Asked for and built**: opacity and wireframe, free tags with iD's presets, surroundings, building passages, the overlap check (asked in #192, built in #194), and many bug fixes.
- **Asked for and not built**: fractional `building:levels` (the wiki says whole numbers), drawing the outline when parts exist, rendering rare roof shapes before the community agrees on them, a separate viewer or library ("focus on the editor": no server to run, #64), touch geometry editing, shortcuts as in iD (Q square, R rotate; agreed, not done, #168, #189), turning single checks off (planned, #64).
- **Debates**: how to map voids and atriums indoors (a separate thread was opened, #117); a common specification of roof shapes for all renderers (karlos started a thread, #133); whether a building on a slope stands on its lowest point (the wiki) or its highest (S3DE then; the author agreed to change it, #216 to #221).
- **Concerns**: code written by an AI (#34, #36); estimated values written as data (#88, #107); copyright of floor plans used for tracing (#145, #231, #233); a JOSM plugin that did not start on Windows (#177).

## Its history

S3DE grew in about weekly releases, each announced in the forum:

- **October**: the 3D view and validation (10-15), the JOSM plugin (10-18), OpenHistoricalMap and new roof shapes (10-19), street photos (10-20), the shape tool with height handles (10-21), courtyards with split and merge (10-22), image underlays (10-25), indoor editing: walls, rooms, doors (10-31).
- **November**: any tag with iD's presets, `repeat_on`, double-height rooms (11-01); offset, floor openings, stairs and escalators (11-08); surroundings, plans that show only indoor data, indoor without a building, lower floors as dashed boxes (11-13); building passages and windows (11-16); overlap checks (11-18); 3D models from 3dmr, walls and fences (11-19); window shapes, trees, terrain (11-21); "+ Entrance" and the crosshair on touch (11-25); the editor layer index for imagery (11-27); shadows (11-29).
- **Last days before the pin** (11-29 to 12-02): mostly speed (floor plans built in idle time, tiles shown in blocks) and shadows; "+ Door" on a selected wall with a preview of the opening, and Move and Delete cards for doors and entrances on touch (12-01).
- **Planned** (`PLAN.md`, in Russian): reading `min_level`/`max_level`, a floor elevation for the ground floor, PDF underlays with three-point georeferencing, rebuilding only the changed part of a floor, a key for indoor complexes that does not change.

## Sources

- Code at `5b94f2cc0`: `README.md`, `PLAN.md`, `docs/announce-*/`, `docs/indoor-stairs.md`, `docs/tagging-schemes.md`, `src/render/buildings-layer.ts` (the clipping plane), `src/edit/validate.ts`, `src/edit/stairs-pair.ts`, `src/osm/indoor-categories.ts`, `src/view/indoor-badges.ts`, `src/main.ts` (floors panel, phone layout).
- The forum thread, all 235 posts, read once with Tobias's permission (read-only).
- Maid: [module-levels](../../packages/module-levels/README.md), [levels](../../packages/levels/README.md), [module-shapes](../../packages/module-shapes/README.md), [module-buildings](../../packages/module-buildings/README.md), [indoor research](indoor/README.md).
- Unchecked: S3DE was not run; claims about `main.ts` rest on searches and its help text, not a full read.
