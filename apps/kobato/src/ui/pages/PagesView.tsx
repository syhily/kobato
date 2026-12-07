import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useQuery } from '@tanstack/react-query'
import { PlusIcon, SearchIcon } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router'

import { Button } from '@/ui/design/components/button'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/ui/design/components/empty'
import { AdminInfiniteListFooter } from '@/ui/design/components/list/AdminInfiniteListFooter'
import { AdminInfiniteRows } from '@/ui/design/components/list/AdminInfiniteRows'
import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { ContentEntityRowsSkeleton } from '@/ui/design/components/list/ContentEntityRowsSkeleton'
import { useListPage } from '@/ui/design/lib/use-list-page'
import { buildPageFilterFields, pageFilterCodec } from '@/ui/pages/filter-fields'
import { PageRow } from '@/ui/pages/PageRow'

const PAGE_SIZE = 10

export function PagesView() {
  const { t } = useI18n()
  const { data: usersData } = useQuery(
    orpcQuery.admin.users.list.queryOptions({ input: { limit: 100, hasPages: true } }),
  )

  const fields = useMemo(() => buildPageFilterFields(usersData?.users ?? [], t), [usersData, t])

  const { headerFilters, list } = useListPage({
    fields,
    codec: pageFilterCodec,
    source: {
      namespace: orpcQuery.admin.pages.list,
      pageSize: PAGE_SIZE,
      buildInput: (offset, query) => ({ ...query, offset, limit: PAGE_SIZE }),
      selectRows: (page) => page.pages,
      noun: 'admin.list.noun.pages',
    },
  })
  const { rows, total, isLoading, hasNextPage, isFetchingNextPage, sentinelRef } = list

  return (
    <>
      <AdminListPage>
        <AdminListPage.Header
          title={
            <>
              {t('admin.pages.title')} <span className="text-sm font-normal text-muted-foreground">{total}</span>
            </>
          }
          filters={headerFilters}
        >
          <Button type="button" size="sm" render={<Link to="/editor/page/new" />}>
            <PlusIcon data-icon />
            {t('admin.pages.new')}
          </Button>
        </AdminListPage.Header>

        <AdminListPage.Body>
          {isLoading ? (
            <ContentEntityRowsSkeleton rows={5} />
          ) : rows.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchIcon />
                </EmptyMedia>
                <EmptyTitle>{t('admin.pages.empty')}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <div className="divide-y">
                <AdminInfiniteRows rows={rows} sentinelRef={sentinelRef} rowKey={(row) => row.id}>
                  {(row) => <PageRow page={row} />}
                </AdminInfiniteRows>
              </div>
              <AdminInfiniteListFooter
                noun={t('admin.list.noun.pages')}
                rowCount={rows.length}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
              />
            </>
          )}
        </AdminListPage.Body>
      </AdminListPage>
    </>
  )
}
