const emptyPages: unknown[] = []

import { vi, type Mock } from 'vitest'

export interface TanstackQueryControl {
  query: {
    data: unknown
    isLoading: boolean
    isPending: boolean
    isFetching: boolean
    isError: boolean
    error: unknown
    refetch: Mock
  }
  mutation: {
    mutate: Mock
    mutateAsync: Mock
    isPending: boolean
    isError: boolean
    isSuccess: boolean
  }
  infinite: {
    data: unknown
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
  queryClient: {
    invalidateQueries: Mock
    setQueryData: Mock
    removeQueries: Mock
    resetQueries: Mock
    cancelQueries: Mock
  }
  [slot: string]: unknown
}

const control: TanstackQueryControl = {
  query: {
    data: null,
    isLoading: false,
    isPending: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  },
  mutation: {
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    isSuccess: false,
  },
  infinite: {
    data: { pages: emptyPages },
    isLoading: false,
    isPending: false,
    isFetching: false,
    isError: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    hasNextPage: false,
    error: null,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  },
  queryClient: {
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
    removeQueries: vi.fn(),
    resetQueries: vi.fn(),
    cancelQueries: vi.fn(),
  },
}

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-query')>('@tanstack/react-query')
  return {
    ...actual,
    useQuery: () => control.query,
    useQueries: ({ queries }: { queries: unknown[] }) => queries.map(() => control.query),
    useMutation: () => control.mutation,
    useInfiniteQuery: () => control.infinite,
    useQueryClient: () => control.queryClient,
  }
})

export function mockTanstackQuery(): TanstackQueryControl {
  return control
}
