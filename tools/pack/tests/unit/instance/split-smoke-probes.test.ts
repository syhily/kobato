import {
  bootstrapCsrfToken,
  describeHeadlessChrome,
  extractAssetUrls,
  extractCspNonces,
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
})

describe('instance/split-smoke-probes — extractCspNonces', () => {
  const nonceDocument = [
    '<html lang="en"><head>',
    '<script nonce="abc123" src="/assets/entry.client.js"></script>',
    '<script nonce="abc123">console.log(1)</script>',
    '</head><body></body></html>',
  ].join('')

  it('pairs the CSP header nonce with every script-tag nonce', () => {
    const pair = extractCspNonces("default-src 'self'; script-src 'nonce-abc123'", nonceDocument)
    expect(pair.headerNonce).toBe('abc123')
    expect(pair.scriptNonces).toEqual(['abc123', 'abc123'])
  })

  it('answers a null header nonce when the CSP carries none, and no script nonces for a script-free body', () => {
    expect(extractCspNonces("default-src 'self'", nonceDocument)).toEqual({
      headerNonce: null,
      scriptNonces: ['abc123', 'abc123'],
    })
    expect(extractCspNonces(null, '<p>no scripts here</p>')).toEqual({ headerNonce: null, scriptNonces: [] })
  })

  it('extracts divergent script nonces so the phase assertions can catch the mismatch', () => {
    const pair = extractCspNonces(
      "script-src 'nonce-one'",
      '<script nonce="one"></script><script nonce="two"></script>',
    )
    expect(pair.scriptNonces).toEqual(['one', 'two'])
    expect(pair.scriptNonces.every((nonce) => nonce === pair.headerNonce)).toBe(false)
  })
})

describe('instance/split-smoke-probes — extractAssetUrls', () => {
  it('extracts the unique src/href URLs captured by the pattern', () => {
    const body = '<link href="/assets/one.js"><script src="/assets/two.js"></script><a href="/posts/x">y</a>'
    expect(extractAssetUrls(body, /(?:src|href)="(\/assets\/[^"]+)"/g)).toEqual(['/assets/one.js', '/assets/two.js'])
  })

  it('de-duplicates repeated URLs and answers them in first-seen order', () => {
    const body = '<script src="/a.js"></script><script src="/b.js"></script><script src="/a.js"></script>'
    expect(extractAssetUrls(body, /(?:src|href)="(\/[^"]+\.js)"/g)).toEqual(['/a.js', '/b.js'])
  })

  it('answers an empty list when the document references nothing matching', () => {
    expect(extractAssetUrls('<p>no assets</p>', /(?:src|href)="(\/assets\/[^"]+)"/g)).toEqual([])
  })
})

describe('instance/split-smoke-probes — bootstrapCsrfToken', () => {
  it('extracts the csrfToken from the bootstrap envelope json', () => {
    expect(bootstrapCsrfToken({ json: { csrfToken: 'tok', installState: 'noAdmin' } })).toBe('tok')
  })

  it('answers null for a non-envelope, a missing json field, or a non-string token', () => {
    expect(bootstrapCsrfToken(null)).toBeNull()
    expect(bootstrapCsrfToken('envelope')).toBeNull()
    expect(bootstrapCsrfToken({})).toBeNull()
    expect(bootstrapCsrfToken({ json: { installState: 'noAdmin' } })).toBeNull()
    expect(bootstrapCsrfToken({ json: { csrfToken: 42 } })).toBeNull()
  })
})
