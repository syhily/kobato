import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchLatestRelease, parseRepo } from '../../../../../src/domains/update/release'
import { ReleaseFeedError } from '../../../../../src/infra/distribution/update-feed'
import { DomainError } from '../../../../../src/infra/http/errors'
import { assertInstance, assertString } from '../../../../utils/assert'

const fetchMock = vi.fn<typeof globalThis.fetch>()

function githubRelease(tagName: string): Response {
  return new Response(
    JSON.stringify({
      tag_name: tagName,
      html_url: `https://github.com/syhily/kobato/releases/tag/${tagName}`,
      name: `Kobato ${tagName}`,
      published_at: '2026-12-01T00:00:00Z',
    }),
    { status: 200 },
  )
}

describe('update/release fetchLatestRelease', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
    delete process.env.KOBATO_UPDATE_FEED
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete process.env.KOBATO_UPDATE_FEED
  })

  it('parses the owner and repository out of a GitHub URL', () => {
    expect(parseRepo('https://github.com/syhily/kobato')).toEqual({ owner: 'syhily', repo: 'kobato' })
    expect(parseRepo('https://gitlab.com/syhily/kobato')).toBeNull()
  })

  it('asks the GitHub latest-release API and derives the asset base URL from the tag', async () => {
    fetchMock.mockResolvedValue(githubRelease('v9.0.0'))

    const release = await fetchLatestRelease()

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(assertString(fetchMock.mock.calls[0]![0])).toBe('https://api.github.com/repos/syhily/kobato/releases/latest')
    expect(release).toEqual({
      tagName: 'v9.0.0',
      htmlUrl: 'https://github.com/syhily/kobato/releases/tag/v9.0.0',
      name: 'Kobato v9.0.0',
      publishedAt: '2026-12-01T00:00:00Z',
      assetsBaseUrl: 'https://github.com/syhily/kobato/releases/download/v9.0.0',
    })
  })

  it('reports a GitHub failure and an unexpected response as descriptors', async () => {
    fetchMock.mockResolvedValue(new Response('rate limited', { status: 403 }))
    await expect(fetchLatestRelease()).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.releaseFetchFailed' },
    })

    fetchMock.mockResolvedValue(new Response(JSON.stringify({ nope: true }), { status: 200 }))
    await expect(fetchLatestRelease()).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.releaseInvalidResponse' },
    })
  })

  it('follows KOBATO_UPDATE_FEED instead of GitHub', async () => {
    process.env.KOBATO_UPDATE_FEED = 'https://mirror.example/feed.json'
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          tagName: 'v9.0.1',
          htmlUrl: 'https://mirror.example/releases/v9.0.1',
          name: 'Kobato 9.0.1',
          publishedAt: '2026-12-02T00:00:00Z',
          assetsBaseUrl: 'https://mirror.example/releases/download/v9.0.1',
        }),
        { status: 200 },
      ),
    )

    const release = await fetchLatestRelease()

    expect(assertString(fetchMock.mock.calls[0]![0])).toBe('https://mirror.example/feed.json')
    expect(release).toMatchObject({
      tagName: 'v9.0.1',
      assetsBaseUrl: 'https://mirror.example/releases/download/v9.0.1',
    })
  })

  it('reports an unusable feed as a descriptor', async () => {
    process.env.KOBATO_UPDATE_FEED = 'https://mirror.example/feed.json'
    fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }))
    const invalid = await fetchLatestRelease().catch((error: unknown) => error)
    expect(assertInstance(invalid, DomainError).descriptor).toMatchObject({ messageKey: 'update.error.feedInvalid' })

    fetchMock.mockResolvedValue(new Response('down', { status: 503 }))
    const unreachable = await fetchLatestRelease().catch((error: unknown) => error)
    expect(assertInstance(unreachable, DomainError).descriptor).toMatchObject({
      messageKey: 'update.error.feedFetchFailed',
    })
    expect(new ReleaseFeedError('http', 'x')).toBeInstanceOf(ReleaseFeedError)
  })
})
