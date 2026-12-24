import PlayIcon from '@kobato/inkling/assets/icons/inkling-play.svg?react'
import UnmuteIcon from '@kobato/inkling/assets/icons/inkling-unmute.svg?react'

interface MediaPlayerProps {
  duration?: string
  theme?: 'light' | 'dark'
}

export function MediaPlayer({ duration, theme }: MediaPlayerProps) {
  return (
    <div className="mt-auto flex w-full items-center py-2">
      <PlayIcon className={`mr-2 size-3.5 ${theme === 'light' ? 'fill-white' : 'fill-black dark:fill-white'}`} />
      <div
        className={`mb-hairline font-sans text-sm font-medium ${theme === 'light' ? 'text-white/60' : 'text-black/50 dark:text-white/50'} `}
      >
        <span className={theme === 'light' ? 'text-white' : 'text-black dark:text-white'}>0:00 </span>/{' '}
        <span data-testid="media-duration">{duration}</span>
      </div>
      <div
        className={`relative mx-2 h-1 grow rounded ${theme === 'light' ? 'bg-white/40' : 'bg-grey/30 dark:bg-white/40'}`}
      >
        <span className="absolute -top-1.5 left-0 size-4 rounded-full border border-grey/50 bg-white shadow"></span>
      </div>
      <button
        className={`mr-4 mb-hairline px-1 font-sans text-sm font-medium ${theme === 'light' ? 'text-white' : 'text-current'}`}
        type="button"
      >
        1&#215;
      </button>
      <button type="button">
        <UnmuteIcon className={theme === 'light' ? 'fill-white' : 'fill-black dark:fill-black'} />
      </button>
      <div
        className={`relative ml-1 h-1 w-20 rounded ${theme === 'light' ? 'bg-white/40' : 'bg-grey/30 dark:bg-white/40'}`}
      >
        <div
          className={`absolute left-0 h-1 w-scrub-fill rounded ${theme === 'light' ? 'bg-white' : 'bg-black dark:bg-white'}`}
        ></div>
        <span className="absolute -top-1.5 left-scrub-knob size-4 rounded-full border border-grey/50 bg-white shadow"></span>
      </div>
    </div>
  )
}
