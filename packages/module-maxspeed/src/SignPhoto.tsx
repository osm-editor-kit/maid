/**
 * The photo of the speed limit sign as evidence: a camera button for a title line, and a line under the speed with
 * the photos (eye, link, trash). The camera asks the photo viewer to save its next Mapillary photo to the sign's key
 * (`setPhotoTarget` of maid-ui); the street-imagery module's "Save as evidence" writes it. The modules do not
 * import each other.
 */
import { CameraIcon, EyeIcon, TrashIcon } from '@heroicons/react/16/solid'
import type { Direction } from '@osm-editor-kit/maid-maxspeed'
import {
  clearPhotoTarget,
  FIELD_ROW_BUTTON,
  setPhotoTarget,
  showPhotoById,
  Tooltip,
  usePhotoTarget,
} from '@osm-editor-kit/maid-ui'
import { useEffect, useId, type ReactNode } from 'react'
import { photoIds, signPhotoKey } from './field-logic.ts'
import { m } from './messages.ts'

type Tags = Readonly<Record<string, string | undefined>>

const HINT = 'min-w-0 text-xs text-zinc-500 dark:text-zinc-400'
const SMALL_BUTTON =
  'grid size-6 shrink-0 place-items-center rounded text-zinc-500 hover:bg-zinc-950/5 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white'

/** The camera button and the photo line of one direction's sign */
export function useSignPhoto(props: {
  direction: Direction
  tags: Tags
  /** Sets or removes the key; absent: read-only, no camera */
  onChange: ((key: string, value: string | undefined) => void) | undefined
}): { button: ReactNode; line: ReactNode } {
  const { direction, tags, onChange } = props
  const owner = useId()
  const key = signPhotoKey(direction)
  const target = usePhotoTarget()
  const waiting = target?.owner === owner
  const ids = photoIds(tags[key])

  // the target carries the tags of now, so that a second photo is appended to the first
  useEffect(() => {
    if (!waiting || !onChange) return
    setPhotoTarget({
      owner,
      key,
      label: m.maxspeed_photo_target(),
      tags,
      onChange: (k, value) => onChange(k, value),
    })
  }, [waiting, owner, key, tags, onChange])
  // the field goes (another feature, another field list): its request goes too
  useEffect(() => () => clearPhotoTarget(owner), [owner])

  const toggle = () => {
    if (!onChange) return
    if (waiting) {
      clearPhotoTarget(owner)
      return
    }
    setPhotoTarget({
      owner,
      key,
      label: m.maxspeed_photo_target(),
      tags,
      onChange: (k, value) => onChange(k, value),
    })
  }

  const button = onChange ? (
    <Tooltip label={m.maxspeed_photo_add()}>
      <button
        type="button"
        aria-label={m.maxspeed_photo_add()}
        aria-pressed={waiting}
        className={`${FIELD_ROW_BUTTON} aria-pressed:text-blue-600 dark:aria-pressed:text-blue-400`}
        onClick={toggle}
      >
        <CameraIcon aria-hidden="true" className="size-4" />
      </button>
    </Tooltip>
  ) : null

  const line =
    ids.length === 0 && !waiting ? null : (
      <div className="grid min-w-0 gap-1">
        {ids.length > 0 ? (
          <div
            role="group"
            aria-label={m.maxspeed_photo_label()}
            className="flex min-w-0 flex-wrap items-center gap-1"
          >
            <CameraIcon aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
            <span className={HINT}>{m.maxspeed_photo_label()}</span>
            {ids.map((id) => (
              <span
                key={id}
                className="flex min-w-0 items-center gap-0.5 rounded-md border border-zinc-950/10 pl-1.5 dark:border-white/10"
              >
                <a
                  href={`https://www.mapillary.com/app/?pKey=${id}`}
                  target="_blank"
                  rel="noreferrer"
                  title={key}
                  className="max-w-28 truncate font-mono text-xs text-zinc-700 hover:underline dark:text-zinc-300"
                >
                  {id}
                </a>
                <button
                  type="button"
                  aria-label={m.maxspeed_photo_show()}
                  title={m.maxspeed_photo_show()}
                  className={SMALL_BUTTON}
                  onClick={() => showPhotoById(id)}
                >
                  <EyeIcon aria-hidden="true" className="size-3.5" />
                </button>
                {onChange ? (
                  <button
                    type="button"
                    aria-label={m.maxspeed_remove()}
                    title={m.maxspeed_remove()}
                    className={SMALL_BUTTON}
                    onClick={() => {
                      const rest = ids.filter((other) => other !== id)
                      onChange(key, rest.length > 0 ? rest.join(';') : undefined)
                    }}
                  >
                    <TrashIcon aria-hidden="true" className="size-3.5" />
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}
        {waiting ? (
          <p className="flex min-w-0 items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-xs text-blue-900 dark:bg-blue-950/50 dark:text-blue-100">
            <span className="min-w-0 flex-1">{m.maxspeed_photo_waiting()}</span>
            <button
              type="button"
              className="shrink-0 rounded px-1.5 font-medium hover:bg-blue-100 dark:hover:bg-blue-900"
              onClick={() => clearPhotoTarget(owner)}
            >
              {m.maxspeed_photo_cancel()}
            </button>
          </p>
        ) : null}
      </div>
    )

  return { button, line }
}
