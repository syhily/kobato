import type { AdminMusicDto } from '@kobato/api/contracts/admin/music'
import type { MouseEvent } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Image } from '@kobato/sdk/document/ui/image'
import { Play, Pause } from 'lucide-react'

import { Equalizer } from '@/ui/music/Equalizer'
import { useMusicPlayerActions, useMusicPlayerState } from '@/ui/music/player/music-player-context'

interface AlbumCardProps {
  music: AdminMusicDto
}

export function AlbumCard({ music }: AlbumCardProps) {
  const { t } = useI18n()
  const { currentTrack, isPlaying } = useMusicPlayerState()
  const { load, toggle } = useMusicPlayerActions()
  const isCurrent = currentTrack?.id === music.id
  const isCurrentPlaying = isCurrent && isPlaying

  const handlePlay = (e: MouseEvent) => {
    e.stopPropagation()
    if (isCurrent) {
      toggle()
    } else {
      load(music)
    }
  }

  return (
    <div className="group">
      <div className="relative aspect-square overflow-hidden rounded-lg shadow-md transition-shadow duration-200 group-hover:shadow-xl">
        {music.coverUrl ? (
          <Image src={music.coverUrl} alt={music.name} width={300} height={300} fill fit="cover" zoom />
        ) : (
          <div className="size-full bg-surface-dim" />
        )}

        <div className="absolute inset-0 flex items-end justify-end bg-black/0 p-3 transition-all duration-200 group-hover:bg-black/40">
          <button
            type="button"
            onClick={handlePlay}
            className={cn(
              'flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg',
              'translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100',
              'transition-all duration-200',
            )}
            aria-label={isCurrentPlaying ? t('music.pause') : t('music.play')}
          >
            {isCurrentPlaying ? <Pause className="size-6 fill-current" /> : <Play className="size-6 fill-current" />}
          </button>
        </div>

        {isCurrentPlaying && (
          <div className="absolute bottom-2 left-2">
            <Equalizer />
          </div>
        )}

        {isCurrent && <div className="pointer-events-none absolute inset-0 rounded-lg ring-2 ring-primary" />}
      </div>

      <div className="mt-3 min-w-0">
        <p className="truncate text-sm font-semibold text-foreground">{music.name}</p>
        <p className="truncate text-xs text-subtle-foreground">{music.artist.join(' / ')}</p>
      </div>
    </div>
  )
}
