import { formatDate, formatDateTime } from '@kobato/api/floor/settings/format'
import { describe, expect, it } from 'vitest'

import { formatTimeLabel, parseTimeLabel } from '@/ui/analytics/time-labels'

describe('ui/admin/analytics/time-labels — browser-zone labels', () => {
  it('parses bucket labels in the host (browser) zone and formats them into the target zone', () => {
    const label = '2026-03-05 14'
    const parsed = parseTimeLabel('hour', label)
    expect(parsed).toBe(new Date('2026-03-05T14:00:00').getTime())
    expect(formatTimeLabel('hour', label, { locale: 'zh-CN', timeZone: 'UTC' })).toBe('2026/3/5 06:00')
    expect(formatTimeLabel('hour', label, { locale: 'en-US', timeZone: 'UTC' })).toBe('3/5/26, 6:00 AM')
  })

  it('localizes the day bucket (medium date) without shifting calendar day in UTC', () => {
    const label = '2026-03-05'
    for (const locale of ['en-US', 'zh-CN', 'zh-TW', 'zh-HK'] as const) {
      expect(formatTimeLabel('day', label, { locale, timeZone: 'UTC' })).toBe(
        formatDate(new Date(parseTimeLabel('day', label)), { locale, timeZone: 'UTC', dateStyle: 'medium' }),
      )
    }
  })

  it('honours an explicitly different zone instead of the host zone', () => {
    const label = '2026-03-05 12'
    const value = new Date(parseTimeLabel('hour', label))
    expect(formatTimeLabel('hour', label, { locale: 'en-US', timeZone: 'UTC' })).toBe(
      formatDateTime(value, { locale: 'en-US', timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' }),
    )
    expect(formatTimeLabel('hour', label, { locale: 'en-US', timeZone: 'Etc/GMT-9' })).toBe(
      formatDateTime(value, { locale: 'en-US', timeZone: 'Etc/GMT-9', dateStyle: 'short', timeStyle: 'short' }),
    )
    expect(formatTimeLabel('hour', label, { locale: 'en-US', timeZone: 'Etc/GMT-9' })).not.toBe(
      formatTimeLabel('hour', label, { locale: 'en-US', timeZone: 'Etc/GMT-12' }),
    )
  })

  it('returns a malformed label verbatim', () => {
    expect(formatTimeLabel('hour', 'not-a-label', { locale: 'en-US', timeZone: 'UTC' })).toBe('not-a-label')
  })
})
