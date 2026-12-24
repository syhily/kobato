import { SOCIAL_NETWORKS } from '@kobato/api/floor/settings/socials'
import { describe, expect, it } from 'vitest'

import { SOCIAL_NETWORK_ICONS } from '../../../src/document/brand'

describe('the brand icon registry', () => {
  it('covers exactly the social networks the contract enumerates', () => {
    expect(Object.keys(SOCIAL_NETWORK_ICONS).sort()).toEqual([...SOCIAL_NETWORKS].sort())
  })

  it('resolves every network to a module value', () => {
    for (const icon of Object.values(SOCIAL_NETWORK_ICONS)) {
      expect(icon).toBeDefined()
    }
  })
})
