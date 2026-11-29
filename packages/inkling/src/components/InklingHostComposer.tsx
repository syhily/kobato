import type { InklingComposerProps } from '@kobato/inkling/components/InklingComposerBase'
import type { InklingLabelsInput } from '@kobato/inkling/labels/inkling-labels'

import { toEmojiLocale } from '@kobato/api/floor/i18n/locales'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import { useI18n } from '@kobato/ui/lib/I18nProvider'
import { useTheme } from '@kobato/ui/lib/ThemeProvider'

export interface InklingHostComposerProps extends Omit<
  InklingComposerProps,
  'labels' | 'darkMode' | 'wordCountLanguage' | 'emojiLocale'
> {
  labels?: InklingLabelsInput
}

const InklingHostComposer = ({ labels, ...props }: InklingHostComposerProps) => {
  const { locale } = useI18n()
  const { resolvedTheme } = useTheme()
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
