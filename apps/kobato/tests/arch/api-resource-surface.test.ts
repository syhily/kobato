import { expectLivePaths, readRaw, readSource, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const API_LITERAL = /['"`](\/api\/[^'"`]+)['"`]/g
const RESOURCE_PATHS = new Set<string>()
const RESOURCE_PREFIXES: readonly string[] = []
const RETIRED_JSON_ROUTES = [
  '/api/admin/backup/restore-status',
  '/api/admin/backup/restore-progress',
  '/api/admin/backup/upload-restore/decrypt',
  '/api/admin/branding/clear',
  '/api/admin/backup/upload-restore',
  '/api/admin/branding/upload',
  '/api/admin/fonts/upload',
  '/api/admin/fonts/package/upload',
  '/api/admin/maxmind/upload',
  '/api/analytics/env',
  '/api/analytics/events',
  '/api/rum/status',
  '/api/setup/restore',
] as const
const TELEMETRY_POLICY = 'apps/sayaka/src/rum/rum-url-policy.ts'
const OUTBOUND_API_PREFIXES = [
  'packages/server/src/domains/music/providers/',
  'packages/server/src/domains/observability/',
] as const

function apiLiterals(file: string): string[] {
  const source = readSource(file)
  return [...source.matchAll(API_LITERAL)].map((match) => match[1]!)
}

const PRODUCTION_SCAN_ROOTS: readonly string[] = [
  'packages/server/src',
  'apps/kobato/src',
  'apps/sayaka/src/rum',
  'apps/sayaka/src/server',
]

function productionFiles(): string[] {
  return PRODUCTION_SCAN_ROOTS.flatMap((root) =>
    walkFiles(root, { extensions: ['.ts', '.tsx'], missing: 'skip' }),
  ).filter((file) => !file.includes('/tests/') && !OUTBOUND_API_PREFIXES.some((prefix) => file.startsWith(prefix)))
}

function isResourcePath(path: string): boolean {
  return RESOURCE_PATHS.has(path) || RESOURCE_PREFIXES.some((prefix) => path.startsWith(prefix))
}

describe('HTTP resource surface', () => {
  it('keeps retired JSON operations on oRPC only', () => {
    expectLivePaths([...PRODUCTION_SCAN_ROOTS], 'PRODUCTION_SCAN_ROOTS')
    const offenders = productionFiles().flatMap((file) =>
      apiLiterals(file)
        .filter((path) => RETIRED_JSON_ROUTES.some((retired) => path === retired))
        .map((path) => `${file}: ${path}`),
    )
    expect(offenders).toEqual([])
  })

  it('allows /api paths only for the OpenObserve intake and other external protocol resources', () => {
    expectLivePaths([TELEMETRY_POLICY], 'TELEMETRY_POLICY')
    expectLivePaths([...OUTBOUND_API_PREFIXES], 'OUTBOUND_API_PREFIXES')
    const offenders = productionFiles().flatMap((file) => {
      if (file === TELEMETRY_POLICY) {
        return []
      }
      return apiLiterals(file)
        .filter((path) => !isResourcePath(path))
        .map((path) => `${file}: unregistered resource ${path}`)
    })
    expect(offenders).toEqual([])
  })

  it('keeps the kobato resource registry empty — every /api path is a contract procedure now', () => {
    expect([...RESOURCE_PATHS]).toEqual([])
    expect([...RESOURCE_PREFIXES]).toEqual([])
  })

  it('keeps health probes as resources and has no retired route in the resource registry', () => {
    const pipeline = readRaw('packages/server/src/http/middleware-pipeline.ts')
    expect(pipeline).toContain("app.get('/health'")
    expect(pipeline).toContain("app.get('/ready'")
    for (const retired of RETIRED_JSON_ROUTES) {
      expect(pipeline).not.toContain(retired)
    }
    expect(pipeline).not.toContain('/admin/music/proxy/')
    expect(pipeline).not.toContain('/api/admin/backup/download/')
  })
})
