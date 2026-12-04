import type { SecretMasks } from '@kobato/api/floor/settings/types'

import { settingsBundleSchema } from '@kobato/api/floor/settings/bundle-schema'
import {
  assetsLoaderShapeSchema,
  backupLoaderShapeSchema,
  commentsLoaderShapeSchema,
  mailLoaderShapeSchema,
} from '@kobato/api/floor/settings/projection'
import { type SettingsSection, SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import z from 'zod'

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
  assetsLoaderShapeSchema,
  SECTION_REGISTRY.navigation.schema,
  SECTION_REGISTRY.socials.schema,
  SECTION_REGISTRY.content.schema,
  SECTION_REGISTRY.sidebar.schema,
  commentsLoaderShapeSchema,
  SECTION_REGISTRY.webmentions.schema,
  SECTION_REGISTRY.seo.schema,
  mailLoaderShapeSchema,
  SECTION_REGISTRY.newsletter.schema,
  SECTION_REGISTRY.cache.schema,
  SECTION_REGISTRY.rateLimit.schema,
  SECTION_REGISTRY.fonts.schema,
  backupLoaderShapeSchema,
  SECTION_REGISTRY.limits.schema,
  SECTION_REGISTRY.analytics.schema,
  SECTION_REGISTRY.security.schema,
  SECTION_REGISTRY.observability.schema,
])

export const adminSettingsUpdateOutput = z.object({
  section: settingsSectionValueSchema,
  warnings: z.array(z.string().trim()),
})
export type AdminSettingsUpdateOutput = z.output<typeof adminSettingsUpdateOutput>
