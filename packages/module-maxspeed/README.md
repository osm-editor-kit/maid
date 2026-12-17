# Speed limit module (`@osm-editor-kit/maid-module-maxspeed`)

The speed limit field of Maid: every maxspeed key of a way in one field. Two parts:

- `maxspeedPresetChanges`: iD's `maxspeed` field (one speed on one key) gets the type `maxspeed` and all keys of the editor. Its id stays, so every road preset that lists it shows the editor, also the TILDA category presets made from them (apply it before `bikePresetChanges`).
- `maxspeed()`: the module. It registers the field type `maxspeed` on `inspector.field`.

Tailwind needs `@source '../../module-maxspeed/src';` in `packages/shell/src/styles.css`.

## What the field shows

- **The week as bars**, a row per group of days with the same course, coloured by speed (as TILDA's inspector draws it); one chart per direction when they differ. Rules under other conditions are listed under the chart ("80 bei wet").
- **Speed**: a text field and buttons (20 … 100, `none`).
- **Je Richtung verschieden**: on, each direction gets its own speed and rules (`maxspeed:forward|backward[:conditional]`); the common rules stay in `maxspeed:conditional`. Off, the rules of both directions become one list, each once.
- **Zeiten und Bedingungen**: one card per rule: the speed, weekday buttons (with `Feiertag`), time ranges, or the condition as text where the buttons cannot show it. "Hinzufügen" adds the usual German rules: 30 Mo–Fr 7–17, 30 Mo–Fr 6–18, 30 at night 22–6, 80 when wet, or an empty rule.
- **Begründung** (`maxspeed:reason`, free text in the sign's wording as the wiki asks): buttons for Lärmschutz, Schule, Kindergarten, Seniorenheim, Krankenhaus, Spielplatz, Luftreinhaltung, Straßenschäden, and a text field.
- **Art der Beschränkung**: `source:maxspeed` (or `maxspeed:type` where the way has only that): sign, DE:urban, DE:rural, DE:zone30, DE:zone20, DE:bicycle_road, DE:living_street, DE:motorway.
- **Zu prüfen**: the findings of `@osm-editor-kit/maid-maxspeed`, and "Bereinigen", which applies all fixes as one change. A condition Maid cannot read is also checked with opening_hours.js (loaded only then, about 160 kB gzip).

The sub rows (rules, reason, kind of limit) show once the field has a value: a speed, or a value of a sub row itself. Without any there is only the speed. The reason also waits for a speed or a rule.

Every change writes all keys of the field as one edit (one undo step). Several selected ways that have the same values use this field. While they differ in one of its keys, the inspector shows a plain row per key on purpose (the type is not in `HANDLES_SEVERAL`): the week, the rules and the clean-up read all keys of one way together.
