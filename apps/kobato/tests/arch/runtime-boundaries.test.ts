import { readdirSync, readFileSync } from 'node:fs'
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

function readDomainTree(dir: string): { path: string; source: string }[] {
  const out: { path: string; source: string }[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      out.push(...readDomainTree(full))
    } else if (entry.name.endsWith('.ts')) {
      out.push({ path: full, source: readFileSync(full, 'utf8') })
    }
  }
  return out
}

const SETTINGS_HYDRATION_WRITER = 'packages/server/src/domains/settings/service.ts'

function findImplicitGlobalSettingsOrEnv(files: readonly { path: string; source: string }[]): string[] {
  return files
    .filter((file) => {
      if (file.source.includes('@kobato/server/floor/settings/snapshot') || /\bprocess\.env\b/.test(file.source)) {
        return true
      }
      return file.path !== SETTINGS_HYDRATION_WRITER && file.source.includes('@kobato/server/infra/settings-holder')
    })
    .map((file) => file.path)
}

describe('M4.3 domain settings and env isolation', () => {
  it('detects snapshot holder imports and process.env with positive probes', () => {
    expect(
      findImplicitGlobalSettingsOrEnv([
        { path: 'a.ts', source: "import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'" },
        { path: 'b.ts', source: "import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'" },
        { path: 'c.ts', source: 'const x = process.env.SECRET' },
      ]),
    ).toEqual(['a.ts', 'b.ts', 'c.ts'])
    expect(
      findImplicitGlobalSettingsOrEnv([
        {
          path: 'ok.ts',
          source: 'export function pick(settings: BlogSettingsBundle | null) { return settings?.siteIdentity }',
        },
      ]),
    ).toEqual([])
  })

  it('keeps every domain module free of global settings snapshot imports and process.env', () => {
    expect(findImplicitGlobalSettingsOrEnv(readDomainTree('packages/server/src/domains'))).toEqual([])
  })
})

function walkTsFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full))
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full)
    }
  }
  return out
}

const __RESET_EXPORT = /export\s+(?:async\s+)?function\s+__reset[A-Za-z0-9]*ForTests\b/
const SHARED_INSTANCE_CALL = /\bsharedInstance\s*\(|new\s+CallbackSlot\b/
const FOR_TESTS_EXPORT = /export\s+(?:async\s+)?function\s+__\w*ForTests\b/

describe('M4.4 shared singleton slots and production test-reset exports are gone', () => {
  it('detects reset exports and shared-instance slots with positive probes', () => {
    expect(__RESET_EXPORT.test('export function __resetFooForTests() {}')).toBe(true)
    expect(SHARED_INSTANCE_CALL.test('const s = sharedInstance(key, () => new Map())')).toBe(true)
    expect(SHARED_INSTANCE_CALL.test('const s = new CallbackSlot<Foo>()')).toBe(true)
    expect(FOR_TESTS_EXPORT.test('export function __setFooForTests(x: number) {}')).toBe(true)
    expect(FOR_TESTS_EXPORT.test('export function clearRateLimits() {}')).toBe(false)
  })

  it('server src has no test-only __reset*ForTests exports, registerProductStateReset imports, or shared slots', () => {
    const offenders: string[] = []
    for (const file of walkTsFiles('packages/server/src')) {
      const source = readFileSync(file, 'utf8')
      if (
        __RESET_EXPORT.test(source) ||
        FOR_TESTS_EXPORT.test(source) ||
        source.includes('registerProductStateReset') ||
        source.includes('@kobato/server/infra/test-state') ||
        source.includes('@kobato/server/infra/shared-instance') ||
        SHARED_INSTANCE_CALL.test(source)
      ) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('deleted shared-instance and test-state modules do not exist', () => {
    const out = offendersIfPresent([
      'packages/server/src/infra/shared-instance.ts',
      'packages/server/src/infra/test-state.ts',
    ])
    expect(out).toEqual([])
  })

  it('db-lifecycle assembles one runtime database lifecycle and restore machine consumes it', () => {
    const dbLifecycle = readFileSync('packages/server/src/bootstrap/db-lifecycle.ts', 'utf8')
    expect(dbLifecycle).not.toContain('wireRestoreMachine')
    expect(dbLifecycle).toContain('databaseLifecycle')
    expect(dbLifecycle).toContain('assembleRuntime')
    const assembly = readFileSync('packages/server/src/bootstrap/runtime-assembly.ts', 'utf8')
    expect(assembly).toContain('databaseLifecycle: input.databaseLifecycle')
    expect(assembly).toContain('setActiveRuntime')
  })
})

function offendersIfPresent(paths: string[]): string[] {
  return paths.filter((p) => {
    try {
      readFileSync(p, 'utf8')
      return true
    } catch {
      return false
    }
  })
}

describe('M4.4b test RPC and loader boundaries are Zod-bridged without unsafeCast generics', () => {
  it('rpc-call.ts parseRpcJson requires a Zod schema and never uses unsafeCast', () => {
    const source = readFileSync('packages/server/tests/utils/rpc-call.ts', 'utf8')
    expect(source).not.toContain('unsafeCast')
    expect(source).toContain('rpcEnvelopeSchema.parse(await response.json())')
    expect(source).toContain('schema.parse(serializer.deserialize(envelope))')
    expect(source).not.toContain('parseRpcJson<T>')
  })

  it('stub-kobato.ts exports schema-parsed parseLoaderData and no generic loaderData<T>', () => {
    const source = readFileSync('packages/sdk/src/testing/stub-kobato.ts', 'utf8')
    expect(source).not.toContain('loaderData<T>')
    expect(source).toContain('export function parseLoaderData')
  })

  it('no server or sayaka test calls parseRpcJson<T> or loaderData<T>', () => {
    const roots = ['packages/server/tests', 'apps/sayaka/tests']
    const genericRpc = /\bparseRpcJson\s*</
    const genericLoader = /\bloaderData\s*</
    expect(genericRpc.test('const x = parseRpcJson<Foo>(res)')).toBe(true)
    expect(genericLoader.test('const x = loaderData<Foo>(res)')).toBe(true)
    const offenders: string[] = []
    for (const root of roots) {
      for (const file of walkTsFiles(root)) {
        if (file.endsWith('/rpc-call.ts')) {
          continue
        }
        const source = readFileSync(file, 'utf8')
        if (genericRpc.test(source) || genericLoader.test(source)) {
          offenders.push(file)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})

const SHUTDOWN_HOOK_IMPORT = /from\s+'@kobato\/server\/infra\/lifecycle'/

function hasDisallowedBatchPattern(source: string, allowShutdownHook: boolean): boolean {
  if (source.includes('infra/db/batcher-registry') || source.includes('infra/db/insert-batcher')) {
    return true
  }
  if (!allowShutdownHook && SHUTDOWN_HOOK_IMPORT.test(source) && source.includes('registerShutdownHook')) {
    return true
  }
  return false
}

describe('M5 unified task queue and lifecycle boundaries', () => {
  it('detects legacy batcher imports and domain shutdown hooks with positive probes', () => {
    expect(
      hasDisallowedBatchPattern("import { initAllBatchers } from '@kobato/server/infra/db/batcher-registry'", true),
    ).toBe(true)
    expect(
      hasDisallowedBatchPattern("import { registerShutdownHook } from '@kobato/server/infra/lifecycle'", false),
    ).toBe(true)
    expect(
      hasDisallowedBatchPattern("import { registerShutdownHook } from '@kobato/server/infra/lifecycle'", true),
    ).toBe(false)
    expect(hasDisallowedBatchPattern("import { registerJob } from '@kobato/server/infra/job-registry'", false)).toBe(
      false,
    )
  })

  it('deleted legacy batcher modules do not exist and batch-queue never imports lifecycle shutdown hooks', () => {
    expect(
      offendersIfPresent([
        'packages/server/src/infra/db/batcher-registry.ts',
        'packages/server/src/infra/db/insert-batcher.ts',
      ]),
    ).toEqual([])
    const queueSrc = readFileSync('packages/server/src/infra/batch-queue.ts', 'utf8')
    expect(queueSrc).not.toContain('registerShutdownHook')
    expect(queueSrc).not.toContain('@kobato/server/infra/lifecycle')
  })

  it('domains and batch-queue modules never registerShutdownHook directly', () => {
    const offenders: string[] = []
    for (const file of walkTsFiles('packages/server/src/domains')) {
      const source = readFileSync(file, 'utf8')
      if (source.includes('registerShutdownHook')) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('tests do not import legacy batcher registry or specific test-only flushXxx wrappers', () => {
    const legacyNames = [
      'flushAuditLog',
      'flushPageViews',
      'flushAccessLog',
      'flushTrackedEvents',
      'flushDeviceEnvBeacons',
      'initAllBatchers',
      'resetAllBatchers',
      'flushAllBatchers',
    ]
    const offenders: string[] = []
    for (const root of ['packages/server/tests', 'apps/kobato/tests']) {
      for (const file of walkTsFiles(root)) {
        if (file.endsWith('/runtime-boundaries.test.ts')) {
          continue
        }
        const source = readFileSync(file, 'utf8')
        if (source.includes('infra/db/batcher-registry') || source.includes('infra/db/insert-batcher')) {
          offenders.push(file)
          continue
        }
        if (legacyNames.some((name) => new RegExp(`\\bimport\\s*\\{[^}]*\\b${name}\\b`).test(source))) {
          offenders.push(file)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
