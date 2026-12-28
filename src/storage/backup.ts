import { EMPTY, update, type Progress } from './store.ts'

export const backupName = (now: Date) => `poker-coach-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`

const VERDICTS = ['best', 'acceptable', 'inaccuracy', 'mistake']
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** Reads a backup file, and refuses anything that is not one. */
export function parseBackup(text: string): Progress {
  let d: unknown
  try { d = JSON.parse(text) } catch { throw new Error('This file is not a Poker Coach backup.') }
  if (!isRecord(d) || d.app !== 'poker-coach' || !isRecord(d.progress)) throw new Error('This file is not a Poker Coach backup.')
  const p = d.progress
  if (p.version !== 1) throw new Error('This backup comes from another version of the app.')
  const list = (key: string, ok: (x: Record<string, unknown>) => boolean) => {
    const v = p[key]
    if (!Array.isArray(v) || !v.every((x) => isRecord(x) && ok(x))) throw new Error('This backup is damaged.')
    return v
  }
  const time = (x: Record<string, unknown>) => typeof x.at === 'number' && Number.isFinite(x.at)
  return {
    version: 1,
    answers: list('answers', (x) => time(x) && typeof x.exerciseId === 'string' && VERDICTS.includes(x.verdict as string)) as Progress['answers'],
    lecturesRead: list('lecturesRead', (x) => time(x) && typeof x.id === 'string') as Progress['lecturesRead'],
    disagreements: list('disagreements', (x) => time(x) && typeof x.exerciseId === 'string' && typeof x.comment === 'string') as Progress['disagreements'],
    settings: { fourColour: isRecord(p.settings) && typeof p.settings.fourColour === 'boolean' ? p.settings.fourColour : EMPTY.settings.fourColour },
    placement: p.placement === 'done' || p.placement === 'skipped' ? p.placement : 'todo',
    focusUnit: typeof p.focusUnit === 'number' ? p.focusUnit : null,
    lastBackup: typeof p.lastBackup === 'number' ? p.lastBackup : null,
  }
}

export const makeBackup = (progress: Progress, now: Date) =>
  JSON.stringify({ app: 'poker-coach', exportedAt: now.toISOString(), progress: { ...progress, lastBackup: now.getTime() } }, null, 2)

/** Offers a file through the share sheet on iPad and iPhone, or as a download elsewhere. */
export async function saveFile(name: string, text: string): Promise<boolean> {
  const file = new File([text], name, { type: 'application/json' })
  const touch = matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true } catch (e) {
      if ((e as Error).name === 'AbortError') return false
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return true
}

export async function exportProgress(progress: Progress): Promise<boolean> {
  const now = new Date()
  const saved = await saveFile(backupName(now), makeBackup(progress, now))
  if (saved) update(() => ({ lastBackup: now.getTime() }))
  return saved
}
