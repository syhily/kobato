import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { AdminSettingsBundle, SectionAdminOutput, SettingsBundle } from '@kobato/api/floor/settings/types'
import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

import { secretMasksShape } from '@kobato/api/floor/settings/secret-masks'
import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import {
  adminSettingsBundleShape,
  sectionAdminOutputSchemas,
  settingsBundleShape,
} from '@kobato/api/floor/settings/sections/registry'
import z from 'zod'

export const adminSettingsBundleSchema: z.ZodType<AdminSettingsBundle> = z.object(adminSettingsBundleShape)

export const fullSettingsBundleSchema: z.ZodType<SettingsBundle> = z.object(settingsBundleShape)

const supportedTimeZonesSchema: z.ZodType<readonly string[]> = z.array(z.string().trim())

const secretMasksSchema: z.ZodType<SecretMasks> = z.object(secretMasksShape)

export const adminSettingsBootstrapOutputSchema = z.object({
  bundle: adminSettingsBundleSchema,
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
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('assets'),
    value: sectionAdminOutputSchemas.assets,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('navigation'),
    value: sectionAdminOutputSchemas.navigation,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('socials'),
    value: sectionAdminOutputSchemas.socials,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('content'),
    value: sectionAdminOutputSchemas.content,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('sidebar'),
    value: sectionAdminOutputSchemas.sidebar,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('comments'),
    value: sectionAdminOutputSchemas.comments,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('webmentions'),
    value: sectionAdminOutputSchemas.webmentions,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('seo'),
    value: sectionAdminOutputSchemas.seo,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('mail'),
    value: sectionAdminOutputSchemas.mail,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('newsletter'),
    value: sectionAdminOutputSchemas.newsletter,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('cache'),
    value: sectionAdminOutputSchemas.cache,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('rateLimit'),
    value: sectionAdminOutputSchemas.rateLimit,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('fonts'),
    value: sectionAdminOutputSchemas.fonts,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('backup'),
    value: sectionAdminOutputSchemas.backup,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('limits'),
    value: sectionAdminOutputSchemas.limits,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('analytics'),
    value: sectionAdminOutputSchemas.analytics,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('security'),
    value: sectionAdminOutputSchemas.security,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
  z.object({
    section: z.literal('observability'),
    value: sectionAdminOutputSchemas.observability,
    masks: secretMasksSchema,
    warnings: sectionWarningsSchema,
  }),
])

export type AdminSettingsUpdateOutput = z.output<typeof adminSettingsUpdateOutput>

export type SectionUpdateEnvelope<Section extends SettingsSection> = {
  [S in Section]: { section: S; value: SectionAdminOutput<S>; masks: SecretMasks; warnings: string[] }
}[Section]

type _adminSettingsUpdateParity = Assert<Equals<AdminSettingsUpdateOutput, SectionUpdateEnvelope<SettingsSection>>>

const sectionUpdateMatchers: {
  [Section in SettingsSection]: (
    output: AdminSettingsUpdateOutput,
    expected: Section,
  ) => SectionAdminOutput<Section> | undefined
} = {
  general: (output, section) => (output.section === 'general' && section === 'general' ? output.value : undefined),
  assets: (output, section) => (output.section === 'assets' && section === 'assets' ? output.value : undefined),
  navigation: (output, section) =>
    output.section === 'navigation' && section === 'navigation' ? output.value : undefined,
  socials: (output, section) => (output.section === 'socials' && section === 'socials' ? output.value : undefined),
  content: (output, section) => (output.section === 'content' && section === 'content' ? output.value : undefined),
  sidebar: (output, section) => (output.section === 'sidebar' && section === 'sidebar' ? output.value : undefined),
  comments: (output, section) => (output.section === 'comments' && section === 'comments' ? output.value : undefined),
  webmentions: (output, section) =>
    output.section === 'webmentions' && section === 'webmentions' ? output.value : undefined,
  seo: (output, section) => (output.section === 'seo' && section === 'seo' ? output.value : undefined),
  mail: (output, section) => (output.section === 'mail' && section === 'mail' ? output.value : undefined),
  newsletter: (output, section) =>
    output.section === 'newsletter' && section === 'newsletter' ? output.value : undefined,
  cache: (output, section) => (output.section === 'cache' && section === 'cache' ? output.value : undefined),
  rateLimit: (output, section) =>
    output.section === 'rateLimit' && section === 'rateLimit' ? output.value : undefined,
  fonts: (output, section) => (output.section === 'fonts' && section === 'fonts' ? output.value : undefined),
  backup: (output, section) => (output.section === 'backup' && section === 'backup' ? output.value : undefined),
  limits: (output, section) => (output.section === 'limits' && section === 'limits' ? output.value : undefined),
  analytics: (output, section) =>
    output.section === 'analytics' && section === 'analytics' ? output.value : undefined,
  security: (output, section) => (output.section === 'security' && section === 'security' ? output.value : undefined),
  observability: (output, section) =>
    output.section === 'observability' && section === 'observability' ? output.value : undefined,
}

export function matchSectionUpdateOutput<Section extends SettingsSection>(
  output: AdminSettingsUpdateOutput,
  section: Section,
): SectionAdminOutput<Section> | undefined {
  return sectionUpdateMatchers[section](output, section)
}
