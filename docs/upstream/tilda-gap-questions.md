# Draft: questions for the category gaps in `@tilda-geo/bicycle-infrastructure`

For: the TILDA schema repository (`tilda-schemas`, package `@tilda-geo/bicycle-infrastructure`, 0.7.0). Maid does not change that repository; a person takes this draft over.

## Why

`analyzeCategoryGaps` returns, for an incomplete category, the tags that would make it exact: one `CategoryGap` per discriminator (`key`, `values`, `unlocksCategory`, an English `reason`). An editor that shows them as they are gets one card per discriminator with a raw value as the button (`yes`, `DE:241`) and no question: for `needsClarification` that is eight cards, two of them for `segregated` alone. Maid now groups the gaps per key and writes the question and answer texts itself (`packages/module-tilda/src/questions.ts`, texts in the module's messages, de/en/fr/es). Every editor that uses the package needs the same, so the texts and the grouping belong in the package.

## Proposal

1. **A question id per discriminator.** Add `question: 'is_sidepath' | 'lane' | 'segregated' | 'traffic_sign' | 'cycleway' | 'bicycle'` to `GapDiscriminator` and `CategoryGap`, so the alternatives of one key are one question by contract, not by a key comparison in each editor.
2. **Question and answer texts in the package**, de and en like `TILDA_LABELS` and `PLAN_MESSAGES` in `@tilda-geo/bicycle-infrastructure-tagging`. Maid's texts as a start:

   | Question (de) | Answers (de) |
   | --- | --- |
   | is_sidepath: Verläuft der Weg direkt neben einer Straße? | yes: Ja, neben einer Straße · no: Nein, eigenständig |
   | lane: Wie ist der Radstreifen von der Fahrbahn abgegrenzt? | advisory: Gestrichelte Linie · exclusive: Durchgezogene Linie |
   | segregated: Sind Fuß- und Radverkehr hier baulich oder durch Markierung getrennt? | yes: Ja, getrennt · no: Nein, gemeinsam |
   | traffic_sign: Welches Verkehrszeichen steht am Weg? | DE:241: Getrennter Geh- und Radweg · DE:240: Gemeinsamer Geh- und Radweg · DE:237: Radweg · none: Kein Verkehrszeichen |
   | cycleway: Liegt der Radweg neben der Fahrbahn oder auf ihr? | track: Neben der Fahrbahn · lane: Als Streifen auf der Fahrbahn |
   | bicycle: Dürfen Räder diesen Gehweg benutzen? | yes: Ja, Radfahren erlaubt |

3. **Only answers that change the category.** `NEEDS_CLARIFICATION_GAP_DISCRIMINATORS` offers every discriminator on every way, but several do not move the way out of `needsClarification` on their own (checked with `processBikelanes` after setting the one tag):
   - bare `highway=cycleway`: `segregated=yes|no` and `bicycle=yes` change nothing;
   - `highway=path` + `bicycle=designated` + `foot=designated`: `traffic_sign=none` and `cycleway=*` change nothing;
   - `highway=footway` + `bicycle=designated`: `segregated=*`, `traffic_sign=DE:241|none`, `cycleway=*` change nothing.

   Maid filters them by running `processBikelanes` on each answer. The package could do this in `analyzeCategoryGaps` (it has the tags), or mark per discriminator which highways it applies to.
4. **`cycleway=opposite_track|opposite_lane`** are deprecated in OSM and lead to the same category as `track` and `lane`. Maid leaves them out; the package could drop them from the discriminator.
5. **`traffic_sign` writes the whole value.** `gapTags` sets `traffic_sign=DE:241` and replaces a sign that is tagged already (`DE:1022-10`). Adding the sign to the list would keep the others.
6. **`DE:241` has no picture of its own.** The sign comes as 241-30 and 241-31 (bike lane left or right); Maid shows 241-30. The package could offer `DE:241-30` and `DE:241-31` as two answers, which also tells the side.

## Open questions for a person

- Should the question texts live in `bicycle-infrastructure` (the gaps) or in `bicycle-infrastructure-tagging` (the other editor texts)?
- `reason` is English and mentions internal key names ("transformed from cycleway:{side}:lane"); is it meant for people at all?
