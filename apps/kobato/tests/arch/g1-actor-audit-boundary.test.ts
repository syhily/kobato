import { REPO_ROOT } from '@kobato/test/repo-root'
import { walkFiles } from '@tests/arch/repo-files'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SERVER_SRC = 'packages/server/src'
const IDENTITY_SERVICE = `${SERVER_SRC}/domains/identity/service.ts`

function importsAuditContext(source: string): boolean {
  return /import\s+[^;]*\bAuditContext\b[^;]*from\s+'@kobato\/server\/domains\/audit\/types'/.test(source)
}

function hasStringActorOrResourceParam(source: string): boolean {
  return /\b(?:rid|userId|actorId|authorId|commentId|targetId)\s*:\s*string\b/.test(source)
}

function readsViewerViaNumber(source: string): boolean {
  return /Number\s*\(\s*(?:context\.)?viewer\.id\s*\)/.test(source)
}

describe('G1 actor and audit boundary', () => {
  it('keeps the identity/service thin-wrapper module deleted', () => {
    expect(existsSync(join(REPO_ROOT, IDENTITY_SERVICE))).toBe(false)
  })

  it('keeps AuditContext (HTTP request facts) out of domain business modules', () => {
    const offenders = walkFiles(`${SERVER_SRC}/domains`)
      .filter(
        (file) => file !== `${SERVER_SRC}/domains/audit/types.ts` && file !== `${SERVER_SRC}/domains/audit/service.ts`,
      )
      .filter((file) => importsAuditContext(readFileSync(join(REPO_ROOT, file), 'utf8')))
    expect(offenders).toEqual([])
    expect(importsAuditContext("import type { AuditContext } from '@kobato/server/domains/audit/types'")).toBe(true)
  })

  it('keeps actor-scoped domain functions on numeric ids and Actor rather than raw string ids', () => {
    const scopedFiles = [
      `${SERVER_SRC}/domains/engagement/comments/moderate.ts`,
      `${SERVER_SRC}/domains/notifications/service.ts`,
      `${SERVER_SRC}/domains/identity/account.ts`,
      `${SERVER_SRC}/domains/identity/users-admin.ts`,
      `${SERVER_SRC}/domains/identity/session-guard.ts`,
      `${SERVER_SRC}/domains/identity/passkey/service.ts`,
    ]
    const offenders: string[] = []
    for (const file of scopedFiles) {
      const source = readFileSync(join(REPO_ROOT, file), 'utf8')
      if (hasStringActorOrResourceParam(source)) {
        offenders.push(`${file}: string id parameter`)
      }
      if (readsViewerViaNumber(source)) {
        offenders.push(`${file}: Number(viewer.id) conversion`)
      }
    }
    expect(offenders).toEqual([])
    expect(hasStringActorOrResourceParam('export function edit(db: Database, rid: string) {}')).toBe(true)
    expect(hasStringActorOrResourceParam('export function edit(db: Database, actorId: string) {}')).toBe(true)
    expect(hasStringActorOrResourceParam('export function edit(db: Database, commentId: number) {}')).toBe(false)
    expect(readsViewerViaNumber('const userId = Number(viewer.id)')).toBe(true)
    expect(readsViewerViaNumber('const userId = actor.id')).toBe(false)
  })

  it('keeps audit actor columns numeric without string re-parsing in the batcher', () => {
    const batcher = readFileSync(join(REPO_ROOT, `${SERVER_SRC}/domains/audit/batcher.ts`), 'utf8')
    expect(batcher).not.toContain('idFromString')
    expect(batcher).toMatch(/actorId: z\s*\.int\(\)/)
  })
})
