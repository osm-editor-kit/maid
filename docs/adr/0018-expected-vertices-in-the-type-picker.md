# 0018: The type picker of a vertex lists what its ways expect there

Date: 2026-12-02. Asked for by Tobias (look at `expectedVertices` and Mapache issue 14, build what is clear). Findings:
[docs/research/expected-vertices.md](../research/expected-vertices.md).

## Context

id-tagging-schema 7.x added `related.expectedVertices` to line and area presets: the vertex presets usually found on
their nodes, most used first. 7.3.0, which Maid bundles, has it on power lines and houses; the next release adds
waterways, railways, barriers, aeroways, aerialways, golf holes and more. iD and Rapid do not use it; Mapache does since
its issue 14 (2026-12-02). The schema calls the list experimental and not exhaustive.

## Decision

- **Data.** `Preset.expectedVertices` holds the list with `{preset}` references resolved and unknown ids dropped
  (`packages/presets/src/presets.ts`). No change to the data or to `bun run style-generate`.
- **Order** (`expectedOf`, `packages/presets/src/browse.ts`): grouped by how many parent ways list a preset, then the best
  place in a list, then the order of the ways, as SCHEMA.md suggests. Only presets that are searchable, offered for
  `vertex`, and valid at the place. A way that passes the node twice counts once.
- **Empty search.** After favourites and recents, a group "Expected here" (DE "Typisch an dieser Stelle") lists up to 8
  of them, each once (a recent one stays under recents); the defaults below leave them out. On a vertex without a type,
  the first suggestion is the active row, so Enter takes it.
- **Search.** On a vertex with expected presets, the search asks for 400 results, lifts the expected ones to the top in
  the search's order and cuts to iD's 50, the fallback last (`boostExpected`).
- **No validation rule**, no drawing: a vertex that is not listed is not wrong.

## Consequences

- New schema releases improve the picker without code changes; the next `bun update` of the schema is worth a look at
  the picker on a railway and a fence.
- `EntityInfo` of a vertex carries the presets of its ways (`parentPresets`), computed per call; cheap (a few ways).
- Checked by `bun test packages/presets packages/ui` and `bun run check-expected-vertices` (house corner → Entrance / Exit).
