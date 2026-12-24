import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type z from 'zod'

import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { sectionFromScope, SECTION_REGISTRY, SETTINGS_SCOPE_PREFIX } from '@kobato/api/floor/settings/sections/registry'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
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
  const entries = Object.values(SECTION_REGISTRY).map((meta) => [meta.key, null] as const)
  return unsafeCast<BlogSettingsBundle>(Object.fromEntries(entries))
}

type SectionOutput<Section extends SettingsSection> = z.output<(typeof SECTION_REGISTRY)[Section]['schema']>

const bundleSectionWriters = {
  general: (bundle: BlogSettingsBundle, value: SectionOutput<'general'>) => {
    bundle.siteIdentity = value
  },
  assets: (bundle: BlogSettingsBundle, value: SectionOutput<'assets'>) => {
    bundle.assets = value
  },
  navigation: (bundle: BlogSettingsBundle, value: SectionOutput<'navigation'>) => {
    bundle.navigation = value
  },
  socials: (bundle: BlogSettingsBundle, value: SectionOutput<'socials'>) => {
    bundle.socials = value
  },
  content: (bundle: BlogSettingsBundle, value: SectionOutput<'content'>) => {
    bundle.content = value
  },
  sidebar: (bundle: BlogSettingsBundle, value: SectionOutput<'sidebar'>) => {
    bundle.sidebar = value
  },
  comments: (bundle: BlogSettingsBundle, value: SectionOutput<'comments'>) => {
    bundle.comments = value
  },
  webmentions: (bundle: BlogSettingsBundle, value: SectionOutput<'webmentions'>) => {
    bundle.webmentions = value
  },
  seo: (bundle: BlogSettingsBundle, value: SectionOutput<'seo'>) => {
    bundle.seo = value
  },
  mail: (bundle: BlogSettingsBundle, value: SectionOutput<'mail'>) => {
    bundle.mail = value
  },
  newsletter: (bundle: BlogSettingsBundle, value: SectionOutput<'newsletter'>) => {
    bundle.newsletter = value
  },
  cache: (bundle: BlogSettingsBundle, value: SectionOutput<'cache'>) => {
    bundle.cache = value
  },
  rateLimit: (bundle: BlogSettingsBundle, value: SectionOutput<'rateLimit'>) => {
    bundle.rateLimit = value
  },
  fonts: (bundle: BlogSettingsBundle, value: SectionOutput<'fonts'>) => {
    bundle.fonts = value
  },
  backup: (bundle: BlogSettingsBundle, value: SectionOutput<'backup'>) => {
    bundle.backup = value
  },
  limits: (bundle: BlogSettingsBundle, value: SectionOutput<'limits'>) => {
    bundle.limits = value
  },
  analytics: (bundle: BlogSettingsBundle, value: SectionOutput<'analytics'>) => {
    bundle.analytics = value
  },
  security: (bundle: BlogSettingsBundle, value: SectionOutput<'security'>) => {
    bundle.security = value
  },
  observability: (bundle: BlogSettingsBundle, value: SectionOutput<'observability'>) => {
    bundle.observability = value
  },
} satisfies { [Section in SettingsSection]: (bundle: BlogSettingsBundle, value: SectionOutput<Section>) => void }

function writeValidatedSection(bundle: BlogSettingsBundle, section: SettingsSection, value: unknown): void {
  const parsed = SECTION_REGISTRY[section].schema.safeParse(value)
  if (parsed.success) {
    unsafeCast<(b: BlogSettingsBundle, v: unknown) => void>(bundleSectionWriters[section])(bundle, parsed.data)
  }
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
