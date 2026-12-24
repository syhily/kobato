import type { MusicProvider } from '@kobato/server/domains/music/providers/types'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { setMusicProvider } from '@kobato/server/domains/music/providers/registry'
import { setDnsLookupOverride } from '@kobato/server/infra/safe-fetch'
import { requestResource } from '@kobato/server/tests/utils/resource-http'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const search = vi.fn<MusicProvider['search']>()
const getTrack = vi.fn<MusicProvider['getTrack']>()
const getLyric = vi.fn<MusicProvider['getLyric']>()
const resolveCoverUrl = vi.fn<MusicProvider['resolveCoverUrl']>()
const resolveAudioUrl = vi.fn<MusicProvider['resolveAudioUrl']>()

setMusicProvider('netease', { source: 'netease', search, getTrack, getLyric, resolveCoverUrl, resolveAudioUrl })

const ROUTES = [
  { route: 'cover', path: '/admin/music/proxy/cover', contentType: 'image/jpeg' },
  { route: 'audio', path: '/admin/music/proxy/audio', contentType: 'audio/mpeg' },
] as const

beforeAll(() => {
  setDnsLookupOverride(async () => [{ address: '203.0.113.10', family: 4 }])
})

afterAll(() => {
  setDnsLookupOverride(null)
  setMusicProvider('netease', null)
})

async function proxy(
  path: string,
  query = 'source=netease&sourceId=123',
  viewer: 'author' | 'anonymous' | 'visitor' = 'author',
) {
  return requestResource(`${path}?${query}`, { viewer })
}

describe.each(ROUTES)('plain HTTP music proxy $route', ({ route, path, contentType }) => {
  beforeEach(() => {
    vi.unstubAllGlobals()
    getTrack.mockClear()
    resolveCoverUrl.mockClear()
    resolveAudioUrl.mockClear()
    getTrack.mockResolvedValue({
      source: 'netease',
      sourceId: '123',
      name: 'Song',
      artist: ['Artist'],
      album: 'Album',
      picId: 'pic123',
      urlId: 'url123',
      lyricId: 'lyric123',
    } as Awaited<ReturnType<MusicProvider['getTrack']>>)
  })

  it('resolves the URL for a single track on request', async () => {
    const resolveUrl = route === 'cover' ? resolveCoverUrl : resolveAudioUrl
    resolveUrl.mockResolvedValueOnce(unsafeCast<never>(`https://up.example.com/${route}`))
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': contentType }),
        body: new ReadableStream(),
      })),
    )
    const res = await proxy(path)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe(contentType)
    expect(res.headers.get('cache-control')).toBe('private, max-age=300')
    expect(getTrack).toHaveBeenCalledWith('123')
    expect(resolveUrl).toHaveBeenCalledTimes(1)
  })

  it('rejects an upstream URL pointing at an internal address without fetching it', async () => {
    const resolveUrl = route === 'cover' ? resolveCoverUrl : resolveAudioUrl
    resolveUrl.mockResolvedValueOnce(unsafeCast<never>('http://169.254.169.254/latest/meta-data'))
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const res = await proxy(path)
    expect(res.status).toBe(502)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('serves an unexpected upstream content type as an opaque download', async () => {
    const resolveUrl = route === 'cover' ? resolveCoverUrl : resolveAudioUrl
    resolveUrl.mockResolvedValueOnce(unsafeCast<never>(`https://up.example.com/${route}`))
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
        body: new ReadableStream(),
      })),
    )
    const res = await proxy(path)
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
    expect(res.headers.get('content-disposition')).toBe('attachment')
  })

  it('rejects an unknown source parameter with 400 and does not call the provider', async () => {
    const res = await proxy(path, 'source=spotify&sourceId=123')
    expect(res.status).toBe(400)
    expect(getTrack).not.toHaveBeenCalled()
  })

  it('rejects anonymous callers with 401', async () => {
    const res = await proxy(path, 'source=netease&sourceId=123', 'anonymous')
    expect(res.status).toBe(401)
    expect(getTrack).not.toHaveBeenCalled()
  })

  it('rejects under-privileged callers with 403', async () => {
    const res = await requestResource(`${path}?source=netease&sourceId=123`, { viewer: 'visitor' })
    expect(res.status).toBe(403)
    expect(getTrack).not.toHaveBeenCalled()
  })
})
