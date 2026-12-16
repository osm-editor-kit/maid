# Buttons in the sidebar

Which button a control in the inspector uses, and how it looks: one look per purpose (Tobias, 2026-12-10).

![Options in the dark sidebar](buttons/options-dark.png) ![Options in the light sidebar](buttons/options-light.png)

## The rules

1. **A button that picks a value is an option**: `FIELD_OPTION` from maid-ui, in a `FIELD_OPTION_GROUP` row.
   - One of a few (a radio): the group is a `radiogroup`, each option `role="radio"` with `aria-checked`. A plain
     radio field reuses `Radio.tsx` (arrow keys, tab stop).
   - Some of a set that can be on together (weekdays, "Checked"): `aria-pressed`.
   - Chosen: a blue tint with a 2 px blue ring, not a solid fill, so a row with Mo–Fr chosen stays calm.
   - Not tagged but understood (the speed a zone implies): `FIELD_OPTION_DEFAULT`, dashed blue. Several features
     with different values: `FIELD_OPTION_UNSET`, dashed grey, or `aria-pressed="mixed"`, a lighter ring. The list of
     traffic signs of several ways (`MixedSigns.tsx`) has whole rows with the same dashed edge: a click sets the value on all.
   - Choosing the chosen option again clears the value (`radioPick`; iD's radio does not).
   - A choice shown as a picture: `FIELD_OPTION_ICON`, square, in a grid. The picture fills it up to a 2 px edge,
     since the pictures are tall (Tobias, 2026-12-10).
2. **A button that does something in the field is an action, without a frame**: a "+" or an icon and a short text
   (`+ Time`, `Own rule`). It must not look like an option, since it chooses nothing.
3. **What acts on the whole field or card sits in its title line**: `FIELD_ROW_BUTTON` (raw text, add, info, edit,
   remove), revealed on hover.
4. **One primary action per box** ("Clean up", "Apply"): solid blue, white text, `font-medium`.
5. **Values already set are chips** (the Multi field, a list of signs, the photos of a sign): `FIELD_CHIP`, its
   buttons `FIELD_CHIP_BUTTON`.
6. **Toolbars are not fields**: the top bar, the map controls and segmented controls use `toolButtonTone`
   (`Toolbar.tsx`), grey when pressed. Not in a field.
7. **One height in a field: 32 px, 44 px on a coarse pointer** (`h-8 touch:h-11`) for options, inputs and the
   actions beside them (docs/research/mobile-touch-audit.md). Smaller only inside a chip.

## Where they are used (2026-12-10)

| Where | Rule |
| --- | --- |
| `ui` `Radio.tsx` (every radio field) | 1 |
| `module-maxspeed` `ChoiceChips.tsx`, rule cards (weekdays, "+ Time") | 1, 2 |
| `module-maxspeed` `SignPhoto.tsx` (photos of the sign) | 5 |
| `module-parking` `RestrictionField.tsx` (weekdays, add, remove) | 1, 2 |
| `module-parking` `QuickTags.tsx` (picture options per side) | 1 |
| `module-traffic-sign-zones` `ZonesSection.tsx`: the speed of a sign; "Apply" in the heading of each card | 1; 4 |
| `module-tilda` `TildaSection.tsx`: values, answers, "Change to", "Checked"; ✎ of a card; "Apply" | 1; 3; 4 |

![TILDA section, light](buttons/tilda-light.png) ![TILDA section, dark](buttons/tilda-dark.png)
![Parking quick tags, light](buttons/quicktags-light.png) ![Parking quick tags, dark](buttons/quicktags-dark.png)

## For agents

Pick the rule and import the constant it names from maid-ui. Do not write a new class string for an option. If no
rule fits, ask, and add the case here.
