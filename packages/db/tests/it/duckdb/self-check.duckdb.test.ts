import { describe, expect, it } from 'vitest'

import { runDuckDbSelfCheck } from '../../../src/duckdb/self-check'

describe('runDuckDbSelfCheck', () => {
  it('runs the native engine aggregate probe and closes the instance', async () => {
    await expect(runDuckDbSelfCheck()).resolves.toBeUndefined()
  })
})
