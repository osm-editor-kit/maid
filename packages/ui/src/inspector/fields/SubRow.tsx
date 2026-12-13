import type { ReactNode } from 'react'
import { InfoPopover, type ReferenceLoader } from '../../InfoPopover.tsx'
import { INFO_BUTTON } from './Row.tsx'
import { LABEL } from './shared.ts'

/**
 * A part of a field as a sub row, the way a field's sub fields are shown (parking with its orientation, SidedField):
 * `↳` and the name, the part's buttons and its "i" on the right, the part below. No key on the line: as in every
 * field, the "i" names the key. `hint` goes into the "i". The maxspeed and the traffic sign field show their
 * directions with it.
 */
export function FieldSubRow(props: {
  label: string
  tagKey: string
  load: ReferenceLoader | undefined
  hint?: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <div role="group" aria-label={props.label} className="grid min-w-0 gap-1">
      <div className="flex min-w-0 items-center gap-1.5">
        <span aria-hidden="true" className="shrink-0 text-zinc-400 dark:text-zinc-500">
          ↳
        </span>
        <span className={LABEL} title={props.label}>
          {props.label}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {props.actions}
          <InfoPopover
            label={props.label}
            reference={{ key: props.tagKey }}
            load={props.load}
            buttonClassName={INFO_BUTTON}
            hint={props.hint}
          />
        </span>
      </div>
      {props.children}
    </div>
  )
}
