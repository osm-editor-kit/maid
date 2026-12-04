/**
 * The tagging schema's translation file of a language, for `PresetData.localized`. Each file is a chunk of its own
 * (about 100 kB gzipped), fetched only for its language. English and a language Maid has no file for give
 * undefined: the English file is part of the presets' data (default.ts). Language variants (`de-CH`) are not read.
 */
export function loadPresetTranslations(locale: string): Promise<unknown> {
  return loadFile(locale).then((file) => withCorrections(locale, file))
}

/**
 * Maid's corrections of the schema's translations, by language and path below `presets` (ADR 0009, translations
 * item 3), so a word matches Maid's glossary (packages/i18n/GLOSSARY.md).
 */
const CORRECTIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  // the German traffic term (StVO), as Maid's own fields say it
  de: { 'fields.traffic_sign.label': 'Verkehrszeichen' },
}

/** The file with Maid's corrections of its language written in; a path the file lacks is skipped */
function withCorrections(locale: string, file: unknown): unknown {
  const corrections = CORRECTIONS[locale]
  const presets = (file as Record<string, { presets?: unknown }> | undefined)?.[locale]?.presets
  if (corrections === undefined || presets === undefined) return file
  for (const [path, text] of Object.entries(corrections)) {
    const keys = path.split('.')
    const last = keys.pop()!
    let node = presets as Record<string, unknown> | undefined
    for (const key of keys) node = node?.[key] as Record<string, unknown> | undefined
    if (node !== undefined && typeof node[last] === 'string') node[last] = text
  }
  return file
}

function loadFile(locale: string): Promise<unknown> {
  switch (locale) {
    case 'de':
      return import('@openstreetmap/id-tagging-schema/dist/translations/de.min.json').then(
        (file) => file.default,
      )
    case 'fr':
      return import('@openstreetmap/id-tagging-schema/dist/translations/fr.min.json').then(
        (file) => file.default,
      )
    case 'es':
      return import('@openstreetmap/id-tagging-schema/dist/translations/es.min.json').then(
        (file) => file.default,
      )
    default:
      return Promise.resolve(undefined)
  }
}
