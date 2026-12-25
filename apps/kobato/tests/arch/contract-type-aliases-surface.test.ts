import { readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const REMOVED_ZERO_REF_ALIASES: Record<string, readonly string[]> = {
  'packages/api/src/contracts/primitives.ts': [
    'UploadIdInput',
    'UploadStatusOutput',
    'BinaryOutput',
    'OkOutput',
    'SuccessOutput',
  ],
  'packages/api/src/contracts/admin/comments.ts': [
    'AdminCommentIdInput',
    'AdminCommentEditInput',
    'AdminCommentApproveDeletionInput',
  ],
  'packages/api/src/contracts/admin/uploads.ts': ['AdminUploadKind'],
  'packages/api/src/contracts/admin/fonts.ts': ['ListFontsOutput', 'SetFontSlotInput'],
}

function typeAliasDeclared(source: string, name: string): boolean {
  const re = new RegExp(`^export type ${name}\\s*=`, 'm')
  return re.test(source)
}

describe('contract dead type aliases stay removed (iteration #10)', () => {
  it('does not reintroduce zero-reference export type aliases into contract files', () => {
    for (const [file, names] of Object.entries(REMOVED_ZERO_REF_ALIASES)) {
      expect(existsSync(file), file).toBe(true)
      const source = readFileSync(file, 'utf8')
      for (const name of names) {
        if (name === 'AdminUploadKind') {
          expect(source.includes(name), `${file}: ${name}`).toBe(false)
          continue
        }
        expect(typeAliasDeclared(source, name), `${file}: ${name}`).toBe(false)
      }
    }
  })

  it('contract schemas referenced by rpc routers remain intact (spot-check exports exist)', () => {
    const primitives = readFileSync('packages/api/src/contracts/primitives.ts', 'utf8')
    expect(primitives).toContain('export const idString =')
    expect(primitives).toContain('export const errorMessageDescriptorSchema')
  })

  it('positive probes: type alias detector matches export type only', () => {
    expect(typeAliasDeclared('export type Foo = string', 'Foo')).toBe(true)
    expect(typeAliasDeclared('export interface Foo {}', 'Foo')).toBe(false)
    expect(typeAliasDeclared('type Foo = string', 'Foo')).toBe(false)
  })
})
