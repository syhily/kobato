import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { SELF_UPDATE_GATE_REASON_KEYS } from '@kobato/server/infra/distribution/self-update-gate'
import { expectLivePaths, readSource } from '@tests/arch/repo-files'
import { importDeclarations } from '@tests/arch/repo-imports'
import { importClosure } from '@tests/arch/workspace-specifier'
import { describe, expect, it } from 'vitest'

const ENTRY = 'packages/server/src/infra/distribution/self-update-gate.ts'
const BANNED = [
  'packages/server/src/infra/config.ts',
  'packages/server/src/infra/i18n.ts',
  'packages/server/src/infra/http/errors.ts',
  'packages/server/src/infra/logger.ts',
] as const

describe('server/infra/distribution/self-update-gate — zero-side-effect import contract', () => {
  it('never reaches the config, translator or wire-error modules', () => {
    expectLivePaths([...BANNED], 'BANNED')
    const closure = importClosure([ENTRY], { follow: () => true })

    expect(closure.size).toBeGreaterThan(3)
    expect(closure.has(ENTRY)).toBe(true)
    expect(closure.has('packages/server/src/infra/distribution/layout.ts')).toBe(true)
    expect(closure.has('packages/server/src/infra/distribution/release-store.ts')).toBe(true)
    expect(closure.has('packages/api/src/floor/i18n/messages/ui/en-US.ts')).toBe(true)

    for (const banned of BANNED) {
      expect(closure.has(banned), `${ENTRY} must not import ${banned} (directly or transitively)`).toBe(false)
    }
  })

  it('reads the English baseline directly instead of the server translator', () => {
    const occurrences = importDeclarations(readSource(ENTRY))
    expect(
      occurrences.some(
        (occurrence) =>
          occurrence.value &&
          occurrence.specifier === '@kobato/api/floor/i18n/messages/ui/en-US' &&
          occurrence.bindings.includes('uiMessagesEnUS'),
      ),
      `${ENTRY} must read the English baseline straight from @kobato/api/floor/i18n/messages/ui/en-US`,
    ).toBe(true)
    expect(occurrences.some((occurrence) => occurrence.specifier.startsWith('@kobato/server/infra/i18n'))).toBe(false)
    expect(occurrences.some((occurrence) => occurrence.specifier.startsWith('@kobato/server/infra/http/errors'))).toBe(
      false,
    )
  })

  it('keeps every gate reason parameter-free (so the baseline value is the fallback)', () => {
    for (const key of SELF_UPDATE_GATE_REASON_KEYS) {
      expect(uiMessagesEnUS[key], key).not.toContain('{')
      expect(uiMessagesEnUS[key].length).toBeGreaterThan(0)
    }
  })
})
