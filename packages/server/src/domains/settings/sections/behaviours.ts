import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { Setting } from '@kobato/db/sqlite/types'
import type { SectionChangeHandler } from '@kobato/server/infra/runtime'

import { isValidPasskeyDomain } from '@kobato/api/floor/auth/network'
import {
  projectAssetsForAdmin,
  projectBackupForAdmin,
  projectCommentsForAdmin,
  projectMailForAdmin,
} from '@kobato/api/floor/settings/projection'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { securitySection } from '@kobato/api/floor/settings/sections/security'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { observabilityWriteSchema } from '@kobato/server/domains/settings/sections/observability'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import {
  isStructuralAssetsStorageChange,
  mergeAssetsStoragePatch,
} from '@kobato/server/infra/storage/assets-storage-config'
import { validateS3Config } from '@kobato/server/infra/storage/backends/s3'
import z from 'zod'

export interface SectionUpdateOptions {
  settingsStore?: import('@kobato/server/infra/settings-store').SettingsStore
  currentBundle?: BlogSettingsBundle | null
  allowStorageConfigOverride?: boolean
  isStorageMigrationActive?: () => Promise<boolean>
  changeEffects?: Readonly<Partial<Record<SettingsSection, SectionChangeHandler>>>
}

type SectionSlice<Section extends SettingsSection> = NonNullable<
  BlogSettingsBundle[(typeof SECTION_REGISTRY)[Section]['key']]
>

interface SectionBehaviour<Section extends SettingsSection> {
  projectForAdmin?: (section: SectionSlice<Section>, masks: SecretMasks) => unknown
  beforeWrite?: (db: Database, payload: unknown, options: SectionUpdateOptions) => Promise<void>
  afterValidate?: (validated: unknown, options: SectionUpdateOptions) => void
  mergeStored?: (row: Record<string, unknown>, storedRow: Setting | null) => Record<string, unknown>
  writeSchema?: z.ZodType
}

type AdminShapedSections = {
  [Section in SettingsSection]: (typeof SECTION_REGISTRY)[Section] extends { adminSchema: z.ZodType } ? Section : never
}[SettingsSection]

type SectionBehaviourRequirements = {
  [Section in SettingsSection]?: SectionBehaviour<Section>
} & {
  [Section in AdminShapedSections]: SectionBehaviour<Section> & {
    projectForAdmin: NonNullable<SectionBehaviour<Section>['projectForAdmin']>
  }
}

export const SECTION_BEHAVIOURS: { [Section in SettingsSection]?: SectionBehaviour<Section> } = {
  assets: {
    projectForAdmin: (assets, masks) => projectAssetsForAdmin(assets, masks.assetsSecretAccessKeyMask),
    beforeWrite: assertAssetsStoragePatchAllowed,
    mergeStored: preserveBrandingOnPatch,
  },
  mail: {
    projectForAdmin: (mail, masks) =>
      projectMailForAdmin(mail, {
        smtpPassMask: masks.mailSmtpPassMask,
        mailgunApiKeyMask: masks.mailMailgunApiKeyMask,
      }),
  },
  comments: {
    projectForAdmin: (comments, masks) => projectCommentsForAdmin(comments, masks.commentsGithubTokenMask),
  },
  backup: {
    projectForAdmin: (backup, masks) => projectBackupForAdmin(backup, masks.backupEncryptionPasswordMask),
  },
  security: {
    afterValidate: assertSecurityPasskeyDomain,
  },
  observability: {
    writeSchema: observabilityWriteSchema,
  },
} satisfies SectionBehaviourRequirements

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

  const current = options.currentBundle?.assets?.storage
  const patch = payload.storage
  const merged = mergeAssetsStoragePatch(current, patch)
  if (current?.enabled === true) {
    if (isStructuralAssetsStorageChange(merged, current)) {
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

function assertSecurityPasskeyDomain(validated: unknown, options: SectionUpdateOptions): void {
  const securityPayload = securitySection.schema.parse(validated)
  if (securityPayload.passkey.enabled) {
    const current = options.currentBundle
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
