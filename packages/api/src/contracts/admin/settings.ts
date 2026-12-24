import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionAdminOutput, SettingsBundle } from '@kobato/api/floor/settings/types'
import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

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

const sectionWarningsSchema = z.array(z.string().trim())

export const adminSettingsUpdateOutput = z.discriminatedUnion('section', [
  z.object({
    section: z.literal('general'),
    value: sectionAdminOutputSchemas.general,
    warnings: sectionWarningsSchema,
  }),
  z.object({ section: z.literal('assets'), value: sectionAdminOutputSchemas.assets, warnings: sectionWarningsSchema }),
  z.object({
    section: z.literal('navigation'),
    value: sectionAdminOutputSchemas.navigation,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('socials'),
    value: sectionAdminOutputSchemas.socials,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('content'),
    value: sectionAdminOutputSchemas.content,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('sidebar'),
    value: sectionAdminOutputSchemas.sidebar,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('comments'),
    value: sectionAdminOutputSchemas.comments,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('webmentions'),
    value: sectionAdminOutputSchemas.webmentions,
    warnings: sectionWarningsSchema,
  }),
  z.object({ section: z.literal('seo'), value: sectionAdminOutputSchemas.seo, warnings: sectionWarningsSchema }),
  z.object({ section: z.literal('mail'), value: sectionAdminOutputSchemas.mail, warnings: sectionWarningsSchema }),
  z.object({
    section: z.literal('newsletter'),
    value: sectionAdminOutputSchemas.newsletter,
    warnings: sectionWarningsSchema,
  }),
  z.object({ section: z.literal('cache'), value: sectionAdminOutputSchemas.cache, warnings: sectionWarningsSchema }),
  z.object({
    section: z.literal('rateLimit'),
    value: sectionAdminOutputSchemas.rateLimit,
    warnings: sectionWarningsSchema,
  }),
  z.object({ section: z.literal('fonts'), value: sectionAdminOutputSchemas.fonts, warnings: sectionWarningsSchema }),
  z.object({ section: z.literal('backup'), value: sectionAdminOutputSchemas.backup, warnings: sectionWarningsSchema }),
  z.object({ section: z.literal('limits'), value: sectionAdminOutputSchemas.limits, warnings: sectionWarningsSchema }),
  z.object({
    section: z.literal('analytics'),
    value: sectionAdminOutputSchemas.analytics,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('security'),
    value: sectionAdminOutputSchemas.security,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('observability'),
    value: sectionAdminOutputSchemas.observability,
    warnings: sectionWarningsSchema,
  }),
])
export type AdminSettingsUpdateOutput = z.output<typeof adminSettingsUpdateOutput>

export type SectionUpdateEnvelope<Section extends SettingsSection> = {
  [S in Section]: { section: S; value: SectionAdminOutput<S>; warnings: string[] }
}[Section]

type _adminSettingsUpdateParity = Assert<Equals<AdminSettingsUpdateOutput, SectionUpdateEnvelope<SettingsSection>>>

export function matchSectionUpdateOutput<Section extends SettingsSection>(
  output: AdminSettingsUpdateOutput,
  section: Section,
): SectionAdminOutput<Section> | undefined {
  return output.section === section ? unsafeCast<SectionAdminOutput<Section>>(output.value) : undefined
}
