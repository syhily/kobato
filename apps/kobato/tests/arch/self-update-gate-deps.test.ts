import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { SELF_UPDATE_GATE_REASON_KEYS } from '@kobato/server/infra/distribution/self-update-gate'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { expectLivePaths } from '@tests/arch/repo-files'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const ENTRY = 'packages/server/src/infra/distribution/self-update-gate.ts'
const BANNED = [
  'packages/server/src/infra/config.ts',
  'packages/server/src/infra/i18n.ts',
  'packages/server/src/infra/http/errors.ts',
  'packages/server/src/infra/logger.ts',
] as const

const SPECIFIER = /(?:from\s*|import\s*\()\s*['"]([^'"]+)['"]/g

function toPosix(path: string): string {
  return path.split(sep).join('/')
}

const PACKAGE_SRC_ROOTS: Record<string, string> = {
  server: 'packages/server/src',
  api: 'packages/api/src',
}

function resolveSpecifier(fromFile: string, specifier: string): string | null {
  let base: string
  const pkgMatch = /^@kobato\/([\w-]+)\/(.*)$/.exec(specifier)
  if (pkgMatch && PACKAGE_SRC_ROOTS[pkgMatch[1]!] !== undefined) {
    base = resolve(REPO_ROOT, PACKAGE_SRC_ROOTS[pkgMatch[1]!]!, pkgMatch[2]!)
  } else if (specifier.startsWith('.')) {
    base = resolve(REPO_ROOT, dirname(fromFile), specifier)
  } else {
    return null
  }
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return toPosix(relative(REPO_ROOT, candidate))
    }
  }
  return null
}

function importClosure(entry: string): Set<string> {
  const seen = new Set<string>()
  const queue = [entry]
  while (queue.length > 0) {
    const file = queue.pop()!
    if (seen.has(file)) {
      continue
    }
    seen.add(file)
    const source = readFileSync(resolve(REPO_ROOT, file), 'utf8')
    for (const match of source.matchAll(SPECIFIER)) {
      const resolved = resolveSpecifier(file, match[1]!)
      if (resolved !== null) {
        queue.push(resolved)
      }
    }
  }
  return seen
}

describe('server/infra/distribution/self-update-gate — zero-side-effect import contract', () => {
  it('never reaches the config, translator or wire-error modules', () => {
    expectLivePaths([...BANNED], 'BANNED')
    expectLivePaths(Object.values(PACKAGE_SRC_ROOTS), 'PACKAGE_SRC_ROOTS')
    const closure = importClosure(ENTRY)

    expect(closure.size).toBeGreaterThan(3)
    expect(closure.has(ENTRY)).toBe(true)
    expect(closure.has('packages/server/src/infra/distribution/layout.ts')).toBe(true)
    expect(closure.has('packages/server/src/infra/distribution/release-store.ts')).toBe(true)
    expect(closure.has('packages/api/src/floor/i18n/messages/ui/en-US.ts')).toBe(true)

    for (const banned of BANNED) {
      expect(closure.has(banned), `${ENTRY} must not import ${banned} (directly or transitively)`).toBe(false)
    }
  })

  it('reads the English baseline directly instead of the server translator', () => {
    const source = readFileSync(resolve(REPO_ROOT, ENTRY), 'utf8')
    expect(source).toMatch(
      /import\s*\{[^}]*uiMessagesEnUS[^}]*\}\s*from\s*'@kobato\/api\/floor\/i18n\/messages\/ui\/en-US/,
    )
    expect(source).not.toContain('@kobato/server/infra/i18n')
    expect(source).not.toContain('@kobato/server/infra/http/errors')
  })

  it('keeps every gate reason parameter-free (so the baseline value is the fallback)', () => {
    for (const key of SELF_UPDATE_GATE_REASON_KEYS) {
      expect(uiMessagesEnUS[key], key).not.toContain('{')
      expect(uiMessagesEnUS[key].length).toBeGreaterThan(0)
    }
  })
})
