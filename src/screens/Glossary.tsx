import { useState } from 'react'
import { content } from '../content/bundle.ts'

const all = [...content.glossary].sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }))

export function Glossary({ onBack }: { onBack: () => void }) {
  const [q, setQ] = useState('')
  const find = q.trim().toLowerCase()
  const list = all.filter((g) => [g.term, ...(g.aliases ?? [])].some((t) => t.toLowerCase().includes(find)))
  return (
    <main className="page">
      <button className="quiet back" onClick={onBack}>Back</button>
      <h1>Glossary</h1>
      <input className="search" type="search" placeholder="Find a word" aria-label="Find a word" value={q} onChange={(e) => setQ(e.target.value)} />
      <dl className="terms">
        {list.map((g) => <div key={g.term}><dt>{g.term[0].toUpperCase() + g.term.slice(1)}</dt><dd>{g.definition}</dd></div>)}
      </dl>
      {!list.length && <p className="intro">No word matches “{q}”.</p>}
    </main>
  )
}
