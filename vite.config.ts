import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Writes dist/sw.js with the list of all files. A changed file gives a new version, which replaces the old copy. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    closeBundle() {
      const files = (readdirSync('dist', { recursive: true }) as string[])
        .filter((f) => f !== 'sw.js' && statSync(join('dist', f)).isFile()).map((f) => f.replaceAll('\\', '/')).sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(join('dist', f)))
      const code = readFileSync('src/sw.js', 'utf8')
        .replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12))).replace("['__FILES__']", JSON.stringify(files))
      writeFileSync('dist/sw.js', code)
    },
  }
}

// Relative paths, so the app works from any folder of any host.
export default defineConfig({ base: './', plugins: [react(), offline()] })
