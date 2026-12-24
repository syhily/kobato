import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'
import type { Role } from '@kobato/api/floor/auth/roles'

import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { data, redirect } from 'react-router'

import { formatUiMessage } from '@/lib/format-message'
import { queryClient } from '@/lib/query-client'

const SIGNIN_PATH = '/admin/signin'

export const rootBootstrapQueryOptions = orpcQuery.public.content.bootstrap.queryOptions({
  input: { scope: 'workspace' },
  staleTime: 30_000,
})

export function loadRootBootstrap(): Promise<ContentBootstrapOutput> {
  return queryClient.query({ ...rootBootstrapQueryOptions, staleTime: 0 })
}

export function requireRoleFromBootstrap(
  boot: ContentBootstrapOutput,
  min: Role,
  location: { pathname: string },
): void {
  const role = boot.currentUser?.role ?? null
  if (!hasAtLeast(role, 'visitor')) {
    throw redirect(`${SIGNIN_PATH}?redirect_to=${encodeURIComponent(location.pathname)}`)
  }
  if (!hasAtLeast(role, min)) {
    throw data(formatUiMessage(boot.i18n.locale, boot.i18n.messages, 'error.api.forbidden'), { status: 403 })
  }
}
