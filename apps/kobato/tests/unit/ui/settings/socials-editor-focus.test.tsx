// @vitest-environment happy-dom

import type { SocialsSettings } from '@kobato/api/floor/settings/types'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'
import { installSettingsUpdateStub, type SettingsUpdateStub } from '@tests/utils/stub-settings-update'
import { beforeEach, describe, expect, it } from 'vitest'

import { SocialsEditor } from '@/ui/settings/SocialsEditor'

const socials: SocialsSettings = {
  socials: [{ name: 'GitHub', network: 'github', type: 'link', link: 'https://github.com/example' }],
}

function editorElement(socials: SocialsSettings) {
  return (
    <QueryClientProvider client={testQueryClient}>
      {wrapWithI18n(<SocialsEditor socials={socials} />)}
    </QueryClientProvider>
  )
}

describe('SocialsEditor — focus retention across revalidates', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub({ answer: () => ({ warnings: [], section: socials }) })
  })

  it('keeps focus when a revalidate delivers an identical snapshot', () => {
    const { rerender } = render(editorElement(socials))

    const input = testFixture<HTMLInputElement>(screen.getByDisplayValue('https://github.com/example'))
    input.focus()
    expect(document.activeElement).toBe(input)

    rerender(editorElement(structuredClone(socials)))

    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('https://github.com/example')
  })

  it('keeps focus when the revalidate after this card’s own save lands', async () => {
    const { rerender } = render(editorElement(socials))

    const input = testFixture<HTMLInputElement>(screen.getByDisplayValue('https://github.com/example'))
    input.focus()
    fireEvent.change(input, { target: { value: 'https://github.com/exampleX' } })
    fireEvent.blur(input)
    await waitFor(() => expect(stub.commits).toHaveLength(1))

    input.focus()
    expect(document.activeElement).toBe(input)
    rerender(
      editorElement({
        socials: [{ name: 'GitHub', network: 'github', type: 'link', link: 'https://github.com/exampleX' }],
      }),
    )

    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('https://github.com/exampleX')
  })
})
