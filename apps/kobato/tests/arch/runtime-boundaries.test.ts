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
