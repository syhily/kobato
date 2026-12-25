import { walkFiles } from '@tests/arch/repo-files'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const RETIRED_ARRAY_SHELLS = [
  'asAdminWebmentionsWire',
  'asAdminWebmentionOutboxListWire',
  'asPublicWebmentionsWire',
] as const

describe('T7 Row-to-DTO projection and array shell surface', () => {
  it('keeps retired webmention array shells removed from source and tests', () => {
    const files = [
      ...walkFiles('packages/server/src', { extensions: ['.ts'], missing: 'skip' }),
      ...walkFiles('packages/server/tests', { extensions: ['.ts'], missing: 'skip' }),
    ]
    const offenders: string[] = []
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      for (const name of RETIRED_ARRAY_SHELLS) {
        if (new RegExp(`\\b${name}\\b`).test(source)) {
          offenders.push(`${file}: ${name}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('defines no trivial exported single-line .map(fn) wrapper shells across server domains', () => {
    const shellPattern =
      /export function (\w+)\s*\(\s*(\w+)\s*:\s*[\w<>[\]| ]+\s*\)\s*(?::\s*[\w<>[\]| ]+)?\s*\{\s*return\s+\w+\.map\(\s*\w+\s*\)\s*\}/g
    const offenders: string[] = []
    for (const file of walkFiles('packages/server/src/domains', { extensions: ['.ts'], missing: 'skip' })) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(shellPattern)) {
        offenders.push(`${file}: ${match[1]}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('keeps row->dto mappers returning contract-derived types without local 1:1 DTO interfaces', () => {
    const projection = readFileSync('packages/server/src/domains/engagement/webmentions/projection.ts', 'utf8')
    expect(projection).toContain('baseWebmentionFields')
    expect(projection).not.toContain('interface AdminWebmention')
    const friends = readFileSync('packages/server/src/domains/friends/service.ts', 'utf8')
    expect(friends).toContain("export type PublicFriend = Omit<Friend, 'posterThumbhash'>")
    const canvas = readFileSync('packages/server/src/domains/media/fonts/canvas-upload.ts', 'utf8')
    expect(canvas).toContain('AdminCanvasFontUploadOutput &')
  })

  it('positive probes: shell detector catches array wrappers and ignores multi-step functions', () => {
    const re =
      /export function (\w+)\s*\(\s*(\w+)\s*:\s*[\w<>[\]| ]+\s*\)\s*(?::\s*[\w<>[\]| ]+)?\s*\{\s*return\s+\w+\.map\(\s*\w+\s*\)\s*\}/g
    expect(
      [...`export function asFooWire(rows: FooRow[]): FooWire[] {\n  return rows.map(asFooWireDto)\n}`.matchAll(re)]
        .length,
    ).toBe(1)
    expect(
      [...`export function rows(rows: FooRow[]) { const out = rows.map(mapOne); return out }`.matchAll(re)].length,
    ).toBe(0)
  })
})
