/**
 * The choices of the viewer's "Use photo" menu: the image keys the open photo can be added to on the selected feature,
 * each with the value it would write. Pure: no React, no store, no network. The keys are the field's offered keys of
 * the photo's provider (`mapillary`, `mapillary:forward`, the bike lane sides, the traffic sign sources, as the Radnetz
 * fork's image buttons), then any other image key of that provider the feature already has.
 */
import {
  appendId,
  hasId,
  imageKeysWithValue,
  isOnlyId,
  OFFERED_KEYS,
  otherIds,
  providerOfKey,
  removeId,
  targetKey,
  type ImageProvider,
} from './image-keys.ts'

type Tags = Readonly<Record<string, string | undefined>>

export type UseOption = {
  key: string
  /** The feature has the photo under this key: choosing it removes the id again */
  present: boolean
  /** The value the key gets: the id added, or (when present) removed; undefined removes the tag */
  value: string | undefined
  /** How many other photos the key has: the ones a replacement takes out */
  others: number
  /** The photo is the key's only one already: a replacement changes nothing */
  only: boolean
  /** The key the person is working on: the row last focused in the field, else the provider's default key */
  suggested: boolean
}

/** The keys of the menu for a photo of this provider on a feature with these tags, in the menu's order */
export function photoUseKeys(provider: ImageProvider, tags: Tags) {
  const offered = OFFERED_KEYS.filter((key) => providerOfKey(key) === provider)
  const defined = Object.fromEntries(
    Object.entries(tags).filter((entry): entry is [string, string] => entry[1] !== undefined),
  )
  const tagged = imageKeysWithValue(defined).filter(
    (key) => providerOfKey(key) === provider && !offered.includes(key),
  )
  return [...offered, ...tagged]
}

export function photoUseOptions(input: {
  photoId: string
  provider: ImageProvider
  tags: Tags
  /** The row last focused in the "Street-level images" field, if any */
  activeKey: string | null
}): UseOption[] {
  const { photoId, provider, tags, activeKey } = input
  const suggested = targetKey(
    provider,
    activeKey === null ? null : { rowId: 'row', key: activeKey },
    'row',
  )
  return photoUseKeys(provider, tags).map((key) => {
    const present = hasId(tags[key], photoId)
    return {
      key,
      present,
      value: present ? removeId(tags[key], photoId) : appendId(tags[key], photoId),
      others: otherIds(tags[key], photoId),
      only: isOnlyId(tags[key], photoId),
      suggested: key === suggested,
    }
  })
}

/** What choosing an option writes: the change of the tags, and which of the undo texts names it */
export type UseChange =
  | { kind: 'add' | 'replace'; tags: { set: Record<string, string> } }
  | { kind: 'remove'; tags: { set: Record<string, string> } | { remove: string[] } }

/**
 * The change for a choice. A plain one adds the photo, or takes it out where it is already. With `replace` (Shift) the
 * photo becomes the key's only one: the other ids go, a key without a value gets the photo as with a plain choice, and
 * where it is the only one already nothing changes (null), so that Shift never removes the photo.
 */
export function changeOf(option: UseOption, photoId: string, replace: boolean): UseChange | null {
  const { key, value } = option
  if (replace) {
    if (option.only) return null
    return { kind: option.others > 0 ? 'replace' : 'add', tags: { set: { [key]: photoId } } }
  }
  if (value === undefined) return { kind: 'remove', tags: { remove: [key] } }
  return { kind: option.present ? 'remove' : 'add', tags: { set: { [key]: value } } }
}

/**
 * What the key's photo shows, by the parts of the key, for the option's tooltip: the sign the photo is evidence for
 * (`source:…`) or the part of the street it shows. `tag` is the tag a source key proves (`traffic_sign`,
 * `cycleway:right:traffic_sign`); null for a key that is no source.
 */
export function sourceTagOf(key: string): string | null {
  const match = key.match(/^source:(.+):(?:mapillary|panoramax)(?::(?:forward|backward|\d+))?$/)
  return match?.[1] ?? null
}
