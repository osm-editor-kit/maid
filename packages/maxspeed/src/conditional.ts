/**
 * Reading and cleaning a maxspeed `:conditional` value: `30 @ (Mo-Fr 07:00-17:00); 80 @ wet`. Pure.
 *
 * The reader is tolerant: it takes the spellings mappers write (`30@(…)`, `Mo - Fr 7:00-17:00`, German weekdays,
 * hour-only ranges `07-17`, a condition without brackets, a missing closing bracket) and gives the rules in the
 * canonical form: `value @ (condition)`, rules joined by `; `, a one-word condition (`wet`) without brackets as the
 * wiki allows (docs/research/maxspeed-tagging-wiki.md, section 3). TILDA's readers accept the same spellings
 * (tilda-geo processing/topics/helper/parse_condition_times.lua), so a cleaned value reads the same there.
 */
import { normalizeSpeed, speedKind } from './speed.ts'

/** Whether a part reads as a speed (`30`, `none`, `walk`) and not as the rest of a condition */
function isSpeed(text: string): boolean {
  const kind = speedKind(text)
  return kind === 'number' || kind === 'none' || kind === 'walk'
}

export type SpeedRule = { speed: string; condition: string }

const DAY_ALIASES: Readonly<Record<string, string>> = {
  mo: 'Mo',
  mon: 'Mo',
  monday: 'Mo',
  montag: 'Mo',
  tu: 'Tu',
  tue: 'Tu',
  tues: 'Tu',
  tuesday: 'Tu',
  di: 'Tu',
  dienstag: 'Tu',
  we: 'We',
  wed: 'We',
  wednesday: 'We',
  mi: 'We',
  mittwoch: 'We',
  th: 'Th',
  thu: 'Th',
  thur: 'Th',
  thurs: 'Th',
  thursday: 'Th',
  do: 'Th',
  donnerstag: 'Th',
  fr: 'Fr',
  fri: 'Fr',
  friday: 'Fr',
  freitag: 'Fr',
  sa: 'Sa',
  sat: 'Sa',
  saturday: 'Sa',
  samstag: 'Sa',
  su: 'Su',
  sun: 'Su',
  sunday: 'Su',
  so: 'Su',
  sonntag: 'Su',
  ph: 'PH',
  sh: 'SH',
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** Words that are written in lower case */
const LOWER_WORDS = new Set([
  'wet',
  'snow',
  'off',
  'winter',
  'summer',
  'sunrise',
  'sunset',
  'dawn',
  'dusk',
])
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)'

/**
 * The condition written the way the wiki and opening_hours write it. Text in quotes (a comment) is left as it is, and
 * so is a condition with quotes as a whole: only spacing is touched there.
 */
export function normalizeCondition(text: string): string {
  let value = text.trim().replace(/\s+/g, ' ')
  if (value.includes('"') || !isTimeCondition(value)) return value
  const hasMonth = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(value)
  value = value.replace(/[A-Za-zÄÖÜäöüß]+/g, (word) => {
    const lower = word.toLowerCase()
    if (lower === 'and') return 'AND'
    const day = DAY_ALIASES[lower]
    if (day !== undefined) return day
    if (MONTHS.includes(lower)) return lower[0]!.toUpperCase() + lower.slice(1)
    if (LOWER_WORDS.has(lower)) return lower
    return word
  })
  // `7:00`, `7.00-17.00` → `07:00`; dots only in a range, so `weight>7.50` stays
  value = value.replace(
    /(?<![\d.])(\d{1,2})[:.](\d{2})\s*-\s*(\d{1,2})[:.](\d{2})(?![\d])/g,
    (_, h1: string, m1: string, h2: string, m2: string) =>
      `${h1.padStart(2, '0')}:${m1}-${h2.padStart(2, '0')}:${m2}`,
  )
  value = value.replace(/(?<![\d.:])(\d):(\d{2})/g, '0$1:$2')
  // hour-only ranges `07-17`, `7-17 Uhr`, `7-17h` (not next to a month: `Nov 01-15` is a date)
  if (!hasMonth) {
    value = value.replace(
      /(?<![\d:.[\]<>=])(\d{1,2})\s*-\s*(\d{1,2})(?:\s*(?:h|Uhr)\b)?(?![\d:.\]])/g,
      (whole, from: string, to: string) =>
        Number(from) <= 24 && Number(to) <= 24
          ? `${from.padStart(2, '0')}:00-${to.padStart(2, '0')}:00`
          : whole,
    )
  }
  value = value
    .replace(new RegExp(`(${DAY})\\s*-\\s*(${DAY})`, 'g'), '$1-$2')
    .replace(new RegExp(`(${DAY})\\s*,\\s*(?=${DAY})`, 'g'), '$1,')
    // `Mo-Fr: 07:00` → `Mo-Fr 07:00`
    .replace(new RegExp(`(${DAY}(?:-${DAY})?):\\s*(?=\\d)`, 'g'), '$1 ')
    .replace(/(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})/g, '$1-$2')
    .replace(/(\d{2}:\d{2})\s*,\s*(?=\d{2}:\d{2})/g, '$1,')
    .replace(/\s*;\s*/g, '; ')
    .replace(/\s*(<=|>=|<|>|=)\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  return value
}

/**
 * Words the cleaning knows besides the weekdays, the months and LOWER_WORDS: `Uhr` and `h` of `7-17 Uhr`, and the
 * vehicle properties of a comparison (`weight>7.5`, whose spaces are taken out)
 */
const TIME_WORDS = new Set(['and', 'uhr', 'h', 'weight', 'length', 'width', 'height', 'axleload'])

/**
 * Whether every word of a condition is one the cleaning knows (a weekday in any of its spellings, a month, `wet`,
 * `AND`). Only then is it cleaned: in any other condition (`week 1-12`, `lanes 1-2`, `weight>7.5`, free text such as
 * `so lange Schule`) a word or a number range means something else, and it is kept as written.
 */
function isTimeCondition(text: string): boolean {
  const words = text.match(/[A-Za-zÄÖÜäöüß]+/g) ?? []
  return words.every((word) => {
    const lower = word.toLowerCase()
    return (
      DAY_ALIASES[lower] !== undefined ||
      MONTHS.includes(lower) ||
      LOWER_WORDS.has(lower) ||
      TIME_WORDS.has(lower)
    )
  })
}

/** The index of the bracket that closes the one at `open`, or -1 */
function closingBracket(text: string, open: number): number {
  let depth = 0
  for (let index = open; index < text.length; index++) {
    if (text[index] === '(') depth++
    else if (text[index] === ')' && --depth === 0) return index
  }
  return -1
}

/** Splits at `;` where the brackets are closed */
function splitRules(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === '(') depth++
    else if (char === ')') depth = Math.max(0, depth - 1)
    else if (char === ';' && depth === 0) {
      parts.push(text.slice(start, index))
      start = index + 1
    }
  }
  parts.push(text.slice(start))
  return parts.map((part) => part.trim()).filter((part) => part !== '')
}

/** The rules of a `:conditional` value, cleaned. A part without `@` after a rule without brackets belongs to its condition. */
export function parseSpeedRules(text: string): SpeedRule[] {
  const rules: { speed: string; condition: string; bare: boolean }[] = []
  for (const part of splitRules(text)) {
    const at = part.indexOf('@')
    if (at < 0) {
      // `30 @ Mo-Fr 07:00-09:00; Sa 08:00-12:00`: the second part goes on the condition; a speed is a rule of its own
      const last = rules.at(-1)
      if (last?.bare && !isSpeed(part)) last.condition = `${last.condition}; ${part}`
      else rules.push({ speed: normalizeSpeed(part), condition: '', bare: false })
      continue
    }
    let condition = part.slice(at + 1).trim()
    let bracketed = condition.startsWith('(')
    if (bracketed) {
      const close = closingBracket(condition, 0)
      if (close === condition.length - 1) condition = condition.slice(1, -1)
      // a missing closing bracket is added by the writer
      else if (close < 0) condition = condition.slice(1)
      // text after the bracket (`(Mo-Fr 07:00-17:00) AND wet`): the condition is all of it, and the writer adds no
      // brackets around a condition that starts with its own (formatSpeedRules)
      else bracketed = false
    }
    rules.push({
      speed: normalizeSpeed(part.slice(0, at).replace(/[()]/g, '')),
      condition: condition.trim(),
      bare: !bracketed,
    })
  }
  return rules.map(({ speed, condition }) => ({ speed, condition: normalizeCondition(condition) }))
}

/** The `:conditional` value of rules: brackets around every condition but a single word (`80 @ wet`) */
export function formatSpeedRules(rules: readonly SpeedRule[]): string {
  return rules
    .filter((rule) => rule.speed !== '' || rule.condition !== '')
    .map((rule) => {
      if (rule.condition === '') return rule.speed
      const ownBrackets = rule.condition.startsWith('(') && closingBracket(rule.condition, 0) > 0
      return /^[a-z_]+$/.test(rule.condition) || ownBrackets
        ? `${rule.speed} @ ${rule.condition}`
        : `${rule.speed} @ (${rule.condition})`
    })
    .join('; ')
}

/** The value cleaned; the same text when there is nothing to clean */
export function normalizeConditional(text: string): string {
  const cleaned = formatSpeedRules(parseSpeedRules(text))
  return cleaned === '' ? text.trim() : cleaned
}
