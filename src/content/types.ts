import type { Ante, Rake } from '../poker/potOdds.ts'
import type { Player } from '../poker/hand.ts'

export type Verdict = 'best' | 'acceptable' | 'inaccuracy' | 'mistake'
export type Confidence = 'computed' | 'standard' | 'debatable'
export type Stage = 'early' | 'middle' | 'bubble' | 'final table' | 'cash game'

export interface Option {
  label: string
  verdict: Verdict
  /** What the button does; absent in Table talk questions. */
  move?: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin'
}
/** `fits` is false when the reason would be wrong even with the right answer; `note` then says why. */
export interface Reason { label: string; fits: boolean; note?: string }

/** A finished exercise, as the app uses it: every number is already calculated and in the text. */
export interface Exercise {
  id: string
  unit: number
  level: 1 | 2 | 3
  format: 'tournament' | 'cash'
  /** Absent for Table talk questions. */
  hand?: {
    stage: Stage
    blinds: { sb: number; bb: number; ante: Ante }
    rake?: Rake
    hero: { position: string; cards: string[]; stackBB: number }
    players: Player[]
    /** What you can win: everything in the middle, except the part of a bet that your stack cannot match. */
    pot: number
    /** True when somebody bet more than you can match. */
    capped?: boolean
    board: string[]
    story: string[]
    payouts?: number[]
  }
  question: string
  maths: Record<string, number>
  options: Option[]
  reasons: Reason[]
  explanation: string
  whatWouldChange: string
  concepts: string[]
  confidence: Confidence
  assumptions: string[]
}

export type LectureBlock = { type: 'text' | 'example' | 'takeaway'; text: string }

export interface Lecture {
  id: string
  title: string
  unit: number
  concepts: string[]
  blocks: LectureBlock[]
  check: { question: string; options: { label: string; correct: boolean }[]; explanation: string }
}

export interface GlossaryEntry { term: string; aliases?: string[]; definition: string; /** A word everybody knows: in the glossary, but not underlined in texts. */ basic?: true }
export interface Unit { id: number; title: string; summary: string }

export interface ContentBundle {
  units: Unit[]
  exercises: Exercise[]
  lectures: Lecture[]
  glossary: GlossaryEntry[]
  /** Exercise ids of the placement test, in order. */
  placement: string[]
}
