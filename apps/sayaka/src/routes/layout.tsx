import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { useReloadOnChunkError } from '@kobato/sdk/document/use-chunk-error-recovery'
import { Outlet, useLocation, useMatches, useRouteLoaderData } from 'react-router'

import type { RouteHandle } from '@/root'

import { useDeviceEnvBeacon } from '@/document/use-device-env-beacon'
import { documentHeaders } from '@/server/headers'
import { BaseLayout } from '@/ui/chrome/BaseLayout'
import { ErrorView } from '@/ui/chrome/ErrorView'

import type { Route } from './+types/layout'

import '@/styles/public.css'

interface RootChromeData {
  currentUser?: { id: string; name: string; role: 'admin' | 'author' | 'visitor' } | null
}

function isRouteHandle(value: unknown): value is RouteHandle {
  return isRecord(value) && typeof value.footer === 'boolean'
}

export function isRootChromeData(value: unknown): value is RootChromeData {
  if (!isRecord(value)) {
    return false
  }
  const user = value.currentUser
  return (
    user === undefined ||
    user === null ||
    (isRecord(user) &&
      typeof user.id === 'string' &&
      typeof user.name === 'string' &&
      (user.role === 'admin' || user.role === 'author' || user.role === 'visitor'))
  )
}

function useResolvedChromeProps(): {
  currentUser: NonNullable<RootChromeData['currentUser']> | null
  footer: boolean
} {
  const matches = useMatches()
  const rawRootData: unknown = useRouteLoaderData('root')
  const rootData = isRootChromeData(rawRootData) ? rawRootData : undefined
  const currentUser = rootData?.currentUser ?? null

  const footer = matches.reduce<boolean>((acc, match) => {
    const handle = isRouteHandle(match.handle) ? match.handle : undefined
    if (handle?.footer === false) {
      return false
    }
    return acc
  }, true)

  return { currentUser, footer }
}

export default function PublicLayoutRoute() {
  const { currentUser, footer } = useResolvedChromeProps()
  const { pathname, search } = useLocation()
  useDeviceEnvBeacon()

  return (
    <BaseLayout currentUser={currentUser} footer={footer} pathname={pathname} search={search}>
      <Outlet />
    </BaseLayout>
  )
}

export const headers = documentHeaders

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  useReloadOnChunkError(error)

  const { currentUser, footer } = useResolvedChromeProps()
  const { pathname, search } = useLocation()

  return (
    <BaseLayout currentUser={currentUser} footer={footer} pathname={pathname} search={search}>
      <ErrorView error={error} isDev={import.meta.env.DEV} />
    </BaseLayout>
  )
}
