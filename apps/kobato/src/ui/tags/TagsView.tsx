import type { AdminTagDto } from '@kobato/api/contracts/admin/tags'

import { orpc } from '@kobato/sdk/browser/client'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useDebouncedSearch } from '@kobato/sdk/document/use-debounced-search'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { PlusIcon, SearchIcon } from 'lucide-react'
import { useCallback, useState } from 'react'

import { Button } from '@/ui/design/components/button'
import { type ConfirmState, ConfirmDialog } from '@/ui/design/components/ConfirmDialog'
import { Input } from '@/ui/design/components/input'
import { AdminInfiniteListBody } from '@/ui/design/components/list/AdminInfiniteListBody'
import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { Table, TableHead, TableHeader, TableRow } from '@/ui/design/components/table'
import { useAdminInfiniteList } from '@/ui/design/lib/use-admin-infinite-list'
import { EditTagDialog } from '@/ui/tags/EditTagDialog'
import { TagRow, TagsSkeleton } from '@/ui/tags/TagRows'

const PAGE_SIZE = 30

type EditTarget = AdminTagDto | null | undefined

export function TagsView() {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const queryClient = useQueryClient()
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [editTarget, setEditTarget] = useState<EditTarget>(undefined)

  const list = useAdminInfiniteList({
    namespace: orpcQuery.admin.tags.list,
    pageSize: PAGE_SIZE,
    buildInput: (offset) => ({
      q: q || undefined,
      offset,
      limit: PAGE_SIZE,
    }),
    selectRows: (page) => page.tags,
    noun: 'admin.list.noun.tags',
  })
  const { total } = list

  const deleteApi = useMutation({
    mutationFn: (id: string) => orpc.admin.tags.delete({ id }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orpcQuery.admin.tags.list.key() })
      setEditTarget(undefined)
    },
    onError: (error) => {
      setConfirm({
        title: t('admin.tags.deleteBlockedTitle'),
        description: error.message,
        actionLabel: t('admin.categories.acknowledge'),
        destructive: false,
        onConfirm: () => undefined,
      })
    },
  })

  const [qInput, setQInput] = useDebouncedSearch({
    delayMs: 300,
    onChange: setQ,
  })

  const isDialogOpen = editTarget !== undefined

  const handleDelete = useCallback(
    (row: AdminTagDto) => {
      setConfirm({
        title: t('admin.tags.deleteTitle', { name: row.name }),
        description: t('admin.tags.deleteBody'),
        actionLabel: t('common.action.delete'),
        destructive: true,
        onConfirm: () => {
          deleteApi.mutate(row.id)
        },
      })
    },
    [deleteApi, t],
  )

  return (
    <>
      <AdminListPage>
        <AdminListPage.Header title={t('admin.tags.title')} meta={total}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <SearchIcon className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                size="sm"
                iconStart="default"
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
                placeholder={t('admin.tags.searchPlaceholder')}
                aria-label={t('admin.tags.searchAria')}
              />
            </div>
            <Button type="button" size="sm" onClick={() => setEditTarget(null)} disabled={isDialogOpen}>
              <PlusIcon data-icon />
              {t('admin.tags.new')}
            </Button>
          </div>
        </AdminListPage.Header>

        <AdminListPage.Body>
          <Table>
            <colgroup>
              <col className="w-tags-name-col" />
              <col />
              <col className="w-24" />
              <col className="w-15" />
            </colgroup>
            <TableHeader>
              <TableRow>
                <TableHead>{t('admin.tags.table.name')}</TableHead>
                <TableHead>{t('admin.tags.table.slug')}</TableHead>
                <TableHead>{t('admin.tags.table.posts')}</TableHead>
                <TableHead align="right" />
              </TableRow>
            </TableHeader>
            <AdminInfiniteListBody
              list={list}
              noun="admin.list.noun.tags"
              skeleton={<TagsSkeleton />}
              empty={{ icon: <SearchIcon />, title: t('admin.tags.empty') }}
              rowKey={(row) => row.id}
              container="table"
              columns={4}
            >
              {(row) => (
                <TagRow
                  tag={row}
                  disabled={isDialogOpen}
                  onEdit={() => setEditTarget(row)}
                  onDelete={() => handleDelete(row)}
                />
              )}
            </AdminInfiniteListBody>
          </Table>
        </AdminListPage.Body>
      </AdminListPage>

      <EditTagDialog
        tag={editTarget}
        onClose={() => setEditTarget(undefined)}
        onSaved={() => setEditTarget(undefined)}
      />

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  )
}
