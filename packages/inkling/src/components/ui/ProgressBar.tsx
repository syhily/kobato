import type { CSSProperties } from 'react'
export interface ProgressBarProps {
  progress?: number
  style?: CSSProperties
  bgStyle?: 'transparent' | 'default'
}

export function ProgressBar({ progress, style, bgStyle = 'default' }: ProgressBarProps) {
  const progressStyle: { [key: `--${string}`]: string } | CSSProperties | undefined = style ?? {
    '--progress': `${progress?.toFixed(0) ?? '0'}%`,
  }

  return (
    <div
      className={`h-1 w-full ${bgStyle === 'transparent' ? 'bg-transparent' : 'bg-grey-200 dark:bg-grey-800'}`}
      role="progressbar"
    >
      <div
        className={`h-full bg-green transition-all duration-300 ${style ? '' : 'w-(--progress)'}`}
        style={progressStyle}
      />
    </div>
  )
}
