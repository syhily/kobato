import { asRoute } from '@kobato/test/route-test-utils'
import { renderInRouter, stableHtml } from '@tests/utils/render'
import { describe, expect, it } from 'vitest'

import BrandingRoute from '@/routes/admin/library/branding'

describe('snapshot: routes/admin/library/branding', () => {
  it('renders the branding route', () => {
    const Route = asRoute(BrandingRoute)
    const html = stableHtml(renderInRouter(<Route loaderData={{ branding: null }} />, '/admin/library/branding'))
    expect(html).toContain('品牌素材')
  })
})
