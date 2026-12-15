import { m } from './messages.ts'
import type { TableColumn } from './table.ts'

type Props = {
  readonly column: Pick<TableColumn, 'id' | 'label'>
  /** The column of the selected way: selecting it again does nothing, so its name is plain text, not a link */
  readonly isReference: boolean
  readonly onSelect: (id: string) => void
  readonly onHighlight: (ids: readonly string[] | null) => void
}

const NAME_CLASS = 'min-w-0 truncate text-left font-medium text-zinc-950 dark:text-white'

/** The way's name in its column header: a link that selects the way, plain text for the selected one */
export function WayTableColumnName({ column, isReference, onSelect, onHighlight }: Props) {
  if (isReference) {
    return (
      <span title={column.id} className={NAME_CLASS}>
        {column.label}
      </span>
    )
  }
  return (
    <button
      type="button"
      title={column.id}
      aria-label={m.way_table_select_way({ way: column.label })}
      className={`${NAME_CLASS} hover:underline focus-visible:outline-2 focus-visible:outline-blue-600`}
      onClick={() => {
        // selected, the name turns into plain text: the button's mouseleave and blur would never come
        onHighlight(null)
        onSelect(column.id)
      }}
      onMouseEnter={() => onHighlight([column.id])}
      onMouseLeave={() => onHighlight(null)}
      onFocus={() => onHighlight([column.id])}
      onBlur={() => onHighlight(null)}
    >
      {column.label}
    </button>
  )
}
