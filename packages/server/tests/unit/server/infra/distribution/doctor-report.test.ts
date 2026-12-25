import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
const uiMessagesEnUS = uiMessagesFor('en-US')
import type { DoctorProbes, DoctorReport } from '@kobato/server/infra/distribution/doctor-report'

import {
  checkIntl,
  collectDoctorReport,
  doctorOk,
  formatDoctorText,
  parseProbeIssues,
} from '@kobato/server/infra/distribution/doctor-report'
import { describe, expect, it } from 'vitest'

const INSTALLED: DoctorReport['distribution'] = {
  releaseDir: '/opt/kobato/releases/kobato-6.2.0',
  version: '6.2.0',
  target: `${process.platform}-${process.arch}`,
  integrity: 'ok',
  issues: [],
}

function probes(overrides: Partial<DoctorProbes> = {}): DoctorProbes {
  return {
    version: '6.2.0',
    distribution: INSTALLED,
    checkNatives: () => Promise.resolve(),
    evaluateGate: () => ({ canSelfUpdate: true, reasons: [] }),
    probeConfig: () => Promise.resolve({ ok: true, issues: [] }),
    ...overrides,
  }
}

describe('infra/distribution/doctor-report', () => {
  it('collects a fully healthy report', async () => {
    const report = await collectDoctorReport(probes())

    expect(report).toMatchObject({
      version: '6.2.0',
      node: { version: process.versions.node, minimum: '26.0.0', ok: true },
      distribution: { ...INSTALLED, integrity: 'ok' },
      natives: { ok: true },
      intl: { ok: true },
      selfUpdate: { canSelfUpdate: true, reasons: [] },
      config: { ok: true, issues: [] },
    })
    expect(doctorOk(report)).toBe(true)
  })

  it('captures a natives failure as data, never as a throw', async () => {
    const report = await collectDoctorReport(
      probes({ checkNatives: () => Promise.reject(new Error('sharp re-encode produced an empty buffer')) }),
    )

    expect(report.natives).toEqual({ ok: false, error: 'sharp re-encode produced an empty buffer' })
    expect(doctorOk(report)).toBe(false)
  })

  it('fails the report when the installation integrity check failed', async () => {
    const report = await collectDoctorReport(
      probes({ distribution: { ...INSTALLED, integrity: 'failed', issues: ['server/cli.js: sha256 mismatch'] } }),
    )
    expect(doctorOk(report)).toBe(false)
    expect(formatDoctorText(report)).toContain('    - server/cli.js: sha256 mismatch')
  })

  it('treats self-update gate reasons as advisory, not failure', async () => {
    const report = await collectDoctorReport(
      probes({
        evaluateGate: () => ({
          canSelfUpdate: false,
          reasons: ['Docker deployments must pull a new image to upgrade.'],
        }),
      }),
    )

    expect(report.selfUpdate.reasons).toEqual(['Docker deployments must pull a new image to upgrade.'])
    expect(doctorOk(report)).toBe(true)
  })

  it('fails the report on config issues', async () => {
    const report = await collectDoctorReport(
      probes({ probeConfig: () => Promise.resolve({ ok: false, issues: ['security.sessionSecret: too short'] }) }),
    )

    expect(doctorOk(report)).toBe(false)
    const text = formatDoctorText(report)
    expect(text).toContain('config:      FAILED')
    expect(text).toContain('    - security.sessionSecret: too short')
  })

  it('formats an ad-hoc extraction without a release section and gate reasons as text', async () => {
    const text = formatDoctorText(
      await collectDoctorReport(
        probes({
          distribution: { releaseDir: null, version: null, target: null, integrity: 'not-installed', issues: [] },
          evaluateGate: () => ({
            canSelfUpdate: false,
            reasons: [uiMessagesEnUS['update.gate.notManaged']],
          }),
        }),
      ),
    )

    expect(text).toContain('release:     not a release installation')
    expect(text).not.toContain('integrity:')
    expect(text).toContain('natives:     ok')
    expect(text).toContain('intl:        ok')
    expect(text).toContain('self-update: unavailable')
    expect(text).toContain(`    - ${uiMessagesEnUS['update.gate.notManaged']}`)
  })

  it('checkIntl passes on a full-ICU Node and reports a reduced one as a failure', async () => {
    await expect(checkIntl()).resolves.toBeUndefined()
    const report = await collectDoctorReport(probes())
    expect(report.intl.ok).toBe(true)
  })

  it('parses probe stderr issue lines and falls back to the whole output', () => {
    expect(parseProbeIssues('Environment validation failed:\n  - a: x\n  - b: y\n\nhint')).toEqual(['a: x', 'b: y'])
    expect(parseProbeIssues('spawn exploded')).toEqual(['spawn exploded'])
    expect(parseProbeIssues('  \n')).toEqual(['config probe failed without diagnostics'])
  })
})
