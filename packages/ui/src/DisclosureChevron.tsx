import { ChevronLeftIcon } from '@heroicons/react/20/solid'
import { twMerge } from 'tailwind-merge'

/**
 * The chevron of every disclosure (a section or a row that folds open in place), at the right end of its row: it points
 * left while the section is closed and turns down when it opens, without motion when the system asks for less
 * (docs/design/disclosures.md). Never up: up and down were two states that read alike (Tobias, 2026-12-02). A native
 * `<details>` gets the same chevron from the shell's styles (`summary::after`), so it needs no component.
 *
 * Only the look: the button around it carries `aria-expanded`. Menus that open a flyout keep their ChevronDown, and
 * rows that lead to another view keep their ChevronRight; neither is a disclosure.
 */
export function DisclosureChevron(props: { open: boolean; className?: string }) {
  return (
    <ChevronLeftIcon
      aria-hidden="true"
      data-disclosure-chevron={props.open ? 'open' : 'closed'}
      className={twMerge(
        'size-4 shrink-0 text-zinc-500 transition-transform duration-150 motion-reduce:transition-none dark:text-zinc-400',
        props.open && '-rotate-90',
        props.className,
      )}
    />
  )
}
