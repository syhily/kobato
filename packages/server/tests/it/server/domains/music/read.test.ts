import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { music } from '@kobato/db/sqlite/schema/media'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { beforeEach, describe, expect, it } from 'vitest'

const { DEFAULT_MUSIC_COVER_URL, getMusicMetaForPlayer, getPublicMusicMetasByIds } =
  await import('@kobato/server/domains/music/query')

const db = getTestDb()

const cdnSettings = {
  ...TEST_BLOG_SETTINGS_BUNDLE,
  siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, website: 'https://cdn.example.com' },
  assets: {
    ...TEST_BLOG_SETTINGS_BUNDLE.assets!,
    asset: { scheme: 'https' as const, host: 'cdn.example.com' },
  },
}

const failingPaths = new Set<string>()
const resolveAssetUrl = (_settings: unknown, path: string) =>
  failingPaths.has(path) ? null : `https://cdn.example.com/${path}`

beforeEach(async () => {
  failingPaths.clear()
  await clearAllTables(db)
})

async function seedMusic(overrides: Partial<typeof music.$inferInsert> = {}) {
  const rows = await db
    .insert(music)
    .values({
      source: 'manual',
      sourceId: 'sid',
      playerId: 'p1',
      name: 'Song',
      artist: 'Artist',
      album: 'Album',
      audioStoragePath: 'musics/a.mp3',
      coverStoragePath: 'musics/c.jpg',
      storageDriver: 's3',
      ...overrides,
    })
    .returning()
  return rows[0]
}

describe('music/services/read — DEFAULT_MUSIC_COVER_URL', () => {
  it('points at the bundled default-asset route', () => {
    expect(DEFAULT_MUSIC_COVER_URL).toBe('/images/default-music-cover.png')
  })
})

describe('music/services/read — getMusicMetaForPlayer', () => {
  it('returns null when the row is missing', async () => {
    expect(await getMusicMetaForPlayer(db, 'unknown')).toBeNull()
  })

  it('maps the row with real asset URLs built from settings', async () => {
    await seedMusic()
    const meta = await getMusicMetaForPlayer(db, 'p1', cdnSettings)
    expect(meta).toEqual({
      id: 'p1',
      name: 'Song',
      artist: 'Artist',
      album: 'Album',
      url: 'https://cdn.example.com/storage/musics/a.mp3',
      pic: 'https://cdn.example.com/storage/musics/c.jpg',
      lyric: '',
    })
  })

  it('falls back to the default cover when the cover URL is unbuildable', async () => {
    await seedMusic()
    failingPaths.add('musics/c.jpg')
    const meta = await getMusicMetaForPlayer(db, 'p1', cdnSettings, resolveAssetUrl)
    expect(meta).not.toBeNull()
    expect(meta!.pic).toBe(DEFAULT_MUSIC_COVER_URL)
    expect(meta!.url).toBe('https://cdn.example.com/musics/a.mp3')
  })

  it('returns null when the audio URL is unbuildable (unplayable != coverless)', async () => {
    await seedMusic()
    failingPaths.add('musics/a.mp3')
    expect(await getMusicMetaForPlayer(db, 'p1', cdnSettings, resolveAssetUrl)).toBeNull()
  })
})

describe('music/services/read — getPublicMusicMetasByIds', () => {
  it('returns an empty map for empty input', async () => {
    expect(await getPublicMusicMetasByIds(db, [])).toEqual(new Map())
  })

  it('resolves every row in one batch query, keyed by playerId', async () => {
    await seedMusic()
    await seedMusic({
      sourceId: 'sid2',
      playerId: 'p2',
      name: 'Two',
      audioStoragePath: 'musics/a2.mp3',
      coverStoragePath: 'musics/c2.jpg',
    })
    const metas = await getPublicMusicMetasByIds(db, ['p1', 'p2', 'missing'], cdnSettings)
    expect([...metas.keys()]).toEqual(['p1', 'p2'])
    expect(metas.get('p2')?.name).toBe('Two')
  })

  it('keeps a coverless track playable with the default cover', async () => {
    await seedMusic()
    failingPaths.add('musics/c.jpg')
    const metas = await getPublicMusicMetasByIds(db, ['p1'], cdnSettings, resolveAssetUrl)
    expect(metas.get('p1')?.pic).toBe(DEFAULT_MUSIC_COVER_URL)
  })

  it('drops entries whose audio URL is unbuildable', async () => {
    await seedMusic()
    const metas = await getPublicMusicMetasByIds(db, ['p1'], null, () => null)
    expect(metas.size).toBe(0)
  })
})
