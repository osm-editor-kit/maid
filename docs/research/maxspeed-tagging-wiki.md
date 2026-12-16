# Speed-limit tagging on the OSM wiki: what a maxspeed editor must know

Research note for a maxspeed editor in Maid. Source: the OpenStreetMap wiki, read in English and German. Read-only: WebFetch on wiki.openstreetmap.org, no API, Overpass or taginfo.

**Method and confidence.** The pages were read through WebFetch, which returns a summary of each page, not the raw wikitext. Where two summaries disagree, or a page was too long to read in full, this note says so. Statements marked *(verify)* rest on one summary only. Before any rule is coded, check it against the wiki page itself. Long pages were read in parts: the `maxspeed:type` page (EN) was cut after about 100,000 characters, and the German default-speed page (`Default_speed_limits`) after about 100,000 of about 370,000 characters. Those two pages are only partly covered.

Pages read (16 fetches, one more than the "about 15" in the brief, to settle the German `source:maxspeed` / `maxspeed:type` question):

- [Key:maxspeed](https://wiki.openstreetmap.org/wiki/Key:maxspeed) and [DE:Key:maxspeed](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed)
- [Key:maxspeed:conditional](https://wiki.openstreetmap.org/wiki/Key:maxspeed:conditional) and [DE:Key:maxspeed:conditional](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed:conditional)
- [Conditional restrictions](https://wiki.openstreetmap.org/wiki/Conditional_restrictions) and [DE:Conditional restrictions](https://wiki.openstreetmap.org/wiki/DE:Conditional_restrictions)
- [Key:maxspeed:type](https://wiki.openstreetmap.org/wiki/Key:maxspeed:type) and [DE:Key:maxspeed:type](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed:type)
- [Key:source:maxspeed](https://wiki.openstreetmap.org/wiki/Key:source:maxspeed) and [DE:Key:source:maxspeed](https://wiki.openstreetmap.org/wiki/DE:Key:source:maxspeed)
- [Default speed limits](https://wiki.openstreetmap.org/wiki/Default_speed_limits) (Germany section)
- [Forward & backward, left & right](https://wiki.openstreetmap.org/wiki/Forward_%26_backward,_left_%26_right)
- [Key:maxspeed:variable](https://wiki.openstreetmap.org/wiki/Key:maxspeed:variable), [Key:maxspeed:advisory](https://wiki.openstreetmap.org/wiki/Key:maxspeed:advisory), [Key:maxspeed:reason](https://wiki.openstreetmap.org/wiki/Key:maxspeed:reason), [Key:zone:maxspeed](https://wiki.openstreetmap.org/wiki/Key:zone:maxspeed)

Not fetched: `Key:maxspeed:practical` (the EN maxspeed page calls it rejected but in use; the advisory page describes it as the speed implied by road conditions), `DE:Key:maxspeed:reason` (the EN reason page states that no other-language versions exist yet, so no German page is assumed), and a page on school zones or the German reason values (no such page was found through the links).

---

## 1. Value syntax of `maxspeed`

Sources: [Key:maxspeed](https://wiki.openstreetmap.org/wiki/Key:maxspeed), [DE:Key:maxspeed](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed)

- **Plain number = km/h.** `maxspeed=60`.
- **Other units go after a space.** `maxspeed=50 mph`, `maxspeed=10 knots`. Write `30 mph`, not `30mph`. Do not convert units to km/h; the wiki says to keep the local unit. The wiki's regular expression accepts km/h, kmh, kph, mph and knots (conversion factors 1.609 for mph and 1.852 for knots are given for analysis only).
- **`none`** = there is no fixed numeric limit. Used for German motorways and autobahn-like roads with separated carriageways, where a number of 100 would be wrong. Do not use `none` when a limit exists but is unknown; leave the tag out then.
- **`walk`** = walking pace. The EN page says it is used in Austria and Germany for living streets, and in Greece for pedestrian streets. The DE page says the same value exists but is *only proposed and not active*, and that living streets, pedestrian zones and footways have an implicit walking speed, so no `maxspeed` should be added. **Conflict between the two pages; see section 4.**
- **Country default values** `<CC>:<zone>`, e.g. `DE:urban`, `DE:rural`, `DE:living_street`, `DE:bicycle_road`, `DE:motorway`, `DE:zone30`. The EN page uses `maxspeed=<CC>:<zone>` for these; the DE page says that form is almost only used in Romania and is *not recommended* for Germany. The DE page recommends putting the country-zone value in `source:maxspeed` or `maxspeed:type` and the legal number in `maxspeed` (section 4).
- **Country-code zone form** `DE:zone:30` or `DE:zone30` also appears (EN maxspeed:type page); the less common `maxspeed=DE:zone:30` form is noted on the EN Key page. See section 5 for `zone:maxspeed`.
- **Multi-value strings** such as `30;80`, `40,50` or `20, 30, 40` in `maxspeed` are flagged as likely mistakes. Lanes use `|` in `maxspeed:lanes` instead (section 2).
- **Values flagged as likely mistakes** (check before changing; do not auto-fix): `unposted`, `unknown`, `national`, `0`, `0 mph`.

### Deprecated or discouraged values (from the EN Key page and the variable page)

| Wrong or old | Use instead | Source |
|---|---|---|
| `maxspeed=default` | `maxspeed=implicit` (per EN Key page; the implicit default is then given by `source:maxspeed` or `maxspeed:type`) | [Key:maxspeed](https://wiki.openstreetmap.org/wiki/Key:maxspeed) |
| `maxspeed=variable`, `maxspeed=signals` | `maxspeed:variable=yes` (or a reason, see section 2) | [Key:maxspeed](https://wiki.openstreetmap.org/wiki/Key:maxspeed), [Key:maxspeed:variable](https://wiki.openstreetmap.org/wiki/Key:maxspeed:variable) |
| `maxspeed:wet`, `maxspeed:night` | `maxspeed:conditional=<v> @ wet` or `@ (<time>)` | [Key:maxspeed:conditional](https://wiki.openstreetmap.org/wiki/Key:maxspeed:conditional), [Conditional restrictions](https://wiki.openstreetmap.org/wiki/Conditional_restrictions) |
| `maxspeed:variable:max` | the maximum goes into `maxspeed` itself | [Key:maxspeed:variable](https://wiki.openstreetmap.org/wiki/Key:maxspeed:variable) |
| `maxspeed:advised` | `maxspeed:advisory` (mistake, check manually) | [Key:maxspeed:advisory](https://wiki.openstreetmap.org/wiki/Key:maxspeed:advisory) |
| `maxspeed:source` | `source:maxspeed` (mistake, check manually) | [Key:source:maxspeed](https://wiki.openstreetmap.org/wiki/Key:source:maxspeed) |
| `maxspeed:reason=zone30` | `maxspeed:type` or `zone:maxspeed` | [Key:maxspeed:reason](https://wiki.openstreetmap.org/wiki/Key:maxspeed:reason) |
| `maxspeed=none` on a German Autobahn written as `100` | `maxspeed=none` | [DE:Key:maxspeed](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed) |

Several pages (maxspeed, variable, advisory, reason, source) say that automated edits are discouraged for these keys without careful checking. This matters for Maid: a maxspeed editor should show such tags for human review and never bulk-rewrite them.

### Example tag sets: value syntax

```
maxspeed=60                      # signed 60 km/h
maxspeed=50 mph                  # US, mph with a space
maxspeed=none                    # German motorway, no fixed limit
```

---

## 2. Direction, lanes, vehicle classes and how they combine with `:conditional`

Sources: [Key:maxspeed](https://wiki.openstreetmap.org/wiki/Key:maxspeed), [Forward & backward, left & right](https://wiki.openstreetmap.org/wiki/Forward_%26_backward,_left_%26_right), [Conditional restrictions](https://wiki.openstreetmap.org/wiki/Conditional_restrictions), [DE:Conditional restrictions](https://wiki.openstreetmap.org/wiki/DE:Conditional_restrictions)

### Direction

- `maxspeed:forward=*` and `maxspeed:backward=*`: relative to the way's node order (the way's drawing direction). Only the forward/backward suffix is documented; the wiki's general rule is that direction is the way's own order.
- A way with a single `maxspeed` applies to both directions.

```
maxspeed:forward=50
maxspeed:backward=30
```

### Lanes

- `maxspeed:lanes=*`: one value per lane, separated by `|`, **starting with the leftmost lane as seen from the way's direction**. Per-direction variants are `maxspeed:lanes:forward` and `maxspeed:lanes:backward`.
- Example from the EN page (Swiss three-lane road): `maxspeed:lanes=100|100|80`.
- The Forward & backward page has no entry for `maxspeed:lanes` itself (its summary); the lanes rule above comes from the Key:maxspeed page only *(verify)*.

### Vehicle classes

- `maxspeed:<vehicle>=*`, with vehicle names from the transport modes used by `access=*`. Examples: `maxspeed:hgv=60` (trucks), `maxspeed:bus=*`.
- A jurisdiction-wide blanket rule for a vehicle class should not be copied onto every road (EN Key page).

### Key order (the question of `maxspeed:conditional:forward` vs `maxspeed:forward:conditional`)

- The Conditional restrictions page gives the general pattern: `<restriction-type>[:<transport mode>][:<direction>]:conditional=<value> @ <condition>`. The DE page uses the same pattern, with examples such as `maxspeed:hgv:conditional`.
- So the documented order is **base key, then vehicle mode, then direction, then `:conditional`**:
  - `maxspeed:conditional=...`
  - `maxspeed:hgv:conditional=...`
  - `maxspeed:forward:conditional=...`
  - `maxspeed:hgv:forward:conditional=...` *(follows the pattern; not an explicit example)*
- The forms `maxspeed:conditional:forward` and `maxspeed:conditional:hgv` are **not** documented on the pages read. Treat them as wrong. *(The Forward & backward summary reached the same conclusion, but only from general direction-suffix rules.)*

```
maxspeed:forward=50
maxspeed:forward:conditional=30 @ (Mo-Fr 07:00-17:00)
maxspeed:hgv=60
```

---

## 3. Full syntax of `:conditional` values

Sources: [Key:maxspeed:conditional](https://wiki.openstreetmap.org/wiki/Key:maxspeed:conditional), [DE:Key:maxspeed:conditional](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed:conditional), [Conditional restrictions](https://wiki.openstreetmap.org/wiki/Conditional_restrictions), [DE:Conditional restrictions](https://wiki.openstreetmap.org/wiki/DE:Conditional_restrictions)

### Structure

```
maxspeed=<normal limit>
maxspeed:conditional=<value> @ <condition>; <value> @ <condition>; ...
```

- `@` separates the value from its condition. Put spaces on both sides for readability (Conditional restrictions page).
- `;` separates several value-and-condition pairs. Semicolons *inside* a condition must be wrapped in parentheses so they are not read as pair separators.
- **Never wrap the value in parentheses.** The Conditional restrictions page calls this a syntax error. Parentheses are for conditions.
- **Brackets around conditions:** the EN Key page writes `@ (...)` for complex conditions. The DE conditional page says to use parentheses except for very simple conditions such as `wet`, `snow` or `Su`. Maid should always write parentheses for a condition with more than one part.
- **Within one tag, the last matching pair wins.** Put general rules first and specific rules later (Conditional restrictions, both EN and DE). Repeat a time condition where a later, narrower pair needs it.
- **Specify the default (unconditional) value** whenever a conditional value covers only part of the time. Consumers may not evaluate conditionals, and the DE Conditional page says the default must be explicit when no implicit default exists.

### Condition types documented

| Condition | Example | Notes |
|---|---|---|
| Time of day | `130 @ 19:00-06:00` | Range may cross midnight. |
| Weekdays | `Mo-Fr`, `Sa 08:00-16:00` | Standard opening_hours notation. |
| Multiple ranges | `(Mo-Fr 08:00-09:30,14:30-16:00; PH off; SH off)` | Commas separate ranges on one day; semicolons separate parts inside the bracket. |
| Public holidays | `PH off`, `Sa,Su,PH` | `PH` = public holiday. |
| School holidays | `SH off` | Named in the EN Key page (school-zone example). Whether `SH` is the right tag for German Schulferien is not documented. |
| Month / season | `winter`, `Jan-Mar` | Winter dates vary by year and country. |
| Weather / road | `wet`, `snow` | Recommended over keys like `maxspeed:wet`. |
| Vehicle weight | `(weight>7.5)`, `(maxweightrating>3)` | Comparison operators `<`, `>`, `=`, `<=`, `>=`. The DE page: `weight` covers total and permitted gross weight, a known ambiguity. |
| Other vehicle properties | `length>5`, `axleload`, `width`, `height`, `draught` | From the Conditional restrictions page. |
| Electronic / school signals | `flashing`, `children_present` | Keywords from the EN Key page, used with mph values in the examples. |
| No limit in the window | `none @ 20:00-22:00` | Value `none` is allowed in a conditional. |
| Combination | `... AND ...` (uppercase recommended) | Both parts must hold. |

### Example tag sets: conditional

```
# Daytime 120, default 130 (Dutch example on the DE Conditional restrictions page; the EN Key page has a 130/120 daytime example too)
maxspeed=130
maxspeed:conditional=120 @ (06:00-19:00)

# No base limit; two time windows (EN Key example; the DE page gives it for a German road)
maxspeed=none
maxspeed:conditional=120 @ (06:00-20:00); 100 @ (22:00-06:00)

# Wet road (EN example "60 @ wet"; the DE page allows no parentheses for a simple keyword)
maxspeed=80
maxspeed:conditional=60 @ wet

# Truck limit when heavy (EN and DE examples)
maxspeed:hgv=80
maxspeed:hgv:conditional=60 @ (weight>7.5)

# School zone, weekdays in term, not on public or school holidays (EN Key school-zone example, Victoria)
maxspeed=50
maxspeed:conditional=40 @ (Mo-Fr 08:00-09:30,14:30-16:00; PH off; SH off)

# A German time window written in the same syntax (proposed form, not a documented wiki example)
maxspeed=50
maxspeed:conditional=30 @ (Mo-Fr 07:00-17:00; PH off; SH off)   # verify the holiday keyword for German school holidays
```

### Common mistakes (conditional)

- Missing brackets around a multi-part condition, or a semicolon inside a condition without brackets.
- Parentheses around the value (`(30) @ ...`), which is a syntax error.
- No default value, so the situation outside the window is unclear.
- Rules in the wrong order (last match wins).
- Using the sign's supplementary content as the restriction type; use the main sign's type.
- Using the retired keys `day_on`, `day_off`, `date_on`, `date_off`, `hour_on`, `hour_off` (DE Conditional page: now deprecated).
- Putting `maxspeed:conditional` on relations; the EN and DE Key pages say ways, areas and multipolygon relations only.
- Conditional values on turn restrictions: those use relations and a different scheme (DE Conditional page).

---

## 4. `source:maxspeed` and `maxspeed:type` in Germany

Sources: [Key:source:maxspeed](https://wiki.openstreetmap.org/wiki/Key:source:maxspeed), [DE:Key:source:maxspeed](https://wiki.openstreetmap.org/wiki/DE:Key:source:maxspeed), [Key:maxspeed:type](https://wiki.openstreetmap.org/wiki/Key:maxspeed:type), [DE:Key:maxspeed:type](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed:type), [DE:Key:maxspeed](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed)

How the community argues about these keys, where they really differ, and whether a deprecation discussion is worthwhile: [maxspeed-type-keys-discourse.md](maxspeed-type-keys-discourse.md) (2026-12-16). This section was checked against the pages that day and corrected.

### What each key means

- `source:maxspeed` = **which sign or rule the limit comes from**, on the EN and DE pages. In the UK instead: how the mapper knows it (EN page). Explicit value from a sign: `source:maxspeed=sign`. Implicit value: `source:maxspeed=<CC>:<zone>`.
- `maxspeed:type` = **how the limit was put into force** (sign, zone regulation, default for a road type). It is used mainly in some regions, such as the UK (EN page).
- EN Key:maxspeed says that no project-wide consensus exists; the pages of the two keys do not say it.
- The DE pages contradict each other: the `maxspeed:type` page says `source:maxspeed` tells the source of the information, the `source:maxspeed` page documents the kind of limit.

### Values documented for Germany

| Value | Meaning | Documented on |
|---|---|---|
| `sign` | numeric limit shown on a sign | EN and DE pages for both keys |
| `DE:urban` | statutory limit inside built-up areas, `maxspeed=50` | EN and DE pages for both keys |
| `DE:rural` | statutory limit outside built-up areas, `maxspeed=100` | EN and DE pages for both keys |
| `DE:motorway` | no general limit, `maxspeed=none` | EN and DE pages for both keys |
| `DE:zone30`, `DE:zone20` | zone-wide 30 or 20 km/h set by signs | EN and DE pages for both keys |
| `DE:living_street` | `maxspeed=walk` (EN maxspeed:type page) | see conflict below |
| `DE:bicycle_road` | `maxspeed=30` | DE source page and EN maxspeed:type page |

- For a limit shown as a symbol or icon (not numeric), use the `<CC>:<context>` form, e.g. `AT:urban` (DE maxspeed:type page).
- The DE source page also shows `zone` with the speed appended, `zone30`, and an Austrian `city_limit` form.

### Which is preferred in Germany today

**The pages do not settle this.** The DE pages for `source:maxspeed` and `maxspeed:type` each describe their own key and call neither deprecated. The EN `maxspeed:type` page says most regions use `source:maxspeed`, and advises not to write both keys with identical values; use whichever is more common in the local editing area (a sentence of January 2026). The DE `source:maxspeed` page names `zone:maxspeed` as a nearly identical way to tag zones, with the advantage that `source` stays free for the mapper's source. The DE Key:maxspeed page says `maxspeed:type` is "increasingly used", partly because StreetComplete supports it, and that it avoids having to fix data when national defaults change.

**Practical rule for the editor:** read the local tagging in the area first, then follow it. Do not write both `source:maxspeed` and `maxspeed:type` with identical values.

### Decision for Maid (Tobias, 2026-12-08)

Maid **reads both and writes `maxspeed:type`**. `source:maxspeed` is also used as free text for where a value came from (`survey`, links, railway documents), so it is a poor home for the kind of limit. (Measured later: on German roads that is about 0.2 % of the values, 99.2 % are a kind of limit.) When `source:maxspeed` holds a kind-of-limit value and no `maxspeed:type` is set, the field shows it; a change in the field writes `maxspeed:type` and removes the kind-of-limit value from `source:maxspeed` (a free-text source stays). "Clean up" does not move `source:maxspeed` on its own.

The `maxspeed=DE:…` question of section 1 is not pursued: about 2,000 ways in Germany on taginfo, and TILDA does not depend on it.

### Values in use in Germany (taginfo Germany, 2026-12-08)

Counts from [taginfo.geofabrik.de/europe:germany](https://taginfo.geofabrik.de/europe:germany/) (`/api/4/key/values`, sorted by count). The two keys use different spellings for the same thing.

| Value | `maxspeed:type` | `source:maxspeed` |
|---|---:|---:|
| `DE:urban` | 135,080 | 240,032 |
| `DE:zone30` | 169,941 | 167,090 |
| `DE:zone:30` | 162 | 42,072 |
| `sign` | 75,941 | 138,115 |
| `DE:rural` | 36,385 | 75,361 |
| `DE:motorway` | 3,680 | 20,879 |
| `DE:zone` (no number) | 536 | 19,627 |
| `DE:bicycle_road` | 648 | 7,625 |
| `DE:zone20` / `DE:zone:20` | 3,016 / – | 2,828 / 976 |
| `DE:living_street` | 770 | 563 |
| `DE:bicycle_zone` | – | 463 |
| `DE:zone10` | 368 | 253 |

- `maxspeed:type` has 90 distinct values, `source:maxspeed` 5,492: most of the second's distinct values are free text (`survey`, `knowledge`, `mapillary`, long German railway notes with km and links, `DE-BOStrab:roadbed`). Counted by ways with `highway`, free text is under 1 %.
- Misspellings worth fixing in `maxspeed:type`: `DEːurban` (236, a modifier letter instead of a colon), `DEːrural` (120), `DE:zone:30` (162), `DE;zone30` (31), `DE.zone30` (28), `DE:Zone30` (9), `DE.urban` (14); in `source:maxspeed` also `de:urban` (420), `de:rural` (198), `de:zone30` (173), `DEurban` (62). Maid reads all of them as the canonical `maxspeed:type` value (`normalizeType` in `packages/maxspeed`); "Clean up" rewrites them only in `maxspeed:type`.
- Values that are not a kind of limit but appear in `maxspeed:type`: `DE:30`, `30`, `50`, `signals`, `weather;peak_traffic`, `DE:sign` (56). Left for a person.

### Which key for a tempo zone in Germany (2026-12-15)

Counted in the Geofabrik extract of Germany of 2026-10-25 (`osmium tags-filter`, ways with `highway`; taginfo answered
429 that day, and its counts of 2026-12-08 above agree). Zones of 30, 20 and 10 km/h, every spelling:

| Key | Ways | Alone, without the other two |
|---|---:|---:|
| `source:maxspeed` (`DE:zone30` and `DE:zone:30`) | 212,782 | 159,858 |
| `zone:maxspeed` (`DE:30`) | 173,152 | 118,730 |
| `maxspeed:type` (`DE:zone30`) | 172,155 | 129,037 |

- 467,668 ways have at least one of them, 60,043 more than one, 30,378 all three. In Berlin (extract of 2026-12-15) the
  three are level: `zone:maxspeed=DE:30` 25,320, `maxspeed:type=DE:zone30` 24,633, `source:maxspeed` 24,667 in two spellings.
- The single most used tag is `maxspeed:type=DE:zone30` (168,577 ways), before `zone:maxspeed=DE:30` (166,451) and
  `source:maxspeed=DE:zone30` (166,245, and 41,948 as `DE:zone:30`).
- **So the decision stands (Tobias, 2026-12-15):** the use is about the same, Maid writes `maxspeed:type`. All three are
  read as the same zone, each in its spellings; more than one on a way is fine. "About the same" is true for zones only: over all kinds of limit, ways with one key have
  `source:maxspeed` in 57 %, `maxspeed:type` in 32 %, `zone:maxspeed` in 11 %.
- `source:maxspeed=DE:zone` without a number: 19,208 ways, nearly all with `maxspeed=30`. Maid's zones take the speed from
  `maxspeed`.
- Bicycle zones: `source:maxspeed=DE:bicycle_zone` 462 ways, `maxspeed:type=DE:bicycle_zone` 2. There are too few bicycle
  zones yet for the counts to say much, so Maid writes `maxspeed:type=DE:bicycle_zone` with `maxspeed=30`, as for bicycle
  roads and tempo 30 zones (Tobias, 2026-12-16). Both are read, by TILDA too (since 2026-12-16).

### Example tag sets: Germany

```
# Signed 60 on a Landstraße
maxspeed=60
source:maxspeed=sign

# Inside a built-up area, no sign (default)
maxspeed=50
source:maxspeed=DE:urban        # or maxspeed:type=DE:urban, per local practice

# Motorway without a limit
maxspeed=none
source:maxspeed=DE:motorway     # or maxspeed:type=DE:motorway

# Zone 30 (sign-posted zone)
maxspeed=30
source:maxspeed=DE:zone30       # EN page alternative: maxspeed:type=DE:zone30
zone:maxspeed=DE:30             # zone form, EN zone:maxspeed page

# Bicycle road
maxspeed=30
source:maxspeed=DE:bicycle_road
```

### Conflict: living streets

- The EN Key page says `maxspeed=walk` is used for living streets in Austria and Germany.
- The DE Key page says the `walk` value is only proposed, and that living streets have an implicit walking speed, so no `maxspeed` should be added.
- The DE `source:maxspeed` page lists `walk` among common values.
- **Treat as unresolved.** For a `DE:living_street` way, the editor should show the situation and not add a `maxspeed` value by itself.

---

## 5. Zone tags (`zone:maxspeed`, `zone:traffic`)

Sources: [Key:zone:maxspeed](https://wiki.openstreetmap.org/wiki/Key:zone:maxspeed), [DE:Key:zone:maxspeed](https://wiki.openstreetmap.org/wiki/DE:Key:zone:maxspeed), [DE:Key:maxspeed](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed), [Key:maxspeed](https://wiki.openstreetmap.org/wiki/Key:maxspeed)

- `zone:maxspeed=<CC>:<speed>` marks *ways* that belong to a speed zone. Examples: `DE:30`, `DE:20`, `FR:30`, `BG:30`, `NL:30`, `PL:10` to `PL:40`. In use, not deprecated (EN page).
- Use it on ways, not on nodes, areas or relations. If a limit covers an entire area, tag both `maxspeed` and `zone:maxspeed`.
- `zone:traffic` is a different key: it marks a legal traffic area (urban or rural). Whether a 30 zone can lie out of town is disputed for Germany: § 45 (1c) StVO provides for them in town ([forum](https://community.openstreetmap.org/t/102689/102)).
- Some countries prefer other tags: for Australia `AU:30` is usually replaced by `maxspeed:type`; for the UK, `GB:20_mph` is usually `maxspeed:type=GB:zone20`; Austria prefers `maxspeed` with `maxspeed:type` or `source:maxspeed`.
- Serbia pairs `RS:10` and `RS:30` with a matching `maxspeed` (EN page).

---

## 6. Reasons for a speed limit (Lärmschutz, Schule, …)

Sources: [Key:maxspeed:reason](https://wiki.openstreetmap.org/wiki/Key:maxspeed:reason), [Key:maxspeed:variable](https://wiki.openstreetmap.org/wiki/Key:maxspeed:variable), [Key:maxspeed:conditional](https://wiki.openstreetmap.org/wiki/Key:maxspeed:conditional), [DE:Key:maxspeed:conditional](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed:conditional)

### `maxspeed:reason`

- **Status: in use, documented, English page only.** No German page exists yet, per the EN page.
- Purpose: records why a limit was set, usually written in the local language, often copying the sign's wording. It is not legally binding and does not change `maxspeed`, `source:maxspeed` or `maxspeed:type`.
- Applies to ways only. Requires `maxspeed`.
- **No standard value scheme.** The page lists examples in several languages: a German value for noise control, a Polish value for a missing emergency lane, a Japanese value for environmental measures.
- The only German term on the page is **Lärmschutz** (noise protection). It does not mention Schule, Kinder, Kindergarten, Seniorenheim or Luftreinhaltung.
- Warning: `maxspeed:reason=zone30` is a likely error; use `maxspeed:type` or `zone:maxspeed`.
- Also used on Chinese railways.

Example:

```
maxspeed=30
maxspeed:reason=Lärmschutz       # free text, local wording
```

### Reason as a dynamic cause: `maxspeed:variable`

The variable-limit key has its own reason list, in English. The values are semicolon-separated (summary; form *(verify)*):

| Reason value | Meaning |
|---|---|
| `peak_traffic` | reductions in rush hour |
| `weather` | fog, rain, snow, ice, only when the limit actually changes |
| `environment` | emissions, smog, noise; permanent or time-based environmental limits belong in `maxspeed:conditional` |
| `school_zone` | nearby school, only when shown electronically or by flashing lights, not by static signs |
| `obstruction` | incidents, roadworks, occasional peaks |
| `border_control` | border checks |
| `yes` | unknown reason |

Example:

```
maxspeed=80
maxspeed:variable=peak_traffic;weather     # reasons as recorded by the wiki page (verify form)
```

### Values in use in Germany (taginfo Germany, 2026-12-08)

`maxspeed:reason` has 29 distinct values in Germany, `maxspeed:reason:de` 6 ([taginfo](https://taginfo.geofabrik.de/europe:germany/keys/maxspeed%3Areason#values)):

| Value | `maxspeed:reason` | `maxspeed:reason:de` |
|---|---:|---:|
| Lärmschutz | 357 (+6 `Lärmschutz (22-6h)`) | 45 |
| zone30 | 44 | – |
| Brückenschäden | 41 | 5 |
| Straßenschäden | 29 (+1 `Straßen Schäden`) | 15 |
| noise / noise_control / noise_protection | 28 / 8 / 1 | – |
| road_damage / damage / damaged_bridge | 12 / 2 / 5 | – |
| Luftreinhaltung | – | 12 |
| school | 8 | – |
| children / Children | 7 / 3 | – |
| curvy road | 7 | – |
| lift bridge | 6 | – |
| construction | 6 | – |
| Altenheim / nursing_home / Seniorenheim | 5 / 4 / – | – / – / 4 |
| Kurort | 4 | – |
| Kindergarten / kindergarten / kindergarden | 3 / 1 / 1 | 1 |
| Vogelschutz | 3 | – |

- German wording dominates (Lärmschutz alone is about 75 % of all uses); English slugs (`noise`, `road_damage`, `school`, `children`) are a minority.
- `maxspeed:reason=zone30` is the error the wiki warns about. "Clean up" removes it and sets `maxspeed:type=DE:zone30` when no kind of limit is tagged.
- `maxspeed:reason:de` (82 ways) duplicates the purpose of `maxspeed:reason`, which is in local words anyway. "Clean up" moves it to `maxspeed:reason` when that is empty or the same.
- `Lärmschutz (22-6h)` puts the time into the reason; the time belongs in `maxspeed:conditional`. Left as a hint for a person, not fixed.
- **Buttons in Maid**, by use: Lärmschutz, Brückenschäden, Straßenschäden, Luftreinhaltung, Seniorenheim, Kinder, Schule, Kindergarten. Krankenhaus and Spielplatz were dropped (no uses). The text field stays for anything else.

### Lärmschutz, Schule, Kindergarten, Seniorenheim, Luftreinhaltung, time-limited school zones

- **Not documented as keys or values** on any page read. Searches for these words found only the German "Lärmschutz" example on the EN reason page.
- Documented alternatives: the free-text `maxspeed:reason`, `maxspeed:variable` (`school_zone`, `environment`) for electronic or dynamic signs, and `maxspeed:conditional` for fixed time windows.
- A school zone that is fixed in time (`30 Mo-Fr 07:00-17:00`) is written with the conditional syntax from section 3. The wiki's own school-zone example is Australian and uses `PH off; SH off`; it is not a German tagging rule.
- The DE conditional page covers no school zones and no `Schulweg`. The DE Key:maxspeed page says nothing on reasons.
- **Proposal status:** `maxspeed:reason` in use; the German reason values and keys named in the brief (`Schule`, `Kindergarten`, `Seniorenheim`, `Luftreinhaltung`) are **not documented** on these pages. Treat them as unproposed until a wiki page is found.

---

## 7. Differences between the EN and DE pages

Sources: the EN and DE pages listed in the intro

- **Walk / living streets:** EN says `walk` is used in Austria and Germany; DE says `walk` is proposed only and advises no `maxspeed` on living streets. (Conflict, section 4.)
- **`maxspeed=<CC>:<zone>`:** EN shows it as a valid form; DE says it is almost only used in Romania and not recommended, and moves the value to `source:maxspeed` or `maxspeed:type`.
- **Units:** EN explains the mph/knots regex and conversion factors; DE only says not to convert and to put a space before the unit.
- **Autobahn:** DE gives a concrete rule (no limit means `none`, not `100`) and says the end of a limit is set by the sign, not the next junction (StVO sign 278 or 282, with exceptions in Anlage 2). EN covers `none` in general and does not give the German sign rule.
- **Defaults:** DE gives urban 50, rural 100, motorway advisory 130, living street and pedestrian zone walk, cycle street 30. The Default speed limits page is flattened and could not be checked row by row *(verify)*.
- **Unsigned German limits apply only to motor vehicles** is stated on the EN Key page, not on the DE page *(single source)*.
- **Conditional:** DE says conditions go in parentheses except for simple words; EN Key page writes the same form with brackets for complex conditions. DE says a condition with a semicolon must be in brackets (also EN).
- **Source keys:** DE gives `DE:` examples and points to `zone:maxspeed` for zones; EN gives more countries and the UK preference for `maxspeed:type`.
- **Only the DE page says:** the weight-condition ambiguity (total weight vs permitted gross weight); Germany's Tempo 30 `source:maxspeed` examples; the StreetComplete support for `maxspeed:type`; and the German sign-based rules for motorway ends.
- **Only the EN page says:** the `maxspeed:practical` note and the list of countries with defaults; the `maxspeed:lanes` rule; the `maxspeed:variable` reason list; the school-zone example.

---

## 8. What the editor should do

1. **Read first, write second.** Show the current tags of a way (`maxspeed`, `maxspeed:forward|backward`, `maxspeed:lanes`, `maxspeed:<vehicle>`, `maxspeed:conditional` (and its directional and vehicle variants), `maxspeed:advisory`, `maxspeed:variable`, `maxspeed:reason`, `source:maxspeed`, `maxspeed:type`, `zone:maxspeed`) in a parsed form before any edit.
2. **Parse, don't regex-only.** Parse the value into number, unit, keyword (`none`, `walk`, `signals`, `variable`) or country-zone value, then into `;`-separated conditional pairs with `@`, parentheses and `AND`. Flag anything unparsed.
3. **Build the key from parts:** `maxspeed` + optional `:<vehicle>` + optional `:forward|:backward` + optional `:conditional`. Never produce `:conditional:forward`.
4. **Keep units.** Store `30 mph` as written; no km/h conversion in the data. Require the space.
5. **Offer the documented values only:** numbers, `none`, `walk` (flagged), `<CC>:<zone>` values, and the reasons listed above. Show a warning for `default`, `variable`, `signals`, `wet`, `night`, `unposted`, `unknown`, `national`, `0`, multi-value strings.
6. **Conditional editor:** a rule list (value, condition, time, weekdays, PH, SH, weather, weight), auto-bracketing of multi-part conditions, a warning when no default is present, a warning when a narrow rule comes after a broad one, and a check that the value is not in brackets.
7. **Source keys:** offer `sign` for numeric signs and the `<CC>:<zone>` values for implicit limits; write one of `source:maxspeed` or `maxspeed:type` per local practice (show which one the area uses); never write both with identical values.
8. **Living streets, bicycle roads, zones:** for `DE:living_street` do not add `maxspeed=walk` automatically; for `DE:zone30` the choice is `maxspeed=30` plus a source key.
9. **Motorway and Autobahn:** offer `maxspeed=none` with `DE:motorway`; warn on `maxspeed=100` on a motorway-like road.
10. **Dynamic limits:** `maxspeed:variable` with `yes` or the reason list, and fixed time windows with `maxspeed:conditional`. Do not mix them up (the variable page says a fixed time limit belongs in `maxspeed:conditional`).
11. **Advisory and practical:** show `maxspeed:advisory` separately from the legal limit. Do not treat it as `maxspeed`.
12. **Reasons:** free text in the local language for `maxspeed:reason`; do not invent controlled values. Tag `Lärmschutz` as free text only.
13. **Never bulk-edit** the keys that the pages call "check manually" (`maxspeed:reason`, `maxspeed:variable`, `maxspeed:advised`, `maxspeed:source`, `source:maxspeed` for zones). Show them in a review list.
14. **Open questions to settle with the wiki or local mappers before coding:** the `walk` status for living streets; the German preference between `source:maxspeed` and `maxspeed:type`; the holiday keyword for German school holidays in the conditional; the `maxspeed:variable` reason syntax; the key order for vehicle+direction+conditional combined (`maxspeed:hgv:forward:conditional` follows the pattern but has no explicit example).
