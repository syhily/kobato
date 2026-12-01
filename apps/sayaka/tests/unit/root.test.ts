import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { RouterContextProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { SayakaRequestContext } from '@/server/request-context'

import { loader } from '@/root'
import { createSayakaRequestContext, sayakaRequestContext } from '@/server/request-context'
import { getWarmupManifest } from '@/server/warmup-manifest'

vi.mock('virtual:kobato-route-warmup', () => ({ default: '', CHUNKS_SENTINEL: '__ROUTE_WARMUP_CHUNKS__' }))

vi.mock('@/server/warmup-manifest', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/server/warmup-manifest')>()
  return { ...actual, getWarmupManifest: vi.fn(actual.getWarmupManifest) }
})

afterEach(() => {
  vi.mocked(getWarmupManifest).mockReset()
})

type LoaderArgs = Parameters<typeof loader>[0]

function makeArgs(overrides: Partial<ContentBootstrapOutput>): { args: LoaderArgs; ctx: SayakaRequestContext } {
  const bootstrap = unsafeCast<ContentBootstrapOutput>({
    admin: false,
    currentUser: null,
    blogSettings: null,
    fonts: null,
    theme: null,
    csrfToken: 'csrf-token',
    installState: 'installed',
    i18n: { locale: 'zh-CN', revision: 'rev', messages: {} },
    rum: null,
    ...overrides,
  })
  const client = { public: { content: { bootstrap: vi.fn(async () => bootstrap) } } }
  const ctx = createSayakaRequestContext({
    cspNonce: 'nonce-under-test',
    client: unsafeCast<SayakaRequestContext['client']>(client),
    responseHeaders: new Headers(),
    analyticsEventId: 'event-id',
    takeResourceStream: () => null,
  })
  const provider = new RouterContextProvider()
  provider.set(sayakaRequestContext, ctx)
  const args = unsafeCast<LoaderArgs>({
    request: new Request('http://localhost/'),
    context: provider,
    params: {},
  })
  return { args, ctx }
}

describe('root loader', () => {
  it('redirects to /admin/setup with 303 while the instance has no admin', async () => {
    const { args } = makeArgs({ installState: 'noAdmin' })
    const error = await loader(args).catch((thrown: unknown) => thrown)
    expect(error).toBeInstanceOf(Response)
    const response = unsafeCast<Response>(error)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/admin/setup')
  })

  it('stores the bootstrap blog settings in the per-request context for the CSP step', async () => {
    const blogSettings = unsafeCast<ContentBootstrapOutput['blogSettings']>({ siteIdentity: { title: 'x' } })
    const { args, ctx } = makeArgs({ blogSettings })
    const result = await loader(args)
    expect(ctx.bundle).toBe(blogSettings)
    expect(result).toMatchObject({
      blogSettings,
      cspNonce: 'nonce-under-test',
      csrfToken: 'csrf-token',
      installState: 'installed',
    })
  })

  it('preloads the manifest tier1 and hands tier2, minus the preloads, to the inline idle script', async () => {
    vi.mocked(getWarmupManifest).mockReturnValue({
      version: 2,
      entry: ['/assets/entry.js'],
      routes: [],
      tier1: ['/assets/root.js', '/assets/home.js'],
      tier2: ['/assets/home.js', '/assets/archives.js', '/assets/archives.js'],
    })
    const { args } = makeArgs({})

    const result = await loader(args)

    expect(result.criticalLinks).toEqual(['/assets/root.js', '/assets/home.js'])
    expect(result.tier2Chunks).toEqual(['/assets/archives.js'])
  })

  it('renders no idle chunks when the build carries no warmup manifest', async () => {
    const { args } = makeArgs({})

    const result = await loader(args)

    expect(result.tier2Chunks).toEqual([])
  })
})
