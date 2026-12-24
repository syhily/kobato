import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { sqliteOf } from '@kobato/db/sqlite/database'
import { setting } from '@kobato/db/sqlite/schema/config'
import { asc } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  buildInstallSectionRows,
  seedInstallSections,
} from '../../../../../../src/domains/settings/services/install-flow'
import { DomainError } from '../../../../../../src/infra/http/errors'
import { clearAllTables, getTestDb } from '../../../../../utils/integration-db'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

const INPUT = { title: 'My Blog', name: 'Admin', email: 'admin@example.com', hostname: 'localhost' }

function builtRows() {
  const result = buildInstallSectionRows(INPUT)
  if (!result.ok) {
    throw new Error(`expected ok rows, got: ${result.descriptor.fallbackMessage}`)
  }
  return result.rows
}

describe('server/domains/settings/services/install-flow', () => {
  describe('buildInstallSectionRows', () => {
    it('builds validated rows for all 19 sections — general and assets first, the rest in registry order', () => {
      const rows = builtRows()

      expect(rows).toHaveLength(19)
      expect(rows[0]?.scope).toBe('blog.general')
      expect(rows[1]?.scope).toBe('blog.assets')
      const remainingScopes = SETTINGS_SECTIONS.filter((section) => section !== 'general' && section !== 'assets').map(
        (section) => SECTION_REGISTRY[section].scope,
      )
      expect(rows.slice(2).map((row) => row.scope)).toEqual(remainingScopes)
    })

    it('carries the install identity into blog.general', () => {
      const general = builtRows()[0]?.payload

      expect(general?.title).toBe('My Blog')
      expect(general?.titleSeparator).toBe('-')
      expect(general?.website).toBe('https://localhost')
      expect(general?.author).toMatchObject({ name: 'Admin', email: 'admin@example.com', url: 'https://localhost' })
      expect(general?.locale).toBe('zh-CN')
    })

    it('uses the selected UI locale in blog.general', () => {
      const result = buildInstallSectionRows({ ...INPUT, locale: 'zh-TW' })
      if (!result.ok) {
        throw new Error('expected the selected locale to validate')
      }

      expect(result.rows[0]?.payload.locale).toBe('zh-TW')
    })

    it('seeds blog.assets with the request host and the storage upload toggle off', () => {
      const assets = builtRows()[1]?.payload

      expect(assets?.asset).toEqual({ host: 'localhost', scheme: 'https' })
      const storage = unsafeCast<{ enabled: boolean }>(assets?.storage)
      expect(storage.enabled).toBe(false)
    })

    it('fails softly with the section scope and issue path when a form-derived section is invalid', () => {
      const result = buildInstallSectionRows({ ...INPUT, title: '' })

      expect(result.ok).toBe(false)
      if (result.ok) {
        return
      }
      expect(result.descriptor.messageKey).toBe('auth.setup.error.seedInvalid')
      expect(result.descriptor.fallbackMessage).toContain('blog.general failed validation (title)')
    })

    it('rethrows the shared DomainError when a registry default drifted from its schema', () => {
      const mutableRegistry = unsafeCast<Record<string, { defaults: unknown }>>(SECTION_REGISTRY)
      const original = SECTION_REGISTRY.limits
      mutableRegistry.limits = { ...original, defaults: { maxRequestBodySize: 'ten' } }
      try {
        expect(() => buildInstallSectionRows(INPUT)).toThrow(DomainError)
        expect(() => buildInstallSectionRows(INPUT)).toThrow(
          'The built-in defaults for blog.limits failed validation (maxRequestBodySize): Invalid input: expected a number, received NaN',
        )
      } finally {
        mutableRegistry.limits = original
      }
    })
  })

  describe('seedInstallSections', () => {
    it('persists every row inside the caller-supplied transaction, in order', async () => {
      const rows = builtRows()

      sqliteOf(db).transaction(() => {
        seedInstallSections(db, rows, 7)
      })

      const stored = await sqliteOf(db).select().from(setting).orderBy(asc(setting.id))
      expect(stored).toHaveLength(19)
      expect(stored.map((row) => row.scope)).toEqual(rows.map((row) => row.scope))
      for (const [index, row] of stored.entries()) {
        expect(row.data).toEqual(rows[index]?.payload)
        expect(row.updatedBy).toBe(7)
      }
    })

    it('propagates a persist failure so the caller transaction rolls back', async () => {
      const circular: Record<string, unknown> = {}
      circular.self = circular
      const rows = [...builtRows().slice(0, 2), { scope: 'blog.mail', payload: circular }]

      expect(() =>
        sqliteOf(db).transaction(() => {
          seedInstallSections(db, rows, null)
        }),
      ).toThrow()

      expect(await sqliteOf(db).select().from(setting)).toHaveLength(0)
    })
  })
})
