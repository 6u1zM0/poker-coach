import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative paths, so the app works from any folder of any host.
export default defineConfig({ base: './', plugins: [react()] })
