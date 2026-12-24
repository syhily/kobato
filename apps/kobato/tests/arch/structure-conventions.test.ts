import { walkFiles } from '@tests/arch/repo-files'
import { importsOf, specifiersOf } from '@tests/arch/repo-imports'
import { resolveImport } from '@tests/arch/workspace-specifier'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const LIST_ITEM_NAME = /^(?:type\s+)?(\w+)(?:\s+as\s+(\w+))?$/

const RE_EXPORT_FREE_ROOTS = ['packages/server/src', 'packages/api/src', 'packages/db/src', 'packages/sdk/src']

describe('structure conventions', () => {
  it('keeps test files out of src trees', () => {
    const offenders: string[] = []
    for (const file of ['apps', 'packages', 'tools'].flatMap((root) => walkFiles(root, { extensions: null }))) {
      if (!file.includes('/src/') || file.includes('/node_modules/')) {
        continue
      }
      const name = file.slice(file.lastIndexOf('/') + 1)
      if (/\.test\.tsx?$/.test(name)) {
        offenders.push(file)
      }
    }
    expect(offenders, 'tests live under tests/').toEqual([])
  })

  it('prefixes admin route metadata paths with /admin (legacy analytics paths stay stable)', () => {
    const adminRpcDir = 'packages/api/src/rpc/admin'
    const legacyAnalyticsRoutes = new Set([
      '/analytics/counters',
      '/analytics/views',
      '/analytics/heatmap',
      '/analytics/metrics',
      '/analytics/export',
      '/analytics/overview',
      '/analytics/mentions',
      '/analytics/events',
    ])
    const offenders: string[] = []
    for (const file of walkFiles(adminRpcDir, { extensions: ['.ts'] })) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(/path:\s*'([^']+)'/g)) {
        if (match[1].startsWith('/admin/')) {
          continue
        }
        if (file.slice(adminRpcDir.length + 1) === 'analytics.ts' && legacyAnalyticsRoutes.has(match[1])) {
          continue
        }
        offenders.push(`${file}: ${match[1]}`)
      }
    }
    expect(
      offenders,
      'deployed URLs are part of the public contract; new admin procedures stay under /admin/*',
    ).toEqual([])
  })

  it('keeps the contracts dependency direction — audiences reach only downward; root modules stay audience-free', () => {
    const allowed: Record<string, readonly string[]> = {
      root: [],
      public: ['public'],
      account: ['public', 'account'],
      admin: ['public', 'account', 'admin'],
    }
    const offenders: string[] = []
    for (const file of walkFiles('packages/api/src/contracts', { extensions: ['.ts'] })) {
      const first = file.slice('packages/api/src/contracts/'.length).split('/')[0]
      const layer = first === 'public' || first === 'account' || first === 'admin' ? first : 'root'
      for (const occurrence of importsOf(file)) {
        if (!occurrence.specifier.startsWith('@kobato/api/contracts/')) {
          continue
        }
        const audience = occurrence.specifier.slice('@kobato/api/contracts/'.length).split('/')[0] ?? ''
        if (audience !== 'public' && audience !== 'account' && audience !== 'admin') {
          continue
        }
        if (allowed[layer].includes(audience)) {
          continue
        }
        offenders.push(`${file} → ${occurrence.specifier}`)
      }
    }
    expect(offenders, 'cross-audience vocabulary lives in the lower layer, never duplicated').toEqual([])
  })

  it('keeps every contracts module reachable from at least one importer', () => {
    const referenced = new Set<string>()
    for (const file of ['packages', 'apps'].flatMap((root) => walkFiles(root, { extensions: ['.ts', '.tsx'] }))) {
      for (const specifier of specifiersOf(file)) {
        const target = resolveImport(file, specifier)
        if (target?.startsWith('packages/api/src/contracts/')) {
          referenced.add(target)
        }
      }
    }
    const orphans = walkFiles('packages/api/src/contracts', { extensions: ['.ts'] }).filter(
      (rel) => !referenced.has(rel),
    )
    expect(orphans, 'every contracts module has at least one importer — no dead wire vocabulary').toEqual([])
  })

  it('keeps relative imports from crossing package roots', () => {
    const pkgRootFor = (file: string): string | null => {
      const parts = file.split('/')
      if (parts[0] === 'apps' || parts[0] === 'packages' || parts[0] === 'tools') {
        return parts.slice(0, 2).join('/')
      }
      return null
    }
    const offenders: string[] = []
    for (const root of ['apps', 'packages', 'tools']) {
      for (const file of walkFiles(root, { extensions: ['.ts', '.tsx'] })) {
        const pkgRoot = pkgRootFor(file)
        for (const specifier of specifiersOf(file)) {
          if (!specifier.startsWith('.')) {
            continue
          }
          const dirParts = file.split('/').slice(0, -1)
          const targetParts: string[] = [...dirParts]
          for (const seg of specifier.split('/')) {
            if (seg === '.' || seg === '') {
              continue
            }
            if (seg === '..') {
              targetParts.pop()
            } else {
              targetParts.push(seg)
            }
          }
          const normalized = targetParts.join('/')
          if (pkgRoot !== null && normalized !== pkgRoot && !normalized.startsWith(`${pkgRoot}/`)) {
            offenders.push(`${file}: ${specifier} escapes ${pkgRoot}`)
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('bans barrel re-exports across the server, api, db, and sdk source trees', () => {
    const offenders: string[] = []
    for (const root of RE_EXPORT_FREE_ROOTS.flatMap((r) => walkFiles(r, { extensions: ['.ts', '.tsx'] }))) {
      const source = readFileSync(root, 'utf8')
      const declarations = importsOf(root)
      if (declarations.some((occurrence) => occurrence.kind === 're-export')) {
        offenders.push(`${root} — re-export with a \`from\` clause`)
        continue
      }
      const imported = new Set(declarations.flatMap((occurrence) => occurrence.bindings))
      for (const match of source.matchAll(/\bexport\s+(?:type\s+)?\{([^{};]*)\}(?!\s*from)/g)) {
        for (const item of match[1].split(',')) {
          const parsed = LIST_ITEM_NAME.exec(item.trim())
          if (parsed && imported.has(parsed[1])) {
            offenders.push(`${root} — from-less re-export of imported binding \`${parsed[1]}\``)
          }
        }
      }
    }
    expect(offenders, 'import from the defining module instead of barrel re-exports').toEqual([])
  })
})
