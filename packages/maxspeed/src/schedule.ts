/**
 * The week of a direction: which speed applies on which day at which time, for the bar chart of the field. Pure.
 *
 * A condition of weekdays and times is read like opening_hours: parts are joined by `; `, a later part replaces an
 * earlier one on its days, `off` clears a day, a part without days applies to every day and to holidays. A part that
 * names only weekdays leaves holidays (`PH`) alone. Between the rules of a `:conditional` value the last that matches
 * wins (wiki: docs/research/maxspeed-tagging-wiki.md, section 3). A time range over midnight (`22:00-06:00`) is drawn
 * on the same day, at both ends. Conditions that are not times (`wet`, `weight>7.5`, months) are listed apart.
 */
import type { SpeedRule } from './conditional.ts'

export const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const
export type Day = (typeof WEEK)[number] | 'PH'
export const DAYS: readonly Day[] = [...WEEK, 'PH']

/** One part of a time condition: the days (undefined: every day and holidays) and the minutes, or `off` */
export type TimePart = { days?: Day[]; ranges: [number, number][] | 'off' }
export type OtherCategory = 'weather' | 'vehicle' | 'season' | 'other'

export type TimeReading =
  | { kind: 'times'; parts: TimePart[]; schoolHolidaysOff: boolean }
  | { kind: 'other'; category: OtherCategory }
  | { kind: 'unreadable' }

const DAY_NAME = '(?:Mo|Tu|We|Th|Fr|Sa|Su)'
const DAY_SELECTOR = `(?:${DAY_NAME}(?:-${DAY_NAME})?|PH)`
const TIME = '\\d{2}:\\d{2}'
const RANGES = `${TIME}-${TIME}(?:,${TIME}-${TIME})*`
const PART = new RegExp(`^(?:(${DAY_SELECTOR}(?:,${DAY_SELECTOR})*)(?: |$))?(${RANGES}|off)?$`)
const MONTH = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|winter|summer)\b/
const WEATHER = /^(?:wet|snow)$/
const VEHICLE =
  /^(?:hgv|bus|coach|psv|goods|hazmat|trailer|caravan|motorhome|motorcar|motorcycle|agricultural|delivery|destination|vehicle|motor_vehicle)$|^(?:maxweight|weight|axleload|length|height|width|maxweightrating)/

function minutes(time: string): number {
  const [hours = '0', mins = '0'] = time.split(':')
  return Number(hours) * 60 + Number(mins)
}

function expandSelector(selector: string): Day[] {
  if (selector === 'PH') return ['PH']
  const [first, last = first] = selector.split('-')
  const start = WEEK.indexOf(first as (typeof WEEK)[number])
  const end = WEEK.indexOf(last as (typeof WEEK)[number])
  if (start <= end) return WEEK.slice(start, end + 1)
  // `Sa-Mo` wraps over the week's end
  return [...WEEK.slice(start), ...WEEK.slice(0, end + 1)]
}

/** The ranges of a part as minutes; a range over midnight becomes two ranges of the same day */
function rangesOf(text: string): [number, number][] {
  return text.split(',').flatMap((range) => {
    const [from = '', to = ''] = range.split('-')
    const start = minutes(from)
    const end = minutes(to)
    if (end > start) return [[start, end] as [number, number]]
    return [
      [start, 1440],
      [0, end],
    ] as [number, number][]
  })
}

/** How a (cleaned) condition reads as times, or what other kind of condition it is */
export function readTimes(condition: string): TimeReading {
  const terms = condition.split(' AND ')
  if (terms.length > 1) {
    return { kind: 'other', category: terms.some((t) => VEHICLE.test(t)) ? 'vehicle' : 'other' }
  }
  if (WEATHER.test(condition)) return { kind: 'other', category: 'weather' }
  if (VEHICLE.test(condition)) return { kind: 'other', category: 'vehicle' }
  if (MONTH.test(condition)) return { kind: 'other', category: 'season' }
  const parts: TimePart[] = []
  let schoolHolidaysOff = false
  for (const text of condition.split('; ')) {
    if (text === 'SH off') {
      schoolHolidaysOff = true
      continue
    }
    const match = PART.exec(text)
    if (!match || (match[1] === undefined && match[2] === undefined)) {
      // digits or a day name that did not read: a broken time, not another kind of condition
      return /\d|\b(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/.test(text)
        ? { kind: 'unreadable' }
        : { kind: 'other', category: 'other' }
    }
    const part: TimePart = {
      ranges:
        match[2] === undefined ? [[0, 1440]] : match[2] === 'off' ? 'off' : rangesOf(match[2]),
    }
    if (match[1] !== undefined) part.days = match[1].split(',').flatMap(expandSelector)
    parts.push(part)
  }
  if (parts.length === 0) return { kind: 'other', category: 'other' }
  return { kind: 'times', parts, schoolHolidaysOff }
}

/** One stretch of a day with one speed; `speed` is '' where no speed is known */
export type Segment = { from: number; to: number; speed: string }
/** Days with the same course, in week order; `PH` stands for holidays */
export type ScheduleRow = { days: Day[]; segments: Segment[] }
export type OtherRule = SpeedRule & { category: OtherCategory | 'unreadable' }

export type Schedule = {
  rows: ScheduleRow[]
  /** Rules under conditions that are not weekdays and times */
  others: OtherRule[]
  /** A time rule says `SH off`: it does not apply in school holidays, which the chart does not show */
  schoolHolidaysOff: boolean
  /** Whether any time rule changes the speed somewhere in the week */
  timed: boolean
}

/** The week of one direction: its speed, and its rules in order */
export function scheduleOf(speed: string, rules: readonly SpeedRule[]): Schedule {
  const day: Record<Day, string[]> = Object.fromEntries(
    DAYS.map((name) => [name, Array.from({ length: 1440 }, () => speed)]),
  ) as Record<Day, string[]>
  const others: OtherRule[] = []
  let schoolHolidaysOff = false
  let timed = false
  for (const rule of rules) {
    if (rule.condition === '') continue
    const reading = readTimes(rule.condition)
    if (reading.kind !== 'times') {
      others.push({
        ...rule,
        category: reading.kind === 'other' ? reading.category : 'unreadable',
      })
      continue
    }
    schoolHolidaysOff ||= reading.schoolHolidaysOff
    const cover = new Map<Day, [number, number][]>()
    for (const part of reading.parts) {
      for (const name of part.days ?? DAYS)
        cover.set(name, part.ranges === 'off' ? [] : part.ranges)
    }
    for (const [name, ranges] of cover) {
      for (const [from, to] of ranges) {
        for (let minute = from; minute < to; minute++) {
          if (day[name][minute] !== rule.speed) timed = true
          day[name][minute] = rule.speed
        }
      }
    }
  }
  const segmentsOf = (name: Day): Segment[] => {
    const segments: Segment[] = []
    day[name].forEach((value, minute) => {
      const last = segments.at(-1)
      if (last && last.speed === value) last.to = minute + 1
      else segments.push({ from: minute, to: minute + 1, speed: value })
    })
    return segments
  }
  const rows: ScheduleRow[] = []
  let previous = ''
  for (const name of WEEK) {
    const segments = segmentsOf(name)
    const signature = JSON.stringify(segments)
    const last = rows.at(-1)
    if (last && signature === previous) last.days.push(name)
    else rows.push({ days: [name], segments })
    previous = signature
  }
  const holiday = segmentsOf('PH')
  const sameAsSunday = rows.find(
    (row) => row.days.includes('Su') && JSON.stringify(row.segments) === JSON.stringify(holiday),
  )
  if (sameAsSunday) sameAsSunday.days.push('PH')
  else rows.push({ days: ['PH'], segments: holiday })
  return { rows, others, schoolHolidaysOff, timed }
}
