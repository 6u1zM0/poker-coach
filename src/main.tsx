import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import { App } from './App.tsx'
import { loadProgress } from './storage/store.ts'
import './styles.css'

await loadProgress()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
