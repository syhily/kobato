import { walkFiles } from '@tests/arch/repo-files'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const OWNER_FILE = 'packages/server/src/infra/rate-limit.ts'

function productionSources(): { path: string; source: string }[] {
  const files = walkFiles('packages/server/src', { extensions: ['.ts'], missing: 'skip' }).filter(
    (file) => file !== OWNER_FILE,
  )
  return files.map((file) => ({ path: file, source: readFileSync(file, 'utf8') }))
}

describe('rate-limit key namespace and IP normalization ownership', () => {
  it('keeps rateLimitByIp scopes in uniform kebab-case with a positive probe', () => {
    const offenders = productionSources().flatMap(({ path, source }) => {
      const found: string[] = []
      for (const match of source.matchAll(/rateLimitByIp\(\s*'([^']+)'/g)) {
        const scope = match[1] ?? ''
        if (!/^[a-z][a-z0-9-]*$/.test(scope)) {
          found.push(`${path}: ${scope}`)
        }
      }
      return found
    })
    expect(offenders).toEqual([])
    expect(/^[a-z][a-z0-9-]*$/.test('uploadCreate')).toBe(false)
    expect(/^[a-z][a-z0-9-]*$/.test('upload-create')).toBe(true)
  })
  it('keeps the rate-limit: namespace prefix declared only in infra/rate-limit.ts', () => {
    const offenders = productionSources()
      .filter((file) => file.source.includes('rate-limit:') && !file.source.includes('RATELIMIT_'))
      .map((file) => file.path)
    expect(offenders).toEqual([])
  })

  it('detects raw hand-built rate-limit: key strings with a positive probe', () => {
    const raw = 'tryKeyedRateLimit(`rate-limit:setup-verify:${ip}`, BUCKET)'
    expect(raw.includes('rate-limit:')).toBe(true)
    expect('tryKeyedRateLimit(ipRateLimitKey("setup-verify", ip), BUCKET)'.includes('rate-limit:')).toBe(false)
  })

  it('routes setup token verification through ipRateLimitKey so IPv6 /64 addresses share one bucket', () => {
    const source = readFileSync('packages/server/src/http/controllers/account/setup.controller.ts', 'utf8')
    expect(source).toContain("ipRateLimitKey('setup-verify', context.clientAddress)")
  })

  it('requires tryKeyedRateLimit callers in production code to pass rateLimitKey or ipRateLimitKey results', () => {
    const offenders: string[] = []
    for (const { path, source } of productionSources()) {
      for (const match of source.matchAll(/tryKeyedRateLimit\(\s*([^,\n]+)/g)) {
        const arg = match[1]?.trim() ?? ''
        if (!arg.startsWith('rateLimitKey(') && !arg.startsWith('ipRateLimitKey(')) {
          offenders.push(`${path}: ${arg}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
