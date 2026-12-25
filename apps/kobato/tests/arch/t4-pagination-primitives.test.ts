import { walkFiles } from '@tests/arch/repo-files'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SHARED_CONTRACTS = [
  'packages/api/src/contracts/admin/tags.ts',
  'packages/api/src/contracts/admin/music.ts',
  'packages/api/src/contracts/admin/images.ts',
  'packages/api/src/contracts/admin/comments.ts',
  'packages/api/src/contracts/admin/posts.ts',
  'packages/api/src/contracts/admin/pages.ts',
  'packages/api/src/contracts/admin/friends.ts',
  'packages/api/src/contracts/account/comments.ts',
] as const

const CLAMP_FN_DEF = /(?:function\s+clamp(?:Limit|Offset)|(?:const|let)\s+clamp(?:Limit|Offset)\s*=)/

describe('T4 pagination contract primitives and domain clamp removal', () => {
  it('defines no local clampLimit/clampOffset helpers or calls in domain source files', () => {
    const domainFiles = walkFiles('packages/server/src/domains', {
      extensions: ['.ts', '.tsx'],
      missing: 'skip',
    })
    expect(domainFiles.length).toBeGreaterThan(50)
    const offenders: string[] = []
    for (const file of domainFiles) {
      const source = readFileSync(file, 'utf8')
      if (CLAMP_FN_DEF.test(source) || /\bclamp(?:Limit|Offset)\s*\(/.test(source)) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
    expect('packages/server/src/domains/music/query.ts'.includes('listing')).toBe(false)
  })

  it('keeps clampOffset removed from floor listing helpers once no public consumer remains', () => {
    const listing = readFileSync('packages/api/src/floor/catalog/listing.ts', 'utf8')
    expect(listing.includes('clampOffset')).toBe(false)
    expect(listing.includes('clampLimit')).toBe(false)
  })

  it('references shared pagination constants from contracts/primitives.ts instead of hand-written limit/offset schemas', () => {
    for (const file of SHARED_CONTRACTS) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).toContain('@kobato/api/contracts/primitives')
      expect(source, file).not.toMatch(/\b(offset|limit):\s*z\.(?:coerce\.)?number\(\)/)
    }
  })

  it('declares all shared pagination schemas at module top level without parameterised schema factories', () => {
    const primitives = readFileSync('packages/api/src/contracts/primitives.ts', 'utf8')
    const names = [
      'offsetInputSchema',
      'limitInputSchema',
      'imageLimitInputSchema',
      'searchLimitInputSchema',
      'autocompleteLimitInputSchema',
      'requiredOffsetInputSchema',
      'requiredLimitInputSchema',
      'defaultOffsetInputSchema',
      'defaultLimitInputSchema',
      'optionalSortOrderSchema',
      'defaultSortOrderSchema',
    ]
    for (const name of names) {
      expect(primitives).toContain(`export const ${name} = z.`)
    }
    // images cap 200 must be explicit, generic cap 100 must be explicit
    expect(primitives).toContain('imageLimitInputSchema = z.coerce.number().int().min(1).max(200).optional()')
    expect(primitives).toContain('limitInputSchema = z.coerce.number().int().min(1).max(100).optional()')
  })

  it('positive probes: clamp detector catches both function declarations and const aliases, and field detector catches raw limit', () => {
    expect(CLAMP_FN_DEF.test('function clampLimit(value: number) { return value }')).toBe(true)
    expect(CLAMP_FN_DEF.test('const clampOffset = (value: number) => value')).toBe(true)
    expect(/\bclamp(?:Limit|Offset)\s*\(/.test('const x = clampLimit(input.limit)')).toBe(true)
    expect(/\b(offset|limit):\s*z\.(?:coerce\.)?number\(\)/.test('limit: z.coerce.number().optional()')).toBe(true)
    expect(/\b(offset|limit):\s*z\.(?:coerce\.)?number\(\)/.test('limit: limitInputSchema')).toBe(false)
  })
})
