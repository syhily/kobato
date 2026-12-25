import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { BlogSettingsBundle, AssetsSettings, SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { Setting } from '@kobato/db/sqlite/types'

import { DEFAULT_LOCALE, type AppLocale } from '@kobato/api/floor/i18n/locales'
import { type SettingsSection, SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { ASSETS_STORAGE_INSTALL_DEFAULTS } from '@kobato/api/floor/settings/sections/assets'
import {
  type SectionMeta,
  sectionFromScope,
  SECTION_REGISTRY,
  SETTINGS_SCOPE_PREFIX,
} from '@kobato/api/floor/settings/sections/registry'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import {
  findSettingsByScopePrefix,
  upsertSetting,
  updateSettingTransactionally,
} from '@kobato/db/sqlite/operations/system/setting'
import { migrateLegacySiteIdentityLocale } from '@kobato/server/domains/settings/locale-migration'
import { mergeSectionPatch } from '@kobato/server/domains/settings/merge-section-patch'
import { applySectionPatch, encryptSecretsInRow } from '@kobato/server/domains/settings/secrets-write'
import { sectionChangeHandler } from '@kobato/server/domains/settings/section-changes'
import { assertSectionPatchKeys, INVALID_SETTINGS_DESCRIPTOR } from '@kobato/server/domains/settings/section-patch'
import { type SectionUpdateOptions, SECTION_BEHAVIOURS } from '@kobato/server/domains/settings/sections/behaviours'
import { buildDefaultSectionPayloads, validateSectionDefaults } from '@kobato/server/domains/settings/sections/registry'
import { SECRET_FIELDS } from '@kobato/server/floor/settings/secrets'
import { decryptIfNeeded } from '@kobato/server/infra/crypto/secret-encryption'
import { DomainError, descriptorFor, zodIssuesToWire, zodIssueText } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { getProcessSettingsStore } from '@kobato/server/infra/settings-holder'
import { type SettingsStore } from '@kobato/server/infra/settings-store'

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

export async function hydrateBlogSettings(
  db: Database,
  store: SettingsStore = getProcessSettingsStore(),
): Promise<BlogSettingsBundle | null> {
  const pending = store.readHydration()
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
      store.write(value)
      return value
    } catch (error) {
      store.writeHydration(undefined)
      throw error
    }
  })()
  store.writeHydration(newPending)
  return newPending
}

export async function refreshBlogSettings(
  db: Database,
  store: SettingsStore = getProcessSettingsStore(),
): Promise<BlogSettingsBundle | null> {
  store.writeHydration(undefined)
  return hydrateBlogSettings(db, store)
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

const sectionLog = getLogger('settings.service')

interface SectionUpdateResult {
  bundle: BlogSettingsBundle | null
  warnings: ErrorMessageDescriptor[]
}

export async function updateBlogSettingsSection(
  db: Database,
  section: SettingsSection,
  payload: unknown,
  updatedBy: number | null,
  options?: SectionUpdateOptions,
): Promise<SectionUpdateResult> {
  const currentBundle = options?.currentBundle === undefined ? loadSettingsFromDb(db) : options.currentBundle
  const updateOptions: SectionUpdateOptions = { ...options, currentBundle }
  const meta: SectionMeta = SECTION_REGISTRY[section]
  const behaviour = SECTION_BEHAVIOURS[section]
  assertSectionPatchKeys(section, payload)

  if (behaviour?.beforeWrite !== undefined) {
    await behaviour.beforeWrite(db, payload, updateOptions)
  }

  updateSettingTransactionally(db, meta.scope, (storedRow) => {
    const base = resolveMergeBase(meta, storedRow)
    const merged = mergeSectionPatch(base, payload)
    const parsed = (behaviour?.writeSchema ?? meta.writeSchema ?? meta.schema).safeParse(merged)
    if (!parsed.success) {
      throw new DomainError('BAD_REQUEST', INVALID_SETTINGS_DESCRIPTOR, zodIssuesToWire(parsed.error.issues))
    }
    behaviour?.afterValidate?.(parsed.data, updateOptions)

    const validated = isRecord(parsed.data) ? { ...parsed.data } : {}
    const nextRow = applySectionPatch(section, validated, storedRow)
    const mergedRow = behaviour?.mergeStored !== undefined ? behaviour.mergeStored(nextRow, storedRow) : nextRow

    const encryptedRow = encryptSecretsInRow(section, mergedRow)
    return { data: encryptedRow, updatedBy }
  })
  const bundle = await refreshBlogSettings(db, options?.settingsStore ?? getProcessSettingsStore())

  const warnings: ErrorMessageDescriptor[] = []
  const handler = options?.changeEffects?.[section] ?? sectionChangeHandler(section)
  if (handler) {
    try {
      await handler()
    } catch (e: unknown) {
      sectionLog.error('Section change handler failed', { section, error: String(e) })
      warnings.push(descriptorFor('admin.settings.warnings.sectionChangeFailed'))
    }
  }

  return { bundle, warnings }
}

function resolveMergeBase(meta: SectionMeta, storedRow: Setting | null): Record<string, unknown> {
  if (storedRow !== null && isRecord(storedRow.data)) {
    const parsed = meta.schema.safeParse(storedRow.data)
    if (parsed.success && isRecord(parsed.data)) {
      return parsed.data
    }
    sectionLog.warn('Setting row failed schema validation; merging onto section defaults', { scope: meta.scope })
  }
  if (meta.defaults !== null) {
    return validateSectionDefaults(meta)
  }
  return {}
}

interface InstallSeedInput {
  title: string
  name: string
  email: string
  hostname: string
  locale?: AppLocale
}

interface InstallSectionRow {
  scope: string
  payload: Record<string, unknown>
}

type InstallSectionRowsResult =
  | { ok: true; rows: InstallSectionRow[] }
  | { ok: false; descriptor: ErrorMessageDescriptor }

export function buildInstallSectionRows(input: InstallSeedInput): InstallSectionRowsResult {
  const { title, name, email, hostname, locale = DEFAULT_LOCALE } = input
  const siteIdentity: SiteIdentitySettings = {
    title,
    titleSeparator: '-',
    description: 'Welcome',
    website: `https://${hostname}`,
    keywords: [],
    author: { name, email, url: `https://${hostname}` },
    locale,
    timeZone: 'Asia/Shanghai',
    timeFormat: null,
    initialYear: new Date().getFullYear(),
    icpNo: '',
    moeIcpNo: '',
  }

  const assets: AssetsSettings = {
    asset: { host: hostname, scheme: 'https' },
    ...ASSETS_STORAGE_INSTALL_DEFAULTS,
  }

  const sections: { section: SettingsSection; payload: Record<string, unknown> }[] = [
    { section: 'general', payload: { ...siteIdentity } },
    { section: 'assets', payload: { ...assets } },
    ...buildDefaultSectionPayloads(),
  ]

  const rows: InstallSectionRow[] = []
  for (const { section, payload } of sections) {
    const meta = SECTION_REGISTRY[section]
    const check = meta.schema.safeParse(payload)
    if (!check.success) {
      const first = check.error.issues[0]
      const path = first ? first.path.join('.') : '<unknown>'
      return {
        ok: false,
        descriptor: descriptorFor('auth.setup.error.seedInvalid', {
          scope: meta.scope,
          path,
          message: first === undefined ? '' : zodIssueText(first),
        }),
      }
    }
    rows.push({ scope: meta.scope, payload: { ...check.data } })
  }
  return { ok: true, rows }
}

export function seedInstallSections(db: Database, rows: InstallSectionRow[], updatedBy: number | null): void {
  for (const { scope, payload } of rows) {
    upsertSetting(db, payload, updatedBy, scope)
  }
}

export function resolveSiteOrigin(request: Request, settings: BlogSettingsBundle | null): string {
  return settings?.siteIdentity?.website ?? new URL(request.url).origin
}
