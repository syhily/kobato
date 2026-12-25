import type { Role } from '@kobato/api/floor/auth/roles'
import type { ReactNode } from 'react'

import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useQuery } from '@tanstack/react-query'
import { Navigate, useLocation, useMatches } from 'react-router'

import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'

export function requiredMinRoleOf(handles: readonly unknown[], fallback: Role): Role {
  let required: Role = fallback
  for (const handle of handles) {
    if (!isRecord(handle)) {
      continue
    }
    const candidate = handle.minRole
    if (candidate === 'visitor' || candidate === 'author' || candidate === 'admin') {
      required = hasAtLeast(required, candidate) ? required : candidate
    }
  }
  return required
}

export function RouteRoleBoundary({ fallbackMinRole, children }: { fallbackMinRole: Role; children: ReactNode }) {
  const matches = useMatches()
  const location = useLocation()
  const { t } = useI18n()
  const { data: boot, isPending } = useQuery(rootBootstrapQueryOptions)

  if (isPending || boot === undefined) {
    return null
  }

  const required = requiredMinRoleOf(
    matches.map((match) => match.handle),
    fallbackMinRole,
  )
  const role = boot?.currentUser?.role ?? null

  if (!hasAtLeast(role, 'visitor')) {
    const target = `${location.pathname}${location.search}`
    return <Navigate to={`/admin/signin?redirect_to=${encodeURIComponent(target)}`} replace />
  }
  if (!hasAtLeast(role, required)) {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 text-foreground">
        <div className="flex max-w-md flex-col gap-2 text-center">
          <h1 className="text-lg font-semibold text-destructive">{t('admin.shell.error.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('error.api.forbidden')}</p>
        </div>
      </div>
    )
  }
  return <>{children}</>
}
