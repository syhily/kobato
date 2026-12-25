import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const FILTER_FIELD_FILES = [
  'apps/kobato/src/ui/comments/filter-fields.ts',
  'apps/kobato/src/ui/posts/filter-fields.ts',
  'apps/kobato/src/ui/audit/filter-fields.tsx',
  'apps/kobato/src/ui/account/filter-fields.ts',
  'apps/kobato/src/ui/pages/filter-fields.ts',
] as const

describe('T5 filter-fields shared primitives and URL codec surface', () => {
  it('has no local URLSearchParams construction, duplicate TextFilterValue interface, or local parseTextFilter in filter-fields', () => {
    const offenders: string[] = []
    for (const file of FILTER_FIELD_FILES) {
      const source = readFileSync(file, 'utf8')
      if (/new\s+URLSearchParams\s*\(/.test(source)) {
        offenders.push(`${file}: new URLSearchParams`)
      }
      if (/interface\s+TextFilterValue\b/.test(source)) {
        offenders.push(`${file}: interface TextFilterValue`)
      }
      if (/function\s+parseTextFilter\b/.test(source)) {
        offenders.push(`${file}: function parseTextFilter`)
      }
      if (/function\s+deriveStatusFields\b/.test(source)) {
        offenders.push(`${file}: duplicate deriveStatusFields wrapper`)
      }
      if (/from\s+'@\/ui\/(?:comments|posts|pages|account|audit)\/filter-fields'/.test(source)) {
        offenders.push(`${file}: cross-filter-fields import`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('routes all 5 filter-fields through canonical filter-bar primitives', () => {
    const canonicalText = readFileSync('apps/kobato/src/ui/design/components/filter-bar/text-filter.ts', 'utf8')
    expect(canonicalText).toContain('export interface TextFilterValue')
    expect(canonicalText).toContain('export function parseTextFilter(')
    expect(canonicalText).toContain('export function textFilterLabel(')
    expect(readFileSync('apps/kobato/src/ui/comments/filter-fields.ts', 'utf8')).toContain('createFilterUrlCodec')
    expect(readFileSync('apps/kobato/src/ui/posts/filter-fields.ts', 'utf8')).toContain('createFilterUrlCodec')
    expect(readFileSync('apps/kobato/src/ui/account/filter-fields.ts', 'utf8')).toContain('createFilterUrlCodec')
    for (const f of ['apps/kobato/src/ui/posts/filter-fields.ts', 'apps/kobato/src/ui/pages/filter-fields.ts']) {
      expect(readFileSync(f, 'utf8')).toContain('@/ui/design/components/filter-bar/status-fields')
    }
  })

  it('positive probes: regexes flag duplicate definitions, URLSearchParams and cross-imports', () => {
    expect(/new\s+URLSearchParams\s*\(/.test('const p = new URLSearchParams(search)')).toBe(true)
    expect(/interface\s+TextFilterValue\b/.test('export interface TextFilterValue { op: string }')).toBe(true)
    expect(/function\s+parseTextFilter\b/.test('function parseTextFilter(v: string) {}')).toBe(true)
    expect(
      /from\s+'@\/ui\/(?:comments|posts|pages|account|audit)\/filter-fields'/.test(
        "import { x } from '@/ui/comments/filter-fields'",
      ),
    ).toBe(true)
    expect(
      /new\s+URLSearchParams\s*\(/.test(
        "import { createFilterUrlCodec } from '@/ui/design/components/filter-bar/url-codec'",
      ),
    ).toBe(false)
  })
})
