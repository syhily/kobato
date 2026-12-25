import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { useInklingI18n, useInklingTheme } from '@kobato/sdk/context/InklingHostContext'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { InklingHostBridge } from '@kobato/sdk/document/InklingHostBridge'
import { ThemeProvider } from '@kobato/sdk/document/ThemeProvider'
import { stubMatchMedia } from '@kobato/sdk/tests/utils/stub-match-media'
import { screen, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

const uiMessagesEnUS = uiMessagesFor('en-US')
const uiMessagesZhCN = uiMessagesFor('zh-CN')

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
