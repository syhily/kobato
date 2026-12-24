import { settingsBundleSchema } from '@kobato/api/contracts/admin/settings'
import { getSupportedTimeZones } from '@kobato/api/floor/settings/timezones'
import { idFromString } from '@kobato/api/floor/utils/id'
import { adminSettingsContract } from '@kobato/api/rpc/admin/settings'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/record'
import { isStorageMigrationActive } from '@kobato/server/domains/media/storage/s3-migration'
import { projectSectionUpdateEnvelope } from '@kobato/server/domains/settings/admin-projection'
import { backfillSettingsSections, hydrateBlogSettings } from '@kobato/server/domains/settings/hydrate'
import { computeSecretMasks, redactSecretsFromBundle } from '@kobato/server/domains/settings/masks'
import { updateBlogSettingsSection } from '@kobato/server/domains/settings/section-update'
import { implementForAccess, localizedOrpcError } from '@kobato/server/http/orpc-base'
import { createServerTranslator } from '@kobato/server/infra/i18n'

const impl = implementForAccess(adminSettingsContract, 'admin')

const update = impl.update.handler(async ({ input, context }) => {
  const editorId = idFromString(context.viewer.id)
  const { bundle, warnings } = await updateBlogSettingsSection(context.db, input.section, input.payload, editorId, {
    isStorageMigrationActive: () => isStorageMigrationActive(context.db),
  })
  recordAuditEventFromContext(context, {
    action: 'settings_updated',
    resourceType: 'setting',
    resourceId: input.section,
    details: { section: input.section },
  })
  if (bundle === null) {
    throw localizedOrpcError(context, 'INTERNAL_SERVER_ERROR', 'admin.settings.errors.saveReadFailed')
  }
  const masks = computeSecretMasks(bundle)
  const translator = createServerTranslator(context.localization.locale)
  return projectSectionUpdateEnvelope(
    input.section,
    bundle,
    masks,
    warnings.map((warning) => translator.format(warning.messageKey, warning.params)),
  )
})

const bootstrap = impl.bootstrap.handler(async ({ context }) => {
  const { db } = context
  const bundle = await hydrateBlogSettings(db)
  if (bundle === null) {
    throw localizedOrpcError(context, 'SERVICE_UNAVAILABLE', 'admin.settings.errors.notInstalled')
  }
  const mutable = await backfillSettingsSections(db, bundle)
  const missing = Object.entries(mutable)
    .filter(([, value]) => value === null)
    .map(([key]) => key)
  if (missing.length > 0) {
    throw localizedOrpcError(context, 'SERVICE_UNAVAILABLE', 'admin.settings.errors.incompleteSections', {
      sections: missing.join(', '),
    })
  }
  const completeBundle = settingsBundleSchema.parse(mutable)
  const masks = computeSecretMasks(completeBundle)
  const redacted = settingsBundleSchema.parse(redactSecretsFromBundle(completeBundle))
  return { bundle: redacted, timeZones: getSupportedTimeZones(), masks }
})

export const adminSettingsRouter = impl.router({ update, bootstrap })
