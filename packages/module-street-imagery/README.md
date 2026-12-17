# Street-level images field (`@osm-editor-kit/maid-module-street-imagery`)

The photos module's part for image tags: a "Street-level images" field for `mapillary`, `panoramax` and their keys
(`cycleway:right:mapillary`, `source:traffic_sign:mapillary`, `mapillary:forward`…), and "Use" in the viewer's header.
The field follows the Radnetz fork (WORKDOC features 19 and 20), without infra3D.

## Using it in an editor's config

```ts
import { createPresets, withChanges } from '@osm-editor-kit/maid-presets'
import { defaultPresetData } from '@osm-editor-kit/maid-presets/default'
import { streetImagery, streetImageryPresetChanges } from '@osm-editor-kit/maid-module-street-imagery'

// in the modules list: streetImagery({ mapillaryToken }) already registers the field type
// in the config:
presets: createPresets(withChanges(defaultPresetData, streetImageryPresetChanges)),
```

Changes of several modules chain: `withChanges(withChanges(defaultPresetData, a), b)`. Each change applies to the lists the
presets show after the previous one.

## The field

- One field, id `mapillary` (it replaces the schema's identifier field, as in the fork), universal: "Add field" offers it
  for every feature and it shows once one of its keys has a value.
- A row per image key with a value (keys and labels: `image-keys.ts`). A value is one or more ids separated by `;`, shown as
  chips: the eye opens the photo in the viewer, × removes the id (the last one removes the tag).
- The input under a row adds an id or a link (`https://www.mapillary.com/app/?pKey=…`, `…/map/im/…`; Panoramax
  `#pic=…`). Enter or leaving the input adds it; an id already there is not added twice.
- The select at the bottom adds a row for a key without a value.
- The focused or clicked row is the suggested key of the viewer's "Use" menu.

## Use (the viewer's header)

"Use" in the viewer's header (`use-photo-menu.tsx`, choices in `use-photo.ts`) opens a flyout (Tobias, 2026-12-12: the
footer's "Use this photo" wrote through the field and so did nothing while the field was not on screen):

- **Copy photo id**: to the clipboard (`copyText` of maid-ui).
- **Add as a tag to the selected feature**: a row per key of the photo's provider: the field's offered keys (`mapillary`,
  `:forward`, `:backward`, the bike lane sides, the `source:…traffic_sign…` keys, as the Radnetz fork's image buttons),
  then any other image key the feature has. Choosing a key appends the id with `;`; on a key that has it (✓) it removes it again.
  One undo step each (`engine.changeTags`, annotated), written to the one selected feature, so the field need not be
  shown. Each row's tooltip says what the photo stands for there and what choosing it does. The row last focused in the
  field is outlined as the suggestion.
- **Shift and a click (or Shift+Enter) replaces** (Tobias, 2026-12-17): the photo becomes the key's only one, `7;8` → `42`,
  in one undo step; the same on every key and on "Save as evidence". A key without a value gets the photo as with a plain
  click; where the photo is the only one already, nothing changes (Shift never removes it). While Shift is held
  (`use-shift-held.ts`) the rows, the heading and the before/after box say so; the menu's foot names the key. Why Shift:
  Alt held starts a favourite, Ctrl+click is the context menu on a Mac, and Shift already varies a choice (Shift+Enter
  in the command palette). Browsers do nothing of their own with Shift on a button.
- With no, several or a read-only selection the menu says why and offers only the copy.

Another field can ask for the next photo as evidence: it sets a target with `setPhotoTarget` of maid-ui (the maxspeed
field's camera, for `source:traffic_sign:mapillary`). While it is set, the menu's first row says
"Save as evidence: …" and writes there, and the target is cleared after one photo. `showPhotoById` of maid-ui opens a photo by its id
from such a field (`photo-requests.tsx`, the same request as the field's eye).

## Requests

- Mapillary: one Graph API request per "show" click (`graph.mapillary.com`, `/images?ids=`), with the build's token.
  Nothing is requested on render, nothing in an automated browser (`navigator.webdriver`), nothing without a token.
- Panoramax: no request. "Show" is off for Panoramax ids.

## Open this place in

A row of links at the bottom of the photos panel (`openers.tsx`), apart from the photo settings: one link per street-level imagery service that
has images at the place, opened in a new tab: Mapillary, Panoramax, and the infra3D projects of the option
`infra3dProjects` (each only inside its `bbox`, with a lock: infra3D needs an account). As TILDA's street imagery
buttons (tilda-geo `StreetImageryControls.tsx`), with the package's location openers. Google Street View and Apple
Look Around are left out on purpose: their images may not be used for mapping (Tobias, 2026-12-08).

- **Place:** the selected feature (a node's location, a way's middle along its line, `openers-place.ts`; a relation's
  box middle), else the map's centre. The heading says which.
- **Mapillary** takes the panel's "Taken from" day (`photo_dates`) as `dateFrom`.
- **Requests:** none until the pointer or the focus reaches a link. Then Mapillary (with the build's token) is asked
  once for the nearest photo turned to the place; until the answer is there the plain link opens.
- **Apps:** every app with this module gets the links; `apps/maid-bicycle` adds infra3D Berlin.

## Command palette

`palette.ts`: a switch each for Panoramax, Mapillary and Mapillary's traffic signs, and the kind of photos. `PhotoUrlSync`
keeps what is shown in the store (`settings`), so a choice there is the same as one in the panel.

## Viewer, signs and colours

- **Viewer:** the package's `FloatingPhotoViewer` over the map (`viewer.tsx`, a `map.content` item), not the bottom dock
  any more (Tobias, 2026-11-12: the photo did not fit the dock's height and the map took the scroll). It is moved by its
  header, sized at its left edge, minimised, and remembers its place in the browser (`maid:photo-viewer`). Title: the
  provider or "Traffic sign"; then the info button (the details dialog, `photo-details.tsx`: the package's sections, with
  the photo id as a link to the provider plus a copy button, `CopyButton` of maid-ui), the link to the photo on the
  provider's site (with the viewer's view: a turned 360° photo opens turned the same way) and "Use".
- **Footer and attribution:** the viewer's own attribution in the image is hidden for Mapillary (`hideAttribution`); the
  footer is the attribution instead: date, how long ago, type, author, and Mapillary's logo linking to the photo, as
  Mapillary's terms ask for the logo and a link (mapillary.com/terms, section 11; checked 2026-12-12). Grey while the
  pointer is elsewhere, dark while it is over the viewer. The box is white in both themes; `street-imagery.css` keeps the
  dark-mode colours of the panel out of it (`.maid-photo-viewer`).
- **Sequence link:** the details show the sequence id without a link: no documented address of a whole sequence on
  mapillary.com was found (`sequencePageLink` in `links.ts` is the one place to add it).
- **Traffic signs:** iD's layer `mapillary-signs` (in `photo_overlay`), switched under Mapillary in the photos panel and
  independent of the photo layer. From the package (`mapillarySignsAdapter`, vector tiles from zoom 14; its dots have no
  colour), drawn as a black pin with a light edge whose tip is at the sign's place (`sign-pin.ts`), so that a sign seen in
  a photo differs from the bare signs of the map styles (tagged in OSM). A value without an icon gets the pin with an
  empty triangle. The icons (`sign-icons.ts`: the SVGs of `@rapideditor/mapillary_sprite_source` from jsDelivr, loaded on
  `styleimagemissing`). Chips filter by the package's sign groups (parking, bike, speed, access, other) with the count in
  view; the date filter applies as in iD (seen within the range). A click selects the sign (`selectedSign`, session
  only): the viewer shows the package's `MapillaryFeatureBar` (a button per capture day), opens the best photo of the
  newest day within the date filter, turns to the sign and outlines it; the map outlines its pin (`selected-sign.tsx`) and draws
  the line from the camera (`SelectedMapFeatureLayer`). Three Graph API requests per selected sign (the package's).
- **Colours:** by age (default: newer than 2 years, 2 to 4, older; the package's steps) or by type, stored only
  (`colorBy`). A legend with the count of photos in view. The date slider shows the photos in view as a chart
  (`capturedAt`, from the layers' queries: no request of its own) and its range in the heading.

## On the map: what a click picks

One rule for the click and the hover (`photo-pick.ts`, asked by MapView), top first:

1. a traffic sign (its pin, not the empty corners beside the tip), then the dot of a photo (1 px of tolerance with the mouse, 4 px with a finger);
2. notes, markers of modules, and every feature a click would pick, a read-only one included;
3. the ring of a 360° photo, the cone of a flat one, and the package's invisible target of 10 px around the dot.

So a click on a road beside a photo selects the road and keeps the open photo. Over open ground the ring and the cone
still pick the photo.

The photo a click would open is marked with a thin ring in the hover colour of the map (`photo-hover.tsx`), the same one
over its dot, its ring and its cone; a traffic sign gets an outline around its pin.

The ring is Maid's (`pano-ring.ts`, `pano-rings.tsx`): 7.5 px in radius at MapLibre zoom 17, 9.5 px from 18 on. The package
draws a disk of 17 to 24 px there and has no option for it; it gets no colour. Should the package get a size option, the
two files can go.

## URL and start

The photos' URL parameters use iD's names and formats (`url.ts`, `.reference/id/modules/renderer/photos.js`):

All four are declared in `setup` (`PHOTO_PARAM_DECLARATIONS`, `url.ts`) with their iD names and `history: 'replace'`.

- `photo_type`: `flat`, `panoramic` or both (`flat,panoramic`) for the photo kind. Always written, as before.
- `photo_overlay` (the providers on, `none` for none) and `photo_dates` (`from_to`, `_` for no limit): the URL is the live
  state and the stored choice is the default when the URL says nothing. Both leave the key out while the default is
  shown (iD does the same). A choice writes the URL and the store; a link writes the URL only.
- `photo` (the open photo, `provider/id`): live state, not stored. A photo opened or closed (map, viewer, viewer steps)
  is written to the URL; a link's photo opens once its provider is on. Only Mapillary can be opened by id, and only
  outside automated browsers; a Panoramax link's photo stays in the URL and the viewer says it cannot be opened. The photo
  itself is a query (`photo-query.ts`), keyed by provider and id; the store holds no photo, only the writer of the URL.

The writer is `PhotoUrlSync` (`shown.ts`), in the map's content from the start. Readers call `useShownPhotos(false)`
and `useOpenPhoto`, and use what they return; the store's fields are the stored choices, not what is shown. Actions
that open or close a photo, or switch a provider off, write the URL in the same event.
- `photo_username` is not here: Maid has no username filter.

## Gaps

- **Sign in the URL:** the selected sign is not in the URL (iD's Radnetz fork has `photo_sign`); a reload keeps the photo
  only.
- **Sign tagging:** the fork's buttons that write `traffic_sign`, `maxspeed` and `source:traffic_sign:mapillary` from a
  sign are not here yet (research: `docs/research/traffic-signs-mapillary.md`).
- **Key suggestion:** the menu lists every offered key; the fork offers the side keys only where the way has a bike lane or
  sidewalk on that side, and suggests by the photo's direction against the way. Here only the field's focused row is suggested.
- **Panoramax by id:** the package reads a Panoramax photo from its sequence; an id alone does not give it. "Show" is off.
- **Numbered keys:** the listed keys are the grammar without numbers (`mapillary:1` etc. are listed only as tags, and show
  when tagged). Years (`mapillary:2019`) and `mapillary:image` are not image keys here.
- **Not done:** thumbnails, the age and the username under each image, the external link per image, the "auto-show on select"
  (fork feature 19 part 2), and the field's row being steady across tag changes (the inspector's `Row.tsx` remounts the field
  when its values change, so focus in the input is lost after an add; adding the type to its steady list would keep it).

## Tests

`bun test packages/module-street-imagery`: the pick order (`photo-pick.test.ts`), the key grammar and labels, the id lists, the link parsing, the target rule, the
choices of "Use" (`use-photo.test.ts`), its labels with Shift (`use-photo-menu.test.tsx`), the links with a view, and the photo that "show" builds. The viewer's header, menu,
footer and details were checked in the dev server against the mock (2026-12-12); the clipboard there only with a stub.

`bun run check-photos` clicks on made-up photos in the browser (`made-up-photos.ts`: an automated browser gets no others), and
runs the "Use" menu on its own beside the map; the menu inside the viewer stays unchecked, since the viewer is off there.
