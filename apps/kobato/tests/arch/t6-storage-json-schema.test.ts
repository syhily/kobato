import { walkFiles } from '@tests/arch/repo-files'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const STORAGE_JSON_HELPER = 'packages/api/src/floor/utils/storage-json.ts'

function allProductionSources(): { path: string; source: string }[] {
  const roots = [
    'packages/api/src',
    'packages/db/src',
    'packages/document/src',
    'packages/inkling/src',
    'packages/sdk/src',
    'packages/server/src',
    'packages/warmup/src',
    'apps/kobato/src',
    'apps/sayaka/src',
    'apps/inkling-demo/src',
    'tools/pack/src',
    'tools/test/src',
  ]
  return roots.flatMap((dir) =>
    walkFiles(dir, { extensions: ['.ts', '.tsx'], missing: 'skip' }).map((path) => ({
      path,
      source: readFileSync(path, 'utf8'),
    })),
  )
}

const STORAGE_CONSUMER_JSON_PARSE = (source: string): boolean =>
  (source.includes('localStorage') || source.includes('sessionStorage')) && source.includes('JSON.parse(')

describe('T6 browser storage JSON schema boundary', () => {
  it('owns all storage JSON parsing inside the shared schema-bridging helper (zero bare JSON.parse in storage consumers)', () => {
    const offenders = allProductionSources()
      .filter(({ path }) => path !== STORAGE_JSON_HELPER)
      .filter(({ source }) => STORAGE_CONSUMER_JSON_PARSE(source))
      .map(({ path }) => path)
    expect(offenders).toEqual([])
  })

  it('bridges storage values with top-level Zod schemas at all enumerated targets', () => {
    const targets: Record<string, string> = {
      'apps/kobato/src/ui/music/player/AdminMusicPlayerFloat.tsx': 'playerPositionSchema',
      'apps/kobato/src/ui/editor-shell/drafts/draft-store.ts': 'legacyDraftRecordSchema',
      'packages/sdk/src/document/ThemeProvider.tsx': 'themePreferenceSchema',
      'apps/sayaka/src/ui/LikeActions.tsx': 'likeTokensSchema',
      'apps/sayaka/src/ui/comments/use-comment-guest.ts': 'commentGuestProfileSchema',
      'apps/sayaka/src/rum/openobserve-rum.ts': 'rumBudgetSnapshotSchema',
    }
    for (const [file, schemaName] of Object.entries(targets)) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).toContain(schemaName)
      expect(source, file).not.toContain('JSON.parse(')
    }
  })

  it('uses verbatim (non-trimming) string schemas for persisted search text, tokens, and guest profiles so stored values never silently mutate', () => {
    const helper = readFileSync(STORAGE_JSON_HELPER, 'utf8')
    expect(helper).toContain('schema.safeParse(parsed)')
    expect(helper).not.toContain('.trim()')
    const guest = readFileSync('apps/sayaka/src/ui/comments/use-comment-guest.ts', 'utf8')
    expect(guest).toContain('verbatimStringSchema')
    expect(guest).not.toContain('z.string().trim()')
  })

  it('keeps pure non-JSON flag values (focus mode 1/0, theme token) string-based without JSON.parse', () => {
    const focus = readFileSync('apps/kobato/src/ui/editor/use-focus-mode.ts', 'utf8')
    expect(focus).not.toContain('JSON.parse(')
    expect(focus).toContain("raw === '1'")
  })

  it('positive probes: detector flags storage consumers with JSON.parse and ignores clean helpers', () => {
    expect(STORAGE_CONSUMER_JSON_PARSE('const r = localStorage.getItem(k)\nJSON.parse(r!)')).toBe(true)
    expect(STORAGE_CONSUMER_JSON_PARSE('readStorageJson(localStorage, k, schema)')).toBe(false)
    expect(STORAGE_CONSUMER_JSON_PARSE('const parsed = JSON.parse(searchParam)')).toBe(false)
  })
})
