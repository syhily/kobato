import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'
import type { Role } from '@kobato/api/floor/auth/roles'

import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { uiMessagesZhCN } from '@kobato/api/floor/i18n/messages/ui/zh-CN'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { ORPCError } from '@orpc/server'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { beforeEach, describe, expect, it } from 'vitest'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap, rootBootstrapQueryOptions } from '@/lib/root-bootstrap'

function makeBoot(
  role: Role | null,
  i18n: ContentBootstrapOutput['i18n'] = { locale: 'en-US', revision: 'r1', messages: uiMessagesEnUS },
): ContentBootstrapOutput {
  return {
    admin: role === 'admin',
    currentUser: role === null ? null : { id: 'u1', name: 'U', email: 'u1@example.com', role },
    blogSettings: null,
    fonts: null,
    theme: null,
    csrfToken: 'csrf-token',
    rum: null,
    installState: 'installed',
    i18n,
  }
}

function catchThrown(run: () => unknown): unknown {
  try {
    run()
  } catch (error) {
    return error
  }
  throw new Error('expected the guard to throw')
}

function makeDeferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void
  const promise = new Promise<void>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('loadRootBootstrap', () => {
  beforeEach(async () => {
    await queryClient.cancelQueries()
    queryClient.removeQueries()
  })

  it('issues one call shared by the root and children when the root starts first', async () => {
    const stub = installStubKobato({ 'public.content.bootstrap': () => makeBoot('admin') })
    const root = loadRootBootstrap()
    const childA = loadRootBootstrap()
    const childB = loadRootBootstrap()
    await Promise.all([root, childA, childB])
    expect(stub.callsFor('public.content.bootstrap')).toEqual([{ scope: 'workspace' }])
  })

  it('issues one call shared by root and children when a child starts first', async () => {
    const deferred = makeDeferred()
    const stub = installStubKobato({ 'public.content.bootstrap': () => deferred.promise.then(() => makeBoot('admin')) })
    const child = loadRootBootstrap()
    const root = loadRootBootstrap()
    deferred.resolve()
    await Promise.all([root, child])
    expect(stub.callsFor('public.content.bootstrap')).toEqual([{ scope: 'workspace' }])
  })

  it('issues a fresh call once the previous bootstrap settled and writes the result into the query cache', async () => {
    const stub = installStubKobato({ 'public.content.bootstrap': () => makeBoot('visitor') })
    const first = await loadRootBootstrap()
    expect(first.currentUser?.role).toBe('visitor')
    const second = loadRootBootstrap()
    expect(second).not.toBe(first)
    await second
    expect(stub.callsFor('public.content.bootstrap')).toHaveLength(2)
  })

  it('serves the query cache from ensureQueryData within the staleTime window', async () => {
    const stub = installStubKobato({ 'public.content.bootstrap': () => makeBoot('admin') })
    await queryClient.query({ ...rootBootstrapQueryOptions, staleTime: 30_000 })
    await queryClient.query({ ...rootBootstrapQueryOptions, staleTime: 30_000 })
    expect(stub.callsFor('public.content.bootstrap')).toHaveLength(1)
  })

  it('shares the rejection across root and children, then issues fresh afterwards', async () => {
    let failures = 0
    const descriptor: ErrorMessageDescriptor = {
      messageKey: 'error.api.serviceUnavailable',
      fallbackMessage: 'bootstrap unavailable',
    }
    const stub = installStubKobato({
      'public.content.bootstrap': () => {
        if (failures === 0) {
          failures += 1
          throw new ORPCError('SERVICE_UNAVAILABLE', { message: 'bootstrap unavailable', data: { descriptor } })
        }
        return makeBoot('admin')
      },
    })
    const root = loadRootBootstrap()
    const child = loadRootBootstrap()
    const settled = await Promise.allSettled([root, child])
    expect(settled.map((s) => s.status)).toEqual(['rejected', 'rejected'])
    expect(stub.callsFor('public.content.bootstrap')).toHaveLength(1)

    const fresh = await loadRootBootstrap()
    expect(fresh.currentUser?.role).toBe('admin')
    expect(stub.callsFor('public.content.bootstrap')).toHaveLength(2)
  })
})

describe('requireRoleFromBootstrap', () => {
  const pathname = '/admin/security/users/3'

  it('redirects an anonymous viewer to signin with the encoded pathname', () => {
    const thrown = catchThrown(() => requireRoleFromBootstrap(makeBoot(null), 'visitor', { pathname }))
    expect(thrown).toBeInstanceOf(Response)
    const response = testFixture<Response>(thrown)
    expect(response.headers.get('Location')).toBe(`/admin/signin?redirect_to=${encodeURIComponent(pathname)}`)
  })

  it('renders the 403 outcome for a viewer below the minimum role, from the bootstrap catalog', () => {
    const thrown = catchThrown(() => requireRoleFromBootstrap(makeBoot('visitor'), 'author', { pathname }))
    const error = testFixture<{ type?: string; data?: unknown; init?: ResponseInit }>(thrown)
    expect(error.type).toBe('DataWithResponseInit')
    expect(error.data).toBe(uiMessagesEnUS['error.api.forbidden'])
    expect(error.init).toMatchObject({ status: 403 })
  })

  it('localizes the 403 outcome with the bootstrap catalog locale', () => {
    const zh = catchThrown(() =>
      requireRoleFromBootstrap(
        makeBoot('visitor', { locale: 'zh-CN', revision: 'r1', messages: uiMessagesZhCN }),
        'author',
        { pathname },
      ),
    )
    expect(testFixture<{ data?: unknown }>(zh).data).toBe(uiMessagesZhCN['error.api.forbidden'])
    const en = catchThrown(() => requireRoleFromBootstrap(makeBoot('visitor'), 'author', { pathname }))
    expect(testFixture<{ data?: unknown }>(en).data).toBe(uiMessagesEnUS['error.api.forbidden'])
    expect(uiMessagesEnUS['error.api.forbidden']).not.toBe(uiMessagesZhCN['error.api.forbidden'])
  })

  it('renders the 403 outcome for an author below admin', () => {
    const thrown = catchThrown(() => requireRoleFromBootstrap(makeBoot('author'), 'admin', { pathname }))
    const error = testFixture<{ init?: ResponseInit }>(thrown)
    expect(error.init).toMatchObject({ status: 403 })
  })

  it('lets a viewer at or above the minimum role through', () => {
    expect(() => requireRoleFromBootstrap(makeBoot('visitor'), 'visitor', { pathname })).not.toThrow()
    expect(() => requireRoleFromBootstrap(makeBoot('author'), 'author', { pathname })).not.toThrow()
    expect(() => requireRoleFromBootstrap(makeBoot('admin'), 'admin', { pathname })).not.toThrow()
    expect(() => requireRoleFromBootstrap(makeBoot('admin'), 'visitor', { pathname })).not.toThrow()
  })
})
