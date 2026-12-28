/**
 * Builds content/tables/preflop-equity.bin: exact results for all 169 x 169
 * starting-hand matchups. Boards that differ only by a suit swap are played
 * once and weighted, so 2,598,960 boards become 134,459.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { CLASS_COUNT, classOf, rankOf, suitOf } from '../src/poker/cards.ts'
import { evaluateMasks } from '../src/poker/evaluator.ts'

const SIZE = CLASS_COUNT * CLASS_COUNT

function canonicalBoards(): { masks: number[][]; weights: number[] } {
  const seen = new Map<number, number>()
  const m = [0, 0, 0, 0]
  const visit = (from: number, left: number) => {
    if (left === 0) {
      const [a, b, c, d] = [...m].sort((x, y) => y - x)
      const key = ((a * 8192 + b) * 8192 + c) * 8192 + d
      seen.set(key, (seen.get(key) ?? 0) + 1)
      return
    }
    for (let c = from; c <= 52 - left; c++) {
      m[suitOf(c)] ^= 1 << rankOf(c)
      visit(c + 1, left - 1)
      m[suitOf(c)] ^= 1 << rankOf(c)
    }
  }
  visit(0, 5)
  const masks: number[][] = []
  for (const key of seen.keys()) {
    const d = key % 8192
    const c = Math.floor(key / 8192) % 8192
    const b = Math.floor(key / 8192 ** 2) % 8192
    masks.push([Math.floor(key / 8192 ** 3), b, c, d])
  }
  return { masks, weights: [...seen.values()] }
}

function play(masks: number[][], weights: number[], start: number, step: number): Float64Array {
  const counts = new Float64Array(SIZE * 2)
  const c1 = new Int32Array(1081)
  const c2 = new Int32Array(1081)
  const cls = new Int32Array(1081)
  const score = new Int32Array(1081)
  for (let k = start; k < masks.length; k += step) {
    const board = masks[k]
    const w = weights[k]
    let n = 0
    for (let a = 1; a < 52; a++) {
      if (board[a & 3] & (1 << (a >> 2))) continue
      for (let b = 0; b < a; b++) {
        if (board[b & 3] & (1 << (b >> 2))) continue
        const m = [board[0], board[1], board[2], board[3]]
        m[a & 3] |= 1 << (a >> 2)
        m[b & 3] |= 1 << (b >> 2)
        c1[n] = a
        c2[n] = b
        cls[n] = classOf(a, b)
        score[n++] = evaluateMasks(m[0], m[1], m[2], m[3])
      }
    }
    for (let i = 1; i < n; i++) {
      const a = c1[i], b = c2[i], si = score[i], ci = cls[i]
      for (let j = 0; j < i; j++) {
        const c = c1[j], d = c2[j]
        if (a === c || a === d || b === c || b === d) continue
        const sj = score[j], cj = cls[j]
        if (si > sj) counts[ci * CLASS_COUNT + cj] += w
        else if (si < sj) counts[cj * CLASS_COUNT + ci] += w
        else {
          counts[SIZE + ci * CLASS_COUNT + cj] += w
          counts[SIZE + cj * CLASS_COUNT + ci] += w
        }
      }
    }
  }
  return counts
}

if (isMainThread) {
  const began = Date.now()
  const { masks, weights } = canonicalBoards()
  if (masks.length !== 134459) throw new Error(`Expected 134,459 distinct boards, got ${masks.length}`)
  const threads = availableParallelism()
  const parts = await Promise.all(
    Array.from({ length: threads }, (_, start) =>
      new Promise<Float64Array>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { masks, weights, start, step: threads } })
        worker.once('message', resolve)
        worker.once('error', reject)
      }),
    ),
  )
  const total = new Float64Array(SIZE * 2)
  for (const p of parts) p.forEach((v, i) => (total[i] += v))
  const dir = new URL('../content/tables/', import.meta.url)
  mkdirSync(dir, { recursive: true })
  writeFileSync(new URL('preflop-equity.bin', dir), Buffer.from(total.buffer))
  console.log(`${masks.length} boards in ${((Date.now() - began) / 1000).toFixed(0)} s`)
} else {
  const { masks, weights, start, step } = workerData
  parentPort!.postMessage(play(masks, weights, start, step))
}
