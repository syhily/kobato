import type { AppLocale } from '@kobato/api/floor/i18n/locales'

import { formatDate, formatDateTime } from '@kobato/api/floor/settings/format'

import { calendarWallClockDate } from '@/ui/design/components/calendar'

export const WALL_CLOCK_ZONE = 'Etc/UTC'

export function wallClockInstant(date: Date): Date {
  return new Date(
    Date.UTC(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
    ),
  )
}

export function formatWallClockDateTime(date: Date, locale: AppLocale): string {
  return formatDateTime(wallClockInstant(date), { locale, timeZone: WALL_CLOCK_ZONE })
}

export function formatWallClockMonth(date: Date, locale: AppLocale): string {
  return formatDate(calendarWallClockDate(date), { locale, timeZone: WALL_CLOCK_ZONE, month: 'long' })
}
