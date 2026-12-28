import { useSyncExternalStore } from 'react'
import type { Answer, LectureRead } from '../learning/session.ts'

export interface Disagreement { exerciseId: string; at: number; option: string; comment: string }

export interface Progress {
  version: 1
  answers: Answer[]
  lecturesRead: LectureRead[]
  disagreements: Disagreement[]
  settings: { fourColour: boolean }
  placement: 'todo' | 'done' | 'skipped'
  /** A unit the user asked to practise; otherwise the path decides. */
  focusUnit: number | null
  lastBackup: number | null
}

export const EMPTY: Progress = { version: 1, answers: [], lecturesRead: [], disagreements: [], settings: { fourColour: true }, placement: 'todo', focusUnit: null, lastBackup: null }

/** Everything lives in one IndexedDB record on this device. Nothing is sent anywhere. */
const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open('poker-coach', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('state')
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})

let db: IDBDatabase | null = null
let state = EMPTY
let saveFailed = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export async function loadProgress(): Promise<void> {
  // Asks the browser not to clear this data when space runs low.
  void navigator.storage?.persist?.().catch(() => {})
  try {
    db = await open()
    const saved = await new Promise<Progress | undefined>((resolve, reject) => {
      const r = db!.transaction('state').objectStore('state').get('progress')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    if (saved) state = { ...EMPTY, ...saved, settings: { ...EMPTY.settings, ...saved.settings } }
  } catch {
    saveFailed = true
  }
}

export function update(change: (p: Progress) => Partial<Progress>): void {
  state = { ...state, ...change(state) }
  notify()
  const fail = () => { saveFailed = true; notify() }
  if (!db) return fail()
  try {
    const t = db.transaction('state', 'readwrite')
    t.objectStore('state').put(state, 'progress')
    t.onerror = fail
    t.onabort = fail
    t.commit?.()
  } catch { fail() }
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
/** The current state outside React's render cycle. */
export const progressNow = () => state
export const useProgress = () => useSyncExternalStore(subscribe, () => state)
export const useSaveFailed = () => useSyncExternalStore(subscribe, () => saveFailed)
