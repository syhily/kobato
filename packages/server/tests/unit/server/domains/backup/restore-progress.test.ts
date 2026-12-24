import type { Database } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  resetRestoreMachine,
  startRestoreJob,
  tryBeginRestore,
  wireRestoreMachine,
} from '../../../../../src/domains/backup/restore-machine'
import {
  beginStagingProgress,
  endStagingProgress,
  peekRestoreProgress,
  reportStagingProgress,
  resetStagingProgress,
} from '../../../../../src/domains/backup/restore-progress'

function wireIdleMachine() {
  wireRestoreMachine({
    drain: vi.fn(async () => undefined),
    prepareForSwap: vi.fn(async () => undefined),
    reopenAfterSwap: vi.fn(async () => unsafeCast<Database>({})),
    complete: vi.fn(async () => undefined),
  })
}

describe('restore progress projection', () => {
  beforeEach(() => {
    resetStagingProgress()
    resetRestoreMachine()
  })

  it('reports the idle shape when nothing is staging and the machine is idle', () => {
    expect(peekRestoreProgress()).toEqual({ stage: 'idle', percent: null })
  })

  it('prefers staging progress over the machine phase', () => {
    wireIdleMachine()
    expect(tryBeginRestore()).toBe(true)

    expect(beginStagingProgress()).toBe(true)
    reportStagingProgress('decrypting', 50, 200)
    expect(peekRestoreProgress()).toEqual({ stage: 'decrypting', percent: 25 })
  })

  it('caps percent at 99 and reports null when the total is unknown', () => {
    expect(beginStagingProgress()).toBe(true)

    reportStagingProgress('decrypting', 999, 100)
    expect(peekRestoreProgress()).toEqual({ stage: 'decrypting', percent: 99 })

    reportStagingProgress('extracting', 123, null)
    expect(peekRestoreProgress()).toEqual({ stage: 'extracting', percent: null })
  })

  it("passes the machine's terminal error through", async () => {
    const complete = vi.fn(async () => undefined)
    wireRestoreMachine({
      drain: vi.fn(async () => undefined),
      prepareForSwap: vi.fn(async () => undefined),
      reopenAfterSwap: vi.fn(async () => unsafeCast<Database>({})),
      complete,
    })
    expect(tryBeginRestore()).toBe(true)
    startRestoreJob(async () => {
      throw new Error('swap blew up')
    })

    await vi.waitFor(() => expect(peekRestoreProgress().stage).toBe('failed'))
    expect(peekRestoreProgress()).toEqual({ stage: 'failed', percent: null, error: 'swap blew up' })
  })

  it('owns a single staging slot: a second begin returns false until the first ends', () => {
    expect(beginStagingProgress()).toBe(true)
    expect(beginStagingProgress()).toBe(false)

    endStagingProgress()
    expect(beginStagingProgress()).toBe(true)
  })

  it('ignores reports when no staging slot is claimed', () => {
    reportStagingProgress('decrypting', 10, 100)
    expect(peekRestoreProgress()).toEqual({ stage: 'idle', percent: null })
  })
})
