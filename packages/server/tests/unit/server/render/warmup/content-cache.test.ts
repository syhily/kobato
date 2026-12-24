import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { warmContentRenderCaches } from '../../../../../src/domains/content/render-warmup'
import { countEntryFiles } from '../../../../../src/infra/cache/file-store'
import { clear } from '../../../../../src/infra/cache/registry'
import { __clearLogCaptureForTests, __logCaptureForTests } from '../../../../../src/infra/logger'
import '../../../../../src/render/warmup/content-cache'
import { resetBlogSettingsForTests, setBlogSettingsBundleForTests } from '../../../../utils/blog-settings'

const BUNDLE: BlogSettingsBundle = structuredClone(TEST_BLOG_SETTINGS_BUNDLE)
BUNDLE.sidebar!.sidebar.dailyQuote.source = 'local'

afterAll(() => {
  resetBlogSettingsForTests()
})

beforeEach(() => {
  setBlogSettingsBundleForTests(BUNDLE)
  __clearLogCaptureForTests()
  clear('og')
  clear('calendar')
})

function captured(msg: string) {
  return __logCaptureForTests().filter((entry) => entry.msg === msg)
}

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const og = { slug: 'hello', title: 'Hello', summary: 'World', cover: PNG_1X1 }

describe('render/warmup/content-cache (through the domain seam)', () => {
  it('warms the OG bucket with the request-path render inputs', async () => {
    warmContentRenderCaches(og)

    await vi.waitFor(async () => {
      expect(await countEntryFiles('og')).toBeGreaterThan(0)
    })
    expect(captured('OG render warmup failed')).toHaveLength(0)
  })

  it('warms today’s calendar in both themes', async () => {
    warmContentRenderCaches(og)

    await vi.waitFor(async () => {
      expect(await countEntryFiles('calendar')).toBeGreaterThanOrEqual(2)
    })
    expect(captured('calendar render warmup failed')).toHaveLength(0)
  })

  it('swallows a failed OG render — the warm never reaches its trigger', async () => {
    expect(() =>
      warmContentRenderCaches({ slug: 'hello', title: 'Hello', summary: 'World', cover: 'ftp://example.com/x.png' }),
    ).not.toThrow()

    await vi.waitFor(() => {
      expect(captured('OG render warmup failed')).toHaveLength(1)
    })
    const warn = captured('OG render warmup failed')[0]
    expect(warn.ctx).toMatchObject({ slug: 'hello' })
    expect(warn.level).toBe('warn')
    expect(captured('Unhandled promise rejection')).toHaveLength(0)
  })
})
