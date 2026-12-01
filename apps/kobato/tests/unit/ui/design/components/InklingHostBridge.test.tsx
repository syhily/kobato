// @vitest-environment happy-dom
import { useInklingI18n, useInklingTheme } from '@kobato/sdk/context/InklingHostContext'
import { screen } from '@testing-library/react'
import { renderWithI18n } from '@tests/utils/i18n-render'
import { describe, expect, it } from 'vitest'

import { InklingHostBridge } from '@/ui/design/components/InklingHostBridge'
import { ThemeProvider } from '@/ui/design/lib/ThemeProvider'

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
