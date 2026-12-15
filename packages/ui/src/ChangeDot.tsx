import { CHANGE_DOT_CLASS } from './diff-colours.ts'
import type { TagChangeKind } from './tag-changes.ts'

/**
 * The hint after a field's label that its value was edited (the edits display): a small dot in the colour of the
 * change. `text` says what changed, as its tooltip and for a screen reader. 16 px to point at, 8 px to see.
 */
export function ChangeDot(props: { kind: TagChangeKind; text: string }) {
  return (
    <span
      role="img"
      aria-label={props.text}
      title={props.text}
      data-change={props.kind}
      className="grid size-4 shrink-0 place-items-center"
    >
      <span className={`size-2 rounded-full ${CHANGE_DOT_CLASS[props.kind]}`} />
    </span>
  )
}
