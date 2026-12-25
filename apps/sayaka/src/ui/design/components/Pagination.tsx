import type { ComponentProps } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { ChevronLeftIcon, ChevronRightIcon, MoreHorizontalIcon } from 'lucide-react'

function Pagination({ className, ...props }: ComponentProps<'nav'>) {
  const { t } = useI18n()
  return (
    <nav
      aria-label={t('common.pagination.label')}
      data-slot="pagination"
      className={cn('mx-auto flex w-full justify-center', className)}
      {...props}
    />
  )
}

function PaginationContent({ className, ...props }: ComponentProps<'ul'>) {
  return (
    <ul
      data-slot="pagination-content"
      className={cn('flex flex-row flex-wrap items-center justify-center gap-2', className)}
      {...props}
    />
  )
}

function PaginationItem({ ...props }: ComponentProps<'li'>) {
  return <li data-slot="pagination-item" {...props} />
}

export const chipBase =
  'inline-flex size-10 items-center justify-center rounded-full text-sm font-medium select-none transition-colors focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-40'

export const chipResting =
  'bg-foreground text-background hover:bg-primary hover:text-primary-foreground dark:bg-surface-dim dark:text-foreground dark:hover:bg-primary dark:hover:text-primary-foreground'

export const chipActive = 'bg-primary text-primary-foreground hover:bg-primary'

interface PaginationLinkProps extends ComponentProps<'button'> {
  isActive?: boolean
}

function PaginationLink({ className, isActive, ...props }: PaginationLinkProps) {
  return (
    <button
      type="button"
      data-slot="pagination-link"
      aria-current={isActive ? 'page' : undefined}
      data-active={isActive}
      className={cn(chipBase, isActive ? chipActive : chipResting, className)}
      {...props}
    />
  )
}

function PaginationPrevious({ className, ...props }: ComponentProps<typeof PaginationLink>) {
  const { t } = useI18n()
  return (
    <PaginationLink aria-label={t('common.pagination.previous')} className={className} {...props}>
      <ChevronLeftIcon className="size-4" />
    </PaginationLink>
  )
}

function PaginationNext({ className, ...props }: ComponentProps<typeof PaginationLink>) {
  const { t } = useI18n()
  return (
    <PaginationLink aria-label={t('common.pagination.next')} className={className} {...props}>
      <ChevronRightIcon className="size-4" />
    </PaginationLink>
  )
}

function PaginationEllipsis({ className, ...props }: ComponentProps<'span'>) {
  const { t } = useI18n()
  return (
    <span
      aria-hidden
      data-slot="pagination-ellipsis"
      className={cn(chipBase, chipResting, 'cursor-default', className)}
      {...props}
    >
      <MoreHorizontalIcon className="size-4" />
      <span className="sr-only">{t('common.pagination.more')}</span>
    </span>
  )
}

export {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
}
