import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const PAGED_OUTPUT_CONTRACTS = [
  'packages/api/src/contracts/admin/comments.ts',
  'packages/api/src/contracts/admin/webmentions.ts',
  'packages/api/src/contracts/admin/images.ts',
  'packages/api/src/contracts/admin/pages.ts',
  'packages/api/src/contracts/admin/jobs.ts',
  'packages/api/src/contracts/admin/music.ts',
  'packages/api/src/contracts/admin/posts.ts',
  'packages/api/src/contracts/admin/users.ts',
  'packages/api/src/contracts/admin/audit.ts',
  'packages/api/src/contracts/admin/friends.ts',
  'packages/api/src/contracts/admin/tags.ts',
  'packages/api/src/contracts/account/comments.ts',
] as const

describe('paged list output contract shape and hasMore derivation single source (iteration #12)', () => {
  it('shares pagedListTotalShape across paged output schemas instead of repeating total + hasMore fields', () => {
    const primitives = readFileSync('packages/api/src/contracts/primitives.ts', 'utf8')
    expect(primitives).toContain(
      'export const pagedListTotalShape = { total: z.int().nonnegative(), hasMore: z.boolean() }',
    )
    for (const file of PAGED_OUTPUT_CONTRACTS) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).toContain('...pagedListTotalShape')
      if (!file.endsWith('/music.ts')) {
        expect(source, file).not.toContain('hasMore: z.boolean()')
      }
    }
  })

  it('centralizes hasMore derivation in hasMoreAfterOffset with no inline `< total` formulas in server src', () => {
    const listing = readFileSync('packages/api/src/floor/catalog/listing.ts', 'utf8')
    expect(listing).toContain('export function hasMoreAfterOffset(')
    const domains = readFileSync('packages/server/src/domains/engagement/comments/admin-query.ts', 'utf8')
    expect(domains).not.toMatch(/hasMore:\s*[^\n]*< total/)
    const webmentions = readFileSync('packages/server/src/domains/engagement/webmentions/service.ts', 'utf8')
    expect(webmentions).not.toMatch(/hasMore:\s*[^\n]*< total/)
  })

  it('positive probes: formula and schema detectors catch inline repetitions and ignore shared references', () => {
    expect(/hasMore:\s*[^\n]*< total/.test('hasMore: offset + rows.length < total')).toBe(true)
    expect(/hasMore:\s*[^\n]*< total/.test('hasMore: hasMoreAfterOffset(offset, rows.length, total)')).toBe(false)
    expect('  ...pagedListTotalShape,'.includes('...pagedListTotalShape')).toBe(true)
  })
})
