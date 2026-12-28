import { describe, expect, it } from 'vitest'
import { backupName, makeBackup, parseBackup } from './backup.ts'
import { EMPTY, type Progress } from './store.ts'

const progress: Progress = {
  ...EMPTY, placement: 'done', focusUnit: 4,
  answers: [{ exerciseId: 'a', at: 5, option: 'Fold', verdict: 'best' }],
  disagreements: [{ exerciseId: 'a', at: 6, option: 'Fold', comment: 'Hm' }],
}
describe('backup', () => {
  const now = new Date(2026, 0, 5)
  it('comes back exactly as saved', () => expect(parseBackup(makeBackup(progress, now))).toEqual({ ...progress, lastBackup: now.getTime() }))
  it('has a dated name', () => expect(backupName(now)).toBe('poker-coach-2026-01-05.json'))
  it('refuses other or damaged files', () => {
    expect(() => parseBackup('hello')).toThrow(/not a Poker Coach backup/)
    expect(() => parseBackup('{"app":"other"}')).toThrow(/not a Poker Coach backup/)
    const bad = JSON.parse(makeBackup(progress, now))
    bad.progress.answers[0].verdict = 'great'
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/damaged/)
  })
})
