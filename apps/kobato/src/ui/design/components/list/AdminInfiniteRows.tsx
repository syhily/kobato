import type { FragmentInstance, Key, ReactNode, Ref } from 'react'

import { Fragment } from 'react'

export function AdminInfiniteRows<Row>({
  rows,
  sentinelRef,
  rowKey,
  children,
}: {
  rows: Row[]
  sentinelRef: Ref<FragmentInstance>
  rowKey: (row: Row) => Key
  children: (row: Row, index: number) => ReactNode
}) {
  const lastIndex = rows.length - 1
  return rows.map((row, index) =>
    index === lastIndex ? (
      <Fragment key={rowKey(row)} ref={sentinelRef}>
        {children(row, index)}
      </Fragment>
    ) : (
      <Fragment key={rowKey(row)}>{children(row, index)}</Fragment>
    ),
  )
}
