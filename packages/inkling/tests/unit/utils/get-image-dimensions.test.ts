import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { getImageDimensions } from '@kobato/inkling/utils/get-image-dimensions'
import { afterEach, describe, expect, it } from 'vitest'

describe('getImageDimensions', () => {
  const OriginalImage = globalThis.Image

  afterEach(() => {
    globalThis.Image = OriginalImage
  })

  it('resolves with natural dimensions when the image loads', async () => {
    globalThis.Image = testFixture<typeof Image>(
      class MockImage extends EventTarget {
        naturalWidth = 120
        naturalHeight = 90

        get src() {
          return ''
        }

        set src(_url: string) {
          queueMicrotask(() => this.dispatchEvent(new Event('load')))
        }
      },
    )

    await expect(getImageDimensions('https://example.com/image.png')).resolves.toEqual({
      width: 120,
      height: 90,
    })
  })

  it('rejects when the image fails to load', async () => {
    globalThis.Image = testFixture<typeof Image>(
      class MockImage extends EventTarget {
        get src() {
          return ''
        }

        set src(_url: string) {
          queueMicrotask(() => this.dispatchEvent(new Event('error')))
        }
      },
    )

    await expect(getImageDimensions('https://example.com/broken.png')).rejects.toThrow('Failed to load image')
  })
})
