# OSM defaults in Maid's inspector fields

Date: 2026-12-08.

When a tag is absent, Maid's inspector can show a value next to the empty field. For `oneway`, iD's text was "Assumed to be No" (de "Vermutlich Nein"). The oneway change (`packages/ui/src/inspector/logic.ts`, `DEFAULT_WHEN_UNSET`, shown as "No (default)" / "Nein (Standard)") comes with tests in `logic.test.ts`. `oneway=no` is the documented wiki default, not a guess. This note asks which other fields have a clear default (globally or for Germany) that Maid could show the same way, and which are guesses that must not be shown as defaults.

Rules for this research: no network requests. Everything is from local files: the installed id-tagging-schema 7.3.0, the pinned iD and Rapid clones in `.reference/` (`bun run refs-setup`), and Maid's code. Any statement about what the OSM wiki says is marked "(wiki, unverified)". The speed limit packages being built on another branch were not read.

Legend for "Kind": documented default (wiki, unverified unless noted); implied by other tag (the value follows from another tag of the feature); guess (iD or Maid assumes it, no documented default); flag (the tag is only ever yes, so absence means no; no default value needed); no default.

## Decisions (Tobias, 2026-12-09)

- **Access**: the placeholder of an access row says where its value comes from: "Allowed (default)" for a rule of the way or barrier type, "Private (from access)" for a value taken from another tag. The rules are data in `packages/ui/src/inspector/fields/access-implied.json` under `regions.global`; a country gets its own entry (`regions.DE`) with only what differs there, which wins over global (`impliedAccessOf(tags, key, region)`). The inspector does not pass a region yet.
- **oneway:bicycle**: on a one-way road (`oneway=yes` or `-1`) an untagged `oneway:bicycle` shows "Yes (default)": a bicycle follows the road's oneway, and the mapper says yes or no on purpose. The field is only on road presets (18 in id-tagging-schema 7.3.0), so this is the centerline case.
- **maxspeed**: a bicycle road or living street should not need a `maxspeed` tag in OSM, as the type sets the rule; data consumers derive the value. The speed field should show it as "30 (default)". `DE:urban` and `DE:rural` should be shown as a mapping suggestion instead (the value is the legal default, but a sign can change it). Not done here: the speed field is being rebuilt on another branch. The counts below are the data for it.
- **Placeholder "Default" on bridge, tunnel, …**: open. In Maid Bicycle the structure is a row of buttons; on a bridge road (Lohmühlenbrücke, `dense`) no "Default" placeholder shows. To be discussed with screenshots when it shows up somewhere.

## German maxspeed by type, counted (2026-12-09)

From the local Germany extract (Geofabrik, 2026-10-27), ways with `highway=*` only, `osmium tags-filter` and a count of `maxspeed` per type tag. Not OSM infrastructure (core rule 1): a bulk extract on disk. Shares of the most frequent values:

| Type tag | Ways | maxspeed |
|---|---|---|
| `source:maxspeed=DE:urban` | 238,032 | 50: 97 %, 30: 2 %, none: 1 % |
| `maxspeed:type=DE:urban` | 133,321 | 50: 52 %, untagged: 47 % |
| `zone:maxspeed=DE:urban` | 9,707 | 50: 88 %, 30: 9 % |
| `source:maxspeed=DE:rural` | 74,830 | 100: 93 %, untagged 2 %, 50: 2 %, 70: 2 % |
| `maxspeed:type=DE:rural` | 35,792 | untagged: 52 %, 100: 46 % |
| `source:maxspeed=DE:motorway` | 20,929 | none: 94 % |
| `maxspeed:type=DE:motorway` | 3,601 | none: 94 %, untagged: 5 % |
| `source:maxspeed=DE:zone30` / `DE:zone:30` / `maxspeed:type=DE:zone30` / `zone:maxspeed=DE:30` | 166,213 / 41,946 / 168,537 / 166,427 | 30: 99–100 % |
| `…DE:zone20` (all spellings) | about 10,300 | 20: 96–99 % |
| `…DE:zone10` (all spellings) | about 1,000 | 10: 92–95 % |
| `bicycle_road=yes` | 13,168 | 30: 91 %, untagged: 8 % |
| `source:maxspeed=DE:bicycle_road` | 7,490 | 30: 99 % |
| `maxspeed:type=DE:bicycle_road` | 647 | 30: 100 % |
| `source:maxspeed=DE:bicycle_zone` | 462 | 30: 100 % |
| `highway=living_street` | 177,138 | untagged: 94 %, 7: 2 %, 30: 1 %, walk: 1 % |
| `maxspeed:type=DE:living_street` | 770 | walk: 77 %, untagged: 16 %, DE:walk: 4 % |
| `source:maxspeed=DE:living_street` | 571 | walk: 89 %, DE:walk: 6 % |

Reading: `DE:urban` 50, `DE:rural` 100, `DE:motorway` none, the zones their number, `DE:bicycle_road` 30 and living street `walk` are what mappers write. A living street almost never carries `maxspeed` (94 % untagged), which matches the decision above; a bicycle road mostly does (91 % with 30).

## Table

| Field (Maid/iD id, key) | Default value | Source | Global or country | Kind | Recommendation |
|---|---|---|---|---|---|
| `oneway` (onewayCheck), `oneway` | no | iD `en.min.json` `presets.fields.oneway.options.undefined` = "Assumed to be No"; Maid `logic.ts:276` (done) | global | documented default (wiki, unverified: Key:oneway) | "No (default)": done |
| `oneway` on `junction=roundabout\|circular`, `highway=motorway`, `conveying=forward\|backward\|reversible`, lift `aerialway=*`, `waterway=river\|canal\|…`, `man_made=goods_conveyor`, `piste:type=downhill\|sled\|yes` | yes | iD `modules/ui/fields/check.ts:58-71` (oneway hack at 64-68) with `modules/osm/tags.ts:160-235` (`osmOneWayTags`); Maid `logic.ts:146-192` (`impliesYes`, `IMPLYING_TAGS`) | global | implied by other tag (iD code; wiki on roundabouts unverified) | "Yes (implied by tag)". Maid says "Yes (default)" (`checkLabel` via `ui_value_default`) |
| `oneway_yes` (presets motorway, lifts, goods conveyor, ski jump) | yes | iD `options.undefined` = "Assumed to be Yes"; `check.ts:60` (`_impliedYes` for `oneway_yes`) | global | implied by the feature's tag (highway=motorway); wiki unverified | "Yes (implied by tag)" |
| `access` rows, by `highway=*` or `barrier=*` value: e.g. footway `foot=designated`, `motor_vehicle=no`; cycleway `bicycle=designated`, `motor_vehicle=no`; path `foot`, `bicycle`, `horse`=yes; steps/ladder `foot=yes`, `bicycle=no`; motorway `foot=no`, `motor_vehicle=yes` | per table | iD `modules/ui/fields/access.js:115-280` (table), `:318-346` (`getPlaceholder` order); Maid `radio-logic.ts:223-288` (`PLACEHOLDERS_BY_TAG`, `impliedAccess`); Rapid `UiFieldAccess.ts:315-321` | global; the table is iD's, its wiki source unverified | implied by other tag | Keep as the grey placeholder (Maid: `Access.tsx:164-173`) but word it "(implied by tag)" so it is not read as a stored value |
| `access` with no barrier and no other access tag | yes | iD `access.js:343-344`; Maid `radio-logic.ts:285` | global | documented default (wiki, unverified: Key:access) | "Allowed (default)", after the wiki check. Maid shows the implied "Allowed" as placeholder now |
| `foot`, `bicycle`, `horse` with `motorroad=yes` | no | iD `access.js:318-346` (motorroad branch, comment cites the wiki routing page); Maid `radio-logic.ts:271-288` | global | implied by other tag (wiki, unverified: OSM_tags_for_routing/Access_restrictions) | "No (implied by tag)", same wording as above |
| `layer` (integer), `layer_1` | 0 | iD `presets.fields.layer.placeholder` = "0" (translations/en.min.json); Maid `Number.tsx:119-126` shows it as placeholder | global | documented default (wiki, unverified: Key:layer) | "0 (default)" after the wiki check. Note `layer_1` has schema default "1", written only by `building/roof` presets on choice (iD `preset.ts:327-328`; Maid `presets.ts:1016-1017`) |
| `maxspeed` (roadspeed) | none; examples only | iD translation placeholder "40, 50, 60..."; `roadspeed.js:154`; unit km/h or mph by country (`roadspeed.js:57`, `countryCoder.roadSpeedUnit`) | global; unit by country | no default (depends on built-up area, which Maid does not know; wiki, unverified) | Show nothing. The placeholder is examples |
| `maxspeed` with `maxspeed:type=DE:urban` (or `source:maxspeed`) | 50 | No local source: not in iD, Rapid or Maid code (grepped). Wiki only (wiki, unverified: Key:maxspeed, Germany) | Germany | implied by other tag, if the wiki confirms | "50 (implied by tag)", only after the wiki check |
| `maxspeed` with `DE:rural` / `DE:motorway` / `DE:living_street` / `DE:bicycle_road` | 100 / no limit / walk / 30 (the last value is from the brief; no local source) | Wiki only (wiki, unverified) | Germany | implied by other tag, if verified | Candidate after the wiki check. Not shown now |
| `maxspeed:type` / `zone:maxspeed` / `source:maxspeed` = `DE:zone30\|20\|10`, or sign 274.1 | 30 / 20 / 10 | Maid `packages/module-traffic-sign-zones/src/signals.ts:6-12, 88-106`; zone rules named as TILDA's `zone_signals.lua` (not re-verified here) | Germany | implied by other tag (already computed by the zone module) | Already a computed speed in the zone module. Nothing to add to the maxspeed field here |
| `covered` (covered_no) | unset = "Assumed to be No" | iD translation; Maid shows the option label (`logic.ts:297`) | global | guess (iD wording); whether the wiki documents it is unverified | Keep as a guess (iD wording). Do not write "(default)" |
| `crossing:island` | "Assumed to be No" | iD translation | global | guess (iD wording) | Keep as a guess |
| `parcel_pickup` | "Assumed to be Yes" | iD translation | global | guess (iD wording) | Keep as a guess |
| `windings:auto` | "Assumed to be No" | iD translation | global | guess (iD wording) | Keep as a guess |
| `bicycle_road` (defaultCheck) | unset = "No" | iD translation (`options.undefined` = "No"); Maid `checkLabel` unset option label `logic.ts:297` | global (Germany) | flag: absence means no | Keep "No" |
| `two_sided`, `cyclestreet-BE-NL`, `horse_riding`, `irrigation_pivot`, `barrier_planter`, `crossing_raised` (defaultCheck) | unset = "No" | iD translation | global | flag | Keep "No", same as above |
| `armrest` | unset = "Unknown" | iD translation | global | no default | Keep "Unknown" |
| `lit` (check, no options) | none; "Unknown" | iD `check.ts:49-55` (no-options fallback), `core.yaml:747` | global | no default (wiki, unverified) | Show nothing; keep "Unknown" |
| `surface` (combo) | none | iD `combo.js:530-537` shows the first three option values as examples when a field has no placeholder; iD's `osmPavedTags` assumes a paved surface for drawing only (`tags.ts:237-238`) | global | guess (depends on context) | Show nothing. Maid does not show the examples |
| `toll`, `fee`, `segregated` (check) | none; "Unknown" | iD `check.ts:49-55` | global | no documented default (wiki, unverified) | Keep "Unknown" |
| `wheelchair` (radio) | none; "None" | iD `core.yaml:764` (`inspector.none`) | global | no default (wiki, unverified) | Keep "None" |
| `building:levels` (number) | none; examples "2, 4, 6..." | iD translation placeholder | global | no default | Show nothing |
| `tunnel`, `bridge`, `cutting`, `embankment`, `ford` (typeCombo) | none; placeholder "Default" | iD translation placeholder "Default"; Maid `Combo.tsx:38-46` shows it | global | no value default; "Default" means no tag | Show nothing. "Default" reads like a value |
| `oneway:bicycle` (check, no undefined option) | none; "Unknown" | iD `check.ts:49-55`; schema `oneway/bicycle` | global (Germany: contraflow cycling) | no default in iD; wiki says it follows `oneway` when absent (wiki, unverified) | Keep "Unknown" for now. It matches the bike module's "not tagged" for tracks (`module-bike-infrastructure/src/features.ts:67-70`). Candidate "follows oneway (implied by tag)" after the wiki check |
| `cycleway:left:oneway` default `implicit_yes`, and "a bicycle road, a crossing or a link on the carriageway is two-way unless tagged" | TILDA guess | Maid `module-bike-infrastructure/src/features.ts:65-66, 84` | Germany (TILDA rules) | guess (TILDA, not OSM) | Show nothing in the field. TILDA's own checklist already marks such values as assumed or guess |
| `sidewalk`, `cycleway` (directionalCombo) | none; examples only | iD translation placeholders "Yes, No, Mapped Separately", "Lane, Track, Contraflow, …" | global | no default | Show nothing |
| `area` (area=yes) | none | iD writes `area=yes` only on area geometry with no area key (`preset.ts:303-322`); Maid `presets.ts:969-1010` | global | write rule, not a display default | Show nothing |
| `building` (building_area_yes, schema default "yes", 557 presets) | yes | schema `default`; iD `preset.ts:327-328`; Maid `presets.ts:1012-1017` | global | written on preset choice, not a display default | Show nothing new. Already written when a preset is chosen |
| `noexit` | no field | Used only by validation and continue: iD `modules/validations/almost_junction.js`; Maid `packages/validation/src/rules/almost-junction.ts`, `packages/operations/src/continue.ts` | global | not a field | Show nothing |

## How iD shows these

- Placeholders come from the field's translation. `modules/presets/field.ts:55` sets `placeholder()` to the translation `placeholder`, or "". The text is examples, not a value (e.g. `maxspeed` "40, 50, 60...", `layer` "0", `tunnel` "Default"). `modules/ui/fields/roadspeed.js:154` uses it for maxspeed, and `input.js:560` falls back to "Unknown" when there is none.
- Check fields with options. `modules/ui/fields/check.ts:42-46`: an option "undefined" is the unset value; its label comes from `options.undefined`. Fields with no options (`check.ts:49-55`) show "Unknown", "Yes" and, unless `defaultCheck`, "No".
- Indeterminate state. `check.ts:113` and `:218`: a `defaultCheck` is never indeterminate, so an absent tag reads as "No"; other check fields show a dash and the unset label.
- Implied oneway. `check.ts:58-71`: `oneway_yes` is always implied yes; `oneway` is implied yes when a tag of `osmOneWayTags` (minus oneway) is present (`check.ts:64-68`, `tags.ts:160-235`). The unset text is then iD's `oneway_yes` label "Assumed to be Yes".
- Access placeholder. `access.js:115` is the table by highway and barrier value; `:318-346` is the order: own value, motorroad, vehicle, access, the table, then `access=yes` unless there is a barrier (`:343-344`), else the field's placeholder (`:346`).
- Combo examples. `combo.js:530-537`: with no placeholder, the first three option values are shown.
- Field defaults on preset choice. `modules/presets/preset.ts:327-328` writes `field.default` into the tags (e.g. `building=yes`, `traffic_signals=signal`). This is a write, not a display default.
- area=yes. `modules/presets/preset.ts:303-322` writes `area=yes` only when the geometry is an area and no preset key is an area key.
- Rapid matches iD on the points that matter here: implied oneway (`modules/ui/fields/UiFieldCheck.ts:193-208`), access placeholders (`UiFieldAccess.ts:303-321`, with `access` → "yes" at 303-304), and maxspeed shows only the placeholder (`UiFieldRoadspeed.ts:197`). Neither editor encodes a German maxspeed default.

Maid's own state, for comparison: `logic.ts:276` (`DEFAULT_WHEN_UNSET`, oneway only), `logic.ts:146-192` (implied oneway), `radio-logic.ts:223-288` (access placeholders), `Number.tsx:119`, `Combo.tsx:38-46`, `Link.tsx:111` (schema placeholders as grey text), `presets.ts:449-451` (`optionValueOf`: check fields' "undefined" is ''). No Maid code maps German maxspeed keywords to a default. The lens (`module-lenses/src/builtin.ts:175-`) only matches bands of maxspeed values.

## Top recommendations

Ordered by value for Maid Bicycle users who map cycling infrastructure in Germany.

1. Say "(implied by tag)" instead of "(default)" for implied oneway (`logic.ts:292`, test `logic.test.ts:366`). Roundabouts and motorways are typical for cyclists, and the value comes from a tag, not from a default. This is a small change: a new message key and an updated test.
2. Word the access placeholders "(implied by tag)" (`radio-logic.ts:271-288`, shown in `Access.tsx:164-173`). For cyclists the important ones are `cycleway` bicycle=designated, `path` bicycle=yes and `footway`/`cycleway` motor_vehicle=no.
3. `oneway:bicycle`: keep "Unknown" now. After Tobias allows a read of the wiki page Key:oneway:bicycle (the check is a read, not a fetch by an agent), show "follows oneway (implied by tag)" if it is confirmed. This is the most useful German cyclist default in the field (contraflow cycling).
4. Germany maxspeed by `maxspeed:type` (`DE:urban` 50, `DE:rural` 100, `DE:living_street`, `DE:motorway`): show as "(implied by tag)" only after the wiki is confirmed, since the values are not in any local code. Keep the placeholder examples as they are until then.
5. Remove the "Default" placeholder on `bridge`, `tunnel`, `cutting`, `embankment`, `ford` (`Combo.tsx:38-46`): show nothing when the tag is absent. Low effort, and it stops "Default" reading as a value.

## Unverified

Every claim below needs the wiki (or a person's check) before it is shown in the inspector. Nothing here was verified over the network.

- oneway default no (wiki, unverified: Key:oneway). Basis of the done change.
- Roundabouts and circular junctions are one way (wiki, unverified). iD's code implies it (`tags.ts:160-235`), but the wiki statement itself is not checked.
- Motorway, motorway link and lift/conveyor oneway defaults (wiki, unverified).
- access default yes (wiki, unverified: Key:access).
- The access table per highway and barrier (`access.js:115-280`, `radio-logic.ts:223-269`): iD's table; the wiki source (access restrictions) is unverified.
- motorroad=yes implying foot, bicycle, horse = no (wiki, unverified: OSM_tags_for_routing/Access_restrictions, cited in iD's code).
- layer default 0 (wiki, unverified: Key:layer).
- Germany maxspeed defaults: DE:urban 50, DE:rural 100, DE:motorway no limit, DE:living_street walk (all wiki, unverified). Also the brief's DE:bicycle_road 30: no local source found, wiki unverified. The German default is context-dependent (built-up area), so no single value applies.
- oneway:bicycle follows oneway when absent (wiki, unverified).
- lit, surface, smoothness, toll, fee, segregated, wheelchair, building:levels, tunnel, bridge: whether absence has a documented default (wiki, unverified). Recorded as no default here.
- covered=no as default (wiki, unverified). iD calls it a guess, so it is kept as one.
- crossing:island, parcel_pickup, windings:auto: iD guesses; whether the wiki documents them is unverified.
- TILDA rules in `module-bike-infrastructure/src/features.ts` (implicit_yes, bicycle road and crossing two-way unless tagged) and the zone module's rules (`signals.ts`, `zone_signals.lua`) are TILDA's, not verified against OSM documentation.

## Unsure

- The "(default)" wording for implied oneway is pinned by `logic.test.ts:366`. Changing it is a test change, which is why it is listed as a recommendation and not done.
- The "Default" placeholder on tunnel and bridge may be intended as iD's visual cue; the recommendation is a judgement call.
- `countryCoder.roadSpeedUnit` (`@rapideditor/country-coder`) was not read; only its use in `roadspeed.js:57`.
- Maid's maxspeed unit display was not checked: another session is changing the maxspeed area.
- Maid's German translations (`packages/i18n/messages/de.json`) were checked only for `ui_value_default` ("{value} (Standard)") and `oneway_reversed_label`.
