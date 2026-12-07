import type { MetricType } from '@kobato/api/contracts/admin/analytics'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { ComponentType } from 'react'

import { formatDisplayName } from '@kobato/api/floor/settings/format'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Bot, Globe, Laptop, MonitorCheck, Mouse, Smartphone, Tablet, Terminal } from 'lucide-react'

import { METRIC_BRAND_ICONS } from '@/ui/analytics/metric-brands'
import { metricValueLabelId } from '@/ui/analytics/metric-labels'

type IconComponent = ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>

const ICON_MAP: Record<string, IconComponent> = {
  ...METRIC_BRAND_ICONS,
  browser: Globe,
  claudebot: Bot,
  curl: Terminal,
  desktop: MonitorCheck,
  gptbot: Bot,
  laptop: Laptop,
  logitech: Mouse,
  mobile: Smartphone,
  os: MonitorCheck,
  slackbot: Bot,
  tablet: Tablet,
}

export function flagEmojiFor(code: string): string {
  if (!/^[A-Za-z]{2}$/.test(code)) {
    return ''
  }
  const upper = code.toUpperCase()
  return String.fromCodePoint(0x1f1e6 + upper.charCodeAt(0) - 65, 0x1f1e6 + upper.charCodeAt(1) - 65)
}

export function regionDisplayName(code: string, locale: AppLocale): string {
  const upper = code.toUpperCase()
  const display = formatDisplayName('region', upper, { locale, fallback: 'none' })
  return display === upper ? code : display
}

export function languageDisplayName(code: string, locale: AppLocale): string {
  return formatDisplayName('language', code, { locale, fallback: 'none' })
}

export interface MetricNameProps {
  name: string
  type: MetricType
}

export function MetricName({ name, type }: MetricNameProps) {
  const { locale, t } = useI18n()
  if (!name) {
    return (
      <span className="text-muted-foreground">
        {type === 'referer' ? t('admin.analytics.direct') : t('admin.analytics.metrics.unknown')}
      </span>
    )
  }

  const valueLabelId = metricValueLabelId(type, name)
  if (valueLabelId !== null) {
    return <span className="min-w-0 break-all">{t(valueLabelId)}</span>
  }

  if (type === 'country') {
    const flag = flagEmojiFor(name)
    return (
      <span className="flex min-w-0 items-start gap-1.5">
        {flag && (
          <span aria-hidden className="shrink-0 leading-5">
            {flag}
          </span>
        )}
        <span className="min-w-0 break-all">{regionDisplayName(name, locale)}</span>
      </span>
    )
  }

  if (type === 'language') {
    return <span className="min-w-0 break-all">{languageDisplayName(name, locale)}</span>
  }

  if (type === 'referer') {
    return (
      <span className="flex min-w-0 items-start gap-1.5">
        <span
          aria-hidden
          className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-sm bg-muted text-nano leading-none font-medium text-muted-foreground uppercase"
        >
          {name.charAt(0)}
        </span>
        <span className="min-w-0 break-all">{name}</span>
      </span>
    )
  }

  if (type === 'path') {
    return <span className="min-w-0 font-mono text-xs break-all">{name}</span>
  }

  if (type === 'colorScheme') {
    return (
      <span className="min-w-0 break-all">
        {name === 'dark'
          ? t('admin.analytics.metrics.dark')
          : name === 'light'
            ? t('admin.analytics.metrics.light')
            : name}
      </span>
    )
  }

  if (type === 'netEffectiveType') {
    return <span className="min-w-0 break-all">{name.toUpperCase()}</span>
  }

  if (type === 'os' || type === 'browser' || type === 'browserType' || type === 'device' || type === 'deviceType') {
    const Icon = ICON_MAP[name.toLowerCase()] ?? ICON_MAP[type]
    return (
      <span className="flex min-w-0 items-start gap-1.5">
        {Icon && <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />}
        <span className="min-w-0 break-all">{name}</span>
      </span>
    )
  }

  return <span className="min-w-0 break-all">{name}</span>
}
