import type { MetricRow, MetricType } from '@kobato/api/contracts/admin/analytics'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@kobato/sdk/document/ui/dialog'
import { Maximize2Icon } from 'lucide-react'

import { MetricRows } from '@/ui/analytics/MetricRows'

export interface MetricDetailsDialogProps {
  title: string
  rows: MetricRow[]
  total: number
  type: MetricType
  onSelect?: (type: MetricType, value: string) => void
}

export function MetricDetailsDialog({ title, rows, total, type, onSelect }: MetricDetailsDialogProps) {
  const { t } = useI18n()
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button type="button" variant="link" width="full">
            <Maximize2Icon data-icon aria-hidden /> {t('admin.analytics.metrics.details')}
          </Button>
        }
      />
      <DialogContent size="2xl" layout="column" bare overflow="hidden" height="bounded">
        <DialogHeader separated padding="sm">
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <MetricRows rows={rows} total={total} type={type} onSelect={onSelect} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
