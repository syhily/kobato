import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const REMOVED_DEAD_EXPORTS: Record<string, string[]> = {
  'packages/server/src/infra/runtime.ts': ['getAppRuntime'],
  'packages/server/src/infra/job-registry.ts': ['pauseAllTaskQueues', 'resumeAllTaskQueues'],
  'packages/server/src/bootstrap/schedulers/webmentions-scheduler.ts': ['rescheduleWebmentionInbox'],
  'packages/api/src/floor/settings/sections/registry.ts': ['typedSectionAdminSchemas'],
}

describe('Mega-4 dead code removal surface', () => {
  it('keeps removed dead controller module entity-shared.ts deleted and unreferenced', () => {
    expect(existsSync('packages/server/src/http/controllers/admin/entity-shared.ts')).toBe(false)
    expect(existsSync('packages/server/src/http/controllers/admin/entity-shared.js')).toBe(false)
  })

  it('keeps retired zero-reference exports from returning', () => {
    for (const [file, names] of Object.entries(REMOVED_DEAD_EXPORTS)) {
      const source = readFileSync(file, 'utf8')
      for (const name of names) {
        expect(source.includes(`export function ${name}`), `${file} ${name}`).toBe(false)
        expect(source.includes(`export async function ${name}`), `${file} ${name}`).toBe(false)
        expect(source.includes(`export const ${name}`), `${file} ${name}`).toBe(false)
      }
    }
  })
})
