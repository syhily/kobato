import { readRaw } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const PIPELINE = 'packages/server/src/http/middleware-pipeline.ts'

describe('tus protocol middleware order', () => {
  it('registers tusResponseMiddleware before corsMiddleware so CORS-owned preflights and early responses are decorated too', () => {
    const pipeline = readRaw(PIPELINE)
    const tusRegistration = pipeline.indexOf('app.use(tusResponseMiddleware())')
    const corsRegistration = pipeline.indexOf('app.use(corsMiddleware())')

    expect(tusRegistration, 'tusResponseMiddleware must be registered in the middleware pipeline').toBeGreaterThan(-1)
    expect(corsRegistration, 'corsMiddleware must be registered in the middleware pipeline').toBeGreaterThan(-1)
    expect(
      tusRegistration,
      'tusResponseMiddleware must be registered immediately before corsMiddleware so an OPTIONS preflight answered by Hono CORS still gains the capability headers',
    ).toBeLessThan(corsRegistration)
  })

  it('keeps the tus protocol headers out of the oRPC plugin so it never overwrites the procedure-owned values', () => {
    const middleware = readRaw('packages/server/src/http/middlewares/tus-response.ts')
    expect(middleware).toContain("'Tus-Resumable'")
    expect(middleware).not.toContain('upload-offset')
    expect(middleware).not.toContain('upload-length')
    expect(middleware).not.toContain('upload-expires')
    expect(middleware).not.toContain('x-kobato-upload-chunk-size')
  })
})
