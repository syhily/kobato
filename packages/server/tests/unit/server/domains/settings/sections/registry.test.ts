import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { describe, expect, it } from 'vitest'

import {
  buildDefaultSectionPayloads,
  validateSectionDefaults,
} from '../../../../../../src/domains/settings/sections/registry'
import { DomainError } from '../../../../../../src/infra/http/errors'
import { assertInstance } from '../../../../../utils/assert'

const CORRUPT_LIMITS_MESSAGE = 'Invalid input: expected a number, received NaN'

function thrown(fn: () => unknown): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }
  throw new Error('Expected the function to throw')
}

describe('server/domains/settings/sections/registry', () => {
  it('builds parsed default payloads for exactly the sections that ship defaults', () => {
    const payloads = buildDefaultSectionPayloads()
    const seeded = SETTINGS_SECTIONS.filter((section) => SECTION_REGISTRY[section].defaults !== null)

    expect(payloads.map(({ section }) => section)).toEqual(seeded)
    expect(payloads.some(({ section }) => section === 'general')).toBe(false)
    expect(payloads.some(({ section }) => section === 'assets')).toBe(false)
  })

  it('rejects a corrupt section default through the same validator on both paths', () => {
    const mutableRegistry = unsafeCast<Record<string, { defaults: unknown }>>(SECTION_REGISTRY)
    const original = SECTION_REGISTRY.limits
    mutableRegistry.limits = { ...original, defaults: { maxRequestBodySize: 'ten' } }
    try {
      const fromBuilder = assertInstance(
        thrown(() => buildDefaultSectionPayloads()),
        DomainError,
      )
      const fromValidator = assertInstance(
        thrown(() => validateSectionDefaults({ ...original, defaults: { maxRequestBodySize: 'ten' } })),
        DomainError,
      )

      expect(fromBuilder.code).toBe('INTERNAL_SERVER_ERROR')
      expect(fromBuilder.descriptor).toEqual(fromValidator.descriptor)
      expect(fromBuilder.descriptor).toEqual({
        messageKey: 'admin.settings.errors.defaultsInvalid',
        params: { scope: 'blog.limits', path: 'maxRequestBodySize', message: CORRUPT_LIMITS_MESSAGE },
        fallbackMessage: `The built-in defaults for blog.limits failed validation (maxRequestBodySize): ${CORRUPT_LIMITS_MESSAGE}`,
      })
    } finally {
      mutableRegistry.limits = original
    }
  })
})
