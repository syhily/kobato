import {
  describeHeadlessChrome,
  HEADLESS_CHROME_ENV,
  resolveHeadlessChrome,
} from '@kobato/pack/instance/split-smoke-probes'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

describe('instance/split-smoke-probes — headlessChrome', () => {
  let dir: string | null = null

  afterEach(() => {
    if (dir !== null) {
      rmSync(dir, { recursive: true, force: true })
      dir = null
    }
  })

  function executable(name: string, mode: number = 0o755): string {
    dir ??= mkdtempSync(join(tmpdir(), 'kobato-headless-chrome-'))
    const path = join(dir, name)
    writeFileSync(path, '#!/bin/sh\n', { mode })
    return path
  }

  it('answers the executable the override names, whatever the platform', () => {
    const chrome = executable('chrome')
    expect(resolveHeadlessChrome(chrome, 'sunos')).toBe(chrome)
    expect(describeHeadlessChrome(chrome)).toBe(chrome)
  })

  it('answers null for an override that is missing, not a file, or not executable', () => {
    const plain = executable('not-executable', 0o644)
    expect(resolveHeadlessChrome(join(tmpdir(), 'no-such-chrome'), 'sunos')).toBeNull()
    expect(resolveHeadlessChrome(plain, 'sunos')).toBeNull()
    dir ??= mkdtempSync(join(tmpdir(), 'kobato-headless-chrome-'))
    expect(resolveHeadlessChrome(dir, 'sunos')).toBeNull()
  })

  it('falls back to the platform candidates and names the switch when none exists', () => {
    expect(resolveHeadlessChrome('', 'sunos')).toBeNull()
    expect(resolveHeadlessChrome(undefined, 'sunos')).toBeNull()
    expect(describeHeadlessChrome(null)).toContain(HEADLESS_CHROME_ENV)
  })

  it('resolves the installed macOS Chrome without an override', () => {
    expect(resolveHeadlessChrome(undefined, 'darwin')).toBe(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    )
  })
})
