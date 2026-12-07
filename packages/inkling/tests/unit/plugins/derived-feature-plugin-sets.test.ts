import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling/plugins/cardless-core-plugins'
import { CORE_PLUGINS } from '@kobato/inkling/plugins/CorePlugins'
import { DEFAULT_FEATURE_PLUGINS } from '@kobato/inkling/plugins/DefaultFeaturePlugins'
import { NESTED_CORE_PLUGINS } from '@kobato/inkling/plugins/nested-core-plugins'
import { describe, expect, it } from 'vitest'

describe('default feature plugin set', () => {
  it('assigns every entry a unique render key', () => {
    const keys = DEFAULT_FEATURE_PLUGINS.map((entry) => entry.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('core plugin set', () => {
  it('assigns every entry a unique render key', () => {
    const keys = CORE_PLUGINS.map((entry) => entry.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('shares no keys with the feature plugin set', () => {
    const featureKeys = new Set(DEFAULT_FEATURE_PLUGINS.map((entry) => entry.key))
    expect(CORE_PLUGINS.filter((entry) => featureKeys.has(entry.key))).toEqual([])
  })

  it('pins the default surface plugin keys', () => {
    expect({
      core: CORE_PLUGINS.map((entry) => entry.key),
      features: DEFAULT_FEATURE_PLUGINS.map((entry) => entry.key),
    }).toMatchSnapshot()
  })
})

describe('cardless core plugin set', () => {
  const CARD_ONLY_KEYS = new Set(['card-picker-host', 'drag-drop-reorder'])

  it('is the core set minus the card-only entries, order preserved', () => {
    expect(CARDLESS_CORE_PLUGINS.map((entry) => entry.key)).toEqual(
      CORE_PLUGINS.map((entry) => entry.key).filter((key) => !CARD_ONLY_KEYS.has(key)),
    )
  })

  it('assigns every entry a unique render key', () => {
    const keys = CARDLESS_CORE_PLUGINS.map((entry) => entry.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('nested core plugin set', () => {
  const NESTED_ONLY_KEYS = ['nested-editor-protocol', 'emoji-picker']

  it('is the cardless set plus the nested-only entries, order preserved', () => {
    expect(NESTED_CORE_PLUGINS.map((entry) => entry.key)).toEqual([
      ...CARDLESS_CORE_PLUGINS.map((entry) => entry.key),
      ...NESTED_ONLY_KEYS,
    ])
  })

  it('assigns every entry a unique render key', () => {
    const keys = NESTED_CORE_PLUGINS.map((entry) => entry.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})
