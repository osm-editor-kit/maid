/**
 * A time range in one field, `07:00 – 17:00`, after the date range picker of the vacation planner (one field, start and
 * end, a button that opens a picker where the first and the last click make the range). Here the picker is a grid of
 * the 24 hours: click the first hour and the last hour; a last hour before the first runs over midnight (22 and 5 give
 * `22:00–06:00`). Minutes are typed. No library: React Aria has no time range picker, and the grid is small.
 */
import { ClockIcon } from '@heroicons/react/16/solid'
import { useState, type ReactNode } from 'react'
import { hourRangeOf, parseTime } from './field-logic.ts'
import { m } from './messages.ts'

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

export function TimeRangeField(props: {
  from: string
  to: string
  onChange: ((from: string, to: string) => void) | undefined
  /** Shown right of the field, on its line (the remove button) */
  trailing?: ReactNode
}) {
  const { from, to, onChange } = props
  const [open, setOpen] = useState(false)
  const [first, setFirst] = useState<number | undefined>(undefined)
  const covered = coveredHours(from, to)
  const pick = (hour: number) => {
    if (first === undefined) {
      setFirst(hour)
      return
    }
    const range = hourRangeOf(first, hour)
    setFirst(undefined)
    setOpen(false)
    onChange?.(range.from, range.to)
  }
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex min-w-0 items-center gap-1">
        <div className="flex h-8 w-fit min-w-0 items-center gap-0.5 rounded-md border border-zinc-950/15 bg-white py-0.5 pr-0.5 pl-2 text-sm leading-none focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600 dark:border-white/15 dark:bg-zinc-950 touch:h-11">
          <TimeText
            key={`from ${from}`}
            value={from}
            label={m.maxspeed_from()}
            onCommit={onChange ? (time) => onChange(time, to) : undefined}
          />
          <span aria-hidden="true" className="text-zinc-400">
            –
          </span>
          <TimeText
            key={`to ${to}`}
            value={to}
            label={m.maxspeed_to()}
            onCommit={onChange ? (time) => onChange(from, time) : undefined}
          />
          <button
            type="button"
            aria-label={m.maxspeed_pick_hours()}
            title={m.maxspeed_pick_hours()}
            aria-expanded={open}
            disabled={!onChange}
            className="ml-1 flex size-6 shrink-0 items-center justify-center rounded text-zinc-500 hover:bg-zinc-950/5 hover:text-zinc-900 disabled:opacity-50 dark:hover:bg-white/10 dark:hover:text-zinc-100"
            onClick={() => {
              setFirst(undefined)
              setOpen(!open)
            }}
          >
            <ClockIcon aria-hidden="true" className="size-4" />
          </button>
        </div>
        {props.trailing}
      </div>
      {open ? (
        <div className="grid w-fit gap-1 rounded-md border border-zinc-950/10 p-1.5 dark:border-white/10">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {first === undefined ? m.maxspeed_pick_first_hour() : m.maxspeed_pick_last_hour()}
          </p>
          <div className="grid grid-cols-6 gap-0.5">
            {HOURS.map((hour) => {
              const chosen = first === hour
              const inRange = first === undefined && covered.has(hour)
              return (
                <button
                  key={hour}
                  type="button"
                  aria-pressed={chosen || inRange}
                  className={`h-6 w-8 rounded-sm text-xs tabular-nums ${
                    chosen
                      ? 'bg-blue-700 text-white'
                      : inRange
                        ? 'bg-blue-100 text-blue-950 dark:bg-blue-900/60 dark:text-blue-50'
                        : 'text-zinc-700 hover:bg-zinc-950/5 dark:text-zinc-300 dark:hover:bg-white/10'
                  }`}
                  onClick={() => pick(hour)}
                >
                  {String(hour).padStart(2, '0')}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** The whole hours a range touches, for the grid; over midnight it wraps */
function coveredHours(from: string, to: string): Set<number> {
  const start = parseTime(from)
  const end = parseTime(to)
  const hours = new Set<number>()
  if (start === undefined || end === undefined) return hours
  const startHour = Number(start.slice(0, 2))
  const endMinutes = Number(end.slice(0, 2)) * 60 + Number(end.slice(3))
  const lastHour = Math.ceil(endMinutes / 60) - 1
  for (let step = 0, hour = startHour; step < 24; step++, hour = (hour + 1) % 24) {
    hours.add(hour)
    if (hour === (lastHour + 24) % 24) break
  }
  return hours
}

/** `HH:MM` as text: takes `7`, `730`, `7.30`, `7:30`; a value that does not read goes back */
function TimeText(props: {
  value: string
  label: string
  onCommit: ((time: string) => void) | undefined
}) {
  const { value, label, onCommit } = props
  const [text, setText] = useState(value)
  return (
    <input
      name="maxspeed-time"
      type="text"
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      aria-label={label}
      placeholder="00:00"
      className="h-full w-[5.5ch] bg-transparent text-center tabular-nums outline-none placeholder:text-zinc-400"
      value={text}
      readOnly={!onCommit}
      onChange={(event) => setText(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => {
        const time = parseTime(text)
        if (time === undefined) setText(value)
        else if (time !== value) onCommit?.(time)
        else setText(time)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
    />
  )
}
