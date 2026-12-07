import { pathExists, readRaw, walkFiles } from '@tests/arch/repo-files'
import process from 'node:process'
import { describe, expect, it } from 'vitest'

const CLIENT_DIR = 'apps/kobato/build/workspace/client'
const SERVER_DIR = 'apps/kobato/build/server'

const BUNDLE_EXTENSIONS: readonly string[] = ['.js', '.mjs', '.cjs']

const RUM_SDK_MARKERS = ['o2-api-key', 'x-openobserve-trace-id', 'o2-evp-origin'] as const

const RUM_LOADER_MARKER = '/api/rum/intake'

const SERVER_FORBIDDEN_RUM_MARKERS = ['@openobserve/', 'x-openobserve-trace-id', 'o2-evp-origin'] as const

const SERVER_OTEL_MARKERS = ['OTLPTraceExporter', 'BatchSpanProcessor', 'PeriodicExportingMetricReader'] as const

function bundleFiles(dir: string): string[] {
  return walkFiles(dir, { extensions: BUNDLE_EXTENSIONS, missing: 'skip' })
}

function containsAny(file: string, markers: readonly string[]): boolean {
  const text = readRaw(file)
  return markers.some((marker) => text.includes(marker))
}

const available = pathExists(CLIENT_DIR) && pathExists(SERVER_DIR)
const required = process.env.KOBATO_REQUIRE_PRODUCTION_BUILD === '1'

if (required && !available) {
  throw new Error(
    'KOBATO_REQUIRE_PRODUCTION_BUILD=1 but the workspace build/workspace/client or the backend build/server is missing; the production guard must not silently skip.',
  )
}

describe.skipIf(!available)('production bundle telemetry composition', () => {
  it('ships no browser RUM SDK chunk in the workspace client bundle', () => {
    const offenders = bundleFiles(CLIENT_DIR).filter((file) =>
      containsAny(file, [...RUM_SDK_MARKERS, RUM_LOADER_MARKER]),
    )
    expect(offenders).toEqual([])
  })

  it('carries no browser RUM marker in the server bundle', () => {
    const offenders: string[] = []
    for (const file of bundleFiles(SERVER_DIR)) {
      const text = readRaw(file)
      for (const marker of SERVER_FORBIDDEN_RUM_MARKERS) {
        if (text.includes(marker)) {
          offenders.push(`${file} contains ${marker}`)
        }
      }
    }

    expect(offenders).toEqual([])
  })

  it('carries the server OTel implementation in the server bundle', () => {
    const text = bundleFiles(SERVER_DIR)
      .map((file) => readRaw(file))
      .join('\n')
    for (const marker of SERVER_OTEL_MARKERS) {
      expect(text, `server bundle is missing ${marker}`).toContain(marker)
    }
  })
})
