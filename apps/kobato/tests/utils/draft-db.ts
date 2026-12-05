import { act } from '@testing-library/react'
import 'fake-indexeddb/auto'
import { vi } from 'vitest'

import {
  __clearAllDraftsForTests,
  __resetDbForTests,
  setDraft,
  type DraftRecord,
} from '@/ui/editor-shell/drafts/draft-store'

export async function resetDraftDb(): Promise<void> {
  await __clearAllDraftsForTests()
  __resetDbForTests()
}

async function pumpFakeTimers(ticks: number): Promise<void> {
  await act(async () => {
    for (let i = 0; i < ticks; i++) {
      await vi.advanceTimersByTimeAsync(1)
    }
  })
}

export async function seedDraft(record: DraftRecord): Promise<void> {
  const seeded = setDraft(record.key, record)
  await pumpFakeTimers(10)
  await seeded
}

export async function flushDraftStorage(): Promise<void> {
  await pumpFakeTimers(5)
}
