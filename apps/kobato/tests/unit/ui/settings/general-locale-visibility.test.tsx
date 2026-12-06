import { LOCALE_DISPLAY_NAMES, SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
// @vitest-environment happy-dom
import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'
import { describe, expect, it } from 'vitest'

import { I18N_SETTINGS_ENABLED } from '@/ui/settings/feature-flags'
import { GeneralForm } from '@/ui/settings/general/GeneralForm'
import { SettingsFlushProvider } from '@/ui/settings/shell/SettingsFlushProvider'

const siteIdentity = TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!

describe('General locale selector — released surface', () => {
  it('has the release flag switched on', () => {
    expect(I18N_SETTINGS_ENABLED).toBe(true)
  })

  it('renders the language selector with every supported locale on offer', async () => {
    render(
      <QueryClientProvider client={testQueryClient}>
        {wrapWithI18n(
          <SettingsFlushProvider>
            <GeneralForm siteIdentity={siteIdentity} timeZones={['Asia/Shanghai']} />
          </SettingsFlushProvider>,
        )}
      </QueryClientProvider>,
    )

    const trigger = document.getElementById('general-locale')
    expect(trigger).not.toBeNull()
    expect(trigger!.textContent).toContain(LOCALE_DISPLAY_NAMES[siteIdentity.locale])

    fireEvent.click(trigger!)
    await waitFor(() => expect(screen.getAllByRole('option').length).toBe(SUPPORTED_LOCALES.length))
    for (const locale of SUPPORTED_LOCALES) {
      expect(screen.getByRole('option', { name: LOCALE_DISPLAY_NAMES[locale] })).toBeInTheDocument()
    }
  })
})
