import type { Database } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { afterEach, describe, expect, it } from 'vitest'

import { runBootSteps, type BootStep } from '../../../../src/bootstrap/boot-steps'
import { __installDevHostStateForTests, __resetDevHostStateForTests } from '../../../../src/infra/dev-host-state'

function recordingCtx(): { db: Database } {
  return { db: unsafeCast<Database>({}) }
}

afterEach(() => {
  __resetDevHostStateForTests()
})

function recordingStep(name: string, runs: string[], options: { once?: boolean } = {}): BootStep {
  return {
    name,
    once: options.once,
    run: () => {
      runs.push(name)
    },
  }
}

function failingStep(name: string, error: Error): BootStep {
  return {
    name,
    run: () => {
      throw error
    },
  }
}

function detachedStep(name: string, detached: Promise<void>): BootStep {
  return {
    name,
    run: () => {
      void detached
    },
  }
}

describe('bootstrap/boot-steps — runBootSteps', () => {
  it('runs the steps in order and reports the executed names', async () => {
    __installDevHostStateForTests()
    const runs: string[] = []
    const steps = [recordingStep('a', runs), recordingStep('b', runs), recordingStep('c', runs)]

    const executed = await runBootSteps(steps, recordingCtx())

    expect(executed).toEqual(['a', 'b', 'c'])
    expect(runs).toEqual(['a', 'b', 'c'])
  })

  it('skips the once steps after a completed run and marks the flag', async () => {
    const state = __installDevHostStateForTests()
    const runs: string[] = []
    const steps = [recordingStep('once-a', runs, { once: true }), recordingStep('always-b', runs)]

    expect(await runBootSteps(steps, recordingCtx())).toEqual(['once-a', 'always-b'])
    expect(state.flags.get('bootStepsRan')).toBe(true)
    expect(await runBootSteps(steps, recordingCtx())).toEqual(['always-b'])
    expect(runs).toEqual(['once-a', 'always-b', 'always-b'])
  })

  it('aborts at the first failing step, skips the later steps, and leaves the once steps pending', async () => {
    const state = __installDevHostStateForTests()
    const runs: string[] = []
    const failure = new Error('step exploded')
    const steps = [
      recordingStep('first', runs),
      failingStep('second', failure),
      recordingStep('never-runs', runs),
      recordingStep('never-once', runs, { once: true }),
    ]

    await expect(runBootSteps(steps, recordingCtx())).rejects.toBe(failure)
    expect(runs).toEqual(['first'])
    expect(state.flags.get('bootStepsRan')).toBeUndefined()

    expect(await runBootSteps([recordingStep('never-once', runs, { once: true })], recordingCtx())).toEqual([
      'never-once',
    ])
    expect(runs).toEqual(['first', 'never-once'])
  })

  it('resolves past a detached step without awaiting its promise', async () => {
    __installDevHostStateForTests()
    let resolveDetached!: () => void
    const detached = new Promise<void>((resolve) => {
      resolveDetached = resolve
    })

    const executed = await runBootSteps([detachedStep('detached', detached)], recordingCtx())

    expect(executed).toEqual(['detached'])
    resolveDetached()
  })

  it('runs the once steps of a fresh boot when the dev-host store is absent', async () => {
    const runs: string[] = []
    const steps = [recordingStep('once-a', runs, { once: true }), recordingStep('always-b', runs)]

    expect(await runBootSteps(steps, recordingCtx())).toEqual(['once-a', 'always-b'])
    expect(runs).toEqual(['once-a', 'always-b'])
  })
})
