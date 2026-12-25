import { formatAudioDuration } from '@kobato/sdk/cards/music-player/format-time'
import { LyricsPanel } from '@kobato/sdk/cards/music-player/lyrics'
import { ScrubBar } from '@kobato/sdk/cards/music-player/scrub-bar'
import { useMediaQuery } from '@kobato/sdk/cards/use-media-query'
import { useMusicPlayback } from '@kobato/sdk/cards/use-music-playback'
import { useInklingI18n } from '@kobato/sdk/context/InklingHostContext'
import { cn } from 'cn'
import { ListMusicIcon, Loader2Icon, PauseIcon, PlayIcon, Volume2Icon, VolumeXIcon } from 'lucide-react'
import { type SyntheticEvent, useState } from 'react'
export type MusicPlayerCardProps = {
  name: string
  artist: string
  url: string
  cover?: string
  lrc?: string
  className?: string
}

const stopEvent = (event: SyntheticEvent) => event.stopPropagation()

export function MusicPlayerCard({ name, artist, url, cover, lrc, className }: MusicPlayerCardProps) {
  const { t } = useInklingI18n()
  const playback = useMusicPlayback({ src: url })
  const [lyricsOpen, setLyricsOpen] = useState(false)
  const isCoarsePointer = useMediaQuery('(hover: none)')

  const hasLrc = Boolean(lrc)
  const progress = playback.duration > 0 ? playback.currentTime / playback.duration : 0

  return (
    <div
      className={cn(
        'not-typeset overflow-hidden rounded-md border border-border-strong bg-canvas select-none',
        className,
      )}
    >
      <div className="flex items-center gap-3 p-3">
        <button
          type="button"
          aria-label={playback.isPlaying ? t('public.music.pause') : t('public.music.play')}
          disabled={playback.hasError}
          className="group/cover relative size-12 shrink-0 cursor-pointer overflow-hidden rounded-md bg-surface-dim"
          onClick={(event) => {
            event.stopPropagation()
            playback.togglePlay()
          }}
          onPointerDown={stopEvent}
        >
          {cover ? (
            <img className="size-full object-cover" src={cover} alt={name} />
          ) : (
            <span className="flex size-full items-center justify-center text-lg" aria-hidden="true">
              🎵
            </span>
          )}
          <span
            className={cn(
              'absolute inset-0 flex items-center justify-center bg-black/30 text-white transition-opacity',
              playback.isPlaying || playback.isLoading ? 'opacity-100' : 'opacity-0 group-hover/cover:opacity-100',
            )}
          >
            {playback.isLoading ? (
              <Loader2Icon className="size-5 animate-spin" />
            ) : playback.isPlaying ? (
              <PauseIcon className="size-5" />
            ) : (
              <PlayIcon className="size-5" />
            )}
          </span>
        </button>

        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-foreground">{name}</div>
          <div className="truncate text-xs text-subtle-foreground">{artist}</div>
        </div>

        {hasLrc ? (
          <button
            type="button"
            aria-label={t('public.music.lyrics')}
            aria-pressed={lyricsOpen}
            className={cn(
              'flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors',
              lyricsOpen ? 'text-primary' : 'text-subtle-foreground hover:text-foreground',
            )}
            onClick={(event) => {
              event.stopPropagation()
              setLyricsOpen((open) => !open)
            }}
            onPointerDown={stopEvent}
          >
            <ListMusicIcon className="size-4" />
          </button>
        ) : null}

        <div className="group/volume flex shrink-0 items-center">
          <button
            type="button"
            aria-label={playback.muted ? t('public.music.unmute') : t('public.music.mute')}
            className="flex size-8 cursor-pointer items-center justify-center rounded-md text-subtle-foreground transition-colors hover:text-foreground"
            onClick={(event) => {
              event.stopPropagation()
              playback.toggleMuted()
            }}
            onPointerDown={stopEvent}
          >
            {playback.muted || playback.volume === 0 ? (
              <VolumeXIcon className="size-4" />
            ) : (
              <Volume2Icon className="size-4" />
            )}
          </button>
          {playback.isVolumeSupported ? (
            <div
              className={cn(
                'overflow-hidden transition-width duration-200',
                isCoarsePointer ? 'w-20' : 'w-0 group-focus-within/volume:w-20 group-hover/volume:w-20',
              )}
            >
              <ScrubBar
                ariaLabel={t('public.music.volume')}
                className="w-20 pr-2"
                value={playback.muted ? 0 : playback.volume}
                onScrub={playback.setVolume}
                onSeek={playback.setVolume}
              />
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2 px-3 pb-1 text-xs text-muted-foreground tabular-nums">
        <span className="w-9 shrink-0 whitespace-nowrap">{formatAudioDuration(playback.currentTime)}</span>
        <ScrubBar
          ariaLabel={t('public.music.progress')}
          className="flex-1"
          value={progress}
          onSeek={(value) => playback.seek(value * playback.duration)}
        />
        <span className="w-9 shrink-0 text-right whitespace-nowrap">
          {playback.duration > 0 ? formatAudioDuration(playback.duration) : '--:--'}
        </span>
      </div>

      {lrc && lyricsOpen ? <LyricsPanel currentTime={playback.currentTime} lrc={lrc} onSeek={playback.seek} /> : null}
    </div>
  )
}
