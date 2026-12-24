import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { sectionFromScope, SECTION_REGISTRY, SETTINGS_SCOPE_PREFIX } from '@kobato/api/floor/settings/sections/registry'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { findSettingsByScopePrefix, upsertSetting } from '@kobato/db/sqlite/operations/system/setting'
import { buildDefaultSectionPayloads } from '@kobato/server/domains/settings/sections/registry'
import { migrateLegacySiteIdentityLocale } from '@kobato/server/domains/settings/services/locale-migration'
import { SECRET_FIELDS } from '@kobato/server/floor/settings/secrets'
import { BLOG_SETTINGS_SNAPSHOT_SLOT } from '@kobato/server/floor/settings/snapshot'
import { decryptIfNeeded } from '@kobato/server/infra/crypto/secret-encryption'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('settings.snapshot')

function bundleHas(bundle: BlogSettingsBundle, section: SettingsSection): boolean {
  switch (section) {
    case 'general':
      return bundle.siteIdentity !== null
    case 'assets':
      return bundle.assets !== null
    case 'navigation':
      return bundle.navigation !== null
    case 'socials':
      return bundle.socials !== null
    case 'content':
      return bundle.content !== null
    case 'sidebar':
      return bundle.sidebar !== null
    case 'comments':
      return bundle.comments !== null
    case 'webmentions':
      return bundle.webmentions !== null
    case 'seo':
      return bundle.seo !== null
    case 'mail':
      return bundle.mail !== null
    case 'newsletter':
      return bundle.newsletter !== null
    case 'cache':
      return bundle.cache !== null
    case 'rateLimit':
      return bundle.rateLimit !== null
    case 'fonts':
      return bundle.fonts !== null
    case 'backup':
      return bundle.backup !== null
    case 'limits':
      return bundle.limits !== null
    case 'analytics':
      return bundle.analytics !== null
    case 'security':
      return bundle.security !== null
    case 'observability':
      return bundle.observability !== null
  }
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

function writeValidatedSection(bundle: BlogSettingsBundle, section: SettingsSection, value: unknown): void {
  switch (section) {
    case 'general': {
      const parsed = SECTION_REGISTRY.general.schema.safeParse(value)
      if (parsed.success) {
        bundle.siteIdentity = parsed.data
      }
      break
    }
    case 'assets': {
      const parsed = SECTION_REGISTRY.assets.schema.safeParse(value)
      if (parsed.success) {
        bundle.assets = parsed.data
      }
      break
    }
    case 'navigation': {
      const parsed = SECTION_REGISTRY.navigation.schema.safeParse(value)
      if (parsed.success) {
        bundle.navigation = parsed.data
      }
      break
    }
    case 'socials': {
      const parsed = SECTION_REGISTRY.socials.schema.safeParse(value)
      if (parsed.success) {
        bundle.socials = parsed.data
      }
      break
    }
    case 'content': {
      const parsed = SECTION_REGISTRY.content.schema.safeParse(value)
      if (parsed.success) {
        bundle.content = parsed.data
      }
      break
    }
    case 'sidebar': {
      const parsed = SECTION_REGISTRY.sidebar.schema.safeParse(value)
      if (parsed.success) {
        bundle.sidebar = parsed.data
      }
      break
    }
    case 'comments': {
      const parsed = SECTION_REGISTRY.comments.schema.safeParse(value)
      if (parsed.success) {
        bundle.comments = parsed.data
      }
      break
    }
    case 'webmentions': {
      const parsed = SECTION_REGISTRY.webmentions.schema.safeParse(value)
      if (parsed.success) {
        bundle.webmentions = parsed.data
      }
      break
    }
    case 'seo': {
      const parsed = SECTION_REGISTRY.seo.schema.safeParse(value)
      if (parsed.success) {
        bundle.seo = parsed.data
      }
      break
    }
    case 'mail': {
      const parsed = SECTION_REGISTRY.mail.schema.safeParse(value)
      if (parsed.success) {
        bundle.mail = parsed.data
      }
      break
    }
    case 'newsletter': {
      const parsed = SECTION_REGISTRY.newsletter.schema.safeParse(value)
      if (parsed.success) {
        bundle.newsletter = parsed.data
      }
      break
    }
    case 'cache': {
      const parsed = SECTION_REGISTRY.cache.schema.safeParse(value)
      if (parsed.success) {
        bundle.cache = parsed.data
      }
      break
    }
    case 'rateLimit': {
      const parsed = SECTION_REGISTRY.rateLimit.schema.safeParse(value)
      if (parsed.success) {
        bundle.rateLimit = parsed.data
      }
      break
    }
    case 'fonts': {
      const parsed = SECTION_REGISTRY.fonts.schema.safeParse(value)
      if (parsed.success) {
        bundle.fonts = parsed.data
      }
      break
    }
    case 'backup': {
      const parsed = SECTION_REGISTRY.backup.schema.safeParse(value)
      if (parsed.success) {
        bundle.backup = parsed.data
      }
      break
    }
    case 'limits': {
      const parsed = SECTION_REGISTRY.limits.schema.safeParse(value)
      if (parsed.success) {
        bundle.limits = parsed.data
      }
      break
    }
    case 'analytics': {
      const parsed = SECTION_REGISTRY.analytics.schema.safeParse(value)
      if (parsed.success) {
        bundle.analytics = parsed.data
      }
      break
    }
    case 'security': {
      const parsed = SECTION_REGISTRY.security.schema.safeParse(value)
      if (parsed.success) {
        bundle.security = parsed.data
      }
      break
    }
    case 'observability': {
      const parsed = SECTION_REGISTRY.observability.schema.safeParse(value)
      if (parsed.success) {
        bundle.observability = parsed.data
      }
      break
    }
  }
}

function decryptSecretsInBundle(bundle: BlogSettingsBundle): void {
  for (const { bundleKey, path, field } of SECRET_FIELDS) {
    const sectionData: unknown = bundle[bundleKey]
    if (!isRecord(sectionData)) {
      continue
    }
    const bucket: unknown = Object.entries(sectionData).find(([k]) => k === path)?.[1]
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
    const meta = SECTION_REGISTRY[section]
    const parsed = meta.schema.safeParse(data)
    if (!parsed.success) {
      log.warn('Setting row failed schema validation; skipping', { scope: row.scope })
      continue
    }
    writeValidatedSection(bundle, section, parsed.data)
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
      writeValidatedSection(bundle, section, payload)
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
      writeValidatedSection(mutable, section, meta.defaults)
    } catch (err) {
      // In-memory defaults still apply below; surface a failed backfill write instead of silently diverging on restart.
      getLogger('settings.hydrate').warn('settings defaults backfill failed', { section, err })
    }
  }
  return mutable
}
