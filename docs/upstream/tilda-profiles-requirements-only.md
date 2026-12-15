# Draft: TILDA profiles change what is required, not how it is mapped

For: `@tilda-geo/bicycle-infrastructure-tagging` (checked against 0.10.0). A draft for a person to hand on; nothing
was sent.

## The principle

Tobias, 2026-12-15: a profile may only change which attributes are demanded (is the surface required, is the width of
the cycleway part required). It may not change how a thing is mapped: the mapping rules are the same for every profile.
Where a profile changes a mapping rule, that is a bug to fix in the package.

## What 0.10.0 does

### 1. `partWidths: false` changes two mapping rules

The `tilda-geo` profile sets `partWidths: false`. On a segregated foot and cycle path (`pathRole` style `oneLine`,
`segregated=yes`), `isSegregatedWay` then returns false, and the requirement engine:

| | `radnetz-berlin` | `tilda-geo` |
| --- | --- | --- |
| width | `cycleway:width` (+ `source:cycleway:width`) | `width` (+ `source:width`) |
| colour | `cycleway:surface:colour` | `surface:colour` |

Both are mapping rules, decided by the infrastructure (Tobias, 2026-12-15): on a segregated foot and cycle path the
width and the colour of the cycleway go into `cycleway:width` and `cycleway:surface:colour`; on a cycleway or a
crossing they are `width` and `surface:colour`. A mapper who follows the `tilda-geo` checklist tags a red cycleway part
as `surface:colour=red`, which says the whole way is red, and the width of the whole way where the cycleway is meant.

TILDA reads the cycleway keys there: `@tilda-geo/bicycle-infrastructure` 0.10.0 (`processBikelanes`) on
`highway=path, segregated=yes, is_sidepath=yes` gives `footAndCyclewaySegregated_adjoining` with `width` 2 from
`cycleway:width=2` (also when `width=4` is tagged, the part wins) and `surface_color` red from
`cycleway:surface:colour=red`. The tilda-geo processing unnests the `cycleway` prefix the same way
(`bikelanes/transformations.lua`). So asking for the cycleway keys costs TILDA nothing.

### 2. `activeRules` keeps the mapping checks from `tilda-geo`

`activeRules({ profile })` drops every rule with `source: 'radnetz'` unless the profile is `radnetz-berlin`. Each of
the 15 `RADNETZ_RULES` of 0.10.0 says how a thing is tagged, none what a dataset needs:

- widths of the parts: `width_part_sum`, `width_part_whole`, `width_part_unsegregated`;
- direction: `cycleway_oneway_wrong`, `cycleway_oneway_contraflow_missing`, `cycleway_oneway_redundant`,
  `oneway_reverse_way`, `sidepath_line_against_traffic`;
- the kind of way: `sidewalk_shared_path`, `lane_with_path_tags`;
- lanes: `protected_lane_without_marking`, `protected_lane_foot_next_to_it`, `lane_marking_mismatch`,
  `redundant_traffic_mode_parking`, `redundant_lane_tags`.

They are right or wrong whatever dataset the data is for. `source: 'radnetz'` says where a rule came from, not whom it
is for.

## Proposal

1. Drop `partWidths` from the profile: a segregated way asks for `cycleway:width` and `cycleway:surface:colour` in
   every profile. A profile that needs the width of the whole way as well can require `width` in addition; it never
   replaces the part.
2. Run every rule of `RADNETZ_RULES` in every profile, and keep `source` as a note of origin only. A rule that is
   really about one dataset would get its own field (e.g. `profiles: ['radnetz-berlin']`); 0.10.0 has none.
3. `partWidthMode` is already independent of the profile; say so in its comment, so editors show the part width
   fields in every profile (Maid does since 2026-12-15, the Radnetz fork shows them as well).

## How Maid handles it until then

- The TILDA section has a profile switch (cog, `tilda_profile` in the URL, remembered). Default `tilda-geo`.
- Maid hands every profile to the package with `partWidths` on (`withMappingRules`, module-tilda `src/profile.ts`), so
  the checklist asks for `cycleway:width` and `cycleway:surface:colour` on a segregated way in every profile. Drop it
  once point 1 is released.
- The part width fields (`cycleway:width`, `footway:width`) show as sub rows under `width` on segregated foot and cycle
  paths, and on any path where a part width is tagged (module-bike-infrastructure `PART_WIDTH_FIELDS`).
- Maid's Issues list runs the package rules with `radnetz-berlin` in every case (`tildaTagRules`), so point 2 already
  holds in Maid.
