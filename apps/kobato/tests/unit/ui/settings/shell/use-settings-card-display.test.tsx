// @vitest-environment happy-dom

import type { ReactElement } from 'react'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'
import { installSettingsUpdateStub, type SettingsUpdateStub } from '@tests/utils/stub-settings-update'

function renderUi(ui: ReactElement) {
  return render(<QueryClientProvider client={testQueryClient}>{wrapWithI18n(ui)}</QueryClientProvider>)
}
import { beforeEach, describe, expect, it } from 'vitest'

import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'

type Source = NonNullable<typeof TEST_BLOG_SETTINGS_BUNDLE.siteIdentity>
const BASE: Source = structuredClone(TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!)

function Harness({ source }: { source: Source }) {
  const { form, save, display } = useSettingsCard({
    section: 'general',
    source,
    toState: (s) => ({ title: s.title }),
    fromState: (state) => ({ title: state.title }),
  })
  return (
    <div>
      <output data-testid="display-title">{display.title}</output>
      <button
        type="button"
        onClick={() => {
          form.setValue('title', 'Typed', { shouldDirty: true })
          void save()
        }}
      >
        save
      </button>
    </div>
  )
}

describe('useSettingsCard — response-authoritative display', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub({
      answer: (call) => ({ warnings: [], section: { ...BASE, ...call.payload, title: 'Server Merged' } }),
    })
  })

  it('adopts the save response as the new display baseline (no client-side projection)', async () => {
    renderUi(<Harness source={{ ...BASE, title: 'Hello', description: 'World' }} />)
    expect(screen.getByTestId('display-title').textContent).toBe('Hello')

    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'general', payload: { title: 'Typed' } })
    await waitFor(() => expect(screen.getByTestId('display-title').textContent).toBe('Server Merged'))
  })
})
