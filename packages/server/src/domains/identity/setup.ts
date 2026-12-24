import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession } from '@kobato/server/domains/identity/types'

import { DEFAULT_LOCALE, type AppLocale } from '@kobato/api/floor/i18n/locales'
import { hasAdmin, hashAdminPassword } from '@kobato/db/sqlite/operations/identity/user'
import { installInitialAdminWithSections } from '@kobato/db/sqlite/operations/identity/user-workflow'
import { analyzeDatabase } from '@kobato/db/sqlite/operations/system/maintenance'
import { establishLoginSession } from '@kobato/server/domains/identity/primitives'
import { invalidateSetupToken } from '@kobato/server/domains/identity/setup-token'
import { type AuthFlowResult, authFlowError } from '@kobato/server/domains/identity/shared'
import { refreshBlogSettings, buildInstallSectionRows } from '@kobato/server/domains/settings/service'
import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

export interface SignUpAdminSeed {
  title: string
  name: string
  email: string
  password: string
  locale?: AppLocale
}

export async function signUpInitialAdminWithSession(
  db: Database,
  {
    title,
    name,
    email,
    password,
    locale = DEFAULT_LOCALE,
    session,
    request,
    clientAddress,
  }: SignUpAdminSeed & {
    session: BlogSession
    request: Request
    clientAddress: string
  },
): Promise<AuthFlowResult> {
  if (await hasAdmin(db)) {
    return authFlowError('auth.setup.error.adminExists')
  }

  const seedRows = buildInstallSectionRows({ title, name, email, locale, hostname: new URL(request.url).hostname })
  if (!seedRows.ok) {
    const descriptor = seedRows.descriptor
    return { type: 'error', message: descriptor.fallbackMessage, descriptor }
  }

  const hashedPassword = await hashAdminPassword(password)
  const admin = installInitialAdminWithSections(db, {
    name,
    email,
    hashedPassword,
    link: getBlogSettingsBundleSync()?.siteIdentity?.website ?? '',
    sections: seedRows.rows.map((row) => ({ scope: row.scope, data: row.payload })),
  })
  if (!admin) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('auth.setup.error.createAdminFailed'))
  }

  const established = await establishLoginSession(db, session, admin, request, clientAddress)

  await refreshBlogSettings(db)
  await invalidateSetupToken(db)

  analyzeDatabase(db)

  return {
    type: 'redirect',
    to: '/admin',
    setCookie: established.setCookie,
  }
}
