import type { UpdateJobState } from '@kobato/api/contracts/admin/update'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import {
  readReleaseManifest,
  releaseName,
  releaseTarget,
  satisfiesMinNodeVersion,
  sha256File,
  verifyReleaseIntegrity,
} from '@kobato/server/infra/distribution/layout'
import {
  activateRelease,
  managedInstall,
  pruneReleases,
  releaseDirOf,
  stageRelease,
  type ManagedInstall,
} from '@kobato/server/infra/distribution/release-store'
import { extractTarGz } from '@kobato/server/infra/distribution/tarball'
import { releaseAssetsBaseUrl } from '@kobato/server/infra/distribution/update-feed'
import { descriptorFor } from '@kobato/server/infra/http/error-descriptor'
import { DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const log = getLogger('update.pipeline')

const MAX_DOWNLOAD_BYTES = 512 * 1024 * 1024
const DOWNLOAD_TIMEOUT_MS = 5 * 60 * 1000
const STAGED_ARCHIVE_NAME = 'release.tar.gz'
const STAGED_RELEASE_DIR = 'release'

export interface RunSelfUpdateOptions {
  tagName: string
  assetsBaseUrl?: string
  install?: ManagedInstall | null
  onState?: (state: UpdateJobState) => void
}

export interface SelfUpdateResult {
  name: string
  version: string
  releaseDir: string
}

export function releaseArchiveName(): string {
  return `kobato-${releaseTarget()}.tar.gz`
}

export function releaseAssetsUrl(tagName: string, assetsBaseUrl?: string): string {
  if (assetsBaseUrl !== undefined) {
    return assetsBaseUrl.replace(/\/+$/, '')
  }
  return releaseAssetsBaseUrl(tagName)
}

function byteLimitLabel(bytes: number): string {
  const mebibytes = bytes / (1024 * 1024)
  return mebibytes >= 1 ? `${Number(mebibytes.toFixed(1))} MB` : `${bytes} bytes`
}

export function assertDownloadSize(received: number, maxBytes: number = MAX_DOWNLOAD_BYTES): void {
  if (received > maxBytes) {
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('update.error.packageTooLarge', { max: byteLimitLabel(maxBytes) }),
    )
  }
}

async function downloadToFile(url: string, dest: string): Promise<void> {
  const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
  if (!res.ok || res.body === null) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.downloadFailed', { status: res.status }))
  }
  let received = 0
  await pipeline(
    Readable.fromWeb(unsafeCast<WebReadableStream>(res.body)),
    async function* (source: AsyncIterable<Uint8Array>) {
      for await (const chunk of source) {
        received += chunk.byteLength
        assertDownloadSize(received)
        yield chunk
      }
    },
    createWriteStream(dest),
  )
}

export function parseSha256Sidecar(text: string): string {
  const hash = text.trim().split(/\s+/)[0] ?? ''
  if (!/^[0-9a-f]{64}$/i.test(hash)) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.sidecarInvalid'))
  }
  return hash.toLowerCase()
}

function notManaged(): DomainError {
  return new DomainError('FORBIDDEN', descriptorFor('update.gate.notManaged'))
}

export async function runSelfUpdate({
  tagName,
  assetsBaseUrl,
  install,
  onState,
}: RunSelfUpdateOptions): Promise<SelfUpdateResult> {
  const managed = install === undefined ? managedInstall() : install
  if (managed === null) {
    throw notManaged()
  }
  const { store } = managed
  const assetUrl = `${releaseAssetsUrl(tagName, assetsBaseUrl)}/${releaseArchiveName()}`
  const stagedDir = await stageRelease(store, releaseName('kobato', 'update'))
  const archivePath = join(stagedDir, STAGED_ARCHIVE_NAME)
  const extractedDir = join(stagedDir, STAGED_RELEASE_DIR)

  try {
    onState?.('downloading')
    await downloadToFile(assetUrl, archivePath)

    onState?.('verifying')
    const shaRes = await fetch(`${assetUrl}.sha256`, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
    if (!shaRes.ok) {
      throw new DomainError(
        'INTERNAL_SERVER_ERROR',
        descriptorFor('update.error.sidecarDownloadFailed', { status: shaRes.status }),
      )
    }
    const expected = parseSha256Sidecar(await shaRes.text())
    const actual = await sha256File(archivePath)
    if (actual === null || actual !== expected) {
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.archiveHashMismatch'))
    }

    try {
      await extractTarGz(archivePath, extractedDir, { stripComponents: 1 })
    } catch (error) {
      log.error('update package extraction failed', { err: error instanceof Error ? error.message : String(error) })
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.extractFailed'))
    }

    const manifest = readReleaseManifest(extractedDir)
    if (manifest?.app !== 'kobato') {
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.releaseInvalid'))
    }
    if (manifest.target !== releaseTarget()) {
      throw new DomainError(
        'INTERNAL_SERVER_ERROR',
        descriptorFor('update.error.targetMismatch', { target: manifest.target, current: releaseTarget() }),
      )
    }
    if (!satisfiesMinNodeVersion(process.versions.node, manifest.minNodeVersion)) {
      throw new DomainError(
        'INTERNAL_SERVER_ERROR',
        descriptorFor('update.error.nodeTooOld', { required: manifest.minNodeVersion, current: process.versions.node }),
      )
    }
    const integrity = await verifyReleaseIntegrity(extractedDir)
    if (integrity.status !== 'ok') {
      log.error('update package contents failed verification', { issues: integrity.issues })
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.contentsHashMismatch'))
    }

    const name = releaseName('kobato', manifest.version)
    onState?.('swapping')
    if (releaseDirOf(store, name) === managed.releaseDir) {
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.alreadyLatest'))
    }
    const activated = await activateRelease(store, extractedDir, name)
    await pruneReleases(store).catch((error: unknown) => {
      log.warn('update activated, but superseded releases were not pruned', {
        err: error instanceof Error ? error.message : String(error),
      })
    })
    return { name, version: manifest.version, releaseDir: activated.releaseDir }
  } finally {
    await rm(stagedDir, { recursive: true, force: true }).catch(() => undefined)
  }
}
