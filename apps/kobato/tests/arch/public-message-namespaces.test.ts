import { uiMessagesForScope } from '@kobato/api/floor/i18n/catalog'
import { PUBLIC_MESSAGE_PREFIXES, isPublicMessageKey } from '@kobato/api/floor/i18n/catalog-scope'
import { SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { expectLivePaths, readRaw, walkFiles } from '@tests/arch/repo-files'
import { resolveWorkspaceSpecifier } from '@tests/arch/workspace-specifier'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const APP_ENTRY = 'apps/sayaka/src/root.tsx'

const SCANNED_EXTENSIONS: readonly string[] = ['.ts', '.tsx']

const PUBLIC_ENTRY_DIRS = ['apps/sayaka/src/routes'] as const

const SERVER_ONLY_PREFIXES = ['packages/server/src/'] as const

const DECLARED_WORKSPACE_KEYS: Record<string, readonly string[]> = {
  'packages/api/src/floor/settings/sections/observability.ts': [
    'admin.settings.observability.error.endpointInvalid',
    'admin.settings.observability.error.endpointHttps',
    'admin.settings.observability.error.organizationInvalid',
  ],
}

const CATALOG_KEYS = new Set(Object.keys(uiMessagesEnUS))

function valueSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  const fromRegex =
    /import\s+(type\s+)?(?:[\w$]+\s*,\s*)?(?:\{[^}]*\}|\*\s+as\s+[\w$]+)?(?:[\w$]+)?\s*from\s*['"]([^'"]+)['"]/g
  for (const match of source.matchAll(fromRegex)) {
    if (match[1] === undefined) {
      specifiers.push(match[2]!)
    }
  }
  for (const match of source.matchAll(/import\s*['"]([^'"]+)['"]/g)) {
    specifiers.push(match[1]!)
  }
  for (const match of source.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    specifiers.push(match[1]!)
  }
  return specifiers
}

function resolveSpecifier(fromFile: string, specifier: string): string | null {
  if (specifier === '@kobato/server' || specifier.startsWith('@kobato/server/')) {
    return null
  }
  const resolved = resolveWorkspaceSpecifier(join(REPO_ROOT, fromFile), specifier)
  return resolved === null ? null : relative(REPO_ROOT, resolved).replaceAll('\\', '/')
}

function collectPublicGraph(): Map<string, string> {
  const entries: string[] = [APP_ENTRY]
  for (const dir of PUBLIC_ENTRY_DIRS) {
    entries.push(...walkFiles(dir, { extensions: SCANNED_EXTENSIONS }))
  }

  const reached = new Map<string, string>()
  const queue = [...entries]
  while (queue.length > 0) {
    const rel = queue.pop()!
    if (reached.has(rel) || SERVER_ONLY_PREFIXES.some((prefix) => rel.startsWith(prefix))) {
      continue
    }
    const source = readRaw(rel)
    reached.set(rel, source)
    for (const specifier of valueSpecifiers(source)) {
      const resolved = resolveSpecifier(rel, specifier)
      if (resolved !== null && !reached.has(resolved)) {
        queue.push(resolved)
      }
    }
  }
  return reached
}

function referencedMessageKeys(source: string): string[] {
  const keys: string[] = []
  for (const match of source.matchAll(/'([^'\n]+)'/g)) {
    const candidate = match[1]!
    if (CATALOG_KEYS.has(candidate)) {
      keys.push(candidate)
    }
  }
  return keys
}

describe('public message namespaces', () => {
  it('never references a workspace-only message key from sayaka’s public module graph', () => {
    const offenders: string[] = []
    for (const [rel, source] of collectPublicGraph()) {
      const declared = DECLARED_WORKSPACE_KEYS[rel] ?? []
      for (const key of referencedMessageKeys(source)) {
        if (!isPublicMessageKey(key) && !declared.includes(key)) {
          offenders.push(`${rel} → ${key}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('pins the declared workspace keys to the files that still reference them', () => {
    expectLivePaths(Object.keys(DECLARED_WORKSPACE_KEYS), 'DECLARED_WORKSPACE_KEYS')
    for (const [rel, keys] of Object.entries(DECLARED_WORKSPACE_KEYS)) {
      const source = readRaw(rel)
      expect(
        referencedMessageKeys(source)
          .filter((key) => !isPublicMessageKey(key))
          .sort(),
        `${rel} carries workspace-only keys beyond the pinned list`,
      ).toEqual([...keys].sort())
    }
  })

  it('keeps every allowlist entry non-empty and backed by real catalog keys', () => {
    for (const prefix of PUBLIC_MESSAGE_PREFIXES) {
      const matches = [...CATALOG_KEYS].filter((key) => key.startsWith(prefix))
      expect(matches.length, `no catalog key starts with '${prefix}'`).toBeGreaterThan(0)
    }
  })

  it('does not let the allowlist grow into a workspace family by accident', () => {
    expect(PUBLIC_MESSAGE_PREFIXES.length).toBeLessThanOrEqual(10)
    for (const prefix of PUBLIC_MESSAGE_PREFIXES) {
      expect(prefix.endsWith('.'), prefix).toBe(true)
    }
  })

  it('resolves the public catalog to the same key set for every locale', () => {
    const englishPublic = Object.keys(uiMessagesEnUS)
      .filter((key) => isPublicMessageKey(key))
      .sort()
    expect(englishPublic.length).toBeGreaterThan(0)
    for (const locale of SUPPORTED_LOCALES) {
      expect(Object.keys(uiMessagesForScope(locale, 'public')).sort(), locale).toEqual(englishPublic)
    }
  })
})
