import { describe, expect, it } from 'vitest'

import { resolveGfmPipeTableLines } from '../../../src/nodes/table/table-facts'

describe('table facts: resolveGfmPipeTableLines', function () {
  it('returns no lines for a table without rows', function () {
    const lines = resolveGfmPipeTableLines([], () => '')
    expect(lines).toEqual([])
    expect(lines).not.toContain(undefined)
  })
})
