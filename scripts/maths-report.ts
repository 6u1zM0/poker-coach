/** Prints key results so a person can sanity-check the tools. Run: npm run report */
import { classIndex, parseCards } from '../src/poker/cards.ts'
import { equityHandVsHand, equityHandVsRange } from '../src/poker/equity.ts'
import { tableEquity } from '../src/poker/equityTable.ts'
import { icmCall } from '../src/poker/icm.ts'
import { loadEquityTable } from '../src/poker/loadEquityTable.ts'
import { equityNeeded, startingPot, type Blinds } from '../src/poker/potOdds.ts'
import { pushFoldOutcomes, solvePushFold } from '../src/poker/pushFold.ts'
import { describeRange, parseHand, rangeShare, topRange } from '../src/poker/ranges.ts'

const table = loadEquityTable()
const pct = (x: number) => `${(100 * x).toFixed(1)}%`
const bbAnte: Blinds = { sb: 0.5, bb: 1, ante: { type: 'bigBlind', amount: 1 } }
const each: Blinds = { sb: 0.5, bb: 1, ante: { type: 'perPlayer', amount: 0.125 } }
const none: Blinds = { sb: 0.5, bb: 1, ante: { type: 'none' } }

console.log('PRE-FLOP EQUITY (exact)')
for (const [a, b] of [['AA', 'KK'], ['AKs', 'QQ'], ['AKo', '22'], ['AKo', 'AQo'], ['JTs', '66']])
  console.log(`  ${a} vs ${b}: ${pct(tableEquity(table, classIndex(a), classIndex(b)))}`)
console.log(`  AhKh vs QsQd on Qh7h2c: ${pct(equityHandVsHand(parseHand('AhKh'), parseHand('QsQd'), parseCards('Qh7h2c')).equity)}`)

console.log('\nK9s IN THE BIG BLIND, button raises to 2 BB (8 players)')
for (const [label, b] of [['big blind ante', bbAnte], ['1/8 BB ante each', each], ['no ante', none]] as const) {
  const pot = startingPot(b, 8) + 2
  console.log(`  ${label}: pot ${pot}, call 1, needs ${pct(equityNeeded(pot, 1))}`)
}
console.log(`  K9s vs the top 45% of hands: ${pct(equityHandVsRange(parseHand('Kd9d'), topRange(0.45, table), [], table).equity)}`)

console.log('\nSMALL BLIND PUSHES, BIG BLIND CALLS (chips, equal stacks)')
for (const [label, blinds] of [['no ante', none], ['big blind ante', bbAnte]] as const)
  for (const s of [5, 8, 10, 12, 15]) {
    const r = solvePushFold({ stacks: [s, s], blinds, pusher: 0 }, table)
    console.log(`  ${label}, ${s} BB: push ${pct(rangeShare(r.push))}, call ${pct(rangeShare(r.callers[0].call))}, best possible exploit ${r.exploitability.toExponential(1)} BB`)
  }

console.log('\nTHE BUBBLE: 4 left, 3 paid (50/30/20), 10 BB each, small blind pushes')
const spot = { stacks: [10, 10, 10, 10], blinds: bbAnte, pusher: 2 }
const payouts = [50, 30, 20]
const o = pushFoldOutcomes(spot)
const c = o.called(3)
// For the big blind the pusher's win is their loss.
const price = icmCall(3, payouts, { fold: o.steal, win: c.lose, tie: c.tie, lose: c.win })
console.log(`  Big blind needs ${pct(price.chipEquityNeeded)} in chips, ${pct(price.equityNeeded)} with prize money`)
for (const [label, extra] of [['chips', {}], ['prize money', { payouts }]] as const) {
  const r = solvePushFold({ ...spot, ...extra }, table)
  console.log(`  ${label}: push ${pct(rangeShare(r.push))}, call ${pct(rangeShare(r.callers[0].call))}`)
  if (label === 'prize money') console.log(`  calls with: ${describeRange(r.callers[0].call, 0.05)}`)
}

console.log('\nFIRST TO PUSH, 8 players, 10 BB each, big blind ante (at most one caller)')
const seats = ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN', 'SB']
seats.forEach((name, pusher) => {
  const r = solvePushFold({ stacks: Array(8).fill(10), blinds: bbAnte, pusher, iterations: 400 }, table)
  console.log(`  ${name}: ${pct(rangeShare(r.push))}`)
})
