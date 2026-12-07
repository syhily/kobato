import { readRaw, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const CONTROLLERS_DIR = 'packages/server/src/http/controllers'

const HAND_ROLLED_PATCH = /\.\.\.\s*\(\s*\w+(?:\.\w+)*\s*!==\s*undefined\s*&&\s*\{/

describe('merge-patch controller contract', () => {
  it('the detector recognizes the hand-rolled patch spread', () => {
    expect(HAND_ROLLED_PATCH.test('...(name !== undefined && { name })')).toBe(true)
    expect(HAND_ROLLED_PATCH.test('...(input.link !== undefined && { link: input.link })')).toBe(true)
    expect(HAND_ROLLED_PATCH.test('splitMergePatch(input)')).toBe(false)
  })

  it('controllers never hand-roll `...(x !== undefined && { x })` patch spreads', () => {
    const violations = walkFiles(CONTROLLERS_DIR, { extensions: ['.ts'] }).filter((file) =>
      HAND_ROLLED_PATCH.test(readRaw(file)),
    )
    expect(violations).toEqual([])
  })
})
