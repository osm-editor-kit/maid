import { CheckIcon, PlusIcon } from '@heroicons/react/16/solid'
import { m } from '@osm-editor-kit/maid-i18n'
import type { Field } from '@osm-editor-kit/maid-presets'
import { useId, useState, type KeyboardEvent } from 'react'
import { twMerge } from 'tailwind-merge'
import { Flyout } from '../Flyout.tsx'
import { PLAIN_INPUT } from '../plain-input.ts'
import { toolButtonClass } from '../Toolbar.tsx'
import { rowKey, searchFields, sharedLabelIds } from './add-field-logic.ts'
import { HINT } from './fields/shared.ts'
import { EMPTY_NOTE, keepFocus, listboxMove, listRow, revealRow } from './listbox.ts'
import { SearchField } from './SearchField.tsx'

/**
 * The "Add field" button: it opens a flyout with a search field over the fields that are not rows
 * yet. A search also lists the fields that are rows already, after the others and marked "already
 * shown": picking one goes to its row (`onReveal`), so a field is found even where it is not
 * expected. The search field has the focus when the flyout opens. Typing filters the fields (label, id
 * and keys). Up and Down move the highlighted row, Enter or a click picks it, Escape closes the
 * flyout and gives the focus back to the button. A pick is reported through `onPick`; the parent
 * shows the row and gives it the focus.
 */
export function AddField(props: {
  fields: readonly Field[]
  /** The fields that are rows already */
  shown: readonly Field[]
  onPick: (field: Field) => void
  onReveal: (field: Field) => void
}) {
  const { fields, shown, onPick, onReveal } = props
  const baseId = useId()
  const listId = `${baseId}-list`
  const optionId = (index: number) => `${baseId}-option-${index}`

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  // the highlighted row; the first one until the user moves
  const [activeIndex, setActiveIndex] = useState(0)

  // the rows only come up in a search: the list without a query stays the fields to add
  const results =
    query.trim() === ''
      ? [...fields]
      : [...searchFields(fields, query), ...searchFields(shown, query)]
  const shownIds = new Set(shown.map((field) => field.id))
  const active = results.length === 0 ? -1 : Math.min(activeIndex, results.length - 1)
  // the labels that two of the offered fields share: their rows also show the key
  const sharedLabels = sharedLabelIds(fields)

  function setFlyoutOpen(next: boolean) {
    // every opening starts with an empty search; a closing flyout keeps its list while it fades
    if (next) {
      setQuery('')
      setActiveIndex(0)
    }
    setOpen(next)
  }

  function moveTo(index: number) {
    setActiveIndex(index)
    revealRow(optionId(index))
  }

  function pick(field: Field) {
    setOpen(false)
    if (shownIds.has(field.id)) onReveal(field)
    else onPick(field)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End': {
        event.preventDefault()
        const next = listboxMove(event.key, active, results.length)
        if (next !== undefined) moveTo(next)
        return
      }
      case 'Enter': {
        event.preventDefault()
        const field = results[active]
        if (field) pick(field)
        return
      }
      case 'Escape':
        // the flyout's key: the editor does not see it, as in the preset picker's search field
        event.preventDefault()
        event.stopPropagation()
        setFlyoutOpen(false)
        return
    }
  }

  return (
    <Flyout
      label={m.ui_add_field()}
      placement="right-start"
      className="w-72"
      open={open}
      onOpenChange={setFlyoutOpen}
      trigger={
        <button
          type="button" // as high as the buttons of the edit bar under the header, at the right edge of the list
          className={twMerge(toolButtonClass(true, open), 'h-8 gap-1.5 self-end px-2.5 touch:h-11')}
        >
          <PlusIcon aria-hidden="true" className="size-4" />
          {m.ui_add_field()}
        </button>
      }
    >
      <div className="grid gap-2 p-2">
        <SearchField
          {...PLAIN_INPUT}
          type="search"
          role="combobox"
          spellCheck={false}
          placeholder={m.ui_search_fields()}
          aria-label={m.ui_search_fields()}
          value={query}
          aria-expanded={results.length > 0}
          aria-controls={results.length > 0 ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          onChange={(event) => {
            setQuery(event.currentTarget.value)
            setActiveIndex(0)
          }}
          onKeyDown={onKeyDown}
        />
        {/* what a screen reader hears when the search changes; the visible note is for sighted users */}
        <p aria-live="polite" className="sr-only">
          {results.length === 0
            ? m.ui_no_field_matches()
            : results.length === 1
              ? m.ui_field_count_one()
              : m.ui_field_count_other({ count: results.length })}
        </p>

        {results.length === 0 ? (
          <p className={EMPTY_NOTE}>{m.ui_no_field_matches()}</p>
        ) : (
          <div
            id={listId}
            role="listbox"
            aria-label={m.ui_fields_to_add()}
            // keeps the focus in the search field while a row is clicked
            onMouseDown={keepFocus}
            className="grid max-h-80 overflow-y-auto"
          >
            {results.map((field, index) => (
              <div
                key={field.id}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                onClick={() => pick(field)}
                className={`flex h-8 cursor-pointer items-center gap-2 px-2 ${listRow({ active: index === active })}`}
              >
                <span
                  className={`min-w-0 flex-1 truncate ${shownIds.has(field.id) ? 'text-zinc-500 dark:text-zinc-400' : ''}`}
                >
                  {field.label}
                </span>
                {sharedLabels.has(field.id) ? (
                  <span className={`${HINT} max-w-[45%] shrink font-mono`}>{rowKey(field)}</span>
                ) : null}
                {shownIds.has(field.id) ? (
                  <span className={`${HINT} flex shrink-0 items-center gap-1`}>
                    <CheckIcon aria-hidden="true" className="size-4" />
                    {m.ui_field_shown()}
                  </span>
                ) : field.universal ? (
                  <span className={`${HINT} shrink-0`}>{m.ui_field_general()}</span>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </Flyout>
  )
}
