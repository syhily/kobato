import { useInklingI18n, useInklingTheme } from '@kobato/inkling/context/InklingHostContext'
import { InklingHostBridge } from '@kobato/ui/components/InklingHostBridge'
import { ThemeProvider } from '@kobato/ui/lib/ThemeProvider'
import { renderWithI18n } from '@kobato/ui/tests/utils/i18n-render'
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

function Probe() {
  const { locale, t } = useInklingI18n()
  const { resolvedTheme } = useInklingTheme()
  return <output data-testid="probe">{`${locale}:${resolvedTheme}:${t('public.music.play')}`}</output>
}

function renderBridge(options: Parameters<typeof renderWithI18n>[1] = {}) {
  return renderWithI18n(
    <ThemeProvider>
      <InklingHostBridge>
        <Probe />
      </InklingHostBridge>
    </ThemeProvider>,
    options,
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
