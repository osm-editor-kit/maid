// The open question of a card as questions a person can answer: the package lists the tags that would make an
// incomplete category exact one by one (`segregated=yes`, `traffic_sign=DE:241`, `segregated=no`, ...). Here they are
// grouped by key, so the alternatives of one key are one question with its answers ("Are foot and bike traffic
// separated?" yes / no), and the answers that would not change the category of this way are left out.
import type { CategoryGap } from '@tilda-geo/bicycle-infrastructure'
import { gapAnswerCategory, gapKey, type SideCard, type Tags } from './cards.ts'

/** The keys Maid has a question text for; any other key gets a generic question with the raw values */
export const QUESTION_KINDS = [
  'is_sidepath',
  'lane',
  'segregated',
  'traffic_sign',
  'cycleway',
  'bicycle',
] as const
export type QuestionKind = (typeof QUESTION_KINDS)[number]

/**
 * Values the package offers that Maid does not: `cycleway=opposite_track|opposite_lane` are deprecated tagging and lead
 * to the same category as `track` and `lane`
 */
const SKIPPED_VALUES: Readonly<Record<string, readonly string[]>> = {
  cycleway: ['opposite_track', 'opposite_lane'],
}

export type GapAnswer = {
  gap: CategoryGap
  value: string
  /** The category this answer gives the side */
  category: string
}

export type GapQuestion = {
  /** The package's key (`segregated`, `is_sidepath`; also `lane` for `cycleway:right:lane`) */
  key: string
  kind: QuestionKind | undefined
  /** The key the answers write on this card (`cycleway:right:lane`, `cycleway:both:lane` in a "Both sides" card) */
  writeKey: string
  answers: GapAnswer[]
}

function kindOf(key: string): QuestionKind | undefined {
  return (QUESTION_KINDS as readonly string[]).includes(key) ? (key as QuestionKind) : undefined
}

/**
 * The questions of a card, in the order the package lists their first value. An answer is kept only when it gives the
 * side another category (the package also offers `segregated=yes` on a bare `highway=cycleway`, which TILDA then still
 * cannot place); a question without such an answer is left out.
 */
export function gapQuestions(tags: Tags, card: SideCard): GapQuestion[] {
  const questions = new Map<string, GapQuestion>()
  for (const gap of card.gaps) {
    const skipped = SKIPPED_VALUES[gap.key] ?? []
    for (const value of gap.values) {
      if (skipped.includes(value)) continue
      const category = gapAnswerCategory(tags, gap, card, value)
      if (category === undefined) continue
      let question = questions.get(gap.key)
      if (!question) {
        question = { key: gap.key, kind: kindOf(gap.key), writeKey: gapKey(gap, card), answers: [] }
        questions.set(gap.key, question)
      }
      if (!question.answers.some((answer) => answer.value === value))
        question.answers.push({ gap, value, category })
    }
  }
  return [...questions.values()]
}
