import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SESSION_STORAGE = 'packages/server/src/domains/identity/session-storage.ts'
const RUNTIME_DEF = 'packages/server/src/infra/runtime.ts'

function isInfraImportOffending(source: string): string[] {
  const pattern = /from\s+'@kobato\/server\/(domains|http|render|bootstrap)(?:\/[^']*)?'/g
  return [...source.matchAll(pattern)].map((m) => m[0])
}

describe('M4 runtime injection boundaries', () => {
  it('detects upper-layer imports in infra with a positive probe', () => {
    expect(isInfraImportOffending("import { x } from '@kobato/server/domains/identity/service'")).toHaveLength(1)
    expect(isInfraImportOffending("import { x } from '@kobato/server/bootstrap/runtime-assembly'")).toHaveLength(1)
    expect(isInfraImportOffending("import type { Database } from '@kobato/db/sqlite/database'")).toHaveLength(0)
  })

  it('keeps infra/runtime.ts free of domain, http, render, or bootstrap imports', () => {
    expect(isInfraImportOffending(readFileSync(RUNTIME_DEF, 'utf8'))).toEqual([])
  })

  it('session storage takes db explicitly and has no CallbackSlot or global db slot', () => {
    const source = readFileSync(SESSION_STORAGE, 'utf8')
    expect(source).not.toContain('CallbackSlot')
    expect(source).not.toContain('sharedInstance')
    expect(source).not.toContain('wireSessionStorageDb')
    expect(source).not.toContain('requireDb()')
  })

  it('db-lifecycle delegates domain integrations to runtime-assembly instead of wiring business notifiers itself', () => {
    const source = readFileSync('packages/server/src/bootstrap/db-lifecycle.ts', 'utf8')
    expect(source).not.toContain('wireSessionStorageDb')
    expect(source).not.toContain('wireJobFailureNotifier')
    expect(source).not.toContain('notifyAdmins')
    expect(source).toContain('assembleRuntime')
  })
})
