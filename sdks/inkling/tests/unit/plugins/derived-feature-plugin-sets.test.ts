import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling-internal/plugins/cardless-core-plugins'
import { CORE_PLUGINS } from '@kobato/inkling-internal/plugins/CorePlugins'
import { DEFAULT_FEATURE_PLUGINS } from '@kobato/inkling-internal/plugins/DefaultFeaturePlugins'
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
