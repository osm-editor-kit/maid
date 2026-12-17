# Map highlights: selection, hover, relations, helpers

What Maid draws on top of the data. Decided by Tobias on 2026-12-10: the selection is cyan, and a consistent look matters more than matching iD. Options and measurements: [docs/research/selection-style.md](../research/selection-style.md).

## Three families

| Family | Colour | Form |
|---|---|---|
| **Selection and hover** | cyan `#00e5ff` between navy edges `#0b1f33` | an outline around the feature, on top of every layer |
| **Relation** | violet `#7c3aed` | a blurred glow under the members of the open relation; a thin halo for a member under the pointer (`related`) |
| **Helper** | white `#ffffff` on a navy casing `#0b1f33` | a line on the geometry |

No family uses red, blue or yellow: the lenses and iD's styles use them for data. The edit diff and the lenses' colours are data, not highlights.

## Selection and hover

Code: `selectionOutlineLayers` in `packages/renderer/src/layers.ts` (kept on top by `SelectionOutline.tsx`), the features from `selection-shape.ts`.

- **Line:** a ring around the way, the casing plus 8 px on each side, at least 20 px wide, round caps.
- **Area** (also a selected multipolygon): a band 3 px outside the edge, mitred corners. The edge itself stays sharp for placing corners. Hidden while a shape tool runs; the tool marks the shape.
- **Vertex, dot:** a ring.
- **Pin:** a ring along the pin's shape, tip included (image `PIN_OUTLINE`, `packages/shell/src/images.ts`).
- **Hover:** the selection's outline at the same place, at half opacity. A click only makes it stronger.
- **3D view:** the selected building is cyan (`module-levels` `LevelExtrusion.tsx`).

Open: the address plaque still has a cyan shadow instead of an outline.

## Helpers

One style for all helpers, above the data and the lenses, under the selection, never hit by the pointer. Constants: `HELPER_COLOUR`, `HIGHLIGHT_EDGE`, `HELPER_CASING_PAD`, `HELPER_FILL_OPACITY` in the renderer; modules import them, they write no hex values.

| Type | Use | Look |
|---|---|---|
| **Proposed** | what a command or tool would make (make round, square, move, a sidewalk extract would add, a cut or divide line, a rerouted route) | white 3 px, dashes 8 5, casing 6 px |
| **Mark** | the part a command is about (the segment delete segment removes) | white 5 px, casing 9 px |
| **Guide** | constraint lines, measurement | white 1.5–2 px, dashed, casing |
| **Tool outline** | extrude, resize, rectangle, room | white 2 px, mitred, casing 5 px, fill white 0.15 |
| **Handle** | a corner, an edge, a pivot | white disc with a navy ring |
| **Label** | a length, a field's name | white text, navy halo |
| **Field side** | the side of the way a field is about | the dashed line of Proposed beside the way, with arrows pointing away from it |

Why white: it is the only colour far from every lens colour (ΔE > 11); the old blue was ΔE 7 from the bike lens's sidepath blue and ΔE 1.4 from the parking lens's time-limit blue. The navy casing makes it read on light ground and sets it apart from iD's white sidewalk dashes.

![Helper lines on the bike lens: the old blue and white on navy](map-highlights/helpers-on-bike-lens.svg)

Where: `preview-*`, `guides*`, `measure-*`, `field-*` in `layers.ts` and the arrow in `direction-images.ts`; the tools in `module-shapes`; `RotateHandle.tsx`; `module-reroute` `RerouteOnMap.tsx`.

Open: the cut line (`CutOnMap`, orange), a room that cannot be placed (`RoomOnMap`, red, a warning), the reroute's states (`RerouteOnMap`: orange gap, green route, amber point). Missing: a test that fails on `#2563eb`, `#2b8ff0` or `#f6634f` in a helper layer.

Not this style: highlights in the sidebar (lane diagram, sheet cell), where blue is the UI's focus colour.

### Field side

Decided by Tobias on 2026-12-17. Numbers and shapes: `packages/renderer/src/field-side.ts`, shared by the map and the sidebar.

- **Place:** outside the selection's ring, 2 px free. The offset grows with the road's casing. On the ring the arrows were lost.
- **Form:** white 3 px, dashes 8 5, casing 6 px; an arrow 16 px wide and 15 px long every 80 px. The broad head says "this side", not a riding direction.
- **Every way has it,** bent or closed. There is no rule that hides it: a mark that is missing without a reason looks broken.
- **Shown** while the pointer is on the field (title, "Left" and "Right", the space around them, the buttons, the input) or the input has the focus, dropdown included. The title over a column means that side; a sub row's name means both.
- **Pointer against focus:** the newer one counts, and one with nothing to show is passed over (`field-focus.ts`). Between the field list and the rest of the sidebar (modules' sections, the tags sheet) the newer request is shown, and neither takes away the other's (`withOverlayRequest`).
- **In the title line** (`SidePiece`, 24 px): the way as a grey arrow in its drawing direction, beside it the same dashed line and arrow, turned as on the map.
