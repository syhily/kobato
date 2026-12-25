import { readStorageJson, writeStorageJson } from '@kobato/api/floor/utils/storage-json'
import { useMediaQuery } from '@kobato/sdk/cards/use-media-query'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { EagerAnimatePresence, EagerMotionDiv } from '@kobato/sdk/document/motion-elements'
import { Image } from '@kobato/sdk/document/ui/image'
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, X, ChevronUp, ChevronDown } from 'lucide-react'
import {
  type MouseEvent as ReactMouseEvent,
  type TouchEvent as ReactTouchEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useLocation } from 'react-router'
import z from 'zod'

import { formatTime } from '@/ui/music/player/format-time'
import { useMusicPlayerActions, useMusicPlayerState, useMusicPlayerTime } from '@/ui/music/player/music-player-context'
import { ProgressSlider } from '@/ui/music/player/ProgressSlider'

const STORAGE_KEY = 'kobato-admin-player-pos'

interface PlayerPosition {
  x: number
  y: number
}

const playerPositionSchema = z.object({ x: z.number(), y: z.number() })

function loadPosition(): PlayerPosition {
  if (typeof window === 'undefined') {
    return { x: 0, y: 0 }
  }
  return readStorageJson(window.localStorage, STORAGE_KEY, playerPositionSchema) ?? { x: 0, y: 0 }
}

function savePosition(pos: PlayerPosition) {
  if (typeof window !== 'undefined') {
    writeStorageJson(window.localStorage, STORAGE_KEY, pos)
  }
}

export function AdminMusicPlayerFloat() {
  const { t } = useI18n()
  const location = useLocation()
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const isMusicPage = location.pathname.startsWith('/admin/library/music')
  const { currentTrack, isPlaying, duration, volume, muted, extractedColor, playlist, currentIndex } =
    useMusicPlayerState()
  const currentTime = useMusicPlayerTime()
  const { toggle, seek, setVolume, toggleMute, close, playIndex } = useMusicPlayerActions()

  const [expanded, setExpanded] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [offset, setOffset] = useState<PlayerPosition>({ x: 0, y: 0 })
  const [position, setPosition] = useState<PlayerPosition>(() => loadPosition())
  const containerRef = useRef<HTMLDivElement>(null)

  const visible = currentTrack !== null && !isMusicPage

  const handleDragStart = useCallback((e: ReactMouseEvent | ReactTouchEvent) => {
    setDragging(true)
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY
    const el = containerRef.current
    if (el) {
      const rect = el.getBoundingClientRect()
      setOffset({ x: clientX - rect.left, y: clientY - rect.top })
    }
  }, [])

  const stopPropagation = useCallback((e: ReactMouseEvent | ReactTouchEvent) => {
    e.stopPropagation()
  }, [])

  useEffect(() => {
    if (!dragging) {
      return
    }

    const handleMove = (e: globalThis.MouseEvent | globalThis.TouchEvent) => {
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY
      const vw = window.innerWidth
      const vh = window.innerHeight
      const el = containerRef.current
      const w = el?.offsetWidth ?? 280
      const h = el?.offsetHeight ?? 56

      let x = clientX - offset.x
      let y = clientY - offset.y
      x = Math.max(0, Math.min(x, vw - w))
      y = Math.max(0, Math.min(y, vh - h))
      setPosition({ x, y })
    }

    const handleEnd = () => {
      setDragging(false)
      savePosition(position)
    }

    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleEnd)
    window.addEventListener('touchmove', handleMove, { passive: false })
    window.addEventListener('touchend', handleEnd)

    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleEnd)
      window.removeEventListener('touchmove', handleMove)
      window.removeEventListener('touchend', handleEnd)
    }
  }, [dragging, offset, position])

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      playIndex(currentIndex - 1)
    }
  }, [currentIndex, playIndex])

  const handleNext = useCallback(() => {
    if (currentIndex < playlist.length - 1) {
      playIndex(currentIndex + 1)
    }
  }, [currentIndex, playlist.length, playIndex])

  const accent = extractedColor ?? 'var(--primary)'
  const accentStyle: { [key: `--${string}`]: string } = { '--player-accent': accent }
  const positionStyle: { [key: `--${string}`]: string | undefined } = {
    '--player-x': position.x ? `${position.x}px` : undefined,
    '--player-y': position.y ? `${position.y}px` : undefined,
    '--player-dock': 'calc(var(--mobile-navbar-height) + 0.5rem)',
  }

  if (!visible) {
    return null
  }

  return (
    <div
      ref={containerRef}
      onMouseDown={handleDragStart}
      onTouchStart={handleDragStart}
      className={cn(
        'fixed z-50 select-none',
        position.x ? 'right-auto left-(--player-x)' : 'right-2 left-auto md:right-4',
        position.y ? 'top-(--player-y) bottom-auto' : 'top-auto bottom-(--player-dock) md:bottom-4',
        expanded ? 'w-80' : 'w-auto',
        dragging && 'cursor-grabbing',
        !dragging && 'cursor-grab',
      )}
      style={positionStyle}
    >
      <EagerAnimatePresence mode="wait">
        {!expanded ? (
          <EagerMotionDiv
            key="collapsed"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className={cn(
              'flex h-14 items-center gap-2 rounded-full',
              'bg-canvas/80 shadow-xl ring-1 ring-border-strong backdrop-blur-2xl',
              'w-56 pr-4 pl-1',
            )}
          >
            <div className="relative shrink-0">
              {currentTrack.coverUrl ? (
                <EagerMotionDiv
                  className="size-10 overflow-hidden rounded-full"
                  animate={isPlaying && !prefersReducedMotion ? { rotate: 360 } : { rotate: 0 }}
                  transition={
                    isPlaying && !prefersReducedMotion
                      ? { repeat: Infinity, duration: 6, ease: 'linear' }
                      : { duration: 0.3 }
                  }
                >
                  <Image src={currentTrack.coverUrl} alt="" width={40} height={40} fill radius="full" fit="cover" />
                </EagerMotionDiv>
              ) : (
                <div className="size-10 rounded-full bg-surface-dim" />
              )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col justify-center">
              <p className="truncate text-xs font-medium text-foreground">{currentTrack.name}</p>
              <p className="truncate text-nano text-muted-foreground">{currentTrack.artist.join(' / ')}</p>
            </div>

            <button
              type="button"
              onClick={toggle}
              onMouseDown={stopPropagation}
              onTouchStart={stopPropagation}
              className="ml-1 shrink-0 text-subtle-foreground transition-colors hover:text-foreground"
              aria-label={isPlaying ? t('music.pause') : t('music.play')}
            >
              {isPlaying ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
            </button>

            <button
              type="button"
              onClick={() => setExpanded(true)}
              onMouseDown={stopPropagation}
              onTouchStart={stopPropagation}
              className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
              aria-label={t('music.expandPlayer')}
            >
              <ChevronUp className="size-4" />
            </button>
          </EagerMotionDiv>
        ) : (
          <EagerMotionDiv
            key="expanded"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className={cn(
              'flex flex-col gap-3 rounded-2xl p-4',
              'bg-canvas/80 shadow-xl ring-1 ring-border-strong backdrop-blur-2xl',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">{t('music.nowPlaying')}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  onMouseDown={stopPropagation}
                  onTouchStart={stopPropagation}
                  className="text-muted-foreground transition-colors hover:text-foreground"
                  aria-label={t('music.collapsePlayer')}
                >
                  <ChevronDown className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={close}
                  onMouseDown={stopPropagation}
                  onTouchStart={stopPropagation}
                  className="text-muted-foreground transition-colors hover:text-foreground"
                  aria-label={t('music.closePlayer')}
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {currentTrack.coverUrl ? (
                <div className="size-20">
                  <Image
                    src={currentTrack.coverUrl}
                    alt=""
                    width={80}
                    height={80}
                    fill
                    radius="lg"
                    fit="cover"
                    shadow="lg"
                  />
                </div>
              ) : (
                <div className="size-20 rounded-lg bg-surface-dim" />
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{currentTrack.name}</p>
                <p className="truncate text-xs text-subtle-foreground">{currentTrack.artist.join(' / ')}</p>
                <p className="truncate text-xs text-muted-foreground">{currentTrack.album}</p>
              </div>
            </div>

            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={handlePrev}
                onMouseDown={stopPropagation}
                onTouchStart={stopPropagation}
                disabled={currentIndex <= 0}
                className="text-subtle-foreground transition-colors hover:text-foreground disabled:opacity-30"
                aria-label={t('music.previous')}
              >
                <SkipBack className="size-5 fill-current" />
              </button>
              <button
                type="button"
                onClick={toggle}
                onMouseDown={stopPropagation}
                onTouchStart={stopPropagation}
                className="flex size-12 items-center justify-center rounded-full bg-(--player-accent) text-primary-foreground transition-transform hover:scale-105"
                style={accentStyle}
                aria-label={isPlaying ? t('music.pause') : t('music.play')}
              >
                {isPlaying ? <Pause className="size-6 fill-current" /> : <Play className="size-6 fill-current" />}
              </button>
              <button
                type="button"
                onClick={handleNext}
                onMouseDown={stopPropagation}
                onTouchStart={stopPropagation}
                disabled={currentIndex >= playlist.length - 1}
                className="text-subtle-foreground transition-colors hover:text-foreground disabled:opacity-30"
                aria-label={t('music.next')}
              >
                <SkipForward className="size-5 fill-current" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-9 text-right text-nano text-muted-foreground">{formatTime(currentTime)}</span>
              <ProgressSlider
                value={currentTime}
                max={duration || 100}
                onChange={seek}
                accent={accent}
                className="flex-1"
                ariaLabel={t('music.progressAria')}
              />
              <span className="w-9 text-nano text-muted-foreground">{formatTime(duration)}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMute}
                onMouseDown={stopPropagation}
                onTouchStart={stopPropagation}
                className="text-subtle-foreground transition-colors hover:text-foreground"
                aria-label={muted ? t('music.unmute') : t('music.mute')}
              >
                {muted || volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
              </button>
              <ProgressSlider
                value={muted ? 0 : volume}
                max={1}
                onChange={setVolume}
                accent={accent}
                className="flex-1"
                ariaLabel={t('music.volumeAria')}
              />
            </div>
          </EagerMotionDiv>
        )}
      </EagerAnimatePresence>
    </div>
  )
}
