/** All amounts are in big blinds unless a caller uses another unit consistently. */

/** Who pays the ante: nobody, every player dealt in, or the big blind for the whole table. */
export type Ante =
  | { type: 'none' }
  | { type: 'perPlayer'; amount: number }
  | { type: 'bigBlind'; amount: number }

export interface Blinds { sb: number; bb: number; ante: Ante }

/** Cash-game fee: a percentage of the pot up to a cap. */
export interface Rake { percent: number; cap: number }

export const anteTotal = (ante: Ante, players: number) =>
  ante.type === 'none' ? 0 : ante.type === 'perPlayer' ? ante.amount * players : ante.amount

/** Chips in the middle before anyone acts. */
export const startingPot = (b: Blinds, players: number) => b.sb + b.bb + anteTotal(b.ante, players)

export const rakeOn = (pot: number, rake?: Rake) => (rake ? Math.min(pot * rake.percent, rake.cap) : 0)

function positive(name: string, value: number) {
  if (!(value > 0 && Number.isFinite(value))) throw new Error(`${name} must be positive`)
}

/** Equity needed to call when no more betting is possible. `pot` includes the bet you face but not your call. */
export function equityNeeded(pot: number, toCall: number, rake?: Rake): number {
  positive('pot', pot)
  positive('toCall', toCall)
  const final = pot + toCall
  return toCall / (final - rakeOn(final, rake))
}

/** Average gain of an all-in call compared with folding. */
export const callEV = (equity: number, pot: number, toCall: number, rake?: Rake) =>
  equity * (pot + toCall - rakeOn(pot + toCall, rake)) - toCall

/** How often a pure bluff must make everyone fold to break even. */
export function foldsNeeded(pot: number, risk: number): number {
  positive('pot', pot)
  positive('risk', risk)
  return risk / (pot + risk)
}

/** Average gain of a bet that is either folded to, or called with no more betting. `pot` is before the bet. */
export const betEV = (pot: number, bet: number, foldChance: number, equityWhenCalled: number, rake?: Rake) =>
  foldChance * pot +
  (1 - foldChance) * (equityWhenCalled * (pot + 2 * bet - rakeOn(pot + 2 * bet, rake)) - bet)
