import { e2eEnv } from '@kobato/pack/instance/client/e2e-env'
import { SuiteClient } from '@kobato/pack/instance/client/http'
import { describe, expect, it } from 'vitest'

const env = e2eEnv()

describe('admin settings write (HTTP e2e)', () => {
  it('updates the site title and the public site reflects it immediately', async () => {
    const admin = new SuiteClient(env.baseUrl, { timeoutMs: null })
    const { flow } = await admin.login({ email: env.adminEmail, password: env.adminPassword })
    expect(flow.type, `login answered ${flow.type}: ${flow.message ?? '(no message)'}`).toBe('redirect')
    const csrfToken = await admin.adminCsrf()

    const renamed = 'E2E Renamed Site'
    try {
      const updatedAnswer = await admin.rpc<{ section: unknown }>(
        '/admin/settings/update',
        { section: 'general', payload: { title: renamed } },
        { csrfToken },
      )
      expect(updatedAnswer.status).toBe(200)
      const updated = await updatedAnswer.json()
      expect(JSON.stringify(updated.section)).toContain(renamed)

      const anon = new SuiteClient(env.publicBaseUrl, { timeoutMs: null })
      const home = await anon.get('/')
      expect(home.status).toBe(200)
      expect(await home.text()).toContain(renamed)
    } finally {
      await admin.rpc(
        '/admin/settings/update',
        { section: 'general', payload: { title: 'Kobato Smoke' } },
        { csrfToken },
      )
    }

    const restored = await new SuiteClient(env.publicBaseUrl, { timeoutMs: null }).get('/')
    expect(await restored.text()).toContain('Kobato Smoke')
  })

  it('rejects an invalid section payload with a 400-family error', async () => {
    const admin = new SuiteClient(env.baseUrl, { timeoutMs: null })
    await admin.login({ email: env.adminEmail, password: env.adminPassword })
    const csrfToken = await admin.adminCsrf()

    const res = await admin.postJson(
      '/rpc/admin/settings/update',
      { json: { section: 'general', payload: { title: '' } } },
      { 'x-csrf-token': csrfToken },
    )
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.status).toBeLessThan(500)
  })
})
