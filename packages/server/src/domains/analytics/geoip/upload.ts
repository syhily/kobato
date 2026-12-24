import { resetGeoReader } from '@kobato/server/domains/analytics/geoip/lookup'
import { geoipDbPath } from '@kobato/server/domains/analytics/geoip/paths'
import { withGeoipWriteLock, writeGeoipMetaBestEffort } from '@kobato/server/domains/analytics/geoip/update'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { Reader } from '@maxmind/geoip2-node'
import { mkdir, rename, stat } from 'node:fs/promises'
import path from 'node:path'

export async function uploadGeoipDatabase(sourcePath: string, fileName: string): Promise<{ size: number }> {
  if (!fileName.toLowerCase().endsWith('.mmdb')) {
    throw new DomainError('BAD_REQUEST', descriptorFor('maxmind.error.wrongFormat'))
  }
  const info = await stat(sourcePath)
  const size = info.size
  if (size === 0) {
    throw new DomainError('BAD_REQUEST', descriptorFor('common.error.uploadEmpty'))
  }

  const targetPath = geoipDbPath()
  const installed = await withGeoipWriteLock(async () => {
    await mkdir(path.dirname(targetPath), { recursive: true })
    try {
      await Reader.open(sourcePath)
    } catch {
      return false
    }
    await rename(sourcePath, targetPath)
    resetGeoReader()
    await writeGeoipMetaBestEffort({ version: null, source: 'upload', updatedAt: new Date().toISOString() })
    return true
  })
  if (!installed) {
    throw new DomainError('BAD_REQUEST', descriptorFor('maxmind.error.invalidDb'))
  }
  return { size }
}
