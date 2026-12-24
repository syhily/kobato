import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsBundle } from '@kobato/api/floor/settings/types'

import { secretMasksShape } from '@kobato/api/floor/settings/secret-masks'
import { type SettingsSection, SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { sectionAdminOutputSchemas, settingsBundleShape } from '@kobato/api/floor/settings/sections/registry'
import z from 'zod'

export const settingsBundleSchema: z.ZodType<SettingsBundle> = z.object(settingsBundleShape)

const supportedTimeZonesSchema: z.ZodType<readonly string[]> = z.array(z.string().trim())

const secretMasksSchema: z.ZodType<SecretMasks> = z.object(secretMasksShape)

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

const settingsSectionValueSchema = z.union(sectionAdminOutputSchemas)

export const adminSettingsUpdateOutput = z.object({
  section: settingsSectionValueSchema,
  warnings: z.array(z.string().trim()),
})
export type AdminSettingsUpdateOutput = z.output<typeof adminSettingsUpdateOutput>
