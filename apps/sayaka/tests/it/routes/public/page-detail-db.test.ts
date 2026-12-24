import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { createStubKobato, parseLoaderData, stubWithEtag } from '@kobato/sdk/testing/stub-kobato'
import { makeSayakaLoaderArgs } from '@tests/utils/stub-kobato'
import { describe, expect, it } from 'vitest'
import z from 'zod'

import { loader } from '@/routes/page/detail'

const pageBodyResultSchema = z.looseObject({
  bodyHtml: verbatimStringSchema,
  page: z.looseObject({ permalink: verbatimStringSchema, headings: z.array(z.looseObject({})) }),
})

function args(stub: ReturnType<typeof createStubKobato>, request: Request): Parameters<typeof loader>[0] {
  return makeSayakaLoaderArgs({ stub, request, params: { slug: 'about' } }).args
}

function makePayload(bodyHtml: string) {
  return {
    page: {
      title: 'About',
      slug: 'about',
      permalink: '/about',
      headings: [{ depth: 2, text: 'intro', id: 'intro' }],
      lang: 'zh-CN',
    },
    bodyHtml,
    friends: [],
    showFriends: false,
    critical: { commentKey: 'page:1', likes: 0, admin: false, currentUser: null, recentComments: [] },
    draftMarker: null,
  }
}

function stubWith(payload: Record<string, unknown>) {
  return createStubKobato({
    'public.content.pages.bySlug': stubWithEtag('W/"page"', payload),
    'public.content.comments.byKey': () => ({ comments: [], totalCount: 0 }),
    'public.webmentions.list': () => ({ webmentions: [] }),
  })
}

describe('routes/page.detail loader (DB-backed page)', () => {
  it('relays the saved body_html projection untouched', async () => {
    const stub = stubWith(makePayload('<h2 id="intro">intro</h2><p>projected</p>'))

    const result = parseLoaderData(
      await loader(args(stub, new Request('http://localhost/about'))),
      pageBodyResultSchema,
    )
    expect(result.bodyHtml).toBe('<h2 id="intro">intro</h2><p>projected</p>')
  })

  it('preserves headings + permalink so SEO + URL-stable consumers keep working', async () => {
    const stub = stubWith(makePayload('<p>x</p>'))

    const result = parseLoaderData(
      await loader(args(stub, new Request('http://localhost/about'))),
      pageBodyResultSchema,
    )
    const page = result.page
    expect(page.permalink).toBe('/about')
    expect(page.headings).toEqual([{ depth: 2, text: 'intro', id: 'intro' }])
  })
})
