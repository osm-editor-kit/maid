import { locationOf } from '../geo.ts'
import { m } from '../messages.ts'
import type { Rule } from '../types.ts'

/**
 * Sources that OSM must not use as a reference, from iD's `incompatible_source`. `exceptRegex`
 * excludes the sources that only look like them (Google Books, Drive and Sites, Google's open
 * building datasets, Amap's road names). `goo.gl` is Google's own shortener, so its links count.
 */
const incompatibleRules: readonly {
  id: string
  regex: RegExp
  exceptRegex?: RegExp
  readonly reference: string
}[] = [
  {
    id: 'amap',
    regex: /(^amap$|^amap\.com|autonavi|mapabc|高德)/i,
    exceptRegex: /高德([路山桥街巷]|大道)/i,
    get reference() {
      return m.validation_incompatible_source_amap()
    },
  },
  {
    id: 'baidu',
    regex: /(baidu|mapbar|百度)/i,
    get reference() {
      return m.validation_incompatible_source_baidu()
    },
  },
  {
    id: 'google',
    regex: /(google|\bgoo\.gl\b)/i,
    exceptRegex:
      /((books|drive|sites)\.(google|goo\.gl)|google\s?(books|drive|plus))|(esri\/Google_(Africa|Open)_Buildings)/i,
    get reference() {
      return m.validation_incompatible_source_google()
    },
  },
]

/** The rules a single source value matches, e.g. `Google Maps` matches `google` */
function incompatibleRulesFor(source: string) {
  return incompatibleRules.filter(
    (rule) => rule.regex.test(source) && !rule.exceptRegex?.test(source),
  )
}

/** A mention of a proprietary product in a text: the product's rule, the words that matched, and why it is refused */
export type IncompatibleMention = { product: string; value: string; reference: string }

/**
 * The proprietary products a free text names, as iD's `getIncompatibleSources` finds them in a changeset's comment
 * or source: one mention per product, in the order of the rules. `value` is the first matching words (iD's
 * `rule.regex.exec(text)[1]`), for the warning "You mentioned "Google" ...". An empty or absent text mentions none.
 */
export function incompatibleSourceMentions(text: string | undefined): IncompatibleMention[] {
  if (!text) return []
  return incompatibleRulesFor(text).map((rule) => ({
    product: rule.id,
    value: rule.regex.exec(text)?.[1] ?? '',
    reference: rule.reference,
  }))
}

/**
 * Features whose `source` tag names a proprietary product (Google, Baidu, Amap). One issue per
 * source value and matching product. The fix is by hand: iD's fix only says "remove proprietary
 * data" and changes nothing, so Maid offers none.
 */
export const incompatibleSource: Rule = {
  id: 'incompatible_source',
  get label() {
    return m.validation_rule_incompatible_source()
  },
  validate(entity, { graph }) {
    const sourceTag = entity.tags.source
    if (!sourceTag) return []
    const loc = locationOf(entity, graph)
    return sourceTag.split(';').flatMap((source) =>
      incompatibleRulesFor(source).map((matched) => ({
        id: `incompatible_source:${entity.id}:${source}:${matched.id}`,
        rule: 'incompatible_source',
        severity: 'warning',
        message: m.validation_incompatible_source_message({ source, reference: matched.reference }),
        entityIds: [entity.id],
        ...(loc ? { loc } : {}),
        fixes: [],
        data: { source, product: matched.id },
      })),
    )
  },
}
