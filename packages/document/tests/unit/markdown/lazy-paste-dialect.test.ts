import type { PasteDialectChunk } from '@kobato/document/markdown/lazy-paste-dialect'

import { pasteDialect } from '@kobato/document/markdown/paste-dialect'
import { describe, expect, it, vi } from 'vitest'

const CHUNK: PasteDialectChunk = { pasteDialect }

async function importLazyPasteDialect() {
  vi.resetModules()
  return import('@kobato/document/markdown/lazy-paste-dialect')
}

describe('loadPasteDialect', () => {
  it('resolves with the loaded chunk and invokes the loader once for repeated calls', async () => {
    const { loadPasteDialect } = await importLazyPasteDialect()
    const load = vi.fn().mockResolvedValue(CHUNK)

    await expect(loadPasteDialect(load)).resolves.toBe(CHUNK)
    await expect(loadPasteDialect(load)).resolves.toBe(CHUNK)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('invokes the loader again after a rejected load and resolves with the chunk', async () => {
    const { loadPasteDialect } = await importLazyPasteDialect()
    const load = vi.fn().mockRejectedValueOnce(new Error('chunk fetch failed')).mockResolvedValueOnce(CHUNK)

    await expect(loadPasteDialect(load)).rejects.toThrow('chunk fetch failed')
    expect(load).toHaveBeenCalledTimes(1)

    await expect(loadPasteDialect(load)).resolves.toBe(CHUNK)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('shares one in-flight load between concurrent callers and rejects both without loading a dialect', async () => {
    const { getLoadedPasteDialect, loadPasteDialect } = await importLazyPasteDialect()
    let rejectLoad: (error: Error) => void = () => undefined
    const load = vi.fn(
      () =>
        new Promise<PasteDialectChunk>((_resolve, reject) => {
          rejectLoad = reject
        }),
    )

    const first = loadPasteDialect(load)
    const second = loadPasteDialect(load)
    expect(load).toHaveBeenCalledTimes(1)

    rejectLoad(new Error('chunk fetch failed'))
    await expect(first).rejects.toThrow('chunk fetch failed')
    await expect(second).rejects.toThrow('chunk fetch failed')
    expect(getLoadedPasteDialect()).toBeNull()
  })

  it('exposes no dialect before a load and the registered dialect after registration', async () => {
    const { getLoadedPasteDialect, loadPasteDialect, registerLoadedPasteDialect } = await importLazyPasteDialect()

    expect(getLoadedPasteDialect()).toBeNull()

    const load = vi.fn().mockRejectedValue(new Error('chunk fetch failed'))
    await expect(loadPasteDialect(load)).rejects.toThrow('chunk fetch failed')
    expect(getLoadedPasteDialect()).toBeNull()

    registerLoadedPasteDialect(CHUNK)
    expect(getLoadedPasteDialect()).toBe(CHUNK.pasteDialect)
  })
})
