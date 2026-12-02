import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { renderToHtml } from '@tests/utils/render'
import { describe, expect, it } from 'vitest'

import { Image, RawImage } from '@/ui/design/components/Image'

describe('snapshot: Image', () => {
  it('renders an optimized img tag with the test asset host', () => {
    const html = renderToHtml(<Image src="/images/cover.png" alt="Cover" width={600} height={400} />)
    expect(html).toContain('src="/images/cover.png"')
    expect(html).toContain('alt="Cover"')
    expect(html).toContain('width="600"')
    expect(html).toContain('height="400"')
    expect(html).toContain('loading="lazy"')
  })

  it('renders a raw image with explicit asset host and url template', () => {
    const html = renderToHtml(
      <RawImage
        src="https://assets.example.com/photo.jpg"
        alt="Photo"
        width={800}
        height={600}
        sizes="(max-width: 1200px) 100vw, 800px"
        assetHost="assets.example.com"
        urlTemplate="/{width}x{height}/q{quality}/{src}"
      />,
    )
    expect(html).toContain('alt="Photo"')
    expect(html).toContain('srcSet=')
    expect(html).toContain('sizes=')
  })

  it('keeps the plain site-owned src while S3 is primary without a template', () => {
    const html = renderToHtml(<Image src="/storage/images/a.jpg" alt="A" width={300} height={150} />)
    expect(html).toContain('src="/storage/images/a.jpg"')
    expect(html).not.toContain('srcSet=')
  })

  it('requests sized variants of site-owned srcs while the local driver serves them', () => {
    const assets = TEST_BLOG_SETTINGS_BUNDLE.assets!
    const html = renderToHtml(
      <Image src="/storage/images/a.jpg" alt="A" width={300} height={150} sizes="(max-width: 600px) 100vw, 300px" />,
      {
        settings: {
          ...TEST_BLOG_SETTINGS_BUNDLE,
          assets: { ...assets, storage: { ...assets.storage, enabled: false } },
        },
      },
    )
    expect(html).toContain('src="/storage/images/a.jpg?w=300&amp;h=150"')
    expect(html).toContain('srcSet="/storage/images/a.jpg?w=256&amp;h=128 256w')
  })
})
