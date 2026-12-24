import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { useQuery } from '@tanstack/react-query'
import { PlusIcon, SearchIcon } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router'

import { AdminInfiniteListBody } from '@/ui/design/components/list/AdminInfiniteListBody'
import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { ContentEntityRowsSkeleton } from '@/ui/design/components/list/ContentEntityRowsSkeleton'
import { useListPage } from '@/ui/design/lib/use-list-page'
import { buildPageFilterCodec } from '@/ui/pages/filter-fields'
import { PageRow } from '@/ui/pages/PageRow'

const PAGE_SIZE = 10

export function PagesView() {
  const { t } = useI18n()
  const { data: usersData } = useQuery(
    orpcQuery.admin.users.list.queryOptions({ input: { limit: 100, hasPages: true } }),
  )

  const codec = useMemo(() => buildPageFilterCodec(usersData?.users ?? [], t), [usersData, t])

  const { headerFilters, list } = useListPage({
    codec,
    source: {
      namespace: orpcQuery.admin.pages.list,
      pageSize: PAGE_SIZE,
      buildInput: (offset, query) => ({ ...query, offset, limit: PAGE_SIZE }),
      selectRows: (page) => page.pages,
      noun: 'admin.list.noun.pages',
    },
  })
  const { total } = list

  return (
    <>
      <AdminListPage>
        <AdminListPage.Header title={t('admin.pages.title')} meta={total} filters={headerFilters}>
          <Button type="button" size="sm" render={<Link to="/editor/page/new" />}>
            <PlusIcon data-icon />
            {t('admin.pages.new')}
          </Button>
        </AdminListPage.Header>

        <AdminListPage.Body>
          <AdminInfiniteListBody
            list={list}
            noun="admin.list.noun.pages"
            skeleton={<ContentEntityRowsSkeleton rows={5} />}
            empty={{ icon: <SearchIcon />, title: t('admin.pages.empty') }}
            rowKey={(row) => row.id}
          >
            {(row) => <PageRow page={row} />}
          </AdminInfiniteListBody>
        </AdminListPage.Body>
      </AdminListPage>
    </>
  )
}
