import { QueryClientProvider } from '@tanstack/react-query'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'
import { type ComponentType, type ReactNode, type ReactElement, useRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'

export interface RenderHookOptions<THookResult> {
  initialPath?: string
  actions?: Array<(result: THookResult) => void>
  wrapper?: ComponentType<{ children: ReactNode }>
}

export function renderHook<THookResult>(
  hookFn: () => THookResult,
  options: RenderHookOptions<THookResult> = {},
): THookResult {
  const resultRef: { current: THookResult | null } = { current: null }
  const { initialPath = '/', actions = [], wrapper: Wrapper } = options

  function Harness() {
    const result = hookFn()
    resultRef.current = result
    const applied = useRef(0)
    while (applied.current < actions.length) {
      actions[applied.current](result)
      applied.current++
    }
    return null
  }

  let element: ReactElement = wrapWithI18n(<Harness />)
  if (Wrapper) {
    element = <Wrapper>{element}</Wrapper>
  }
  element = <QueryClientProvider client={testQueryClient}>{element}</QueryClientProvider>

  const routes: RouteObject[] = [{ path: '*', element }]
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] })
  renderToStaticMarkup(<RouterProvider router={router} />)
  return resultRef.current!
}
