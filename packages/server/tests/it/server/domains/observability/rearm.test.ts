import type { Database } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ObservabilitySettingsSlice } from '../../../../../src/domains/observability/config'

import { observabilityConnectionFingerprint } from '../../../../../src/domains/observability/config'
import {
  __resetObservabilityRuntimeForTests,
  getObservabilityRuntimeStatus,
  syncObservabilityRuntime,
} from '../../../../../src/domains/observability/runtime-manager'
import { hydrateBlogSettings } from '../../../../../src/domains/settings/services/hydrate'
import { buildInstallSectionRows, seedInstallSections } from '../../../../../src/domains/settings/services/install-flow'
import { getBlogSettingsBundleSync } from '../../../../../src/floor/settings/snapshot'
import { resetBlogSettingsForTests } from '../../../../utils/blog-settings'
import { clearAllTables, getTestDb } from '../../../../utils/integration-db'

const runtimeMock = {
  startTraceRuntime: vi
    .spyOn(await import('../../../../../src/infra/trace/runtime'), 'startTraceRuntime')
    .mockImplementation(async () => unsafeCast<never>({ shutdown: async () => undefined })),
  stopTraceRuntime: vi
    .spyOn(await import('../../../../../src/infra/trace/runtime'), 'stopTraceRuntime')
    .mockImplementation(async () => undefined),
}

const db: Database = getTestDb()

afterAll(() => {
  runtimeMock.startTraceRuntime.mockRestore()
  runtimeMock.stopTraceRuntime.mockRestore()
})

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
    throw new Error(`expected install rows, got: ${result.descriptor.fallbackMessage}`)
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
  __resetObservabilityRuntimeForTests()
})

afterEach(() => {
  resetBlogSettingsForTests()
  __resetObservabilityRuntimeForTests()
})

describe('observability runtime re-arm after an HMR settings-snapshot loss', () => {
  it('hydrates from the DB and starts the verified runtime', async () => {
    seedSettings(VERIFIED)
    expect(getBlogSettingsBundleSync()).toBeNull()

    await hydrateBlogSettings(db)
    expect(getBlogSettingsBundleSync()?.observability?.observability.enabled).toBe(true)

    await syncObservabilityRuntime()

    expect(runtimeMock.startTraceRuntime).toHaveBeenCalledTimes(1)
    expect(getObservabilityRuntimeStatus().phase).toBe('running')
  })

  it('is inert when the snapshot is empty and nothing hydrates first (the pre-fix hazard)', async () => {
    seedSettings(VERIFIED)

    await syncObservabilityRuntime()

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
    await syncObservabilityRuntime()
    expect(runtimeMock.startTraceRuntime).toHaveBeenCalledTimes(1)

    resetBlogSettingsForTests()
    expect(getBlogSettingsBundleSync()).toBeNull()

    await hydrateBlogSettings(db)
    await syncObservabilityRuntime()
    expect(getObservabilityRuntimeStatus().phase).toBe('running')
    expect(runtimeMock.startTraceRuntime).toHaveBeenCalledTimes(1)
  })
})
