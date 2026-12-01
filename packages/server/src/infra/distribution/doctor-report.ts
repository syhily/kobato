import { SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { probeIntlLocale } from '@kobato/server/infra/distribution/intl-probe'
import { MIN_NODE_VERSION, satisfiesMinNodeVersion } from '@kobato/server/infra/distribution/layout'

export interface DoctorReport {
  version: string
  node: { version: string; minimum: string; ok: boolean }
  platform: string
  distribution: {
    releaseDir: string | null
    version: string | null
    target: string | null
    integrity: 'not-installed' | 'ok' | 'failed'
    issues: string[]
  }
  natives: { ok: boolean; error?: string }
  intl: { ok: boolean; error?: string }
  selfUpdate: { canSelfUpdate: boolean; reasons: string[] }
  config: { ok: boolean; issues: string[] }
}

export interface DoctorProbes {
  version: string
  distribution: DoctorReport['distribution']
  checkNatives: () => Promise<void>
  evaluateGate: () => { canSelfUpdate: boolean; reasons: string[] }
  probeConfig: () => Promise<{ ok: boolean; issues: string[] }>
}

function failure(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export async function checkIntl(): Promise<void> {
  for (const locale of SUPPORTED_LOCALES) {
    probeIntlLocale(locale)
  }
}

export async function collectDoctorReport(probes: DoctorProbes): Promise<DoctorReport> {
  let natives: DoctorReport['natives']
  try {
    await probes.checkNatives()
    natives = { ok: true }
  } catch (error) {
    natives = { ok: false, error: failure(error) }
  }
  let intl: DoctorReport['intl']
  try {
    await checkIntl()
    intl = { ok: true }
  } catch (error) {
    intl = { ok: false, error: failure(error) }
  }
  return {
    version: probes.version,
    node: {
      version: process.versions.node,
      minimum: MIN_NODE_VERSION,
      ok: satisfiesMinNodeVersion(process.versions.node),
    },
    platform: `${process.platform}-${process.arch}`,
    distribution: probes.distribution,
    natives,
    intl,
    selfUpdate: probes.evaluateGate(),
    config: await probes.probeConfig(),
  }
}

export function doctorOk(report: DoctorReport): boolean {
  return (
    report.node.ok &&
    report.natives.ok &&
    report.intl.ok &&
    report.distribution.integrity !== 'failed' &&
    report.config.ok
  )
}

export function parseProbeIssues(stderr: string): string[] {
  const issues = stderr
    .split('\n')
    .filter((line) => line.startsWith('  - '))
    .map((line) => line.slice(4))
  if (issues.length > 0) {
    return issues
  }
  const trimmed = stderr.trim()
  return trimmed === '' ? ['config probe failed without diagnostics'] : [trimmed]
}

export function formatDoctorText(report: DoctorReport): string {
  const dist = report.distribution
  const lines = [
    `kobato doctor`,
    `  version:     ${report.version}`,
    `  node:        ${report.node.version}${report.node.ok ? '' : ` (below the ${report.node.minimum} minimum)`}`,
    `  platform:    ${report.platform}`,
    `  release:     ${dist.releaseDir === null ? 'not a release installation' : dist.releaseDir}`,
  ]
  if (dist.releaseDir !== null) {
    lines.push(`  integrity:   ${dist.integrity === 'ok' ? 'ok' : dist.integrity.toUpperCase()}`)
    for (const issue of dist.issues) {
      lines.push(`    - ${issue}`)
    }
  }
  lines.push(
    `  natives:     ${report.natives.ok ? 'ok' : `FAILED — ${report.natives.error ?? 'unknown error'}`}`,
    `  intl:        ${report.intl.ok ? 'ok' : `FAILED — ${report.intl.error ?? 'unknown error'}`}`,
    `  config:      ${report.config.ok ? 'ok' : 'FAILED'}`,
  )
  for (const issue of report.config.issues) {
    lines.push(`    - ${issue}`)
  }
  if (report.selfUpdate.canSelfUpdate) {
    lines.push('  self-update: ready')
  } else {
    lines.push('  self-update: unavailable')
    for (const reason of report.selfUpdate.reasons) {
      lines.push(`    - ${reason}`)
    }
  }
  return `${lines.join('\n')}\n`
}
