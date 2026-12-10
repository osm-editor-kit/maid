/**
 * A value from a short list: a button per usual value and "Other", which opens a small text field for any other
 * value. The text field shows on its own when the value is none of the buttons, so a person sees buttons where the
 * value is one and the text where it is not. Choosing the pressed button again clears the value. Used for the speed
 * and the reason of the maxspeed field.
 */
import { useState } from 'react'
import { m } from './messages.ts'

export type Choice = {
  value: string
  label: string
  /** A tooltip, e.g. where a default comes from */
  title?: string
  /** A default that is understood but not tagged: dashed, in the accent colour */
  isDefault?: boolean
}

export const CHIP =
  'h-6 min-w-8 rounded border border-zinc-950/10 px-1.5 text-xs text-zinc-700 hover:bg-zinc-950/5 aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white disabled:opacity-60 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10'
const DEFAULT_CHIP =
  'border-dashed border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-300'
const TEXT =
  'h-6 min-w-0 rounded border border-zinc-950/15 bg-white px-1.5 text-xs text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-white/15 dark:bg-zinc-950 dark:text-white'

export function ChoiceChips(props: {
  value: string
  choices: readonly Choice[]
  ariaLabel: string
  placeholder: string
  /** Width class of the text field, e.g. `w-24` */
  textWidth: string
  onChange: ((value: string) => void) | undefined
}) {
  const { value, choices, onChange } = props
  const [other, setOther] = useState(false)
  const known = choices.some((choice) => choice.value === value)
  const showText = other || (value !== '' && !known)
  // opened by "Other" while a button is pressed: the field starts empty, for the other value
  const textValue = known ? '' : value
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      {choices.map((choice) => (
        <button
          key={choice.value}
          type="button"
          className={choice.isDefault && value !== choice.value ? DEFAULT_CHIP : CHIP}
          title={choice.title}
          aria-pressed={value === choice.value}
          disabled={!onChange}
          onClick={() => {
            setOther(false)
            onChange?.(value === choice.value ? '' : choice.value)
          }}
        >
          {choice.label}
        </button>
      ))}
      {showText ? (
        <OtherText
          key={textValue}
          value={textValue}
          ariaLabel={props.ariaLabel}
          placeholder={props.placeholder}
          className={`${TEXT} ${props.textWidth}`}
          autoFocus={other}
          onCommit={
            onChange
              ? (text) => {
                  setOther(false)
                  if (text !== '' || !known) onChange(text)
                }
              : undefined
          }
        />
      ) : (
        <button type="button" className={CHIP} disabled={!onChange} onClick={() => setOther(true)}>
          {m.maxspeed_other()}
        </button>
      )}
    </div>
  )
}

function OtherText(props: {
  value: string
  ariaLabel: string
  placeholder: string
  className: string
  autoFocus: boolean
  onCommit: ((text: string) => void) | undefined
}) {
  const { value, onCommit } = props
  const [text, setText] = useState(value)
  return (
    <input
      type="text"
      autoComplete="off"
      spellCheck={false}
      aria-label={props.ariaLabel}
      placeholder={props.placeholder}
      className={props.className}
      // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened by "Other": the person wants to type
      autoFocus={props.autoFocus}
      value={text}
      readOnly={!onCommit}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        if (text.trim() !== value) onCommit?.(text.trim())
        else onCommit?.(value)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
    />
  )
}
