# Draft: speed limits in the TILDA schema packages

For: the TILDA schema repository (`tilda-schemas`, packages `@tilda-geo/*`). Maid does not change that repository; a person takes this draft over.

## Why

Maid now has a speed limit field (`packages/module-maxspeed`) on a pure package (`packages/maxspeed`). TILDA processes the same keys in Lua (`tilda-geo/processing/topics/roads_bikelanes/maxspeed/`). Today the two read `:conditional` values separately: TILDA's Lua readers and Maid's TypeScript. A third reader would come with a TILDA web inspector or another editor. One package in the schema repository would give all TypeScript users the same reading, and its tests could carry TILDA's examples (the README of the Lua code lists them with counts).

## What could move

`packages/maxspeed` has no dependency on Maid or React. Proposed package: `@tilda-geo/maxspeed` (or a `maxspeed` entry in `@tilda-geo/bicycle-infrastructure-tagging`).

- `readMaxspeed` / `writeMaxspeed`: the six speed keys TILDA reads, `maxspeed:type`, `source:maxspeed`, `maxspeed:reason`.
- `normalizeSpeed`, `normalizeConditional`: the spellings TILDA's `parse_condition_times.lua` also accepts.
- `findings` / `cleanup`: key order, same value in both directions, country values in `maxspeed`.
- `scheduleOf`: the week per direction.

## What TILDA has that Maid does not (yet)

- The two-speed summary (`maxspeed`, `maxspeed_conditional`, category `night`, `night_and_weekend`, `weekend`, `day`, `direction`, `weather`, `vehicle`, `other`, `invalid`) with its day window 07:00–19:00 and the short-day rule. A TypeScript port next to `scheduleOf` would let the editor show "TILDA reads this as: 30, at night and weekends 50", the way the inspector does.
- Derived speeds from the road type (`maxspeed_from_type.lua`, `maxspeed_inferred.lua`).

## Open questions for a person

1. Decided (Tobias, 2026-12-08): read `maxspeed:type` and a kind-of-limit value in `source:maxspeed`, write `maxspeed:type`. The two keys spell values differently (`DE:zone30` and `DE:zone:30`); `normalizeType` maps them ([research note](../research/maxspeed-tagging-wiki.md), section 4, with taginfo counts). TILDA's Lua should read both the same way.
2. `maxspeed:reason` values: free text; taginfo Germany shows Lärmschutz, Brückenschäden, Straßenschäden, Luftreinhaltung, Seniorenheim/Altenheim, Kinder, Schule, Kindergarten (section 6). Maid offers these as buttons. Should TILDA read them, and should the list be fixed?
3. `SH off` (not in school holidays) for school zones: whether it is right for German Schulferien is not documented.
4. Photo of the sign (Tobias, 2026-12-09): Maid saves the Mapillary photo of a speed limit sign in
   `source:traffic_sign:mapillary` (`source:traffic_sign:forward|backward:mapillary` per direction), the keys TILDA
   already reads for cycle lanes (`mapillary_traffic_sign` in `extract_bikelanes.lua`). TILDA's roads do not read them
   yet; the maxspeed of a road could show the photo as its evidence.
