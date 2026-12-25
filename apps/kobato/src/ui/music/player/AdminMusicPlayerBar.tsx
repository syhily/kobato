import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { transitions } from '@kobato/sdk/document/motion'
import { EagerAnimatePresence, EagerMotionDiv } from '@kobato/sdk/document/motion-elements'
import { Image } from '@kobato/sdk/document/ui/image'
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useLocation } from 'react-router'

import { formatTime } from '@/ui/music/player/format-time'
import { useMusicPlayerActions, useMusicPlayerState, useMusicPlayerTime } from '@/ui/music/player/music-player-context'
import { ProgressSlider } from '@/ui/music/player/ProgressSlider'

const trackInfoVariants = {
  enter: (direction: number) => ({ opacity: 0, x: 14 * direction }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: -14 * direction }),
}

export function AdminMusicPlayerBar() {
  const { t } = useI18n()
  const location = useLocation()
  const isMusicPage = location.pathname.startsWith('/admin/library/music')
  const { currentTrack, isPlaying, duration, volume, muted, extractedColor, playlist, currentIndex } =
    useMusicPlayerState()
  const currentTime = useMusicPlayerTime()
  const { toggle, seek, setVolume, toggleMute, close, playIndex } = useMusicPlayerActions()

  const visible = currentTrack !== null && isMusicPage

  const [direction, setDirection] = useState(1)

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      setDirection(-1)
      playIndex(currentIndex - 1)
    }
  }, [currentIndex, playIndex])

  const handleNext = useCallback(() => {
    if (currentIndex < playlist.length - 1) {
      setDirection(1)
      playIndex(currentIndex + 1)
    }
  }, [currentIndex, playlist.length, playIndex])

  const accent = extractedColor ?? 'var(--primary)'
  const playButtonStyle: { [key: `--${string}`]: string } = { '--player-accent': accent }

  if (!visible) {
    return null
  }

  return (
    <div className={cn('relative z-nav-splash h-20 shrink-0 border-t border-border', 'bg-canvas/95 backdrop-blur-xl')}>
      <div className="flex h-full items-center px-4">
        <EagerAnimatePresence mode="wait" initial={false} custom={direction}>
          <EagerMotionDiv
            key={currentTrack.id}
            className="flex w-auto min-w-0 items-center gap-3 md:w-3/10"
            custom={direction}
            variants={trackInfoVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={transitions.trackSwap}
          >
            {currentTrack.coverUrl ? (
              <div className="size-14 shrink-0">
                <Image src={currentTrack.coverUrl} alt="" width={56} height={56} fill radius="sm" fit="cover" />
              </div>
            ) : (
              <div className="size-14 shrink-0 rounded-sm bg-surface-dim" />
            )}
            <div className="hidden min-w-0 md:block">
              <p className="truncate text-sm font-semibold text-foreground">{currentTrack.name}</p>
              <p className="truncate text-xs text-subtle-foreground">{currentTrack.artist.join(' / ')}</p>
            </div>
          </EagerMotionDiv>
        </EagerAnimatePresence>

        <div className="flex flex-1 flex-col items-center gap-1">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handlePrev}
              disabled={currentIndex <= 0}
              className="text-subtle-foreground transition-colors hover:text-foreground disabled:opacity-30"
              aria-label={t('music.previous')}
            >
              <SkipBack className="size-5 fill-current" />
            </button>
            <button
              type="button"
              onClick={toggle}
              className="flex size-10 items-center justify-center rounded-full bg-(--player-accent) text-primary-foreground transition-transform hover:scale-105"
              style={playButtonStyle}
              aria-label={isPlaying ? t('music.pause') : t('music.play')}
            >
              {isPlaying ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={currentIndex >= playlist.length - 1}
              className="text-subtle-foreground transition-colors hover:text-foreground disabled:opacity-30"
              aria-label={t('music.next')}
            >
              <SkipForward className="size-5 fill-current" />
            </button>
          </div>

          <div className="flex w-full items-center gap-2 md:max-w-md">
            <span className="w-10 text-right text-micro text-muted-foreground">{formatTime(currentTime)}</span>
            <ProgressSlider
              value={currentTime}
              max={duration || 100}
              onChange={seek}
              accent={accent}
              className="flex-1"
              ariaLabel={t('music.progressAria')}
            />
            <span className="w-10 text-micro text-muted-foreground">{formatTime(duration)}</span>
          </div>
        </div>

        <div className="flex w-auto min-w-0 items-center justify-end gap-3 md:w-3/10">
          <div className="group/volume relative flex items-center">
            <button
              type="button"
              onClick={toggleMute}
              className="text-subtle-foreground transition-colors hover:text-foreground"
              aria-label={muted ? t('music.unmute') : t('music.mute')}
            >
              {muted || volume === 0 ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
            </button>
            <div className="pointer-events-none absolute right-1/2 bottom-full translate-x-1/2 pb-2 opacity-0 transition-opacity delay-100 duration-200 group-hover/volume:pointer-events-auto group-hover/volume:opacity-100">
              <div className="flex h-28 w-8 flex-col items-center justify-center rounded-lg bg-surface-dim p-2 shadow-lg">
                <ProgressSlider
                  value={muted ? 0 : volume}
                  max={1}
                  onChange={setVolume}
                  accent={accent}
                  orientation="vertical"
                  ariaLabel={t('music.volumeAria')}
                />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            className="text-muted-foreground transition-colors hover:text-foreground"
            aria-label={t('music.closePlayer')}
          >
            <X className="size-5" />
          </button>
        </div>
      </div>
    </div>
  )
}
