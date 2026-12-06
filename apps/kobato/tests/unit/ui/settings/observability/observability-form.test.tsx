// @vitest-environment happy-dom

import type { ObservabilityStatusOutput } from '@kobato/api/contracts/admin/observability'
import type { ObservabilitySettings } from '@kobato/api/floor/settings/types'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { mergeSectionPatch } from '@kobato/server/domains/settings/services/merge-section-patch'
import { flushMacrotask } from '@kobato/test/flush-macrotask'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import {
  installSettingsUpdateStub,
  settingsUpdateFailure,
  type SettingsCommitCall,
  type SettingsUpdateStub,
} from '@tests/utils/stub-settings-update'
import { beforeEach, describe, expect, it } from 'vitest'

import { ObservabilityForm } from '@/ui/settings/observability/ObservabilityForm'

const INITIAL: ObservabilitySettings = structuredClone(TEST_BLOG_SETTINGS_BUNDLE.observability!)

const PASSWORD_MASK = 'p4ss'
const TOKEN_MASK = 'tok3'

let stub: SettingsUpdateStub
let server: ObservabilitySettings
let calls: string[]
let status: ObservabilityStatusOutput | undefined
let provisionAnswer: Record<string, unknown>
let testConnectionAnswer: () => Record<string, unknown>

function makeStatus(overrides: Partial<ObservabilityStatusOutput> = {}): ObservabilityStatusOutput {
  return {
    runtime: { phase: 'unverified', lastError: null, lastExportError: null },
    verified: false,
    provisioned: false,
    provisionedCurrent: false,
    version: null,
    ...overrides,
  }
}

function renderForm() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    wrapWithI18n(
      <QueryClientProvider client={queryClient}>
        <ObservabilityForm observability={server} passwordMask={PASSWORD_MASK} rumClientTokenMask={TOKEN_MASK} />
      </QueryClientProvider>,
    ),
  )
}

function endpointInput(): HTMLInputElement {
  const input = document.getElementById('observability-endpoint')
  expect(input).not.toBeNull()
  return unsafeCast<HTMLInputElement>(input)
}

function testButton(): HTMLButtonElement {
  return unsafeCast<HTMLButtonElement>(screen.getByRole('button', { name: '测试连接' }))
}

const successfulTestConnection = {
  ok: true as const,
  version: '0.14.0',
  organization: 'created' as const,
  provision: {
    status: 'succeeded' as const,
    organization: 'created' as const,
    rumToken: 'created' as const,
    pipeline: 'installed' as const,
    dashboards: 4,
    provisionedFingerprint: 'asset-fp',
  },
}

beforeEach(() => {
  server = structuredClone(INITIAL)
  calls = []
  status = undefined
  provisionAnswer = {
    organization: 'exists',
    rumToken: 'exists',
    pipeline: 'installed',
    dashboards: 4,
    provisionedFingerprint: 'asset-fp',
  }
  testConnectionAnswer = () => successfulTestConnection
  stub = installSettingsUpdateStub({
    answer: (call: SettingsCommitCall) => {
      calls.push('commit')
      server = mergeSectionPatch(server, call.payload)
      return { warnings: [], section: server }
    },
    handlers: {
      'admin.observability.status': () => status,
      'admin.observability.testConnection': () => {
        calls.push('test')
        return testConnectionAnswer()
      },
      'admin.observability.provision': () => provisionAnswer,
    },
  })
})

describe('ui/admin/settings/observability/ObservabilityForm', () => {
  it('renders the three cards, the stored masks and the saved endpoint', async () => {
    status = makeStatus({ verified: true, version: '0.14.0' })
    renderForm()

    expect(screen.getByText('OpenObserve 连接')).toBeTruthy()
    expect(screen.getByText('数据上报')).toBeTruthy()
    expect(screen.getByText('监控面板')).toBeTruthy()

    expect(endpointInput()).toHaveValue(INITIAL.observability.endpoint)
    expect(screen.getByText(/p4ss/)).toBeTruthy()
    expect(screen.getByText(/tok3/)).toBeTruthy()
    expect(await screen.findByText('连接已验证')).toBeTruthy()
  })

  it('disables every switch and the resync action until the connection is verified', async () => {
    status = makeStatus({ verified: false, provisioned: true })
    renderForm()

    expect(await screen.findByText('先完成连接测试后才能修改上报设置。')).toBeTruthy()
    const switches = screen.getAllByRole('switch')
    expect(switches).toHaveLength(4)
    for (const toggle of switches) {
      expect(toggle.getAttribute('aria-disabled')).toBe('true')
    }
    expect(screen.getByRole('button', { name: '重新同步' })).toBeDisabled()
    expect(switches.map((toggle) => toggle.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false', 'false'])
  })

  it('commits the dirty connection card BEFORE testing', async () => {
    status = makeStatus({ verified: true })
    renderForm()
    await screen.findByText('连接已验证')

    fireEvent.change(endpointInput(), { target: { value: 'https://obs.example.com' } })
    fireEvent.click(testButton())

    expect(await screen.findByText('连接测试通过')).toBeTruthy()
    expect(stub.commits).toEqual([
      { section: 'observability', payload: { observability: { endpoint: 'https://obs.example.com' } } },
    ])
    expect(calls).toEqual(['commit', 'test'])
    expect(server.observability.endpoint).toBe('https://obs.example.com')
    expect(screen.getByText('OpenObserve 版本：0.14.0')).toBeTruthy()
    expect(screen.getByText('监控面板：4 个已就绪')).toBeTruthy()
  })

  it('commits a retention-days edit as a sparse patch on blur', async () => {
    status = makeStatus({ verified: true })
    renderForm()
    await screen.findByText('连接已验证')

    const input = unsafeCast<HTMLInputElement>(document.getElementById('observability-retention-days'))
    expect(input).not.toBeNull()
    expect(input.disabled).toBe(false)
    fireEvent.change(input, { target: { value: '7' } })
    fireEvent.blur(input)

    await waitFor(() =>
      expect(stub.commits).toEqual([{ section: 'observability', payload: { observability: { retentionDays: 7 } } }]),
    )
    expect(server.observability.retentionDays).toBe(7)
  })

  it('skips the connection test when the pending save is rejected', async () => {
    status = makeStatus({ verified: true })
    stub.respond(() => {
      settingsUpdateFailure()
    })
    renderForm()
    await screen.findByText('连接已验证')

    fireEvent.change(endpointInput(), { target: { value: 'https://obs.example.com' } })
    fireEvent.click(testButton())

    expect(await screen.findByText('连接设置尚未保存成功，请修正后再测试。')).toBeTruthy()
    await act(async () => {
      await flushMacrotask()
    })
    expect(stub.callsFor('admin.observability.testConnection')).toHaveLength(0)
  })

  it('localizes a provision failure descriptor and points at the resync entry', async () => {
    status = makeStatus({ verified: true })
    testConnectionAnswer = () => ({
      ...successfulTestConnection,
      provision: {
        status: 'failed',
        descriptor: {
          messageKey: 'admin.settings.observability.error.provisionFailed',
          fallbackMessage: 'The connection is verified, but the assets could not be synced',
        },
      },
    })
    renderForm()
    await screen.findByText('连接已验证')

    fireEvent.click(testButton())

    expect(await screen.findByText('连接已验证，但 OpenObserve 资产同步失败；请重试资产同步')).toBeTruthy()
    expect(screen.getByText('可在「监控面板」卡片点击「重新同步」重试资产同步。')).toBeTruthy()
    expect(document.body.textContent).not.toContain('admin.settings.observability.error.provisionFailed')
  })

  it('shows the runtime lastError as selectable text', async () => {
    status = makeStatus({
      verified: true,
      runtime: { phase: 'failed', lastError: 'OBS_CONFIG_INVALID:endpoint', lastExportError: null },
    })
    renderForm()

    expect(await screen.findByText('运行失败')).toBeTruthy()
    expect(screen.getByText('OBS_CONFIG_INVALID:endpoint')).toBeTruthy()
  })

  it('warns about the latest OTLP export failure while the runtime stays running', async () => {
    status = makeStatus({
      verified: true,
      runtime: {
        phase: 'running',
        lastError: null,
        lastExportError: { signal: 'traces', error: 'FetchError', at: Date.UTC(2026, 0, 2, 3, 4, 5) },
      },
    })
    renderForm()

    expect(await screen.findByText('运行中')).toBeTruthy()
    const warning = await screen.findByText(/最近一次 OTLP 导出失败/)
    expect(warning.textContent).toContain('traces')
    expect(warning.textContent).toContain('FetchError')
  })

  it('runs the manual resync once verified and reports the created dashboards', async () => {
    status = makeStatus({ verified: true, provisioned: true, provisionedCurrent: false })
    renderForm()
    await screen.findByText('资产版本已过期，将随下次启动自动升级，或点击「重新同步」手动升级')
    fireEvent.click(screen.getByRole('button', { name: '重新同步' }))

    expect(await screen.findByText('监控面板：4 个已就绪')).toBeTruthy()
    expect(stub.callsFor('admin.observability.provision')).toHaveLength(1)
  })

  it('keeps the switches usable after a successful test flips the status', async () => {
    status = makeStatus({ verified: false })
    renderForm()
    await screen.findByText('先完成连接测试后才能修改上报设置。')

    testConnectionAnswer = () => {
      status = makeStatus({ verified: true })
      return successfulTestConnection
    }
    fireEvent.click(testButton())

    await waitFor(() => expect(screen.queryByText('先完成连接测试后才能修改上报设置。')).toBeNull())
    for (const toggle of screen.getAllByRole('switch')) {
      expect(toggle.getAttribute('aria-disabled')).toBeNull()
    }
  })
})
