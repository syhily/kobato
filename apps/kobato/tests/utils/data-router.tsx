import type { ReactElement, ReactNode } from 'react'
import type { RouteObject } from 'react-router'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderOptions } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { createMemoryRouter, RouterProvider, UNSAFE_FrameworkContext } from 'react-router'

const FRAMEWORK_CONTEXT_VALUE = testFixture<
  NonNullable<React.ComponentProps<typeof UNSAFE_FrameworkContext.Provider>['value']>
>({
  isSpaMode: false,
  ssr: false,
  routeDiscovery: { mode: 'explicit' },
  renderMeta: {},
  manifest: {
    mode: 'development',
    routes: {},
    version: '0',
    url: '/manifest.js',
    entry: { module: '/entry.js', imports: [] },
  },
  routeModules: {},
})

export function withFrameworkContext(node: ReactNode): ReactElement {
  return <UNSAFE_FrameworkContext.Provider value={FRAMEWORK_CONTEXT_VALUE}>{node}</UNSAFE_FrameworkContext.Provider>
}

export function renderInDataRouter(
  element: ReactElement,
  options: { initialPath?: string; loaderData?: Record<string, unknown>; wrapper?: RenderOptions['wrapper'] } = {},
) {
  const routes: RouteObject[] = [{ path: '*', element: withFrameworkContext(element) }]
  const router = createMemoryRouter(routes, {
    initialEntries: [options.initialPath ?? '/'],
    ...(options.loaderData === undefined ? {} : { hydrationData: { loaderData: options.loaderData } }),
  })
  const result = render(<RouterProvider router={router} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
          })
        }
      >
        {wrapWithI18n(children)}
      </QueryClientProvider>
    ),
  })
  return { router, ...result }
}

export function renderHookInDataRouter<T>(hookFn: () => T, options: { initialPath?: string } = {}) {
  let latest: T | undefined
  function Harness() {
    latest = hookFn()
    return null
  }
  const router = createMemoryRouter([{ path: '*', element: <Harness /> }], {
    initialEntries: [options.initialPath ?? '/'],
  })
  const rendered = render(<RouterProvider router={router} />)
  return {
    router,
    unmount: rendered.unmount,
    get result(): { current: T } {
      if (latest === undefined) {
        throw new Error('Hook did not render a value')
      }
      return { current: latest }
    },
  }
}
