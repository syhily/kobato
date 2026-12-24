import type { SecretMaskKey } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { isRecord } from '@kobato/api/floor/utils/type-guards'

export interface SecretFieldConfig {
  section: SettingsSection
  bundleKey: keyof BlogSettingsBundle
  path: string
  field: string
  maskKey: SecretMaskKey
  read: (bundle: BlogSettingsBundle) => string | undefined
  redact: (bundle: BlogSettingsBundle) => BlogSettingsBundle
}

type SectionDto<S extends SettingsSection> = NonNullable<BlogSettingsBundle[(typeof SECTION_REGISTRY)[S]['key']]>

type BucketKeysOf<T> = { [K in keyof T]-?: T[K] extends object | undefined ? K : never }[keyof T]

type OptionalStringKeysOf<T> = { [K in keyof T]-?: string | undefined extends T[K] ? K : never }[keyof T]

export function declareSecret<
  S extends SettingsSection,
  P extends BucketKeysOf<SectionDto<S>> & string,
  F extends OptionalStringKeysOf<SectionDto<S>[P]> & string,
  M extends SecretMaskKey,
>(decl: {
  section: S
  path: P
  field: F
  maskKey: M
}): SecretFieldConfig & { section: S; path: P; field: F; maskKey: M } {
  const bundleKey = SECTION_REGISTRY[decl.section].key

  const read = (bundle: BlogSettingsBundle): string | undefined => {
    const sectionData = bundle[bundleKey]
    if (!isRecord(sectionData) || !(decl.path in sectionData)) {
      return undefined
    }
    const bucket = Object.entries(sectionData).find(([key]) => key === decl.path)?.[1]
    if (!isRecord(bucket)) {
      return undefined
    }
    const value = bucket[decl.field]
    return typeof value === 'string' ? value : undefined
  }

  const redact = (bundle: BlogSettingsBundle): BlogSettingsBundle => {
    const sectionData = bundle[bundleKey]
    if (!isRecord(sectionData) || !(decl.path in sectionData)) {
      return bundle
    }
    const bucket = Object.entries(sectionData).find(([key]) => key === decl.path)?.[1]
    if (!isRecord(bucket)) {
      return bundle
    }
    const value = bucket[decl.field]
    if (typeof value !== 'string' || value === '') {
      return bundle
    }
    const next = structuredClone(bundle)
    const targetSection = Reflect.get(next, bundleKey)
    if (!isRecord(targetSection)) {
      return bundle
    }
    const targetBucket = Reflect.get(targetSection, decl.path)
    if (!isRecord(targetBucket)) {
      return bundle
    }
    Reflect.set(targetBucket, decl.field, '')
    return next
  }

  return { ...decl, bundleKey, read, redact }
}

export const SECRET_FIELDS = [
  declareSecret({ section: 'mail', path: 'mail', field: 'smtpPass', maskKey: 'mailSmtpPassMask' }),
  declareSecret({ section: 'mail', path: 'mail', field: 'mailgunApiKey', maskKey: 'mailMailgunApiKeyMask' }),
  declareSecret({ section: 'assets', path: 'storage', field: 'secretAccessKey', maskKey: 'assetsSecretAccessKeyMask' }),
  declareSecret({ section: 'comments', path: 'comments', field: 'githubToken', maskKey: 'commentsGithubTokenMask' }),
  declareSecret({ section: 'backup', path: 'encryption', field: 'password', maskKey: 'backupEncryptionPasswordMask' }),
  declareSecret({
    section: 'observability',
    path: 'observability',
    field: 'password',
    maskKey: 'observabilityPasswordMask',
  }),
  declareSecret({
    section: 'observability',
    path: 'observability',
    field: 'rumClientToken',
    maskKey: 'observabilityRumClientTokenMask',
  }),
]

type _secretFieldConfigShape = Assert<(typeof SECRET_FIELDS)[number] extends SecretFieldConfig ? true : false>

type _secretFieldMaskParity = Assert<Equals<(typeof SECRET_FIELDS)[number]['maskKey'], SecretMaskKey>>
