import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { countEntryFiles } from '@kobato/server/infra/cache/file-store'
import { clear } from '@kobato/server/infra/cache/registry'
import { clearCapturedLogs, capturedLogs } from '@kobato/server/infra/logger'
import { warmContentCaches } from '@kobato/server/render/warmup/content-cache'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const BUNDLE: BlogSettingsBundle = structuredClone(TEST_BLOG_SETTINGS_BUNDLE)
BUNDLE.sidebar!.sidebar.dailyQuote.source = 'local'

beforeEach(() => {
  clearCapturedLogs()
  clear('og')
  clear('calendar')
})

afterEach(() => {
  clear('og')
  clear('calendar')
})

function captured(msg: string) {
  return capturedLogs().filter((entry) => entry.msg === msg)
}

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const og = { slug: 'hello', title: 'Hello', summary: 'World', cover: PNG_1X1 }

describe('render/warmup/content-cache — cache warming behavior', () => {
  it('warms the OG bucket with the request-path render inputs', async () => {
    warmContentCaches(og, BUNDLE)

    await vi.waitFor(
      async () => {
        expect(await countEntryFiles('og')).toBeGreaterThan(0)
      },
      { timeout: 15_000 },
    )
    expect(captured('OG render warmup failed')).toHaveLength(0)
  })

  it('warms today’s calendar in both themes', async () => {
    warmContentCaches(og, BUNDLE)

    await vi.waitFor(
      async () => {
        expect(await countEntryFiles('calendar')).toBeGreaterThanOrEqual(2)
      },
      { timeout: 15_000 },
    )
    expect(captured('calendar render warmup failed')).toHaveLength(0)
  })

  it('swallows a failed OG render — the warm never rejects and logs a warning', async () => {
    expect(() =>
      warmContentCaches({ slug: 'hello', title: 'Hello', summary: 'World', cover: 'ftp://example.com/x.png' }, BUNDLE),
    ).not.toThrow()

    await vi.waitFor(
      () => {
        expect(captured('OG render warmup failed')).toHaveLength(1)
      },
      { timeout: 10_000 },
    )
    const warn = captured('OG render warmup failed')[0]
    expect(warn.ctx).toMatchObject({ slug: 'hello' })
    expect(warn.level).toBe('warn')
    expect(captured('Unhandled promise rejection')).toHaveLength(0)
  })
})
