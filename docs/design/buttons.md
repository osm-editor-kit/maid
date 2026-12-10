# Buttons in the sidebar

Which button a control in the inspector uses, and how it looks. Asked by Tobias on 2026-12-10: the "Structure" field
and the speed limit field had two different looks for the same thing, picking a value.

![Options in the dark sidebar](buttons/options-dark.png) ![Options in the light sidebar](buttons/options-light.png)

## The rules

1. **A button that picks a value is an option**: `FIELD_OPTION` from maid-ui, in a `FIELD_OPTION_GROUP` row.
   - One of a few (a radio): the group is a `radiogroup`, each option `role="radio"` with `aria-checked` (`Radio.tsx`
     does this with arrow keys and the tab stop; reuse it where the field is a plain radio).
   - Some of a set that can be on together (weekdays, both directions): each option has `aria-pressed`.
   - Chosen: a blue tint with a 2 px blue ring, in light and dark. Not a solid fill: a row with Mo–Fr chosen stays
     calm, and blue stays the one colour for "this is set" (the field's dashed default, the focus ring).
   - Not tagged but understood (the speed a zone implies): `FIELD_OPTION_DEFAULT`, dashed blue, not chosen.
     Several features with different values: `FIELD_OPTION_UNSET`, dashed grey.
   - Choosing the chosen option again clears the value (iD's radio does not; Maid's does, `radioPick`).
2. **A button that does something in the field is an action, without a frame**: a "+" or an icon and a short text
   (`+ Time`, `Own rule`), the field's `BUTTON` constants. It must not look like an option, since it chooses nothing.
3. **What acts on the whole field sits in its title line**: the icon buttons `FIELD_ROW_BUTTON` (raw text toggle,
   add, info, notes, remove), revealed on hover like the other title buttons.
4. **One primary action per box** ("Clean up", "Apply"): solid blue, white text, `font-medium`.
5. **Values already set in a box of chips** (the Multi field, a list of signs, the photos of a sign) are `FIELD_CHIP`:
   values with a remove button, not options. The small buttons inside a chip are `FIELD_CHIP_BUTTON`.
6. **Toolbars are not fields**: the top bar, the map controls and segmented controls use `toolButtonTone`
   (`Toolbar.tsx`), grey when pressed. Do not use it in a field.
7. **One height in a field: 32 px, 44 px on a coarse pointer** (`h-8 touch:h-11`), for options, text inputs, the
   time field and the actions beside them, so a row lines up and a finger hits it (docs/research/mobile-touch-audit.md).
   No 24 px controls in a field.

## Where they are used (2026-12-10)

| Where | What | Rule |
| --- | --- | --- |
| `ui` `Radio.tsx` (Structure, Wheelchair, every radio field) | options, `aria-checked` | 1 |
| `module-maxspeed` `ChoiceChips.tsx` (speed, reason) | options, default dashed | 1 |
| `module-maxspeed` rule cards (weekdays) | options, `aria-pressed` | 1, 7 |
| `module-maxspeed` "+ Time", suggestions after "+" | actions and options | 2, 1 |
| `module-parking` `RestrictionField.tsx` (weekdays, add, remove) | options, actions | 1, 2 |
| `module-tilda` `TildaSection.tsx` "Change to" (kind's options, a planned tag's choices) | options, `aria-checked` in a `radiogroup` | 1, 7 |
| `module-tilda` answers of a question, values of a missing tag, oneway with arrow | options, not chosen (a click writes the tag) | 1, 7 |
| `module-tilda` "✓ Checked", "Verified", "No footway" | options, `aria-pressed` | 1, 7 |
| `module-tilda` ✎ of a card ("Change the category") | title line icon button, blue while open | 3 |
| `module-tilda` "Apply" | the box's primary action | 4, 7 |
| `module-maxspeed` `SignPhoto.tsx` photos of the sign (show, remove) | chips, `FIELD_CHIP_BUTTON` inside | 5 |

![TILDA section, light](buttons/tilda-light.png) ![TILDA section, dark](buttons/tilda-dark.png)
![Photos of the sign as chips](buttons/sign-photo-light.png)

"✓ Checked" was green before 2026-12-10; it is blue now like every chosen option. The row's state mark (✓ in green)
still says that the row is done.

Not yet following the rules, and so the next ones to change:

- `module-parking` `QuickTags.tsx`: icon tiles with `aria-pressed`, 36 px square, and a `mixed` state (a lighter
  ring) for several roads that differ. A picture choice: rule 1 in look and states, but not in size and shape. Asked
  Tobias on 2026-12-10 whether to add a picture option to rule 1 (below); unchanged until he decides.

Proposed addition to rule 1 (not decided):

> **A choice shown as a picture is a square option**: `FIELD_OPTION_ICON`, the option's look and states, square at
> the option's height (`size-8 touch:size-11`, the picture 24 px), in a grid instead of a wrapping row. Several
> features that differ: `aria-pressed="mixed"`, a lighter blue ring, for every option.

The tiles would go from 36 to 32 px on a mouse (the picture from 28 to 24 px) and to 44 px on touch.

## For agents

Before adding a button to a field or a section, pick the rule above and import the constant from maid-ui
(`FIELD_OPTION`, `FIELD_OPTION_GROUP`, `FIELD_OPTION_DEFAULT`, `FIELD_OPTION_UNSET`, `FIELD_ROW_BUTTON`, `FIELD_CHIP`,
`FIELD_CHIP_BUTTON`).
Do not write a new class string for an option. If none fits, ask, and add the new case here.
