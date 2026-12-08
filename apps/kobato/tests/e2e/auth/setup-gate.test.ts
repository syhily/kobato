import { e2eEnv } from '@kobato/pack/instance/client/e2e-env'
import { SuiteClient } from '@kobato/pack/instance/client/http'
import { describe, expect, it } from 'vitest'

const env = e2eEnv()

describe('setup install gate (HTTP e2e)', () => {
  it('serves the setup shell through the SPA perimeter on the installed instance', async () => {
    const client = new SuiteClient(env.baseUrl, { timeoutMs: null })
    const res = await client.get('/admin/setup')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
  })

  it('blocks an install-replay RPC, and the seeded admin still signs in afterwards', async () => {
    const client = new SuiteClient(env.baseUrl, { timeoutMs: null })
    const csrfToken = await client.bootstrapCsrf()
    const replayAnswer = await client.rpc<{ type: string; message?: string }>(
      '/account/setup/install',
      {
        title: 'Hijacked Blog',
        name: 'Second Admin',
        email: 'second-admin@kobato.local',
        password: 'replay-password-123',
      },
      { csrfToken },
    )
    expect(replayAnswer.status).toBe(200)
    const replay = await replayAnswer.json()
    expect(replay.type).toBe('error')

    const { flow } = await client.login({ email: env.adminEmail, password: env.adminPassword })
    expect(flow.type, `login answered ${flow.type}: ${flow.message ?? '(no message)'}`).toBe('redirect')
    const admin = await client.get('/admin')
    expect(admin.status).toBe(200)
  })
})
