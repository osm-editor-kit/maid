# Speed limits (`@osm-editor-kit/maid-maxspeed`)

**Status:** in Maid since 2026-12-07 for the maxspeed field of Maid Bicycle (`module-maxspeed`). Pure TypeScript, no React, no Maid packages: written so it can move into the TILDA tagging schema ([docs/upstream/maxspeed-in-tilda-schema.md](../../docs/upstream/maxspeed-in-tilda-schema.md)).

## What it does

- **Read and write** (`readMaxspeed`, `writeMaxspeed`): `maxspeed`, `maxspeed:forward`, `maxspeed:backward`, each with its `:conditional`, plus `maxspeed:type`, `source:maxspeed` and `maxspeed:reason` as one model. These are the six speed keys TILDA reads. Vehicle keys (`maxspeed:hgv`), lanes and advisory speeds are left alone; `otherMaxspeedKeys` lists them.
- **Clean** (`normalizeSpeed`, `normalizeConditional`): `30 km/h` → `30`, `30mph` → `30 mph`; `30@(mo-fr 7-17 Uhr)` → `30 @ (Mo-Fr 07:00-17:00)`; German and English weekday names (`Di`, `Thu`, `Mon-Fri`), `7.00-17.00`, `Mo-Fr: 07:00`, a condition without brackets, a missing closing bracket. A one-word condition stays without brackets (`80 @ wet`), as the wiki allows.
- **Find and fix** (`findings`, `cleanup`): the key order `maxspeed:conditional:forward` → `maxspeed:forward:conditional` (the wiki's order and the only one TILDA reads), the same speed or the same rules in both directions → one key, `maxspeed=DE:zone30` → `maxspeed=30` + `source:maxspeed=DE:zone30`, `maxspeed:source` → `source:maxspeed`. Hints without a fix: an unreadable condition, a conditional without `maxspeed`, a rule that repeats the way's speed, `signals`/`variable`, a value that is not a speed.
- **The week** (`scheduleOf`): which speed applies on which day and time, rows of days with the same course (`Mo–Fr`, `Sa`, `Su, PH`), for a bar chart. Read like opening_hours: a later part replaces an earlier one on its days, `off` clears, the last matching rule wins. Rules under other conditions (`wet`, `weight>7.5`, months) are listed apart; `SH off` is flagged.

## Sources

- The wiki, EN and DE: [docs/research/maxspeed-tagging-wiki.md](../../docs/research/maxspeed-tagging-wiki.md).
- TILDA's processing: `tilda-geo/processing/topics/roads_bikelanes/maxspeed/` (README with counts for Berlin and Germany), whose readers accept the same spellings.

## Tests

`bun test packages/maxspeed`
