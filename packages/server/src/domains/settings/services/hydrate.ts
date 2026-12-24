import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BundleKey } from '@kobato/api/floor/settings/sections/registry'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import {
  BUNDLE_KEYS,
  sectionFromScope,
  SECTION_REGISTRY,
  SETTINGS_SCOPE_PREFIX,
} from '@kobato/api/floor/settings/sections/registry'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { findSettingsByScopePrefix, upsertSetting } from '@kobato/db/sqlite/operations/system/setting'

import { SECRET_FIELDS } from '../../../floor/settings/secrets'
import { BLOG_SETTINGS_SNAPSHOT_SLOT } from '../../../floor/settings/snapshot'
import { decryptIfNeeded } from '../../../infra/crypto/secret-encryption'
import { getLogger } from '../../../infra/logger'
import { buildDefaultSectionPayloads } from '../sections/registry'
import { migrateLegacySiteIdentityLocale } from './locale-migration'

const log = getLogger('settings.snapshot')

function bundleSet(bundle: BlogSettingsBundle, key: BundleKey, value: unknown): void {
  unsafeCast<Record<BundleKey, unknown>>(bundle)[key] = value
}

function bundleHas(bundle: BlogSettingsBundle, key: BundleKey): boolean {
  return unsafeCast<Record<BundleKey, unknown>>(bundle)[key] !== null
}

function emptyBundle(): BlogSettingsBundle {
  return unsafeCast<BlogSettingsBundle>(Object.fromEntries(BUNDLE_KEYS.map((key) => [key, null])))
}

function decryptSecretsInBundle(bundle: BlogSettingsBundle): void {
  for (const { bundleKey, path, field } of SECRET_FIELDS) {
    const sectionData = unsafeCast<Record<string, unknown> | null>(bundle[bundleKey])
    if (sectionData === null) {
      continue
    }
    const bucket = unsafeCast<Record<string, unknown> | undefined>(sectionData[path])
    if (!bucket) {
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
    const meta = SECTION_REGISTRY[section]
    const parsed = meta.schema.safeParse(data)
    if (!parsed.success) {
      log.warn('Setting row failed schema validation; skipping', { scope: row.scope })
      continue
    }
    bundleSet(bundle, meta.key, parsed.data)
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
    if (bundleHas(bundle, meta.key)) {
      continue
    }

    try {
      upsertSetting(db, payload, null, meta.scope)
      bundleSet(bundle, meta.key, payload)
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

export async function backfillSettingsSections(
  db: Database,
  bundle: BlogSettingsBundle,
): Promise<Record<string, unknown>> {
  const mutable: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(bundle)) {
    mutable[key] = value
  }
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
      mutable[key] = meta.defaults
    } catch (err) {
      // In-memory defaults still apply below; surface a failed backfill write instead of silently diverging on restart.
      getLogger('settings.hydrate').warn('settings defaults backfill failed', { section, err })
    }
  }
  return mutable
}
