import type { Database } from '@kobato/db/sqlite/database'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import {
  type ObservabilitySettingsSlice,
  observabilityConnectionFingerprint,
} from '@kobato/server/domains/observability/config'
import {
  resetObservabilityRuntime,
  getObservabilityRuntimeStatus,
  syncObservabilityRuntime,
} from '@kobato/server/domains/observability/runtime-manager'
import {
  hydrateBlogSettings,
  buildInstallSectionRows,
  seedInstallSections,
} from '@kobato/server/domains/settings/service'
import { englishTextFor } from '@kobato/server/infra/http/errors'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { resetBlogSettingsForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMock = {
  startTraceRuntime: vi.fn<typeof import('@kobato/server/infra/trace/runtime').startTraceRuntime>(async () =>
    testFixture<Awaited<ReturnType<typeof import('@kobato/server/infra/trace/runtime').startTraceRuntime>>>({
      started: true,
      shutdown: async () => undefined,
      forceFlush: async () => undefined,
    }),
  ),
  stopTraceRuntime: vi.fn(async () => undefined),
}
const tracePorts = {
  startTraceRuntime: runtimeMock.startTraceRuntime,
  stopTraceRuntime: runtimeMock.stopTraceRuntime,
  syncObservabilityRetention: async () => undefined,
}

const db: Database = getTestDb()

const SITE: ObservabilitySettingsSlice = {
  enabled: true,
  endpoint: 'https://obs.example.com',
  organization: 'my-site',
  username: 'admin@example.com',
  password: 'secret',
  sampleRate: 1,
  includeRedactedSql: false,
  retentionDays: 0,
  logs: { enabled: false },
  frontend: { enabled: false, sessionSampleRate: 100, clientIdentity: 'anonymous' },
  rumClientToken: 'rum-token',
  verifiedFingerprint: '',
  provisionedFingerprint: '',
}

const VERIFIED: ObservabilitySettingsSlice = {
  ...SITE,
  verifiedFingerprint: observabilityConnectionFingerprint(SITE),
}

function seedSettings(site: ObservabilitySettingsSlice): void {
  const result = buildInstallSectionRows({ title: 'T', name: 'N', email: 'a@b.co', hostname: 'localhost' })
  if (!result.ok) {
    throw new Error(`expected install rows, got: ${englishTextFor(result.descriptor)}`)
  }
  for (const row of result.rows) {
    if (row.scope === 'blog.observability') {
      row.payload = { observability: site }
    }
  }
  seedInstallSections(db, result.rows, null)
}

beforeEach(async () => {
  await clearAllTables(db)
  resetBlogSettingsForTests()
  runtimeMock.startTraceRuntime.mockReset()
  runtimeMock.stopTraceRuntime.mockReset()
  runtimeMock.startTraceRuntime.mockResolvedValue({ started: true, shutdown: vi.fn(), forceFlush: vi.fn() })
  runtimeMock.stopTraceRuntime.mockResolvedValue(undefined)
  resetObservabilityRuntime()
})

afterEach(() => {
  resetBlogSettingsForTests()
  resetObservabilityRuntime()
})

describe('observability runtime re-arm after an HMR settings-snapshot loss', () => {
  it('hydrates from the DB and starts the verified runtime', async () => {
    seedSettings(VERIFIED)
    expect(getBlogSettingsBundleSync()).toBeNull()

    await hydrateBlogSettings(db)
    expect(getBlogSettingsBundleSync()?.observability?.observability.enabled).toBe(true)

    await syncObservabilityRuntime(getBlogSettingsBundleSync(), tracePorts)

    expect(runtimeMock.startTraceRuntime).toHaveBeenCalledTimes(1)
    expect(getObservabilityRuntimeStatus().phase).toBe('running')
  })

  it('is inert when the snapshot is empty and nothing hydrates first (the pre-fix hazard)', async () => {
    seedSettings(VERIFIED)

    await syncObservabilityRuntime(getBlogSettingsBundleSync(), tracePorts)

    expect(runtimeMock.startTraceRuntime).not.toHaveBeenCalled()
    expect(runtimeMock.stopTraceRuntime).not.toHaveBeenCalled()
    expect(getObservabilityRuntimeStatus()).toEqual({
      phase: 'disabled',
      fingerprint: null,
      lastError: null,
      lastExportError: null,
    })
  })

  it('re-hydrates on every call: a second boot cycle still arms', async () => {
    seedSettings(VERIFIED)
    await hydrateBlogSettings(db)
    await syncObservabilityRuntime(getBlogSettingsBundleSync(), tracePorts)
    expect(runtimeMock.startTraceRuntime).toHaveBeenCalledTimes(1)

    resetBlogSettingsForTests()
    expect(getBlogSettingsBundleSync()).toBeNull()

    await hydrateBlogSettings(db)
    await syncObservabilityRuntime(getBlogSettingsBundleSync(), tracePorts)
    expect(getObservabilityRuntimeStatus().phase).toBe('running')
    expect(runtimeMock.startTraceRuntime).toHaveBeenCalledTimes(1)
  })
})
