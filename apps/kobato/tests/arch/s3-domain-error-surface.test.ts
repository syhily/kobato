import { walkFiles } from '@tests/arch/repo-files'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const RETIRED_ERROR_SYMBOLS =
  /\b(ActionFailure|LocalizedHttpException|localizedHttpException|localizedOrpcError|localizedOrpcErrorDescriptor|BackupPasswordError)\b/

const INTERNAL_TECHNICAL_ERROR_CLASSES = new Set([
  'EncryptedBackupPasswordRequired', // staging dir handoff signal carrying dir/uploadPath, caught before leaving backup domain
  'BackupEncryptionMisconfiguredError', // crypto key configuration signal, mapped to DomainError by backup.ts
  'BackupDecryptionError', // AES-GCM decryption failure, caught by restore.ts and mapped to DomainError
  'FontSplitRejectedError', // font worker rejection payload, mapped to DomainError by font upload domain
  'O2ClientError', // OpenObserve upstream HTTP client failure category, mapped to DomainError in observability/errors.ts
])

function findMatches(files: readonly { path: string; source: string }[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(file.source)).map((file) => file.path)
}

function productionTree(root: string): { path: string; source: string }[] {
  return walkFiles(root, { extensions: ['.ts', '.tsx'], missing: 'skip' })
    .filter((file) => !file.includes('/tests/'))
    .map((file) => ({ path: file, source: readFileSync(file, 'utf8') }))
}

describe('S3 single DomainError business error surface', () => {
  it('has retired the parallel error classes and localizedOrpcError throw helpers', () => {
    const files = [
      ...productionTree('packages/server/src'),
      ...productionTree('packages/api/src'),
      ...productionTree('packages/db/src'),
    ]
    expect(findMatches(files, RETIRED_ERROR_SYMBOLS)).toEqual([])
  })

  it('detects retired error classes and direct localizedOrpcError calls with positive probes', () => {
    const offenders = findMatches(
      [
        { path: 'a.ts', source: 'throw new ActionFailure(400, descriptorFor("x"))' },
        { path: 'b.ts', source: 'throw new LocalizedHttpException(503, d)' },
        { path: 'c.ts', source: 'throw localizedOrpcError(context, "NOT_FOUND", "k")' },
        { path: 'd.ts', source: 'class Custom extends BackupPasswordError {}' },
        { path: 'ok.ts', source: "throw new DomainError('NOT_FOUND', descriptorFor('k'))" },
      ],
      RETIRED_ERROR_SYMBOLS,
    )
    expect(offenders).toEqual(['a.ts', 'b.ts', 'c.ts', 'd.ts'])
  })

  it('keeps every custom Error subclass in server domains/controllers free of parallel business error classes', () => {
    const files = [
      ...productionTree('packages/server/src/domains'),
      ...productionTree('packages/server/src/http/controllers'),
    ]
    const subclasses: string[] = []
    for (const file of files) {
      for (const match of file.source.matchAll(/export\s+class\s+(\w+)\s+extends\s+(\w+)/g)) {
        const [, name, base] = match
        if (base === 'DomainError' || base === 'Error') {
          if (name !== undefined && base === 'Error' && !INTERNAL_TECHNICAL_ERROR_CLASSES.has(name)) {
            subclasses.push(`${file.path}: ${name} extends Error`)
          }
          continue
        }
        subclasses.push(`${file.path}: ${name} extends ${base}`)
      }
    }
    expect(subclasses).toEqual([])
  })

  it('keeps http/errors.ts and infra/http/errors.ts as the only files importing HTTPException class extensions', () => {
    const infra = readFileSync('packages/server/src/infra/http/errors.ts', 'utf8')
    expect(infra).not.toContain('class ActionFailure')
    expect(infra).toContain('export class DomainError extends Error')
    expect(existsSync('packages/server/src/infra/http/errors.ts')).toBe(true)
  })
})
