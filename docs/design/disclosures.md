# Disclosures

How a section or a row that folds open in place shows its state. Asked by Tobias on 2026-12-02: the chevrons in the
left panel were not consistent, and he did not want an up/down pair, only "left" and "down".

## The rule

- **One chevron, at the right end of the row** (after the title and its count), `DisclosureChevron` in maid-ui.
- **Closed: it points left. Open: it points down.** It turns by −90° in 150 ms; with `prefers-reduced-motion` it
  switches without motion. Never up.
- **The button keeps the state for assistive tech**: `aria-expanded` on the button, or a native `<details>`. The
  chevron itself is `aria-hidden`.
- **Light and dark**: zinc-500 on light, zinc-400 on dark, like the other secondary icons. A toggle written as a
  coloured text link (TILDA's "Info") passes `text-current` so the chevron takes the link's colour.
- **A native `<details>` needs nothing**: the shell's stylesheet (`packages/shell/src/styles.css`) hides the browser's
  triangle and draws the same chevron as `summary::after`, at the right end. That also covers the summaries of the
  photo package (`@osm-editor-kit/street-imagery-react`, read-only for us). A summary with an `ml-auto` control of its
  own adds `after:ml-0`, so the two auto margins do not split the space.

Not disclosures, and so not this chevron:

- **Menus and pickers that open a flyout** (mode buttons, favourites, command bar, element links, combo cells, the
  panel picker in the sidebar head): `ChevronDown`, which does not turn. Catalyst's dropdowns and listboxes do the same.
- **Rows that lead to another view** (a relation, a member, the breadcrumb): `ChevronRight`, pointing where you go.
- **Move up / move down buttons** (favourite presets, traffic signs) and **pagination**: arrows for a direction, not a
  state.

## Why left and down, on the right

The Tailwind Plus catalogue (local copy, skill `tailwind-plus`) has three disclosure patterns; Catalyst has none:

| Where in Tailwind Plus | Chevron | Closed → open |
| --- | --- | --- |
| Sidebar navigation "With expandable sections" | `ChevronRight`, left of the title | right → down (`group-data-open:rotate-90`) |
| Mobile navbar menus, e-commerce filters | `ChevronDown`, right edge | down → up (`group-data-open:-rotate-180`) |
| FAQ accordions | `PlusSmall` / `MinusSmall`, right edge | + → − |

The second is the up/down pair Tobias does not want. The first gives the two directions he wants, but with
`ChevronRight` on the left. We keep his choice, **pointing left on the right edge**:

- The right edge is where Maid's sections already had their chevron (the sticky headings of Fields, Tags, Features,
  Relations), where the title can start flush, and where a count or actions sit beside the title without moving it.
- A right-pointing chevron at the right edge already means "go there" in Maid (relation and member rows,
  iOS-style). A left-pointing one cannot be read as that.
- Left turning to down is a quarter turn, the same motion as Tailwind's right turning to down, mirrored.

## Audit before the change (2026-12-02)

| Where | Closed | Open | Side |
| --- | --- | --- | --- |
| `SidebarDisclosure` (Fields, Tags, Features, Relations, issues, MapRoulette task, osmChange) | down | up (rotate-180) | right |
| Sidebar head, panel picker (a menu) | down | up (rotate-180) | right |
| Dock, "Expand panel" | up | down (two icons) | right of the tabs |
| Preset picker, category and favourites rows | right | down (two icons) | right |
| Route overview, section heading | right (down −90°) | down | left |
| Route overview, groups and junctions | right | down (rotate-90) | left |
| Route overview, stretch rows | down | up (rotate-180) | right |
| Superroute stages | right | down (rotate-90) | left, own button |
| Way table, row groups | right | down (two icons) | left |
| Tasks, description and applied option | down | up (rotate-180) | right |
| TILDA side cards | `▸` | `▾` (characters) | left |
| TILDA "Info", "done rows", existing issues | none, text only | none | — |
| `<details>` (imagery offset and overlays, MapRoulette, way table, surface, Tasking Manager, osmChange review, photo package "Exact dates" and EXIF) | browser triangle ▸ (none in osmChange review) | ▾ | left |

After the change every row in this table uses the rule above, except the panel picker, which is a menu: its
`ChevronDown` no longer turns.
