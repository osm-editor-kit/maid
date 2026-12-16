# Traffic sign zones module (`@osm-editor-kit/maid-module-traffic-sign-zones`)

The zones of German traffic signs (Verkehrszeichen-Zonen) in Maid Zones (`apps/maid-zones`): every road coloured by its
role in the zone rules, so the streets that miss a zone tag stand out, and a section on a selected road that says what to
add. The rules are those of the traffic sign zone map of TILDA on osm-verkehrswende.org (tilda-geo PR 442,
`processing/topics/trafficSigns/helper/zone_signals.lua` and `processing/topics/trafficSignZones/trafficSignZones.sql`),
run on the loaded data (as of tilda-geo commit `ada8cf1eb`, 2026-12-05). The roles make no network request; the
optional areas (`areas`) come from TILDA's public vector tiles, never under automation.

## What a person sees / can do

- The map style "Traffic sign zones" (Maid Zones' standard): everything but roads and buildings dimmed, each road of a
  zone in the colour of its role, over a white casing. The colours are those of the map on osm-verkehrswende.org.

  | Role | Colour | When |
  | --- | --- | --- |
  | Tempo zone | `#60A5FA` | `DE:zone30\|20\|10` in `maxspeed:type` or `source:maxspeed` (every spelling, also `DE:zone:30`), `zone:maxspeed=DE:30\|20\|10` or sign 274.1 |
  | Bicycle zone | `#16A34A` | `DE:bicycle_zone` in `source:maxspeed` or `maxspeed:type`, or sign 244.3 |
  | Living street | `#FEE13A` | `highway=living_street` or sign 325.1 |
  | Pedestrian zone | `#8B5CF6` | `highway=pedestrian` or sign 242.1 |
  | Parking zone | `#6B7280` | `zone:parking=*` or sign 290.1, 314.1, and no other zone |
  | Gap | `#F97316` | a residential-type street in no zone whose both ends touch the same zone |
  | Candidate | `#1D4ED8` dashed | speed 30, 20 or 10 from `maxspeed` only, no whole block, within 50 m of a zone of that speed (80 m between the streets) |
  | Assumed | `#60A5FA` dashed | speed 30, 20 or 10 from `maxspeed` only (residential, living street, unclassified, public service), connected streets that make up at least 90 % of the border of one block |
  | Not part of the zone | `#475569` dashed (Maid's) | a would-be gap with `maxspeed:type=sign`, `source:maxspeed=sign` or another `maxspeed` |

  A street with speed 30, 20 or 10 from `maxspeed` only, with no whole block and no zone nearby, has no role: a street
  with a speed limit. Its section says so and offers the zone and its own sign.
- Blocks (`blocks.ts`): the faces of the loaded road network, dead ends dropped, below 250,000 m², as TILDA's
  `ST_Polygonize`. Parts of an assumed zone are joined through shared nodes; TILDA also joins parts whose 15 m bands
  touch.
- Areas (`areas.ts`, option `areas`, Maid Zones passes `TILDA_ZONE_AREAS`): the zones, gaps and candidates of TILDA's
  vector tiles under the OSM data from zoom 9, styled as on osm-verkehrswende.org. Made nightly for all of Germany, so they
  can lag behind an edit; the lines show the loaded data. Mapbox Vector Tiles; an address that ends in `.mlt` is read as
  MapLibre Tiles.

- Roads are cut into segments where two roads meet (as TILDA's segments), so only the part of a long street between the
  zone streets is a gap.
- The section "Traffic sign zones" above the fields of a road: its role, one question at most, and a card per answer: a
  heading with "Apply", the tags it changes below, each one undo step (Tobias, 2026-12-16). The rule: `maxspeed:type` says
  what holds on the road, whatever keys the neighbours use; `zone:maxspeed` only comes with an exception inside a speed
  zone; no card replaces `maxspeed:type=sign` or `DE:bicycle_road`, and a road with all of it gets none.

  | The road | Cards |
  | --- | --- |
  | Gap | "Part of the zone" (`maxspeed`, `maxspeed:type=DE:zone30`); "Its own sign in the zone" (`maxspeed:type=sign`, `zone:maxspeed=DE:30`, the speed to pick) |
  | Candidate, assumed, only a speed limit | the zone (`maxspeed:type=DE:zone30`); its own sign (`maxspeed:type=sign`) |
  | Another `maxspeed` than the zone, no sign | the same two as a gap, with `maxspeed` as it is for the sign |
  | A sign or a bicycle road in the zone, without the zone | "Add the zone around it" (`zone:maxspeed`, and the kind of limit if it is missing) |
  | `zone:maxspeed` or sign 274.1 without a kind of limit | "The zone holds on this street" (`maxspeed:type`). Only here, not on the map. A kind of limit in `source:maxspeed` is enough |
  | A zone tag without `maxspeed` | "Add the speed of the zone" |

  The speeds to pick are 10, 20 and 30 without the zone's own: a sign with the zone's speed is no exception, so it gets
  no `zone:maxspeed` either. Other speeds go into the speed limit field.
- Filters (`zoneFilters`, the app's): the streets of zones (residential, living street, pedestrian, unclassified, road,
  public service roads) and traffic signs editable; main roads, other service roads, buildings, water and rail
  read-only; the rest hidden.
- `maxspeed:type` and `source:maxspeed` count the same and can both be set: OSM has no standard for which to use
  (Tobias, 2026-12-15). `source:maxspeed=DE:zone` without a number takes the speed from `maxspeed`. TILDA reads them
  the same way since 2026-12-16 (`c2bd2a465`), and some rare spellings more: `maxspeed=DE:zone30`, `maxspeed:type=DE:30`,
  `zone30` without a country, `DE:sign`. The cards always write
  `maxspeed:type`; a bicycle zone gets `maxspeed=30` and `maxspeed:type=DE:bicycle_zone`, as a bicycle road does (Tobias,
  2026-12-16). A contradicting kind of limit in
  `source:maxspeed` goes, a free-text source stays ([counts](../../docs/research/maxspeed-tagging-wiki.md)).
- Public service roads (`highway=service` without `service=driveway|parking_aisle|drive-through` and without private
  access) belong to the zone (Tobias, 2026-12-05): they are part of the road network, can be gaps and assumed zones.
  TILDA leaves service roads out, so here Maid differs from the map on osm-verkehrswende.org.

## Using it in an editor's config

```ts
import { lensChoice, lenses } from '@osm-editor-kit/maid-module-lenses'
import { trafficSignZones, zoneFilters, zonesLens, ZONES_LENS_ID } from '@osm-editor-kit/maid-module-traffic-sign-zones'

lenses({ lenses: [zonesLens], editorDefault: ZONES_LENS_ID }),
trafficSignZones({ lenses: lensChoice }),
// and `filters: zoneFilters` in the editor's config
```

In an editor with another main topic (Maid Bicycle) the zones are one more map style: no `editorDefault`, and
`sectionWithLens: true` shows the section of a road only while that style is on. The zones are computed only then, about
10 ms per change on the dense scene (1,307 roads, M-series Mac, 2026-12-15).

Which apps call it: [docs/features.md](../../docs/features.md).

## Parts

| File | What it does |
| --- | --- |
| `src/signals.ts` | The zones of one way from its tags (port of `zone_signals.lua`, `zone_signs.lua`). Pure |
| `src/network.ts` | Segments, the role of each; `analysisOf` caches per graph version |
| `src/hints.ts` | The question about a road, its answers and their tags, the exceptions. Pure |
| `src/roles.ts`, `src/layers.ts`, `src/features.ts` | Colours, MapLibre layers as data, the GeoJSON of the segments |
| `src/ZonesOnMap.tsx`, `src/shown.ts` | The map content, drawn while the lens is on |
| `src/lens.ts` | The lens and its legend |
| `src/ZonesSection.tsx` | The inspector section |
| `src/filters.ts` | The app's filters |

## Tests

`bun test packages/module-traffic-sign-zones`: the rules per way, gaps, candidates, outside, segments and the
hints. The made-up scene `zones` (`bun run fixtures-zones`, `tools/fixtures/zones.ts`) has one row per case; the script
fails when a case does not get its role.

## Open

- TILDA's candidate rule asks for "within 50 m of a zone area" and an assumed zone for a whole block; here a candidate
  touches a zone street, and every other assumed street is "assumed".
