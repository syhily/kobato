import type { MetricRow, MetricType } from '@kobato/api/contracts/admin/analytics'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@kobato/sdk/document/ui/dialog'
import { Maximize2Icon } from 'lucide-react'

import { MetricRows } from '@/ui/analytics/MetricRows'

interface MetricDetailsDialogProps {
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
          <Button className="w-full" type="button" variant="link">
            <Maximize2Icon data-icon aria-hidden /> {t('admin.analytics.metrics.details')}
          </Button>
        }
      />
      <DialogContent className="flex max-h-[80vh] flex-col gap-0 overflow-hidden p-0" size="2xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <MetricRows rows={rows} total={total} type={type} onSelect={onSelect} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
