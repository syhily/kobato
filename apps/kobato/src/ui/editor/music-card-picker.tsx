import '@kobato/inkling/register-card-decorate-adapter'
import type { AdminMusicDto } from '@kobato/api/contracts/admin/music'
import type { MusicPlayerCardMeta } from '@kobato/inkling/headless/cards/music-player'
import type { CardPickerRenderProps } from '@kobato/inkling/nodes/cards/host-card-registry'

import { MUSIC_PLAYER_NODE_TYPE } from '@kobato/api/floor/lexical/node-whitelist'
import { useCardChrome } from '@kobato/inkling/hooks/useCardChrome'
import { isMusicPlayerCardNode, type MusicPlayerCardNode } from '@kobato/inkling/host-cards'
import { registerCardPicker } from '@kobato/inkling/nodes/cards/host-card-registry'

import { MusicPickerDialog } from '@/ui/editor/pickers/MusicPickerDialog'

export function musicPickMeta(music: AdminMusicDto): MusicPlayerCardMeta {
  return {
    playerId: music.playerId,
    name: music.name,
    artist: music.artist.join(' / '),
    cover: music.coverUrl,
    audioUrl: music.audioUrl,
    lyric: music.lyric ?? '',
  }
}

export function MusicCardPicker({ nodeKey, close, fromInsert }: CardPickerRenderProps) {
  const { write } = useCardChrome<MusicPlayerCardNode>(nodeKey, isMusicPlayerCardNode)
  return (
    <MusicPickerDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          close()
        }
      }}
      onPick={(music) => {
        const meta = musicPickMeta(music)
        write(
          (node) => {
            node.playerId = meta.playerId
            node.name = meta.name
            node.artist = meta.artist
            node.cover = meta.cover
            node.audioUrl = meta.audioUrl
            node.lyric = meta.lyric
          },
          { mergeHistory: fromInsert === true },
        )
        close()
      }}
    />
  )
}

registerCardPicker(MUSIC_PLAYER_NODE_TYPE, {
  autoOpenOnInsert: true,
  render: (props) => <MusicCardPicker {...props} />,
})
