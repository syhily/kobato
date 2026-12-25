import type { AdminMusicDto, MetingSearchHit } from '@kobato/api/contracts/admin/music'
import type { Mock } from 'vitest'

import { makeAdminMusic } from '@kobato/api/tests/utils/catalog'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { renderInRouter, renderToHtml, stableHtml } from '@tests/utils/render'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { AddMusicView } from '@/ui/music/AddMusicView'
import { AlbumCard } from '@/ui/music/AlbumCard'
import { Equalizer } from '@/ui/music/Equalizer'
import { LyricsDisplay } from '@/ui/music/LyricsDisplay'
import { MusicDetailView } from '@/ui/music/MusicDetailView'
import { MusicLibraryHero } from '@/ui/music/MusicLibraryHero'
import { MusicsView } from '@/ui/music/MusicsView'
import { AdminMusicPlayerFloat } from '@/ui/music/player/AdminMusicPlayerFloat'
import { MusicPlayerProvider } from '@/ui/music/player/music-player-context'
import { ProgressSlider } from '@/ui/music/player/ProgressSlider'

const queryMocks = typedQueryMocks()

queryMocks.query = {
  data: null,
  isLoading: false,
  isPending: false,
  isFetching: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
}

queryMocks.mutation = {
  mutate: vi.fn(),
  isPending: false,
  mutateAsync: vi.fn(),
  isError: false,
  isSuccess: false,
  error: null,
}

queryMocks.infinite = {
  data: testFixture<{
    pages: { musics: AdminMusicDto[]; total: number; hasMore: boolean }[]
  }>({ pages: [] as { musics: AdminMusicDto[]; total: number; hasMore: boolean }[] }),
  isLoading: false,
  isPending: false,
  isFetching: false,
  isFetchingNextPage: false,
  hasNextPage: false,
  error: null,
  fetchNextPage: vi.fn(),
  isError: false,
  isFetchNextPageError: false,
  refetch: vi.fn(),
}

queryMocks.queryClient = {
  invalidateQueries: vi.fn(),
  setQueryData: vi.fn(),
  removeQueries: vi.fn(),
  cancelQueries: vi.fn(),
}

const searchHookMock = vi.hoisted(() => {
  const state: {
    results: MetingSearchHit[]
    hasMore: boolean
    isSearching: boolean
    isLoadingMore: boolean
    error: string | null
    search: Mock
    loadMore: Mock
    reset: Mock
  } = {
    results: [],
    hasMore: false,
    isSearching: false,
    isLoadingMore: false,
    error: null,
    search: vi.fn(),
    loadMore: vi.fn(),
    reset: vi.fn(),
  }
  return { state }
})

const usemetingmusicsearch = await import('@/ui/music/use-meting-music-search')
vi.spyOn(usemetingmusicsearch, 'useMetingMusicSearch').mockImplementation(() => searchHookMock.state)

afterAll(() => {
  vi.restoreAllMocks()
})

function resetSearchHookMock(): void {
  searchHookMock.state = {
    results: [],
    hasMore: false,
    isSearching: false,
    isLoadingMore: false,
    error: null,
    search: vi.fn(),
    loadMore: vi.fn(),
    reset: vi.fn(),
  }
}

const SAMPLE_LRC = ['[00:01.00]夜了呢', '[00:05.00]月光下的苍白', '[00:10.00]手风琴弹奏着那年代的向往'].join('\n')

describe('snapshot: MusicsView', () => {
  beforeEach(() => {
    queryMocks.infinite = {
      data: { pages: [] },
      isLoading: true,
      isPending: true,
      isFetching: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      error: null,
      fetchNextPage: vi.fn(),
      isError: false,
      isFetchNextPageError: false,
      refetch: vi.fn(),
    }
  })

  it('renders hero, sort control and grid skeleton in the loading state', () => {
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <MusicsView />
        </MusicPlayerProvider>,
        '/admin/library/music',
      ),
    )
    expect(html).toContain('音乐库')
    expect(html).toContain('aria-label="播放全部"')
    expect(html).toContain('aria-label="添加音乐"')
    expect(html).toContain('aria-label="排序"')
    expect(html).toContain('创建时间')
    expect(html).toContain('降序')
    expect(html).toContain('aria-label="搜索歌曲"')
    expect(html).toContain('placeholder="搜索..."')
    expect(html).toContain('animate-pulse')
    expect(html.length).toBeGreaterThan(0)
  })

  it('renders the empty-state branch when there is no music yet', () => {
    queryMocks.infinite = {
      ...queryMocks.infinite,
      isLoading: false,
      isPending: false,
      data: { pages: [{ musics: [], total: 0, hasMore: false }] },
      isFetching: false,
      isError: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      hasNextPage: false,
      error: null,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <MusicsView />
        </MusicPlayerProvider>,
        '/admin/library/music',
      ),
    )
    expect(html).toContain('还没有音乐')
    expect(html).toContain('点击上方按钮添加你的第一首歌')
    expect(html).toContain('添加音乐')
  })

  it('renders the album grid when data is present', () => {
    const music = makeAdminMusic({ name: '蓝色风暴', artist: ['周杰伦'] })
    queryMocks.infinite = {
      ...queryMocks.infinite,
      isLoading: false,
      isPending: false,
      data: { pages: [{ musics: [music], total: 1, hasMore: false }] },
      isFetching: false,
      isError: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      hasNextPage: false,
      error: null,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    }
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <MusicsView />
        </MusicPlayerProvider>,
        '/admin/library/music',
      ),
    )
    expect(html).toContain('蓝色风暴')
    expect(html).toContain('周杰伦')
    expect(html).toContain('已加载全部')
  })
})

const navigateMock = vi.fn()

describe('snapshot: MusicDetailView', () => {
  beforeEach(() => {
    queryMocks.query = {
      data: null,
      isLoading: true,
      isPending: true,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
  })

  it('renders the detail skeleton while loading', () => {
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <MusicDetailView id="music-1" navigate={navigateMock} />
        </MusicPlayerProvider>,
        '/admin/library/music/music-1',
      ),
    )
    expect(html).toContain('animate-pulse')
  })

  it('renders the not-found branch when no music is resolved', () => {
    queryMocks.query = {
      ...queryMocks.query,
      isLoading: false,
      isPending: false,
      data: { music: null },
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <MusicDetailView id="missing" navigate={navigateMock} />
        </MusicPlayerProvider>,
        '/admin/library/music/missing',
      ),
    )
    expect(html).toContain('未找到该歌曲')
    expect(html).toContain('aria-label="返回"')
  })

  it('renders the detail body when the music resolves', () => {
    const music = makeAdminMusic({ name: '青花瓷', artist: ['周杰伦'], album: '我很忙' })
    queryMocks.query = {
      ...queryMocks.query,
      isLoading: false,
      isPending: false,
      data: { music },
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <MusicDetailView id="music-1" navigate={navigateMock} />
        </MusicPlayerProvider>,
        '/admin/library/music/music-1',
      ),
    )
    expect(html).toContain('青花瓷')
    expect(html).toContain('周杰伦')
    expect(html).toContain('我很忙')
    expect(html).toContain('aria-label="关闭"')
    expect(html).toContain('aria-label="播放"')
    expect(html).toContain('复制 playerId')
    expect(html).toContain('编辑')
    expect(html).toContain('删除')
    expect(html).toContain('歌词')
  })
})

describe('snapshot: AddMusicView', () => {
  beforeEach(() => {
    queryMocks.query = {
      data: { musics: [], total: 0 },
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    resetSearchHookMock()
  })

  it('renders the add-music hero, search form and source selector', () => {
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <AddMusicView />
        </MusicPlayerProvider>,
        '/admin/library/music/add',
      ),
    )
    expect(html).toContain('添加音乐')
    expect(html).toContain('aria-label="搜索音乐"')
    expect(html).toContain('placeholder="搜索歌曲、艺人、专辑..."')
    expect(html).toContain('来源')
    expect(html).toContain('aria-label="关闭"')
    expect(html).toContain('输入关键词搜索音乐')
  })
})

describe('snapshot: MusicLibraryHero', () => {
  it('renders hero title, song count and action children', () => {
    const music = makeAdminMusic({ name: '菊花台', coverUrl: 'https://cdn.example.com/a.jpg' })
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <MusicLibraryHero musics={[music]} total={1}>
            <button type="button">播放全部</button>
          </MusicLibraryHero>
        </MusicPlayerProvider>,
        '/admin/library/music',
      ),
    )
    expect(html).toContain('音乐库')
    expect(html).toContain('共 1 首歌曲')
    expect(html).toContain('播放全部')
    expect(html).toContain('共 1 首歌曲')
  })

  it('falls back to the empty gradient background when there are no covers', () => {
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <MusicLibraryHero musics={[]} total={0} title="添加音乐" />
        </MusicPlayerProvider>,
        '/admin/library/music/add',
      ),
    )
    expect(html).toContain('添加音乐')
    expect(html).not.toContain('共 0 首歌曲')
  })

  it('honours the custom title prop', () => {
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <MusicLibraryHero musics={[]} total={0} title="曲库一览" />
        </MusicPlayerProvider>,
      ),
    )
    expect(html).toContain('曲库一览')
  })
})

describe('snapshot: AlbumCard', () => {
  it('renders the cover image, title and artist', () => {
    const music = makeAdminMusic({ name: '兰亭序', artist: ['周杰伦', '方文山'] })
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <AlbumCard music={music} />
        </MusicPlayerProvider>,
      ),
    )
    expect(html).toContain('兰亭序')
    expect(html).toContain('周杰伦')
    expect(html).toContain('方文山')
    expect(html).toContain('aria-label="播放"')
    expect(html).toContain('https://cdn.example.com/cover.jpg')
  })

  it('renders a placeholder block when there is no cover', () => {
    const music = makeAdminMusic({ name: '无封面曲', coverUrl: '' })
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <AlbumCard music={music} />
        </MusicPlayerProvider>,
      ),
    )
    expect(html).toContain('无封面曲')
    expect(html).not.toContain('src="https://cdn.example.com/cover.jpg"')
  })
})

describe('snapshot: LyricsDisplay', () => {
  it('renders the empty-state copy when there is no lyric text', () => {
    const html = stableHtml(renderToHtml(<LyricsDisplay lrcText={null} currentTime={0} />))
    expect(html).toContain('暂无歌词')
  })

  it('renders parsed lyric lines and highlights the current line', () => {
    const html = stableHtml(renderToHtml(<LyricsDisplay lrcText={SAMPLE_LRC} currentTime={7} />))
    expect(html).toContain('夜了呢')
    expect(html).toContain('月光下的苍白')
    expect(html).toContain('手风琴弹奏着那年代的向往')
    expect(html).toMatch(/text-lg font-medium text-foreground/u)
  })

  it('highlights the first line when currentTime is before the second tag', () => {
    const html = stableHtml(renderToHtml(<LyricsDisplay lrcText={SAMPLE_LRC} currentTime={0} />))
    expect(html).toContain('夜了呢')
    expect(html).toMatch(/text-lg font-medium text-foreground/u)
  })
})

describe('snapshot: ProgressSlider', () => {
  it('renders a horizontal slider with aria and a filled portion', () => {
    const html = stableHtml(
      renderToHtml(<ProgressSlider value={30} max={120} onChange={() => undefined} ariaLabel="播放进度" />),
    )
    expect(html).toContain('role="slider"')
    expect(html).toContain('aria-label="播放进度"')
    expect(html).toContain('aria-orientation="horizontal"')
    expect(html).toContain('aria-valuemin="0"')
    expect(html).toContain('aria-valuemax="120"')
    expect(html).toContain('aria-valuenow="30"')
    expect(html).toContain('--slider-pct:25%')
  })

  it('renders a vertical slider with the accent color', () => {
    const html = stableHtml(
      renderToHtml(
        <ProgressSlider
          value={0.5}
          max={1}
          onChange={() => undefined}
          accent="#ebd0c2"
          orientation="vertical"
          ariaLabel="音量"
        />,
      ),
    )
    expect(html).toContain('aria-orientation="vertical"')
    expect(html).toContain('#ebd0c2')
    expect(html).toContain('--slider-pct:50%')
  })
})

describe('snapshot: AdminMusicPlayerFloat', () => {
  it('renders nothing while there is no current track (collapsed default)', () => {
    const html = stableHtml(
      renderInRouter(
        <MusicPlayerProvider>
          <AdminMusicPlayerFloat />
        </MusicPlayerProvider>,
        '/admin/dashboard',
      ),
    )
    expect(html).toBe('')
  })
})

describe('snapshot: Equalizer', () => {
  it('renders three animated bars with the brand color by default', () => {
    const html = stableHtml(renderToHtml(<Equalizer />))
    expect(html).toContain('var(--primary)')
    expect(html).toMatch(/flex items-end gap-0\.5/u)
  })

  it('honours a custom color', () => {
    const html = stableHtml(renderToHtml(<Equalizer color="#ff8800" />))
    expect(html).toContain('#ff8800')
  })
})
