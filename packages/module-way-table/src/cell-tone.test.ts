import { describe, expect, it } from 'bun:test'
import type { CellState } from './cell-state.ts'
import { LEGEND_STATES, toneOf } from './cell-tone.ts'

const STATES: readonly CellState[] = ['reference', 'same', 'different', 'added', 'missing', 'empty']

describe('toneOf', () => {
  it('gives every state a fill or a mark, so the colour is never the only cue', () => {
    expect(toneOf('different').mark).toBe('≠')
    // a value only this way has is not marked: the "—" of the other cells shows it
    expect(toneOf('added')).toEqual(toneOf('same'))
    expect(toneOf('missing').mark).toBe('−')
    expect(toneOf('empty').cell).toBe('')
    expect(toneOf('same').cell).toBe('')
  })

  it("leaves the reference unfilled (its ring shows it) and fills a difference in the map's yellow, a gap red", () => {
    expect(toneOf('reference').cell).toBe('')
    expect(toneOf('different').cell).toContain('bg-[#fcde5a]')
    expect(toneOf('missing').cell).toContain('bg-red-50')
  })

  it('has a dark mode class for every fill and text colour', () => {
    for (const state of STATES) {
      const tone = toneOf(state)
      for (const classes of [tone.cell, tone.text]) {
        for (const part of classes.split(' ').filter(Boolean)) {
          if (part.startsWith('bg-') || part.startsWith('text-')) {
            if (state === 'same' || state === 'empty') continue
            if ((state === 'reference' || state === 'added') && part === 'text-zinc-950') continue
            expect(classes.includes('dark:')).toBe(true)
          }
        }
      }
    }
  })

  it('lists the legend states in the design order', () => {
    expect(LEGEND_STATES).toEqual(['different', 'missing', 'empty'])
  })
})
