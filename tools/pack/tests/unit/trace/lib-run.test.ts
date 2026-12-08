import { errorMessage } from '@kobato/pack/instance/process'
import { run } from '@kobato/pack/trace/lib'
import process from 'node:process'
import { describe, expect, it } from 'vitest'

describe('trace/lib — run', () => {
  it('redacts secret-bearing arguments in the failure message and answers allowFailure outcomes', () => {
    expect(() => run(process.execPath, ['-e', 'process.exit(1)', 'ZO_ROOT_USER_PASSWORD=super-secret'])).toThrow(
      'ZO_ROOT_USER_PASSWORD=***',
    )
    try {
      run(process.execPath, ['-e', 'process.exit(1)', 'ZO_ROOT_USER_PASSWORD=super-secret'])
      expect.unreachable('a failing command must throw')
    } catch (error) {
      const message = errorMessage(error)
      expect(message).toContain('ZO_ROOT_USER_PASSWORD=***')
      expect(message).not.toContain('super-secret')
    }

    const allowed = run(process.execPath, ['-e', 'process.exit(3)', 'ZO_ROOT_USER_PASSWORD=super-secret'], {
      allowFailure: true,
    })
    expect(allowed.status).toBe(3)
  })

  it('fails a missing binary with Could not run, even under allowFailure, without leaking args', () => {
    expect(() => run('kobato-no-such-binary', ['ZO_ROOT_USER_PASSWORD=super-secret'], { allowFailure: true })).toThrow(
      'Could not run kobato-no-such-binary:',
    )
    try {
      run('kobato-no-such-binary', ['ZO_ROOT_USER_PASSWORD=super-secret'], { allowFailure: true })
      expect.unreachable('a spawn failure must throw')
    } catch (error) {
      const message = errorMessage(error)
      expect(message).toContain('Could not run kobato-no-such-binary:')
      expect(message).not.toContain('super-secret')
    }
  })
})
