import type { Plugin } from 'vite'

import { REPO_ROOT } from '@kobato/test/repo-root'
import { resolve } from 'node:path'

export function sanitizeEngineAliasPlugin(): Plugin {
  return {
    name: 'sanitize-html-engine-alias',
    enforce: 'pre',
    resolveId: {
      filter: { id: /(^|\/)engine\.node(\.ts)?$/ },
      handler() {
        if (this.environment.name === 'client') {
          return resolve(REPO_ROOT, 'packages/api/src/floor/sanitize/engine.browser.ts')
        }
        return null
      },
    },
  }
}
