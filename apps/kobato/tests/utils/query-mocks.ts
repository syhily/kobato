import type { Mock } from 'vitest'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { mockTanstackQuery } from '@kobato/test/mock-react-query'

export interface QueryMockSlot<TData = unknown> {
  data: TData
  isLoading: boolean
  isPending: boolean
  isFetching: boolean
  isError: boolean
  error: unknown
  refetch: Mock
}

export interface MutationMockSlot {
  mutate: Mock
  mutateAsync: Mock
  isPending: boolean
  isError: boolean
  isSuccess: boolean
  error: unknown
}

export interface InfiniteMockSlot<TPage> {
  data: { pages: TPage[] } | undefined
  isLoading: boolean
  isPending: boolean
  isFetching: boolean
  isError: boolean
  isFetchingNextPage: boolean
  isFetchNextPageError: boolean
  hasNextPage: boolean
  error: unknown
  fetchNextPage: Mock
  refetch: Mock
}

export interface QueryClientMockSlot {
  invalidateQueries: Mock
  setQueryData: Mock
  removeQueries: Mock
  resetQueries?: Mock
  cancelQueries: Mock
}

export interface TypedQueryMocks<TPage = unknown> {
  query: QueryMockSlot
  mutation: MutationMockSlot
  infinite: InfiniteMockSlot<TPage>
  queryClient: QueryClientMockSlot
  [slot: string]: unknown
}

export function typedQueryMocks<TPage = unknown>(): TypedQueryMocks<TPage> {
  return testFixture<TypedQueryMocks<TPage>>(mockTanstackQuery())
}
