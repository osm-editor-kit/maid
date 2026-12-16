/**
 * The inspector section "Traffic sign zones" of a road: its role (the same analysis the map colours), and the question
 * of hints.ts with a card per answer: a heading with "Apply", the tags it changes below, each one undo step (Tobias,
 * 2026-12-16). Where only the sign in the street tells the speed, the `maxspeed` row has the usual speeds to pick.
 */
import type { Editor } from '@osm-editor-kit/maid-core'
import { actionChangeTags } from '@osm-editor-kit/maid-model'
import {
  FIELD_OPTION,
  FIELD_OPTION_GROUP,
  notify,
  SidebarSection,
  TagDiff,
  type InspectorSectionProps,
} from '@osm-editor-kit/maid-ui'
import { useState, useSyncExternalStore } from 'react'
import { applyFix, exceptionOf, hintOf, wayRole, type Fix, type Hint } from './hints.ts'
import { roleLabel } from './lens.ts'
import { m } from './messages.ts'
import { analysisOf, type GraphLike, type WayResult, type ZoneRole } from './network.ts'
import { ROLE_LOOK } from './roles.ts'
import { useZonesShown } from './shown.ts'

/** The button of a card, as on the cards of a task list (docs/design/buttons.md, rule 4) */
const APPLY =
  'shrink-0 cursor-pointer rounded-lg bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-default disabled:opacity-50'
const CARD =
  'flex flex-col gap-1.5 rounded-lg border border-zinc-950/10 bg-white p-2.5 dark:border-white/10 dark:bg-white/5'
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

/** The question above the cards; none where the card says it all */
function hintText({ kind, zone = '', speed, fixes }: Hint): string | undefined {
  const name = zone === '' ? '' : zoneName(zone)
  switch (kind) {
    case 'gap':
      return m.hint_gap({ zone: name })
    case 'candidate':
      return m.hint_candidate({ zone: name })
    case 'assumed':
      return m.hint_assumed({ speed: speed ?? '' })
    case 'limit':
      return m.hint_limit({ speed: speed ?? '' })
    case 'conflict':
      return m.hint_conflict({ speed: speed ?? '', zone: name })
    case 'sign':
      return speed === undefined ? m.hint_sign_no_speed() : m.hint_sign({ speed })
    case 'bicycle-road':
      return zone === '' ? m.hint_bicycle_road_kind() : m.hint_bicycle_road({ zone: name })
    case 'incomplete':
      return fixes.some((fix) => fix.set['maxspeed:type']) ? m.hint_kind_missing() : undefined
  }
}

/** The heading of a card: what the person says about the street with it */
function fixTitle(hint: Hint, fix: Fix): string {
  const onSite = hint.kind === 'assumed' || hint.kind === 'limit'
  switch (fix.kind) {
    case 'join':
      return onSite ? m.fix_join_sign() : m.fix_join()
    case 'sign':
      if (onSite) return m.fix_sign_street()
      return hint.kind === 'candidate' ? m.fix_sign() : m.fix_sign_in_zone()
    case 'around':
      return m.fix_around()
    case 'limit':
      if (hint.kind === 'sign') return m.fix_sign_speed()
      if (hint.kind === 'bicycle-road') return m.fix_bicycle_road()
      return fix.set['maxspeed:type'] ? m.fix_zone_holds() : m.fix_maxspeed()
  }
}

/** The role as the section names it: an exception inside a speed zone says which zone */
function roleText(result: WayResult, role: ZoneRole): string {
  const exception = exceptionOf(result)
  if (!exception) return roleLabel(role)
  if (exception.kind === 'sign') return m.role_exception({ zone: zoneName(exception.zone) })
  return role === 'gap'
    ? m.role_bicycle_road_gap()
    : m.role_bicycle_road({ zone: zoneName(exception.zone) })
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
  const hint = hintOf(result)
  const text = hint && hintText(hint)
  const locked = readOnly?.(entity.id) ?? entity.readOnly

  const apply = (fix: Fix, picked?: string) => {
    if (locked) {
      notify.failed(m.read_only())
      return
    }
    const latest = editor.history.staging.graph.hasEntity(entity.id)
    if (!latest) return
    editor.history.perform(actionChangeTags(entity.id, applyFix(latest.tags, fix, picked)))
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
          <span>{m.section_role({ role: roleText(result, role) })}</span>
        </p>
      ) : hint ? null : (
        <p className={MUTED}>{m.section_none()}</p>
      )}
      {text ? <p>{text}</p> : null}
      {hint && hint.fixes.length > 0 ? (
        <ul className="grid gap-2">
          {hint.fixes.map((fix) => (
            <FixCard
              // a picked speed belongs to this road and answer
              key={`${entity.id} ${hint.kind} ${fix.kind}`}
              title={fixTitle(hint, fix)}
              fix={fix}
              tags={stringTags(tags)}
              locked={locked}
              onApply={(picked) => apply(fix, picked)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/** One answer: its heading with "Apply", and the tags it changes, with the speeds to pick in the `maxspeed` row */
function FixCard({
  title,
  fix,
  tags,
  locked,
  onApply,
}: {
  title: string
  fix: Fix
  tags: Record<string, string>
  locked: boolean
  onApply: (picked?: string) => void
}) {
  const [picked, setPicked] = useState<string>()
  const { pick } = fix
  const toPick = pick !== undefined && picked === undefined
  return (
    <li className={CARD} data-testid={`zones-fix-${fix.kind}`}>
      <div className="flex items-start justify-between gap-2">
        <h4 className="min-w-0 text-sm font-medium break-words">{title}</h4>
        <button
          type="button"
          className={APPLY}
          disabled={locked || toPick}
          title={toPick ? m.pick_speed() : undefined}
          onClick={() => onApply(picked)}
        >
          {m.fix_apply()}
        </button>
      </div>
      <TagDiff
        before={tags}
        after={applyFix(tags, fix, picked ?? '?')}
        control={(key) =>
          pick && key === 'maxspeed' ? (
            <div role="radiogroup" aria-label={m.pick_speed()} className={FIELD_OPTION_GROUP}>
              {pick.map((speed) => (
                <button
                  key={speed}
                  type="button"
                  role="radio"
                  aria-checked={picked === speed}
                  disabled={locked}
                  className={`${FIELD_OPTION} font-sans`}
                  onClick={() => setPicked(picked === speed ? undefined : speed)}
                >
                  {speed}
                </button>
              ))}
            </div>
          ) : null
        }
      />
    </li>
  )
}

function stringTags(tags: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(tags)) if (value !== undefined) out[key] = value
  return out
}
