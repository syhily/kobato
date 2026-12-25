import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import extractVideoMetadata from '@kobato/inkling/utils/extract-video-metadata'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class MockCanvas {
  width = 0
  height = 0

  getContext() {
    return {
      drawImage: vi.fn(),
      canvas: this,
    }
  }

  toBlob(callback: (blob: Blob) => void, _type?: string, _quality?: number) {
    callback(new Blob(['thumbnail'], { type: 'image/jpeg' }))
  }
}

class MockVideo extends EventTarget {
  muted = false
  playsInline = false
  src = ''
  duration = 10
  videoWidth = 100
  videoHeight = 50
  private _currentTime = 0

  get currentTime() {
    return this._currentTime
  }

  set currentTime(value: number) {
    this._currentTime = value
    queueMicrotask(() => this.dispatchEvent(new Event('seeked')))
  }

  load() {
    this.dispatchEvent(new Event('loadedmetadata'))
    this.dispatchEvent(new Event('canplay'))
  }
}

describe('extractVideoMetadata', () => {
  const originalCreateElement = testFixture<(tagName: string) => HTMLElement>(Reflect.get(document, 'createElement'))
  const originalCreateObjectURL = testFixture<typeof URL.createObjectURL>(Reflect.get(URL, 'createObjectURL'))
  const originalRevokeObjectURL = testFixture<typeof URL.revokeObjectURL>(Reflect.get(URL, 'revokeObjectURL'))

  let revokeObjectURL: ReturnType<typeof vi.fn<(url: string) => void>>

  beforeEach(() => {
    revokeObjectURL = vi.fn<(url: string) => void>()
    URL.createObjectURL = () => 'blob://video'
    URL.revokeObjectURL = revokeObjectURL

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'video') {
        return testFixture<HTMLElement>(new MockVideo())
      }
      if (tagName === 'canvas') {
        return testFixture<HTMLElement>(new MockCanvas())
      }
      return originalCreateElement.call(document, tagName)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
  })

  it('resolves with video metadata and a thumbnail blob', async () => {
    const file = new File(['video'], 'test.mp4', { type: 'video/mp4' })

    const result = await extractVideoMetadata(file)

    expect(result.duration).toBe(10)
    expect(result.width).toBe(100)
    expect(result.height).toBe(50)
    expect(result.mimeType).toBe('video/mp4')
    expect(result.thumbnailBlob).toBeInstanceOf(Blob)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob://video')
  })

  it('rejects when the video fails to load — and still releases the object URL', async () => {
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'video') {
        const video = new MockVideo()
        video.load = () => video.dispatchEvent(new Event('error'))
        return testFixture<HTMLElement>(video)
      }
      return originalCreateElement.call(document, tagName)
    })

    const file = new File(['video'], 'test.mp4', { type: 'video/mp4' })

    await expect(extractVideoMetadata(file)).rejects.toThrow('Failed to load video metadata')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob://video')
  })

  it('rejects when the video load hangs past the timeout — and still releases the object URL', async () => {
    vi.useFakeTimers()
    try {
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        if (tagName === 'video') {
          const video = new MockVideo()
          video.load = () => undefined
          return testFixture<HTMLElement>(video)
        }
        return originalCreateElement.call(document, tagName)
      })

      const file = new File(['video'], 'test.mp4', { type: 'video/mp4' })

      const assertion = expect(extractVideoMetadata(file)).rejects.toThrow('timed out')
      await vi.advanceTimersByTimeAsync(15_000)
      await assertion
      expect(revokeObjectURL).toHaveBeenCalledWith('blob://video')
    } finally {
      vi.useRealTimers()
    }
  })
})
