import type { ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { descriptorFor, englishTextFor } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { describe, expect, it } from 'vitest'

export interface MessageKeyCase {
  key: UiMessageId
  params?: ErrorMessageParams
}

const HAN_PATTERN = /[㐀-䶿一-鿿]/u
const LEFTOVER_PLACEHOLDER = /[{}]/

function hasUnsubstitutedParam(rendered: string, params?: ErrorMessageParams): boolean {
  if (params === undefined) {
    return false
  }
  return Object.keys(params).some((name) => rendered.includes(`{${name}`))
}

export function expectTranslatedAcrossLocales(entry: MessageKeyCase): void {
  const { key, params } = entry
  for (const locale of SUPPORTED_LOCALES) {
    const rendered = createServerTranslator(locale).format(key, params)
    expect(rendered.length).toBeGreaterThan(0)
    if (hasUnsubstitutedParam(rendered, params)) {
      expect.fail(`${key} in ${locale} did not substitute params in ${rendered}`)
    }
  }
  expect(englishTextFor(descriptorFor(key, params))).not.toMatch(HAN_PATTERN)
}

export function registerMessageLocaleSuite(
  title: string,
  cases: readonly MessageKeyCase[],
  plainKeys: readonly UiMessageId[] = [],
): void {
  describe(title, () => {
    it.each(cases)('$key renders in all locales with params substituted and clean English', (entry) => {
      expectTranslatedAcrossLocales(entry)
    })
    if (plainKeys.length > 0) {
      it.each(plainKeys)('%s resolves in all locales without leftover placeholders', (key) => {
        for (const locale of SUPPORTED_LOCALES) {
          const rendered = createServerTranslator(locale).format(key)
          expect(rendered).not.toBe('')
          expect(rendered).not.toMatch(LEFTOVER_PLACEHOLDER)
        }
      })
    }
  })
}
