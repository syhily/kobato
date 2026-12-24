import type { Database } from '@kobato/db/sqlite/database'

import { DEFAULT_LOCALE, type AppLocale } from '@kobato/api/floor/i18n/locales'
import { hasAdmin, hashAdminPassword } from '@kobato/db/sqlite/operations/identity/user'
import { installInitialAdminWithSections } from '@kobato/db/sqlite/operations/identity/user-workflow'
import { analyzeDatabase } from '@kobato/db/sqlite/operations/system/maintenance'

import type { BlogSession } from '../session-storage'
import type { AuthFlowResult } from './shared'

import { getBlogSettingsBundleSync } from '../../../floor/settings/snapshot'
import { DomainError, descriptorFor } from '../../../infra/http/errors'
import { refreshBlogSettings } from '../../settings/services/hydrate'
import { buildInstallSectionRows } from '../../settings/services/install-flow'
import { establishLoginSession } from '../primitives'
import { invalidateSetupToken } from '../setup-token'
import { authFlowError } from './shared'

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
