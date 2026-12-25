import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { DEFAULT_LABELS, lookupLabel, resolveLabels } from '@kobato/inkling/labels/inkling-labels'
import { describe, expect, it } from 'vitest'

describe('labels', () => {
  describe('resolveLabels', () => {
    it('falls back to the English default for missing keys', () => {
      const labels = resolveLabels({ 'placeholder.editor': '在此处开始编写内容…' })

      expect(labels['placeholder.editor']).toBe('在此处开始编写内容…')
      expect(labels['menu.image.label']).toBe(DEFAULT_LABELS['menu.image.label'])
    })

    it('applies a full override table', () => {
      const override = testFixture<typeof DEFAULT_LABELS>(
        Object.fromEntries(Object.keys(DEFAULT_LABELS).map((key) => [key, `zh:${key}`])),
      )
      const labels = resolveLabels(override)

      for (const key of testFixture<Array<keyof typeof DEFAULT_LABELS>>(Object.keys(DEFAULT_LABELS))) {
        expect(labels[key]).toBe(`zh:${key}`)
      }
    })

    it('returns the defaults unchanged for empty or missing input', () => {
      expect(resolveLabels()).toEqual(DEFAULT_LABELS)
      expect(resolveLabels({})).toEqual(DEFAULT_LABELS)
    })

    it('does not mutate DEFAULT_LABELS', () => {
      resolveLabels({ 'toolbar.bold': '加粗' })
      expect(DEFAULT_LABELS['toolbar.bold']).toBe('Bold')
    })
  })

  describe('lookupLabel', () => {
    it('resolves a known key from the table', () => {
      expect(lookupLabel(DEFAULT_LABELS, 'menu.image.label', 'Image')).toBe('Image')
    })

    it('falls back for an unknown key (e.g. a host card labelKey)', () => {
      expect(lookupLabel(DEFAULT_LABELS, 'menu.music.label', 'Music')).toBe('Music')
    })
  })

  describe('the host menu-label namespace', () => {
    it('resolves menu.host.* overrides through the same merge channel', () => {
      const labels = resolveLabels({
        'menu.host.music-player.label': '音乐播放器',
        'menu.host.music-player.desc': '嵌入一首音乐库中的歌曲',
      })

      expect(lookupLabel(labels, 'menu.host.music-player.label', 'Music player')).toBe('音乐播放器')
      expect(lookupLabel(labels, 'menu.host.music-player.desc', 'Embed a song')).toBe('嵌入一首音乐库中的歌曲')
    })

    it('falls back to the entry text when the host namespace carries no override', () => {
      expect(lookupLabel(resolveLabels(), 'menu.host.music-player.label', 'Music player')).toBe('Music player')
      expect(lookupLabel(DEFAULT_LABELS, 'menu.host.music-player.label', 'Music player')).toBe('Music player')
    })

    it('keeps the input type closed outside the host namespace', () => {
      resolveLabels({
        'menu.host.music-player.label': '音乐播放器',
        // @ts-expect-error — a bare host labelKey is not a table key: only the menu.host.* namespace is open
        'menu.music-player.label': '音乐播放器',
      })
    })
  })

  it('pins the full key list', () => {
    expect(Object.keys(DEFAULT_LABELS).sort()).toMatchSnapshot()
  })
})
