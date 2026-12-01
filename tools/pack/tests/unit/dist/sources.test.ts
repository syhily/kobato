import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { parseReleaseSources } from '@kobato/pack/dist/sources'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.restoreAllMocks()
})

function expectUsageError(argv: string[]): void {
  const exit = vi.spyOn(process, 'exit').mockImplementation(
    unsafeCast<(code?: string | number | null) => never>(() => {
      throw new Error('process.exit')
    }),
  )
  expect(() => parseReleaseSources(argv)).toThrow('process.exit')
  expect(exit).toHaveBeenCalledWith(1)
}

describe('dist/sources — parseReleaseSources', () => {
  it('defaults both apps to the built tarballs', () => {
    const { sources, rest } = parseReleaseSources([])
    expect(sources.kobato).toEqual({
      tarball: join(REPO_ROOT, 'dist', `kobato-${process.platform}-${process.arch}.tar.gz`),
    })
    expect(sources.sayaka).toEqual({
      tarball: join(REPO_ROOT, 'dist', `sayaka-${process.platform}-${process.arch}.tar.gz`),
    })
    expect(rest).toEqual([])
  })

  it('maps two positionals to kobato then sayaka, directories or tarballs, resolved against the repository root', () => {
    const { sources } = parseReleaseSources(['dist/stage/kobato', '/tmp/sayaka-1.0.0.tar.gz'])
    expect(sources).toEqual({
      kobato: { dir: join(REPO_ROOT, 'dist', 'stage', 'kobato') },
      sayaka: { tarball: '/tmp/sayaka-1.0.0.tar.gz' },
    })
  })

  it('keeps a value-taking flag together with its value and still reads both releases', () => {
    const { sources, rest } = parseReleaseSources(['--external', 'https://blog.example.com/', 'a', 'b'])
    expect(rest).toEqual(['--external', 'https://blog.example.com/'])
    expect(sources.kobato).toEqual({ dir: join(REPO_ROOT, 'a') })
    expect(sources.sayaka).toEqual({ dir: join(REPO_ROOT, 'b') })
  })

  it('refuses a lone positional and a valueless --external', () => {
    expectUsageError(['only-one'])
    expectUsageError(['--external'])
  })
})
