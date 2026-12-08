import '@/zod-config'
import '@/zod-message-ids'
import { bundleFromMatches, i18nFromMatches, routeMeta } from '@kobato/api/floor/catalog/seo/meta'
import { fallbackMessages } from '@kobato/api/floor/i18n/fallback-messages'
import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { setCsrfToken } from '@kobato/sdk/browser/client'
import { makeQueryClient } from '@kobato/sdk/browser/query-client'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { BrandLogo } from '@kobato/sdk/document/BrandLogo'
import { DocumentProviders } from '@kobato/sdk/document/DocumentProviders'
import { DocumentShell } from '@kobato/sdk/document/DocumentShell'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { configureLogger } from '@kobato/sdk/document/logger'
import { defaultTransition } from '@kobato/sdk/document/motion'
import { ThemeProvider } from '@kobato/sdk/document/ThemeProvider'
import { useChunkErrorRecovery, useReloadOnChunkError } from '@kobato/sdk/document/use-chunk-error-recovery'
import { useIosNoZoomOnFocus } from '@kobato/sdk/document/use-ios-no-zoom'
import { QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { type ReactNode, useLayoutEffect, useMemo, useState } from 'react'
import { Links, Meta, Outlet, Scripts, ScrollRestoration, redirect, useMatches, useRouteLoaderData } from 'react-router'

import { documentFactsFrom } from '@/document/document-facts'
import { loadRootBootstrap } from '@/lib/root-bootstrap'
import { Skeleton } from '@/ui/design/components/skeleton'
import '@/styles/admin.css'
import { AdminErrorFallback } from '@/ui/shell/AdminErrorFallback'

import type { Route } from './+types/root'

configureLogger(import.meta.env.PROD ? 'info' : 'debug')

export function meta({ loaderData, matches }: Route.MetaArgs) {
  return routeMeta(
    undefined,
    loaderData?.blogSettings ?? bundleFromMatches(matches),
    loaderData?.i18n ?? i18nFromMatches(matches),
  )
}

const SETUP_PATH = '/admin/setup'

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  setCsrfToken(boot.csrfToken)
  if (boot.installState === 'noAdmin' && new URL(request.url).pathname !== SETUP_PATH) {
    throw redirect(SETUP_PATH, { status: 303 })
  }
  return {
    admin: boot.admin,
    currentUser: boot.currentUser,
    blogSettings: boot.blogSettings,
    fonts: boot.fonts,
    theme: boot.theme,
    csrfToken: boot.csrfToken,
    installState: boot.installState,
    i18n: boot.i18n,
  }
}

type RootLoaderData = Route.ComponentProps['loaderData']

export function HydrateFallback() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background">
      <div className="h-16 opacity-80">
        <BrandLogo alt="" fit="height" />
      </div>
      <div className="flex w-56 flex-col gap-2">
        <div className="h-3 w-full">
          <Skeleton fill />
        </div>
        <div className="h-3 w-4/5">
          <Skeleton fill />
        </div>
        <div className="h-3 w-3/5">
          <Skeleton fill />
        </div>
      </div>
    </div>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const rootData = useRouteLoaderData<RootLoaderData>('root')
  const facts = useMemo(() => documentFactsFrom(rootData), [rootData])
  const wantsPostFonts = useMatches().some((m) => isRecord(m.handle) && m.handle.postFonts === true)

  return (
    <DocumentShell
      facts={facts}
      postFonts={wantsPostFonts}
      head={
        <>
          <Meta />
          <Links />
        </>
      }
      bodyEnd={
        <>
          <ScrollRestoration />
          <Scripts />
        </>
      }
    >
      {children}
    </DocumentShell>
  )
}

export type RouteHandle = {
  postFonts?: boolean
}

export default function App({ loaderData }: Route.ComponentProps) {
  useLayoutEffect(() => {
    setCsrfToken(loaderData.csrfToken)
  }, [loaderData.csrfToken])

  useIosNoZoomOnFocus()
  useChunkErrorRecovery()
  const [queryClient] = useState(() => makeQueryClient())

  return (
    <QueryClientProvider client={queryClient}>
      <DocumentProviders>
        <Outlet />
      </DocumentProviders>
    </QueryClientProvider>
  )
}

export function ErrorBoundary({ error, loaderData }: Route.ErrorBoundaryProps) {
  useReloadOnChunkError(error)

  const i18n = loaderData?.i18n ?? null
  const locale = i18n?.locale ?? DEFAULT_LOCALE

  return (
    <ThemeProvider initialResolved={loaderData?.theme ?? undefined}>
      <BlogSettingsProvider value={loaderData?.blogSettings ?? undefined}>
        <I18nProvider locale={locale} messages={i18n?.messages ?? fallbackMessages}>
          <MotionConfig reducedMotion="user" transition={defaultTransition}>
            <AdminErrorFallback />
          </MotionConfig>
        </I18nProvider>
      </BlogSettingsProvider>
    </ThemeProvider>
  )
}
