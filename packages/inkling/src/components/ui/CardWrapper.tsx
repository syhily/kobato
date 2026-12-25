import type { CardWidth } from '@kobato/document/nodes/base/utils/card-widths'

import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { interpolateLabel } from '@kobato/inkling/labels/inkling-labels'
import { type ComponentType, type SVGProps, type ReactNode, forwardRef } from 'react'
const CARD_WIDTH_CLASSES: Partial<Record<CardWidth, string>> = {
  wide: [
    'w-[calc(75vw-var(--inkling-breakout-adjustment-with-fallback)+0.125rem)] mx-[calc(50%-(50vw-var(--inkling-breakout-adjustment-with-fallback))-0.5rem)] min-w-[calc(100%+2.25rem)] translate-x-[calc(50vw-50%+0.5rem-var(--inkling-breakout-adjustment-with-fallback))]',
    'md:min-w-[calc(100%+6.25rem)]',
    'lg:min-w-[calc(100%+11.25rem)]',
  ].join(' '),
  full: 'inset-x-[-0.0625rem] mx-[calc(50%-50vw)] w-[calc(100vw+0.125rem)] lg:mx-[calc(50%-50vw+(var(--inkling-breakout-adjustment-with-fallback)/2))] lg:w-[calc(100vw-var(--inkling-breakout-adjustment-with-fallback)+0.125rem)]',
}

interface CardWrapperProps {
  cardType?: string
  cardWidth?: CardWidth
  IndicatorIcon?: ComponentType<SVGProps<SVGSVGElement>>
  isDragging?: boolean
  isEditing?: boolean
  isSelected?: boolean
  wrapperStyle?: string
  children?: ReactNode
}

export const CardWrapper = forwardRef<HTMLDivElement, CardWrapperProps>(
  (
    { cardType, cardWidth = 'regular', IndicatorIcon, isDragging, isEditing, isSelected, wrapperStyle, children },
    ref,
  ) => {
    const labels = useInklingLabels()

    const wrapperClass = () => {
      if (wrapperStyle === 'wide' && (isEditing || isSelected)) {
        return '!-mx-3 !px-3'
      } else if (wrapperStyle === 'code-card' && isEditing) {
        return '-mx-6'
      } else if (wrapperStyle === 'wide') {
        return 'hover:-mx-3 hover:px-3'
      }
      return 'border'
    }

    const className = [
      'relative border-transparent caret-grey-800',
      isSelected ? 'z-20' : 'z-10',
      isSelected && !isDragging ? 'shadow-[0_0_0_0.125rem] shadow-green' : '',
      !isSelected && !isDragging ? 'hover:shadow-[0_0_0_0.0625rem] hover:shadow-green' : '',
      CARD_WIDTH_CLASSES[cardWidth] || '',
      wrapperClass(),
    ].join(' ')

    let indicatorIcon: ReactNode = null
    if (IndicatorIcon) {
      indicatorIcon = (
        <div className="sticky top-0 lg:top-8">
          <IndicatorIcon
            aria-label={interpolateLabel(labels['aria.indicator'], { cardType: cardType ?? '' })}
            className="absolute top-1.5 -left-15 size-5 text-grey"
          />
        </div>
      )
    }

    return (
      <>
        {indicatorIcon}
        <div
          ref={ref}
          className={className}
          data-inkling-card={cardType}
          data-inkling-card-editing={isEditing}
          data-inkling-card-selected={isSelected}
        >
          {children}
        </div>
      </>
    )
  },
)

CardWrapper.displayName = 'CardWrapper'
