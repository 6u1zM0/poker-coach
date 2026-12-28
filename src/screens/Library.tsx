import { content } from '../content/bundle.ts'
import type { Lecture } from '../content/types.ts'
import { useProgress } from '../storage/store.ts'

export function Library({ onBack, onOpen }: { onBack: () => void; onOpen: (l: Lecture) => void }) {
  const { lecturesRead } = useProgress()
  const read = content.lectures.filter((l) => lecturesRead.some((r) => r.id === l.id)).sort((a, b) => a.unit - b.unit)
  return (
    <main className="page">
      <button className="quiet back" onClick={onBack}>Back</button>
      <h1>Library</h1>
      <p className="intro">{read.length
        ? `${read.length} of ${content.lectures.length} lectures read. Tap one to read it again.`
        : 'The lectures you read are kept here. You get one after every ten exercises.'}</p>
      <ul className="shelf">
        {read.map((l) => (
          <li key={l.id}><button onClick={() => onOpen(l)}><b>{l.title}</b><small>{content.units.find((u) => u.id === l.unit)?.title}</small></button></li>
        ))}
      </ul>
    </main>
  )
}
