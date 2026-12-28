const NAMES: Record<string, string> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }
const RANK_NAMES: Record<string, string> = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: 'Ten' }
const SHAPES: Record<string, string> = {
  s: 'M12 2C9 7 3 10 3 15a4.6 4.6 0 0 0 8 3l-1.6 4h5.2L13 18a4.6 4.6 0 0 0 8-3c0-5-6-8-9-13Z',
  h: 'M12 21C6 16 2.5 12.600 2.500 8.300A5 5 0 0 1 12 6a5 5 0 0 1 9.500 2.300C21.500 12.600 18 16 12 21Z',
  d: 'M12 1.500 20 12l-8 10.500L4 12Z',
  c: 'M12 2a4.700 4.700 0 0 0-4.300 6.600A4.800 4.800 0 1 0 11 16.200L9.400 22h5.200L13 16.200a4.800 4.800 0 1 0 3.300-7.600A4.700 4.700 0 0 0 12 2Z',
}

export function Card({ card }: { card: string }) {
  const [rank, suit] = card
  return (
    <span className={`card suit-${suit}`} role="img" aria-label={`${RANK_NAMES[rank] ?? rank} of ${NAMES[suit]}`}>
      <span className="card-rank">{rank === 'T' ? '10' : rank}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={SHAPES[suit]} fill="currentColor" /></svg>
    </span>
  )
}
