import type { InklingComposerProps } from '@kobato/inkling/components/InklingComposerBase'
import type { InklingLabelsInput } from '@kobato/inkling/labels/inkling-labels'

import { toEmojiLocale } from '@kobato/api/floor/i18n/locales'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import { useInklingI18n, useInklingTheme } from '@kobato/inkling/context/InklingHostContext'

export interface InklingHostComposerProps extends Omit<
  InklingComposerProps,
  'labels' | 'darkMode' | 'wordCountLanguage' | 'emojiLocale'
> {
  labels?: InklingLabelsInput
}

const InklingHostComposer = ({ labels, ...props }: InklingHostComposerProps) => {
  const { locale } = useInklingI18n()
  const { resolvedTheme } = useInklingTheme()
  return (
    <InklingComposerBase
      {...props}
      labels={labels}
      wordCountLanguage={locale}
      emojiLocale={toEmojiLocale(locale)}
      darkMode={resolvedTheme === 'dark'}
    />
  )
}

export default InklingHostComposer
