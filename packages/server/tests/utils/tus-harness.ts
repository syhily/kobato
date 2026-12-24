import type { ServerType } from '@hono/node-server'
import type { AdminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession } from '@kobato/server/domains/identity/types'
import type { Env } from '@kobato/server/http/hono-env'

import { serve } from '@hono/node-server'
import { uploadTicketOutputSchema } from '@kobato/api/contracts/primitives'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { ensureCsrfToken } from '@kobato/server/domains/identity/csrf'
import { commitSession, createSession } from '@kobato/server/domains/identity/session-storage'
import { createApiApp } from '@kobato/server/http/app'
import { onErrorHandler } from '@kobato/server/http/errors'
import { requestContextMiddleware } from '@kobato/server/http/middlewares/request-context'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'
import { Hono } from 'hono'
import { requestId } from 'hono/request-id'
import { expect } from 'vitest'
import z from 'zod'

export type UploadTicket = z.output<typeof uploadTicketOutputSchema>

const rpcTicketEnvelopeSchema = z.object({ json: uploadTicketOutputSchema })
const rpcFailureEnvelopeSchema = z.object({
  json: z.object({
    code: z.string().trim(),
    data: z.object({ descriptor: z.object({ messageKey: z.string().trim() }).optional() }).optional(),
  }),
})

export function createRpcApp(db: Database, session: BlogSession): { app: Hono<Env>; csrf: Record<string, string> } {
  const app = new Hono<Env>()
  app.use('*', async (c, next) => {
    c.set('requestContext', makeRequestContext({ db, session, request: c.req.raw }))
    await next()
  })
  app.route('/', createApiApp())
  return { app, csrf: { 'x-csrf-token': ensureCsrfToken(session) } }
}

export async function rpcPost(
  app: Hono<Env>,
  path: string,
  csrf: Record<string, string>,
  input: unknown,
): Promise<Response> {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...csrf },
    body: JSON.stringify({ json: input }),
  })
}

export async function rpcTicket(res: Response): Promise<UploadTicket> {
  expect(res.status).toBe(200)
  return rpcTicketEnvelopeSchema.parse(await res.json()).json
}

export async function rpcFailure(res: Response): Promise<{ code: string; messageKey?: string }> {
  const body = rpcFailureEnvelopeSchema.parse(await res.json())
  return { code: body.json.code, messageKey: body.json.data?.descriptor?.messageKey }
}

export async function createUploadTicket(
  baseUrl: string,
  auth: Record<string, string>,
  input: AdminUploadCreateInput,
): Promise<UploadTicket> {
  const res = await fetch(`${baseUrl}/rpc/admin/uploads/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...auth },
    body: JSON.stringify({ json: input }),
  })
  const body = await res.text()
  expect(res.status, body).toBe(200)
  return rpcTicketEnvelopeSchema.parse(JSON.parse(body)).json
}

export async function seedAdminSession(
  db: Database,
  csrf: string,
): Promise<{ cookie: string; csrf: string; userId: string }> {
  const [admin] = await db
    .insert(userTable)
    .values({
      name: 'Admin',
      email: `admin-${crypto.randomUUID()}@example.com`,
      password: 'not-a-real-hash',
      role: 'admin',
    })
    .returning({ id: userTable.id })
  const setCookie = await commitSession(
    db,
    createSession(crypto.randomUUID(), {
      user: { id: String(admin!.id), name: 'Admin', email: 'admin@example.com', website: null, role: 'admin' },
      csrfToken: csrf,
    }),
  )
  return { cookie: setCookie.split(';')[0]!, csrf, userId: String(admin!.id) }
}

export interface TusListener {
  server: ServerType
  baseUrl: string
  close(): Promise<void>
}

export async function startTusListener(configure?: (app: Hono<Env>) => void): Promise<TusListener> {
  const app = new Hono<Env>()
  app.onError(onErrorHandler)
  app.use(requestId())
  configure?.(app)
  app.use(requestContextMiddleware)
  app.route('/', createApiApp())
  const { server, port } = await new Promise<{ server: ServerType; port: number }>((resolve) => {
    const started = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1', overrideGlobalObjects: false }, (info) =>
      resolve({ server: started, port: info.port }),
    )
  })
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      }),
  }
}

export async function pollUntil(
  check: () => boolean | Promise<boolean>,
  options: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<void> {
  const deadline = Date.now() + (options.timeoutMs ?? 5_000)
  const intervalMs = options.intervalMs ?? 10
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error('pollUntil reached its deadline before the condition held')
    }
    await new Promise<void>((resolve) => setTimeout(resolve, intervalMs))
  }
}
