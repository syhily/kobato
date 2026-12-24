// @vitest-environment happy-dom

import type { ReactElement } from 'react'

import { seedAdminBootstrapSection, TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { QueryClientProvider, useSuspenseQuery } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'
import { installSettingsUpdateStub, type SettingsUpdateStub } from '@tests/utils/stub-settings-update'
import { Suspense } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'

import { selectAdminSection, settingsBootstrapQueryOptions } from '@/ui/settings/shell/settings-cache'
import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'

type Source = NonNullable<typeof TEST_BLOG_SETTINGS_BUNDLE.siteIdentity>
const BASE: Source = structuredClone(TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!)

function SettingsCardConsumer() {
  const { data: source } = useSuspenseQuery({
    ...settingsBootstrapQueryOptions,
    select: selectAdminSection('general'),
  })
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

function renderUi(ui: ReactElement) {
  return render(
    <QueryClientProvider client={testQueryClient}>
      {wrapWithI18n(<Suspense fallback={<div>loading</div>}>{ui}</Suspense>)}
    </QueryClientProvider>,
  )
}

describe('useSettingsCard — single query-cache source of truth', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    testQueryClient.clear()
    seedAdminBootstrapSection(testQueryClient, settingsBootstrapQueryOptions.queryKey, 'siteIdentity', {
      ...BASE,
      title: 'Hello',
      description: 'World',
    })
    stub = installSettingsUpdateStub({
      answer: (call) => ({ warnings: [], section: { ...BASE, ...call.payload, title: 'Server Merged' } }),
    })
  })

  it('propagates the save response through queryClient.setQueryData to every section subscriber', async () => {
    renderUi(<SettingsCardConsumer />)
    expect(screen.getByTestId('display-title').textContent).toBe('Hello')

    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'general', payload: { title: 'Typed' } })
    await waitFor(() => expect(screen.getByTestId('display-title').textContent).toBe('Server Merged'))
  })
})
