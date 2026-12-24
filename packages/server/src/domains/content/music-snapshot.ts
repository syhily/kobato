import type { PublicMusicMeta } from '@kobato/api/contracts/public/music'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { collectLexicalMusicPlayerIds } from '@kobato/document/headless/collect'
import { getLogger } from '@kobato/server/infra/logger'
import { parseAssetUrl } from '@kobato/server/infra/storage/public-url'

const log = getLogger('lexical.music-snapshot')

function toOriginRelativeAssetUrl(url: string): string {
  if (url === '') {
    return url
  }
  const parsed = parseAssetUrl(url, { anyOrigin: true })
  return parsed === null ? url : `${parsed.route}${parsed.key}`
}

export async function snapshotMusicPlayerMeta(
  state: LexicalEditorState,
  resolveMusicEmbeds: MusicEmbedResolver,
): Promise<void> {
  const playerIds = collectLexicalMusicPlayerIds(state)
  if (playerIds.length === 0) {
    return
  }

  let metas: Awaited<ReturnType<MusicEmbedResolver>>
  try {
    metas = await resolveMusicEmbeds(playerIds)
  } catch (err) {
    log.warn('music meta snapshot failed; music-player nodes stay meta-less', { error: String(err) })
    return
  }

  visitLexicalNodes(state, (node) => {
    if (node.type !== 'music-player') {
      return
    }
    if (node.playerId === '') {
      return
    }
    const meta = metas.get(node.playerId)
    if (meta === undefined) {
      return
    }
    node.name = meta.name
    node.artist = meta.artist
    node.cover = toOriginRelativeAssetUrl(meta.pic)
    node.audioUrl = toOriginRelativeAssetUrl(meta.url)
    node.lyric = meta.lyric
  })
}

export type MusicEmbedResolver = (playerIds: readonly string[]) => Promise<Map<string, PublicMusicMeta>>
