import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsBundle } from '@kobato/api/floor/settings/types'
import type { Assert } from '@kobato/api/floor/utils/type-equals'

import { type SettingsSection, SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { SECTION_REGISTRY, settingsBundleShape } from '@kobato/api/floor/settings/sections/registry'
import z from 'zod'

const settingsBundleSchema: z.ZodType<SettingsBundle> = z.object(settingsBundleShape)

const supportedTimeZonesSchema: z.ZodType<readonly string[]> = z.array(z.string().trim())

const secretMasksSchema: z.ZodType<SecretMasks> = z.object({
  mailSmtpPassMask: z.string().trim().nullable(),
  mailMailgunApiKeyMask: z.string().trim().nullable(),
  assetsSecretAccessKeyMask: z.string().trim().nullable(),
  commentsGithubTokenMask: z.string().trim().nullable(),
  backupEncryptionPasswordMask: z.string().trim().nullable(),
  observabilityPasswordMask: z.string().trim().nullable(),
  observabilityRumClientTokenMask: z.string().trim().nullable(),
})

export const adminSettingsBootstrapOutputSchema = z.object({
  bundle: settingsBundleSchema,
  timeZones: supportedTimeZonesSchema,
  masks: secretMasksSchema,
})
export type AdminSettingsBootstrapOutput = z.output<typeof adminSettingsBootstrapOutputSchema>

const settingsSectionPayloadSchema: z.ZodType<Record<string, unknown>> = z.record(z.string(), z.json())

export const adminSettingsUpdateInput = z.object({
  section: z.enum([...SETTINGS_SECTIONS] as [SettingsSection, ...SettingsSection[]]),
  payload: settingsSectionPayloadSchema,
})
export type AdminSettingsUpdateInput = z.output<typeof adminSettingsUpdateInput>

const settingsSectionValueSchema = z.union([
  SECTION_REGISTRY.general.schema,
  SECTION_REGISTRY.assets.adminSchema,
  SECTION_REGISTRY.navigation.schema,
  SECTION_REGISTRY.socials.schema,
  SECTION_REGISTRY.content.schema,
  SECTION_REGISTRY.sidebar.schema,
  SECTION_REGISTRY.comments.adminSchema,
  SECTION_REGISTRY.webmentions.schema,
  SECTION_REGISTRY.seo.schema,
  SECTION_REGISTRY.mail.adminSchema,
  SECTION_REGISTRY.newsletter.schema,
  SECTION_REGISTRY.cache.schema,
  SECTION_REGISTRY.rateLimit.schema,
  SECTION_REGISTRY.fonts.schema,
  SECTION_REGISTRY.backup.adminSchema,
  SECTION_REGISTRY.limits.schema,
  SECTION_REGISTRY.analytics.schema,
  SECTION_REGISTRY.security.schema,
  SECTION_REGISTRY.observability.schema,
])

type SectionAdminOutput<Section extends SettingsSection> = (typeof SECTION_REGISTRY)[Section] extends {
  adminSchema: infer Schema extends z.ZodType
}
  ? Schema
  : (typeof SECTION_REGISTRY)[Section]['schema']

type _sectionValueUnionCoversEverySection = Assert<
  {
    [Section in SettingsSection]: z.output<SectionAdminOutput<Section>> extends z.output<
      typeof settingsSectionValueSchema
    >
      ? true
      : false
  }[SettingsSection]
>

export const adminSettingsUpdateOutput = z.object({
  section: settingsSectionValueSchema,
  warnings: z.array(z.string().trim()),
})
export type AdminSettingsUpdateOutput = z.output<typeof adminSettingsUpdateOutput>
