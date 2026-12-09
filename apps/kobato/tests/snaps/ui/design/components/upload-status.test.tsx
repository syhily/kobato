// @vitest-environment happy-dom
import type { UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'

import { formatBytes } from '@kobato/api/floor/settings/format'
import { parseFragment, renderToHtml, stableHtml } from '@tests/utils/render'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UploadStatus } from '@/ui/design/components/upload-status'

const ALL_ACTIONS = {
  pause: () => undefined,
  resume: () => undefined,
  cancel: () => undefined,
  retry: () => undefined,
  discard: () => undefined,
}

function state(overrides: Partial<UploadState> = {}): UploadState {
  return {
    phase: 'uploading',
    fileName: 'backup.zip',
    totalBytes: 10240,
    sentBytes: 4096,
    percent: 40,
    attempt: 0,
    retryAt: null,
    bytesPerSecond: null,
    reloadResumable: false,
    uploadId: null,
    error: null,
    ...overrides,
  }
}

function record(overrides: Partial<StoredUploadRecord> = {}): StoredUploadRecord {
  return {
    v: 1,
    scope: 'admin',
    key: 'backup:restore',
    ticket: {
      id: '0b6d6b6e-0000-4000-8000-000000000000',
      uploadUrl: '/rpc/tus/admin/0b6d6b6e',
      chunkSize: 1048576,
      expiresAt: '2026-03-02T12:00:00.000Z',
    },
    fileFacts: { name: 'backup.zip', type: 'application/zip', size: 10240, lastModified: 1772000000000 },
    intent: { kind: 'backup' },
    sentBytes: 5120,
    createdAt: '2026-03-01T12:00:00.000Z',
    ...overrides,
  }
}

type UploadStatusProps = Parameters<typeof UploadStatus>[0]
type UploadStatusActions = UploadStatusProps['actions']

function render(
  actions: UploadStatusActions,
  state: UploadState | null,
  pending?: readonly StoredUploadRecord[],
): string {
  return stableHtml(renderToHtml(<UploadStatus actions={actions} density="inline" pending={pending} state={state} />))
}

function buttonLabels(fragment: ParentNode): string[] {
  return [...fragment.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '')
}

function structureOf(container: Element): string[] {
  return Array.from(container.children, (child) => child.getAttribute('data-slot') ?? child.tagName.toLowerCase())
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-03-01T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('snapshot: UploadStatus phases', () => {
  it('renders nothing for a null state without pending records', () => {
    expect(render(ALL_ACTIONS, null)).toBe('')
    expect(render(ALL_ACTIONS, null, [])).toBe('')
  })

  it('shows the preparing label on an indeterminate bar with only cancel', () => {
    const fragment = parseFragment(render(ALL_ACTIONS, state({ phase: 'preparing' })))
    expect(fragment.querySelector('[role="status"]')!.textContent).toBe('准备中…')
    expect(fragment.querySelector('progress')!.hasAttribute('value')).toBe(false)
    expect(buttonLabels(fragment)).toEqual(['取消'])
  })

  it('shows the uploading label on a determinate bar with pause and cancel, and the speed', () => {
    const fragment = parseFragment(render(ALL_ACTIONS, state({ phase: 'uploading', bytesPerSecond: 2048 })))
    const live = fragment.querySelector('[role="status"]')!
    expect(live.textContent).toBe('上传中…')
    expect(fragment.querySelector('progress')!.getAttribute('value')).toBe('40')
    expect(fragment.textContent).toContain(`${formatBytes(2048, { locale: 'zh-CN' })}/秒`)
    expect(buttonLabels(fragment)).toEqual(['暂停', '取消'])
  })

  it('keeps the retrying countdown outside the empty live region', () => {
    const fragment = parseFragment(
      render(ALL_ACTIONS, state({ phase: 'retrying', attempt: 1, retryAt: Date.now() + 3000 })),
    )
    const live = fragment.querySelector('[role="status"]')!
    expect(live.textContent).toBe('')
    expect(live.contains(fragment.querySelector('progress'))).toBe(false)
    expect(fragment.textContent).toContain('连接中断，3 秒后重试…')
    const countdown = [...fragment.querySelectorAll('span, p')].find((node) => node.textContent?.includes('连接中断'))
    expect(countdown).not.toBeUndefined()
    expect(live.contains(countdown!)).toBe(false)
    expect(fragment.querySelector('progress')!.getAttribute('value')).toBe('40')
    expect(buttonLabels(fragment)).toEqual(['暂停', '取消'])
  })

  it('shows the paused label with resume and cancel and the reselect hint', () => {
    const fragment = parseFragment(render(ALL_ACTIONS, state({ phase: 'paused', reloadResumable: true })))
    expect(fragment.querySelector('[role="status"]')!.textContent).toBe('已暂停')
    expect(buttonLabels(fragment)).toEqual(['继续', '取消'])
    expect(fragment.textContent).toContain('重新选择同一文件即可恢复中断的上传。')
  })

  it('shows the paused label with the reload-unavailable hint when the record is not durably stored', () => {
    const fragment = parseFragment(render(ALL_ACTIONS, state({ phase: 'paused', reloadResumable: false })))
    expect(fragment.textContent).toContain('当前浏览器会话无法在刷新后恢复上传。')
    expect(fragment.textContent).not.toContain('重新选择同一文件即可恢复中断的上传。')
  })

  it('shows the processing label on an indeterminate bar without actions or speed', () => {
    const fragment = parseFragment(render(ALL_ACTIONS, state({ phase: 'processing', bytesPerSecond: 2048 })))
    expect(fragment.querySelector('[role="status"]')!.textContent).toBe('服务器处理中…')
    expect(fragment.querySelector('progress')!.hasAttribute('value')).toBe(false)
    expect(fragment.textContent).toContain(
      `${formatBytes(10240, { locale: 'zh-CN' })} / ${formatBytes(10240, { locale: 'zh-CN' })}`,
    )
    expect(fragment.textContent).not.toContain('/秒')
    expect(buttonLabels(fragment)).toEqual([])
  })

  it('shows the success label with a full bar and no actions', () => {
    const fragment = parseFragment(render(ALL_ACTIONS, state({ phase: 'success' })))
    expect(fragment.querySelector('[role="status"]')!.textContent).toBe('上传完成')
    expect(fragment.querySelector('progress')!.getAttribute('value')).toBe('100')
    expect(buttonLabels(fragment)).toEqual([])
  })

  it('shows the cancelled label without actions', () => {
    const fragment = parseFragment(render(ALL_ACTIONS, state({ phase: 'cancelled' })))
    expect(fragment.querySelector('[role="status"]')!.textContent).toBe('已取消')
    expect(buttonLabels(fragment)).toEqual([])
    expect(fragment.querySelector('progress')!.getAttribute('value')).toBe('40')
  })

  it('renders an idle state without a label, hint or actions', () => {
    const fragment = parseFragment(render(ALL_ACTIONS, state({ phase: 'idle' })))
    expect(fragment.querySelector('[role="status"]')!.textContent).toBe('')
    expect(fragment.querySelector('progress')!.hasAttribute('value')).toBe(false)
    expect(buttonLabels(fragment)).toEqual([])
  })
})

describe('snapshot: UploadStatus errors', () => {
  it('announces the phase label and the plain error message inside the live region', () => {
    const fragment = parseFragment(
      render(
        ALL_ACTIONS,
        state({
          phase: 'error',
          reloadResumable: true,
          error: { message: 'boom', status: 500, resumable: true, authRequired: false },
        }),
      ),
    )
    expect(fragment.querySelector('[role="status"]')!.textContent).toBe('上传失败 boom')
    expect(buttonLabels(fragment)).toEqual(['重试', '取消'])
    expect(fragment.textContent).toContain('重新选择同一文件即可恢复中断的上传。')
  })

  it('announces the sign-in text for an authRequired error and offers only resume', () => {
    const fragment = parseFragment(
      render(
        ALL_ACTIONS,
        state({
          phase: 'error',
          reloadResumable: true,
          error: { message: 'unauthorized', status: 401, resumable: true, authRequired: true },
        }),
      ),
    )
    expect(fragment.querySelector('[role="status"]')!.textContent).toBe('上传失败 请重新登录以继续上传。')
    expect(buttonLabels(fragment)).toEqual(['继续'])
    expect(fragment.textContent).toContain('重新选择同一文件即可恢复中断的上传。')
  })

  it('offers start over for a non-resumable error without a hint', () => {
    const fragment = parseFragment(
      render(
        ALL_ACTIONS,
        state({
          phase: 'error',
          reloadResumable: true,
          error: { message: 'gone', status: 404, resumable: false, authRequired: false },
        }),
      ),
    )
    expect(fragment.querySelector('[role="status"]')!.textContent).toBe('上传失败 gone')
    expect(buttonLabels(fragment)).toEqual(['重新开始'])
    expect(fragment.textContent).not.toContain('重新选择同一文件即可恢复中断的上传。')
    expect(fragment.textContent).not.toContain('当前浏览器会话无法在刷新后恢复上传。')
  })

  it('falls back to the reload-unavailable hint for a resumable error without a stored record', () => {
    const fragment = parseFragment(
      render(
        ALL_ACTIONS,
        state({
          phase: 'error',
          reloadResumable: false,
          error: { message: 'boom', status: null, resumable: true, authRequired: false },
        }),
      ),
    )
    expect(buttonLabels(fragment)).toEqual(['重试', '取消'])
    expect(fragment.textContent).toContain('当前浏览器会话无法在刷新后恢复上传。')
    expect(fragment.textContent).not.toContain('重新选择同一文件即可恢复中断的上传。')
  })
})

describe('snapshot: UploadStatus pending records', () => {
  it('renders one row per record with its percent and discard, without a bar', () => {
    const fragment = parseFragment(
      render(ALL_ACTIONS, null, [
        record(),
        record({
          key: 'font:foo',
          ticket: { ...record().ticket, id: '0b6d6b6e-0000-4000-8000-000000000001' },
          fileFacts: { name: 'font.woff2', type: '', size: 0, lastModified: 0 },
          sentBytes: 0,
        }),
      ]),
    )
    expect(fragment.querySelectorAll('[data-slot="upload-pending-row"]')).toHaveLength(2)
    expect(fragment.textContent).toContain('backup.zip 在 50% 处中断，选择同一文件即可继续。')
    expect(fragment.textContent).toContain('font.woff2 在 0% 处中断，选择同一文件即可继续。')
    expect(fragment.querySelectorAll('progress')).toHaveLength(0)
    expect(buttonLabels(fragment)).toEqual(['放弃', '放弃'])
  })

  it('hides the discard button when no discard action is provided', () => {
    const fragment = parseFragment(render({ resume: () => undefined }, null, [record()]))
    expect(buttonLabels(fragment)).toEqual([])
    expect(fragment.textContent).toContain('backup.zip 在 50% 处中断，选择同一文件即可继续。')
  })
})

describe('snapshot: UploadStatus density', () => {
  it('renders the same structure for both densities, marked by data-density', () => {
    const inline = parseFragment(render(ALL_ACTIONS, state({ phase: 'paused' }))).querySelector(
      '[data-slot="upload-status"]',
    )!
    const dialog = parseFragment(
      stableHtml(
        renderToHtml(<UploadStatus actions={ALL_ACTIONS} density="dialog" state={state({ phase: 'paused' })} />),
      ),
    ).querySelector('[data-slot="upload-status"]')!
    expect(inline.getAttribute('data-density')).toBe('inline')
    expect(dialog.getAttribute('data-density')).toBe('dialog')
    expect(structureOf(inline)).toEqual(structureOf(dialog))
    expect(buttonLabels(inline)).toEqual(buttonLabels(dialog))
  })
})

describe('snapshot: UploadStatus live region scope', () => {
  it('keeps the file name, the bar and the byte counts outside the live region', () => {
    const fragment = parseFragment(render(ALL_ACTIONS, state({ phase: 'uploading', bytesPerSecond: 2048 })))
    const live = fragment.querySelector('[role="status"]')!
    expect(live.textContent).toBe('上传中…')
    expect(live.querySelector('progress')).toBeNull()
    expect(live.textContent).not.toContain('backup.zip')
    expect(live.textContent).not.toContain(formatBytes(4096, { locale: 'zh-CN' }))
    const name = [...fragment.querySelectorAll('span')].find((node) => node.textContent === 'backup.zip')
    expect(name).not.toBeUndefined()
    expect(live.contains(name!)).toBe(false)
  })
})
