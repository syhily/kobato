import { routeArgsOf } from '@tests/utils/route-meta'
import { describe, expect, it } from 'vitest'

import { loader } from '@/routes/not-found'

describe('route: public/not-found', () => {
  describe('loader', () => {
    it('throws a 404 response', () => {
      expect(() => loader(routeArgsOf(loader, { request: new Request('https://example.com/missing') }))).toThrow()
    })
  })
})
