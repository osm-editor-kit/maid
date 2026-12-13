/**
 * Everything known about the open photo, as a modal: capture, camera, position, source and the raw EXIF. The
 * package's `PhotoDetailsDialog` has the same sections, but its photo id and sequence are plain text; here the id is a
 * link with a copy button, and the sequence a link where the provider has a page for it. Texts and formats are the
 * package's (`PHOTO_DETAILS_LABELS`), so both dialogs say the same.
 */
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/16/solid'
import { CopyButton } from '@osm-editor-kit/maid-ui'
import {
  formatDate,
  formatLocalDateTime,
  formatRelativeDate,
  providerById,
  type NormalizedPhoto,
} from '@osm-editor-kit/street-imagery'
import { useStreetImageryI18n } from '@osm-editor-kit/street-imagery-react'
import { PHOTO_DETAILS_LABELS } from '@osm-editor-kit/street-imagery-react/photo-details'
import { useEffect, useRef, type ReactNode } from 'react'
import { m } from './messages.ts'

const LINK =
  'rounded-sm text-zinc-950 underline decoration-zinc-950/30 hover:decoration-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-white dark:decoration-white/30 dark:hover:decoration-white'

const formatBytes = (bytes: number) =>
  bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1e3)} kB`

/**
 * A value that opens a page in a new tab: the text is the link, and the box with the arrow behind it says that it
 * leaves the editor. `label` is the link's tooltip.
 */
export function ExternalLink(props: { href: string; label: string; children: ReactNode }) {
  return (
    <a
      href={props.href}
      target="_blank"
      rel="noreferrer"
      title={props.label}
      className={`inline-flex items-center gap-1 ${LINK}`}
    >
      <span className="break-all">{props.children}</span>
      <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5 shrink-0 opacity-60" />
    </a>
  )
}

type Row = readonly [term: string, value: ReactNode]

function Section({ title, rows }: { title: string; rows: readonly Row[] }) {
  const filled = rows.filter(([, value]) => value !== null && value !== undefined && value !== '')
  if (filled.length === 0) return null
  return (
    <section className="mt-6 first:mt-0">
      <h3 className="text-xs/5 font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
        {title}
      </h3>
      <dl className="mt-1 grid grid-cols-[minmax(7rem,35%)_1fr] text-sm/6">
        {filled.map(([term, value]) => (
          <div
            key={term}
            className="col-span-2 grid grid-cols-subgrid border-t border-zinc-950/5 dark:border-white/10"
          >
            <dt className="py-2 pr-3 text-zinc-500 dark:text-zinc-400">{term}</dt>
            <dd className="min-w-0 py-2 wrap-break-word text-zinc-950 dark:text-white">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export function PhotoDetails(props: {
  photo: NormalizedPhoto
  open: boolean
  onClose: () => void
  /** The photo's page at its provider */
  photoUrl: string
  /** The sequence's page at its provider; null when it has none */
  sequenceUrl: string | null
}) {
  const { photo, open, onClose, photoUrl, sequenceUrl } = props
  const { locale } = useStreetImageryI18n()
  const t = PHOTO_DETAILS_LABELS[locale]
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(
    function syncOpenState() {
      const dialog = ref.current
      if (!dialog) return
      if (open && !dialog.open) {
        dialog.showModal()
        dialog.firstElementChild?.scrollTo({ top: 0 })
      } else if (!open && dialog.open) {
        dialog.close()
      }
    },
    [open],
  )

  const details = photo.details ?? {}
  const provider = providerById[photo.providerId]
  const capturedAt =
    (details.capturedAtLocal ? formatLocalDateTime(details.capturedAtLocal, locale) : null) ??
    (photo.capturedAt != null ? formatDate(photo.capturedAt, locale) : null)
  const contact = details.creatorContact?.includes('@') ? (
    <a className={LINK} href={`mailto:${details.creatorContact}`}>
      {details.creatorContact}
    </a>
  ) : (
    details.creatorContact
  )
  const license =
    details.license && details.licenseUrl ? (
      <a className={LINK} href={details.licenseUrl} rel="noreferrer" target="_blank">
        {details.license}
      </a>
    ) : (
      details.license
    )
  const photoId = (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      <ExternalLink href={photoUrl} label={m.details_photo_link({ site: provider.label })}>
        {photo.photoId}
      </ExternalLink>
      <CopyButton text={photo.photoId} label={m.details_copy_id()} />
    </span>
  )
  const sequence =
    photo.sequenceId == null ? null : sequenceUrl === null ? (
      photo.sequenceId
    ) : (
      <ExternalLink href={sequenceUrl} label={m.details_sequence_link({ site: provider.label })}>
        {photo.sequenceId}
      </ExternalLink>
    )
  const exif = Object.entries(details.exif ?? {}).sort(([a], [b]) => a.localeCompare(b))

  return (
    <dialog
      ref={ref}
      aria-labelledby="maid-photo-details-title"
      className="m-auto w-full max-w-lg rounded-2xl bg-white p-0 text-zinc-950 shadow-lg ring-1 ring-zinc-950/10 backdrop:bg-zinc-950/25 dark:bg-zinc-900 dark:text-white dark:ring-white/10 dark:backdrop:bg-black/40"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onClose={onClose}
      // Escape closes the dialog only, not the photo viewer under it; other keys stay away from the editor
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="max-h-[85vh] overflow-y-auto p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id="maid-photo-details-title" className="text-base/6 font-semibold">
            {t.title}
            <span className="ml-2 font-normal text-zinc-500 dark:text-zinc-400">
              {provider.label}
            </span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="-m-1 cursor-pointer rounded-md p-1 text-sm/6 font-medium text-zinc-500 hover:bg-zinc-950/5 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            {t.close}
          </button>
        </div>
        <div className="mt-6">
          <Section
            title={t.sectionCapture}
            rows={[
              [t.creator, photo.creatorName],
              [t.contact, contact],
              [
                t.capturedAt,
                capturedAt && photo.capturedAt != null
                  ? `${capturedAt} · ${formatRelativeDate(photo.capturedAt, locale)}`
                  : capturedAt,
              ],
              [
                t.uploadedAt,
                details.uploadedAt != null ? formatDate(details.uploadedAt, locale) : null,
              ],
              [t.license, license],
            ]}
          />
          <Section
            title={t.sectionCamera}
            rows={[
              [t.type, photo.isPano == null ? null : photo.isPano ? t.pano : t.flat],
              [t.camera, details.camera],
              [t.focalLength, details.focalLengthMm != null ? `${details.focalLengthMm} mm` : null],
              [
                t.fieldOfView,
                details.fieldOfViewDeg != null ? `${Math.round(details.fieldOfViewDeg)}°` : null,
              ],
            ]}
          />
          <Section
            title={t.sectionPosition}
            rows={[
              [t.coordinates, `${photo.lngLat[1].toFixed(6)}, ${photo.lngLat[0].toFixed(6)}`],
              [t.heading, photo.heading != null ? `${Math.round(photo.heading)}°` : null],
              [
                t.accuracy,
                details.positionAccuracyMeters != null
                  ? `± ${details.positionAccuracyMeters} m`
                  : null,
              ],
            ]}
          />
          <Section
            title={t.sectionSource}
            rows={[
              [t.provider, provider.label],
              [t.instance, details.instance],
              [t.photoId, photoId],
              [t.sequence, sequence],
              [t.rankInSequence, details.rankInSequence],
              [
                t.file,
                details.originalFileName
                  ? `${details.originalFileName}${details.originalFileSizeBytes != null ? ` (${formatBytes(details.originalFileSizeBytes)})` : ''}`
                  : null,
              ],
            ]}
          />
          {exif.length > 0 && (
            <details className="mt-6 border-t border-zinc-950/5 pt-3 dark:border-white/10">
              <summary className="cursor-pointer text-xs/5 font-semibold tracking-wide text-zinc-500 uppercase hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white">
                {t.exif(exif.length)}
              </summary>
              <dl className="mt-2 grid grid-cols-[minmax(7rem,45%)_1fr] text-xs/5">
                {exif.map(([key, value]) => (
                  <div
                    key={key}
                    className="col-span-2 grid grid-cols-subgrid border-t border-zinc-950/5 dark:border-white/10"
                  >
                    <dt className="py-1 pr-3 wrap-break-word text-zinc-500 dark:text-zinc-400">
                      {key}
                    </dt>
                    <dd className="min-w-0 py-1 wrap-break-word">{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      </div>
    </dialog>
  )
}
