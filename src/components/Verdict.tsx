import type { Verdict } from '../content/types.ts'

export const VERDICT_WORD: Record<Verdict, string> = { best: 'Best', acceptable: 'Acceptable', inaccuracy: 'Inaccuracy', mistake: 'Mistake' }
const PATHS: Record<Verdict, string> = {
  best: 'm12 3 2.700 5.800 6.300.800-4.700 4.300 1.300 6.300L12 17l-5.600 3.200 1.300-6.300L3 9.600l6.300-.8Z',
  acceptable: 'm5 12.500 4.500 4.500L19 7.500',
  inaccuracy: 'M4 14c2.500-5 5.500-5 8-2s5.500 3 8-2',
  mistake: 'm6 6 12 12M18 6 6 18',
}

export const VerdictIcon = ({ verdict }: { verdict: Verdict }) => (
  <svg className="verdict-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[verdict]} fill={verdict === 'best' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={verdict === 'best' ? 1 : 2.6} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
