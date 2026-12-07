import { readSource, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const SRC = 'packages/server/src'
const NOT_MODIFIED = /['"]not-modified['"]/
const ANSWERS = [
  'packages/server/src/http/media-resource.ts',
  'packages/server/src/http/pipelines/public-read.ts',
  'packages/server/src/http/pipelines/resource-read.ts',
]

describe('conditional resource read verdicts', () => {
  it('only the two shared runners and the media answer write a not-modified payload under src/', () => {
    const sites = walkFiles(SRC, { extensions: ['.ts'] }).filter((file) => NOT_MODIFIED.test(readSource(file)))
    expect(
      sites,
      'a conditional resource read answers 304 through the shared runner — controllers declare a resource profile and never hand-write a not-modified answer',
    ).toEqual(ANSWERS)
  })
})
