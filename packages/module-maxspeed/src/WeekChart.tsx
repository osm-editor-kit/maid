/**
 * The week of one direction as bars: a row per group of days with the same course, a segment per speed, as TILDA's
 * inspector draws it. Rules that are not times (wet, weight) are listed below.
 */
import { scheduleOf, speedKmh, WEEK, type Day, type SpeedRule } from '@osm-editor-kit/maid-maxspeed'
import { m } from './messages.ts'

/** The bar colour of a speed: slow green, fast red; no limit grey, unknown striped grey */
function colour(speed: string): string {
  const kmh = speedKmh(speed)
  if (kmh === undefined) return 'bg-zinc-300 text-zinc-800 dark:bg-zinc-600 dark:text-zinc-100'
  if (kmh === Number.POSITIVE_INFINITY) return 'bg-zinc-500 text-white'
  if (kmh <= 10) return 'bg-teal-600 text-white'
  if (kmh <= 20) return 'bg-emerald-600 text-white'
  if (kmh <= 30) return 'bg-emerald-500 text-white'
  if (kmh <= 40) return 'bg-lime-500 text-zinc-900'
  if (kmh <= 50) return 'bg-orange-400 text-zinc-900'
  if (kmh <= 70) return 'bg-orange-600 text-white'
  return 'bg-red-600 text-white'
}

export function dayName(day: Day): string {
  switch (day) {
    case 'Mo':
      return m.maxspeed_day_mo()
    case 'Tu':
      return m.maxspeed_day_tu()
    case 'We':
      return m.maxspeed_day_we()
    case 'Th':
      return m.maxspeed_day_th()
    case 'Fr':
      return m.maxspeed_day_fr()
    case 'Sa':
      return m.maxspeed_day_sa()
    case 'Su':
      return m.maxspeed_day_su()
    case 'PH':
      return m.maxspeed_day_ph()
  }
}

/** `Mo–Fr`, `Sa`, `So, Feiertag`: runs of following days joined by a dash */
export function daysLabel(days: readonly Day[]): string {
  const parts: string[] = []
  let run: Day[] = []
  const flush = () => {
    if (run.length === 0) return
    parts.push(run.length === 1 ? dayName(run[0]!) : `${dayName(run[0]!)}–${dayName(run.at(-1)!)}`)
    run = []
  }
  for (const day of days) {
    const last = run.at(-1)
    const follows =
      last !== undefined &&
      day !== 'PH' &&
      last !== 'PH' &&
      WEEK.indexOf(day) === WEEK.indexOf(last) + 1
    if (!follows) flush()
    run.push(day)
  }
  flush()
  return parts.join(', ')
}

export function speedLabel(speed: string): string {
  if (speed === '') return '?'
  if (speed === 'none') return m.maxspeed_none_short()
  if (speed === 'walk') return m.maxspeed_walk_short()
  return speed
}

const TICKS = [0, 6, 12, 18, 24]

export function WeekChart(props: { speed: string; rules: readonly SpeedRule[]; title?: string }) {
  const schedule = scheduleOf(props.speed, props.rules)
  return (
    <figure className="grid min-w-0 gap-1">
      {props.title ? (
        <figcaption className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {props.title}
        </figcaption>
      ) : null}
      <div className="grid grid-cols-[max-content_1fr] items-center gap-x-2 gap-y-0.5">
        {schedule.rows.map((row) => (
          <div key={row.days.join()} className="contents">
            <span className="text-xs text-zinc-600 dark:text-zinc-400">{daysLabel(row.days)}</span>
            <div className="flex h-5 min-w-0 overflow-hidden rounded-sm">
              {row.segments.map((segment) => {
                const width = ((segment.to - segment.from) / 1440) * 100
                return (
                  <div
                    key={segment.from}
                    title={`${minutesText(segment.from)}–${minutesText(segment.to)}: ${speedLabel(segment.speed)}`}
                    className={`flex items-center justify-center border-r border-white/60 text-[11px] leading-none tabular-nums last:border-r-0 dark:border-zinc-900/60 ${colour(segment.speed)}`}
                    style={{ width: `${width}%` }}
                  >
                    {width >= 8 ? speedLabel(segment.speed) : null}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
        <span />
        <div className="flex justify-between text-[10px] text-zinc-500 tabular-nums dark:text-zinc-400">
          {TICKS.map((hour) => (
            <span key={hour}>{`${hour}:00`}</span>
          ))}
        </div>
      </div>
      {schedule.schoolHolidaysOff ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {m.maxspeed_school_holidays_off()}
        </p>
      ) : null}
      {schedule.others.length > 0 ? (
        <ul className="grid gap-0.5 text-xs text-zinc-700 dark:text-zinc-300">
          {schedule.others.map((rule) => (
            <li key={`${rule.speed} ${rule.condition}`} className="flex items-baseline gap-1.5">
              <span
                className={`inline-block min-w-7 rounded-sm px-1 text-center tabular-nums ${colour(rule.speed)}`}
              >
                {speedLabel(rule.speed)}
              </span>
              <span>
                {categoryText(rule.category)} <code className="font-mono">{rule.condition}</code>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </figure>
  )
}

function categoryText(category: string): string {
  switch (category) {
    case 'weather':
      return m.maxspeed_category_weather()
    case 'vehicle':
      return m.maxspeed_category_vehicle()
    case 'season':
      return m.maxspeed_category_season()
    case 'unreadable':
      return m.maxspeed_category_unreadable()
    default:
      return m.maxspeed_category_other()
  }
}

function minutesText(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
