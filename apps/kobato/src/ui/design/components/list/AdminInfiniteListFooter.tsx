import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { LoaderIcon } from 'lucide-react'

export interface AdminInfiniteListFooterState {
  hasNextPage: boolean
  isFetchingNextPage: boolean
}

export function adminInfiniteListFooterVisible({
  hasNextPage,
  isFetchingNextPage,
}: AdminInfiniteListFooterState): boolean {
  return isFetchingNextPage || !hasNextPage
}

export function AdminInfiniteListFooter({
  noun,
  hasNextPage,
  isFetchingNextPage,
}: {
  noun: string
  hasNextPage: boolean
  isFetchingNextPage: boolean
}) {
  const { t } = useI18n()
  if (!adminInfiniteListFooterVisible({ hasNextPage, isFetchingNextPage })) {
    return null
  }
  return (
    <div className="py-6 text-center text-sm text-muted-foreground">
      {isFetchingNextPage ? (
        <span className="inline-flex items-center gap-2">
          <LoaderIcon className="size-4 animate-spin" />
          {t('common.state.loading')}
        </span>
      ) : (
        t('admin.shared.list.exhausted', { noun })
      )}
    </div>
  )
}
