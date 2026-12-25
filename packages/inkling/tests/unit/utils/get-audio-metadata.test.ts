import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { getAudioMetadata } from '@kobato/inkling/utils/get-audio-metadata'
import { afterEach, describe, expect, it } from 'vitest'

describe('getAudioMetadata', () => {
  const OriginalAudio = globalThis.Audio

  afterEach(() => {
    globalThis.Audio = OriginalAudio
  })

  it('resolves with duration when metadata loads', async () => {
    globalThis.Audio = testFixture<typeof Audio>(
      class MockAudio extends EventTarget {
        duration = 123.456

        get src() {
          return ''
        }

        set src(_url: string) {
          queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata')))
        }
      },
    )

    await expect(getAudioMetadata('https://example.com/audio.mp3')).resolves.toEqual({
      duration: 123.456,
    })
  })

  it('rejects when the audio fails to load', async () => {
    globalThis.Audio = testFixture<typeof Audio>(
      class MockAudio extends EventTarget {
        duration = 0

        get src() {
          return ''
        }

        set src(_url: string) {
          queueMicrotask(() => this.dispatchEvent(new Event('error')))
        }
      },
    )

    await expect(getAudioMetadata('https://example.com/broken.mp3')).rejects.toThrow(
      'Failed to load audio metadata from https://example.com/broken.mp3',
    )
  })
})
