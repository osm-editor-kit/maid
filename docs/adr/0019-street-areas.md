# 0019: Street areas (`area:highway`): drawn as areas, a filter of their own

Date: 2026-12-02. Asked for by Tobias, who maps street space in Berlin (example: way 1214577042, `area:highway=primary`,
`junction=yes`, a junction area of 123 nodes).

## Context

`area:highway` is an area key in iD (`areaKeys`), so a closed way with it is an area in iD and Maid. But iD's
stylesheet has no rule for it (the key is not one of its primary keys, so the area gets no `tag-` class): it is drawn
with the plain white fill of an untagged area and is lost on aerial imagery. The bicycle style dimmed it to a quarter
like everything that is not a road or building. iD's feature filter has no category for it either; it lands in
`others` (Other Features).

## Decision

- **Look, Maid standard** (`packages/style/src/street-areas.ts`, used by `areaFeature` in the renderer): like a
  building, a thin outline and a light fill (alpha 0.2), in one neutral grey for every kind of street space.
- **Look, bicycle style** (`module-bike-infrastructure`, `streetAreaRule` of the lens): the same in a slightly darker
  grey, so they never compete with the bicycle colours. The bicycle lines are map content above all OSM lines and
  areas, so they stay on top. The legend has a row for them.
- **No colours, no patterns.** A first version tinted each kind (carriageway grey, cycleway blue, footway pink, other
  green-grey). Tobias rejected it on the same day: no colours for these areas, at most patterns, and patterns make the
  map too restless with all the street lines on top. So one grey it is; which kind an area is shows in its tags.
- **Filter** (`streetAreas`, id `area_highway`, label "Street Areas", `packages/filters/src/default.ts`): a category
  for any `area:highway` value, editable at the start, listed after the roads and paths.
- **Order.** Maid's defaults are categories, not rules (ADR 0009 #6): an object is in every category that matches and
  the most permissive state wins; the list order changes nothing. `area:highway` is not `highway`, so "Traffic Roads"
  never takes these areas, and they leave `others`. An object tagged with both `highway=*` and `area:highway=*` (rare,
  usually a mistake) is in both categories; with "Street Areas" hidden it stays as long as its road category is shown.

## Consequences

- The filter label is English like all of Maid's filter labels (iD's names, not yet translated); the legend row of the
  bicycle style is translated in the module's four languages.
- The panel line "The first filter that matches decides" is true for an editor's own rules only; for the default
  categories it is the most permissive state. Not changed here.
- Checked by `bun test packages/style packages/filters packages/module-bike-infrastructure` and on the made-up scene
  `bicycle` (`bun run fixtures-bicycle`), which now has road C with a carriageway, a junction square, cycle lane and
  footway areas and a traffic island at its far right.
