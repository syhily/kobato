import { createUpdateService } from '@kobato/server/domains/update/service'
import { describe, expect, it } from 'vitest'

function release(tagName: string) {
  return {
    tagName,
    htmlUrl: `https://github.com/syhily/kobato/releases/tag/${tagName}`,
    assetsBaseUrl: `https://github.com/syhily/kobato/releases/download/${tagName}`,
  }
}

function setup(
  opts: {
    releaseTag?: string
    gateAllowed?: boolean
    gateDescriptors?: Array<'update.gate.containerized' | 'update.gate.unwritable'>
  } = {},
) {
  const started: Array<{ tagName: string; assetsBaseUrl?: string }> = []
  const service = createUpdateService({
    currentVersion: '6.4.0',
    fetchLatestRelease: async () => release(opts.releaseTag ?? 'v6.5.0'),
    evaluateSelfUpdateGate: () => {
      const keys = opts.gateDescriptors ?? ['update.gate.containerized']
      const allowed = opts.gateAllowed ?? true
      return {
        canSelfUpdate: allowed,
        reasonDescriptors: allowed ? [] : keys.map((k) => ({ messageKey: k })),
      }
    },
    startUpdateJob: (tagName, options) => {
      started.push({ tagName, ...options })
    },
  })
  return { service, started }
}

describe('update/service', () => {
  it('composes the check result from release, gate, and version comparison', async () => {
    const { service } = setup()
    const result = await service.checkForUpdate()
    expect(result).toMatchObject({
      currentVersion: '6.4.0',
      latestVersion: '6.5.0',
      tagName: 'v6.5.0',
      updateAvailable: true,
      canSelfUpdate: true,
      reasons: [],
    })
  })

  it('reports no update when the release is not newer', async () => {
    const { service } = setup({ releaseTag: 'v6.4.0' })
    const checked = await service.checkForUpdate()
    expect(checked.updateAvailable).toBe(false)
  })

  it('passes the gate refusal descriptors through to the check result', async () => {
    const { service } = setup({ gateAllowed: false })
    const result = await service.checkForUpdate()
    expect(result.canSelfUpdate).toBe(false)
    expect(result.reasons).toEqual([{ messageKey: 'update.gate.containerized' }])
  })

  it('apply starts the job and returns the from/to versions', async () => {
    const { service, started } = setup()
    expect(await service.applyUpdate()).toEqual({ fromVersion: '6.4.0', toVersion: '6.5.0' })
    expect(started).toEqual([
      { tagName: 'v6.5.0', assetsBaseUrl: 'https://github.com/syhily/kobato/releases/download/v6.5.0' },
    ])
  })

  it('apply re-checks freshness and refuses when no update is available', async () => {
    const { service, started } = setup({ releaseTag: 'v6.4.0' })
    await expect(service.applyUpdate()).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(started).toHaveLength(0)
  })

  it('apply re-checks the gate and refuses with descriptor summary + issues', async () => {
    const { service, started } = setup({
      gateAllowed: false,
      gateDescriptors: ['update.gate.containerized', 'update.gate.unwritable'],
    })
    await expect(service.applyUpdate()).rejects.toMatchObject({
      code: 'FORBIDDEN',
      descriptor: { messageKey: 'update.error.gateBlocked' },
      issues: [{ messageKey: 'update.gate.containerized' }, { messageKey: 'update.gate.unwritable' }],
    })
    expect(started).toHaveLength(0)
  })
})

describe('isNewerVersion', () => {
  it('compares semantic versions numerically with v-prefix tolerance and missing parts padded', async () => {
    const { isNewerVersion } = await import('@kobato/server/domains/update/service')
    expect(isNewerVersion('v1.2.4', '1.2.3')).toBe(true)
    expect(isNewerVersion('v1.10.0', '1.9.9')).toBe(true)
    expect(isNewerVersion('v1.2.3', 'v1.2.3')).toBe(false)
    expect(isNewerVersion('v1.2', '1.1.9')).toBe(true)
    expect(isNewerVersion('garbage', '0.0.1')).toBe(false)
  })
})
