import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { FragmentInstance, Key, ReactNode, Ref } from 'react'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@kobato/sdk/document/ui/empty'
import { TableBody, TableCell, TableFooter, TableRow } from '@kobato/sdk/document/ui/table'

import {
  AdminInfiniteListFooter,
  adminInfiniteListFooterVisible,
} from '@/ui/design/components/list/AdminInfiniteListFooter'
import { AdminInfiniteRows } from '@/ui/design/components/list/AdminInfiniteRows'

export interface AdminInfiniteListBodyList<Row> {
  rows: Row[]
  isLoading: boolean
  error: Error | null
  hasNextPage: boolean
  isFetchingNextPage: boolean
  sentinelRef: Ref<FragmentInstance>
  reset: () => void
}

interface AdminInfiniteListBodyEmpty {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  content?: ReactNode
}

export interface AdminInfiniteListBodyRows<Row> {
  rows: Row[]
  sentinelRef: Ref<FragmentInstance>
  children: ReactNode
}

interface AdminInfiniteListBodyBase<Row> {
  list: AdminInfiniteListBodyList<Row>
  noun: UiMessageId
  skeleton: ReactNode
  empty: AdminInfiniteListBodyEmpty
  error?: (error: Error, retry: () => void) => ReactNode
}

interface AdminInfiniteListBodyDivide<Row> extends AdminInfiniteListBodyBase<Row> {
  container?: 'divide'
  rowKey: (row: Row) => Key
  children: (row: Row, index: number) => ReactNode
}

interface AdminInfiniteListBodyTable<Row> extends AdminInfiniteListBodyBase<Row> {
  container: 'table'
  columns: number
  error?: never
  rowKey: (row: Row) => Key
  children: (row: Row, index: number) => ReactNode
}

interface AdminInfiniteListBodyWrappedRows<Row> extends AdminInfiniteListBodyBase<Row> {
  container: (rows: AdminInfiniteListBodyRows<Row>) => ReactNode
  rowKey: (row: Row) => Key
  children: (row: Row, index: number) => ReactNode
}

interface AdminInfiniteListBodyOwnRows<Row> extends AdminInfiniteListBodyBase<Row> {
  container: (rows: AdminInfiniteListBodyRows<Row>) => ReactNode
  rowKey?: never
  children?: never
}

type AdminInfiniteListBodyProps<Row> =
  | AdminInfiniteListBodyDivide<Row>
  | AdminInfiniteListBodyTable<Row>
  | AdminInfiniteListBodyWrappedRows<Row>
  | AdminInfiniteListBodyOwnRows<Row>

export function AdminInfiniteListBody<Row>(props: AdminInfiniteListBodyProps<Row>) {
  const { list, noun, skeleton, empty, error } = props
  const { t } = useI18n()

  if (list.isLoading) {
    return props.container === 'table' ? <TableBody>{skeleton}</TableBody> : skeleton
  }

  if (list.error !== null && error) {
    return error(list.error, list.reset)
  }

  if (list.error !== null && list.rows.length === 0) {
    const failedState = (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t('admin.list.loadFailedTitle', { noun: t(noun) })}</EmptyTitle>
          <EmptyDescription>{list.error.message}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button type="button" variant="outline" onClick={list.reset}>
            {t('common.action.retry')}
          </Button>
        </EmptyContent>
      </Empty>
    )
    if (props.container === 'table') {
      return (
        <TableBody>
          <TableRow>
            <TableCell colSpan={props.columns} className="p-0">
              {failedState}
            </TableCell>
          </TableRow>
        </TableBody>
      )
    }
    return failedState
  }

  if (list.rows.length === 0) {
    const emptyState = (
      <Empty>
        <EmptyHeader>
          {empty.icon ? <EmptyMedia variant="icon">{empty.icon}</EmptyMedia> : null}
          <EmptyTitle>{empty.title}</EmptyTitle>
          {empty.description ? <EmptyDescription>{empty.description}</EmptyDescription> : null}
        </EmptyHeader>
        {empty.content ? <EmptyContent>{empty.content}</EmptyContent> : null}
      </Empty>
    )
    if (props.container === 'table') {
      return (
        <TableBody>
          <TableRow>
            <TableCell colSpan={props.columns} className="p-0">
              {emptyState}
            </TableCell>
          </TableRow>
        </TableBody>
      )
    }
    return emptyState
  }

  if (typeof props.container === 'function') {
    const prerendered =
      props.rowKey !== undefined ? (
        <AdminInfiniteRows rows={list.rows} sentinelRef={list.sentinelRef} rowKey={props.rowKey}>
          {(row, index) => props.children(row, index)}
        </AdminInfiniteRows>
      ) : null
    return (
      <>
        {props.container({ rows: list.rows, sentinelRef: list.sentinelRef, children: prerendered })}
        <AdminInfiniteListFooter
          noun={t(noun)}
          hasNextPage={list.hasNextPage}
          isFetchingNextPage={list.isFetchingNextPage}
        />
      </>
    )
  }

  const rows = (
    <AdminInfiniteRows rows={list.rows} sentinelRef={list.sentinelRef} rowKey={props.rowKey}>
      {(row, index) => props.children(row, index)}
    </AdminInfiniteRows>
  )
  const footer = (
    <AdminInfiniteListFooter
      noun={t(noun)}
      hasNextPage={list.hasNextPage}
      isFetchingNextPage={list.isFetchingNextPage}
    />
  )

  if (props.container === 'table') {
    return (
      <>
        <TableBody>{rows}</TableBody>
        {adminInfiniteListFooterVisible(list) ? (
          <TableFooter className="border-0 bg-transparent font-normal">
            <tr>
              <TableCell colSpan={props.columns} className="p-0">
                {footer}
              </TableCell>
            </tr>
          </TableFooter>
        ) : null}
      </>
    )
  }

  return (
    <>
      <div className="divide-y">{rows}</div>
      {footer}
    </>
  )
}
