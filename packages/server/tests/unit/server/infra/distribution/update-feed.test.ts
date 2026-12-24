import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  MANAGED_SERVICES_ENV,
  managedServices,
  respawnArgs,
  restartManagedServices,
} from '../../../../../src/infra/distribution/restart'
import {
  UPDATE_FEED_ENV,
  ReleaseFeedError,
  fetchReleaseFeed,
  releaseAssetsBaseUrl,
  updateFeedUrl,
} from '../../../../../src/infra/distribution/update-feed'

describe('distribution/restart — managedServices', () => {
  it('reads the systemd units from the environment and ignores blanks', () => {
    expect(managedServices({ [MANAGED_SERVICES_ENV]: 'kobato.service sayaka.service' })).toEqual([
      'kobato.service',
      'sayaka.service',
    ])
    expect(managedServices({ [MANAGED_SERVICES_ENV]: '  kobato.service\t' })).toEqual(['kobato.service'])
    expect(managedServices({})).toEqual([])
  })
})

describe('distribution/restart — restartManagedServices', () => {
  it('does nothing without services', async () => {
    const execFile = vi.fn()
    expect(await restartManagedServices([], execFile)).toBe(false)
    expect(execFile).not.toHaveBeenCalled()
  })

  it('restarts the units through systemctl directly when running as root', async () => {
    const getuid = process.getuid
    process.getuid = () => 0
    try {
      const execFile = vi.fn().mockResolvedValue({ stdout: '', stderr: '' })
      expect(await restartManagedServices(['kobato.service'], execFile)).toBe(true)
      expect(execFile).toHaveBeenCalledWith('systemctl', ['restart', 'kobato.service'])
    } finally {
      process.getuid = getuid
    }
  })

  it('goes through sudo -n as an unprivileged service user and reports a refusal', async () => {
    const getuid = process.getuid
    process.getuid = () => 998
    try {
      const execFile = vi.fn().mockRejectedValue(new Error('sudo: a password is required'))
      expect(await restartManagedServices(['kobato.service'], execFile)).toBe(false)
      expect(execFile).toHaveBeenCalledWith('sudo', ['-n', 'systemctl', 'restart', 'kobato.service'])
    } finally {
      process.getuid = getuid
    }
  })
})

describe('distribution/restart — respawnArgs', () => {
  it('replaces the entry with the current release when running from a managed store', () => {
    const store = {
      root: '/opt/kobato',
      releasesDir: '/opt/kobato/releases',
      currentLink: '/opt/kobato/current',
      previousFile: '/opt/kobato/.previous',
    }
    expect(
      respawnArgs({ store }, [
        '/usr/bin/node',
        '/opt/kobato/releases/kobato-1.0.0/server/cli.js',
        '--config',
        '/etc/kobato/kobato.config.json',
      ]),
    ).toEqual(['/opt/kobato/current/server/cli.js', '--config', '/etc/kobato/kobato.config.json'])
  })

  it('respawns the same entry outside a managed store', () => {
    expect(respawnArgs({ store: null }, ['/usr/bin/node', '/srv/app/server/cli.js', '-c', 'x.json'])).toEqual([
      '/srv/app/server/cli.js',
      '-c',
      'x.json',
    ])
  })
})

describe('distribution/update-feed', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('derives the GitHub release asset base URL', () => {
    expect(releaseAssetsBaseUrl('v9.0.0')).toBe('https://github.com/syhily/kobato/releases/download/v9.0.0')
  })

  it('reads the feed override from the environment', () => {
    expect(updateFeedUrl({ [UPDATE_FEED_ENV]: 'https://mirror.example/feed.json' })).toBe(
      'https://mirror.example/feed.json',
    )
    expect(updateFeedUrl({ [UPDATE_FEED_ENV]: '' })).toBeNull()
    expect(updateFeedUrl({})).toBeNull()
  })

  it('parses a release feed document', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          tagName: 'v9.0.0',
          htmlUrl: 'https://mirror.example/releases/v9.0.0',
          name: 'Kobato 9.0.0',
          publishedAt: '2026-12-01T00:00:00Z',
          assetsBaseUrl: 'https://mirror.example/releases/download/v9.0.0',
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const feed = await fetchReleaseFeed('https://mirror.example/feed.json')

    expect(feed).toEqual({
      tagName: 'v9.0.0',
      htmlUrl: 'https://mirror.example/releases/v9.0.0',
      name: 'Kobato 9.0.0',
      publishedAt: '2026-12-01T00:00:00Z',
      assetsBaseUrl: 'https://mirror.example/releases/download/v9.0.0',
    })
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('defaults the optional feed fields', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ tagName: 'v9.0.1', htmlUrl: 'https://m/x', assetsBaseUrl: 'https://m/v9.0.1' }), {
          status: 200,
        }),
      ),
    )
    expect(await fetchReleaseFeed('https://mirror.example/feed.json')).toMatchObject({ name: '', publishedAt: '' })
  })

  it('classifies unreachable, HTTP, and malformed feeds', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed')))
    await expect(fetchReleaseFeed('https://mirror.example/feed.json')).rejects.toMatchObject({ kind: 'unreachable' })

    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('nope', { status: 503 })))
    await expect(fetchReleaseFeed('https://mirror.example/feed.json')).rejects.toMatchObject({ kind: 'http' })

    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('<html>', { status: 200 })))
    const invalid = await fetchReleaseFeed('https://mirror.example/feed.json').catch((error: unknown) => error)
    expect(invalid).toBeInstanceOf(ReleaseFeedError)
    expect(invalid).toMatchObject({ kind: 'invalid' })
  })
})
