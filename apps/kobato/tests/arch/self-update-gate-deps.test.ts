import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { SELF_UPDATE_GATE_REASON_KEYS } from '@kobato/server/infra/distribution/self-update-gate'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const ENTRY = 'packages/server/src/infra/distribution/self-update-gate.ts'
const BANNED = [
  'packages/server/src/infra/config.ts',
  'packages/server/src/infra/i18n.ts',
  'packages/server/src/infra/http/error-descriptor.ts',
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
    base = resolve(process.cwd(), PACKAGE_SRC_ROOTS[pkgMatch[1]!]!, pkgMatch[2]!)
  } else if (specifier.startsWith('.')) {
    base = resolve(process.cwd(), dirname(fromFile), specifier)
  } else {
    return null
  }
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return toPosix(relative(process.cwd(), candidate))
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
    const source = readFileSync(resolve(process.cwd(), file), 'utf8')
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
  it('never reaches the config, translator or error-descriptor modules', () => {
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
    const source = readFileSync(resolve(process.cwd(), ENTRY), 'utf8')
    expect(source).toMatch(
      /import\s*\{[^}]*uiMessagesEnUS[^}]*\}\s*from\s*'@kobato\/api\/floor\/i18n\/messages\/ui\/en-US/,
    )
    expect(source).not.toContain('@kobato/server/infra/i18n')
    expect(source).not.toContain('@kobato/server/infra/http/error-descriptor')
  })

  it('keeps every gate reason parameter-free (so the baseline value is the fallback)', () => {
    for (const key of SELF_UPDATE_GATE_REASON_KEYS) {
      expect(uiMessagesEnUS[key], key).not.toContain('{')
      expect(uiMessagesEnUS[key].length).toBeGreaterThan(0)
    }
  })
})
