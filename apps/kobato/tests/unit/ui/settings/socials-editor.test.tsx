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
import type { SocialsSettings } from '@kobato/api/floor/settings/types'

import { beforeEach, describe, expect, it } from 'vitest'

import { SocialsEditor } from '@/ui/settings/SocialsEditor'

const socials: SocialsSettings = {
  socials: [{ name: 'GitHub', network: 'github', type: 'link', link: 'https://github.com/example' }],
}

describe('SocialsEditor', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub({ answer: () => ({ warnings: [], section: socials }) })
  })

  it('commits social-link edits on blur with the section payload shape', async () => {
    renderUi(<SocialsEditor socials={socials} />)

    const input = screen.getByDisplayValue('https://github.com/example')
    fireEvent.change(input, { target: { value: 'https://github.com/updated' } })
    fireEvent.blur(input)

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({
      section: 'socials',
      payload: {
        socials: testFixture<unknown>(
          expect.arrayContaining([
            testFixture<{ network: string; link: string }>(
              expect.objectContaining({ network: 'github', link: 'https://github.com/updated' }),
            ),
          ]),
        ),
      },
    })
  })
})
