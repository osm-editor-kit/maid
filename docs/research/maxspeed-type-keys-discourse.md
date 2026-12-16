# `source:maxspeed`, `zone:maxspeed`, `maxspeed:type`: what the community argues about

Research note, 2026-12-16, so that Tobias can judge whether a deprecation discussion is worth starting one day. It belongs to section 4 of [maxspeed-tagging-wiki.md](maxspeed-tagging-wiki.md).

Three kinds of statement are kept apart: **said** (a person wrote it, with link), **measured** (counted here, or read in source code) and **judgment** (mine). The numbers cover Germany only. Nothing was posted anywhere.

## Short answer

**What each key is for today**

| Key | What it says | Can it say "sign"? |
|---|---|---|
| `maxspeed:type` | which rule sets the limit on this way: a sign, a zone, the default in town or out of town | yes |
| `source:maxspeed` | in the documentation outside the UK and in nearly all German data: the same as `maxspeed:type`. In the UK, and literally by its name: how the mapper knows the limit | yes |
| `zone:maxspeed` | which speed zone the way lies in, whatever limit holds on the way itself | no |

**The open conflict.** `source:maxspeed` and `maxspeed:type` are rivals for the same information. Nobody disputes that this is undesirable; people dispute which one should go and whether the gain is worth the work. `zone:maxspeed` is mostly a duplicate too, but there is one case in which it says something the others cannot: a signed limit inside a zone. Tobias asked for a decision in the [German thread of 2023](https://community.openstreetmap.org/t/102689); this case came up there, and no key was chosen.

**Tobias' hypothesis, tested**

- *"`source:maxspeed` is free text for where the data came from, so it is no rival."* Right as a principle, it is the agreed use in the UK, and it is [why StreetComplete chose `maxspeed:type`](https://github.com/streetcomplete/StreetComplete/issues/492#issuecomment-326080750). **The evidence contradicts it for Germany:** 99.2 % of the values on German roads are a kind of limit, about 0.2 % are a real data source. The key was introduced in 2009 for the kind of limit. It is the main rival, and the larger one. Tobias [said so in 2023](https://community.openstreetmap.org/t/102689/55): in the German data the key is very structured.
- *"`zone:maxspeed` is inferior, because `maxspeed:type` can say everything."* Nearly right. `maxspeed:type` covers more cases. But it holds one value, and a 20 sign inside a 30 zone has two facts: "sign" and "in zone 30". In Germany this case is tagged on about 30 ways.
- *"The use is about equal."* True for zones only. Over all kinds of limit, ways with exactly one key have `source:maxspeed` in 57 %, `maxspeed:type` in 32 % and `zone:maxspeed` in 11 %.

**Is a deprecation discussion worthwhile?** Not a formal one, and not now (judgment). Every attempt since 2013 ended without a result, the last German one with Tobias taking part. The larger key would have to give way, and the gain is small because much of the software that cares reads several keys. A smaller question to the German community would be: *which key do we recommend for new edits?* The UK answered it for itself and the answer has held. In Germany it was asked in 2023 and stayed open, so it needs a new reason to be asked again. What did find agreement in 2023 is cleaning up misspelled and misplaced *values* inside each key.

## Options for a discussion

Judgment, with the objections that were already raised in public.

| Option | For | Against, and likely objections |
|---|---|---|
| **A. No discussion.** Read all, write one. | No effort, no conflict. [Matija_Nalis](https://community.openstreetmap.org/t/140035/7): one of the most harmless tagging problems. | Double tagging goes on; every tool needs three readers. |
| **A+. Clean up values, not keys:** `de:urban`, `DEːurban`, `zone:maxspeed=DE:urban`, `zone:traffic=DE:zone30`, way by way. | Agreed in the 2023 thread: [Langlaeufer's table](https://community.openstreetmap.org/t/102689/5), and [Teddy73](https://community.openstreetmap.org/t/102689/8) offered to correct their own region. Helps every reader. | Does not touch the question of the keys. Cases such as `DE:zone` without a number need a person. |
| **B. A German recommendation for new edits:** kind of limit in `maxspeed:type`, data source in `source:maxspeed`, `zone:maxspeed` optional as zone membership. No mass edit. | Follows the UK model. Frees `source:` for its usual meaning. Fits what StreetComplete writes. Needs no vote outside Germany. | "`source:maxspeed` has twice the use in Germany." [ftrebien](https://community.openstreetmap.org/t/5115/64): redefining `source:maxspeed` would be the smaller change. [dieterdreist](https://community.openstreetmap.org/t/140035/5), who introduced the key, sees no problem to solve. Asked in 2023 in this form: [Langlaeufer](https://community.openstreetmap.org/t/102689/89), who prefers `maxspeed:type`, expected no agreement and wanted to wait for an international trend. |
| **C. Deprecate the kind-of-limit values in `source:maxspeed` worldwide**, move them to `maxspeed:type`. | The clean end state. [Tordanik](https://wiki.openstreetmap.org/wiki/Talk:Speed_limits) named it in 2013, [Fkv and Phobie](https://wiki.openstreetmap.org/wiki/Talk:Speed_limits) in 2014. | Needs an automated edit of probably more than a million ways. ["Deprecating is hard"](https://community.openstreetmap.org/t/140035/41). [InfosReseaux](https://community.openstreetmap.org/t/140035/32) rejects `:type` keys on principle. |
| **D. Deprecate `zone:maxspeed`.** | [Langläufer](https://community.openstreetmap.org/t/5115/39) and [Wolfbert](https://wiki.openstreetmap.org/wiki/Talk:Key:zone:maxspeed) call it superfluous; [TBKMrt](https://wiki.openstreetmap.org/wiki/Talk:Key:source:maxspeed) announced it in 2019 and nothing followed. | The sign-in-a-zone case, which several people from different countries defend (argument 1 below). Its use in Germany has grown by about 80 % since 2023. |

**Recommendation:** A for now, with A+ wherever someone has the time. If Tobias wants to move more, B, in the German forum, as a question about new edits and with what was missing in 2023: the numbers below, and the three facts (rule, area, evidence) kept apart from the start. Not D: it attacks the key with the strongest separate meaning, and would probably turn into a debate about argument 1. The word "deprecation" is best avoided; [a first reply in January 2026](https://community.openstreetmap.org/t/140035/2) already said it will not be possible for some time.

## The core: are the keys really interchangeable?

Each argument that more than one key is useful on the same way. "Holds" is my judgment.

### 1. A sign inside a zone

```
maxspeed=10
maxspeed:type=sign
zone:maxspeed=DE:30
zone:traffic=DE:rural
```

- **Said:** [Jofban](https://community.openstreetmap.org/t/133391/11) tags it this way: the way lies in a 30 zone, the limit comes from a sign. [Nadjita](https://community.openstreetmap.org/t/133430/2): roadworks inside a 30 zone are common. [dzamper](https://community.openstreetmap.org/t/133430/4) shows a Polish case, 20 at a speed bump in a 30 zone, where the zone goes on afterwards. [JeroenvanderGun](https://community.openstreetmap.org/t/133430/5) names Dutch cases (`maxspeed=50` with `maxspeed:type=sign` inside `zone:maxspeed=NL:60`, in `zone:traffic=NL:rural`) and quotes Belgian law, which provides for signs inside a zone. [Phobie](https://wiki.openstreetmap.org/wiki/Talk:Key:zone:maxspeed) would merge both other keys into `maxspeed:type`, but names this case as the reason to keep both facts. In the German thread of 2023 [Langlaeufer](https://community.openstreetmap.org/t/102689/21) brought 10 inside a 30 zone (level crossing, danger spot); [chris66](https://community.openstreetmap.org/t/102689/22): the zone is not cancelled by it. Langlaeufer had called `zone:maxspeed` superfluous in May 2023 and [concluded in October](https://community.openstreetmap.org/t/102689/91) that this case cannot do without it.
- **Measured:** 31 ways in Germany have a zone, `sign` and a limit below the zone's. Another 1,254 have a zone and `sign` with the *same* limit. Those mostly do not show this case but another reading of `sign`: the zone sign is a sign too.
- **Holds, and it is the strongest argument.** `maxspeed:type` can hold only one of the two facts. `maxspeed:type=sign;DE:zone30` would be possible, but no source recommends it and tools compare whole values. The case is real and rarely mapped. It justifies keeping `zone:maxspeed`; it does not justify it as the *only* tag of a zone.

### 2. A way in town with a signed limit

```
maxspeed=30
maxspeed:type=sign
zone:traffic=DE:urban
```

- **Said:** [dieterdreist](https://community.openstreetmap.org/t/133391/14): with either `source:maxspeed` or `maxspeed:type`, a sign hides the zone. [westnordost](https://community.openstreetmap.org/t/90611/32) made the same point in 2020. It matters for other rules: parking on priority roads ([mueschel](https://community.openstreetmap.org/t/133391/2)), fines ([dzamper](https://community.openstreetmap.org/t/133391/5)), and what would apply without the sign ([JeroenvanderGun](https://community.openstreetmap.org/t/133391/13)). [flohoff](https://community.openstreetmap.org/t/102689/20) used both keys to simulate a general limit of 30 in town: only ways with `maxspeed:type=DE:urban` change, signed ones keep their limit. The same holds for a signed 50 in town ([aixbrick](https://community.openstreetmap.org/t/102689/74)).
- **Measured:** 20 % of the German ways with `sign` (42,100 of 207,092) also have `zone:traffic`.
- **Holds, but for a fourth key.** `zone:traffic` answers it. It is no argument for `zone:maxspeed` or `source:maxspeed`.

### 3. Data source against kind of limit

```
maxspeed=40
maxspeed:type=sign
source:maxspeed=survey
```

- **Said:** this is the example on [Key:source](https://wiki.openstreetmap.org/wiki/Key:source). The UK agreed on it, according to [Key:source:maxspeed](https://wiki.openstreetmap.org/wiki/Key:source:maxspeed). [vanagaudi](https://community.openstreetmap.org/t/140035/20) and [campbelltree](https://community.openstreetmap.org/t/5115/62) want `source:` open for any source, such as a photo or a law. [Jonathan_Haas](https://community.openstreetmap.org/t/102689/96) gives the German example: a city's open data as the source, sign or `DE:urban` as the type. Against it: [dieterdreist](https://wiki.openstreetmap.org/wiki/Talk:Key:source:maxspeed) wrote in 2013 that the key had no other use when the page was set up, and that those who want a data source should use another key.
- **Measured:** about 1,500 of 719,981 German ways name a data source (872 `survey`, 87 `mapillary`).
- **Holds in principle, hardly used in Germany.** It is the best reason to prefer `maxspeed:type`. Counter-argument from 2013 and again [from 2023](https://community.openstreetmap.org/t/102689/98): the source belongs on the changeset, because on the way it goes stale with the next edit. westnordost adds an asymmetry: `source:maxspeed` can be derived from `maxspeed:type`, but not the other way round, because it may hold anything.

### 4. Zone as the rule, sign as the evidence

```
maxspeed=30
maxspeed:type=DE:zone30
source:maxspeed=sign
```

- **Said:** [Matija_Nalis](https://community.openstreetmap.org/t/140035/4): the type is the zone; the source can be the law alone, a sign or paint on the road. He gives [a German way](https://community.openstreetmap.org/t/140035/9) as a live example. [dieterdreist](https://community.openstreetmap.org/t/140035/19) disagrees about a similar pair (`source:maxspeed=DE:urban` with `maxspeed:type=DE:zone30`): inconsistent data, to be surveyed again.
- **Measured:** this is the most common differing pair by far, 5,018 ways. But 92 % of them (4,615) are in Baden-Württemberg, mostly in one area east of Stuttgart. It looks like the habit of a few mappers (inferred, the extract has no user names).
- **Holds logically, adds little.** In Germany a zone is always signed, so `sign` says nothing new there. It would matter in countries where a zone can exist by law without a sign.

### 5. A zone means more than a speed

- **Said:** `zone:maxspeed=DE:30` also means right before left and no mandatory cycle tracks ([OSM_RogerWilco](https://community.openstreetmap.org/t/5115/6)); the wiki pages repeat the cycle tracks. [Langlaeufer](https://community.openstreetmap.org/t/5115/7) and [rainerU](https://community.openstreetmap.org/t/5115/8): `maxspeed:type=DE:zone30` implies exactly the same. [Fkv](https://wiki.openstreetmap.org/wiki/Talk:Key:source:maxspeed) adds that these rules bind the authority that sets up a zone; a road user follows the signs.
- **Does not hold as a reason for a separate key.** It is a reason to tag the zone, with any of the three.
- **Near relative, said:** [flohoff](https://community.openstreetmap.org/t/102689/24) holds that `maxspeed=30`, `maxspeed:type=DE:zone30` and `zone:traffic=DE:urban` are three independent facts. [Mammi71](https://community.openstreetmap.org/t/102689/102) quotes § 45 (1c) StVO, by which 30 zones are set up in town. If that is complete, the third follows from the second in Germany; several people want it tagged anyway, to find signposting errors.

### 6. A legal zone against any other area with that limit (UK)

- **Said:** [SomeoneElse](https://community.openstreetmap.org/t/5115/42): in the UK a 20 mph *zone* and a 20 mph *limit* are legally different, and the two keys are [not analogous there](https://community.openstreetmap.org/t/5115/52). Asked about the German values, the same person agrees that `maxspeed:type=DE:zone30` [makes no difference](https://community.openstreetmap.org/t/5115/44).
- **The distinction holds, the key does not follow from it.** `GB:zone20` against `sign` says it. The wiki itself notes that UK zones are commonly tagged with `maxspeed:type=GB:zone20`.

### 7. A bicycle road inside a 30 zone

```
maxspeed=30
maxspeed:type=DE:bicycle_road
zone:maxspeed=DE:30
```

- **Said:** [limes11](https://community.openstreetmap.org/t/90611/38) reports that Osmose asks for the zone tag on such a way.
- **Measured:** 228 ways with `source:maxspeed=DE:bicycle_road` and 20 with `maxspeed:type=DE:bicycle_road` are also tagged as zone 30 (233 different ways).
- **Same structure as argument 1,** and in Germany more frequent: a special rule on the way, inside an area. Whether the zone legally continues through a bicycle road was not checked.

### 8. Redundancy as a check

- **Said:** [flohoff](https://community.openstreetmap.org/t/5115/30) found more than 18,600 maxspeed problems in North Rhine-Westfalia by comparing `maxspeed` with these keys. [dieterdreist](https://community.openstreetmap.org/t/5115/35) defends some redundancy in a crowd-sourced database. Against it: [IanH](https://community.openstreetmap.org/t/5115/34).
- **Holds for `maxspeed` plus one key,** not for two or three keys with the same meaning. Two of them with equal values is what the wiki and [Matija_Nalis](https://community.openstreetmap.org/t/140035/7) advise against.

**Together (judgment):** there are three separate facts: the *rule* that sets the limit on this way, the *area* it lies in, and the *evidence* of the mapper. `maxspeed:type` fits the first, `zone:maxspeed` (and `zone:traffic`) the second, `source:maxspeed` the third. Rule and area coincide on nearly every way in a zone, which is why the keys look redundant. They are redundant in most of the data, not in meaning.

## How the debate went

| When | What happened |
|---|---|
| 2009 | [Proposal:Trafficzone](https://wiki.openstreetmap.org/wiki/Proposal:Trafficzone) (`zone:traffic`), later abandoned. `source:maxspeed` gets its wiki page on 2009-11-03 by dieterdreist, for limits without a sign. |
| 2011 | `zone:maxspeed` gets its page (Phobie). In [his later account](https://wiki.openstreetmap.org/wiki/Talk:Speed_limits) it was invented because `source:` was meant for free text. |
| 2013 | `maxspeed:type` gets its page (Smsm1, UK). An edit dispute over both pages; [PeterIto](https://wiki.openstreetmap.org/wiki/Talk:Speed_limits) tries to settle it, Tordanik offers two ways out. No result. |
| 2014 | Phobie and Fkv want to rename `source:maxspeed` to `maxspeed:type`. Nothing follows. |
| from 2017 | StreetComplete chooses `maxspeed:type`. [The reason given](https://github.com/streetcomplete/StreetComplete/issues/492#issuecomment-326080750): a limit without a sign is no source. The author adds that this is not a call to deprecate the other key. German mappers [switch because of it](https://community.openstreetmap.org/t/90611/3). |
| 2015–2019 | SK53 records the UK agreement in the wiki; in 2017 [they dated it](https://github.com/streetcomplete/StreetComplete/issues/492) "some years ago" on talk-gb. In 2019 TBKMrt announces on a talk page that `zone:maxspeed` "is to be deprecated". |
| 2020 | [German thread](https://community.openstreetmap.org/t/90611): the opener wants `maxspeed:type` marked as deprecated in German. westnordost asks for support for `urban=yes/no` and `maxspeed:signed`. Neither happens. |
| 2022–2023 | [Main thread](https://community.openstreetmap.org/t/5115), first part. Langlaeufer concludes: `maxspeed:type` is best, `zone:maxspeed` superfluous. In 2023 the values `urban`, `rural` and `motorway` for Germany are removed from the wiki pages of `zone:maxspeed`. |
| Aug–Oct 2023 | [German cleanup thread](https://community.openstreetmap.org/t/102689) (aixbrick), 105 posts. Agreement on cleaning up values. Tobias asks for [a documented consensus, deprecations and a MapRoulette challenge](https://community.openstreetmap.org/t/102689/47) and drafts [a change to iD's tagging schema](https://github.com/openstreetmap/id-tagging-schema/pull/1024). On the key: Langlaeufer, Nadjita and others for `maxspeed:type`, [dieterdreist](https://community.openstreetmap.org/t/102689/52) asks whether the less used key should not be the one to go, [OSM_RogerWilco](https://community.openstreetmap.org/t/102689/58) keeps both. It ends without a decision. |
| 2025 | Tobias closes that draft: the long discussion found slightly different meanings everywhere, and deprecations are not a good place for such a cleanup. |
| 2025 | Mateusz_Konieczny asks about [`zone:traffic`](https://community.openstreetmap.org/t/133391) and [a sign in a zone](https://community.openstreetmap.org/t/133430) while looking at a speed limit overlay for StreetComplete. The answers confirm that both can be true at once. |
| 2026 | ftrebien asks to [deprecate one of the two](https://community.openstreetmap.org/t/140035). Answers: not possible soon, follow local practice. ftrebien ends up favouring `source:maxspeed`. |

**Camps today**

- *`maxspeed:type`:* Langlaeufer, Nadjita, Jofban, flohoff (switched from the other key), Phobie, the UK community, StreetComplete.
- *`source:maxspeed`:* dieterdreist, ftrebien, Herrieman.
- *Keep both:* OSM_RogerWilco. *Follow the region:* Matija_Nalis, and the English wiki.
- *Neither name is good:* InfosReseaux, and westnordost in 2020.

**Rough consensus:** the first two keys mean the same in practice; do not set both with equal values; always set a numeric `maxspeed` too (a minority around StreetComplete leaves it out); no mass edits. **No consensus:** which key should win.

## Wiki: English against German

| Topic | English | German |
|---|---|---|
| Recommendation | [maxspeed:type](https://wiki.openstreetmap.org/wiki/Key:maxspeed:type): `source:maxspeed` is the "simpler and more consistent" key in most regions; use what is common in the area, not both with equal values. [Key:maxspeed](https://wiki.openstreetmap.org/wiki/Key:maxspeed): no project-wide consensus. | [DE:Key:maxspeed](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed): `source:maxspeed` most common, `maxspeed:type` increasingly common because of StreetComplete. No "not both" advice. |
| `source:maxspeed` | [Page](https://wiki.openstreetmap.org/wiki/Key:source:maxspeed) for the kind of limit, with the UK exception. | [Page](https://wiki.openstreetmap.org/wiki/DE:Key:source:maxspeed) for the kind of limit, without the UK exception. |
| `maxspeed:type` | A rival way to say the same. | [Page](https://wiki.openstreetmap.org/wiki/DE:Key:maxspeed:type): not to be confused with `source:maxspeed`, which tells the information source. **This contradicts the German page of that key.** |
| A zone | [Key:maxspeed](https://wiki.openstreetmap.org/wiki/Key:maxspeed#Maxspeed_zones) shows `maxspeed:type=DE:zone30`, and `zone:maxspeed` as overlapping. | `source:maxspeed` in the general text, `zone:maxspeed` as a further way. |
| `zone:maxspeed` | [Page](https://wiki.openstreetmap.org/wiki/Key:zone:maxspeed) says Austria and Australia prefer other keys, and the UK commonly uses `maxspeed:type`. | [Page](https://wiki.openstreetmap.org/wiki/DE:Key:zone:maxspeed) only has the note for Austria. The `source:maxspeed` page calls the keys nearly identical and sees the advantage that `source` stays free for the mapper's source. |

None of the pages calls any of the three keys deprecated. The sentence "use whichever tag is more common in the editing area" is young: ftrebien added it on 2026-01-16, while taking part in both threads. The "simpler and more consistent" wording is older. The wiki therefore mirrors the dispute; it does not settle it.

## Tools

Read in source code on 2026-12-16 (measured), at the linked commits.

| Tool | `maxspeed:type` | `source:maxspeed` | `zone:maxspeed` | Writes |
|---|---|---|---|---|
| [StreetComplete](https://github.com/streetcomplete/StreetComplete/blob/3574168411e38aa3b5d01a309d3e55b3391e67a0/app/src/commonMain/kotlin/de/westnordost/streetcomplete/quests/max_speed/MaxSpeedAnswer.kt#L68-L109) | yes | yes | yes | **only `maxspeed:type`** |
| [iD's tagging schema](https://github.com/openstreetmap/id-tagging-schema/blob/93018393f17fa4d8d8bccc805a94a3dfb220e601/data/fields/maxspeed.json) | no | no | no | none |
| JOSM | ignored | [checks the values](https://github.com/JOSM/josm/blob/a755f8d7cc50c0c1e061cd2f854d680aed7997cf/src/org/openstreetmap/josm/data/validation/tests/Highways.java#L276-L299) | ignored | none |
| [Osmose](https://github.com/osm-fr/osmose-backend/blob/07bd27fa8c923cd52ca7eeff4eb58f07d3752ef7/plugins/TagFix_Maxspeed.py#L121) (speed check) | second | first | no | – |
| [OSRM](https://github.com/Project-OSRM/osrm-backend/blob/3954c37043fd3620f7282adcccfc621afecea829/profiles/lib/way_handlers.lua#L495) | yes | yes | no | – |
| GraphHopper, through [osm-legal-default-speeds](https://github.com/westnordost/osm-legal-default-speeds/blob/13cd3c43520b7f4c5691800d23d1c48d090169b7/demo/src/jsMain/resources/legal_default_speeds.json#L537) | in or out of town | in or out of town | in or out of town | – |
| [openrouteservice](https://github.com/GIScience/openrouteservice/blob/72d30dd2084708e26f5b52697a850ccb2e4865cf/ors-engine/src/main/java/org/heigit/ors/routing/graphhopper/extensions/flagencoders/SpeedLimitHandler.java#L65-L77) | no | no | yes, without `maxspeed` | – |
| [OsmAnd](https://github.com/osmandapp/OsmAnd-resources/blob/9a69c9a99d3785be455f4acdc7285b86d75c3819/obf_creation/rendering_types.xml#L632) (map data rules) | yes, without `maxspeed` | no | no | – |
| BRouter | no | no | known, unused in the five profiles checked | – |
| Valhalla, Organic Maps, CoMaps | no | no | no | – |
| TILDA (speed limit) | yes | yes, wins | yes | – |

- **Only one editor writes a key by itself, and it is `maxspeed:type`.** No tool checked writes `source:maxspeed` or `zone:maxspeed`; their growth comes from people typing and copying tags (inferred), and from editors that were not checked.
- **StreetComplete** [asks only](https://github.com/streetcomplete/StreetComplete/blob/3574168411e38aa3b5d01a309d3e55b3391e67a0/app/src/commonMain/kotlin/de/westnordost/streetcomplete/quests/max_speed/AddMaxSpeed.kt#L22-L34) when a way has none of the keys. It therefore never creates a conflict and never resolves one.
- **No tool needs two keys on one way.** With a numeric `maxspeed`, most routers do not look at the keys at all.
- **Tools do not agree on the winner:** TILDA and Osmose prefer `source:maxspeed`.
- Not checked: SCEE, Every Door, Vespucci, OsmAnd's app code.

## Numbers for Germany

Measured: Geofabrik extract of 2026-10-25, ways with `highway` and at least one of the keys, 1,202,709 ways. Spelling variants count as one (`DE:zone30`, `DE:zone:30`, `DE:30` in `zone:maxspeed`). The earlier zone counts were reproduced exactly.

### What mappers choose

Ways where exactly one of the keys holds a kind of limit (1,106,820):

| | `source:maxspeed` | `maxspeed:type` | `zone:maxspeed` |
|---|---:|---:|---:|
| all kinds | 630,848 (57 %) | 352,083 (32 %) | 123,889 (11 %) |
| zone 30 | 156,176 (40 %) | 120,862 (31 %) | 113,178 (29 %) |
| in town (`DE:urban`) | 225,510 (64 %) | 121,530 (34 %) | 7,322 (2 %) |
| `sign` | 125,548 (65 %) | 68,094 (35 %) | 8 |
| out of town (`DE:rural`) | 72,812 (68 %) | 33,659 (32 %) | 132 |
| motorway | 20,813 (86 %) | 3,434 (14 %) | 43 |

A further 18,163 ways have only `source:maxspeed=DE:zone` without a number; they are not in the zone 30 row. 91,499 ways (8 %) have more than one key, 31,718 of them all three.

### Where several keys are set, do they differ?

| Pair | Ways | Same | Different |
|---|---:|---:|---:|
| `maxspeed:type` and `source:maxspeed` | 63,390 | 56,021 (88 %) | 7,369 (12 %) |
| `source:maxspeed` and `zone:maxspeed` | 51,993 | 50,363 (97 %) | 1,630 (3 %) |
| `maxspeed:type` and `zone:maxspeed` | 39,552 | 38,958 (98.5 %) | 594 (1.5 %) |

Most common differing pairs:

| `maxspeed:type` | `source:maxspeed` | `zone:maxspeed` | Ways | Reading (judgment) |
|---|---|---|---:|---|
| zone 30 | sign | | 5,018 | argument 4, one region |
| | sign | zone 30 | 898 | `maxspeed=30` in 871: the zone sign read as a sign |
| sign | urban | | 574 | `maxspeed=50` in 462: a 50 sign in town, or an outdated value |
| urban | sign | | 361 | mixed, partly contradictory |
| sign | | zone 30 | 349 | `maxspeed=30` in 329, as above |
| | bicycle road | zone 30 | 228 | argument 7 |
| zone 30 | urban | | 212 | `maxspeed=50` in 165: one value is outdated |
| | urban | zone 30 | 205 | `maxspeed=50` in 84: one value is outdated |

**What this tests:** if the keys were used for different facts, they would differ often. They agree in 88 to 98.5 %, so mappers use them as synonyms. Most differences are another reading of `sign`, or outdated data. The case that needs two keys (argument 1) is 31 ways. This does not show how often the case exists on the ground, only that it is rarely tagged.

### What `source:maxspeed` holds

719,981 German roads have the key.

| Content | Ways | Share |
|---|---:|---:|
| a kind of limit, in a known spelling | 714,513 | 99.2 % |
| a sign, signals or a kind in another or combined form (`signals`, `DE:urban;sign`, `implicit`) | about 3,430 | 0.5 % |
| a data source (`survey`, `mapillary`, links, newspapers) | about 1,530 | 0.2 % |
| taken from the next section of the road, bare numbers, other text | about 520 | 0.1 % |

The last three rows were sorted by keyword, so they are approximate. On **railways** it is the other way round: about 21,200 of 22,300 ways have free text. This explains why taginfo lists thousands of distinct values; it counts roads and railways together. The earlier statement in our notes that the key is "mostly free text" is true for the number of distinct values, not for the number of roads.

### Regions

Share of the keys among ways with exactly one of them.

| State | zones: `source` / `type` / `zone` | other kinds: `source` / `type` |
|---|---|---|
| Nordrhein-Westfalen | 37 / 39 / 25 % | 46 / 53 % |
| Baden-Württemberg | 44 / 34 / 21 % | 75 / 23 % |
| Hessen | 60 / 18 / 22 % | 61 / 38 % |
| Bayern | 34 / 29 / 37 % | 77 / 22 % |
| Niedersachsen | 32 / 27 / 41 % | 50 / 49 % |
| Berlin | 34 / 29 / 38 % | 62 / 38 % |
| Rheinland-Pfalz | 40 / 31 / 29 % | 63 / 36 % |
| Brandenburg | 20 / 47 / 34 % | 27 / 72 % |
| Sachsen | 32 / 42 / 26 % | 53 / 46 % |
| Schleswig-Holstein | 18 / 25 / 57 % | 72 / 26 % |
| Sachsen-Anhalt | 55 / 23 / 22 % | 94 / 6 % |
| Thüringen | 38 / 34 / 28 % | 59 / 40 % |
| Mecklenburg-Vorpommern | 55 / 35 / 11 % | 65 / 29 % |
| Saarland | 66 / 29 / 6 % | 86 / 14 % |
| Hamburg | 22 / 54 / 25 % | 52 / 45 % |
| Bremen | 48 / 29 / 22 % | 58 / 42 % |

There is no German practice, only regional ones. Berlin is special: 81 % of its zone ways have more than one key (23,085 of 28,551).

### Trend

A single extract shows no trend. Two sources give one:

- **Germany:** [Langlaeufer's counts of May 2023](https://community.openstreetmap.org/t/5115/39) against this extract. `maxspeed:type=DE:zone30` 86,000 → 168,537 (+96 %); `zone:maxspeed=DE:30` 92,000 → 166,427 (+81 %); `source:maxspeed=DE:zone30` 106,000 → 166,213 (+57 %). `DE:urban`: type 61,000 → 133,321 (+119 %), source 156,000 → 238,032 (+53 %). The older counts may include objects without `highway`; the difference is small.
- **Worldwide:** [ftrebien](https://community.openstreetmap.org/t/5115/64) compared the taginfo history: both keys grow by about the same number each year, `maxspeed:type` was ahead only in 2018 and 2023, and only slightly. [Jofban](https://community.openstreetmap.org/t/5115/65) expects `maxspeed:type` to overtake in 5 or 6 years, but says this is a guess.

So `maxspeed:type` grows fastest in relative terms, `source:maxspeed` stays ahead, and no key is dying out. `zone:maxspeed` grows too, which speaks against calling it obsolete.

## What this means for Maid

- **Reading all three stays right,** whatever the community decides.
- **Writing `maxspeed:type` is defensible, but not because the use is equal.** That holds for zones only. The reasons that carry it: it can say every kind, it keeps `source:` free, StreetComplete writes it, and it grows fastest.
- **A conflict to know about:** the English wiki says to use the key that is common in the area. In Sachsen-Anhalt, Saarland, Bayern and Baden-Württemberg that is clearly `source:maxspeed` for limits other than zones. Maid's speed limit field removes the kind of limit from `source:maxspeed` when it writes `maxspeed:type`. Way by way and only when the mapper changes the value, this is what [Jofban](https://community.openstreetmap.org/t/140035/2) does by hand. Done in bulk it would be the mass retagging that the threads reject. There is a counter-position for editors: [westnordost](https://github.com/streetcomplete/StreetComplete/issues/4282#issuecomment-1552129756) wrote in 2023 that an editor should update the key that is already there as long as none is deprecated.
- **`zone:maxspeed` should survive an edit to `sign`, and it does.** When someone sets a signed limit on a way with `zone:maxspeed`, the zone may still be true. Mateusz_Konieczny asked exactly this for an editor; the answer was that zone and sign are [separate questions](https://community.openstreetmap.org/t/133430/6). Read in the code: the speed limit field does not touch `zone:maxspeed` (`MAXSPEED_KEYS` in `packages/maxspeed/src/tags.ts`), and a way with `sign` and `zone:maxspeed=DE:30` still counts as zone 30 (`zoneSignals` in `packages/module-traffic-sign-zones/src/signals.ts`).
- **Differing values are not always errors.** `maxspeed:type=sign` with `zone:maxspeed=DE:30` and a lower limit is valid and should not be reported.
- **Bicycle zone:** Maid writes `maxspeed:type=DE:bicycle_zone` since 2026-12-16, in line with its own rule, although the data have 462 ways with `source:maxspeed` against 2. With so few ways this sets a habit rather than breaking one.

## Open questions

- How often does a lower sign inside a zone exist on the ground? The data only show how often it is tagged.
- Who made the UK agreement, and how many took part? The wiki names a discussion on the mailing list talk-gb without a link; the original was not read.
- Does a bicycle road legally interrupt a 30 zone in Germany?
- Are the 4,615 ways in Baden-Württemberg the work of one mapper? That needs the object history.
- Would the German community answer option B today? In 2023 it did not. Since then `maxspeed:type` has grown faster, but `source:maxspeed` is still ahead.

## Method

Read in full: the threads [5115](https://community.openstreetmap.org/t/5115), [90611](https://community.openstreetmap.org/t/90611), [102689](https://community.openstreetmap.org/t/102689), [133391](https://community.openstreetmap.org/t/133391), [133430](https://community.openstreetmap.org/t/133430), [140035](https://community.openstreetmap.org/t/140035), and the wikitext of the pages named above with their talk pages. Read in parts that name the keys: Key:maxspeed, Key:source, Default speed limits and their talk pages, Proposal:Trafficzone. Thread [83851](https://community.openstreetmap.org/t/83851) (Brazil) was loaded but not evaluated. Every page was loaded once, one after another. Mailing lists were not read. Tools: source code and issues on GitHub. The counting scripts are not in the repo.
