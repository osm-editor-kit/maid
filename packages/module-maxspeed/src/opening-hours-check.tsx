/**
 * What opening_hours.js says about a condition Maid's own reader could not read. The library (the one the Traffic Sign
 * Tool uses, about 160 kB gzip with its holiday data) is loaded only when such a condition is shown, so it is not
 * part of the editor's first load.
 */
import { Suspense, use } from 'react'
import { m } from './messages.ts'

type OpeningHours = typeof import('opening_hours').default

let library: Promise<OpeningHours> | undefined
function load(): Promise<OpeningHours> {
  library ??= import('opening_hours').then((module) => module.default)
  return library
}

const verdicts = new Map<string, Promise<string>>()

/** The first error or warning of opening_hours for the condition, '' when it has none */
function verdict(condition: string): Promise<string> {
  let found = verdicts.get(condition)
  if (!found) {
    found = load().then((OpeningHoursClass) => {
      try {
        const value = new OpeningHoursClass(condition, null, 0)
        return value.getWarnings()[0] ?? ''
      } catch (error) {
        return String(error)
      }
    })
    verdicts.set(condition, found)
  }
  return found
}

function Verdict({ condition }: { condition: string }) {
  const text = use(verdict(condition))
  if (text === '') return null
  return (
    <p className="text-xs break-words text-red-700 dark:text-red-400">
      {m.maxspeed_opening_hours_says()} <span className="font-mono">{text}</span>
    </p>
  )
}

export function OpeningHoursCheck({ condition }: { condition: string }) {
  return (
    <Suspense fallback={null}>
      <Verdict condition={condition} />
    </Suspense>
  )
}
