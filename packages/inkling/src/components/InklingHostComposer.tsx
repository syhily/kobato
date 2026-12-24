import { toEmojiLocale } from '@kobato/api/floor/i18n/locales'
import { useInklingI18n, useInklingTheme } from '@kobato/sdk/context/InklingHostContext'

import type { InklingLabelsInput } from '../labels/inkling-labels'
import type { InklingComposerProps } from './InklingComposerBase'

import InklingComposerBase from './InklingComposerBase'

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
