import { useMediaQuery } from '@kobato/sdk/cards/use-media-query'
import { EagerMotionDiv } from '@kobato/sdk/document/motion-elements'

const BAR_HEIGHTS = [3, 14, 3] as const
const BAR_BASES = [3, 2, 4] as const

export function Equalizer({ color = 'var(--primary)' }: { color?: string }) {
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const containerStyle: { [key: `--${string}`]: string } = { '--eq-color': color }
  return (
    <div className="flex items-end gap-0.5 text-(--eq-color)" style={containerStyle}>
      {[0, 1, 2].map((i) => {
        const barStyle: { [key: `--${string}`]: string } = { '--eq-h': `${BAR_HEIGHTS[i]}px` }
        return prefersReducedMotion ? (
          <div key={i} className="h-(--eq-h) w-0.5 rounded-sm" style={barStyle} />
        ) : (
          <EagerMotionDiv
            key={i}
            className="h-(--eq-h) w-0.5 rounded-sm"
            style={barStyle}
            animate={{ height: [BAR_BASES[i], BAR_HEIGHTS[i], BAR_BASES[i]] }}
            transition={{ repeat: Infinity, duration: 0.8, ease: 'easeInOut', delay: i * 0.1 }}
          />
        )
      })}
    </div>
  )
}
