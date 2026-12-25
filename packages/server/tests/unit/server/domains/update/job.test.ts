import { UpdateJob, type UpdateJobPorts } from '@kobato/server/domains/update/job'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { describe, expect, it } from 'vitest'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (err: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeJob(overrides: Partial<UpdateJobPorts> = {}) {
  const calls = { selfUpdate: [] as string[], restart: [] as string[][] }
  const ports: UpdateJobPorts = {
    runSelfUpdate: async () => undefined,
    resolveManagedInstall: () => null,
    respawnArgs: () => ['bin/server.js'],
    managedServices: () => [],
    restartManagedServices: async () => false,
    closeHttpServer: async () => undefined,
    restartServer: async () => undefined,
    requestShutdown: () => undefined,
    spawnProcess: () => ({ on: () => undefined, unref: () => undefined, pid: 1 }),
    ...overrides,
  }
  return { job: new UpdateJob(ports), calls }
}

describe('UpdateJob state machine', () => {
  it('starts idle and rejects a concurrent apply with CONFLICT', async () => {
    const gate = deferred<undefined>()
    const { job } = makeJob({ runSelfUpdate: () => gate.promise })
    expect(job.statusFor()).toEqual({ state: 'idle' })

    const restartCalls: string[][] = []
    job.start('v9.9.9', { restart: (r) => restartCalls.push([...r]) })
    expect(job.statusFor()).toEqual({ state: 'downloading', targetVersion: 'v9.9.9' })
    expect(() => job.start('v9.9.9')).toThrow(DomainError)
    gate.resolve(undefined)
    await new Promise((r) => setTimeout(r, 5))
  })

  it('tracks pipeline states and schedules restart on success with assetsBaseUrl passthrough', async () => {
    const gate = deferred<undefined>()
    const received: string[] = []
    const { job } = makeJob({
      runSelfUpdate: async ({ tagName, onState }) => {
        received.push(tagName)
        onState?.('verifying')
        await gate.promise
      },
    })
    const restartCalls: string[][] = []
    job.start('v9.9.9', {
      restart: (r) => restartCalls.push([...r]),
      assetsBaseUrl: 'https://mirror.example/download/v9.9.9',
    })
    expect(job.statusFor().state).toBe('verifying')
    gate.resolve(undefined)
    await new Promise((r) => setTimeout(r, 5))
    expect(job.statusFor().state).toBe('restarting')
    expect(restartCalls).toEqual([['bin/server.js']])
    expect(received).toEqual(['v9.9.9'])
  })

  it('marks the job failed on pipeline error and allows a retry', async () => {
    let attempt = 0
    const { job } = makeJob({
      runSelfUpdate: async () => {
        attempt += 1
        if (attempt === 1) {
          throw new Error('更新包校验失败，已中止')
        }
      },
    })
    job.start('v9.9.9', { restart: () => undefined })
    await new Promise((r) => setTimeout(r, 5))
    expect(job.statusFor()).toMatchObject({ state: 'failed', error: '更新包校验失败，已中止', targetVersion: 'v9.9.9' })
    expect(() => job.start('v9.9.10', { restart: () => undefined })).not.toThrow()
    await new Promise((r) => setTimeout(r, 5))
  })

  it('localizes a pipeline descriptor on the failed status per requested locale', async () => {
    let calls = 0
    const { job } = makeJob({
      runSelfUpdate: async () => {
        calls += 1
        if (calls === 1) {
          throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.archiveHashMismatch'))
        }
      },
    })
    job.start('v9.9.9', { restart: () => undefined })
    await new Promise((r) => setTimeout(r, 5))
    expect(job.statusFor().error).toBe('更新包校验失败，已中止')
    expect(job.statusFor('en-US').error).toBe('The update package checksum did not match; the update was aborted')
    expect(job.statusFor('zh-TW').error).toBe('更新套件校驗失敗，已中止')
    job.start('v9.9.10', { restart: () => undefined })
    await new Promise((r) => setTimeout(r, 5))
  })
})
