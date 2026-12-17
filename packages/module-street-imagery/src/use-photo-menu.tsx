/**
 * "Use photo" in the viewer's header: a flyout that copies the photo id or writes it to an image key of the selected
 * feature, in one undo step. It replaces the footer's "Use this photo", which wrote through the "Street-level images"
 * field and so did nothing unless that field was on screen (a feature without image tags does not show it).
 */
import { ArrowsRightLeftIcon, ChevronDownIcon, TagIcon } from '@heroicons/react/16/solid'
import { device } from '@osm-editor-kit/maid-i18n'
import type { MaidEngine } from '@osm-editor-kit/maid-renderer'
import {
  clearPhotoTarget,
  copyText,
  DetailsBox,
  Flyout,
  formatModifiers,
  isApplePlatform,
  notify,
  Tooltip,
  usePhotoTarget,
} from '@osm-editor-kit/maid-ui'
import type { NormalizedPhoto } from '@osm-editor-kit/street-imagery'
import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { keyLabel, otherIds, planTargetUse, type ImageProvider } from './image-keys.ts'
import { m } from './messages.ts'
import { useActiveImage, useImageWriter } from './street-imagery-store.ts'
import { changeOf, photoUseOptions, sourceTagOf, type UseOption } from './use-photo.ts'
import { useShiftHeld } from './use-shift-held.ts'

const EMPTY: readonly string[] = []
const noSubscribe = () => () => {}

type SelectedFeature =
  | { id: string; tags: Readonly<Record<string, string>>; reason?: undefined }
  | { id?: undefined; tags?: undefined; reason: string }

/** The one selected feature (its id and tags), or why there is none to write to */
function useSelectedFeature(engine: MaidEngine | undefined): SelectedFeature {
  const selection = useSyncExternalStore(
    engine?.subscribe ?? noSubscribe,
    () => engine?.selection ?? EMPTY,
  )
  // the entity is immutable: a tag change gives a new one, so it is a stable snapshot until then
  const entity = useSyncExternalStore(engine?.subscribe ?? noSubscribe, () =>
    engine !== undefined && selection.length === 1
      ? engine.data.history.staging.graph.hasEntity(selection[0] as string)
      : undefined,
  )
  if (engine === undefined || selection.length === 0) return { reason: m.use_select_one() }
  if (selection.length > 1) return { reason: m.use_select_only_one() }
  if (entity === undefined) return { reason: m.use_select_one() }
  if (engine.isReadOnly(entity.id)) return { reason: m.use_read_only() }
  return { id: entity.id, tags: entity.tags }
}

/**
 * What a row does, as the edit menu shows a command's tag changes (DetailsBox): what the key is for, and the key's
 * value before and after. The new value says itself whether the id joins others (`;`) or is taken out again.
 */
function optionDetails(option: UseOption, before: string | undefined, after: string | undefined) {
  const proves = sourceTagOf(option.key)
  return {
    title: proves ? withCode(m.use_explain_source({ tag: MARK }), proves) : keyLabel(option.key),
    columns: [{ label: m.use_before() }, { label: m.use_after() }],
    rows: [{ label: option.key, cells: [before, after] }],
  }
}

/** Stands for the tag in a text, so that the tag can be set in monospace where the translation puts it */
const MARK = '\u0000'

/** The text with the tag in `<code>` in place of the mark, as the keys of the menu */
function withCode(text: string, tag: string) {
  const [before, after] = text.split(MARK)
  return (
    <>
      {before}
      <code className="font-mono">{tag}</code>
      {after}
    </>
  )
}

/** The details box beside the menu, at the height of the row under the pointer or the focus */
type ShownDetails = { key: string; top: number; left?: number; right?: number }

// select-none: a click with Shift would extend a text selection
const ROW =
  'flex w-full cursor-pointer select-none items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-zinc-950/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent dark:hover:bg-white/10'

/**
 * Whether a click replaces: its own Shift counts. Enter and Space click too (`detail` 0), and not every browser need put
 * the key on that click, so for them the held key counts as well.
 */
function replacesOn(event: { shiftKey: boolean; detail: number }, held: boolean) {
  return event.shiftKey || (event.detail === 0 && held)
}

/** A key of the menu: the key, what it stands for and, while Shift is held, what a click replaces */
export function PhotoKeyRow({
  option,
  replace,
  onUse,
  onShow,
  onHide,
}: {
  option: UseOption
  /** Shift is held: a click makes the photo the key's only one */
  replace: boolean
  onUse: (replace: boolean) => void
  onShow: (row: HTMLElement) => void
  onHide: () => void
}) {
  const note = !replace
    ? null
    : option.only
      ? m.use_only_already()
      : option.others > 0
        ? m.use_replaces({ count: option.others })
        : null
  const replaces = replace && option.others > 0
  return (
    <button
      type="button"
      // not `disabled`: the row keeps the focus and the pointer while Shift comes and goes
      aria-disabled={replace && option.only}
      className={`${ROW} ${option.suggested ? 'ring-1 ring-blue-500/50 ring-inset' : ''} aria-disabled:cursor-default aria-disabled:opacity-50`}
      onClick={(event) => onUse(replacesOn(event, replace))}
      onPointerEnter={(event) => onShow(event.currentTarget)}
      onPointerLeave={onHide}
      onFocus={(event) => onShow(event.currentTarget)}
      onBlur={onHide}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <code className="text-xs break-all">{option.key}</code>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          {keyLabel(option.key)}
          {note !== null && (
            <>
              {' – '}
              <span className="font-medium text-zinc-950 dark:text-white">{note}</span>
            </>
          )}
        </span>
      </span>
      <span
        aria-hidden
        className={`shrink-0 text-xs font-medium ${option.present && !replaces ? 'text-green-700 dark:text-green-400' : 'text-zinc-500 dark:text-zinc-400'}`}
      >
        {replaces ? <ArrowsRightLeftIcon className="size-3.5" /> : option.present ? '✓' : '+'}
      </span>
    </button>
  )
}

/** The foot of the menu: what Shift does. Only where there is a keyboard, as every key hint. */
export function ReplaceHint({ replace }: { replace: boolean }) {
  return (
    <p className="sticky bottom-0 flex items-baseline gap-1.5 rounded-b-2xl border-t border-zinc-950/10 bg-zinc-50 px-4 py-2 text-xs text-zinc-500 dark:border-white/10 dark:bg-zinc-700 dark:text-zinc-300 nokeys:hidden">
      <kbd
        className={`shrink-0 rounded border px-1 font-sans text-xs ${replace ? 'border-blue-500 text-blue-700 dark:text-blue-300' : 'border-zinc-950/15 dark:border-white/20'}`}
      >
        {formatModifiers('Shift', isApplePlatform())}
      </kbd>
      <span>{m.use_replace_hint({ ...device() })}</span>
    </p>
  )
}

export function UsePhotoMenu({
  photo,
  engine,
}: {
  photo: NormalizedPhoto
  engine: MaidEngine | undefined
}) {
  const feature = useSelectedFeature(engine)
  const writer = useImageWriter()
  const active = useActiveImage()
  const target = usePhotoTarget()
  const [open, setOpen] = useState(false)
  // Shift: the photo replaces those of the key instead of joining them
  const replace = useShiftHeld(open)
  const provider: ImageProvider | null =
    photo.providerId === 'mapillary' || photo.providerId === 'panoramax' ? photo.providerId : null
  const activeKey =
    active !== null && writer !== null && active.rowId === writer.rowId ? active.key : null
  const options =
    provider !== null && feature.tags !== undefined
      ? photoUseOptions({ photoId: photo.photoId, provider, tags: feature.tags, activeKey })
      : []
  // a field asked for the next photo as evidence (the maxspeed field's sign): its key comes first
  const forTarget =
    provider === null ? null : planTargetUse({ photoId: photo.photoId, provider, target, replace })
  const targetValue = target?.tags[target.key]
  // the label says so only where there is something to replace
  const targetLabel =
    target === null
      ? ''
      : replace && otherIds(targetValue, photo.photoId) > 0
        ? m.use_for_only({ label: target.label })
        : m.dock_use_for({ label: target.label })

  const [shown, setShown] = useState<ShownDetails | null>(null)
  const showDetails = (option: UseOption, row: HTMLElement) => {
    const panel = row.closest('[role="dialog"], [data-flyout-panel]') ?? row.parentElement
    const rowBox = row.getBoundingClientRect()
    const panelBox = (panel ?? row).getBoundingClientRect()
    // beside the menu, on the side with room for the box (DetailsBox's widest, max-w-md)
    const roomRight = window.innerWidth - panelBox.right > 456
    setShown(
      roomRight
        ? { key: option.key, top: rowBox.top, left: panelBox.right + 8 }
        : { key: option.key, top: rowBox.top, right: window.innerWidth - panelBox.left + 8 },
    )
  }

  // the row's option as the tags are now: after a click the box shows the next click's change, not the one just made
  const shownOption = shown ? options.find((option) => option.key === shown.key) : undefined

  const write = (option: UseOption, replacing: boolean) => {
    if (engine === undefined || feature.id === undefined) return
    const change = changeOf(option, photo.photoId, replacing)
    if (change === null) return
    const { key } = option
    const undoText = {
      add: m.use_undo_add,
      replace: m.use_undo_replace,
      remove: m.use_undo_remove,
    }[change.kind]
    const result = engine.changeTags([feature.id], change.tags, undoText({ key }))
    if (!result.ok) notify.failed(m.use_read_only())
  }
  /** The key's value after a click on the row, as the keys are held now */
  const valueAfter = (option: UseOption) => (replace ? photo.photoId : option.value)

  return (
    <Flyout
      label={m.use_menu_label()}
      open={open}
      onOpenChange={setOpen}
      placement="bottom-start"
      className="w-[26rem]"
      trigger={
        <button
          type="button"
          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          <TagIcon aria-hidden className="size-4" />
          {m.use_menu_button()}
          <ChevronDownIcon aria-hidden className="size-3.5" />
        </button>
      }
    >
      {/* the padding inside the panel's scroll box: a row's ring is not cut off, and its corners follow the panel's */}
      <div className="flex flex-col gap-0.5 p-2">
        <Tooltip label={m.use_copy_id()} description={m.use_copy_id_explain()} placement="right">
          <button
            type="button"
            className={ROW}
            onClick={() => {
              void copyText(photo.photoId).then((ok) => {
                if (ok) notify.done(m.use_copied({ id: photo.photoId }))
              })
            }}
          >
            <span className="flex-1">{m.use_copy_id()}</span>
            <code className="truncate text-xs text-zinc-500 dark:text-zinc-400">
              {photo.photoId}
            </code>
          </button>
        </Tooltip>

        {forTarget !== null && target !== null && (
          <Tooltip
            label={targetLabel}
            description={
              forTarget.ok ? m.use_target_explain({ key: forTarget.key }) : forTarget.reason
            }
            placement="right"
            disabled={!forTarget.ok}
          >
            <button
              type="button"
              disabled={!forTarget.ok}
              className={`${ROW} bg-blue-50 dark:bg-blue-500/15`}
              onClick={(event) => {
                // planned again with the key of this click: it counts, also where the menu did not see it go down
                const use =
                  provider &&
                  planTargetUse({
                    photoId: photo.photoId,
                    provider,
                    target,
                    replace: replacesOn(event, replace),
                  })
                if (!use?.ok) return
                target.onChange(use.key, use.value)
                // one photo per request: the next photo goes to the menu's keys again
                clearPhotoTarget(target.owner)
              }}
            >
              <span className="flex-1 font-medium">{targetLabel}</span>
              <code className="truncate text-xs">{forTarget.key}</code>
            </button>
          </Tooltip>
        )}

        <div className="mt-1 border-t border-zinc-950/5 px-2 pt-2 pb-1 text-xs font-semibold text-zinc-500 dark:border-white/10 dark:text-zinc-400">
          {feature.reason ?? (replace ? m.use_as_only() : m.use_as_tag())}
        </div>
        {provider === null && <p className="px-2 py-1 text-xs">{m.dock_use_not_photo()}</p>}
        {options.map((option) => (
          <PhotoKeyRow
            key={option.key}
            option={option}
            replace={replace}
            onUse={(replacing) => write(option, replacing)}
            onShow={(row) => showDetails(option, row)}
            onHide={() => setShown(null)}
          />
        ))}
        {shownOption &&
          createPortal(
            <div
              className="pointer-events-none fixed z-50"
              style={{ top: shown?.top, left: shown?.left, right: shown?.right }}
            >
              <DetailsBox
                details={optionDetails(
                  shownOption,
                  feature.tags?.[shownOption.key],
                  valueAfter(shownOption),
                )}
              />
            </div>,
            document.body,
          )}
      </div>
      {(options.length > 0 || forTarget !== null) && <ReplaceHint replace={replace} />}
    </Flyout>
  )
}
