import { readSource, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const HTTP = 'packages/server/src/http'
const RUNNER = 'packages/server/src/http/pipelines/public-read.ts'

describe('public content read page views', () => {
  it('only the shared public-read runner calls trackPageView under http/', () => {
    const sites = walkFiles(HTTP, { extensions: ['.ts'] }).filter((file) => readSource(file).includes('trackPageView('))
    expect(
      sites,
      'a served public content read records exactly one page view — record it only through the shared runner so redirects and 304s never track',
    ).toEqual([RUNNER])
  })
})
