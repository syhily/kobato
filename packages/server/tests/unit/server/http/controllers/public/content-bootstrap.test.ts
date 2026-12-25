import type { HandlerContext } from '@kobato/server/http/request-context'

import { isPublicMessageKey } from '@kobato/api/floor/i18n/catalog-scope'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { publicContentRouter } from '@kobato/server/http/controllers/public/content.controller'
import { isAllowedKobatoRpcMethod, domainErrorBoundaryInterceptor } from '@kobato/server/http/orpc-base'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { RPCHandler } from '@orpc/server/fetch'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

const handler = new RPCHandler<HandlerContext>(
  { public: { content: { bootstrap: publicContentRouter.bootstrap } } },
  {
    allowMethods: isAllowedKobatoRpcMethod,
    clientInterceptors: [domainErrorBoundaryInterceptor],
  },
)

async function bootstrap(
  ctx: HandlerContext,
  input: Record<string, unknown>,
): Promise<{ messages: Record<string, string>; locale: string }> {
  const result = await handler.handle(
    new Request(
      `http://localhost/rpc/public/content/bootstrap?data=${encodeURIComponent(JSON.stringify({ json: input }))}`,
      { method: 'GET' },
    ),
    { prefix: '/rpc', context: ctx },
  )
  if (!result.matched) {
    throw new Error('no route matched for /rpc/public/content/bootstrap')
  }
  expect(result.response.status).toBe(200)
  const payload = testFixture<{
    json: { i18n: { messages: Record<string, string>; locale: string } }
  }>(await result.response.json())
  return payload.json.i18n
}

beforeEach(async () => {
  await clearAllTables(db)
  await db
    .insert(userTable)
    .values({ name: 'Admin', email: 'admin-bootstrap@test.local', role: 'admin', password: 'hashed' })
})

describe('contentBootstrap catalog scope', () => {
  it('serves the workspace catalog when the document asks for it (workspace keys + inkling labels)', async () => {
    const i18n = await bootstrap(makeAuthedCtx({ role: 'admin', db, csrfToken: 'c'.repeat(64) }), {
      scope: 'workspace',
    })
    expect(i18n.messages['admin.shell.nav.allPosts']).toBeTruthy()
    expect(i18n.messages['backup.error.notFound']).toBeTruthy()
  })

  it('serves the public catalog by default, even for a signed-in viewer', async () => {
    const i18n = await bootstrap(makeAuthedCtx({ role: 'admin', db, csrfToken: 'c'.repeat(64) }), {})
    expect(i18n.messages['admin.shell.nav.allPosts']).toBeUndefined()
    expect(i18n.messages['backup.error.notFound']).toBeUndefined()
    expect(i18n.messages['auth.signin.email']).toBeTruthy()
    for (const key of Object.keys(i18n.messages)) {
      expect(isPublicMessageKey(key), `public bootstrap carried the workspace key ${key}`).toBe(true)
    }
  })

  it('answers an anonymous public bootstrap with the public catalog', async () => {
    const i18n = await bootstrap(makePublicCtx({ db, csrfToken: 'c'.repeat(64) }), {})
    expect(i18n.messages['admin.shell.nav.allPosts']).toBeUndefined()
    expect(i18n.messages['auth.signin.email']).toBeTruthy()
  })
})
