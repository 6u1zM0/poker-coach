import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { content } from '../content/bundle.ts'
import type { GlossaryEntry } from '../content/types.ts'

const byWord = new Map<string, GlossaryEntry>()
for (const g of content.glossary) if (!g.basic) for (const w of [g.term, ...(g.aliases ?? [])]) byWord.set(w.toLowerCase(), g)

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Longest first, so "big blind ante" wins over "big blind". "BB" after a number is a unit, not a word to explain.
const PATTERN = new RegExp(
  `(?<![\\w-])(?<!\\d\\s)(${[...byWord.keys()].sort((a, b) => b.length - a.length).map(escape).join('|')})(?![\\w+-])`, 'gi')

/** Stops iPadOS from drawing suit symbols as emoji. */
export const plainSuits = (t: string) => t.replace(/([♠♥♦♣])\uFE0E?/g, '$1\uFE0E')

type Show = (title: string, body: ReactNode, anchor: HTMLElement) => void
const PopContext = createContext<Show>(() => {})
export const usePopover = () => useContext(PopContext)

export function PopoverProvider({ children }: { children: ReactNode }) {
  const [pop, setPop] = useState<{ title: string; body: ReactNode; anchor: HTMLElement } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const show = useCallback<Show>((title, body, anchor) => setPop({ title, body, anchor }), [])
  const close = useCallback(() => setPop((p) => { p?.anchor.focus({ preventScroll: true }); return null }), [])

  useLayoutEffect(() => {
    if (!pop || !box.current) return
    const a = pop.anchor.getBoundingClientRect()
    const b = box.current.getBoundingClientRect()
    const below = a.bottom + 8
    const top = below + b.height + 8 < innerHeight ? below : Math.max(8, a.top - b.height - 8)
    box.current.style.top = `${top}px`
    box.current.style.left = `${Math.min(Math.max(12, a.left + a.width / 2 - b.width / 2), innerWidth - b.width - 12)}px`
    box.current.focus({ preventScroll: true })
  }, [pop])
  useEffect(() => {
    if (!pop) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [pop, close])

  return (
    <PopContext.Provider value={show}>
      {children}
      {pop && (
        <div className="pop-screen" onClick={close}>
          <div className="pop" role="dialog" aria-label={pop.title} tabIndex={-1} ref={box} onClick={(e) => e.stopPropagation()}>
            <strong>{pop.title}</strong>
            <div>{pop.body}</div>
            <button className="pop-close" onClick={close}>Close</button>
          </div>
        </div>
      )}
    </PopContext.Provider>
  )
}

/** A word that shows its definition when tapped. */
export function Term({ word, children }: { word: string; children?: ReactNode }) {
  const show = usePopover()
  const entry = byWord.get(word.toLowerCase())
  if (!entry) return <>{children ?? word}</>
  const title = entry.term[0].toUpperCase() + entry.term.slice(1)
  // A span, not a <button>: browsers treat buttons as blocks, which pushes a following full stop to the next line.
  return (
    <span
      role="button" tabIndex={0} className="term"
      onClick={(e) => show(title, entry.definition, e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        show(title, entry.definition, e.currentTarget)
      }}
    >{children ?? word}</span>
  )
}

/** Text in which poker words can be tapped. Only the first use of a word is marked, to keep the text calm. */
export function RichText({ children }: { children: string }) {
  const text = plainSuits(children)
  const seen = new Set<GlossaryEntry>()
  return <>{text.split(PATTERN).map((part, i) => {
    const entry = i % 2 ? byWord.get(part.toLowerCase()) : undefined
    if (!entry || seen.has(entry)) return part
    seen.add(entry)
    return <Term key={i} word={part} />
  })}</>
}
