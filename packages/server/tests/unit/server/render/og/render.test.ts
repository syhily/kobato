import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { setDnsLookupOverride } from '@kobato/server/infra/safe-fetch'
import { requireBlogSettingsBundle } from '@kobato/server/infra/settings-holder'
import { drawOpenGraph } from '@kobato/server/render/og/render'
import { Buffer } from 'node:buffer'
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

const dnsSeam = async () => [{ address: '203.0.113.10', family: 4 }]
setDnsLookupOverride(dnsSeam)

async function makeCoverBuffer(): Promise<Buffer> {
  return sharp({
    create: {
      width: 200,
      height: 200,
      channels: 3,
      background: { r: 32, g: 64, b: 128 },
    },
  })
    .png()
    .toBuffer()
}

describe('services/images/og — drawOpenGraph', () => {
  it('returns a valid PNG buffer for a typical post', { timeout: 30_000 }, async () => {
    const cover = await makeCoverBuffer()
    const output = await drawOpenGraph(
      {
        title: '测试文章',
        summary: 'summary text',
        cover: `data:image/png;base64,${cover.toString('base64')}`,
      },
      requireBlogSettingsBundle(),
    )

    expect(Buffer.isBuffer(output)).toBe(true)
    expect(output[0]).toBe(0x89)
    expect(String.fromCharCode(output[1], output[2], output[3])).toBe('PNG')
  })

  it('encoded PNG decodes to the configured OG dimensions', { timeout: 30_000 }, async () => {
    const cover = await makeCoverBuffer()
    const output = await drawOpenGraph(
      {
        title: 'T',
        summary: 'S',
        cover: `data:image/png;base64,${cover.toString('base64')}`,
      },
      requireBlogSettingsBundle(),
    )
    const meta = await sharp(output).metadata()
    expect(meta.width).toBeGreaterThan(0)
    expect(meta.height).toBeGreaterThan(0)
    expect(meta.width / meta.height).toBeCloseTo(1.9, 0)
  })

  it(
    'fetches a remote cover through the guarded fetch, never loadImage’s own HTTP path',
    { timeout: 30_000 },
    async () => {
      const cover = await makeCoverBuffer()
      const fetchMock = vi.fn(
        async (_input: RequestInfo | URL) =>
          new Response(new Uint8Array(cover), { status: 200, headers: { 'content-type': 'image/png' } }),
      )
      vi.stubGlobal('fetch', fetchMock)
      try {
        const output = await drawOpenGraph(
          {
            title: 'remote cover',
            summary: 'summary',
            cover: 'https://cdn.example.com/cover.png',
          },
          requireBlogSettingsBundle(),
        )
        expect(Buffer.isBuffer(output)).toBe(true)
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(fetchMock.mock.calls[0]?.[0]).toBe('https://cdn.example.com/cover.png')
      } finally {
        vi.unstubAllGlobals()
      }
    },
  )

  it('refuses a cover that is neither a site-owned path nor http(s)', { timeout: 30_000 }, async () => {
    await expect(
      drawOpenGraph({ title: 't', summary: 's', cover: 'file:///etc/passwd' }, requireBlogSettingsBundle()),
    ).rejects.toThrow(/OG cover is not/)
  })

  it('renders from the pinned settings snapshot (title + SEO dimensions)', { timeout: 30_000 }, async () => {
    const cover = await makeCoverBuffer()
    const coverRef = `data:image/png;base64,${cover.toString('base64')}`
    const bundled = (title: string, width: number, height: number): BlogSettingsBundle => ({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, title },
      seo: { ...TEST_BLOG_SETTINGS_BUNDLE.seo!, og: { width, height } },
    })

    const alpha = await drawOpenGraph(
      { title: 'Card', summary: 'summary', cover: coverRef },
      bundled('Alpha Site', 1200, 630),
    )
    const zulu = await drawOpenGraph(
      { title: 'Card', summary: 'summary', cover: coverRef },
      bundled('Zulu Site', 1200, 630),
    )

    expect(alpha.equals(zulu)).toBe(false)

    const square = await drawOpenGraph(
      { title: 'Card', summary: 'summary', cover: coverRef },
      bundled('Alpha Site', 1200, 1200),
    )
    const meta = await sharp(square).metadata()
    expect(meta.width).toBe(1200)
    expect(meta.height).toBe(1200)
  })

  it('trims summaries longer than 80 chars without crashing', { timeout: 30_000 }, async () => {
    const cover = await makeCoverBuffer()
    const longSummary = 'a'.repeat(500)
    const output = await drawOpenGraph(
      {
        title: 'long',
        summary: longSummary,
        cover: `data:image/png;base64,${cover.toString('base64')}`,
      },
      requireBlogSettingsBundle(),
    )
    expect(output.byteLength).toBeGreaterThan(0)
  })
})
