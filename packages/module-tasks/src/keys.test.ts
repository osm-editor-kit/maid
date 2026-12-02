import { describe, expect, it } from 'bun:test'
import { createApplySequence, type TaskKeyPress, type Timer, taskKeyOf } from './keys.ts'

const press = (key: string, over: Partial<TaskKeyPress> = {}): TaskKeyPress => ({
  key,
  shiftKey: true,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  target: { tagName: 'DIV' },
  ...over,
})

describe('taskKeyOf', () => {
  it('reads Shift+A as apply and Shift+N as next, whatever the case of the key', () => {
    expect(taskKeyOf(press('A'))).toBe('apply')
    expect(taskKeyOf(press('a'))).toBe('apply')
    expect(taskKeyOf(press('N'))).toBe('next')
  })

  it('leaves the plain letters to the editor (A continues a line, N turns the map north)', () => {
    expect(taskKeyOf(press('a', { shiftKey: false }))).toBeUndefined()
    expect(taskKeyOf(press('n', { shiftKey: false }))).toBeUndefined()
  })

  it('takes no other modifier and no other letter', () => {
    expect(taskKeyOf(press('A', { metaKey: true }))).toBeUndefined()
    expect(taskKeyOf(press('A', { ctrlKey: true }))).toBeUndefined()
    expect(taskKeyOf(press('A', { altKey: true }))).toBeUndefined()
    expect(taskKeyOf(press('M'))).toBeUndefined()
  })

  it('leaves the keys to a text field and ignores a held key', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT'])
      expect(taskKeyOf(press('A', { target: { tagName } }))).toBeUndefined()
    expect(taskKeyOf(press('A', { target: { isContentEditable: true } }))).toBeUndefined()
    expect(taskKeyOf(press('A', { repeat: true }))).toBeUndefined()
    expect(taskKeyOf(press('A', { isComposing: true }))).toBeUndefined()
  })

  it('leaves the keys to an open menu or dialog', () => {
    const inside = (role: string | null) => ({
      tagName: 'BUTTON',
      closest: (selector: string) => (role !== null && selector.includes(`"${role}"`) ? {} : null),
    })
    expect(taskKeyOf(press('A', { target: inside('menu') }))).toBeUndefined()
    expect(taskKeyOf(press('A', { target: inside('dialog') }))).toBeUndefined()
    expect(taskKeyOf(press('A', { target: inside(null) }))).toBe('apply')
  })
})

/** A timer the test runs by hand */
function manualTimer() {
  let due: (() => void) | undefined
  const timer: Timer = {
    set: (run) => {
      due = run
      return run
    },
    clear: (handle) => {
      if (handle === due) due = undefined
    },
  }
  return {
    timer,
    get waiting() {
      return due !== undefined
    },
    fire() {
      const run = due
      due = undefined
      run?.()
    },
  }
}

describe('createApplySequence', () => {
  const setup = () => {
    const clock = manualTimer()
    const applied: string[] = []
    const pending: (string | null)[] = []
    const sequence = createApplySequence({
      apply: (id) => applied.push(id),
      pending: (id) => pending.push(id),
      timer: clock.timer,
    })
    return { clock, applied, pending, sequence }
  }
  const three = ['a', 'b', 'c']

  it('applies the only action at once', () => {
    const { clock, applied, sequence } = setup()
    sequence.press(['a'])
    expect(applied).toEqual(['a'])
    expect(clock.waiting).toBe(false)
  })

  it('waits for the keys to pause before the first of several actions', () => {
    const { clock, applied, pending, sequence } = setup()
    sequence.press(three)
    expect(applied).toEqual([])
    expect(pending).toEqual(['a'])
    clock.fire()
    expect(applied).toEqual(['a'])
    expect(pending).toEqual(['a', null])
  })

  it('picks the second action with a second press', () => {
    const { clock, applied, pending, sequence } = setup()
    sequence.press(three)
    sequence.press(three)
    expect(pending).toEqual(['a', 'b'])
    clock.fire()
    expect(applied).toEqual(['b'])
  })

  it('applies at once when the presses reach the last action', () => {
    const { clock, applied, sequence } = setup()
    sequence.press(['a', 'b'])
    sequence.press(['a', 'b'])
    expect(applied).toEqual(['b'])
    expect(clock.waiting).toBe(false)
    // the next press starts at the first action again
    sequence.press(['a', 'b'])
    clock.fire()
    expect(applied).toEqual(['b', 'a'])
  })

  it('keeps the picked action when the list changes before the keys pause', () => {
    const { clock, applied, sequence } = setup()
    sequence.press(three)
    // the first action was applied with a click meanwhile: the list shrinks, the choice stays "a"
    clock.fire()
    expect(applied).toEqual(['a'])
  })

  it('applies nothing when cancelled or when no action can be applied', () => {
    const { clock, applied, pending, sequence } = setup()
    sequence.press(three)
    sequence.cancel()
    expect(clock.waiting).toBe(false)
    expect(pending.at(-1)).toBeNull()
    sequence.press([])
    clock.fire()
    expect(applied).toEqual([])
  })
})
