import { REPO_ROOT } from '@kobato/test/repo-root'
import { walkFiles } from '@tests/arch/repo-files'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const IDENTITY_DIR = 'packages/server/src/domains/identity'
const SHARED = `${IDENTITY_DIR}/shared.ts`

function returnsCookieInFlowResult(source: string): boolean {
  return /\bsetCookie\s*:/.test(source) || /\.setCookie\b/.test(source)
}

describe('G4 auth and session HTTP boundary', () => {
  it('keeps session cookie serialization and Set-Cookie emission out of domain modules', () => {
    const offenders: string[] = []
    for (const file of walkFiles(IDENTITY_DIR)) {
      const source = readFileSync(join(REPO_ROOT, file), 'utf8')
      if (file === `${IDENTITY_DIR}/session-storage.ts` || file === `${IDENTITY_DIR}/csrf.ts`) {
        continue
      }
      if (returnsCookieInFlowResult(source) || source.includes('Set-Cookie')) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
    expect(returnsCookieInFlowResult('return { type: "redirect", to: "/admin", setCookie: c }')).toBe(true)
    expect(returnsCookieInFlowResult('return { type: "redirect", to: "/admin" }')).toBe(false)
  })

  it('keeps flow outputs aligned to the wire contract without AuditContext in domain modules', () => {
    const shared = readFileSync(join(REPO_ROOT, SHARED), 'utf8')
    expect(shared).not.toMatch(/export type AuthFlowResult\b/)
    expect(shared).toContain("from '@kobato/api/contracts/account/auth'")
    expect(shared).toContain('anyAuthRateLimitExceeded')
    for (const file of walkFiles(IDENTITY_DIR)) {
      const source = readFileSync(join(REPO_ROOT, file), 'utf8')
      expect(source).not.toContain("domains/audit/types'")
      expect(source).not.toContain('recordAuditEventFromContext')
    }
  })

  it('keeps URL query error-code mapping in one contract helper rather than frontend dictionaries', () => {
    const signinSource = readFileSync(join(REPO_ROOT, 'apps/kobato/src/routes/auth/signin.tsx'), 'utf8')
    expect(signinSource).toContain('authErrorMessageIdFromUrl')
    expect(signinSource).not.toContain('AUTH_ERROR_MESSAGE_IDS')
    const credentialSource = readFileSync(join(REPO_ROOT, `${IDENTITY_DIR}/credential.ts`), 'utf8')
    expect(credentialSource).toContain('INVALID_CREDENTIALS_URL_ERROR')
  })

  it('keeps the legacy authFlowOutputOf cookie-forwarding bridge removed', () => {
    const authShared = readFileSync(
      join(REPO_ROOT, 'packages/server/src/http/controllers/account/auth-shared.ts'),
      'utf8',
    )
    expect(authShared).not.toContain('authFlowOutputOf')
  })
})
