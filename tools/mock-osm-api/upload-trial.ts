/**
 * The mock's upload trial, under `/u/<scene>` (the app's `?mockUpload`): a save can be tried end to end without a
 * server, and meets a conflict on purpose. Nothing is written: the fixtures stay as they are (core rule 1).
 *
 * - Reads are those of `/s/<scene>`, except that single and multi fetches of an element in `conflicts/<scene>.json`
 *   answer its newer version there (or `visible: false` for one deleted "since"), as if someone had changed it after
 *   the map was loaded. `/map` still gives the fixture's version.
 * - `PUT changeset/create` answers a changeset id, `PUT changeset/<id>/close` an empty answer.
 * - `POST changeset/<id>/upload` compares each changed or deleted element's version with the server's (the newer one
 *   when there is one, else the fixture's): a lower one is answered 409 "Version mismatch", as the OSM API does, for
 *   the first such element. Otherwise the answer is a diffResult with the next version of each element and made-up
 *   ids for new ones, and nothing is stored.
 * - `/uploads` lists every osmChange the trial received, parsed; `/uploads/reset` forgets them.
 */
import { join } from 'node:path'

export type TrialElement = {
  type: 'node' | 'way' | 'relation'
  id: number
  version?: number
  visible?: boolean
  [key: string]: unknown
}

/** One element of an uploaded osmChange, as far as the trial reads it */
export type UploadedElement = {
  type: 'node' | 'way' | 'relation'
  id: number
  version?: number
  tags: Record<string, string>
}

export type UploadedChange = {
  create: UploadedElement[]
  modify: UploadedElement[]
  delete: UploadedElement[]
}

export async function loadConflicts(names: readonly string[]) {
  const all = new Map<string, Map<string, TrialElement>>()
  for (const name of names) {
    const file = Bun.file(join(import.meta.dir, `conflicts/${name}.json`))
    const elements: TrialElement[] = (await file.exists()) ? (await file.json()).elements : []
    all.set(name, new Map(elements.map((element) => [`${element.type}/${element.id}`, element])))
  }
  return all
}

const unescape = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

/** The elements of an osmChange document by section. A small reader for what osm-api writes, not a full XML parser. */
export function parseOsmChange(xml: string): UploadedChange {
  const change: UploadedChange = { create: [], modify: [], delete: [] }
  for (const section of ['create', 'modify', 'delete'] as const) {
    for (const block of xml.matchAll(
      new RegExp(`<${section}\\b[^>]*>([\\s\\S]*?)</${section}>`, 'g'),
    )) {
      const body = block[1] ?? ''
      const elements = body.matchAll(/<(node|way|relation)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/g)
      for (const [, type, attributes = '', , inner = ''] of elements) {
        const attribute = (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1]
        const version = attribute('version')
        const tags: Record<string, string> = {}
        for (const [, k = '', v = ''] of inner.matchAll(
          /<tag\b[^>]*?k="([^"]*)"[^>]*?v="([^"]*)"/g,
        ))
          tags[unescape(k)] = unescape(v)
        change[section].push({
          type: type as UploadedElement['type'],
          id: Number(attribute('id')),
          ...(version !== undefined ? { version: Number(version) } : {}),
          tags,
        })
      }
    }
  }
  return change
}

const KIND = { node: 'Node', way: 'Way', relation: 'Relation' }

/**
 * The trial's answer to an upload: a 409 for the first element whose version is not the server's, else the
 * diffResult. `serverVersion` gives the server's version of an element (undefined: the trial does not know it).
 */
export function answerUpload(
  change: UploadedChange,
  serverVersion: (type: UploadedElement['type'], id: number) => number | undefined,
): { status: number; body: string; contentType: string } {
  for (const element of [...change.modify, ...change.delete]) {
    const server = serverVersion(element.type, element.id)
    if (server !== undefined && element.version !== server)
      return {
        status: 409,
        contentType: 'text/plain',
        body: `Version mismatch: Provided ${element.version ?? 0}, server had: ${server} of ${KIND[element.type]} ${element.id}`,
      }
  }
  let next = 9_000_000_000
  const rows = [
    ...change.create.map((e) => `<${e.type} old_id="${e.id}" new_id="${next++}" new_version="1"/>`),
    ...change.modify.map(
      (e) => `<${e.type} old_id="${e.id}" new_id="${e.id}" new_version="${(e.version ?? 0) + 1}"/>`,
    ),
    ...change.delete.map((e) => `<${e.type} old_id="${e.id}"/>`),
  ]
  return {
    status: 200,
    contentType: 'application/xml; charset=utf-8',
    body: `<?xml version="1.0" encoding="UTF-8"?>\n<diffResult version="0.6" generator="mock-osm-api">${rows.join('')}</diffResult>`,
  }
}

/** The body of an upload as text: osm-api sends it gzipped unless told not to */
export async function uploadText(req: Request) {
  const bytes = new Uint8Array(await req.arrayBuffer())
  const gzipped =
    req.headers.get('content-encoding') === 'gzip' || (bytes[0] === 0x1f && bytes[1] === 0x8b)
  return new TextDecoder().decode(gzipped ? Bun.gunzipSync(bytes) : bytes)
}
