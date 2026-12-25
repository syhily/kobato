import type { UpdateService } from '@kobato/server/domains/update/service'

import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { UpdateJob } from '@kobato/server/domains/update/job'
import { createAdminUpdateRouter } from '@kobato/server/http/controllers/admin/update.controller'
import { DomainError, rawMessageDescriptor } from '@kobato/server/infra/http/errors'
import { drainRuntimeTasks } from '@kobato/server/tests/utils/drain-tasks'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({ updateAvailable: z.boolean(), canSelfUpdate: z.boolean() })
const rpcResultSchema2 = z.looseObject({ state: z.string().trim(), targetVersion: z.optional(z.string().trim()) })
const rpcResultSchema3 = z.looseObject({ fromVersion: z.string().trim(), toVersion: z.string().trim() })

const db = getTestDb()
let failWith: DomainError | null = null
let serviceCalls: string[] = []

const service: UpdateService = {
  async checkForUpdate() {
    serviceCalls.push('check')
    return {
      currentVersion: '6.4.0',
      latestVersion: '6.5.0',
      tagName: 'v6.5.0',
      htmlUrl: 'https://example.com',
      updateAvailable: true,
      canSelfUpdate: true,
      reasons: [],
    }
  },
  async applyUpdate() {
    serviceCalls.push('apply')
    if (failWith !== null) {
      throw failWith
    }
    return { fromVersion: '6.4.0', toVersion: '6.5.0' }
  },
}

const job = new UpdateJob({
  runSelfUpdate: async () => undefined,
  resolveManagedInstall: () => null,
  respawnArgs: () => ['bin/server.js'],
  managedServices: () => [],
  restartManagedServices: async () => false,
  closeHttpServer: async () => undefined,
  restartServer: async () => undefined,
  requestShutdown: () => undefined,
  spawnProcess: () => ({ on: () => undefined, unref: () => undefined, pid: 1 }),
})

const adminUpdateRouter = createAdminUpdateRouter({ service, job })
const { RPCHandler } = await import('@orpc/server/fetch')
const handler = new RPCHandler(adminUpdateRouter)

async function call(path: string, input: unknown, ctx?: Parameters<typeof makeAuthedCtx>[0]) {
  const request = new Request(`http://localhost/rpc${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ json: input }),
  })
  const context = makeAuthedCtx({ role: 'admin', ...ctx })
  context.request = request
  const result = await handler.handle(request, { prefix: '/rpc', context })
  if (!result.matched) {
    throw new Error(`no route matched for ${path}`)
  }
  return result.response
}

beforeEach(async () => {
  await clearAllTables(db)
  failWith = null
  serviceCalls = []
})

describe('admin update controller (injected ports + real contract middleware)', () => {
  it('check returns the update check result for admins', async () => {
    const response = await call('/check', {})
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema1)
    expect(body).toMatchObject({ updateAvailable: true, canSelfUpdate: true })
  })

  it('status returns the job status from the injected UpdateJob instance', async () => {
    const response = await call('/status', {})
    expect(response.status).toBe(200)
    expect(await parseRpcJson(response, rpcResultSchema2)).toMatchObject({ state: 'idle' })
  })

  it('apply returns the versions and persists a system_updated audit event through contract meta', async () => {
    const ctxOpts = { userId: '1', role: 'admin' as const, db }
    await db
      .insert(userTable)
      .values({
        id: 1,
        name: 'Admin',
        email: 'a@b.co',
        password: 'hashed',
        role: 'admin',
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoNothing()
    const response = await call('/start', {}, ctxOpts)
    await drainRuntimeTasks()
    expect(response.status).toBe(200)
    expect(await parseRpcJson(response, rpcResultSchema3)).toEqual({ fromVersion: '6.4.0', toVersion: '6.5.0' })
    const audits = await db.select().from(auditLog)
    expect(audits.some((row) => row.action === 'system_updated')).toBe(true)
  })

  it('apply translates a CONFLICT DomainError to 409 without an audit row', async () => {
    failWith = new DomainError('CONFLICT', rawMessageDescriptor('已有更新任务正在进行中'))
    const response = await call('/start', {}, { db })
    await drainRuntimeTasks()
    expect(response.status).toBe(409)
    expect(await db.select().from(auditLog)).toHaveLength(0)
  })

  it('apply translates a gate refusal to 403', async () => {
    failWith = new DomainError('FORBIDDEN', rawMessageDescriptor('Docker 部署请拉取新镜像升级'))
    const response = await call('/start', {}, { db })
    expect(response.status).toBe(403)
  })

  it('rejects non-admin roles on every procedure before invoking the update service', async () => {
    const r1 = await call('/check', {}, { role: 'author', db })
    const r2 = await call('/start', {}, { role: 'author', db })
    const r3 = await call('/status', {}, { role: 'author', db })
    expect(r1.status).toBe(403)
    expect(r2.status).toBe(403)
    expect(r3.status).toBe(403)
    expect(serviceCalls).toEqual([])
  })
})
