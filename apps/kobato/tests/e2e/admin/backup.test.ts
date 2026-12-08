import { e2eEnv } from '@kobato/pack/instance/client/e2e-env'
import { SuiteClient } from '@kobato/pack/instance/client/http'
import { describe, expect, it } from 'vitest'

const env = e2eEnv()

const RESTART_POLL_INTERVAL_MS = 500
const RESTART_TIMEOUT_MS = 90_000

function lexicalBody(text: string): unknown {
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          children: [{ type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text }],
        },
      ],
    },
  }
}

async function createPost(
  admin: SuiteClient,
  csrfToken: string,
  slug: string,
  title: string,
): Promise<string | number> {
  const createdAnswer = await admin.rpc<{ post: { id: string | number } }>(
    '/admin/posts/upsertMeta',
    { title, slug, published: true, publishedAt: new Date().toISOString() },
    { csrfToken },
  )
  expect(createdAnswer.status).toBe(200)
  const created = await createdAnswer.json()
  const publishedAnswer = await admin.rpc(
    '/admin/posts/publishLatest',
    { id: String(created.post.id), body: lexicalBody(`${title} body.`) },
    { csrfToken },
  )
  expect(publishedAnswer.status).toBe(200)
  return created.post.id
}

async function waitForInstanceBack(): Promise<void> {
  const probe = new SuiteClient(env.baseUrl, { timeoutMs: null })
  const deadline = Date.now() + RESTART_TIMEOUT_MS
  let lastStatus = 'no attempt completed'
  while (Date.now() < deadline) {
    try {
      const res = await probe.get('/ready')
      if (res.status === 200) {
        return
      }
      lastStatus = `HTTP ${res.status}`
    } catch (error) {
      lastStatus = error instanceof Error ? error.message : String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, RESTART_POLL_INTERVAL_MS))
  }
  throw new Error(`instance did not come back within ${RESTART_TIMEOUT_MS / 1000}s (last: ${lastStatus})`)
}

describe('admin backup/restore round-trip (HTTP e2e)', () => {
  it('archives, downloads, and restores the instance back to the snapshot', { timeout: 120_000 }, async () => {
    const admin = new SuiteClient(env.baseUrl, { timeoutMs: null })
    const { flow } = await admin.login({ email: env.adminEmail, password: env.adminPassword })
    expect(flow.type, `login answered ${flow.type}: ${flow.message ?? '(no message)'}`).toBe('redirect')
    const csrfToken = await admin.adminCsrf()
    const publicSite = new SuiteClient(env.publicBaseUrl, { timeoutMs: null })

    const keptId = await createPost(admin, csrfToken, 'e2e-kept', 'E2E Kept Post')

    const backupAnswer = await admin.rpc<{ fileName: string; timestamp: string; size: number }>(
      '/admin/backup/create',
      undefined,
      { csrfToken },
    )
    expect(backupAnswer.status).toBe(200)
    const backup = await backupAnswer.json()
    expect(backup.fileName).toMatch(/^backup-.*\.db\.tar\.gz$/)
    expect(backup.size).toBeGreaterThan(0)

    const downloadData = encodeURIComponent(JSON.stringify({ json: { key: backup.timestamp } }))
    const download = await admin.get(`/rpc/admin/backup/download?data=${downloadData}`)
    expect(download.status).toBe(200)
    expect(download.headers.get('content-disposition')).toContain(backup.fileName)
    const archive = new Uint8Array(await download.arrayBuffer())
    expect(archive.length).toBeGreaterThan(0)
    expect([archive[0], archive[1]]).toEqual([0x1f, 0x8b])

    await createPost(admin, csrfToken, 'e2e-dropped', 'E2E Dropped Post')
    const droppedPage = await publicSite.get('/posts/e2e-dropped')
    expect(droppedPage.status).toBe(200)

    const restoreAnswer = await admin.rpc<{ accepted: boolean }>(
      '/admin/backup/restore',
      { key: backup.timestamp },
      { csrfToken },
    )
    expect(restoreAnswer.status).toBe(200)
    const restore = await restoreAnswer.json()
    expect(restore.accepted).toBe(true)

    await waitForInstanceBack()

    const after = new SuiteClient(env.baseUrl, { timeoutMs: null })
    const relogin = await after.login({ email: env.adminEmail, password: env.adminPassword })
    expect(relogin.flow.type, `login answered ${relogin.flow.type}: ${relogin.flow.message ?? '(no message)'}`).toBe(
      'redirect',
    )

    const keptPage = await publicSite.get('/posts/e2e-kept')
    expect(keptPage.status).toBe(200)
    expect(await keptPage.text()).toContain('E2E Kept Post')
    const droppedAfter = await publicSite.get('/posts/e2e-dropped')
    expect(droppedAfter.status).not.toBe(200)

    const csrfAfter = await after.adminCsrf()
    await after.rpc('/admin/posts/delete', { id: String(keptId) }, { csrfToken: csrfAfter })
  })
})
