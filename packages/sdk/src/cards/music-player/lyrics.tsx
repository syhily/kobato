import { parseLrc } from '@kobato/sdk/cards/music-player/lrc'
import { cn } from 'cn'
import { useEffect, useMemo, useRef } from 'react'

type LyricsPanelProps = {
  lrc: string
  currentTime: number
  onSeek: (second: number) => void
}

export function LyricsPanel({ lrc, currentTime, onSeek }: LyricsPanelProps) {
  const lines = useMemo(() => parseLrc(lrc), [lrc])
  const containerRef = useRef<HTMLDivElement>(null)

  const currentIndex = useMemo(() => {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (currentTime >= lines[i][0]) {
        return i
      }
    }
    return -1
  }, [currentTime, lines])

  useEffect(() => {
    const container = containerRef.current
    if (currentIndex < 0 || !container) {
      return
    }
    const active = container.children[currentIndex]
    if (!active) {
      return
    }
    const top =
      active.getBoundingClientRect().top -
      container.getBoundingClientRect().top +
      container.scrollTop -
      container.clientHeight / 2 +
      active.clientHeight / 2
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ top, behavior: 'smooth' })
    } else {
      container.scrollTop = top
    }
  }, [currentIndex])

  if (lines.length === 0) {
    return null
  }

  return (
    <div
      ref={containerRef}
      className="max-h-44 overflow-y-auto scroll-smooth border-t border-border-strong mask-fade-y px-4 py-3"
    >
      {lines.map(([time, text], index) => (
        <button
          key={`${time}-${text.slice(0, 20)}`}
          type="button"
          className={cn(
            'block w-full cursor-pointer py-0.5 text-center text-sm leading-6 transition-colors duration-300',
            index === currentIndex ? 'font-medium text-primary' : 'text-muted-foreground hover:text-body-foreground',
          )}
          onClick={(event) => {
            event.stopPropagation()
            onSeek(time + 0.01)
          }}
        >
          {text === '' ? ' ' : text}
        </button>
      ))}
    </div>
  )
}
