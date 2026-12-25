// @vitest-environment happy-dom

import type { ReactElement } from 'react'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'
import { installSettingsUpdateStub, type SettingsUpdateStub } from '@tests/utils/stub-settings-update'

function renderUi(ui: ReactElement) {
  return render(<QueryClientProvider client={testQueryClient}>{wrapWithI18n(ui)}</QueryClientProvider>)
}
import type { NavigationSettings } from '@kobato/api/floor/settings/types'

import { beforeEach, describe, expect, it } from 'vitest'

import { NavigationEditor } from '@/ui/settings/navigation/NavigationEditor'

const navigation: NavigationSettings = {
  navigation: {
    sideNav: [{ text: '首页', link: '/', target: '_blank' }],
    footerNav: [{ type: 'search' }],
  },
}

describe('NavigationEditor', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub({ answer: () => ({ warnings: [], section: navigation }) })
  })

  it('commits side-navigation text edits on blur with the nested payload shape', async () => {
    renderUi(<NavigationEditor navigation={navigation} socials={[]} />)

    const input = screen.getByLabelText('显示文本')
    fireEvent.change(input, { target: { value: '文章' } })
    fireEvent.blur(input)

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({
      section: 'navigation',
      payload: {
        navigation: testFixture<unknown>(
          expect.objectContaining({
            sideNav: [
              testFixture<{ text: string; link: string; target: string }>({
                text: '文章',
                link: '/',
                target: '_blank',
              }),
            ],
          }),
        ),
      },
    })
  })

  it('commits side-navigation checkbox changes immediately', async () => {
    renderUi(<NavigationEditor navigation={navigation} socials={[]} />)

    fireEvent.click(screen.getByRole('checkbox', { name: '新窗口' }))

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({
      section: 'navigation',
      payload: {
        navigation: testFixture<unknown>(
          expect.objectContaining({
            sideNav: [testFixture<{ text: string; link: string }>({ text: '首页', link: '/' })],
          }),
        ),
      },
    })
  })
})
