/**
 * Independent Chip Model (Malmuth-Harville): the chance of finishing first is
 * your share of the chips; for each next place, repeat among the others.
 * Returns each player's share of the prizes, in the unit of `payouts`.
 */
export function icm(stacks: readonly number[], payouts: readonly number[]): number[] {
  if (!stacks.length || stacks.some((s) => !(s >= 0 && Number.isFinite(s)))) throw new Error('Invalid stacks')
  if (payouts.some((p) => !(p >= 0))) throw new Error('Invalid payouts')
  const alive = stacks.flatMap((s, i) => (s > 0 ? [i] : []))
  const n = alive.length
  if (n === 0) throw new Error('Nobody has chips')
  if (n > 20) throw new Error('ICM supports at most 20 players with chips')
  const out = new Array<number>(stacks.length).fill(0)

  // Players without chips share the places just below everyone who still has some.
  const busted = stacks.length - n
  if (busted) {
    let prize = 0
    for (let place = n; place < stacks.length; place++) prize += payouts[place] ?? 0
    stacks.forEach((s, i) => { if (s === 0) out[i] = prize / busted })
  }

  const total = alive.reduce((sum, i) => sum + stacks[i], 0)
  // reach[mask]: chance that exactly the players in `mask` take the first places.
  const reach = new Float64Array(1 << n)
  reach[0] = 1
  for (let mask = 0; mask < 1 << n; mask++) {
    const p = reach[mask]
    if (p === 0) continue
    let place = 0
    let left = total
    for (let k = 0; k < n; k++) if (mask & (1 << k)) { place++; left -= stacks[alive[k]] }
    if (place >= payouts.length) continue
    for (let k = 0; k < n; k++) {
      if (mask & (1 << k)) continue
      const q = place === n - 1 ? p : (p * stacks[alive[k]]) / left
      out[alive[k]] += q * payouts[place]
      reach[mask | (1 << k)] += q
    }
  }
  return out
}

export interface IcmCall {
  fold: number
  win: number
  tie: number
  lose: number
  /** Equity needed for calling to match folding, ignoring ties. */
  equityNeeded: number
  /** The same decision if chips were cash. */
  chipEquityNeeded: number
  /** The extra equity that prize money demands. */
  riskPremium: number
}

/** Values one player's all-in call from the full list of stacks after each outcome. */
export function icmCall(
  hero: number, payouts: readonly number[],
  stacks: { fold: number[]; win: number[]; tie: number[]; lose: number[] },
): IcmCall {
  const v = (s: number[]) => icm(s, payouts)[hero]
  const fold = v(stacks.fold), win = v(stacks.win), tie = v(stacks.tie), lose = v(stacks.lose)
  const needed = (fold - lose) / (win - lose)
  const chips = (stacks.fold[hero] - stacks.lose[hero]) / (stacks.win[hero] - stacks.lose[hero])
  return { fold, win, tie, lose, equityNeeded: needed, chipEquityNeeded: chips, riskPremium: needed - chips }
}
