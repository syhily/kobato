import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { DomainError, rawMessageDescriptor } from '@kobato/server/infra/http/errors'
import { getTestDatabaseHandle } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({ updateAvailable: z.boolean(), canSelfUpdate: z.boolean() })
const rpcResultSchema2 = z.looseObject({ state: verbatimStringSchema, targetVersion: verbatimStringSchema })
const rpcResultSchema3 = z.looseObject({ fromVersion: verbatimStringSchema, toVersion: verbatimStringSchema })

const serviceMocks = {
  checkForUpdate: vi
    .spyOn(await import('@kobato/server/domains/update/service'), 'checkForUpdate')
    .mockResolvedValue(unsafeCast<never>({ updateAvailable: false })),
  applyUpdate: vi
    .spyOn(await import('@kobato/server/domains/update/service'), 'applyUpdate')
    .mockResolvedValue(unsafeCast<never>({ fromVersion: '6.4.0', toVersion: '6.5.0' })),
}
const jobMocks = {
  getUpdateJobStatus: vi
    .spyOn(await import('@kobato/server/domains/update/job'), 'getUpdateJobStatus')
    .mockReturnValue(unsafeCast<never>({ state: 'idle', targetVersion: null })),
}

const { RPCHandler } = await import('@orpc/server/fetch')
const { adminUpdateRouter } = await import('@kobato/server/http/controllers/admin/update.controller')
const auditModule = await import('@kobato/server/domains/audit/service')
const recordAuditSpy = vi.spyOn(auditModule, 'recordAuditEventFromContext')
const handler = new RPCHandler(adminUpdateRouter)

async function call(path: string, input: unknown, ctx = makeAuthedCtx({ role: 'admin' })) {
  const result = await handler.handle(
    new Request(`http://localhost/rpc${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ json: input }),
    }),
    { prefix: '/rpc', context: ctx },
  )
  if (!result.matched) {
    throw new Error(`No route matched for ${path}`)
  }
  return result.response
}

describe('admin update controller', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    serviceMocks.checkForUpdate.mockResolvedValue({
      currentVersion: '6.4.0',
      latestVersion: '6.5.0',
      tagName: 'v6.5.0',
      htmlUrl: 'https://github.com/syhily/kobato/releases/tag/v6.5.0',
      updateAvailable: true,
      canSelfUpdate: true,
      reasons: [],
    })
    serviceMocks.applyUpdate.mockResolvedValue({ fromVersion: '6.4.0', toVersion: '6.5.0' })
    jobMocks.getUpdateJobStatus.mockReturnValue({ state: 'downloading', targetVersion: 'v6.5.0' })
    initAllBatchers(getTestDatabaseHandle())
  })

  afterEach(async () => {
    await resetAllBatchers()
  })

  it('check returns the update check result for admins', async () => {
    const response = await call('/check', {})
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema1)
    expect(body.updateAvailable).toBe(true)
    expect(body.canSelfUpdate).toBe(true)
  })

  it('status returns the current job status', async () => {
    const response = await call('/status', {})
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema2)
    expect(body).toEqual({ state: 'downloading', targetVersion: 'v6.5.0' })
  })

  it('apply returns the versions and records a system_updated audit event', async () => {
    const response = await call('/start', {})
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema3)
    expect(body).toEqual({ fromVersion: '6.4.0', toVersion: '6.5.0' })
    expect(recordAuditSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'system_updated',
        resourceType: 'system',
        details: { fromVersion: '6.4.0', toVersion: '6.5.0' },
      }),
    )
  })

  it('apply translates a CONFLICT DomainError to 409', async () => {
    serviceMocks.applyUpdate.mockRejectedValue(
      new DomainError('CONFLICT', rawMessageDescriptor('已有更新任务正在进行中')),
    )
    const response = await call('/start', {})
    expect(response.status).toBe(409)
    expect(recordAuditSpy).not.toHaveBeenCalled()
  })

  it('apply translates a gate refusal to 403', async () => {
    serviceMocks.applyUpdate.mockRejectedValue(
      new DomainError('FORBIDDEN', rawMessageDescriptor('Docker 部署请拉取新镜像升级')),
    )
    const response = await call('/start', {})
    expect(response.status).toBe(403)
  })

  it('rejects non-admin roles on every procedure', async () => {
    const authorCtx = makeAuthedCtx({ role: 'author' })
    const awaited1 = await call('/check', {}, authorCtx)
    expect(awaited1.status).toBe(403)
    const awaited2 = await call('/start', {}, authorCtx)
    expect(awaited2.status).toBe(403)
    const awaited3 = await call('/status', {}, authorCtx)
    expect(awaited3.status).toBe(403)
    expect(serviceMocks.checkForUpdate).not.toHaveBeenCalled()
    expect(serviceMocks.applyUpdate).not.toHaveBeenCalled()
  })
})

afterAll(() => {
  serviceMocks.checkForUpdate.mockRestore()
  serviceMocks.applyUpdate.mockRestore()
  jobMocks.getUpdateJobStatus.mockRestore()
  recordAuditSpy.mockRestore()
})
