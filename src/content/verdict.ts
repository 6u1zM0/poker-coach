import type { Verdict } from './types.ts'

/** Largest loss against the best option, in BB, for each verdict. */
export const ACCEPTABLE_LOSS = 0.1
export const INACCURACY_LOSS = 0.5

/** Turns calculated values into verdicts. `oneBB` is what 1 BB is worth in the unit of `values`. */
export function verdictsFromValues(values: readonly number[], oneBB = 1): Verdict[] {
  const best = Math.max(...values)
  const top = values.indexOf(best)
  return values.map((v, i) => {
    const loss = (best - v) / oneBB
    if (i === top) return 'best'
    if (loss <= ACCEPTABLE_LOSS) return 'acceptable'
    return loss <= INACCURACY_LOSS ? 'inaccuracy' : 'mistake'
  })
}
