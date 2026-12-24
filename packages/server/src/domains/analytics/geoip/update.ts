import { resetGeoReader } from '@kobato/server/domains/analytics/geoip/lookup'
import { geoipDbPath, geoipMetaPath } from '@kobato/server/domains/analytics/geoip/paths'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { nodeReadableFromFetchBody } from '@kobato/server/infra/http/web-stream'
import { getLogger } from '@kobato/server/infra/logger'
import { defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'
import { Reader } from '@maxmind/geoip2-node'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import z from 'zod'

const log = getLogger('analytics.geoip-update')

const GEOIP_PACKAGE = 'geolite2-city'
const GEOIP_VERSION_URL = `https://cdn.jsdelivr.net/npm/${GEOIP_PACKAGE}/package.json`
const VERSION_TIMEOUT_MS = 15_000
const DOWNLOAD_TIMEOUT_MS = 5 * 60_000
const MAX_DB_BYTES = 100 * 1024 * 1024

function geoipDownloadUrl(version: string): string {
  return `https://cdn.jsdelivr.net/npm/${GEOIP_PACKAGE}@${version}/GeoLite2-City.mmdb.gz`
}

type GeoipWriteGateState = { writeChain: Promise<void>; inflightUpdate: Promise<GeoipUpdateResult> | null }
const writeGateKey = defineSharedInstance<GeoipWriteGateState>('domains/analytics/geoip.write-gate')
const writeGate = sharedInstance(writeGateKey, () => ({
  writeChain: Promise.resolve(),
  inflightUpdate: null,
}))

export function withGeoipWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const result = writeGate.writeChain.then(fn, fn)
  writeGate.writeChain = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

export interface GeoipDbMeta {
  version: string | null
  source: 'upload' | 'remote'
  updatedAt: string
}

const metaSchema = z.object({
  version: z.string().trim().nullable(),
  source: z.enum(['upload', 'remote']),
  updatedAt: z.string().trim(),
})

export async function readGeoipMeta(): Promise<GeoipDbMeta | null> {
  try {
    const parsed = metaSchema.safeParse(JSON.parse(await readFile(geoipMetaPath(), 'utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export async function writeGeoipMeta(meta: GeoipDbMeta): Promise<void> {
  await mkdir(path.dirname(geoipMetaPath()), { recursive: true })
  await writeFile(geoipMetaPath(), JSON.stringify(meta))
}

export async function writeGeoipMetaBestEffort(meta: GeoipDbMeta): Promise<void> {
  try {
    await writeGeoipMeta(meta)
  } catch (err) {
    log.warn('GeoIP meta write failed after database install', {
      err: err instanceof Error ? err.message : String(err),
    })
  }
}

export interface GeoipDbStatus {
  installed: boolean
  version: string | null
  source: 'upload' | 'remote' | null
  updatedAt: string | null
}

export async function getGeoipDbStatus(): Promise<GeoipDbStatus> {
  const meta = await readGeoipMeta()
  return {
    installed: existsSync(geoipDbPath()),
    version: meta?.version ?? null,
    source: meta?.source ?? null,
    updatedAt: meta?.updatedAt ?? null,
  }
}

const packageSchema = z.object({ version: z.string().trim().min(1) })

function isTimeoutError(err: unknown): boolean {
  return err instanceof Error && err.name === 'TimeoutError'
}

export async function fetchLatestGeoipVersion(): Promise<string> {
  let res: Response
  try {
    res = await fetch(GEOIP_VERSION_URL, { signal: AbortSignal.timeout(VERSION_TIMEOUT_MS) })
  } catch (err) {
    if (isTimeoutError(err)) {
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('analytics.error.geoipVersionTimeout'))
    }
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('analytics.error.geoipVersionConnect'))
  }
  if (!res.ok) {
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('analytics.error.geoipVersionStatus', { status: res.status }),
    )
  }
  const parsed = packageSchema.safeParse(await res.json().catch(() => null))
  if (!parsed.success) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('analytics.error.geoipVersionInvalid'))
  }
  return parsed.data.version
}

async function installRemoteDb(version: string): Promise<void> {
  let res: Response
  try {
    res = await fetch(geoipDownloadUrl(version), { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
  } catch (err) {
    if (isTimeoutError(err)) {
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('analytics.error.geoipDownloadTimeout'))
    }
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('analytics.error.geoipDownloadConnect'))
  }
  if (!res.ok || res.body === null) {
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('analytics.error.geoipDownloadStatus', { status: res.status }),
    )
  }

  await mkdir(path.dirname(geoipDbPath()), { recursive: true })
  const tmpPath = `${geoipDbPath()}.download`
  let received = 0
  try {
    await pipeline(
      nodeReadableFromFetchBody(res.body),
      createGunzip(),
      async function* (source: AsyncIterable<Uint8Array>) {
        for await (const chunk of source) {
          received += chunk.byteLength
          if (received > MAX_DB_BYTES) {
            throw new DomainError(
              'INTERNAL_SERVER_ERROR',
              descriptorFor('analytics.error.geoipTooLarge', { max: `${MAX_DB_BYTES / (1024 * 1024)} MB` }),
            )
          }
          yield chunk
        }
      },
      createWriteStream(tmpPath),
    )
    try {
      await Reader.open(tmpPath)
    } catch {
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('analytics.error.geoipInvalid'))
    }
    await rename(tmpPath, geoipDbPath())
  } catch (err) {
    await rm(tmpPath, { force: true }).catch(() => undefined)
    if (isTimeoutError(err)) {
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('analytics.error.geoipDownloadTimeout'))
    }
    throw err
  }

  resetGeoReader()
  await writeGeoipMetaBestEffort({ version, source: 'remote', updatedAt: new Date().toISOString() })
}

export interface GeoipUpdateResult {
  status: 'updated' | 'up-to-date'
  version: string
  previousVersion: string | null
}

async function checkAndInstallRemote(): Promise<GeoipUpdateResult> {
  const latest = await fetchLatestGeoipVersion()
  const installed = existsSync(geoipDbPath())
  const previousMeta = await readGeoipMeta()
  const previousVersion = previousMeta?.version ?? null

  if (installed && previousVersion === latest) {
    return { status: 'up-to-date', version: latest, previousVersion }
  }

  await installRemoteDb(latest)
  log.info('GeoIP database installed from remote', {
    fromVersion: previousVersion,
    toVersion: latest,
    path: geoipDbPath(),
  })
  return { status: 'updated', version: latest, previousVersion }
}

export function runRemoteGeoipUpdate(): Promise<GeoipUpdateResult> {
  writeGate.inflightUpdate ??= withGeoipWriteLock(checkAndInstallRemote).finally(() => {
    writeGate.inflightUpdate = null
  })
  return writeGate.inflightUpdate
}

export async function runScheduledGeoipUpdate(): Promise<void> {
  await withGeoipWriteLock(async () => {
    if (existsSync(geoipDbPath())) {
      const meta = await readGeoipMeta()
      if (meta?.source !== 'remote') {
        log.debug('GeoIP auto-update skipped; database was installed manually')
        return
      }
    }
    await checkAndInstallRemote()
  })
}
