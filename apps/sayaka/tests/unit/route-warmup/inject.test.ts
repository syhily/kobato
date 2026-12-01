import { describe, expect, it } from 'vitest'

import { injectWarmupChunks } from '@/route-warmup/inject'

const SENTINEL = '__ROUTE_WARMUP_CHUNKS__'

describe('injectWarmupChunks', () => {
  it('injects the chunk list into a backtick-quoted sentinel (real oxc-minifier output)', () => {
    const script = `(function(){var e=\`${SENTINEL}\`;function t(e){return e.length}t(e)})();`
    const chunks = ['/assets/a.js', '/assets/b.js']

    const out = injectWarmupChunks(script, chunks, SENTINEL)

    expect(out).not.toContain(SENTINEL)
    expect(out).toContain('var e=["/assets/a.js","/assets/b.js"]')
    expect(out).toContain('function t(e){return e.length}t(e)})();')
  })

  it.each([
    ['backtick', '`'],
    ['single', "'"],
    ['double', '"'],
  ])('matches a %s-quoted sentinel (consuming the quotes)', (_name, quote) => {
    const script = `e=${quote}${SENTINEL}${quote}`
    expect(injectWarmupChunks(script, ['/x.js'], SENTINEL)).toBe('e=["/x.js"]')
  })

  it('does not expand `$` sequences in chunk paths (function replacement)', () => {
    const chunks = ['/a?$1=2&b=$&c']
    const out = injectWarmupChunks(`e=\`${SENTINEL}\``, chunks, SENTINEL)
    expect(out).toBe('e=["/a?$1=2&b=$&c"]')
  })

  it('returns the script unchanged when the sentinel is absent', () => {
    const script = 'var e=[];'
    expect(injectWarmupChunks(script, ['/a.js'], SENTINEL)).toBe(script)
  })

  it('injects an empty array when there are no chunks', () => {
    expect(injectWarmupChunks(`e=\`${SENTINEL}\``, [], SENTINEL)).toBe('e=[]')
  })

  it('escapes regex metacharacters in the sentinel it is given', () => {
    const script = 'e="__W.A.R_M*U__"'
    expect(injectWarmupChunks(script, ['/x.js'], '__W.A.R_M*U__')).toBe('e=["/x.js"]')
  })
})
