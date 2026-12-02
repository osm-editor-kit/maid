# Expected vertices: the schema's `related.expectedVertices` (2026-12-02)

Asked for by Tobias: look at the closed id-tagging-schema pull requests about `expectedVertices` and Mapache issue 14,
and build what fits into Maid. Decision: [ADR 0018](../adr/0018-expected-vertices-in-the-type-picker.md).

## What the property is

A line or area preset may list, under `related.expectedVertices`, the ids of the vertex presets that mappers usually
put on its nodes, most used first (SCHEMA.md, section `related` / `expectedVertices`). `{other/preset}` takes that
preset's list in its place. The schema calls it experimental and says plainly that the list is **not exhaustive**: a
vertex that is not listed is not wrong (a statue on a river). For a vertex on several ways, SCHEMA.md suggests grouping
by how many parent ways list a preset, then by place. It also suggests letting heavy recent use lift a preset above
the list.

## The pull requests (all by Mateusz Konieczny unless noted, read 2026-12-02)

| PR | Merged | What |
| --- | --- | --- |
| [#2454](https://github.com/openstreetmap/id-tagging-schema/pull/2454) | 2026-09-30 | Introduces the property (`related.expectedVertices`), SCHEMA.md and MIGRATION_GUIDE text; lists for `power=line`, `power=minor_line` and the house presets (`entrance`). Background: iD issue 9489 / schema-builder 96; the list sits on the way, not the node, because only the way can order its vertices. Tobias was pinged for feedback. |
| [#3084](https://github.com/openstreetmap/id-tagging-schema/pull/3084) | 2026-10-20 | Aerialways (pylons, stations); rope tow, magic carpet, zip line left out on purpose. |
| [#3085](https://github.com/openstreetmap/id-tagging-schema/pull/3085) | 2026-10-20 | `piste:takeoff=yes` on `man_made=ski_jump`. |
| [#3086](https://github.com/openstreetmap/id-tagging-schema/pull/3086) | 2026-10-20 | `route=ferry`: the ferry stop position. |
| [#3089](https://github.com/openstreetmap/id-tagging-schema/pull/3089) | 2026-10-20 | Rivers and streams: weir, waterfall, lock gate, dam, spring, ford; kept conservative. |
| [#3143](https://github.com/openstreetmap/id-tagging-schema/pull/3143) | 2026-10-27 | SCHEMA.md wording only. |
| [#3269](https://github.com/openstreetmap/id-tagging-schema/pull/3269) | 2026-11-17 | `golf=hole` and `disc_golf=hole`: tee and pin positions. |
| [#3270](https://github.com/openstreetmap/id-tagging-schema/pull/3270) | 2026-11-17 | Bus guideway (stop position, bus trap), gantry (surveillance), cliff, ski jump, ferry. |
| [#3279](https://github.com/openstreetmap/id-tagging-schema/pull/3279) (KAILASH N) | 2026-11-18 | Canal lock: lock gate; intermittent stream inherits `{waterway/stream}` (the first reference in the data). |
| [#3284](https://github.com/openstreetmap/id-tagging-schema/pull/3284) | 2026-12-01 | Runway and taxiway: holding and parking positions. |
| [#3286](https://github.com/openstreetmap/id-tagging-schema/pull/3286) | 2026-12-01 | Railways: crossings, switches, buffer stops, signals; monorail, disused and tram left out; PTv2 stop positions left for relations. |
| [#3287](https://github.com/openstreetmap/id-tagging-schema/pull/3287) | 2026-12-01 | Build warning when a listed preset is `searchable: false` ("will never be listed in search results"). |
| [#3292](https://github.com/openstreetmap/id-tagging-schema/pull/3292) | 2026-12-01 | Barriers on fences, walls, hedges, city walls (gates, stiles, cattle grids, `historic=city_gate`). |
| [#2828](https://github.com/openstreetmap/id-tagging-schema/pull/2828) | closed, not merged | Build messages; turned up by the search only, not about the property. |

The author also keeps a list of suspicious parent/vertex pairs in OSM data ("bad parents", linked from the PRs) and
asks for help with it. That is data cleaning in OSM, not a rule for an editor, since the lists are not exhaustive.

## In the data Maid uses

`@openstreetmap/id-tagging-schema` **7.3.0** (`packages/presets`) already has the property, but only from #2454: 11
presets (`power/line`, `power/minor_line`, nine house presets with `entrance`). Everything from #3084 on is merged but
not released; it arrives with the next schema release and needs no code change in Maid. The 7.3.0 dist keeps the
`{preset}` reference form, so Maid resolves it itself (as it does for `fields`).

## iD and Rapid

Neither uses it. No `expectedVertices` in `.reference/id` (commit 0194f3926, schema `^7.0.0`) or `.reference/rapid`.
iD's picker on a vertex lists recents and the vertex defaults only.

## Mapache, issue 14

[oxcar/mapache#14](https://github.com/oxcar/mapache/issues/14), opened by the same schema author, asks for three things
when changing the type of a vertex: (1) list relevant presets from the parent ways instead of the generic suggestions,
(2) show them without searching, (3) boost them in the search ("typing t should give power=tower first"). The owner
closed it on 2026-12-02: "Change type" on a vertex now shows the expected vertices of its ways first, also when
searching, on schema 7.3.0 (not yet in the pinned `.reference/mapache`). This is idea 10 of
[mapache-comparison.md](mapache-comparison.md).

## Where it fits in Maid

| Place | Fit | Why |
| --- | --- | --- |
| Type picker of a vertex | **Built** | Exactly what the property is for. Empty search: a group "Expected here" after the recents; search: expected presets first. |
| Presets package | **Built** | `Preset.expectedVertices` (references resolved), `expectedOf`, `boostExpected`, `browseOf(..., parents)`. |
| Engine | **Built** | `EntityInfo.parentPresets` for a vertex (`packages/renderer/src/entity-info.ts`). |
| Validation | No | Not exhaustive by the schema's own words; a rule "unexpected vertex" would flag valid data. A soft hint is possible later, if the lists prove dense. |
| Map drawing of vertices | No | Nothing to draw; the property says what a node may become, not what it is. |
| Task lists | No | A task file names features and tags; nothing to derive. |
| Point picker / new nodes on a line | Later | A node added to a power line (double click) could open the picker with the tower ready. Today the picker opens on demand, where the group already shows. |
| The editor of a topic (e.g. Maid Golf) | Free | The golf and power presets come from the same data, so a golf hole's tees show once the schema release has them. |
| Recents above the list (SCHEMA.md idea) | Partly | Maid keeps its order (favourites, recents, then expected); a recent preset that is also expected is shown once, under recents. |
