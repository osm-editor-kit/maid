import type { ReactNode } from 'react'
import {
  ADDED_CELL_CLASS,
  DIFFERENT_CELL_CLASS,
  DIFFERENT_TEXT_CLASS,
  REMOVED_CELL_CLASS,
} from './diff-colours.ts'
import { tagDiffRows, type TagDiffRow } from './tag-diff.ts'

/**
 * The tags before and after a change, one row per key, as iD's tag diff of an outdated-tags issue shows them:
 * `+ key=value` added (emerald), `− key=value` removed (red, struck through), `~ key=` changed (amber, the old value
 * struck through, then the new one). Unchanged keys only with `showUnchanged`. Monospace, like the tag table.
 * `control` puts a control into the row of a key, for a value the person picks before the change is applied.
 */
export function TagDiff({
  before,
  after,
  showUnchanged = false,
  control,
}: {
  before: Readonly<Record<string, string>>
  after: Readonly<Record<string, string>>
  showUnchanged?: boolean
  control?: (key: string) => ReactNode
}) {
  const rows = tagDiffRows(before, after).filter((row) => showUnchanged || row.kind !== 'unchanged')
  return (
    <ul className="max-h-64 overflow-y-auto rounded-lg border border-zinc-950/10 font-mono text-xs/5 dark:border-white/15">
      {rows.map((row) => {
        const extra = control?.(row.key)
        return (
          <li
            key={row.key}
            className={`px-2.5 py-1 break-all whitespace-pre-wrap ${TONE[row.kind]} ${extra ? 'flex flex-wrap items-center justify-between gap-2' : ''}`}
          >
            {extra ? (
              <span>
                <Row row={row} />
              </span>
            ) : (
              <Row row={row} />
            )}
            {extra}
          </li>
        )
      })}
    </ul>
  )
}

const TONE: Record<TagDiffRow['kind'], string> = {
  added: `${ADDED_CELL_CLASS} text-emerald-800 dark:text-emerald-300`,
  removed: `${REMOVED_CELL_CLASS} text-red-800 line-through dark:text-red-300`,
  changed: `${DIFFERENT_CELL_CLASS} ${DIFFERENT_TEXT_CLASS}`,
  unchanged: 'text-zinc-500 dark:text-zinc-400',
}

function Row({ row }: { row: TagDiffRow }) {
  switch (row.kind) {
    case 'added':
      return <>{`+ ${row.key}=${row.value}`}</>
    case 'removed':
      return <>{`− ${row.key}=${row.value}`}</>
    case 'changed':
      return (
        <>
          {`~ ${row.key}=`}
          <s className="opacity-70">{row.before}</s>
          {' → '}
          {row.after}
        </>
      )
    case 'unchanged':
      return <>{`  ${row.key}=${row.value}`}</>
  }
}
