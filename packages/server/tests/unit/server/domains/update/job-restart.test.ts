import type { UpdateJobPorts } from '@kobato/server/domains/update/job'
import type { ManagedInstall } from '@kobato/server/infra/distribution/release-store'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { UpdateJob } from '@kobato/server/domains/update/job'
import { describe, expect, it } from 'vitest'

interface Harness {
  job: UpdateJob
  order: string[]
  childErrorListeners: Array<(err: Error) => void>
  counts: { restartServer: number; shutdown: number }
}

function makeRestartHarness(
  opts: {
    services?: string[]
    systemdRestartOk?: boolean
    spawnThrows?: boolean
  } = {},
): Harness {
  const order: string[] = []
  const childErrorListeners: Array<(err: Error) => void> = []
  const counts = { restartServer: 0, shutdown: 0 }
  const ports: UpdateJobPorts = {
    runSelfUpdate: async () => ({ ok: true }),
    resolveManagedInstall: () => null,
    respawnArgs: () => process.argv.slice(1),
    managedServices: () => opts.services ?? [],
    restartManagedServices: async () => opts.systemdRestartOk ?? false,
    closeHttpServer: async () => {
      order.push('close')
    },
    restartServer: async () => {
      counts.restartServer += 1
    },
    requestShutdown: () => {
      counts.shutdown += 1
      order.push('shutdown')
    },
    spawnProcess: () => {
      order.push('spawn')
      if (opts.spawnThrows) {
        throw new Error('spawn ENOENT')
      }
      return {
        pid: 4321,
        unref: () => undefined,
        on: (_event, listener) => {
          childErrorListeners.push(listener)
        },
      }
    },
  }
  void testFixture<ManagedInstall | null>(null)
  return { job: new UpdateJob(ports), order, childErrorListeners, counts }
}

async function until(predicate: () => boolean, timeoutMs = 2_000): Promise<void> {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('condition not met within timeout')
    }
    await new Promise((r) => setTimeout(r, 5))
  }
}

describe('UpdateJob self-restart orchestration via explicit ports', () => {
  it('closes the listen socket before spawning the replacement process and then requests shutdown', async () => {
    const h = makeRestartHarness()
    h.job.start('v9.9.9')
    await until(() => h.counts.shutdown === 1)
    expect(h.order).toEqual(['close', 'spawn', 'shutdown'])
    expect(h.childErrorListeners).toHaveLength(1)
  })

  it('restarts through systemd instead of spawning when managed services exist', async () => {
    const h = makeRestartHarness({ services: ['kobato.service'], systemdRestartOk: true })
    h.job.start('v9.9.9')
    await until(() => h.counts.shutdown === 1)
    expect(h.order).toEqual(['close', 'shutdown'])
  })

  it('exits without spawning when systemd refuses the restart', async () => {
    const h = makeRestartHarness({ services: ['kobato.service'], systemdRestartOk: false })
    h.job.start('v9.9.9')
    await until(() => h.counts.shutdown === 1)
    expect(h.order).toEqual(['close', 'shutdown'])
  })

  it('recovers and marks job failed when the spawned child emits an async error', async () => {
    const h = makeRestartHarness()
    h.job.start('v9.9.9')
    await until(() => h.childErrorListeners.length === 1)
    h.childErrorListeners[0](new Error('spawn ENOENT'))
    await until(() => h.job.statusFor().state === 'failed')
    expect(h.counts.restartServer).toBe(1)
    expect(h.job.statusFor()).toMatchObject({ state: 'failed', error: 'spawn ENOENT', targetVersion: 'v9.9.9' })
    expect(() => h.job.start('v9.9.10')).not.toThrow()
  })

  it('restarts the listener and marks failed when spawn throws synchronously', async () => {
    const h = makeRestartHarness({ spawnThrows: true })
    h.job.start('v9.9.9')
    await until(() => h.job.statusFor().state === 'failed')
    expect(h.order).toEqual(['close', 'spawn'])
    expect(h.counts.restartServer).toBe(1)
    expect(h.counts.shutdown).toBe(0)
  })
})
