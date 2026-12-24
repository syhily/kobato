import { Reader } from '@maxmind/geoip2-node'
import { mkdir, rename, stat } from 'node:fs/promises'
import path from 'node:path'

import { MAXMIND_DB_PATH } from '../../../infra/data-paths'
import { ActionFailure, descriptorFor } from '../../../infra/http/errors'
import { resetGeoReader } from './lookup'
import { withGeoipWriteLock, writeGeoipMetaBestEffort } from './update'

export async function uploadGeoipDatabase(sourcePath: string, fileName: string): Promise<{ size: number }> {
  if (!fileName.toLowerCase().endsWith('.mmdb')) {
    throw new ActionFailure(400, descriptorFor('maxmind.error.wrongFormat'))
  }
  const info = await stat(sourcePath)
  const size = info.size
  if (size === 0) {
    throw new ActionFailure(400, descriptorFor('common.error.uploadEmpty'))
  }

  const installed = await withGeoipWriteLock(async () => {
    await mkdir(path.dirname(MAXMIND_DB_PATH), { recursive: true })
    try {
      await Reader.open(sourcePath)
    } catch {
      return false
    }
    await rename(sourcePath, MAXMIND_DB_PATH)
    resetGeoReader()
    await writeGeoipMetaBestEffort({ version: null, source: 'upload', updatedAt: new Date().toISOString() })
    return true
  })
  if (!installed) {
    throw new ActionFailure(400, descriptorFor('maxmind.error.invalidDb'))
  }
  return { size }
}
