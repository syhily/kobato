import type { AdminSettingsBootstrapOutput, AdminSettingsUpdateOutput } from '@kobato/api/contracts/admin/settings'
import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { AssetsLoaderShape, BrandingSlotStatus } from '@kobato/api/floor/settings/sections/assets'
import type { BackupLoaderShape } from '@kobato/api/floor/settings/sections/backup'
import type { CommentsLoaderShape } from '@kobato/api/floor/settings/sections/comments'
import type { MailLoaderShape } from '@kobato/api/floor/settings/sections/mail'
import type {
  BlogSettingsBundle,
  AdminSettingsBundle,
  AssetsSettings,
  BackupSettings,
  CommentsSettings,
  MailSettings,
  SectionAdminOutput,
  SettingsBundle,
  SettingsSectionPatch,
} from '@kobato/api/floor/settings/types'

import { brandingSlotRecord } from '@kobato/api/floor/settings/sections/assets'
import { sectionAdminOutputSchemas } from '@kobato/api/floor/settings/sections/registry'
import z from 'zod'
type BrandingSlots = NonNullable<SettingsSectionPatch<'assets'>['branding']>
type BrandingSlotSource = BrandingSlots[Exclude<keyof BrandingSlots, 'robotsTxt'>]

function statusOf(ref: BrandingSlotSource | undefined | null): BrandingSlotStatus {
  return { etag: typeof ref?.etag === 'string' ? ref.etag : '' }
}

export function projectAssetsForAdmin(
  assets: Pick<AssetsSettings, 'asset'> & {
    storage: NonNullable<SettingsSectionPatch<'assets'>['storage']>
    upload: NonNullable<SettingsSectionPatch<'assets'>['upload']>
    branding?: SettingsSectionPatch<'assets'>['branding']
  },
  secretAccessKeyMask?: string | null,
): AssetsLoaderShape {
  const secretAccessKey = typeof assets.storage.secretAccessKey === 'string' ? assets.storage.secretAccessKey : ''
  const b = assets.branding ?? {}
  return {
    asset: { host: assets.asset.host, scheme: assets.asset.scheme },
    storage: {
      enabled: assets.storage.enabled === true,
      endpoint: assets.storage.endpoint ?? '',
      region: assets.storage.region ?? '',
      bucket: assets.storage.bucket ?? '',
      accessKeyId: assets.storage.accessKeyId ?? '',
      forcePathStyle: assets.storage.forcePathStyle === true,
      urlTemplate: assets.storage.urlTemplate ?? '',
    },
    secretAccessKeyMask: secretAccessKeyMask ?? (secretAccessKey === '' ? null : secretAccessKey.slice(-4)),
    upload: {
      maxBytes: assets.upload.maxBytes ?? 8 * 1024 * 1024,
      jpegQuality: assets.upload.jpegQuality ?? 82,
    },
    branding: {
      ...brandingSlotRecord((slot) => statusOf(b[slot])),
      robotsTxt: typeof b.robotsTxt === 'string' ? b.robotsTxt : '',
    },
  }
}

export function projectMailForAdmin(
  mail: MailSettings,
  masks?: {
    smtpPassMask?: string | null
    mailgunApiKeyMask?: string | null
  },
): MailLoaderShape {
  const m = mail.mail
  return {
    mail: {
      enabled: m.enabled,
      notificationEmails: m.notificationEmails,
      sender: m.sender,
      transport: m.transport,
      smtpHost: m.smtpHost,
      smtpPort: m.smtpPort,
      smtpUser: m.smtpUser,
      smtpPassMask: masks?.smtpPassMask ?? (m.smtpPass ? m.smtpPass.slice(-4) : null),
      smtpSecure: m.smtpSecure,
      smtpRequireTls: m.smtpRequireTls,
      smtpRejectUnauthorized: m.smtpRejectUnauthorized,
      mailgunDomain: m.mailgunDomain,
      mailgunApiKeyMask: masks?.mailgunApiKeyMask ?? (m.mailgunApiKey ? m.mailgunApiKey.slice(-4) : null),
    },
  }
}

export function projectCommentsForAdmin(
  comments: CommentsSettings,
  githubTokenMask?: string | null,
): CommentsLoaderShape {
  const c = comments.comments
  return {
    comments: {
      size: c.size,
      avatar: {
        mirror: c.avatar.mirror,
        sources: c.avatar.sources,
      },
      githubTokenMask: githubTokenMask ?? (c.githubToken ? c.githubToken.slice(-4) : null),
      tokenTtlSeconds: c.tokenTtlSeconds,
    },
  }
}

export function projectBackupForAdmin(backup: BackupSettings, passwordMask?: string | null): BackupLoaderShape {
  const password = typeof backup.encryption.password === 'string' ? backup.encryption.password : ''
  return {
    ...backup,
    passwordMask: passwordMask ?? (password === '' ? null : password.slice(-4)),
  }
}

export function projectAdminSettingsBundle(bundle: SettingsBundle, masks: SecretMasks): AdminSettingsBundle {
  return {
    siteIdentity: bundle.siteIdentity,
    assets: projectAssetsForAdmin(bundle.assets, masks.assetsSecretAccessKeyMask),
    navigation: bundle.navigation,
    socials: bundle.socials,
    content: bundle.content,
    sidebar: bundle.sidebar,
    comments: projectCommentsForAdmin(bundle.comments, masks.commentsGithubTokenMask),
    webmentions: bundle.webmentions,
    seo: bundle.seo,
    mail: projectMailForAdmin(bundle.mail, {
      smtpPassMask: masks.mailSmtpPassMask,
      mailgunApiKeyMask: masks.mailMailgunApiKeyMask,
    }),
    newsletter: bundle.newsletter,
    cache: bundle.cache,
    rateLimit: bundle.rateLimit,
    fonts: bundle.fonts,
    backup: projectBackupForAdmin(bundle.backup, masks.backupEncryptionPasswordMask),
    limits: bundle.limits,
    analytics: bundle.analytics,
    security: bundle.security,
    observability: bundle.observability,
  }
}

export const SECTION_SOURCE_SELECTORS: {
  [Section in SettingsSection]: (bundle: AdminSettingsBundle) => SectionAdminOutput<Section>
} = {
  general: (bundle) => bundle.siteIdentity,
  assets: (bundle) => bundle.assets,
  navigation: (bundle) => bundle.navigation,
  socials: (bundle) => bundle.socials,
  content: (bundle) => bundle.content,
  sidebar: (bundle) => bundle.sidebar,
  comments: (bundle) => bundle.comments,
  webmentions: (bundle) => bundle.webmentions,
  seo: (bundle) => bundle.seo,
  mail: (bundle) => bundle.mail,
  newsletter: (bundle) => bundle.newsletter,
  cache: (bundle) => bundle.cache,
  rateLimit: (bundle) => bundle.rateLimit,
  fonts: (bundle) => bundle.fonts,
  backup: (bundle) => bundle.backup,
  limits: (bundle) => bundle.limits,
  analytics: (bundle) => bundle.analytics,
  security: (bundle) => bundle.security,
  observability: (bundle) => bundle.observability,
}

export function applySectionUpdateToBootstrap(
  prev: AdminSettingsBootstrapOutput,
  update: AdminSettingsUpdateOutput,
): AdminSettingsBootstrapOutput {
  const prevBundle = prev.bundle
  const masks = update.masks
  switch (update.section) {
    case 'general':
      return { bundle: { ...prevBundle, siteIdentity: update.value }, timeZones: prev.timeZones, masks }
    case 'assets':
      return { bundle: { ...prevBundle, assets: update.value }, timeZones: prev.timeZones, masks }
    case 'navigation':
      return { bundle: { ...prevBundle, navigation: update.value }, timeZones: prev.timeZones, masks }
    case 'socials':
      return { bundle: { ...prevBundle, socials: update.value }, timeZones: prev.timeZones, masks }
    case 'content':
      return { bundle: { ...prevBundle, content: update.value }, timeZones: prev.timeZones, masks }
    case 'sidebar':
      return { bundle: { ...prevBundle, sidebar: update.value }, timeZones: prev.timeZones, masks }
    case 'comments':
      return { bundle: { ...prevBundle, comments: update.value }, timeZones: prev.timeZones, masks }
    case 'webmentions':
      return { bundle: { ...prevBundle, webmentions: update.value }, timeZones: prev.timeZones, masks }
    case 'seo':
      return { bundle: { ...prevBundle, seo: update.value }, timeZones: prev.timeZones, masks }
    case 'mail':
      return { bundle: { ...prevBundle, mail: update.value }, timeZones: prev.timeZones, masks }
    case 'newsletter':
      return { bundle: { ...prevBundle, newsletter: update.value }, timeZones: prev.timeZones, masks }
    case 'cache':
      return { bundle: { ...prevBundle, cache: update.value }, timeZones: prev.timeZones, masks }
    case 'rateLimit':
      return { bundle: { ...prevBundle, rateLimit: update.value }, timeZones: prev.timeZones, masks }
    case 'fonts':
      return { bundle: { ...prevBundle, fonts: update.value }, timeZones: prev.timeZones, masks }
    case 'backup':
      return { bundle: { ...prevBundle, backup: update.value }, timeZones: prev.timeZones, masks }
    case 'limits':
      return { bundle: { ...prevBundle, limits: update.value }, timeZones: prev.timeZones, masks }
    case 'analytics':
      return { bundle: { ...prevBundle, analytics: update.value }, timeZones: prev.timeZones, masks }
    case 'security':
      return { bundle: { ...prevBundle, security: update.value }, timeZones: prev.timeZones, masks }
    case 'observability':
      return { bundle: { ...prevBundle, observability: update.value }, timeZones: prev.timeZones, masks }
  }
}

const SECTION_OUTPUT_SCHEMAS = {
  general: sectionAdminOutputSchemas.general,
  assets: sectionAdminOutputSchemas.assets,
  navigation: sectionAdminOutputSchemas.navigation,
  socials: sectionAdminOutputSchemas.socials,
  content: sectionAdminOutputSchemas.content,
  sidebar: sectionAdminOutputSchemas.sidebar,
  comments: sectionAdminOutputSchemas.comments,
  webmentions: sectionAdminOutputSchemas.webmentions,
  seo: sectionAdminOutputSchemas.seo,
  mail: sectionAdminOutputSchemas.mail,
  newsletter: sectionAdminOutputSchemas.newsletter,
  cache: sectionAdminOutputSchemas.cache,
  rateLimit: sectionAdminOutputSchemas.rateLimit,
  fonts: sectionAdminOutputSchemas.fonts,
  backup: sectionAdminOutputSchemas.backup,
  limits: sectionAdminOutputSchemas.limits,
  analytics: sectionAdminOutputSchemas.analytics,
  security: sectionAdminOutputSchemas.security,
  observability: sectionAdminOutputSchemas.observability,
}

export function projectSectionAdminSlice<Section extends SettingsSection>(
  section: Section,
  bundle: BlogSettingsBundle,
  masks: SecretMasks,
): SectionAdminOutput<Section> {
  const complete = requireFullBundle(bundle)
  const projected = projectAdminSettingsBundle(complete, masks)
  const value = SECTION_SOURCE_SELECTORS[section](projected)
  return parseSlice(section, value)
}

const SECTION_OUTPUT_SCHEMAS_TYPED: {
  [Section in SettingsSection]: z.ZodType<SectionAdminOutput<Section>>
} = SECTION_OUTPUT_SCHEMAS

function parseSlice<Section extends SettingsSection>(
  section: Section,
  value: SectionAdminOutput<Section>,
): SectionAdminOutput<Section> {
  return SECTION_OUTPUT_SCHEMAS_TYPED[section].parse(value)
}

function requireFullBundle(bundle: BlogSettingsBundle): SettingsBundle {
  const complete: SettingsBundle = {
    siteIdentity: requireSlice(bundle.siteIdentity),
    assets: requireSlice(bundle.assets),
    navigation: requireSlice(bundle.navigation),
    socials: requireSlice(bundle.socials),
    content: requireSlice(bundle.content),
    sidebar: requireSlice(bundle.sidebar),
    comments: requireSlice(bundle.comments),
    webmentions: requireSlice(bundle.webmentions),
    seo: requireSlice(bundle.seo),
    mail: requireSlice(bundle.mail),
    newsletter: requireSlice(bundle.newsletter),
    cache: requireSlice(bundle.cache),
    rateLimit: requireSlice(bundle.rateLimit),
    fonts: requireSlice(bundle.fonts),
    backup: requireSlice(bundle.backup),
    limits: requireSlice(bundle.limits),
    analytics: requireSlice(bundle.analytics),
    security: requireSlice(bundle.security),
    observability: requireSlice(bundle.observability),
  }
  return complete
}

function requireSlice<T>(value: T | null): T {
  if (value === null) {
    throw new Error('settings bundle section is missing')
  }
  return value
}
