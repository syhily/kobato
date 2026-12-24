import type { MetricRow, MetricType } from '@kobato/api/contracts/admin/analytics'

import { formatNumber } from '@kobato/api/floor/settings/format'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

import { MetricName } from '@/ui/analytics/MetricName'

export interface MetricRowsProps {
  rows: MetricRow[]
  total: number
  type: MetricType
  onSelect?: (type: MetricType, value: string) => void
  className?: string
}

export function MetricRows({ rows, total, type, onSelect, className }: MetricRowsProps) {
  const { locale, t } = useI18n()
  return (
    <div className={cn('w-full text-sm', className)}>
      <div className="flex justify-between border-b leading-10">
        <div className="px-4 text-left align-middle font-medium text-muted-foreground">
          {t('admin.analytics.metrics.name')}
        </div>
        <div className="px-4 text-right align-middle font-medium text-muted-foreground">
          {t('admin.analytics.metrics.count')}
        </div>
      </div>
      <ul>
        {rows.map((row) => {
          const percent = total > 0 ? Math.floor((row.visits / total) * 100) || (row.visits ? 1 : 0) : 0
          const clickable = row.name.length > 0 && onSelect !== undefined
          const shareStyle: { [key: `--${string}`]: string } = { '--share': `${percent}%` }
          return (
            <li key={row.name || '(empty)'} className="border-b last:border-b-0">
              <button
                type="button"
                disabled={!clickable}
                onClick={() => onSelect?.(type, row.name)}
                className={cn(
                  'w-full px-4 py-2 text-left transition-colors motion-reduce:transition-none',
                  clickable
                    ? 'hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none'
                    : 'cursor-default',
                )}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0 flex-1 leading-5">
                    <MetricName name={row.name} type={type} />
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    {formatNumber(row.visits, { locale })}
                    <span className="text-xs text-muted-foreground"> ({percent}%)</span>
                  </span>
                </span>
                <span
                  className="mt-1 block h-2 w-full rounded-full bg-muted"
                  role="progressbar"
                  aria-label={t('admin.analytics.metrics.shareAria', { percent })}
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span className="block h-full w-(--share) rounded-full bg-chart-1" style={shareStyle} aria-hidden />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
