import type { RpcProcedureAccess } from '@kobato/api/rpc/define-procedure'

import { adminContract, apiContract, publicContract } from '@kobato/api/contract'
import { defineMutation, defineQuery, getKobatoMeta } from '@kobato/api/rpc/define-procedure'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { RPCHandler } from '@orpc/server/fetch'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import z from 'zod'

const PUBLIC_CONTROLLER_DIR = 'packages/server/src/http/controllers/public'
const CONTROLLER_DIR = 'packages/server/src/http/controllers'
const DOMAIN_DIR = 'packages/server/src/domains'
const RPC_DIR = 'packages/api/src/rpc'

const REMOVED_AUTH_IMPLEMENTER = /\bimplement(?:Public|Authed|Author|Admin)\b/
const OPTIONAL_VIEWER_PARAM = /\bviewer\s*\?\s*:/

interface SourceFile {
  path: string
  source: string
}

function readTree(dir: string): SourceFile[] {
  const out: SourceFile[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      out.push(...readTree(full))
    } else if (entry.name.endsWith('.ts')) {
      out.push({ path: full, source: readFileSync(full, 'utf8') })
    }
  }
  return out
}

function findRemovedImplementerOffenders(files: readonly SourceFile[]): string[] {
  return files.filter((file) => REMOVED_AUTH_IMPLEMENTER.test(file.source)).map((file) => file.path)
}

function findOptionalViewerOffenders(files: readonly SourceFile[]): string[] {
  return files.filter((file) => OPTIONAL_VIEWER_PARAM.test(file.source)).map((file) => file.path)
}

function findNonPublicDefaultOffenders(files: readonly SourceFile[]): string[] {
  const offenders: string[] = []
  const pattern = /\bimplementForAccess\(\s*[A-Za-z0-9_]+\s*,\s*'(authenticated|author|admin)'\s*\)/g
  for (const file of files) {
    if (pattern.test(file.source)) {
      offenders.push(file.path)
    }
    pattern.lastIndex = 0
  }
  return offenders
}

function hasProcedureMeta(node: unknown): node is Parameters<typeof getKobatoMeta>[0] {
  if (typeof node !== 'object' || node === null || !('~orpc' in node)) {
    return false
  }
  const raw: unknown = Reflect.get(node, '~orpc')
  return typeof raw === 'object' && raw !== null && 'meta' in raw
}

function collectProcedures(
  node: unknown,
  prefix: string,
  out: { path: string; access: RpcProcedureAccess | undefined }[],
): void {
  if (hasProcedureMeta(node)) {
    out.push({ path: prefix, access: getKobatoMeta(node)?.access })
    return
  }
  if (typeof node === 'object' && node !== null) {
    for (const [key, child] of Object.entries(node)) {
      collectProcedures(child, prefix === '' ? key : `${prefix}.${key}`, out)
    }
  }
}

const contractWithAccess = {
  open: defineQuery({ access: 'public' }).output(z.object({ ok: z.boolean() })),
  self: defineQuery({ access: 'authenticated' }).output(z.object({ viewerId: z.string().trim() })),
  write: defineMutation({ access: 'author' }).output(z.object({ ok: z.boolean() })),
  destroy: defineMutation({ access: 'admin' }).output(z.object({ ok: z.boolean() })),
}

const mixedImpl = implementForAccess(contractWithAccess, 'public')
const mixedRouter = mixedImpl.router({
  open: mixedImpl.open.handler(() => ({ ok: true })),
  self: mixedImpl.self.handler(({ context }) => ({ viewerId: context.viewer?.id ?? '' })),
  write: mixedImpl.write.handler(() => ({ ok: true })),
  destroy: mixedImpl.destroy.handler(() => ({ ok: true })),
})

const handler = new RPCHandler(mixedRouter)

async function rpcStatus(path: string, viewer: 'anonymous' | 'visitor' | 'author' | 'admin'): Promise<number> {
  const context =
    viewer === 'anonymous'
      ? makePublicCtx()
      : makeAuthedCtx({ role: viewer, userId: viewer === 'visitor' ? '2' : viewer === 'author' ? '3' : '1' })
  const result = await handler.handle(
    new Request(`http://localhost/rpc${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ json: {} }),
    }),
    { prefix: '/rpc', context },
  )
  if (!result.matched) {
    throw new Error(`route ${path} did not match`)
  }
  return result.response.status
}

describe('M1 audience and access meta guards', () => {
  it('detects removed per-role implementer wrappers with a positive probe', () => {
    expect(
      findRemovedImplementerOffenders([
        { path: 'probe.ts', source: "import { implementAuthed } from '@kobato/server/http/orpc-base'" },
      ]),
    ).toEqual(['probe.ts'])
    expect(
      findRemovedImplementerOffenders([
        { path: 'ok.ts', source: "import { implementForAccess } from '@kobato/server/http/orpc-base'" },
      ]),
    ).toEqual([])
  })

  it('detects optional viewer parameters inside domain files using a positive probe', () => {
    expect(
      findOptionalViewerOffenders([
        { path: 'probe.ts', source: 'export function save(db: Db, viewer?: SessionUser) {}' },
      ]),
    ).toEqual(['probe.ts'])
    expect(
      findOptionalViewerOffenders([{ path: 'ok.ts', source: 'export function save(db: Db, actor: Actor) {}' }]),
    ).toEqual([])
  })

  it('detects non-public default access in public controllers using a positive probe', () => {
    expect(
      findNonPublicDefaultOffenders([
        { path: 'probe.ts', source: "const impl = implementForAccess(commentsContract, 'authenticated')" },
      ]),
    ).toEqual(['probe.ts'])
    expect(
      findNonPublicDefaultOffenders([
        { path: 'ok.ts', source: "const impl = implementForAccess(commentsContract, 'public')" },
      ]),
    ).toEqual([])
  })

  it('keeps all controllers on implementForAccess without legacy role wrappers', () => {
    expect(findRemovedImplementerOffenders(readTree(CONTROLLER_DIR))).toEqual([])
  })

  it('keeps public controllers defaulting to public access', () => {
    expect(findNonPublicDefaultOffenders(readTree(PUBLIC_CONTROLLER_DIR))).toEqual([])
  })

  it('keeps domain functions free of optional viewer permission skipping and role?: parameters', () => {
    const files = readTree(DOMAIN_DIR)
    expect(findOptionalViewerOffenders(files)).toEqual([])
    const roleOffenders = files
      .filter((file) => !file.path.endsWith('domains/audit/types.ts') && /\brole\s*\?\s*:/.test(file.source))
      .map((file) => file.path)
    expect(roleOffenders).toEqual([])
  })

  it('declares an explicit non-public access on every admin procedure', () => {
    const leaves: { path: string; access: RpcProcedureAccess | undefined }[] = []
    collectProcedures(adminContract, '', leaves)
    expect(leaves.length).toBeGreaterThan(120)
    const undeclared = leaves.filter((leaf) => leaf.access === undefined || leaf.access === 'public')
    expect(undeclared).toEqual([])
  })

  it('declares explicit access meta on every procedure in apiContract', () => {
    const leaves: { path: string; access: RpcProcedureAccess | undefined }[] = []
    collectProcedures(apiContract, '', leaves)
    expect(leaves.filter((leaf) => leaf.access === undefined)).toEqual([])
  })

  it('keeps public contract procedures public by access meta', () => {
    const leaves: { path: string; access: RpcProcedureAccess | undefined }[] = []
    collectProcedures(publicContract, '', leaves)
    expect(leaves.length).toBeGreaterThan(30)
    expect(leaves.filter((leaf) => leaf.access !== 'public')).toEqual([])
  })

  it('keeps rpc contract files free of implicit default access definitions', () => {
    const offenders = readTree(RPC_DIR)
      .filter((file) => !file.path.endsWith('define-procedure.ts'))
      .filter((file) => /define(?:Query|Mutation)\(\s*\)/.test(file.source))
      .map((file) => file.path)
    expect(offenders).toEqual([])
  })

  it('executes access meta guards per procedure on a single implementer', async () => {
    expect(await rpcStatus('/open', 'anonymous')).toBe(200)
    expect(await rpcStatus('/self', 'anonymous')).toBe(401)
    expect(await rpcStatus('/self', 'visitor')).toBe(200)
    expect(await rpcStatus('/write', 'anonymous')).toBe(401)
    expect(await rpcStatus('/write', 'visitor')).toBe(403)
    expect(await rpcStatus('/write', 'author')).toBe(200)
    expect(await rpcStatus('/write', 'admin')).toBe(200)
    expect(await rpcStatus('/destroy', 'author')).toBe(403)
    expect(await rpcStatus('/destroy', 'admin')).toBe(200)
  })
})
