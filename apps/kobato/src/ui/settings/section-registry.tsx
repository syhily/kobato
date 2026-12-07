import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SettingsBundle } from '@kobato/api/floor/settings/types'
import type { I18nValue } from '@kobato/sdk/document/I18nProvider'
import type { ComponentType, ReactNode } from 'react'

import {
  projectAssetsForAdmin,
  projectBackupForAdmin,
  projectCommentsForAdmin,
  projectMailForAdmin,
} from '@kobato/api/floor/settings/projection'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import {
  Activity,
  Archive,
  AtSign,
  BarChart3,
  Database,
  FileText,
  HardDrive,
  Mail,
  Mails,
  MessageSquare,
  Navigation,
  PanelLeft,
  Search,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Type,
} from 'lucide-react'

import { AnalyticsForm } from '@/ui/settings/AnalyticsForm'
import { AssetsForm } from '@/ui/settings/AssetsForm'
import { BackupView } from '@/ui/settings/backup/BackupView'
import { CacheView } from '@/ui/settings/cache/CacheView'
import { CommentsForm } from '@/ui/settings/comments/CommentsForm'
import { ContentForm } from '@/ui/settings/content/ContentForm'
import { type SettingsNavGroup } from '@/ui/settings/display'
import { FontsForm } from '@/ui/settings/FontsForm'
import { GeneralForm } from '@/ui/settings/general/GeneralForm'
import { LimitsForm } from '@/ui/settings/LimitsForm'
import { MailForm } from '@/ui/settings/mail/MailForm'
import { NavigationEditor } from '@/ui/settings/navigation/NavigationEditor'
import { NewsletterForm } from '@/ui/settings/NewsletterForm'
import { ObservabilityForm } from '@/ui/settings/observability/ObservabilityForm'
import { ThresholdForm } from '@/ui/settings/rate-limit/ThresholdForm'
import { SecurityForm } from '@/ui/settings/security/SecurityForm'
import { SeoForm } from '@/ui/settings/SeoForm'
import { SidebarForm } from '@/ui/settings/sidebar/SidebarForm'
import { SocialsEditor } from '@/ui/settings/SocialsEditor'
import { WebmentionsForm } from '@/ui/settings/WebmentionsForm'

export type SectionIcon = ComponentType<{ className?: string }>

export interface SectionScreen {
  labelId: UiMessageId
  descriptionId: UiMessageId
  group: SettingsNavGroup
  icon: SectionIcon
  render: (bundle: SettingsBundle, timeZones: readonly string[], masks: SecretMasks) => ReactNode
}

export const SECTION_SCREENS: Record<SettingsSection, SectionScreen> = {
  general: {
    labelId: 'admin.settings.section.general.label',
    descriptionId: 'admin.settings.section.general.description',
    group: 'site',
    icon: Settings,
    render: (bundle, timeZones) => <GeneralForm siteIdentity={bundle.siteIdentity} timeZones={timeZones} />,
  },
  assets: {
    labelId: 'admin.settings.section.assets.label',
    descriptionId: 'admin.settings.section.assets.description',
    group: 'site',
    icon: HardDrive,
    render: (bundle, _timeZones, masks) => (
      <AssetsForm assets={projectAssetsForAdmin(bundle.assets, masks.assetsSecretAccessKeyMask)} />
    ),
  },
  fonts: {
    labelId: 'admin.settings.section.fonts.label',
    descriptionId: 'admin.settings.section.fonts.description',
    group: 'site',
    icon: Type,
    render: (bundle) => <FontsForm fonts={bundle.fonts} />,
  },
  content: {
    labelId: 'admin.settings.section.content.label',
    descriptionId: 'admin.settings.section.content.description',
    group: 'content',
    icon: FileText,
    render: (bundle) => <ContentForm content={bundle.content} />,
  },
  sidebar: {
    labelId: 'admin.settings.section.sidebar.label',
    descriptionId: 'admin.settings.section.sidebar.description',
    group: 'content',
    icon: PanelLeft,
    render: (bundle) => <SidebarForm sidebar={bundle.sidebar} />,
  },
  comments: {
    labelId: 'admin.settings.section.comments.label',
    descriptionId: 'admin.settings.section.comments.description',
    group: 'content',
    icon: MessageSquare,
    render: (bundle, _timeZones, masks) => (
      <CommentsForm comments={projectCommentsForAdmin(bundle.comments, masks.commentsGithubTokenMask)} />
    ),
  },
  webmentions: {
    labelId: 'admin.settings.section.webmentions.label',
    descriptionId: 'admin.settings.section.webmentions.description',
    group: 'content',
    icon: AtSign,
    render: (bundle) => <WebmentionsForm webmentions={bundle.webmentions} />,
  },
  seo: {
    labelId: 'admin.settings.section.seo.label',
    descriptionId: 'admin.settings.section.seo.description',
    group: 'content',
    icon: Search,
    render: (bundle) => <SeoForm seo={bundle.seo} />,
  },
  navigation: {
    labelId: 'admin.settings.section.navigation.label',
    descriptionId: 'admin.settings.section.navigation.description',
    group: 'content',
    icon: Navigation,
    render: (bundle) => <NavigationEditor navigation={bundle.navigation} socials={bundle.socials.socials} />,
  },
  socials: {
    labelId: 'admin.settings.section.socials.label',
    descriptionId: 'admin.settings.section.socials.description',
    group: 'content',
    icon: Share2,
    render: (bundle) => <SocialsEditor socials={bundle.socials} />,
  },
  mail: {
    labelId: 'admin.settings.section.mail.label',
    descriptionId: 'admin.settings.section.mail.description',
    group: 'service',
    icon: Mail,
    render: (bundle, _timeZones, masks) => (
      <MailForm
        mail={projectMailForAdmin(bundle.mail, {
          smtpPassMask: masks.mailSmtpPassMask,
          mailgunApiKeyMask: masks.mailMailgunApiKeyMask,
        })}
      />
    ),
  },
  newsletter: {
    labelId: 'admin.settings.section.newsletter.label',
    descriptionId: 'admin.settings.section.newsletter.description',
    group: 'service',
    icon: Mails,
    render: (bundle) => <NewsletterForm newsletter={bundle.newsletter} />,
  },
  cache: {
    labelId: 'admin.settings.section.cache.label',
    descriptionId: 'admin.settings.section.cache.description',
    group: 'system',
    icon: Database,
    render: (bundle) => <CacheView cache={bundle.cache.cache} />,
  },
  rateLimit: {
    labelId: 'admin.settings.section.rateLimit.label',
    descriptionId: 'admin.settings.section.rateLimit.description',
    group: 'system',
    icon: Shield,
    render: (bundle) => <ThresholdForm rateLimit={bundle.rateLimit} />,
  },
  limits: {
    labelId: 'admin.settings.section.limits.label',
    descriptionId: 'admin.settings.section.limits.description',
    group: 'system',
    icon: SlidersHorizontal,
    render: (bundle) => <LimitsForm limits={bundle.limits} />,
  },
  analytics: {
    labelId: 'admin.settings.section.analytics.label',
    descriptionId: 'admin.settings.section.analytics.description',
    group: 'system',
    icon: BarChart3,
    render: (bundle) => <AnalyticsForm analytics={bundle.analytics} />,
  },
  observability: {
    labelId: 'admin.settings.section.observability.label',
    descriptionId: 'admin.settings.section.observability.description',
    group: 'system',
    icon: Activity,
    render: (bundle, _timeZones, masks) => (
      <ObservabilityForm
        observability={bundle.observability}
        passwordMask={masks.observabilityPasswordMask}
        rumClientTokenMask={masks.observabilityRumClientTokenMask}
      />
    ),
  },
  security: {
    labelId: 'admin.settings.section.security.label',
    descriptionId: 'admin.settings.section.security.description',
    group: 'system',
    icon: ShieldCheck,
    render: (bundle) => <SecurityForm security={bundle.security} />,
  },
  backup: {
    labelId: 'admin.settings.section.backup.label',
    descriptionId: 'admin.settings.section.backup.description',
    group: 'system',
    icon: Archive,
    render: (bundle, _timeZones, masks) => (
      <BackupView
        backup={projectBackupForAdmin(bundle.backup, masks.backupEncryptionPasswordMask)}
        timeZone={bundle.siteIdentity.timeZone}
      />
    ),
  },
}

export interface SectionNavItem {
  id: SettingsSection
  label: string
  icon: SectionIcon
  group: SettingsNavGroup
  keywords: string[]
}

export function sectionNavItems(t: I18nValue['t']): SectionNavItem[] {
  return unsafeCast<Array<[SettingsSection, SectionScreen]>>(Object.entries(SECTION_SCREENS)).map(([id, screen]) => ({
    id,
    label: t(screen.labelId),
    icon: screen.icon,
    group: screen.group,
    keywords: [t(screen.labelId), t(screen.descriptionId), id],
  }))
}
