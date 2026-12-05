/**
 * Scenes are frozen cut-outs of OSM data that every editor loads from the mock API.
 * `bbox` is [west, south, east, north]. `center` is where scenarios start.
 */
export type Scene = {
  name: string
  description: string
  bbox: [number, number, number, number]
  center: [number, number]
  /** OSM zoom at which scenarios start. Chosen so that the viewport stays inside the data. */
  zoom: number
  /**
   * A scene made by a script instead of cut from an extract: the script's `bun run` name. `fixtures-build` leaves it
   * out, and its data is not OSM data (no ODbL attribution).
   */
  madeBy?: string
}

export const SCENES: Scene[] = [
  {
    name: 'small',
    description: 'Residential streets in Lichtenrade',
    bbox: [13.393, 52.385, 13.407, 52.393],
    center: [13.4, 52.389],
    zoom: 18,
  },
  {
    name: 'medium',
    description: 'Inner city around Hackescher Markt, Mitte',
    bbox: [13.39, 52.516, 13.415, 52.53],
    center: [13.4023, 52.5228],
    zoom: 17,
  },
  {
    name: 'dense',
    description: 'Neukölln with detailed street-space and parking mapping',
    bbox: [13.418, 52.476, 13.448, 52.493],
    center: [13.433, 52.4845],
    zoom: 17,
  },
  {
    name: 'relations',
    description:
      'Köpenick along Müggelheimer Straße: bicycle routes beside the road, a superroute, bus and hiking routes, turn restrictions and multipolygons',
    bbox: [13.56058, 52.43938, 13.5827, 52.44837],
    center: [13.5729, 52.445],
    zoom: 17,
  },
  {
    name: 'indoor',
    description:
      'Berlin Hauptbahnhof: rooms, corridors, walls, doors, elevators, stairs and escalators on levels -3 to 7 with mezzanines (-1.7, -1.3, 0.5), for the level mode and 3D',
    bbox: [13.364, 52.5225, 13.3745, 52.528],
    center: [13.3694, 52.5251],
    zoom: 18,
  },
  {
    name: 'bicycle',
    description:
      'Made-up test cases of bicycle infrastructure: every TILDA category and subcategory on its own way, paths on the left, road sides in the middle, riding directions (oneway=-1) right of them, cycle paths beside roads and street areas (area:highway) at the far right',
    bbox: [13.3, 52.6, 13.3115, 52.6045],
    center: [13.3045, 52.60225],
    zoom: 18,
    madeBy: 'fixtures-bicycle',
  },
  {
    name: 'golf',
    description:
      'A made-up golf course of three holes: tees, fairways, greens, pins, bunkers, water, rough, a cart path and the lines of play, with some mistakes for the golf rules',
    bbox: [13.31, 52.6, 13.322, 52.606],
    center: [13.316, 52.6028],
    zoom: 17,
    madeBy: 'fixtures-golf',
  },
  {
    name: 'climbing',
    description:
      'Made-up climbing at the Kampenwand (Chiemgau): an area with two crags, routes as lines and as start points, a boulder, a route in no crag, cliffs and the path up',
    bbox: [12.354, 47.7515, 12.368, 47.7575],
    center: [12.3612, 47.7546],
    zoom: 17,
    madeBy: 'fixtures-climbing',
  },
  {
    name: 'lanes',
    description:
      'Made-up test cases of lane drawing, one per cell (L01 to L28): roads running on, lanes added and dropped, turn lanes, junctions, a roundabout, forks and merges, bus and cycle lanes, placement, ways drawn against their traffic',
    bbox: [13.33, 52.6038, 13.3522, 52.62],
    center: [13.3411, 52.6119],
    zoom: 16,
    madeBy: 'fixtures-lanes',
  },
  {
    name: 'zones',
    description:
      'Made-up test cases of traffic sign zones, one row per case: tempo zones in every way of tagging, bicycle zone, living street, pedestrian and parking zone, an assumed zone, a candidate, gaps, streets not part of the zone, one zone tagged three ways (Rixdorf), and a street in no zone',
    bbox: [13.358, 52.6, 13.368, 52.606],
    center: [13.3612, 52.603],
    zoom: 17,
    madeBy: 'fixtures-zones',
  },
]

export function getScene(name: string) {
  const scene = SCENES.find((s) => s.name === name)
  if (!scene)
    throw new Error(`Unknown scene "${name}". Known: ${SCENES.map((s) => s.name).join(', ')}`)
  return scene
}
