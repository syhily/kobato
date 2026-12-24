import { describe, expect, it } from 'vitest'

import { idStr } from '../../../../src/floor/utils/id'

describe('utils/id — idStr', () => {
  it('stringifies numeric and string ids', () => {
    expect(idStr(42)).toBe('42')
    expect(idStr('42')).toBe('42')
  })
})
