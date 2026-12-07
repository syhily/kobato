import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { expectLivePaths, readRaw, readSource, walkFiles } from '@tests/arch/repo-files'
import { createWorkspaceModel } from '@tests/arch/repo-graph'
import { importDeclarations, isHoistedImport } from '@tests/arch/repo-imports'
import { describe, expect, it } from 'vitest'

const model = createWorkspaceModel(REPO_ROOT)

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

function telemetryViolationsIn(source: string, rel: string): string[] {
  const violations: string[] = []
  for (const occurrence of importDeclarations(source)) {
    if (occurrence.value && TELEMETRY_PACKAGE_PATTERN.test(occurrence.specifier)) {
      violations.push(`${rel} imports telemetry SDK '${occurrence.specifier}' outside the approved entries`)
    }
  }
  return violations
}

function collectTelemetryViolations(filePaths: readonly string[]): string[] {
  return filePaths
    .filter((rel) => !unsafeCast<readonly string[]>(APPROVED_SDK_ENTRIES).includes(rel))
    .flatMap((rel) => telemetryViolationsIn(readSource(rel), rel))
    .sort()
}

function valueImportSpecifiers(source: string): string[] {
  return importDeclarations(source)
    .filter((occurrence) => occurrence.value)
    .map((occurrence) => occurrence.specifier)
}

function referencesTraceRuntime(specifier: string): boolean {
  return specifier.includes('infra/trace/runtime')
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

    for (const rel of collectSourceFiles()) {
      const source = readSource(rel)
      for (const occurrence of importDeclarations(source)) {
        if (!referencesTraceRuntime(occurrence.specifier)) {
          continue
        }
        if (occurrence.kind === 'dynamic') {
          if (rel !== 'packages/server/src/domains/observability/runtime-manager.ts') {
            offenders.push(`${rel} dynamically imports ${occurrence.specifier}`)
          }
        } else if (isHoistedImport(occurrence)) {
          offenders.push(`${rel} statically imports ${occurrence.specifier}`)
        }
      }
    }

    expect(offenders).toEqual([])

    const managerRuntimeImports = importDeclarations(
      readSource('packages/server/src/domains/observability/runtime-manager.ts'),
    ).filter((occurrence) => occurrence.specifier === '@kobato/server/infra/trace/runtime')
    expect(managerRuntimeImports.length).toBeGreaterThan(0)
    expect(managerRuntimeImports.every((occurrence) => occurrence.kind === 'dynamic')).toBe(true)
    expect(readRaw('packages/server/src/domains/observability/runtime-manager.ts')).toMatch(
      /await\s+import\(\s*['"]@kobato\/server\/infra\/trace\/runtime['"]\s*\)/,
    )

    expect(
      importDeclarations(readSource('apps/kobato/src/server.ts')).some((occurrence) =>
        referencesTraceRuntime(occurrence.specifier),
      ),
    ).toBe(false)
  })

  it('depends on the slim RUM package only — never the full RUM, browser-logs, or Replay recorder', () => {
    const packageJson = model.manifestOf('apps/sayaka')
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
      for (const specifier of valueImportSpecifiers(readSource(rel))) {
        if (forbiddenPackage.test(specifier) && specifier !== '@openobserve/browser-rum-slim') {
          offenders.push(`${rel} imports ${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('reaches the slim browser SDK only through the guarded dynamic import', () => {
    expect(
      valueImportSpecifiers(readSource('apps/sayaka/src/rum/openobserve-rum.ts')).filter((specifier) =>
        specifier.startsWith('@openobserve/'),
      ),
    ).toEqual(['@openobserve/browser-rum-slim'])
    expect(
      importDeclarations(readSource('apps/sayaka/src/rum/openobserve-rum.ts')).some(
        (occurrence) =>
          occurrence.kind === 'dynamic' && occurrence.value && occurrence.specifier === '@openobserve/browser-rum-slim',
      ),
    ).toBe(true)
    const runtimeSource = readRaw('apps/sayaka/src/rum/openobserve-rum.ts')
    expect(runtimeSource).toMatch(/await\s+import\(\s*['"]@openobserve\/browser-rum-slim['"]\s*\)/)

    const hookSource = readRaw('apps/sayaka/src/rum/use-rum.ts')

    expect(
      importDeclarations(readSource('apps/sayaka/src/rum/use-rum.ts')).some(
        (occurrence) => occurrence.kind !== 'dynamic' && /openobserve-rum(?:\.ts)?$/.test(occurrence.specifier),
      ),
    ).toBe(false)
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
      const source = readSource(rel)
      for (const occurrence of importDeclarations(source)) {
        if (!logsRuntimeSpecifier.test(occurrence.specifier)) {
          continue
        }
        if (occurrence.kind === 'dynamic') {
          offenders.push(`${rel} dynamically imports ${occurrence.specifier}`)
        } else if (occurrence.value && rel !== 'packages/server/src/infra/trace/runtime.ts') {
          offenders.push(`${rel} imports ${occurrence.specifier}`)
        }
      }
    }

    expect(offenders).toEqual([])

    expect(
      valueImportSpecifiers(readSource('packages/server/src/infra/trace/runtime.ts')).filter((specifier) =>
        /(?:^|\/)logs-runtime(?:\.ts)?$/.test(specifier),
      ),
    ).toHaveLength(1)

    expect(
      valueImportSpecifiers(readSource('packages/server/src/infra/trace/logs-runtime.ts')).filter((specifier) =>
        specifier.includes('infra/logger'),
      ),
    ).toEqual([])
  })

  it('pins the approved SDK entry modules by name', () => {
    expect([...APPROVED_SDK_ENTRIES]).toEqual([
      'packages/server/src/infra/trace/runtime.ts',
      'packages/server/src/infra/trace/logs-runtime.ts',
      'apps/sayaka/src/rum/openobserve-rum.ts',
    ])
  })
})
