// @vitest-environment happy-dom

import type { ReactElement } from 'react'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { wrapWithI18n } from '@kobato/ui/tests/utils/i18n-render'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

function renderUi(ui: ReactElement) {
  return render(wrapWithI18n(ui))
}
import type { NavigationSettings } from '@kobato/api/floor/settings/types'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { NavigationEditor } from '@/ui/settings/navigation/NavigationEditor'

const commit = vi.fn()

const settingsMutation = await import('@/ui/settings/use-settings-mutation')
vi.spyOn(settingsMutation, 'useSettingsMutation').mockImplementation(() => ({
  commit,
  resetStatus: vi.fn(),
  revalidate: vi.fn(),
  isPending: false,
  status: 'idle',
}))

afterAll(() => {
  vi.restoreAllMocks()
})

const navigation: NavigationSettings = {
  navigation: {
    sideNav: [{ text: '首页', link: '/', target: '_blank' }],
    footerNav: [{ type: 'search' }],
  },
}

describe('NavigationEditor', () => {
  beforeEach(() => {
    commit.mockReset()
    commit.mockResolvedValue({ ok: true, section: navigation })
  })

  it('commits side-navigation text edits on blur with the nested payload shape', async () => {
    renderUi(<NavigationEditor navigation={navigation} socials={[]} />)

    const input = screen.getByLabelText('显示文本')
    fireEvent.change(input, { target: { value: '文章' } })
    fireEvent.blur(input)

    await waitFor(() => expect(commit).toHaveBeenCalledOnce())
    expect(commit).toHaveBeenCalledWith(
      'navigation',
      expect.objectContaining({
        navigation: unsafeCast<unknown>(
          expect.objectContaining({
            sideNav: [
              unsafeCast<{ text: string; link: string; target: string }>({ text: '文章', link: '/', target: '_blank' }),
            ],
          }),
        ),
      }),
    )
  })

  it('commits side-navigation checkbox changes immediately', async () => {
    renderUi(<NavigationEditor navigation={navigation} socials={[]} />)

    fireEvent.click(screen.getByRole('checkbox', { name: '新窗口' }))

    await waitFor(() => expect(commit).toHaveBeenCalledOnce())
    expect(commit).toHaveBeenCalledWith(
      'navigation',
      expect.objectContaining({
        navigation: unsafeCast<unknown>(
          expect.objectContaining({
            sideNav: [unsafeCast<{ text: string; link: string }>({ text: '首页', link: '/' })],
          }),
        ),
      }),
    )
  })
})
