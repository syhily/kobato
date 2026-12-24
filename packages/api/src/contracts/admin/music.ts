import { binaryOutput, idString, isoDateTime, nullableIdString } from '@kobato/api/contracts/primitives'
import { nullableVerbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const METING_SOURCES = ['netease', 'tencent'] as const
const metingSource = z.enum(METING_SOURCES)
export type MetingSource = z.output<typeof metingSource>

const adminMusicDto = z.object({
  id: idString,
  source: metingSource,
  sourceId: z.string().trim(),
  playerId: z.string().trim(),
  name: z.string().trim(),
  artist: z.array(z.string().trim()),
  album: z.string().trim(),
  audioStoragePath: z.string().trim(),
  audioUrl: z.string().trim(),
  coverStoragePath: z.string().trim(),
  coverUrl: z.string().trim(),
  lyric: nullableVerbatimStringSchema,
  uploaderId: nullableIdString,
  uploaderName: z.string().trim().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})
export type AdminMusicDto = z.output<typeof adminMusicDto>

const metingSearchHitDto = z.object({
  source: metingSource,
  sourceId: z.string().trim(),
  name: z.string().trim(),
  artist: z.array(z.string().trim()),
  album: z.string().trim(),
  coverUrl: z.string().trim(),
  previewUrl: z.string().trim(),
})
export type MetingSearchHit = z.output<typeof metingSearchHitDto>

export const listMusicOutputDto = z.object({
  musics: z.array(adminMusicDto),
  total: z.int().nonnegative(),
  hasMore: z.boolean(),
})
export type ListMusicOutput = z.output<typeof listMusicOutputDto>

export const searchMusicOutputDto = z.object({
  results: z.array(metingSearchHitDto),
  hasMore: z.boolean(),
})
export type SearchMusicOutput = z.output<typeof searchMusicOutputDto>

export const addMusicOutputDto = z.object({
  music: adminMusicDto,
})
export type AddMusicOutput = z.output<typeof addMusicOutputDto>

export const updateMusicOutputDto = z.object({
  music: adminMusicDto,
})
export type UpdateMusicOutput = z.output<typeof updateMusicOutputDto>

export const getMusicOutputDto = z.object({
  music: adminMusicDto,
})

export const adminMusicListInput = z.object({
  q: z.string().trim().optional(),
  offset: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
  sortBy: z.enum(['createdAt', 'updatedAt', 'name', 'artist', 'album']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
})
export type AdminMusicListInput = z.output<typeof adminMusicListInput>

export const adminMusicSearchInput = z.object({
  source: metingSource.optional(),
  keyword: z.string().trim(),
  limit: z.coerce.number().optional(),
  offset: z.coerce.number().int().nonnegative().optional(),
})
export type AdminMusicSearchInput = z.output<typeof adminMusicSearchInput>

export const adminMusicAddInput = z.object({
  source: metingSource,
  sourceId: z.string().trim().min(1).max(64),
})
export type AdminMusicAddInput = z.output<typeof adminMusicAddInput>

export const adminMusicUpdateInput = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1).max(200),
  artist: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
  album: z.string().trim().max(200).default(''),
  lyric: z.string().trim().max(50_000).optional(),
})
export type AdminMusicUpdateInput = z.output<typeof adminMusicUpdateInput>

export const adminMusicIdInput = z.object({ id: z.string().trim().min(1) })
export type AdminMusicIdInput = z.output<typeof adminMusicIdInput>

export const adminMusicProxyInput = z.object({
  source: metingSource,
  sourceId: z.string().trim().min(1),
})
export type AdminMusicProxyInput = z.output<typeof adminMusicProxyInput>

export const adminMusicProxyOutput = binaryOutput
export type AdminMusicProxyOutput = z.output<typeof adminMusicProxyOutput>
