import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { toastApiError } from '@kobato/sdk/document/toast-api-error'
import { useMutation, useQuery } from '@tanstack/react-query'
import { DownloadIcon, SearchIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { AuditLogRow } from '@/ui/audit/AuditLogRow'
import { auditFilterCodec, buildAuditFilterFields } from '@/ui/audit/filter-fields'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/design/components/alert-dialog'
import { Button } from '@/ui/design/components/button'
import { Checkbox } from '@/ui/design/components/checkbox'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/ui/design/components/empty'
import { AdminInfiniteListFooter } from '@/ui/design/components/list/AdminInfiniteListFooter'
import { AdminInfiniteRows } from '@/ui/design/components/list/AdminInfiniteRows'
import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { Skeleton } from '@/ui/design/components/skeleton'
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
  const fields = useMemo(() => buildAuditFilterFields(actors, t), [actors, t])

  const actorsError = actorsQuery.error
  useEffect(() => {
    if (actorsError) {
      toastApiError(actorsError, 'admin.toast.actorListLoadFailed', t)
    }
  }, [actorsError, t])

  const [exportOpen, setExportOpen] = useState(false)
  const [includeFullIp, setIncludeFullIp] = useState(false)

  const { query, headerFilters, list } = useListPage({
    fields,
    codec: auditFilterCodec,
    source: {
      namespace: orpcQuery.admin.auditLog.list,
      pageSize: PAGE_SIZE,
      buildInput: (offset, q) => ({ offset, limit: PAGE_SIZE, ...q }),
      selectRows: (page) => page.items,
    },
  })
  const { rows, isLoading, error, reset, hasNextPage, isFetchingNextPage, sentinelRef } = list

  const exportMutation = useMutation(orpcQuery.admin.auditLog.exportCsv.mutationOptions())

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
        {isLoading ? (
          <div className="divide-y">
            <AuditLogSkeleton />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
            <p className="text-lg text-foreground">{t('admin.list.loadFailed')}</p>
            <p className="text-sm">{error.message || t('admin.list.retryHint')}</p>
            <div className="mt-4">
              <Button type="button" variant="outline" onClick={reset}>
                {t('common.action.retry')}
              </Button>
            </div>
          </div>
        ) : rows.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchIcon />
              </EmptyMedia>
              <EmptyTitle>{t('admin.audit.empty')}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <div className="divide-y">
              <AdminInfiniteRows rows={rows} sentinelRef={sentinelRef} rowKey={(row) => row.id}>
                {(row) => <AuditLogRow row={row} />}
              </AdminInfiniteRows>
            </div>
            <AdminInfiniteListFooter
              noun={t('admin.list.noun.auditLogs')}
              rowCount={rows.length}
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
            />
          </>
        )}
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
                <Skeleton fill />
              </div>
              <div className="h-4 w-24">
                <Skeleton fill />
              </div>
            </div>
            <div className="h-3 w-1/2">
              <Skeleton fill />
            </div>
            <div className="h-8 w-full">
              <Skeleton fill />
            </div>
          </div>
        </div>
      ))}
    </>
  )
}
