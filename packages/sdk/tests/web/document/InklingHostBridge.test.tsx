import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { uiMessagesZhCN } from '@kobato/api/floor/i18n/messages/ui/zh-CN'
import { screen, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useInklingI18n, useInklingTheme } from '../../../src/context/InklingHostContext'
import { I18nProvider } from '../../../src/document/I18nProvider'
import { InklingHostBridge } from '../../../src/document/InklingHostBridge'
import { ThemeProvider } from '../../../src/document/ThemeProvider'
import { stubMatchMedia } from '../../utils/stub-match-media'

function Probe() {
  const { locale, t } = useInklingI18n()
  const { resolvedTheme } = useInklingTheme()
  return <output data-testid="probe">{`${locale}:${resolvedTheme}:${t('public.music.play')}`}</output>
}

function renderBridge(options: { locale?: 'zh-CN' | 'en-US' } = {}) {
  stubMatchMedia()
  const locale = options.locale ?? 'zh-CN'
  return render(
    <I18nProvider locale={locale} messages={locale === 'en-US' ? uiMessagesEnUS : uiMessagesZhCN}>
      <ThemeProvider>
        <InklingHostBridge>
          <Probe />
        </InklingHostBridge>
      </ThemeProvider>
    </I18nProvider>,
  )
}

describe('InklingHostBridge', () => {
  it('feeds inkling the ui locale, translator, and resolved theme', () => {
    renderBridge()
    expect(screen.getByTestId('probe').textContent).toBe('zh-CN:light:播放')
  })

  it('follows the ui locale switch', () => {
    renderBridge({ locale: 'en-US' })
    expect(screen.getByTestId('probe').textContent).toBe('en-US:light:Play')
  })
})
