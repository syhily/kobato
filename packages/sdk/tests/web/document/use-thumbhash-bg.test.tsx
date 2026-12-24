import { renderHookValue } from '@kobato/sdk/tests/utils/hook'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const VALID_THUMBHASH_A = 'cucFBwBdaXiMlnV7h/h3toZnxfXGTF8M'
const VALID_THUMBHASH_B = '3AcWDwBnh3d/h3iMeJeHd4h3Z/SoBHAE'

beforeEach(() => {
  vi.resetModules()
})

describe('lib/useThumbhashBackground — initial-return gating', () => {
  it('returns undefined when thumbhash is undefined', async () => {
    const { useThumbhashBackground } = await importModule()
    const style = renderHookValue(() => useThumbhashBackground(undefined))
    expect(style).toBeUndefined()
  })

  it('returns undefined when thumbhash is undefined and loaded is true', async () => {
    const { useThumbhashBackground } = await importModule()
    const style = renderHookValue(() => useThumbhashBackground(undefined, true))
    expect(style).toBeUndefined()
  })

  it('returns undefined when loaded is true (image already loaded)', async () => {
    const { useThumbhashBackground } = await importModule()
    const style = renderHookValue(() => useThumbhashBackground(VALID_THUMBHASH_A, true))
    expect(style).toBeUndefined()
  })

  it('returns undefined for a valid thumbhash on first server render', async () => {
    const { useThumbhashBackground } = await importModule()
    const style = renderHookValue(() => useThumbhashBackground(VALID_THUMBHASH_A))
    expect(style).toBeUndefined()
  })
})

describe('lib/useThumbhashBackground — decoder determinism', () => {
  it('the shared decoder is deterministic for a given thumbhash', async () => {
    const { thumbHashToDataURL } = await import('@kobato/api/floor/assets/thumbhash')
    const a = thumbHashToDataURL(decodeBase64(VALID_THUMBHASH_A))
    const b = thumbHashToDataURL(decodeBase64(VALID_THUMBHASH_A))
    expect(a).toBe(b)
    expect(a).toMatch(/^data:image\/png;base64,/)
  })

  it('the shared decoder produces distinct output for distinct thumbhashes', async () => {
    const { thumbHashToDataURL } = await import('@kobato/api/floor/assets/thumbhash')
    const a = thumbHashToDataURL(decodeBase64(VALID_THUMBHASH_A))
    const b = thumbHashToDataURL(decodeBase64(VALID_THUMBHASH_B))
    expect(a).not.toBe(b)
  })
})

describe('lib/useThumbhashBackground — decode-failure fallback', () => {
  afterEach(() => {
    vi.doUnmock('@kobato/api/floor/assets/thumbhash')
  })

  it('a throwing decoder does not propagate from the hook (returns undefined)', async () => {
    vi.doMock('@kobato/api/floor/assets/thumbhash', () => ({
      thumbHashToDataURL: vi.fn(() => {
        throw new Error('decode exploded')
      }),
    }))
    const { useThumbhashBackground } = await importModule()
    expect(() => renderHookValue(() => useThumbhashBackground(VALID_THUMBHASH_A))).not.toThrow()
  })
})

describe('lib/useThumbhashBackground — input transitions', () => {
  it('returns undefined when loaded is true even with a valid thumbhash', async () => {
    const { useThumbhashBackground } = await importModule()
    expect(renderHookValue(() => useThumbhashBackground(VALID_THUMBHASH_A, true))).toBeUndefined()
  })

  it('returns undefined on server render for any thumbhash', async () => {
    const { useThumbhashBackground } = await importModule()
    expect(renderHookValue(() => useThumbhashBackground(VALID_THUMBHASH_B))).toBeUndefined()
  })
})

async function importModule() {
  return import('@kobato/sdk/document/use-thumbhash-bg')
}

function decodeBase64(value: string): Uint8Array {
  const binary = typeof atob === 'function' ? atob(value) : Buffer.from(value, 'base64').toString('binary')
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}
