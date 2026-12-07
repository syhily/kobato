import { formatNumber } from '@kobato/api/floor/settings/format'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useDebouncedSearch } from '@kobato/sdk/document/use-debounced-search'
import { useQueryClient } from '@tanstack/react-query'
import { MailIcon, SearchIcon } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/ui/design/components/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/ui/design/components/input-group'
import { AdminInfiniteListFooter } from '@/ui/design/components/list/AdminInfiniteListFooter'
import { useAdminInfiniteList } from '@/ui/design/lib/use-admin-infinite-list'
import { InviteAuthorDialog } from '@/ui/users/InviteAuthorDialog'
import { type UsersFilters, useUsersFilters } from '@/ui/users/use-users-filters'
import { invalidateUsersCache } from '@/ui/users/users-cache'
import { UsersTable } from '@/ui/users/UsersTable'
import { UsersToolbar } from '@/ui/users/UsersToolbar'

function buildQueryInput(filters: UsersFilters, offset: number) {
  return {
    offset,
    limit: filters.pageSize,
    q: filters.q || undefined,
    role: filters.role !== 'all' ? filters.role : undefined,
    includeDeleted: filters.includeDeleted ? true : undefined,
    sortBy: filters.sortBy !== 'recent' ? filters.sortBy : undefined,
  }
}

export function UsersView() {
  const { locale, t } = useI18n()
  const config = useSiteIdentity()
  const { filters, setQ, setRole, setSortBy, setIncludeDeleted } = useUsersFilters()

  const queryClient = useQueryClient()

  const { rows, total, isLoading, hasNextPage, isFetchingNextPage, sentinelRef } = useAdminInfiniteList({
    namespace: orpcQuery.admin.users.list,
    pageSize: filters.pageSize,
    buildInput: (offset) => buildQueryInput(filters, offset),
    selectRows: (page) => page.users,
    noun: 'admin.list.noun.users',
  })

  const [qInput, setQInput] = useDebouncedSearch({
    delayMs: 300,
    onChange: setQ,
  })

  const [inviteOpen, setInviteOpen] = useState(false)

  return (
    <>
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-baseline gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{t('admin.users.title')}</h1>
            {!isLoading && (
              <span className="text-sm font-normal text-muted-foreground">{formatNumber(total, { locale })}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="w-full sm:w-56">
              <InputGroup>
                <InputGroupAddon>
                  <SearchIcon className="size-4" />
                </InputGroupAddon>
                <InputGroupInput
                  type="search"
                  size="sm"
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  placeholder={t('admin.users.searchPlaceholder')}
                />
              </InputGroup>
            </div>
            <UsersToolbar
              roleFilter={filters.role}
              sortBy={filters.sortBy}
              includeDeleted={filters.includeDeleted}
              onRoleChange={setRole}
              onSortByChange={setSortBy}
              onIncludeDeletedChange={setIncludeDeleted}
            />
            <Button type="button" variant="default" size="sm" onClick={() => setInviteOpen(true)}>
              <MailIcon data-icon /> {t('admin.users.invite')}
            </Button>
          </div>
        </header>

        <UsersTable rows={rows} config={config} isLoading={isLoading} sentinelRef={sentinelRef} />

        <AdminInfiniteListFooter
          noun={t('admin.list.noun.users')}
          rowCount={rows.length}
          hasNextPage={hasNextPage}
          isFetchingNextPage={isFetchingNextPage}
        />
      </div>

      <InviteAuthorDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onInvited={() => {
          invalidateUsersCache(queryClient)
        }}
      />
    </>
  )
}
