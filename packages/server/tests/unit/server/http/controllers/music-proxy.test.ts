import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { call } from '@orpc/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MusicProvider } from '../../../../../src/domains/music/providers/types'
import type { HandlerContext } from '../../../../../src/http/request-context'

import { __setProviderForTests } from '../../../../../src/domains/music/providers/registry'
import { __setDnsLookupForTests } from '../../../../../src/infra/safe-fetch'
import { makeAuthedCtx, makePublicCtx } from '../../../../utils/mock-ctx'

const search = vi.fn<MusicProvider['search']>()
const getTrack = vi.fn<MusicProvider['getTrack']>()
const getLyric = vi.fn<MusicProvider['getLyric']>()
const resolveCoverUrl = vi.fn<MusicProvider['resolveCoverUrl']>()
const resolveAudioUrl = vi.fn<MusicProvider['resolveAudioUrl']>()

__setProviderForTests('netease', { source: 'netease', search, getTrack, getLyric, resolveCoverUrl, resolveAudioUrl })

const ROUTES = [
  { route: 'proxyCover', contentType: 'image/jpeg' },
  { route: 'proxyAudio', contentType: 'audio/mpeg' },
] as const

beforeAll(() => {
  __setDnsLookupForTests(async () => [{ address: '203.0.113.10', family: 4 }])
})

afterAll(() => {
  __setDnsLookupForTests(null)
  __setProviderForTests('netease', null)
})

async function proxy(route: 'proxyCover' | 'proxyAudio', context: HandlerContext = makeAuthedCtx()) {
  const { adminMusicRouter } = await import('../../../../../src/http/controllers/admin/music.controller')
  const body = await call(adminMusicRouter[route], { source: 'netease', sourceId: '123' }, { context })
  return new Response(body, { headers: context.responseHeaders })
}

describe.each(ROUTES)('admin.music.$route', ({ route, contentType }) => {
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
    const resolveUrl = route === 'proxyCover' ? resolveCoverUrl : resolveAudioUrl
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
    const res = await proxy(route)
    expect(res.status).toBe(200)
    expect(getTrack).toHaveBeenCalledWith('123')
    expect(resolveUrl).toHaveBeenCalledTimes(1)
  })

  it('rejects an upstream URL pointing at an internal address without fetching it', async () => {
    const resolveUrl = route === 'proxyCover' ? resolveCoverUrl : resolveAudioUrl
    resolveUrl.mockResolvedValueOnce(unsafeCast<never>('http://169.254.169.254/latest/meta-data'))
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    await expect(proxy(route)).rejects.toMatchObject({ code: 'BAD_GATEWAY' })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('serves an unexpected upstream content type as an opaque download', async () => {
    const resolveUrl = route === 'proxyCover' ? resolveCoverUrl : resolveAudioUrl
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
    const res = await proxy(route)
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
    expect(res.headers.get('content-disposition')).toBe('attachment')
  })

  it('rejects an unknown source parameter with 400', async () => {
    const { adminMusicRouter } = await import('../../../../../src/http/controllers/admin/music.controller')
    await expect(
      call(
        adminMusicRouter[route],
        { source: unsafeCast<never>('spotify'), sourceId: '123' },
        { context: makeAuthedCtx() },
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    expect(getTrack).not.toHaveBeenCalled()
  })

  it('rejects anonymous callers with 401', async () => {
    await expect(proxy(route, makePublicCtx())).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    expect(getTrack).not.toHaveBeenCalled()
  })

  it('rejects under-privileged callers with 403', async () => {
    await expect(proxy(route, makeAuthedCtx({ role: 'visitor' }))).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(getTrack).not.toHaveBeenCalled()
  })
})
