import type { AdminMusicDto } from '@kobato/api/contracts/admin/music'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { makeAdminMusic } from '@kobato/api/tests/utils/catalog'
import { renderInRouter, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { MusicDetailView } from '@/ui/music/MusicDetailView'

const queryMocks = typedQueryMocks()

queryMocks.query = {
  data: unsafeCast<{ music: AdminMusicDto } | null>(null),
  isLoading: false,
  isPending: false,
  isFetching: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
}

queryMocks.mutation = {
  mutate: vi.fn(),
  mutateAsync: vi.fn(),
  isPending: false,
  isError: false,
  isSuccess: false,
  error: null,
}

queryMocks.queryClient = {
  invalidateQueries: vi.fn(),
  setQueryData: vi.fn(),
  removeQueries: vi.fn(),
  cancelQueries: vi.fn(),
}

const playerState = vi.hoisted(() => {
  const state: { currentTrack: AdminMusicDto | null; isPlaying: boolean; currentTime: number } = {
    currentTrack: null,
    isPlaying: false,
    currentTime: 0,
  }
  return state
})

const musicPlayerContext = await import('@/ui/music/player/music-player-context')
vi.spyOn(musicPlayerContext, 'useMusicPlayerActions').mockImplementation(
  unsafeCast<typeof musicPlayerContext.useMusicPlayerActions>(() => ({
    load: vi.fn(),
    toggle: vi.fn(),
  })),
)
vi.spyOn(musicPlayerContext, 'useMusicPlayerState').mockImplementation(
  unsafeCast<typeof musicPlayerContext.useMusicPlayerState>(() => ({
    currentTrack: playerState.currentTrack,
    isPlaying: playerState.isPlaying,
  })),
)
vi.spyOn(musicPlayerContext, 'useMusicPlayerTime').mockImplementation(() => playerState.currentTime)

afterAll(() => {
  vi.restoreAllMocks()
})

const qingHuaCi: Partial<AdminMusicDto> = {
  name: '青花瓷',
  album: '我很忙',
  lyric: '[00:01.00]素胚勾勒出青花笔锋浓转淡',
}

const navigateMock = vi.fn()

function renderDetail(): string {
  return stableHtml(
    renderInRouter(<MusicDetailView id="music-1" navigate={navigateMock} />, '/admin/library/music/music-1'),
  )
}

describe('snapshot: MusicDetailView player-context branches', () => {
  beforeEach(() => {
    playerState.currentTrack = null
    playerState.isPlaying = false
    playerState.currentTime = 0
    queryMocks.query = {
      data: null,
      isLoading: true,
      isPending: true,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    queryMocks.mutation = {
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
      isPending: false,
      isError: false,
      isSuccess: false,
      error: null,
    }
  })

  it('renders the play button when the track is not the current track', () => {
    const music = makeAdminMusic({ id: 'music-1', ...qingHuaCi })
    playerState.currentTrack = makeAdminMusic({
      id: 'music-other',
      ...qingHuaCi,
      name: '其他歌曲',
    })
    playerState.isPlaying = true
    queryMocks.query = {
      data: { music },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }

    const html = renderDetail()
    expect(html).toContain('青花瓷')
    expect(html).toContain('aria-label="播放"')
    expect(html).toContain('lucide-play')
    expect(html).not.toContain('aria-label="暂停"')
  })

  it('renders the pause button when the track is the current track and playing', () => {
    const music = makeAdminMusic({ id: 'music-1', ...qingHuaCi })
    playerState.currentTrack = music
    playerState.isPlaying = true
    queryMocks.query = {
      data: { music },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }

    const html = renderDetail()
    expect(html).toContain('青花瓷')
    expect(html).toContain('aria-label="暂停"')
    expect(html).toContain('lucide-pause')
    expect(html).not.toContain('aria-label="播放"')
  })
})
