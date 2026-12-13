import { ArrowTopRightOnSquareIcon } from '@heroicons/react/16/solid'
import type { MapContentProps } from '@osm-editor-kit/maid-renderer'
import { Tooltip } from '@osm-editor-kit/maid-ui'
import {
  formatRelativeDate,
  parseIsoDateStartMs,
  targetImageToPhoto,
  type NormalizedPhoto,
  type PhotoView,
} from '@osm-editor-kit/street-imagery'
import {
  FloatingPhotoViewer,
  FloatingViewerInfoButton,
  MAPILLARY_FEATURE_BAR_LABELS,
  MapillaryFeatureBar,
  PhotoDate,
  useSelectedMapillaryFeature,
  useStreetImageryI18n,
} from '@osm-editor-kit/street-imagery-react'
import { PHOTO_DETAILS_LABELS } from '@osm-editor-kit/street-imagery-react/photo-details'
import { StreetLevelImageryViewer } from '@osm-editor-kit/street-imagery-react/viewer'
import { useEffect, useRef, useState } from 'react'
import './street-imagery.css'
import { photoPageLink, sequencePageLink } from './links.ts'
import { m } from './messages.ts'
import { PhotoDetails } from './photo-details.tsx'
import { photoFailureMessage } from './photo-query.ts'
import { useOpenPhoto, useShownPhotos } from './shown.ts'
import { PROVIDER_LABELS, type ImageryProviderId } from './state.ts'
import {
  AUTOMATED,
  useEaseTo,
  useSelectedSign,
  useStreetImageryActions,
} from './street-imagery-store.ts'
import { refOf } from './url.ts'
import { UsePhotoMenu } from './use-photo-menu.tsx'

/** A newly selected sign opens the best photo of its newest day (within the date filter), once per sign */
function useOpenBestPhotoOfSign(
  signId: string | null,
  sign: ReturnType<typeof useSelectedMapillaryFeature>,
) {
  const { showPhoto } = useStreetImageryActions()
  const opened = useRef<string | null>(null)
  const { firstImage, shownImage } = sign
  useEffect(
    function openBestPhotoOfSign() {
      if (signId === null) {
        opened.current = null
        return
      }
      if (firstImage === null || opened.current === signId) return
      opened.current = signId
      if (shownImage !== null) return
      const photo = targetImageToPhoto(firstImage)
      const ref = refOf(photo)
      if (ref !== null) showPhoto(ref, photo)
    },
    [signId, firstImage, shownImage, showPhoto],
  )
}

/**
 * Date (also relative), type and author of the shown photo. The viewer's own attribution in the image is hidden
 * (`hideAttribution`), so this line is the attribution: the author, and for Mapillary its logo linking to the photo's
 * page, as Mapillary's terms ask. Grey while the pointer is elsewhere, dark while it is over the viewer. The box is
 * white in both themes (the package's look), so these colours have no dark variant.
 */
function PhotoFooter({
  photo,
  shown,
  href,
}: {
  photo: NormalizedPhoto
  shown: NormalizedPhoto | null
  href: string
}) {
  const { locale } = useStreetImageryI18n()
  const type =
    photo.isPano === true ? m.viewer_pano() : photo.isPano === false ? m.viewer_flat() : null
  const creator = shown?.creatorName ?? photo.creatorName
  return (
    <div className="flex items-center gap-3 text-[11px] text-zinc-500 transition-colors group-hover/viewer:text-zinc-900">
      <p className="min-w-0 flex-1 truncate">
        <PhotoDate localDateTime={shown?.details?.capturedAtLocal} timestamp={photo.capturedAt} />
        {photo.capturedAt != null && <> · {formatRelativeDate(photo.capturedAt, locale)}</>}
        {type && <> · {type}</>}
        {creator && <> · {creator}</>}
      </p>
      {photo.providerId === 'mapillary' && (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          aria-label={m.link_open_on({ site: 'Mapillary' })}
          title={m.link_open_on({ site: 'Mapillary' })}
          className="maid-mapillary-logo shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-blue-500"
        />
      )}
    </div>
  )
}

/** The header's link to the photo on the provider's site, in the look of the header's info button */
function OpenOnSiteLink({ href, label }: { href: string; label: string }) {
  return (
    <Tooltip label={label}>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        aria-label={label}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
      </a>
    </Tooltip>
  )
}

/**
 * The photo viewer over the map: the package's floating box (moved by its header, sized at its left edge, kept in
 * the browser), with the open photo, the selected traffic sign and its photos by day, and the photo's details. It is
 * there while a photo is open (the URL's `photo`) or a sign is selected. A child of the map, so the box moves in it.
 */
export function PhotoViewerBox({ engine }: MapContentProps) {
  const shown = useShownPhotos(false)
  const open = useOpenPhoto(shown.providers)
  const signId = useSelectedSign()
  const { closePhoto, selectSign, showPhoto } = useStreetImageryActions()
  const easeTo = useEaseTo()
  const { locale } = useStreetImageryI18n()
  const [detailsOpen, setDetailsOpen] = useState(false)
  // the photo as the viewer loaded it (author, details), while it is the open one
  const [viewed, setViewed] = useState<NormalizedPhoto | null>(null)
  // where the viewer looks in the photo (a 360° photo turned, any photo zoomed), for the link to the provider's site
  const [view, setView] = useState<PhotoView | null>(null)
  const sign = useSelectedMapillaryFeature({
    featureId: signId,
    shownPhotoId: open.ref?.providerId === 'mapillary' ? open.ref.photoId : null,
    minCapturedAt: shown.date.from ? parseIsoDateStartMs(shown.date.from) : null,
  })
  useOpenBestPhotoOfSign(signId, sign)

  if (AUTOMATED || (open.ref === null && signId === null)) return null

  const photo = open.photo
  const shownPhoto = photo !== null && viewed?.photoId === photo.photoId ? viewed : null
  // a view of another photo is ignored by the link itself
  const page = photo ? photoPageLink(photo, view) : { href: '', label: '' }
  const close = () => {
    selectSign(null)
    closePhoto()
  }
  const signName = sign.data
    ? MAPILLARY_FEATURE_BAR_LABELS[locale].name(sign.data.feature.value)
    : null
  // a photo of the selected sign turns to the sign and outlines it
  const lookAt =
    sign.data && sign.shownImage
      ? {
          lngLat: sign.data.feature.lngLat,
          outline: sign.shownImage.outline,
          value: sign.data.feature.value,
          label: signName ?? undefined,
        }
      : null
  const status =
    signId !== null && sign.isLoading
      ? m.viewer_sign_loading()
      : signId !== null && sign.isError
        ? m.viewer_sign_failed()
        : open.error !== null && open.ref !== null
          ? photoFailureMessage(open.error, open.ref.providerId)
          : open.ref !== null && photo === null
            ? m.dock_loading()
            : null
  const title = sign.data
    ? m.viewer_title_sign()
    : open.ref
      ? PROVIDER_LABELS[open.ref.providerId as ImageryProviderId]
      : m.photos_label()

  // the wrapper that the dark-mode rules of street-imagery.css are scoped to
  return (
    <div className="maid-street-imagery maid-photo-viewer contents">
      {shownPhoto && (
        <PhotoDetails
          photo={shownPhoto}
          open={detailsOpen}
          onClose={() => setDetailsOpen(false)}
          photoUrl={photoPageLink(shownPhoto, view).href}
          sequenceUrl={sequencePageLink(shownPhoto)}
        />
      )}
      <FloatingPhotoViewer
        storageKey="maid:photo-viewer"
        title={title}
        titleActions={
          photo ? (
            <>
              {shownPhoto && (
                <FloatingViewerInfoButton
                  label={PHOTO_DETAILS_LABELS[locale].open}
                  onClick={() => setDetailsOpen(true)}
                />
              )}
              <OpenOnSiteLink href={page.href} label={page.label} />
              <UsePhotoMenu photo={photo} engine={engine} />
            </>
          ) : undefined
        }
        onClose={close}
        status={status}
        toolbar={
          sign.data ? (
            <MapillaryFeatureBar
              data={sign.data}
              shownImage={sign.shownImage}
              onShow={(image) => {
                const next = targetImageToPhoto(image)
                const ref = refOf(next)
                if (ref !== null) showPhoto(ref, next)
              }}
            />
          ) : undefined
        }
        footer={
          photo ? <PhotoFooter photo={photo} shown={shownPhoto} href={page.href} /> : undefined
        }
      >
        {photo && (
          <div className="px-2">
            <StreetLevelImageryViewer
              photo={photo}
              groupPhotos={[photo]}
              onPhotoSelected={() => {}}
              onEaseMapToPoint={(lng, lat) => easeTo?.(lng, lat)}
              lookAt={lookAt}
              hideAttribution={photo.providerId === 'mapillary'}
              onViewerView={setView}
              onViewerPhoto={(loaded) => {
                // the viewer reports the photo it loaded (its position, date and author): the photo the URL shows now
                setViewed(loaded)
                const ref = refOf(loaded)
                if (ref !== null) showPhoto(ref, loaded)
              }}
            />
          </div>
        )}
      </FloatingPhotoViewer>
    </div>
  )
}
