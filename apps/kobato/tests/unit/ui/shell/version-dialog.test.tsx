// @vitest-environment happy-dom

import type { UpdateCheckResult, UpdateJobStatus } from '@kobato/api/contracts/admin/update'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { ORPCError } from '@orpc/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithI18n, wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@kobato/api/floor/utils/app-metadata', () => ({
  APP_NAME: 'kobato',
  APP_VERSION: '6.4.0',
  APP_DESCRIPTION: 'a test blog',
  APP_AUTHOR: { name: 'Tester' },
  APP_HOMEPAGE: 'https://example.com',
  APP_REPOSITORY: 'https://github.com/syhily/kobato',
}))

const { orpcQuery } = await import('@kobato/sdk/browser/orpc-query')

const { VersionDialog } = await import('@/ui/shell/VersionDialog')

const noop = () => undefined
const CHECK_FAILED: ErrorMessageDescriptor = {
  messageKey: 'error.api.internal',
  fallbackMessage: 'network down',
}
const START_CONFLICT: ErrorMessageDescriptor = {
  messageKey: 'error.api.conflict',
  fallbackMessage: 'an update job is already running',
}

let seam: StubbedKobato
let checkAnswer: () => unknown
let startAnswer: () => unknown
let statusAnswer: () => unknown

function checkResult(overrides: Partial<UpdateCheckResult> = {}): UpdateCheckResult {
  return {
    currentVersion: '6.4.0',
    latestVersion: '6.5.0',
    tagName: 'v6.5.0',
    htmlUrl: 'https://github.com/syhily/kobato/releases/tag/v6.5.0',
    updateAvailable: true,
    canSelfUpdate: true,
    reasons: [],
    ...overrides,
  }
}

beforeEach(() => {
  checkAnswer = () => checkResult()
  startAnswer = () => ({ fromVersion: '6.4.0', toVersion: '6.5.0' })
  statusAnswer = (): UpdateJobStatus => ({ state: 'idle' })
  seam = installStubKobato({
    'admin.update.check': () => checkAnswer(),
    'admin.update.start': () => startAnswer(),
    'admin.update.status': () => statusAnswer(),
  })
})

describe('ui/admin/shell/VersionDialog', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    queryClient.setQueryData(
      orpcQuery.public.github.avatar.queryOptions().queryKey,
      testFixture<never>({ avatar: null }),
    )
  })

  function renderDialog() {
    return renderWithI18n(
      <QueryClientProvider client={queryClient}>
        <VersionDialog open={true} onOpenChange={noop} />
      </QueryClientProvider>,
    )
  }

  it('renders the idle prompt before any check', () => {
    renderDialog()
    expect(screen.getByText('点击上方按钮检查是否有新版本')).toBeInTheDocument()
  })

  it('shows up-to-date after a check with no newer release', async () => {
    checkAnswer = () => checkResult({ updateAvailable: false, latestVersion: '6.4.0', tagName: 'v6.4.0' })
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /检查更新/ }))
    await waitFor(() => expect(screen.getByText('当前已是最新版本')).toBeInTheDocument())
  })

  it('shows an error when the check fails', async () => {
    checkAnswer = () => {
      throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'network down', data: { descriptor: CHECK_FAILED } })
    }
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /检查更新/ }))
    await waitFor(() => expect(screen.getByText('检查失败，请稍后重试')).toBeInTheDocument())
  })

  it('offers 立即更新 with the confirm line when the deployment can self-update', async () => {
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /检查更新/ }))
    await waitFor(() => expect(screen.getByText('发现新版本：')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /立即更新/ })).toBeInTheDocument()
    expect(screen.getByText('将下载并替换当前二进制，随后自动重启')).toBeInTheDocument()
  })

  it('shows the gate reasons instead of 立即更新 when self-update is refused', async () => {
    checkAnswer = () =>
      checkResult({
        canSelfUpdate: false,
        reasons: [
          {
            messageKey: 'update.gate.containerized',
            fallbackMessage: 'Docker deployments must pull a new image to upgrade.',
          },
        ],
      })
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /检查更新/ }))
    await waitFor(() => expect(screen.getByText('Docker 部署请拉取新镜像升级。')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /立即更新/ })).not.toBeInTheDocument()
  })

  it('runs the apply flow and renders every job state', async () => {
    const view = renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /检查更新/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: /立即更新/ })).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /立即更新/ }))
    await waitFor(() => expect(seam.callsFor('admin.update.start')).toHaveLength(1))

    await waitFor(() => expect(screen.getByText('正在下载更新包…')).toBeInTheDocument())

    const statusKey = orpcQuery.admin.update.status.queryOptions({ input: {} }).queryKey
    const setJob = (status: UpdateJobStatus) => {
      queryClient.setQueryData(statusKey, status)
      view.rerender(
        wrapWithI18n(
          <QueryClientProvider client={queryClient}>
            <VersionDialog open={true} onOpenChange={noop} />
          </QueryClientProvider>,
        ),
      )
    }

    setJob({ state: 'verifying', targetVersion: 'v6.5.0' })
    expect(screen.getByText('正在校验更新包…')).toBeInTheDocument()

    setJob({ state: 'swapping', targetVersion: 'v6.5.0' })
    expect(screen.getByText('正在替换二进制…')).toBeInTheDocument()

    setJob({ state: 'restarting', targetVersion: 'v6.5.0' })
    expect(screen.getByText('重启中，约 10 秒后自动刷新')).toBeInTheDocument()

    setJob({ state: 'failed', error: '更新包校验失败，已中止', targetVersion: 'v6.5.0' })
    expect(screen.getByText('更新失败：更新包校验失败，已中止')).toBeInTheDocument()
  })

  it('shows an apply error when the job cannot start', async () => {
    startAnswer = () => {
      throw new ORPCError('CONFLICT', {
        message: 'an update job is already running',
        data: { descriptor: START_CONFLICT },
      })
    }
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: /检查更新/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: /立即更新/ })).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /立即更新/ }))
    await waitFor(() => expect(screen.getByText(/启动更新失败/)).toBeInTheDocument())
  })
})
