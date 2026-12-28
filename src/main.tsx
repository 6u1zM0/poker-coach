import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import { App } from './App.tsx'
import { loadProgress } from './storage/store.ts'
import './styles.css'

await loadProgress()
// Keeps a copy of the whole app on the device, so it opens without internet.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {})
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
