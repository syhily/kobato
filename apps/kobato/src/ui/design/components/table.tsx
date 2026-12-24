import type { ComponentProps } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { cva, type VariantProps } from '@kobato/sdk/document/cva'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

function Table({ className, ...props }: ComponentProps<'table'>) {
  const { t } = useI18n()
  /* oxlint-disable jsx-a11y/no-noninteractive-tabindex */
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
      role="region"
      tabIndex={0}
      aria-label={t('common.table.label')}
    >
      <table data-slot="table" className={cn('w-full caption-bottom text-sm', className)} {...props} />
    </div>
  )
  /* oxlint-enable jsx-a11y/no-noninteractive-tabindex */
}

function TableHeader({ className, ...props }: ComponentProps<'thead'>) {
  return <thead data-slot="table-header" className={cn('[&_tr]:border-b', className)} {...props} />
}

function TableBody({ className, ...props }: ComponentProps<'tbody'>) {
  return <tbody data-slot="table-body" className={cn('[&_tr:last-child]:border-0', className)} {...props} />
}

const tableFooterVariants = cva('', {
  variants: {
    variant: {
      default: 'border-t bg-muted/50 font-medium [&>tr]:last:border-b-0',
      plain: '',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
})

export interface TableFooterProps extends ComponentProps<'tfoot'>, VariantProps<typeof tableFooterVariants> {}

function TableFooter({ className, variant, ...props }: TableFooterProps) {
  return <tfoot data-slot="table-footer" className={cn(tableFooterVariants({ variant, className }))} {...props} />
}

const tableRowVariants = cva('border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted', {
  variants: {
    interactive: {
      true: 'cursor-pointer',
    },
  },
})

export interface TableRowProps extends ComponentProps<'tr'>, VariantProps<typeof tableRowVariants> {}

function TableRow({ className, interactive, ...props }: TableRowProps) {
  return <tr data-slot="table-row" className={cn(tableRowVariants({ interactive }), className)} {...props} />
}

const tableHeadVariants = cva(
  'h-10 px-2 align-middle font-medium whitespace-nowrap text-foreground has-[[role=checkbox]]:pr-0 [&>[role=checkbox]]:translate-y-0.5',
  {
    variants: {
      variant: {
        default: '',
        column: 'px-4 py-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase',
      },
      align: {
        left: 'text-left',
        right: 'text-right',
      },
    },
    defaultVariants: {
      variant: 'default',
      align: 'left',
    },
  },
)

export interface TableHeadProps extends Omit<ComponentProps<'th'>, 'align'>, VariantProps<typeof tableHeadVariants> {}

function TableHead({ className, variant, align, ...props }: TableHeadProps) {
  return <th data-slot="table-head" className={cn(tableHeadVariants({ variant, align }), className)} {...props} />
}

const tableCellVariants = cva(
  'align-middle whitespace-nowrap has-[[role=checkbox]]:pr-0 [&>[role=checkbox]]:translate-y-0.5',
  {
    variants: {
      padding: {
        default: 'p-2',
        none: 'p-0',
        md: 'p-4',
        roomy: 'py-4',
        tall: 'py-5',
        tallEnd: 'py-5 pr-4',
      },
      align: {
        left: 'text-left',
        right: 'text-right',
      },
    },
    defaultVariants: {
      padding: 'default',
    },
  },
)

export interface TableCellProps extends Omit<ComponentProps<'td'>, 'align'>, VariantProps<typeof tableCellVariants> {}

function TableCell({ className, padding, align, ...props }: TableCellProps) {
  return <td data-slot="table-cell" className={cn(tableCellVariants({ padding, align }), className)} {...props} />
}

function TableCaption({ className, ...props }: ComponentProps<'caption'>) {
  return (
    <caption data-slot="table-caption" className={cn('mt-4 text-sm text-muted-foreground', className)} {...props} />
  )
}

export { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow }
