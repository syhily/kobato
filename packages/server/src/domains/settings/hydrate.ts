import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { sectionFromScope, SECTION_REGISTRY, SETTINGS_SCOPE_PREFIX } from '@kobato/api/floor/settings/sections/registry'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { findSettingsByScopePrefix, upsertSetting } from '@kobato/db/sqlite/operations/system/setting'
import { migrateLegacySiteIdentityLocale } from '@kobato/server/domains/settings/locale-migration'
import { buildDefaultSectionPayloads } from '@kobato/server/domains/settings/sections/registry'
import { SECRET_FIELDS } from '@kobato/server/floor/settings/secrets'
import { BLOG_SETTINGS_SNAPSHOT_SLOT } from '@kobato/server/floor/settings/snapshot'
import { decryptIfNeeded } from '@kobato/server/infra/crypto/secret-encryption'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('settings.snapshot')

function bundleHas(bundle: BlogSettingsBundle, section: SettingsSection): boolean {
  return bundle[SECTION_REGISTRY[section].key] !== null
}

function emptyBundle(): BlogSettingsBundle {
  return {
    siteIdentity: null,
    assets: null,
    navigation: null,
    socials: null,
    content: null,
    sidebar: null,
    comments: null,
    webmentions: null,
    seo: null,
    mail: null,
    newsletter: null,
    cache: null,
    rateLimit: null,
    fonts: null,
    backup: null,
    limits: null,
    analytics: null,
    security: null,
    observability: null,
  }
}

function applyValidatedSection(bundle: BlogSettingsBundle, section: SettingsSection, value: unknown): boolean {
  const parsed = SECTION_REGISTRY[section].schema.safeParse(value)
  if (!parsed.success) {
    return false
  }
  Reflect.set(bundle, SECTION_REGISTRY[section].key, parsed.data)
  return true
}

function decryptSecretsInBundle(bundle: BlogSettingsBundle): void {
  for (const { bundleKey, path, field } of SECRET_FIELDS) {
    const sectionData: unknown = bundle[bundleKey]
    if (!isRecord(sectionData)) {
      continue
    }
    const bucket: unknown = Reflect.get(sectionData, path)
    if (!isRecord(bucket)) {
      continue
    }
    const value = bucket[field]
    if (typeof value === 'string') {
      try {
        bucket[field] = decryptIfNeeded(value)
      } catch (error) {
        throw new Error(`Failed to decrypt secret setting '${bundleKey}.${path}.${field}'`, { cause: error })
      }
    }
  }
}

function loadSettingsFromDb(db: Database): BlogSettingsBundle | null {
  const rows = findSettingsByScopePrefix(db, SETTINGS_SCOPE_PREFIX)
  if (rows.length === 0) {
    return null
  }

  const bundle = emptyBundle()
  for (const row of rows) {
    const section = sectionFromScope(row.scope)
    if (section === null) {
      log.warn('Ignoring setting row with unrecognised scope', { scope: row.scope })
      continue
    }
    const data = row.data
    if (data === null || typeof data !== 'object') {
      log.warn('Setting row has non-object data; skipping', { scope: row.scope })
      continue
    }
    if (!applyValidatedSection(bundle, section, data)) {
      log.warn('Setting row failed schema validation; skipping', { scope: row.scope })
    }
  }

  if (bundle.siteIdentity === null || bundle.assets === null) {
    return null
  }

  backfillMissingSectionDefaults(bundle, db)
  decryptSecretsInBundle(bundle)
  return bundle
}

function backfillMissingSectionDefaults(bundle: BlogSettingsBundle, db: Database): void {
  let candidates: { section: SettingsSection; payload: Record<string, unknown> }[]
  try {
    candidates = buildDefaultSectionPayloads()
  } catch (error) {
    log.error('Section defaults invalid; skipping backfill', { error })
    return
  }

  for (const { section, payload } of candidates) {
    const meta = SECTION_REGISTRY[section]
    if (bundleHas(bundle, section)) {
      continue
    }

    try {
      upsertSetting(db, payload, null, meta.scope)
      applyValidatedSection(bundle, section, payload)
      log.info('Backfilled missing section with registry default', { scope: meta.scope })
    } catch (error) {
      log.warn('Failed to backfill missing section default', { scope: meta.scope, error })
    }
  }
}

export async function hydrateBlogSettings(db: Database): Promise<BlogSettingsBundle | null> {
  const pending = BLOG_SETTINGS_SNAPSHOT_SLOT.readHydration()
  if (pending) {
    return pending
  }

  const newPending = (async () => {
    try {
      try {
        migrateLegacySiteIdentityLocale(db)
      } catch (error) {
        log.error('Failed to normalize legacy siteIdentity.locale', { error })
      }
      const value = loadSettingsFromDb(db)
      BLOG_SETTINGS_SNAPSHOT_SLOT.write(value)
      return value
    } catch (error) {
      BLOG_SETTINGS_SNAPSHOT_SLOT.writeHydration(undefined)
      throw error
    }
  })()
  BLOG_SETTINGS_SNAPSHOT_SLOT.writeHydration(newPending)
  return newPending
}

export async function refreshBlogSettings(db: Database): Promise<BlogSettingsBundle | null> {
  BLOG_SETTINGS_SNAPSHOT_SLOT.writeHydration(undefined)
  return hydrateBlogSettings(db)
}

export async function backfillSettingsSections(db: Database, bundle: BlogSettingsBundle): Promise<BlogSettingsBundle> {
  const mutable = { ...bundle }
  for (const section of SETTINGS_SECTIONS) {
    const meta = SECTION_REGISTRY[section]
    const key = meta.key
    if (mutable[key] !== null) {
      continue
    }
    if (meta.defaults === null) {
      continue
    }
    try {
      upsertSetting(db, meta.defaults, null, meta.scope)
      applyValidatedSection(mutable, section, meta.defaults)
    } catch (err) {
      // In-memory defaults still apply below; surface a failed backfill write instead of silently diverging on restart.
      getLogger('settings.hydrate').warn('settings defaults backfill failed', { section, err })
    }
  }
  return mutable
}
