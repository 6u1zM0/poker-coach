import { readFileSync } from 'node:fs'
import { decodeEquityTable, type EquityTable } from './equityTable.ts'

let cached: EquityTable | undefined

/** Node only: used by scripts and tests. The app ships finished numbers, not this table. */
export function loadEquityTable(): EquityTable {
  if (!cached) {
    const file = readFileSync(new URL('../../content/tables/preflop-equity.bin', import.meta.url))
    cached = decodeEquityTable(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer)
  }
  return cached
}
