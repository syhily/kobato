import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { highlightAuditLogDetails } from '@kobato/server/domains/audit/highlight'
import { SHIKI_THEMES, type createShikiHighlighter } from '@kobato/server/infra/lexical/shiki'
import { describe, expect, it, vi } from 'vitest'

type HighlighterInstance = Awaited<ReturnType<typeof createShikiHighlighter>>

function fakeLoader(html = '<pre>html</pre>') {
  const codeToHtml = vi.fn(() => html)
  const loader = vi.fn(async () => testFixture<HighlighterInstance>({ codeToHtml }))
  return { loader, codeToHtml }
}

describe('highlightAuditLogDetails', () => {
  it('returns null for null details without loading the highlighter', async () => {
    const { loader } = fakeLoader()
    expect(await highlightAuditLogDetails(null, loader)).toBeNull()
    expect(loader).not.toHaveBeenCalled()
  })

  it('highlights JSON details with Shiki', async () => {
    const { loader, codeToHtml } = fakeLoader('<pre>html</pre>')
    expect(await highlightAuditLogDetails({ user: 'alice', action: 'login' }, loader)).toBe('<pre>html</pre>')
    expect(codeToHtml).toHaveBeenCalledWith(JSON.stringify({ user: 'alice', action: 'login' }, null, 2), {
      lang: 'json',
      themes: SHIKI_THEMES,
      defaultColor: false,
    })
  })

  it('returns null when Shiki throws', async () => {
    const loader = vi.fn(async () => {
      throw new Error('shiki failed')
    })
    expect(await highlightAuditLogDetails({ user: 'alice' }, loader)).toBeNull()
  })

  it('uses the provided loader across calls without internal caching of fake loader', async () => {
    const codeToHtml = vi.fn(() => '<pre>x</pre>')
    const loader = vi.fn(async () => testFixture<HighlighterInstance>({ codeToHtml }))
    await highlightAuditLogDetails({ a: 1 }, loader)
    await highlightAuditLogDetails({ b: 2 }, loader)
    expect(codeToHtml).toHaveBeenCalledTimes(2)
  })
})
