# Hover and selection style: colour and form for every geometry

Research of 2026-12-10. Read-only: no code changed, no servers, no network. Paths are repo-relative. iD is read from `.reference/id`, Rapid from `.reference/rapid`. The numbers come from the scripts in [selection-style/](selection-style/) (`bun docs/research/selection-style/colours.ts`, `pair.ts`); the mocks are [selection-style/options.svg](selection-style/options.svg) and [selection-style/helpers.svg](selection-style/helpers.svg) (`bun docs/research/selection-style/mock.ts <out.svg>`, `helpers.ts <out.svg>`), drawn offline, not a screenshot of Maid.

## Summary

- **The problem is measured.** iD's hover and selection red `#f6634f` and iD's building outline `#e06e5f` are ΔE2000 **4.6** apart: next to each other they read as one colour (ΔE under ~5). The parking lens's "no stopping" red `#ff0000` is 11 (7 for deuteranopia). On a light base or light roofs the red reaches contrast 2.1–2.7 only.
- **No hue is free.** iD's road classes, the bike lens, the parking lens, the RdYlGn lens palette, the zone lens, Maid's previews (blue), relations (violet) and the edit diff (green, yellow, orange) together take every hue. Any colour collides with some lens line somewhere.
- **So the form has to carry the selection, and the colour only names it.** A ring with a gap around the feature, in two tones (a bright hue between two dark edges), drawn on top of every layer. The two tones give contrast ≥ 3.6 on every background tested; the gap keeps the feature and the lens lines inside it readable; on top, no lens can hide it.
- **Recommendation, taken: option C, cyan `#00e5ff` with a navy edge `#0b1f33`**, the same form for points, vertices, lines, areas and relation members; hover is the same ring, thinner. Cyan is ΔE ≥ 31 from Maid's preview blue and relation violet under every colour-vision type, 71 from iD buildings, and its nearest map colours are water areas (7.0) and the parking lens's "paid" light blue (1.9 for deuteranopia only). It follows the GIS convention (ArcGIS selects in cyan).
- **Decided by Tobias on 2026-12-10: cyan**, with no switch between options; a consistent look matters more here than matching iD. Helper lines get one style that reads on the lenses too: white on a navy casing instead of blue. The rules are in [docs/design/map-highlights.md](../design/map-highlights.md).

## 1. Inventory

### 1.1 Maid's highlight layers today

In stack order, bottom to top (`packages/renderer/src/layers.ts` unless named). "State" is MapLibre feature state on the data sources, or a `state` property on the `highlight` source.

| Layer | Geometry | Colour | Form | Trigger | Position |
|---|---|---|---|---|---|
| `focus-halo-areas`, `focus-halo` | area outline, line | violet `FOCUS` `#7c3aed`, 0.55 | blurred band 2.2× halo width | `focus`: the relation open beside the inspector | under the lines |
| `highlight-halo-areas` | area outline | red `HOVER` `#f6634f` (violet for related) | band `hw` wide; opacity selected 0.7, hover 0.4, related 0.6 | `selected`, `hover`, `related` | under the lines |
| `highlight-halo` | line | same | band; **0 when selected** (hotfix) | `hover`, `related` | under the lines |
| `edit-halo-areas`, `edit-halo` | area, line | iD diff: added `#85ff67`, retagged `#fcde5a`, moved `#ff7e2e` | band 0.6 | edits view | under the lines |
| lines, areas, casings | | iD style (`packages/style`) | | | |
| `highlight-halo-shape` | untagged shape node of the selection | red 0.7 | disc r 6/8 | selected shape point | above the lines |
| `highlight-vertex` | the selection's vertices | white, grey ring | dot r 2.5/3.5 | selection | above the lines |
| `highlight-halo-vertex` | vertex | red, opacity as above | disc r 6/8/12 under the vertex | `selected`, `hover`, `related` | under the vertex |
| `focus-halo-vertex` | vertex | violet, blurred | disc r 9/12/18 | `focus` | under the vertex |
| `edit-halo-vertex` | vertex | diff colours 0.8 | disc | edits view | under the vertex |
| `preview-glow` + `preview-line` | the selection after a command | white glow + red `#f6634f` dashed 2 px | dashed line | a command button is hovered | above vertices |
| `preview-mark-glow` + `preview-mark-line` | the part a command is about | white glow + blue `#2563eb` 5 px | band | same | above vertices |
| `preview-helper-glow` + `preview-helper-line` | a line a command would add | white glow + blue `#2b8ff0` dotted | dotted line | same | above vertices |
| `field-side-left/right`, `field-band`, `field-label` | the side or band of the focused field | blue `#2563eb` (`FIELD_BLUE`) | arrows 16 px off the way; band in metres | field focus or pointer (`field-overlay.ts`) | above vertices |
| `measure-*`, `guides`, `guides-label` | measurement, drawing guides | `#2b8ff0` dashed, label on blue | | tools | above vertices |
| `highlight-halo-points` | point dot, address dot | red, opacity as above | disc r 9 | `selected`, `hover`, `related` | under the dot |
| `focus-halo-points`, `focus-halo-pin` | point, pin head | violet, blurred | disc r 16 / 22 | `focus` | under the point |
| `edit-halo-points` | point | diff colours | disc r 9 | edits view | under the point |
| `highlight-shadow-plaque` | address plaque | red image (`PLAQUE_SHADOW`), 0.7 selected / 0.4 hover | box 8 px around the plaque | active source | under the plaque |
| `highlight-shadow-pin` | pin | red image (`PIN_SHADOW`, `SHADOW_COLOUR`) | pin outline stroked 16 px | active source | under the pin |
| `selection-outline-edge` + `selection-outline` (hotfix) | **selected lines only** | white 5 px 0.9 + red 2.5 px | ring with `line-gap-width` = casing + 16 px (min 20), round caps | `state: 'outline'` on the highlight source (`build.ts wayOutline`) | **on top of everything**, kept there by `SelectionOutline.tsx` on `styledata` |

Outside the renderer, the same colours appear in:

| Where | Colour | Use |
|---|---|---|
| `packages/shell/src/modules/relations-map-shapes.ts` `DEFAULT_COLOUR` | `#f6634f` | relation shapes on the map |
| `packages/module-levels/src/LevelExtrusion.tsx` `SELECTED_COLOUR` | `#f6634f` | the selected building in 3D |
| `packages/shell/src/images.ts` (via `SHADOW_COLOUR`) | `#f6634f` | the pin and plaque shadow images |
| `module-shapes` (room, rectangle, extrude, resize, cut, divide, handles), `module-reroute`, `RotateHandle.tsx`, `osm-lane-diagram`, `SidedField.tsx`, `ui/sheet/cell-look.ts`, `direction-images.ts` | `#2563eb` (and `#2b8ff0` for guides) | previews and handles of tools, the active field |
| `module-lanes` overlay `other`, `route-overview` `NEUTRAL` | `#7c3aed` | lanes of other ways, a route's neutral colour |
| `module-tasks` list `skipped` | `#2563eb` | a skipped task |

### 1.3 Helper lines and previews

| Helper | Where | Look today |
|---|---|---|
| Preview of a command's result ("make round", "square", "reverse", "straighten", move, rotate, …) while its button is hovered | `preview-glow` + `preview-line` | **red** `#f6634f` dashed 2 px (3 2) on a white glow: the selection colour, not blue |
| The part a command is about (delete segment, extract) | `preview-mark-*` | blue `#2563eb` band 5 px on a white glow |
| A line a command would add (sidewalk extract, `module-sidepaths/src/extract-merge.ts` `style: 'helper'`) | `preview-helper-*` | blue `#2b8ff0` dotted 4 px on a white glow |
| Constraint guides with a length label (drawing, ADR 0011) | `guides`, `guides-label` | `#2b8ff0` dashed 1.5 px, white text on blue |
| Measurement | `measure-*` | casing + line + label |
| Shape tools: extrude, resize, rectangle, room (`module-shapes`) | their own layers | `#2563eb` 2 px outline on the edge, fill `#93c5fd` at 0.3, white handles with a blue ring (`handle-images.ts`), guides as above |
| Cut, divide | `CutOnMap.tsx`, `DivideOnMap.tsx` | blue dashed 2 px, blue-ringed points |
| Rotate | `RotateHandle.tsx` | blue line and pivot |
| Reroute | `RerouteOnMap.tsx` | blue 6 px, snapped points blue, others grey |
| Field side and band | `field-side-*`, `field-band` | blue arrows 16 px off the way; band in metres |

So "make round" is the odd one: it previews in the selection colour. Every other helper is blue.

So Maid already has three signal families: **red = hover and selection** (iD), **blue = what an operation or field will do**, **violet = relations**. The new selection colour must stay apart from blue and violet as well as from the map.

### 1.2 Colours the map uses heavily

| Source | Colours |
|---|---|
| iD style (`packages/style/src/generated/id-rules.json`, from iD's CSS) | building `#e06e5f` (outline) and the same at 0.3 (fill); motorway `#cf2081`, trunk `#dd2f22`, primary `#f99806`, secondary `#f3f312`, tertiary `#fff9b3`, residential white; cycleway `#58a9ed`, bridleway `#e06d5f`, path brown `#70372f`; water `#77d3de`, grass `#8cd05f`, many greys |
| Bike lens (`module-bike-infrastructure/src/groups.ts`) | sidepath `#174ed9`, on the road `#0098f0`, shared `#e949ac` / `#f08ed5`, magenta `#c026d3`, violet `#a97bea` |
| Parking lens (`module-parking/src/lens/categories.ts`) | no stopping / restricted `#ff0000`, charging / disabled `#cd7f32`, paid `#87cefa`, time limit `#1e90ff`, free `#7fff00`, parked `#16a34a`, loading `#e0ffff`, kerb `#e6007e`, greys |
| Generic lenses (`module-lenses`) | RdYlGn `#a50026` … `#f46d43` … `#f6c700` … `#1a9850`, `#7b61ff`, `#2b6cb0` |
| Zones lens (`module-traffic-sign-zones`) | `#60a5fa`, `#1d4ed8`, `#f97316`, `#8b5cf6`, `#fee13a`, `#16a34a` |
| Buildings module | a ramp from `#ffd900` over `#ff5900` to `#b700ff` |
| Edits view | `#85ff67`, `#fcde5a`, `#ff7e2e` |

Every hue is in use: red, orange, yellow, green, cyan-ish blues, blue, violet, magenta. Only very bright cyan, white and black are rare as **line** colours (water is an area).

## 2. iD and Rapid

**iD** (SVG, `css/20_map.css`, `modes/select.js`): every feature has a `shadow` drawn **under** it, stroke `#f6634f`, opacity 0 at rest.

| Class | Lines (`path.shadow`, 16 px) | Points (`g.point .shadow`, 16 px stroke of the pin) | Vertices (`g.vertex .shadow`, disc) |
|---|---|---|---|
| `hover` | 0.4 | 0.5 | 0.5 |
| `related` (the parent way of a selected vertex) | 0.4 | 0.5 | 0.5 |
| `selected` | 0.7 | 0.7 | 0.7 |
| `selected-member` (deep members of a selected non-multipolygon relation) | yellow `#ffde70`, 0.95 | same | same |
| `highlighted` (hover on a list row, a menu item's related features) | blue `#7092ff`, 0.95 | same | `stroke-width: 7` |

iD tells hover from selection only by opacity, and uses **another hue** for "member of the selection" (yellow) and "pointed at in a list" (blue). The selection's vertices are drawn; a selected multipolygon gets `selected` on its member ways.

**Rapid** (WebGL, `modules/pixi/PixiFeatureLine.ts`, `PixiFeaturePoint.ts`, `PixiFeaturePolygon.ts`): hover is a yellow `0xffff00` glow filter around the feature; "highlight" is the same glow in `0x7092ff`; **selection is a dashed yellow outline 2 px around the feature's hit area, drawn in the `map-ui` halo layer on top of the data**. That is the form of Maid's hotfix, in yellow. Rapid's 3D map selects in cyan `#01d4fa` (`core/Map3dSystem.ts`).

**What Maid keeps for parity:**

- Hover and selection look alike, selection stronger. Members of a selected relation look related to the selection, not like it.
- The selection's vertices are shown; a selected vertex makes its parent way visible (`related`).
- The size of the signal: about 8 px around a feature (iD's 16 px stroke centred on it).
- Picking priority (`interactiveLayerIds`) and the edit-diff colours, unchanged.

**Where Maid may differ, and why:** iD draws the shadow under the data because iD has one style. Maid's lenses draw their own lines on and beside a way (sides, kerbs, lanes), which hide a shadow under it (issue FixMyBerlin/infravelo-radnetz#30). So the signal goes on top, like Rapid's; and because Maid's map carries more colours than iD's, the colour moves away from iD's building red.

## 3. Requirements for all options

1. **On top of every layer**, module and lens layers included, for every geometry. The mechanism exists: `SelectionOutline.tsx` keeps `SELECTION_OUTLINE_LAYER_IDS` last on every `styledata`. It grows to cover the point and vertex rings below; the `highlight` source gets the shapes (`build.ts`, as `wayOutline` does for lines).
2. **A ring with a gap, not a band:** the feature and the lens lines inside stay readable. MapLibre: `line-gap-width` for lines; a circle with transparent fill and a stroke for points and vertices; a line offset outside the outline for areas, so the edge stays sharp.
3. **Two tones:** the hue between two edges of a contrasting tone, so that one of the two parts contrasts with any background.
4. **Short ways:** the ring has a minimum size. A 6 m segment at Berlin's latitude is 4 px at OSM zoom 16, 8 px at 17, 33 px at 19; the hotfix's gap (casing + 16 px, at least 20 px) plus round caps makes a pill of at least 30 × 30 px around it, so even a 6 m segment is found at zoom 16 (see the left of every panel in the mock).
5. **Not interactive:** the ring layers stay out of `interactiveLayerIds`, so they never steal a click.
6. **Hover cheap:** hover changes on every pointer move. The ring for hover comes from the same highlight source write as the selection, or from feature state on a ring layer; both are one small source update, as today's `wayOutline`.

## 4. Options

All three share the form below; they differ in hue and edge. The mock shows them on four backgrounds.

![The three options on aerial imagery, a light base, the bike lens and the parking lens](selection-style/options.svg)

### The shared form

| State | Point (pin, dot, plaque) | Vertex | Line | Area (closed way, multipolygon) |
|---|---|---|---|---|
| **selected** | ring around the pin head (r = head + 4 px) or the dot (r 10); edge 1.25 + hue 2.5 + edge 1.25 px | ring r 9 (12 with icon) | ring with gap (casing + 16, min 20), round caps (today's hotfix) | a band **outside** the outline, 3 px off it, **mitred corners**, plus the vertices (`highlight-vertex`); the area's own edge stays visible and sharp |
| **hover** | the same ring, thin: edge 0.75 + hue 1.5, opacity 0.85 | same, thin | same, thin | band thin |
| **a shape tool runs** (extrude, resize, rectangle, room, cut, divide, rotate) | | the selection's vertices stay | | the band is hidden: the tool's own blue outline and handles mark the exact shape |
| **multi-selection** | each feature its own selected ring (as iD: no extra signal) | | | |
| **selected relation** (route, restriction, …) | its member ways, nodes and areas get the selected ring **dashed** (6 4), "part of what is selected", as iD's `selected-member` | | | |
| **selected multipolygon** | the outline of every outer and inner ring, solid (it is the selected area) | | | |
| **related** (a selected vertex's parent way; a row of the relation UI under the pointer) | the thin ring in violet `#7c3aed` | | | |
| **focus** (the relation open beside the inspector) | unchanged: the blurred violet glow under the members | | | |
| **preview, field, tool** | blue, as today; the one red preview (`preview-line`, below) turns blue | | | |

**Why the area band sits outside.** A first draft drew the band on the outline (5 px wide, centred). It hides the corner and the edge under 2.5 px of colour on each side, which makes it hard to place a corner exactly, for example when extruding a building (Tobias, 2026-12-10). Outside the outline with a gap, the building's own 1.5 px iD outline stays the exact edge, and mitred joins keep the band's corners square, so they point at the real corners. In MapLibre this is `line-offset` on the area's rings; the offset side depends on the ring's direction, so `build.ts` writes every ring of the outline shape in one orientation (outer rings one way, inner rings the other, so the band is outside the area and inside a hole). `line-join: miter` with a `line-miter-limit` of about 4, so very sharp corners fall back to bevel instead of spikes. While a shape tool runs, the tool owns the shape: the band goes, the tool's blue outline (2 px, on the edge) and its handles are the precise marks, as today.

The halos under the data (`highlight-halo*`, `highlight-shadow-*`) go away for hover and selection; the edit-diff and focus halos stay under the data.

### Option A: iD red, white edge (today's hotfix, extended)

Hue `#f6634f`, edge `#ffffff`. Maximum parity with iD's colour.

| Check | Result |
|---|---|
| iD buildings | ΔE **4.6**: the selected building is a red ring on a red outline (mock, bottom right). Fails. |
| Parking lens | "no stopping" `#ff0000` ΔE 11 (deutan 7); RdYlGn orange `#f46d43` 5.7 (deutan 2.2, tritan 1.8). Weak. |
| Bike lens | clear of the blues; pink shared `#e949ac` far enough. OK. |
| Contrast, best of hue and edge | aerial dark 13.7, roofs 4.6, **light aerial 2.1, light base 2.7, building fill 1.9**: red and white are both light. Fails on light ground. |
| Maid's own signals | preview blue ΔE 47, relation violet 45: OK. |

Variant A′, red with a **dark** edge, fixes the contrast (≥ 3.6 everywhere, like B and C) but not the collision with buildings and the parking reds.

### Option B: signal yellow, dark edge (Rapid's lineage)

Hue `#ffd60a`, edge `#1b1b1b`.

| Check | Result |
|---|---|
| iD buildings | ΔE 45 (deutan 23). Good. |
| Parking lens | "free" `#7fff00` ΔE **1.0 for deuteranopia** (normal vision well apart). |
| Other lenses | RdYlGn yellow `#f6c700` and zones yellow `#fee13a` ΔE **3.8**; edit "retagged" `#fcde5a` 5.1; iD secondary road `#f3f312` close too. Yellow is a common **line** colour on the map, which is what the ring sits next to. |
| Contrast, best of hue and edge | ≥ 3.7 everywhere (aerial dark 9.7, light base 15.0, building fill 10.7). |
| Maid's own signals | preview blue ΔE 76, relation 84; ≥ 42 under every CVD type. Best of the three. |

Familiar to Rapid users. Collides with iD's secondary roads and the yellow lens categories.

### Option C: cyan, navy edge (recommended)

Hue `#00e5ff`, edge `#0b1f33`.

| Check | Result |
|---|---|
| iD buildings | ΔE 71 (≥ 39 under every CVD type). Good. |
| Parking lens | "paid" `#87cefa` ΔE 13 normal, **1.9 for deuteranopia**. The only close lens line. |
| Other map colours | iD water `#77d3de` ΔE 7.0, but water is an area fill, and the ring is a line with a dark edge. Bike blues `#0098f0`, `#174ed9`, iD cycleway `#58a9ed`: not among the three nearest (ΔE > 13). |
| Contrast, best of hue and edge | ≥ 3.6 everywhere (aerial dark 8.9, light aerial 8.0, light base 14.5, building fill 10.3). |
| Maid's own signals | preview blue ΔE 44, relation 52; ≥ 31 under every CVD type. |

Cyan is the colour least used for lines on Maid's maps; GIS users know it as "selected" (ArcGIS). It is next to the preview blue in hue but far in lightness, and the form differs (preview: dashed or a band on the way; selection: a ring around it).

### Side by side

| | A iD red | B yellow | C cyan |
|---|---|---|---|
| ΔE to iD buildings (normal / worst CVD) | **4.6 / 3.1** | 45 / 23 | 71 / 39 |
| Nearest lens line (worst CVD) | RdYlGn orange 1.8 | parking free 1.0 | parking paid 1.9 |
| Nearest lens line (normal) | building 4.6 | lens yellow 3.8 | iD water 7.0 |
| Min contrast hue-or-edge, 6 backgrounds | **1.9** | 3.7 | 3.6 |
| ΔE to preview blue / relation violet (worst CVD) | 47 / 40 | 52 / 42 | 31 / 31 |
| Parity | colour as iD | colour as Rapid | neither (form as Rapid) |

### Relations and helpers with option C

![Option C with the area band, a shape tool, the "make round" preview, the sidewalk helpers and relations](selection-style/helpers.svg)

1. A selected building: the band on the edge hides the corners; outside it, the edge stays sharp.
2. Extrude running: the band is off, the tool's blue outline, handles and guides are the precise marks.
3. "Make round": today the result previews in red dashed, the colour of the selection; proposed in the blue of all other previews, so the rule is simple: **cyan = what is selected, blue = what a command or tool would do, violet = relation**.
4. Sidewalk extract: the selected road's ring, the blue mark on it and the blue dotted helpers beside it do not mix.
5. A selected route relation: its member ways, nodes and areas get the **dashed** ring; a selected multipolygon gets the solid band on all its rings, since it is the selected area.
6. A relation open in the inspector: the blurred violet focus glow under its members (as today), and the member under the pointer in the member list as a thin violet ring on top.

Two more findings, apart from the choice:

- **Relation violet and preview blue are the same colour for deuteranopia** (ΔE 1; protanopia 5). Today their forms differ (blurred glow and narrow halo against dashed line and band), which must stay so; the plan keeps related as a thin ring and focus as a blurred glow.
- iD's `highlighted` blue `#7092ff` (pointing at a list row) and Maid's preview blue are close; Maid uses violet for that role instead. No change proposed.

## 5. Recommendation

**Option C.** It is the only one that clears the iD buildings, the bike lens and the yellow lens categories together, keeps contrast on every background through the navy edge, and stays far from Maid's own blue and violet under every colour-vision type. Its one weakness, the parking "paid" light blue for deuteranopia, is a lens line along the kerb; the ring is around the way with a dark edge, so the form tells them apart.

The form is the bigger change, and it is the same for all three options: one ring, on top, for every geometry; thin for hover, full for selection, dashed for members of a selected relation, violet for related.

If Tobias weighs parity with iD highest, take **A′** (iD red with the navy edge): it fixes the contrast, keeps iD's colour and leaves only the building collision, which the ring's gap reduces (the ring sits beside the building outline, not on it, for lines; for areas it is on it).

## 6. Build plan

Each step is about an hour and ends with something to look at. All steps run `bun run check` and the browser checks named; screenshots with `bun tools/bench/shot.ts maid <scene> [zoom]`.

1. **Cyan as the one colour.** *Done on 2026-12-10, not committed:* `HOVER` `#00e5ff` and `HOVER_EDGE` `#0b1f33` in `layers.ts` (halos, `SHADOW_COLOUR` for the pin and plaque shadows, the outline of lines), the 3D selection in `LevelExtrusion.tsx`. The switch between options that was tried first was removed (Tobias: the decision is made).
   Left for later: the route default colour in `relations-map-shapes.ts` (a route colour, not a selection) and `preview-line`, which moves to the helper style.
2. **Lines: two tones and hover on top.** `selectionOutlineLayers` gets the edge-hue-edge ring (three line layers, as the mock) and a thin hover ring; `wayOutline` writes the hovered way too (`state: 'outline-hover'`); the hover halo under lines goes. Look at: hover and select a 6 m segment and a long road at zoom 16–19 in a lens. Check: `check-interactions`, `check-edit`, `bench-edit` (hover must not cost frame time).
3. **Points and vertices on top.** The highlight source gets a point per selected or hovered vertex, dot and pin (with its head offset, `circle-translate` as `focus-halo-pin`); two circle layers (edge, hue; no fill) join `SELECTION_OUTLINE_LAYER_IDS`; `highlight-halo-vertex`, `highlight-halo-points`, `highlight-halo-shape`, `highlight-shadow-pin`, `highlight-shadow-plaque` drop hover and selection. Look at: a crossing vertex under the bike lens, a pin in a row of pins, an address plaque. Check: `check-interactions`, `check-render`.
4. **Areas and multipolygons.** The band of a selected or hovered area (all outer and inner rings) on top, outside the outline (`line-offset`, rings written in one orientation by `build.ts`, unit test for the orientation), `line-join: miter`; the selection's vertices stay; the band is hidden while a `module-shapes` tool or rotate runs. Look at: a building on aerial and on the light base, its corners at zoom 20; extrude a building; a multipolygon with an inner ring. Check: `check-render` on `dense` and `indoor`, the shape tool checks.
5. **Relations.** Members of a selected relation get the dashed ring (`line-dasharray` on the hue layer; dashed circle for nodes); `related` becomes the thin violet ring on top; `focus` stays the glow under. Look at: a bus route and a turn restriction selected (`relations` scene), a member row hovered in the relation inspector. Check: `check-relations` (or the relation checks in `tools/checks/README.md`).
6. **Helpers and clean-up.** The helper lines move to the style of [docs/design/map-highlights.md](../design/map-highlights.md) (white on navy; `preview-line`, `preview-mark-*`, `preview-helper-*`, guides, measurement, field sides, `module-shapes`, rotate, reroute), with a test against blue and red hex values in module layers; remove the dead halo code; update the `check-render` references (`check-render-save`). Probably two steps of an hour. Look at: the final look across `small`, `dense`, `relations`, `bicycle`, parking.

## 7. What Tobias should look at to decide

1. The mock [selection-style/options.svg](selection-style/options.svg): the selected building in row A (red on red), the light base column (A's ring nearly vanishes), the parking column (B and C next to the lens lines). Then [selection-style/helpers.svg](selection-style/helpers.svg): whether the outside band keeps building corners precise enough for extruding, and whether "make round" in blue reads right.
2. Cyan on his own aerial imagery (a person may load imagery; automation uses the mock), in iD style, bike lens and parking lens, at zoom 16 and 19.
3. One question to settle: is a colour different from iD's acceptable for Maid's selection (the AGENTS.md rule "when in doubt, follow iD"), given that the lenses are why Maid differs? If not, A′.
