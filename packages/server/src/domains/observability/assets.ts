import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { RUM_PRIVACY_VRL_SHA256 } from '@kobato/server/floor/settings/telemetry/pipeline'
import { secretHmac } from '@kobato/server/infra/crypto/secret-encryption'
import { RELEASE_LAYOUT, releaseResource } from '@kobato/server/infra/distribution/layout'
import { getLogger } from '@kobato/server/infra/logger'
import { registerProductStateReset } from '@kobato/server/infra/test-state'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const log = getLogger('observability.assets')

const ASSET_DIR = join(import.meta.dirname, 'assets')

const ASSET_FINGERPRINT_PURPOSE = 'observability-assets'
const ASSET_FINGERPRINT_VERSION = 1

export const OBSERVABILITY_DASHBOARD_FILES = [
  'browser.json',
  'correlation.json',
  'overview.json',
  'server.json',
] as const

export interface ObservabilityDashboardAsset {
  file: string
  raw: string
  body: Record<string, unknown>
}

export interface ObservabilityAssets {
  vrl: string
  dashboards: ObservabilityDashboardAsset[]
  fingerprint: string
}

let cached: ObservabilityAssets | undefined

function assetText(diskPath: string): string {
  const path = releaseResource(RELEASE_LAYOUT.observability, diskPath) ?? join(ASSET_DIR, diskPath)
  if (!existsSync(path)) {
    throw new Error(`Observability asset missing: ${path}`)
  }
  return readFileSync(path, 'utf-8')
}

function readVrl(): string {
  return assetText('rum-privacy.vrl').trim()
}

function readDashboards(): ObservabilityDashboardAsset[] {
  return OBSERVABILITY_DASHBOARD_FILES.map((file) => {
    const raw = assetText(join('dashboards', file))
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (error) {
      throw new Error(`Observability dashboard ${file} is not valid JSON`, { cause: error })
    }
    if (!isRecord(parsed)) {
      throw new Error(`Observability dashboard ${file} is not a JSON object`)
    }
    return { file, raw, body: parsed }
  })
}

export function observabilityAssetFingerprint(contents: readonly string[]): string {
  return secretHmac(ASSET_FINGERPRINT_PURPOSE, JSON.stringify({ version: ASSET_FINGERPRINT_VERSION, contents }))
}

export function getObservabilityAssets(): ObservabilityAssets {
  if (cached !== undefined) {
    return cached
  }
  const vrl = readVrl()
  const hash = createHash('sha256').update(vrl, 'utf8').digest('hex')
  if (hash !== RUM_PRIVACY_VRL_SHA256) {
    throw new Error('rum-privacy.vrl changed without updating RUM_PRIVACY_VRL_SHA256')
  }
  const dashboards = readDashboards()
  const fingerprint = observabilityAssetFingerprint([vrl, ...dashboards.map((dashboard) => dashboard.raw)])
  cached = { vrl, dashboards, fingerprint }
  log.debug('Loaded observability provisioning assets', { dashboards: dashboards.length })
  return cached
}

export function currentObservabilityAssetFingerprint(): string | null {
  try {
    return getObservabilityAssets().fingerprint
  } catch (error) {
    log.warn('Observability provisioning assets are unavailable', {
      error: error instanceof Error ? error.message : typeof error,
    })
    return null
  }
}

export function __resetObservabilityAssetsForTests(): void {
  cached = undefined
}

registerProductStateReset(__resetObservabilityAssetsForTests)
