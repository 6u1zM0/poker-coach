import { useSyncExternalStore } from 'react'
import type { Answer, LectureRead } from '../learning/session.ts'

export interface Disagreement { exerciseId: string; at: number; option: string; comment: string }

export interface Progress {
  version: 1
  answers: Answer[]
  lecturesRead: LectureRead[]
  disagreements: Disagreement[]
  settings: { fourColour: boolean }
}

const EMPTY: Progress = { version: 1, answers: [], lecturesRead: [], disagreements: [], settings: { fourColour: true } }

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
  } catch { fail() }
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useProgress = () => useSyncExternalStore(subscribe, () => state)
export const useSaveFailed = () => useSyncExternalStore(subscribe, () => saveFailed)
