import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const publicMusicMetaDto = z.object({
  id: z.string().trim(),
  name: z.string().trim(),
  artist: z.string().trim(),
  album: z.string().trim(),
  url: z.string().trim(),
  pic: z.string().trim(),
  lyric: verbatimStringSchema,
})
export type PublicMusicMeta = z.output<typeof publicMusicMetaDto>

export const musicGetInputSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9]{16}$/, 'music.error.invalidPlayerId'),
})
export type MusicGetInput = z.input<typeof musicGetInputSchema>

export const musicGetOutputSchema = z.object({ music: publicMusicMetaDto })
export type MusicGetOutput = z.output<typeof musicGetOutputSchema>
