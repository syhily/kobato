import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { expectLivePaths, readRaw, walkFiles } from '@tests/arch/repo-scan'
import { describe, expect, it } from 'vitest'

const SCANNED_EXTENSIONS: readonly string[] = ['.ts', '.tsx']

const SOURCE_DIRS = [
  'apps/kobato/src',
  'apps/sayaka/src',
  'packages/inkling/src',
  'packages/db/src',
  'packages/server/src',
  'packages/api/src/contracts',
  'packages/api/src/floor',
  'apps/kobato/src/ui/design',
]

export const APPROVED_SDK_ENTRIES = [
  'packages/server/src/infra/trace/runtime.ts',
  'packages/server/src/infra/trace/logs-runtime.ts',
  'apps/sayaka/src/rum/openobserve-rum.ts',
] as const

const TELEMETRY_PACKAGE_PATTERN = /^@(?:opentelemetry|openobserve)\//

function getValueSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  let match: RegExpExecArray | null
  const fromRegex =
    /import\s+(type\s+)?(?:[\w$]+\s*,\s*)?(?:\{[^}]*\}|\*\s+as\s+[\w$]+)?(?:[\w$]+)?\s+from\s+['"]([^'"]+)['"]/g
  while ((match = fromRegex.exec(source)) !== null) {
    if (!match[1]) {
      specifiers.push(match[2]!)
    }
  }
  const sideEffectRegex = /import\s+['"]([^'"]+)['"]/g
  while ((match = sideEffectRegex.exec(source)) !== null) {
    specifiers.push(match[1]!)
  }
  const dynamicRegex = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  while ((match = dynamicRegex.exec(source)) !== null) {
    specifiers.push(match[1]!)
  }
  return specifiers
}

function telemetryViolationsIn(source: string, rel: string): string[] {
  const violations: string[] = []
  for (const specifier of getValueSpecifiers(source)) {
    if (TELEMETRY_PACKAGE_PATTERN.test(specifier)) {
      violations.push(`${rel} imports telemetry SDK '${specifier}' outside the approved entries`)
    }
  }
  return violations
}

function collectTelemetryViolations(filePaths: readonly string[]): string[] {
  return filePaths
    .filter((rel) => !unsafeCast<readonly string[]>(APPROVED_SDK_ENTRIES).includes(rel))
    .flatMap((rel) => telemetryViolationsIn(readRaw(rel), rel))
    .sort()
}

function collectSourceFiles(): string[] {
  return SOURCE_DIRS.flatMap((dir) => walkFiles(dir, { extensions: SCANNED_EXTENSIONS, missing: 'skip' }))
}

describe('trace SDK source boundary', () => {
  it('no source module outside the approved entries imports an OTel/OpenObserve SDK', () => {
    expectLivePaths([...SOURCE_DIRS], 'SOURCE_DIRS')
    expectLivePaths([...APPROVED_SDK_ENTRIES], 'APPROVED_SDK_ENTRIES')
    expect(collectTelemetryViolations(collectSourceFiles())).toEqual([])
  })

  it('keeps the SDK-free facade, config, resource, projection, and sink modules free of telemetry imports', () => {
    const protectedModules = [
      'packages/server/src/infra/trace/facade.ts',
      'packages/server/src/infra/trace/config.ts',
      'packages/server/src/infra/trace/resource.ts',
      'packages/server/src/infra/trace/log-record.ts',
      'packages/server/src/infra/logger/sink.ts',
      'packages/api/src/floor/settings/telemetry/rum.ts',
      'packages/server/src/floor/settings/telemetry/logs.ts',
      'packages/server/src/floor/settings/telemetry/metrics.ts',
      'packages/server/src/floor/settings/telemetry/pipeline.ts',
    ]

    expectLivePaths(protectedModules, 'the protected facade modules')
    expect(collectTelemetryViolations(protectedModules)).toEqual([])
  })

  it('tripwire: flags an unapproved SDK import and ignores type-only usage', () => {
    const violations = [
      ...telemetryViolationsIn(
        [
          "import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node'",
          "import '@openobserve/browser-rum-slim'",
          "export const loadRuntime = () => import('@opentelemetry/exporter-trace-otlp-http')",
        ].join('\n'),
        'leak.ts',
      ),
      ...telemetryViolationsIn(
        ["import type { Tracer } from '@opentelemetry/api'", "export type { Tracer } from '@opentelemetry/api'"].join(
          '\n',
        ),
        'types-only.ts',
      ),
    ].sort()

    expect(violations).toHaveLength(3)
    for (const specifier of [
      '@opentelemetry/sdk-trace-node',
      '@openobserve/browser-rum-slim',
      '@opentelemetry/exporter-trace-otlp-http',
    ]) {
      expect(
        violations.some((violation) => violation.includes('leak.ts') && violation.includes(`'${specifier}'`)),
        `expected a violation naming leak.ts and '${specifier}'`,
      ).toBe(true)
    }
    expect(violations.some((violation) => violation.includes('types-only.ts'))).toBe(false)
  })

  it('reaches the trace runtime only through the observability domain dynamic import', () => {
    const offenders: string[] = []
    const staticFrom = /import\s+(?:type\s+)?[^'"]*?from\s+['"]([^'"]*infra\/trace\/runtime)['"]/g
    const sideEffect = /import\s+['"]([^'"]*infra\/trace\/runtime)['"]/g
    const dynamic = /import\s*\(\s*['"]([^'"]*infra\/trace\/runtime)['"]\s*\)/g

    for (const rel of collectSourceFiles()) {
      const source = readRaw(rel)
      for (const pattern of [staticFrom, sideEffect]) {
        for (const match of source.matchAll(pattern)) {
          offenders.push(`${rel} statically imports ${match[1]}`)
        }
      }
      for (const match of source.matchAll(dynamic)) {
        if (rel !== 'packages/server/src/domains/observability/runtime-manager.ts') {
          offenders.push(`${rel} dynamically imports ${match[1]}`)
        }
      }
    }

    expect(offenders).toEqual([])
    const managerSource = readRaw('packages/server/src/domains/observability/runtime-manager.ts')
    expect(managerSource).toContain("await import('@kobato/server/infra/trace/runtime')")
    const serverSource = readRaw('apps/kobato/src/server.ts')
    expect(serverSource).not.toContain('infra/trace/runtime')
  })

  it('depends on the slim RUM package only — never the full RUM, browser-logs, or Replay recorder', () => {
    const packageJson = unsafeCast<{
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }>(JSON.parse(readRaw('apps/sayaka/package.json')))
    const allDependencies = { ...packageJson.dependencies, ...packageJson.devDependencies }

    expect(allDependencies['@openobserve/browser-rum-slim']).toBe('catalog:')
    for (const forbidden of [
      '@openobserve/browser-rum',
      '@openobserve/browser-logs',
      '@datadog/browser-rum',
      '@datadog/browser-rum-slim',
      '@datadog/browser-rum-react',
    ]) {
      expect(allDependencies).not.toHaveProperty(forbidden)
    }

    const forbiddenPackage = /^@(?:openobserve|datadog)\/browser-(?:rum|logs)(?:-react)?$/
    const offenders: string[] = []
    for (const rel of collectSourceFiles()) {
      for (const specifier of getValueSpecifiers(readRaw(rel))) {
        if (forbiddenPackage.test(specifier) && specifier !== '@openobserve/browser-rum-slim') {
          offenders.push(`${rel} imports ${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('reaches the slim browser SDK only through the guarded dynamic import', () => {
    const runtimeSource = readRaw('apps/sayaka/src/rum/openobserve-rum.ts')
    expect(getValueSpecifiers(runtimeSource).filter((specifier) => specifier.startsWith('@openobserve/'))).toEqual([
      '@openobserve/browser-rum-slim',
    ])
    expect(runtimeSource).toMatch(/await import\('@openobserve\/browser-rum-slim'\)/)

    const hookSource = readRaw('apps/sayaka/src/rum/use-rum.ts')

    expect(hookSource).not.toMatch(/from ['"][^'"]*openobserve-rum(\.ts)?['"]/)
    const loadCall = hookSource.indexOf('void loadRumModule()')
    const policyGuard = hookSource.indexOf('isRumDenied()')
    const schemaGuard = hookSource.indexOf('frontendRumBootstrapSchema.safeParse')
    const ssrGuard = hookSource.indexOf('if (import.meta.env.SSR)')
    expect(ssrGuard).toBeGreaterThan(-1)
    expect(loadCall).toBeGreaterThan(-1)
    expect(policyGuard).toBeGreaterThan(-1)
    expect(schemaGuard).toBeGreaterThan(-1)
    expect(policyGuard).toBeLessThan(loadCall)
    expect(ssrGuard).toBeLessThan(loadCall)
    expect(schemaGuard).toBeLessThan(loadCall)

    expect(hookSource).not.toContain('import.meta.env.DEV')
  })
  it('constructs the log pipeline only from the trace runtime, never directly', () => {
    const offenders: string[] = []

    const logsRuntimeSpecifier = /(?:^|\/)logs-runtime(?:\.ts)?$/
    for (const rel of collectSourceFiles()) {
      const source = readRaw(rel)
      for (const specifier of getValueSpecifiers(source)) {
        if (logsRuntimeSpecifier.test(specifier) && rel !== 'packages/server/src/infra/trace/runtime.ts') {
          offenders.push(`${rel} imports ${specifier}`)
        }
      }

      for (const match of source.matchAll(/import\s*\(\s*['"]([^'"]*(?:^|\/)logs-runtime(?:\.ts)?)['"]\s*\)/g)) {
        offenders.push(`${rel} dynamically imports ${match[1]}`)
      }
    }

    expect(offenders).toEqual([])

    const runtimeSource = readRaw('packages/server/src/infra/trace/runtime.ts')
    expect(
      getValueSpecifiers(runtimeSource).filter((specifier) => /(?:^|\/)logs-runtime(?:\.ts)?$/.test(specifier)),
    ).toHaveLength(1)

    const logsRuntimeSource = readRaw('packages/server/src/infra/trace/logs-runtime.ts')
    expect(getValueSpecifiers(logsRuntimeSource).filter((specifier) => specifier.includes('infra/logger'))).toEqual([])
  })

  it('pins the approved SDK entry modules by name', () => {
    expect([...APPROVED_SDK_ENTRIES]).toEqual([
      'packages/server/src/infra/trace/runtime.ts',
      'packages/server/src/infra/trace/logs-runtime.ts',
      'apps/sayaka/src/rum/openobserve-rum.ts',
    ])
  })
})
