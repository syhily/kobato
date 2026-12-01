// @vitest-environment happy-dom

import type { ReactElement } from 'react'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/base/tests/utils/blog-settings'
import { wrapWithI18n } from '@kobato/ui/tests/utils/i18n-render'
import { fireEvent, render, screen } from '@testing-library/react'

function renderUi(ui: ReactElement) {
  return render(wrapWithI18n(<BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>{ui}</BlogSettingsProvider>))
}
import type { AnalyticsSettings } from '@kobato/api/floor/settings/types'
import type { UseFileUploadOptions } from '@kobato/ui/lib/use-file-upload'
import type { Mock } from 'vitest'

import { BlogSettingsProvider } from '@kobato/ui/lib/blog-settings-context'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

typedQueryMocks()

const hookMock = vi.hoisted(() => {
  const state: { options: UseFileUploadOptions | undefined; upload: Mock; pending: boolean } = {
    options: undefined,
    upload: vi.fn(),
    pending: false,
  }
  return state
})

const useFileUploadMod = await import('@kobato/ui/lib/use-file-upload')
vi.spyOn(useFileUploadMod, 'useFileUpload').mockImplementation(
  unsafeCast<typeof useFileUploadMod.useFileUpload>((options: UseFileUploadOptions) => {
    hookMock.options = options
    return { upload: hookMock.upload, pending: hookMock.pending }
  }),
)

afterAll(() => {
  vi.restoreAllMocks()
})

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

import { AnalyticsForm } from '@/ui/settings/AnalyticsForm'

const analytics: AnalyticsSettings = {
  analytics: { trackAdmin: false, keepBotRows: false, geoipAutoUpdate: true },
}

function options(): UseFileUploadOptions {
  if (!hookMock.options) {
    throw new Error('useFileUpload was not called')
  }
  return hookMock.options
}

describe('AnalyticsForm MaxMind upload wiring', () => {
  beforeEach(() => {
    hookMock.options = undefined
    hookMock.upload.mockReset()
    hookMock.upload.mockResolvedValue(true)
    hookMock.pending = false
  })

  it('hands the MaxMind row the shared upload options', () => {
    renderUi(<AnalyticsForm analytics={analytics} />)
    const opts = options()
    expect(opts.submit).toEqual(expect.any(Function))
    expect(opts.fields).toBeUndefined()
    expect(opts.accept).toEqual(['.mmdb'])
    expect(opts.maxBytes).toBe(100 * 1024 * 1024)
    expect(opts.messages?.invalidType).toEqual({
      title: '文件类型错误',
      description: '仅支持 .mmdb 格式的 MaxMind 数据库文件',
    })
    expect(opts.messages?.tooLarge?.(new File([new Uint8Array(1)], 'x.mmdb'))).toEqual({
      title: '文件过大',
      description: 'MaxMind 数据库文件大小上限为 100 MB',
    })
    expect(opts.messages?.success).toBe('MaxMind 数据库已上传')
  })

  it('sends the selected file through the choreography', () => {
    renderUi(<AnalyticsForm analytics={analytics} />)
    const file = new File([new Uint8Array(8)], 'GeoLite2-City.mmdb')
    fireEvent.change(screen.getByLabelText('选择 MaxMind 数据库文件'), { target: { files: [file] } })
    expect(hookMock.upload).toHaveBeenCalledWith(file)
  })

  it('disables the button and shows progress copy while pending', () => {
    hookMock.pending = true
    renderUi(<AnalyticsForm analytics={analytics} />)
    expect(screen.getByRole('button', { name: '上传中…' })).toBeDisabled()
  })
})
