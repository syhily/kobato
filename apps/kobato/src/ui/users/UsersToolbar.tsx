import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { isMemberOf } from '@kobato/api/floor/utils/type-guards'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@kobato/sdk/document/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kobato/sdk/document/ui/select'
import { Separator } from '@kobato/sdk/document/ui/separator'
import { FilterIcon, XIcon } from 'lucide-react'
import { useState } from 'react'

import type { RoleFilter, SortOrder } from '@/ui/users/use-users-filters'

import { LabelledCheckbox } from '@/ui/design/components/form/LabelledCheckbox'

const ROLE_OPTIONS: { value: RoleFilter; labelId: UiMessageId }[] = [
  { value: 'all', labelId: 'admin.users.role.all' },
  { value: 'admin', labelId: 'common.role.admin' },
  { value: 'author', labelId: 'common.role.author' },
  { value: 'visitor', labelId: 'common.role.visitor' },
  { value: 'normal', labelId: 'admin.users.role.normal' },
]

const SORT_VALUES = ['recent', 'commentCount'] as const satisfies readonly SortOrder[]
function isSortOrder(value: unknown): value is SortOrder {
  return isMemberOf(SORT_VALUES, value)
}

const SORT_OPTIONS: { value: SortOrder; labelId: UiMessageId }[] = [
  { value: 'recent', labelId: 'admin.users.sort.recent' },
  { value: 'commentCount', labelId: 'admin.users.sort.commentCount' },
]

interface UsersToolbarProps {
  roleFilter: RoleFilter
  sortBy: SortOrder
  includeDeleted: boolean
  onRoleChange: (value: RoleFilter) => void
  onSortByChange: (value: SortOrder) => void
  onIncludeDeletedChange: (value: boolean) => void
}

export function UsersToolbar({
  roleFilter,
  sortBy,
  includeDeleted,
  onRoleChange,
  onSortByChange,
  onIncludeDeletedChange,
}: UsersToolbarProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const hasFilters = roleFilter !== 'all' || includeDeleted

  return (
    <div className="flex items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button type="button" variant={hasFilters ? 'secondary' : 'outline'} size="sm">
              <FilterIcon /> {t('admin.users.toolbar.filter')}
            </Button>
          }
        />
        <PopoverContent align="end" className="w-64">
          <div className="flex flex-col gap-4">
            <div>
              <div className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {t('admin.users.toolbar.role')}
              </div>
              <div className="flex flex-wrap gap-1">
                {ROLE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={cn(
                      'rounded-xl px-2.5 py-1 text-sm transition-colors',
                      roleFilter === option.value
                        ? 'bg-secondary font-medium text-secondary-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                    onClick={() => onRoleChange(option.value)}
                  >
                    {t(option.labelId)}
                  </button>
                ))}
              </div>
            </div>

            <Separator />

            <div>
              <div className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {t('admin.users.toolbar.sort')}
              </div>
              <Select
                items={SORT_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelId) }))}
                value={sortBy}
                onValueChange={(value) => onSortByChange(isSortOrder(value) ? value : 'recent')}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {t(item.labelId)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Separator />

            <LabelledCheckbox
              id="users-include-deleted"
              label={t('admin.users.includeDeleted')}
              checked={includeDeleted}
              onCheckedChange={onIncludeDeletedChange}
            />

            {hasFilters && (
              <>
                <Separator />
                <Button
                  className="w-full"
                  type="button"
                  variant="quiet"
                  size="sm"
                  onClick={() => {
                    onRoleChange('all')
                    onIncludeDeletedChange(false)
                  }}
                >
                  <XIcon /> {t('admin.users.clearFilters')}
                </Button>
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
