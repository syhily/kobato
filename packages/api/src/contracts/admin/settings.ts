import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionAdminOutput, SettingsBundle } from '@kobato/api/floor/settings/types'

import { secretMasksShape } from '@kobato/api/floor/settings/secret-masks'
import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { sectionAdminOutputSchemas, settingsBundleShape } from '@kobato/api/floor/settings/sections/registry'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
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
  section: z.enum(SETTINGS_SECTIONS),
  payload: settingsSectionPayloadSchema,
})
export type AdminSettingsUpdateInput = z.output<typeof adminSettingsUpdateInput>

export const adminSettingsUpdateOutput = z.object({
  section: z.enum(SETTINGS_SECTIONS),
  value: z.union([
    sectionAdminOutputSchemas.general,
    sectionAdminOutputSchemas.assets,
    sectionAdminOutputSchemas.navigation,
    sectionAdminOutputSchemas.socials,
    sectionAdminOutputSchemas.content,
    sectionAdminOutputSchemas.sidebar,
    sectionAdminOutputSchemas.comments,
    sectionAdminOutputSchemas.webmentions,
    sectionAdminOutputSchemas.seo,
    sectionAdminOutputSchemas.mail,
    sectionAdminOutputSchemas.newsletter,
    sectionAdminOutputSchemas.cache,
    sectionAdminOutputSchemas.rateLimit,
    sectionAdminOutputSchemas.fonts,
    sectionAdminOutputSchemas.backup,
    sectionAdminOutputSchemas.limits,
    sectionAdminOutputSchemas.analytics,
    sectionAdminOutputSchemas.security,
    sectionAdminOutputSchemas.observability,
  ]),
  warnings: z.array(z.string().trim()),
})
export type AdminSettingsUpdateOutput = z.output<typeof adminSettingsUpdateOutput>

export function matchSectionUpdateOutput<Section extends SettingsSection>(
  output: AdminSettingsUpdateOutput,
  section: Section,
): SectionAdminOutput<Section> | undefined {
  return output.section === section ? unsafeCast<SectionAdminOutput<Section>>(output.value) : undefined
}
