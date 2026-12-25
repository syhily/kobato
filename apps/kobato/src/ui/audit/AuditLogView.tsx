import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { toastApiError } from '@kobato/sdk/document/toast-api-error'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kobato/sdk/document/ui/alert-dialog'
import { Button } from '@kobato/sdk/document/ui/button'
import { Checkbox } from '@kobato/sdk/document/ui/checkbox'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { useMutation, useQuery } from '@tanstack/react-query'
import { DownloadIcon, SearchIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { AuditLogRow } from '@/ui/audit/AuditLogRow'
import { buildAuditFilterCodec } from '@/ui/audit/filter-fields'
import { AdminInfiniteListBody } from '@/ui/design/components/list/AdminInfiniteListBody'
import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { skeletonKeys } from '@/ui/design/lib/skeleton-keys'
import { useListPage } from '@/ui/design/lib/use-list-page'

const PAGE_SIZE = 20

interface AuditLogViewProps {
  retentionDays: number
}

export function AuditLogView({ retentionDays }: AuditLogViewProps) {
  const { t } = useI18n()
  const actorsQuery = useQuery(orpcQuery.admin.auditLog.actors.queryOptions())
  const actors = useMemo(() => actorsQuery.data ?? [], [actorsQuery.data])
  const codec = useMemo(() => buildAuditFilterCodec(actors, t), [actors, t])

  const actorsError = actorsQuery.error
  useEffect(() => {
    if (actorsError) {
      toastApiError(actorsError, 'admin.toast.actorListLoadFailed', t)
    }
  }, [actorsError, t])

  const [exportOpen, setExportOpen] = useState(false)
  const [includeFullIp, setIncludeFullIp] = useState(false)

  const { query, headerFilters, list } = useListPage({
    codec,
    source: {
      namespace: orpcQuery.admin.auditLog.list,
      pageSize: PAGE_SIZE,
      buildInput: (offset, q) => ({ offset, limit: PAGE_SIZE, ...q }),
      selectRows: (page) => page.items,
    },
  })
  const exportMutation = useMutation(orpcQuery.admin.auditLog.exportCsv.mutationOptions())

  const loadErrorSlot = (loadError: Error, retry: () => void) => (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
      <p className="text-lg text-foreground">{t('admin.list.loadFailed')}</p>
      <p className="text-sm">{loadError.message || t('admin.list.retryHint')}</p>
      <div className="mt-4">
        <Button type="button" variant="outline" onClick={retry}>
          {t('common.action.retry')}
        </Button>
      </div>
    </div>
  )

  const handleExport = useCallback(async () => {
    try {
      const result = await exportMutation.mutateAsync({
        action: query.action,
        resourceType: query.resourceType,
        actorId: query.actorId,
        ip: query.ip,
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
        includeFullIp,
      })

      const blob = new Blob([result], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
      setExportOpen(false)
    } catch (error) {
      toastApiError(error, 'admin.toast.auditExportFailed', t)
    }
  }, [query, exportMutation, includeFullIp, t])

  return (
    <AdminListPage>
      <AdminListPage.Header
        title={t('admin.audit.title')}
        description={t('admin.audit.description', { days: retentionDays })}
        filters={headerFilters}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setIncludeFullIp(false)
            setExportOpen(true)
          }}
          disabled={exportMutation.isPending}
        >
          <DownloadIcon data-icon className="mr-1" />
          {exportMutation.isPending ? t('admin.audit.exporting') : t('admin.audit.exportCsv')}
        </Button>
      </AdminListPage.Header>

      <AdminListPage.Body>
        <AdminInfiniteListBody
          list={list}
          noun="admin.list.noun.auditLogs"
          skeleton={
            <div className="divide-y">
              <AuditLogSkeleton />
            </div>
          }
          empty={{ icon: <SearchIcon />, title: t('admin.audit.empty') }}
          rowKey={(row) => row.id}
          error={loadErrorSlot}
        >
          {(row) => <AuditLogRow row={row} />}
        </AdminInfiniteListBody>
      </AdminListPage.Body>

      <AlertDialog open={exportOpen} onOpenChange={setExportOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('admin.audit.exportTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('admin.audit.exportBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-start gap-2 py-2">
            <Checkbox
              id="include-full-ip"
              checked={includeFullIp}
              onCheckedChange={(checked) => setIncludeFullIp(checked === true)}
            />
            <label htmlFor="include-full-ip" className="cursor-pointer text-sm leading-tight">
              {t('admin.audit.includeFullIp')}
            </label>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.action.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleExport()} disabled={exportMutation.isPending}>
              {exportMutation.isPending ? t('admin.audit.exporting') : t('admin.audit.export')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminListPage>
  )
}

function AuditLogSkeleton() {
  return (
    <>
      {skeletonKeys(3).map((key) => (
        <div key={key} className="px-4 py-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="h-5 w-16">
                <Skeleton className="size-full" />
              </div>
              <div className="h-4 w-24">
                <Skeleton className="size-full" />
              </div>
            </div>
            <div className="h-3 w-1/2">
              <Skeleton className="size-full" />
            </div>
            <div className="h-8 w-full">
              <Skeleton className="size-full" />
            </div>
          </div>
        </div>
      ))}
    </>
  )
}
