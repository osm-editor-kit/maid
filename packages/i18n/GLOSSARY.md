# Glossary: English and German

The words Maid uses for the same thing everywhere, in English (the base language) and German. Every message file
(`packages/i18n/messages`, each package's `messages/`) follows it. Decided on 2026-12-02 from the German Maid already
had and iD's German translation (`dist/locales/de.min.json` of the pinned iD in `.reference/id`).

**Rule:** where iD's German has a text for the same thing (an operation, a validation, a filter), take it, with the
words of this table. Where Maid deliberately differs from iD, the table says so. A new word goes into the table first.

## Style

- German speaks to the mapper with **"Du"** (informal, as iD's German), capitalised only at a sentence start: "du", "dein".
- Buttons and menu items are short verbs or nouns as in iD: "Löschen", "Teilen", "Rechtwinklig machen".
- Undo texts (the annotation of an edit) are past participles without a subject and without a full stop, as the English: "Linie geteilt", "Punkt gelöscht".
  English keeps its form: "Split a line".
- Keep OSM keys, values and ids as they are, in code font where the UI has it: `highway=service`, `w123`.
- Product and service names are not translated: OpenStreetMap, OSM, iD, Rapid, MapRoulette, Mapillary, Panoramax,
  Overpass, Nominatim, OSMCha, TILDA, Tasking Manager, Wikidata, Wikipedia.
- Quotation marks in German: „…“. Ellipsis: "…". Units with a narrow space where the UI has one: "5 m".

## Words

| English | German | Note |
| --- | --- | --- |
| feature | Objekt | any OSM thing the mapper sees; plural "Objekte" |
| element (OSM data type) | Element | only where the data type is meant (`node`, `way`, `relation`) |
| node | Knoten | the OSM data type |
| vertex | Stützpunkt | a node of a way (iD's German says "Punkt"; Maid keeps them apart) |
| point | Punkt | a node on its own, the geometry |
| way | Weg | the OSM data type; in iD's validation texts "Weg" too ("Kreuzende Wege") |
| line | Linie | the geometry |
| area | Fläche | the geometry |
| multipolygon | Multipolygon | |
| relation | Relation | |
| member | Mitglied | |
| role | Rolle | |
| tag | Tag | iD's German says "Eigenschaft"; Maid keeps "Tag", as mappers say it |
| key / value | Schlüssel / Wert | |
| preset, feature type | Objekttyp | "Vorlage" only for a favourite or a tag template |
| field | Feld | |
| changeset | Changeset | plural "Changesets"; "Änderungssatz" is not used |
| changeset comment | Changeset-Kommentar | |
| edit, change | Änderung | |
| save / upload | Speichern / Hochladen | the top bar says "Speichern" |
| log in / log out | Anmelden / Abmelden | |
| undo / redo | Rückgängig / Wiederholen | |
| issue | Problem | |
| warning / error | Warnung / Fehler | |
| fix (of an issue) | Lösung | a button that fixes: a verb ("Objekte verbinden") |
| validation rule | Prüfregel | |
| map data | Kartendaten | |
| data layer | Datenebene | |
| background (imagery) | Hintergrund | iD's German says "Bildmaterial"; Maid keeps "Hintergrund" |
| imagery | Luftbilder | for aerial imagery; street-level: "Straßenfotos" |
| street-level images | Straßenfotos | |
| overlay | Überlagerung | |
| filter | Filter | |
| command palette | Befehlspalette | the box of Ctrl/Cmd+K; its rows are "Befehle" |
| level (indoor, `level=*`) | Ebene | as in "Ebene 2" |
| lens | Linse | Maid's colour views of a theme |
| note (OSM note) | Hinweis | as iD's German |
| task / task list | Aufgabe / Aufgabenliste | also a Tasking Manager task and a MapRoulette task (Tobias, 2026-12-04) |
| challenge (MapRoulette) | Challenge | MapRoulette's word |
| selection / select | Auswahl / auswählen | |
| inspector (side panel) | Seitenleiste | not named in texts if avoidable |
| edit menu | Bearbeitungsmenü | |
| junction | Kreuzung | road junction; "Verbindung" where two ways are joined |
| connect / disconnect | verbinden / trennen | |
| merge | vereinigen | as iD's German ("Vereinigen") |
| split | teilen | |
| extract | entnehmen | as iD's German |
| continue (a line) | fortsetzen | |
| reverse | umdrehen | "Richtung umdrehen" |
| square (corners) | rechtwinklig machen | |
| circularize | kreisförmig machen | |
| straighten | begradigen | |
| reflect long / short | an langer / kurzer Achse spiegeln | |
| downgrade | herabstufen | |
| one-way | Einbahnstraße / Einbahn- | "Einbahnweg" for paths |
| sidewalk | Gehweg | |
| cycleway, bike lane | Radweg, Radfahrstreifen | advisory lane: "Schutzstreifen" |
| sidepath | straßenbegleitender Weg | |
| lane | Fahrstreifen | the German traffic term; "Spur" in plain speech only |
| turn restriction | Abbiegebeschränkung | |
| street parking | Straßenparken | |
| route (relation) | Route | |
| boundary | Grenze | |
| landuse | Flächennutzung | |
| building / building part | Gebäude / Gebäudeteil | |
| entrance | Eingang | |
| surface / smoothness | Oberfläche / Befahrbarkeit | |
| grade (climbing) | Schwierigkeitsgrad | |
| crag / boulder | Klettergebiet (Fels) / Boulder | |
| traffic sign | Verkehrszeichen | the StVO term; the schema's "Verkehrsschild" is corrected in `packages/presets/src/translations.ts` (Tobias, 2026-12-04) |
| key names (Ctrl, Shift, Delete) | Strg, Umschalt, Entf | as German keyboards print them (`keyName` in `packages/ui`); Apple devices show ⌘ ⌥ ⇧ (Tobias, 2026-12-04) |
| fairway / green / tee / bunker | Fairway / Grün / Abschlag / Bunker | golf terms as German golfers use them |

## What stays English

- OSM keys, values, roles and relation types (`outer`, `forward`, `route=bicycle`).
- Texts that come from another project in its own language: a task file's titles, a MapRoulette challenge's
  instructions, a note's comments.
- The preset names and fields of the tagging schema come from its own translations (`packages/presets`), not from here;
  where Maid adds a field, it follows this table.
