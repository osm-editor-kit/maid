/**
 * The inspector section "Traffic sign zones" of a road: its role (the same analysis the map colours), and the hints of
 * hints.ts with buttons that add their tags, each one undo step. The tags a button adds are shown before the click.
 */
import type { Editor } from '@osm-editor-kit/maid-core'
import { actionChangeTags } from '@osm-editor-kit/maid-model'
import {
  notify,
  SidebarSection,
  TagDiff,
  type InspectorSectionProps,
} from '@osm-editor-kit/maid-ui'
import { useSyncExternalStore } from 'react'
import {
  applyFix,
  fixDone,
  hintsOf,
  majorityScheme,
  schemeTag,
  wayRole,
  type Fix,
  type Hint,
} from './hints.ts'
import { roleLabel } from './lens.ts'
import { m } from './messages.ts'
import { analysisOf, neighbourComponent, type GraphLike } from './network.ts'
import { ROLE_LOOK } from './roles.ts'
import { useZonesShown } from './shown.ts'

const BUTTON =
  'rounded-md bg-white px-2 py-0.5 text-xs font-medium text-zinc-800 shadow-xs ring-1 ring-zinc-950/10 hover:bg-zinc-50 disabled:opacity-50 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-white/10 dark:hover:bg-zinc-700'
const MUTED = 'text-xs text-zinc-500 dark:text-zinc-400'

/** The staging graph and its version: the section reads the analysis again after any change */
function useGraphVersion(editor: Editor): number {
  return useSyncExternalStore(
    (listener) => {
      const offs = [
        editor.history.on('stagingchange', listener),
        editor.history.on('stablechange', listener),
        editor.history.on('historyjump', listener),
        editor.history.on('merge', listener),
      ]
      return () => offs.forEach((off) => off())
    },
    () => editor.history.staging.graph.v,
  )
}

/** The name of a zone key (`speed:30`) */
export function zoneName(zone: string): string {
  if (zone.startsWith('speed:')) return m.zone_speed({ speed: zone.slice('speed:'.length) })
  if (zone === 'bicycle') return m.zone_bicycle()
  if (zone === 'living') return m.zone_living()
  if (zone === 'pedestrian') return m.zone_pedestrian()
  return m.zone_parking({ name: zone.slice('parking:'.length) })
}

function tagText(set: Record<string, string>) {
  return Object.entries(set)
    .map(([key, value]) => `${key}=${value}`)
    .join(' + ')
}

function hintText(hint: Hint): string {
  switch (hint.kind) {
    case 'gap':
      return m.hint_gap({ zone: zoneName(hint.zone) })
    case 'candidate':
      return m.hint_candidate({ zone: zoneName(hint.zone) })
    case 'assumed':
      return m.hint_assumed({ speed: hint.speed })
    case 'limit':
      return m.hint_limit({ speed: hint.speed })
    case 'outside': {
      const zone = zoneName(hint.zone)
      return hint.reason === 'sign'
        ? m.hint_outside_sign({ zone })
        : m.hint_outside_maxspeed({ zone })
    }
    case 'scheme':
      return m.hint_scheme({
        count: String(hint.count),
        ways: String(hint.ways),
        tag: tagText(schemeTag(hint.scheme, '30')).replace('30', '…'),
      })
    case 'maxspeed-missing':
      return m.hint_maxspeed_missing({ speed: hint.speed })
    case 'maxspeed-conflict':
      return m.hint_maxspeed_conflict({ speed: hint.speed, maxspeed: String(hint.maxspeed) })
  }
}

function fixLabel(fix: Fix): string {
  switch (fix.kind) {
    case 'join':
      return m.fix_join()
    case 'scheme':
      return m.fix_scheme({ tag: tagText(fix.set) })
    case 'maxspeed':
      return m.fix_maxspeed()
    case 'sign':
      return m.fix_sign()
  }
}

/** The section with its own frame, only while the zone lines show */
export function ZonesSectionWithLens(props: InspectorSectionProps) {
  if (!useZonesShown()) return null
  return (
    <SidebarSection title={m.section_title()}>
      <ZonesSection {...props} />
    </SidebarSection>
  )
}

export function ZonesSection({ entity, editor, readOnly }: InspectorSectionProps) {
  useGraphVersion(editor)
  const graph = editor.history.staging.graph as unknown as GraphLike
  const analysis = analysisOf(graph)
  const result = analysis.byWay.get(entity.id)
  const tags = entity.tags
  if (!result) return <p className={MUTED}>{m.section_none()}</p>
  const role = wayRole(result)
  const nodes = graph.hasEntity(entity.id)?.nodes ?? []
  const scheme = (zone: string) =>
    majorityScheme(neighbourComponent(analysis, entity.id, nodes, zone)?.schemes ?? {}).scheme
  const hints = hintsOf(result, scheme)
  const locked = readOnly?.(entity.id) ?? entity.readOnly

  const apply = (fix: Fix) => {
    if (locked) {
      notify.failed(m.read_only())
      return
    }
    const latest = editor.history.staging.graph.hasEntity(entity.id)
    if (!latest) return
    editor.history.perform(actionChangeTags(entity.id, applyFix(latest.tags, fix)))
    editor.history.commit({ annotation: m.annotation(), selectedIDs: [entity.id] })
  }

  return (
    <div className="grid gap-2 text-sm">
      {role ? (
        <p className="flex items-center gap-2">
          <span
            aria-hidden
            className="inline-block h-1 w-5 shrink-0 rounded-full"
            style={{
              background: ROLE_LOOK[role].dashed
                ? `repeating-linear-gradient(90deg, ${ROLE_LOOK[role].colour} 0 6px, transparent 6px 10px)`
                : ROLE_LOOK[role].colour,
            }}
          />
          <span>{m.section_role({ role: roleLabel(role) })}</span>
        </p>
      ) : (
        <p className={MUTED}>{m.section_none()}</p>
      )}
      {hints.map((hint) => (
        <div key={hint.kind} className="grid gap-1.5 rounded-md bg-zinc-950/5 p-2 dark:bg-white/5">
          <p>{hintText(hint)}</p>
          {hint.fixes.map((fix) => {
            const done = fixDone(tags, fix)
            return (
              <div key={fix.kind} className="grid gap-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={BUTTON}
                    disabled={done || locked}
                    onClick={() => apply(fix)}
                  >
                    {fixLabel(fix)}
                  </button>
                  {done ? <span className={MUTED}>{m.fix_done()}</span> : null}
                </div>
                {done ? null : (
                  <TagDiff before={stringTags(tags)} after={applyFix(stringTags(tags), fix)} />
                )}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function stringTags(tags: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(tags)) if (value !== undefined) out[key] = value
  return out
}
