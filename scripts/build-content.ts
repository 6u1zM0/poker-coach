/** Validates everything in content/ and writes the bundle the app ships. Run: npm run content */
import { mkdirSync, writeFileSync } from 'node:fs'
import { buildContent } from './content.ts'

try {
  const bundle = buildContent()
  const dir = new URL('../src/generated/', import.meta.url)
  mkdirSync(dir, { recursive: true })
  writeFileSync(new URL('content.json', dir), JSON.stringify(bundle))
  console.log(`Content OK: ${bundle.exercises.length} exercises, ${bundle.lectures.length} lectures, ${bundle.glossary.length} glossary terms`)
  if (process.argv.includes('--show'))
    for (const e of bundle.exercises)
      console.log(`\n## ${e.id} (${e.confidence})\n${e.hand ? `${e.hand.hero.cards.join('')} ${e.hand.hero.position} ${e.hand.hero.stackBB} BB | ${e.hand.story.join('. ')}` : e.question}\n${JSON.stringify(e.maths, (_, v) => (typeof v === 'number' ? Number(v.toFixed(3)) : v))}\n${e.options.map((o) => `${o.label}: ${o.verdict}`).join(' | ')}\n${e.explanation}\n-> ${e.whatWouldChange}`)
} catch (e) {
  console.error((e as Error).message)
  process.exit(1)
}
