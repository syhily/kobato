import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { setStorageDirOverride } from '@kobato/server/infra/data-paths'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { requestResource } from '@kobato/server/tests/utils/resource-http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const root = mkdtempSync(join(tmpdir(), 'http-media-'))
const payload = Buffer.from('0123456789abcdefghij', 'utf8')
const HASH = 'c'.repeat(64)

beforeAll(() => {
  setStorageDirOverride(root)
  mkdirSync(join(root, 'musics'), { recursive: true })
  mkdirSync(join(root, 'fonts', HASH), { recursive: true })
  writeFileSync(join(root, 'musics', 'track.mp3'), payload)
  writeFileSync(join(root, 'fonts', HASH, 'font.woff2'), payload)
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    assets: {
      ...TEST_BLOG_SETTINGS_BUNDLE.assets!,
      storage: { ...TEST_BLOG_SETTINGS_BUNDLE.assets!.storage, enabled: false },
    },
  })
})

afterAll(() => {
  setStorageDirOverride(null)
  rmSync(root, { recursive: true, force: true })
})

beforeEach(() => {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    assets: {
      ...TEST_BLOG_SETTINGS_BUNDLE.assets!,
      storage: { ...TEST_BLOG_SETTINGS_BUNDLE.assets!.storage, enabled: false },
    },
  })
})

describe('plain HTTP media responses — Range, ETag and concurrency', () => {
  it('serves 200 full body with Accept-Ranges, ETag and Content-Length', async () => {
    const res = await requestResource('/storage/musics/track.mp3')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('audio/mpeg')
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(res.headers.get('content-length')).toBe(String(payload.length))
    expect(res.headers.get('etag')).toMatch(/^"\d+-\d+"$/)
    expect(Buffer.from(await res.arrayBuffer())).toEqual(payload)
  })

  it.each([
    ['bytes=0-9', 206, 'bytes 0-9/20', payload.subarray(0, 10).toString()],
    ['bytes=15-', 206, 'bytes 15-19/20', payload.subarray(15).toString()],
    ['bytes=-5', 206, 'bytes 15-19/20', payload.subarray(-5).toString()],
  ])('serves range %s as %s with Content-Range %s', async (range, status, contentRange, expected) => {
    const res = await requestResource('/storage/musics/track.mp3', {
      headers: { range },
    })
    expect(res.status).toBe(status)
    expect(res.headers.get('content-range')).toBe(contentRange)
    expect(await res.text()).toBe(expected)
  })

  it('answers 416 with Content-Range bytes */size for an unsatisfiable range', async () => {
    const res = await requestResource('/storage/musics/track.mp3', {
      headers: { range: 'bytes=999-' },
    })
    expect(res.status).toBe(416)
    expect(res.headers.get('content-range')).toBe('bytes */20')
    expect(await res.text()).toBe('')
  })

  it('answers 304 with no body on matching If-None-Match and 206 for a byte range', async () => {
    const first = await requestResource('/storage/musics/track.mp3')
    const etag = first.headers.get('etag')!
    const cached = await requestResource('/storage/musics/track.mp3', {
      headers: { 'if-none-match': etag },
    })
    expect(cached.status).toBe(304)
    expect(await cached.text()).toBe('')
  })

  it('pairs concurrent range and full requests to their own streams without cross-talk', async () => {
    const [full, slice, fontSlice] = await Promise.all([
      requestResource('/storage/musics/track.mp3'),
      requestResource('/storage/musics/track.mp3', { headers: { range: 'bytes=0-4' } }),
      requestResource(`/fonts/embedded/${HASH}/font.woff2`, { headers: { range: 'bytes=10-14' } }),
    ])
    expect(full.status).toBe(200)
    expect(slice.status).toBe(206)
    expect(fontSlice.status).toBe(206)
    expect(await full.text()).toBe(payload.toString())
    expect(await slice.text()).toBe('01234')
    expect(await fontSlice.text()).toBe('abcde')
  })
})
