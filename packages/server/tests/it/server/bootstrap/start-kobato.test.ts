import type { ServerType } from '@hono/node-server'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { deleteOneTimeToken } from '@kobato/db/sqlite/operations/identity/otp'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { runBootSteps } from '@kobato/server/bootstrap/boot-steps'
import { BOOT_STEPS, startKobato } from '@kobato/server/bootstrap/start-kobato'
import { abortRestoreClaim, peekRestoreJobPhase, tryBeginRestore } from '@kobato/server/domains/backup/restore-machine'
import { commitSession, createSession, getSession } from '@kobato/server/domains/identity/session-storage'
import { liveSetupToken } from '@kobato/server/domains/identity/setup-token'
import { warmContentRenderCaches } from '@kobato/server/domains/publishing/render-warmup'
import { buildInstallSectionRows, seedInstallSections } from '@kobato/server/domains/settings/service'
import { finishJobRun, listJobRuns, startJobRun } from '@kobato/server/infra/db/job-run-recorder'
import { enableDevHostState, disableDevHostState } from '@kobato/server/infra/dev-host-state'
import { englishTextFor } from '@kobato/server/infra/http/errors'
import { getLifecycleContainer, getServerPhase } from '@kobato/server/infra/lifecycle'
import { getProductionRuntime } from '@kobato/server/infra/runtime'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { resetBlogSettingsForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, ensureTestDatabase, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { stopScheduledJobsForTests } from '@kobato/server/tests/utils/stop-scheduled-jobs'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const SEEDED_TITLE = 'Boot Order Blog'
const TOKEN_KEY = 'setup_token'

const getInstallStateSpy = vi.spyOn(await import('@kobato/server/domains/settings/install-gate'), 'getInstallState')
const getProcessPoolSpy = vi.spyOn(await import('@kobato/server/infra/image/process-pool'), 'getProcessPool')

beforeAll(async () => {
  await ensureTestDatabase()
  await clearAllTables(getTestDb())
  resetBlogSettingsForTests()
  const built = buildInstallSectionRows({
    title: SEEDED_TITLE,
    name: 'Admin',
    email: 'admin@example.com',
    hostname: 'localhost',
  })
  if (!built.ok) {
    throw new Error(`expected install seed rows, got: ${englishTextFor(built.descriptor)}`)
  }
  getTestDb().transaction(() => {
    seedInstallSections(getTestDb(), built.rows, null)
  })
})

beforeEach(() => {
  disableDevHostState()
  enableDevHostState()
})

afterEach(() => {
  getInstallStateSpy.mockReset()
  getProcessPoolSpy.mockReset()
})

afterAll(async () => {
  await stopScheduledJobsForTests()
  const container = getLifecycleContainer()
  container.serverPhase = 'booting'
  container.restartInputs = null
  disableDevHostState()
})

describe('bootstrap/start-kobato — the BOOT_STEPS table', () => {
  it('marks exactly the run-once steps of the old inline boot as once', () => {
    expect(BOOT_STEPS.filter((step) => step.once === true).map((step) => step.name)).toEqual([
      'secrets-migration',
      'settings-refresh',
      'comment-backfill',
    ])
  })

  it('keeps every step name unique', () => {
    expect(new Set(BOOT_STEPS.map((step) => step.name)).size).toBe(BOOT_STEPS.length)
  })
})

describe('bootstrap/start-kobato over the real engine', () => {
  it('loads the content render warm-up before the listener is created', async () => {
    const warmup = await import('@kobato/server/domains/publishing/render-warmup')
    const kobatoApp = await import('@kobato/server/http/kobato-app')
    const wireWarmupSpy = vi.spyOn(warmup, 'wireContentRenderWarmup')
    const listenKobatoSpy = vi.spyOn(kobatoApp, 'listenKobato').mockImplementation(() => testFixture<ServerType>({}))
    try {
      await startKobato({ listener: { mode: 'bind' } })

      expect(wireWarmupSpy).toHaveBeenCalledTimes(1)
      expect(listenKobatoSpy).toHaveBeenCalledTimes(1)
      expect(wireWarmupSpy.mock.invocationCallOrder[0]).toBeLessThan(listenKobatoSpy.mock.invocationCallOrder[0])
    } finally {
      listenKobatoSpy.mockRestore()
      wireWarmupSpy.mockRestore()
    }
  })

  it('runs every BOOT_STEPS entry in order on a cold boot and starts the server', async () => {
    const executed = await runBootSteps(BOOT_STEPS, { db: getTestDb() })
    expect(executed).toEqual(BOOT_STEPS.map((step) => step.name))

    const app = await startKobato({ listener: { mode: 'host', server: null } })
    expect(getServerPhase()).toBe('running')
    const ready = await app.request('/ready')
    expect(ready.status).toBe(200)

    expect(getBlogSettingsBundleSync()?.siteIdentity?.title).toBe(SEEDED_TITLE)
    expect(getProductionRuntime()?.jobs.taskState('kv-sweep')?.nextRunAt).not.toBeNull()
    expect(await liveSetupToken(getTestDb())).not.toBeNull()
  })

  it('proves the booted wire seams by behaviour', async () => {
    await runBootSteps(BOOT_STEPS, { db: getTestDb() })
    const runId = startJobRun(getTestDb(), 'boot-order.probe', 'manual')
    expect(runId).not.toBeNull()
    finishJobRun(getTestDb(), runId, 'success', undefined)
    const page = listJobRuns(getTestDb(), { taskKey: 'boot-order.probe', offset: 0, limit: 10 })
    expect(page.total).toBe(1)
    expect(page.items[0]?.status).toBe('success')

    expect(() =>
      warmContentRenderCaches({ slug: 'boot-order-warm', title: 'Boot Order Warm', summary: '', cover: '' }),
    ).not.toThrow()

    const [seeded] = await getTestDb()
      .insert(userTable)
      .values({ name: 'Boot Order', email: 'boot@example.com', password: 'not-a-real-hash', role: 'admin' })
      .returning({ id: userTable.id })
    const session = createSession(crypto.randomUUID(), {
      user: {
        id: String(seeded.id),
        name: 'Boot Order',
        email: 'boot@example.com',
        website: null,
        role: 'admin',
      },
    })
    const setCookie = await commitSession(getTestDb(), session)
    const restored = await getSession(getTestDb(), setCookie.split(';')[0])
    expect(restored.data.user?.email).toBe('boot@example.com')

    expect(tryBeginRestore()).toBe(true)
    abortRestoreClaim()
    expect(peekRestoreJobPhase().phase).toBe('idle')
  })

  it('honours the once flag on a warm boot', async () => {
    expect(await runBootSteps(BOOT_STEPS, { db: getTestDb() })).toEqual(BOOT_STEPS.map((step) => step.name))

    const warm = await runBootSteps(BOOT_STEPS, { db: getTestDb() })
    expect(warm).toEqual(BOOT_STEPS.filter((step) => step.once !== true).map((step) => step.name))
  })

  it('keeps booting when the install-state read rejects, without minting a setup token', async () => {
    await deleteOneTimeToken(getTestDb(), TOKEN_KEY)
    getInstallStateSpy.mockRejectedValue(new Error('setting table locked'))

    const executed = await runBootSteps(BOOT_STEPS, { db: getTestDb() })

    expect(executed).toEqual(BOOT_STEPS.map((step) => step.name))
    expect(await liveSetupToken(getTestDb())).toBeNull()
  })

  it('mints no setup token when an admin already exists', async () => {
    await deleteOneTimeToken(getTestDb(), TOKEN_KEY)
    getInstallStateSpy.mockResolvedValue('installed')

    const executed = await runBootSteps(BOOT_STEPS, { db: getTestDb() })

    expect(executed).toEqual(BOOT_STEPS.map((step) => step.name))
    expect(getInstallStateSpy).toHaveBeenCalledWith(getTestDb())
    expect(await liveSetupToken(getTestDb())).toBeNull()
  })

  it('warms no process pool outside production', async () => {
    const executed = await runBootSteps(BOOT_STEPS, { db: getTestDb() })

    expect(executed).toEqual(BOOT_STEPS.map((step) => step.name))
    expect(getProcessPoolSpy).not.toHaveBeenCalled()
  })
})
