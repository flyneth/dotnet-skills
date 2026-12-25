/**
 * Local test bootstrap: this repo's sandboxed checkout cannot write the
 * pre-existing node_modules directory, so test-only dependencies live under
 * `.deps/`. Normal installs resolve `@deepseek-ai/schemastery` from the
 * declared package dependency before this fallback is ever consulted.
 */
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const local = new URL('../.deps/node_modules/@deepseek-ai/schemastery/lib/index.mjs', import.meta.url)
const localPath = fileURLToPath(local)

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (specifier === '@deepseek-ai/schemastery' && existsSync(localPath)) {
        return { url: pathToFileURL(localPath).href, shortCircuit: true }
      }
      throw error
    }
  },
})
