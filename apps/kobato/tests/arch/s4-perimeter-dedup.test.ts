import { readSource, walkFiles } from '@tests/arch/repo-files'
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const TRAILING_SLASH_NEEDLE = 'replace(/\\/+$/,'
const HSTS_NEEDLE = 'max-age=15552000'

describe('S4 shared perimeter middleware and cookie relay boundaries', () => {
  it('detects trailing-slash regex loops and inline HSTS literals with positive probes', () => {
    const sampleLoop = 'path.replace(/\\/+$/,'
    expect(sampleLoop.includes(TRAILING_SLASH_NEEDLE)).toBe(true)
    expect("c.redirect('/foo', 301)".includes(TRAILING_SLASH_NEEDLE)).toBe(false)
    expect("headers.set('Strict-Transport-Security', 'max-age=15552000')".includes(HSTS_NEEDLE)).toBe(true)
  })

  it('deletes sayaka local wp-decoy and trailing-slash mirror files (served by @kobato/sdk/server)', () => {
    expect(existsSync('apps/sayaka/src/server/wp-decoy.ts')).toBe(false)
    expect(existsSync('apps/sayaka/src/server/trailing-slash.ts')).toBe(false)
    const perimeter = readSource('apps/sayaka/src/server/perimeter.ts')
    expect(perimeter).toContain('perimeter.wpDecoy')
    expect(perimeter).toContain('perimeter.trailingSlashNormaliser')
  })

  it('keeps trailing-slash middlewares as thin wrappers over the single pure function', () => {
    const serverMw = readSource('packages/server/src/http/middlewares/trailing-slash.ts')
    const sdkMw = readSource('packages/sdk/src/server/trailing-slash.ts')
    for (const source of [serverMw, sdkMw]) {
      expect(source).toContain('trailingSlashRedirectTarget')
      expect(source.includes(TRAILING_SLASH_NEEDLE)).toBe(false)
    }
    expect(readSource('packages/api/src/floor/utils/trailing-slash.ts').includes(TRAILING_SLASH_NEEDLE)).toBe(true)
  })

  it('keeps the HSTS header value literal in one shared constant module only', () => {
    const offenders = [
      ...walkFiles('apps', { extensions: ['.ts', '.tsx'], missing: 'skip' }),
      ...walkFiles('packages', { extensions: ['.ts', '.tsx'], missing: 'skip' }),
    ]
      .filter((file) => !file.includes('/tests/') && !file.includes('/build/') && !file.includes('/dist/'))
      .filter((file) => readSource(file).includes(HSTS_NEEDLE))
    expect(offenders).toEqual(['packages/api/src/floor/settings/csp.ts'])
  })

  it('keeps cookieRelay free of the HTML-only Set-Cookie filter', () => {
    const source = readSource('apps/sayaka/src/server/cookie-relay.ts')
    expect(source).not.toContain('isHtmlContentType')
    expect(source).not.toContain('text/html')
    expect(source).toContain('ctx.responseHeaders.getSetCookie()')
  })
})
