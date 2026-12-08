import { LockClosedIcon } from '@heroicons/react/16/solid'
import type { InspectorSectionProps } from '@osm-editor-kit/maid-ui'
import {
  getLocationOpenersAt,
  type LocationOpener,
  type LocationOpenerId,
  type OpenTarget,
} from '@osm-editor-kit/street-imagery'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { m } from './messages.ts'
import { placeOfEntity } from './openers-place.ts'
import { useShownPhotos } from './shown.ts'
import { AUTOMATED } from './street-imagery-store.ts'
import { useMapView } from './view.ts'

/**
 * The services the section links to, in this order; the infra3D projects of the module's options come last. As TILDA
 * (tilda-geo `imageryLinks.const.ts`): the services with imagery in Germany. KartaView, Mapilio, Streetside and Vegbilder
 * are left out (little or no imagery there, or Norway only).
 */
const OPENER_IDS: readonly string[] = ['mapillary', 'panoramax', 'streetview', 'lookaround']

function isListed(id: LocationOpenerId) {
  return OPENER_IDS.includes(id) || id.startsWith('infra3d:')
}

/**
 * "Open this place in": a link per street-level imagery service that has images at the selected feature (a node's
 * location, the middle of a way). The links open in a new tab and request nothing until the pointer reaches one.
 * Mapillary takes the photos panel's "Taken from" day.
 */
export function OpenersSection({ entity, editor }: InspectorSectionProps) {
  const { zoom } = useMapView()
  const { date } = useShownPhotos(false)
  const lngLat = placeOfEntity(entity.id, editor.history.staging.graph)
  if (!lngLat) return null
  const openers = getLocationOpenersAt(lngLat).filter((opener) => isListed(opener.id))
  if (openers.length === 0) return null
  // the services' maps are MapLibre or Mapbox maps, so the editor's zoom carries over; at least street level, where
  // their photos show
  const target: OpenTarget = { lngLat, zoom: Math.max(Math.round(zoom), 16), dateFrom: date.from }
  return (
    <div className="flex flex-wrap gap-1.5">
      {openers.map((opener) => (
        <OpenerLink key={opener.id} opener={opener} target={target} />
      ))}
    </div>
  )
}

/**
 * One service's link. Some services can open the nearest photo turned to the place (Mapillary, Street View); that
 * link needs a request, so it is fetched when the pointer or the focus reaches the link, and until it is there the
 * plain link opens (as TILDA does).
 */
function OpenerLink({ opener, target }: { opener: LocationOpener; target: OpenTarget }) {
  const [wanted, setWanted] = useState(false)
  // shared by clicks within about 10 m (4 decimals), and kept for the session: going back to a way asks nothing again
  const near: OpenTarget = {
    ...target,
    lngLat: [Number(target.lngLat[0].toFixed(4)), Number(target.lngLat[1].toFixed(4))],
  }
  const { data: lookAtUrl, isFetching } = useQuery({
    queryKey: ['street-imagery-look-at', opener.id, near.lngLat, near.dateFrom],
    queryFn: ({ signal }) => opener.lookAtUrl?.(near, signal) ?? null,
    enabled: wanted && !AUTOMATED && Boolean(opener.lookAtUrl),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
  })
  const want = () => setWanted(true)
  return (
    <a
      href={lookAtUrl ?? opener.locationUrl(target)}
      target="_blank"
      rel="noopener noreferrer"
      onPointerEnter={want}
      onFocus={want}
      onTouchStart={want}
      title={opener.requiresAccount ? m.openers_requires_account() : undefined}
      aria-busy={isFetching || undefined}
      className="inline-flex items-center gap-1 rounded-md border border-zinc-950/10 px-2 py-1 text-xs text-blue-600 hover:bg-zinc-950/5 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-white/10 dark:text-blue-400 dark:hover:bg-white/10"
    >
      <span className={isFetching ? 'opacity-40' : undefined}>{opener.label}</span>
      {opener.requiresAccount && (
        <>
          <LockClosedIcon aria-hidden="true" className="size-3 text-zinc-500 dark:text-zinc-400" />
          <span className="sr-only">{m.openers_requires_account()}</span>
        </>
      )}
    </a>
  )
}
