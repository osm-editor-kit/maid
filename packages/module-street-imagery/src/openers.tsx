import { LockClosedIcon } from '@heroicons/react/16/solid'
import type { Editor } from '@osm-editor-kit/maid-core'
import type { MaidEngine } from '@osm-editor-kit/maid-renderer'
import {
  getLocationOpenersAt,
  type LngLat,
  type LocationOpener,
  type LocationOpenerId,
  type OpenTarget,
} from '@osm-editor-kit/street-imagery'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useMap, type MapRef } from 'react-map-gl/maplibre'
import { m } from './messages.ts'
import { placeOfEntity } from './openers-place.ts'
import { AUTOMATED } from './street-imagery-store.ts'
import type { PhotoDates } from './url.ts'
import { MAP_ID } from './view.ts'

/**
 * The services the panel links to, in this order; the infra3D projects of the module's options come last. Only
 * services whose images may be used for mapping in OSM: not Google Street View or Apple Look Around (Tobias,
 * 2026-12-08). KartaView, Mapilio, Streetside and Vegbilder are left out, as in TILDA (little or no imagery in Germany).
 */
const OPENER_IDS: readonly string[] = ['mapillary', 'panoramax']

function isListed(id: LocationOpenerId) {
  return OPENER_IDS.includes(id) || id.startsWith('infra3d:')
}

/** Six decimals, about 10 cm: short links */
const round6 = (value: number) => Math.round(value * 1e6) / 1e6

/** The map's centre and zoom, as the links take them */
function viewOf(map: ReturnType<MapRef['getMap']> | undefined) {
  if (!map) return undefined
  const { lng, lat } = map.getCenter()
  return { lngLat: [round6(lng), round6(lat)] as LngLat, zoom: map.getZoom() }
}

/** The map's centre and zoom, updated after every move */
function useMapCentre() {
  const mapRef = useMap()[MAP_ID]
  const [view, setView] = useState(() => viewOf(mapRef?.getMap()))
  useEffect(
    function followMoves() {
      const map = mapRef?.getMap()
      if (!map) return
      const update = () => setView(viewOf(map))
      update()
      map.on('moveend', update)
      return () => {
        map.off('moveend', update)
      }
    },
    [mapRef],
  )
  return view
}

/**
 * The place the links open: the selected feature (a node's location, the middle of a way, the middle of a relation's
 * box), else the map's centre.
 */
function usePlace(editor: Editor, engine: MaidEngine) {
  const selectedId = useSyncExternalStore(engine.subscribe, () => engine.selection[0])
  const centre = useMapCentre()
  // the selected way's nodes may move: read its place again on each change of the data
  useSyncExternalStore(engine.subscribe, engine.getVersion)
  const selected = selectedId
    ? (placeOfEntity(selectedId, editor.history.staging.graph) ??
      roundPlace(engine.centreOf(selectedId)))
    : undefined
  return {
    lngLat: selected ?? centre?.lngLat,
    ofSelection: selected !== undefined,
    zoom: centre?.zoom,
  }
}

function roundPlace(place: readonly [number, number] | undefined): LngLat | undefined {
  return place ? [round6(place[0]), round6(place[1])] : undefined
}

/**
 * "Open this place in": a link per street-level imagery service with images at the selected feature, or at the map's
 * centre when nothing is selected, as TILDA's street imagery buttons. The links open in a new tab and request nothing
 * until the pointer reaches one. Mapillary takes the panel's "Taken from" day.
 */
export function OpenersChoice({
  editor,
  engine,
  date,
}: {
  editor: Editor
  engine: MaidEngine
  date: PhotoDates
}) {
  const place = usePlace(editor, engine)
  if (!place.lngLat) return null
  const openers = getLocationOpenersAt(place.lngLat).filter((opener) => isListed(opener.id))
  if (openers.length === 0) return null
  // the services' maps are MapLibre or Mapbox maps, so the editor's zoom carries over; at least street level, where
  // their photos show
  const target: OpenTarget = {
    lngLat: place.lngLat,
    zoom: Math.max(Math.round(place.zoom ?? 0), 16),
    dateFrom: date.from,
  }
  // under a line, apart from the photo settings above it; drawn only with links, so no empty strip stays
  return (
    <section className="-mx-4 border-t border-zinc-950/10 px-4 pt-4 dark:border-white/10">
      <h3 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
        {m.openers_title()}{' '}
        <span className="font-normal">
          {place.ofSelection ? m.openers_at_selection() : m.openers_at_centre()}
        </span>
      </h3>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {openers.map((opener) => (
          <OpenerLink key={opener.id} opener={opener} target={target} />
        ))}
      </div>
    </section>
  )
}

/**
 * One service's link. Mapillary can open the nearest photo turned to the place; that link needs a request, so it is
 * fetched when the pointer or the focus reaches the link, and until it is there the plain link opens (as TILDA does).
 */
function OpenerLink({ opener, target }: { opener: LocationOpener; target: OpenTarget }) {
  const [wanted, setWanted] = useState(false)
  // shared by places within about 10 m (4 decimals), and kept for the session: going back asks nothing again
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
      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-950/10 px-3 py-1.5 text-sm hover:bg-zinc-950/5 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-white/15 dark:hover:bg-white/10"
    >
      <span className={isFetching ? 'opacity-40' : undefined}>{opener.label}</span>
      {opener.requiresAccount && (
        <>
          <LockClosedIcon
            aria-hidden="true"
            className="size-3.5 text-zinc-500 dark:text-zinc-400"
          />
          <span className="sr-only">{m.openers_requires_account()}</span>
        </>
      )}
    </a>
  )
}
