import type { SignType } from '@osm-traffic-signs/converter'
import { useEffect, useState } from 'react'
import { loadCatalogue, loadedCatalogue, type Country } from './catalogue.ts'

type CatalogueState = { country: Country; catalogue: readonly SignType[] | null }

/** The catalogue of a country: undefined while it loads, null when it failed to load */
export function useCatalogue(country: Country): readonly SignType[] | null | undefined {
  const [state, setState] = useState<CatalogueState | undefined>(() => {
    const catalogue = loadedCatalogue(country)
    return catalogue ? { country, catalogue } : undefined
  })
  useEffect(
    function loadCountryCatalogue() {
      let cancelled = false
      loadCatalogue(country).then(
        (catalogue) => {
          if (!cancelled) setState({ country, catalogue })
        },
        () => {
          if (!cancelled) setState({ country, catalogue: null })
        },
      )
      return () => {
        cancelled = true
      }
    },
    [country],
  )
  return state && state.country === country ? state.catalogue : undefined
}
