import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { Setting } from '@kobato/db/sqlite/types'

import { isValidPasskeyDomain } from '@kobato/api/floor/auth/network'
import {
  projectAssetsForAdmin,
  projectBackupForAdmin,
  projectCommentsForAdmin,
  projectMailForAdmin,
} from '@kobato/api/floor/settings/projection'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { securitySection } from '@kobato/api/floor/settings/sections/security'
import { observabilityWriteSchema } from '@kobato/server/domains/settings/sections/observability'
import { isRecord } from '@kobato/server/domains/settings/services/section-patch'
import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { validateS3Config } from '@kobato/server/infra/storage/backends/s3'
import z from 'zod'

export interface SectionUpdateOptions {
  allowStorageConfigOverride?: boolean
  isStorageMigrationActive?: () => Promise<boolean>
}

export interface SectionBehaviour {
  projectForAdmin?: (redactedBundle: BlogSettingsBundle, masks: SecretMasks) => unknown
  beforeWrite?: (db: Database, payload: unknown, options: SectionUpdateOptions) => Promise<void>
  afterValidate?: (validated: unknown) => void
  mergeStored?: (row: Record<string, unknown>, storedRow: Setting | null) => Record<string, unknown>
  writeSchema?: z.ZodType
}

type AdminShapedSections = {
  [Section in SettingsSection]: (typeof SECTION_REGISTRY)[Section] extends { adminSchema: z.ZodType } ? Section : never
}[SettingsSection]

type SectionBehaviourRequirements = {
  [Section in AdminShapedSections]: SectionBehaviour & {
    projectForAdmin: NonNullable<SectionBehaviour['projectForAdmin']>
  }
} & {
  [Section in Exclude<SettingsSection, AdminShapedSections>]?: Omit<SectionBehaviour, 'projectForAdmin'>
}

export const SECTION_BEHAVIOURS: Partial<Record<SettingsSection, SectionBehaviour>> = {
  assets: {
    projectForAdmin: (bundle, masks) =>
      projectAssetsForAdmin(requireBundleSection(bundle, 'assets'), masks.assetsSecretAccessKeyMask),
    beforeWrite: assertAssetsStoragePatchAllowed,
    mergeStored: preserveBrandingOnPatch,
  },
  mail: {
    projectForAdmin: (bundle, masks) =>
      projectMailForAdmin(requireBundleSection(bundle, 'mail'), {
        smtpPassMask: masks.mailSmtpPassMask,
        mailgunApiKeyMask: masks.mailMailgunApiKeyMask,
      }),
  },
  comments: {
    projectForAdmin: (bundle, masks) =>
      projectCommentsForAdmin(requireBundleSection(bundle, 'comments'), masks.commentsGithubTokenMask),
  },
  backup: {
    projectForAdmin: (bundle, masks) =>
      projectBackupForAdmin(requireBundleSection(bundle, 'backup'), masks.backupEncryptionPasswordMask),
  },
  security: {
    afterValidate: assertSecurityPasskeyDomain,
  },
  observability: {
    writeSchema: observabilityWriteSchema,
  },
} satisfies SectionBehaviourRequirements

function requireBundleSection<K extends keyof BlogSettingsBundle>(
  bundle: BlogSettingsBundle,
  key: K,
): NonNullable<BlogSettingsBundle[K]> {
  const value = bundle[key]
  if (value === null) {
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('admin.settings.errors.incompleteSections', { sections: key }),
    )
  }
  return value
}

async function assertAssetsStoragePatchAllowed(
  db: Database,
  payload: unknown,
  options: SectionUpdateOptions,
): Promise<void> {
  if (options.allowStorageConfigOverride === true) {
    return
  }
  if (!isRecord(payload) || !isRecord(payload.storage)) {
    return
  }
  if (options.isStorageMigrationActive !== undefined && (await options.isStorageMigrationActive())) {
    throw new DomainError('CONFLICT', descriptorFor('admin.settings.assets.error.storageMigrationLocked'))
  }

  const current = getBlogSettingsBundleSync()?.assets?.storage
  const patch = payload.storage
  const merged = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : (current?.enabled ?? false),
    endpoint: typeof patch.endpoint === 'string' ? patch.endpoint : (current?.endpoint ?? ''),
    region: typeof patch.region === 'string' ? patch.region : (current?.region ?? ''),
    bucket: typeof patch.bucket === 'string' ? patch.bucket : (current?.bucket ?? ''),
    accessKeyId: typeof patch.accessKeyId === 'string' ? patch.accessKeyId : (current?.accessKeyId ?? ''),
    secretAccessKey:
      typeof patch.secretAccessKey === 'string' ? patch.secretAccessKey : (current?.secretAccessKey ?? ''),
    forcePathStyle:
      typeof patch.forcePathStyle === 'boolean' ? patch.forcePathStyle : (current?.forcePathStyle ?? false),
    urlTemplate: typeof patch.urlTemplate === 'string' ? patch.urlTemplate : (current?.urlTemplate ?? ''),
  }
  if (current?.enabled === true) {
    const structuralChange =
      merged.enabled !== current.enabled ||
      merged.endpoint !== current.endpoint ||
      merged.region !== current.region ||
      merged.bucket !== current.bucket ||
      merged.forcePathStyle !== current.forcePathStyle
    if (structuralChange) {
      throw new DomainError('BAD_REQUEST', descriptorFor('admin.settings.assets.error.storageConfigLocked'))
    }
    if (
      merged.endpoint.trim() === '' ||
      merged.bucket.trim() === '' ||
      merged.accessKeyId.trim() === '' ||
      merged.secretAccessKey.trim() === ''
    ) {
      throw new DomainError('BAD_REQUEST', descriptorFor('admin.settings.assets.error.storageConfigIncomplete'))
    }
  }
  if (merged.endpoint.trim() === '' || merged.bucket.trim() === '' || merged.accessKeyId.trim() === '') {
    return
  }
  const validation = await validateS3Config(merged)
  if (!validation.ok) {
    throw new DomainError('BAD_REQUEST', validation.descriptor)
  }
}

function assertSecurityPasskeyDomain(validated: unknown): void {
  const securityPayload = securitySection.schema.parse(validated)
  if (securityPayload.passkey.enabled) {
    const current = getBlogSettingsBundleSync()
    const website = current?.siteIdentity?.website
    if (!website) {
      throw new DomainError('BAD_REQUEST', descriptorFor('admin.settings.security.error.passkeyDomainRequired'))
    }
    if (!isValidPasskeyDomain(website)) {
      throw new DomainError('BAD_REQUEST', descriptorFor('admin.settings.security.error.passkeyHttpsRequired'))
    }
  }
}

function preserveBrandingOnPatch(row: Record<string, unknown>, storedRow: Setting | null): Record<string, unknown> {
  const storedData: unknown = storedRow?.data
  const storedBranding: unknown = isRecord(storedData) ? storedData.branding : undefined
  const existingBranding = isRecord(storedBranding) ? storedBranding : undefined
  const incomingBranding = isRecord(row.branding) ? row.branding : undefined
  if (existingBranding === undefined && incomingBranding === undefined) {
    return row
  }
  const merged: Record<string, unknown> = { ...existingBranding, ...incomingBranding }
  return { ...row, branding: merged }
}
