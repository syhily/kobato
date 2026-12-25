import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import { serverConfig } from '@kobato/server/infra/config'
import { resolveRuntimePaths, type RuntimePaths } from '@kobato/server/infra/runtime-paths'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const DEFAULT_PATHS = resolveRuntimePaths({
  dataDir: serverConfig.storage.data,
  database: serverConfig.storage.database || undefined,
  analyticsDatabase: serverConfig.storage.analyticsDatabase || undefined,
  defaultFont: serverConfig.storage.defaultFont || undefined,
})

for (const dir of [
  DEFAULT_PATHS.fonts,
  DEFAULT_PATHS.storage,
  path.dirname(DEFAULT_PATHS.auditDeadLetter),
  path.dirname(DEFAULT_PATHS.maxmind),
]) {
  mkdirSync(dir, { recursive: true })
}
mkdirSync(DEFAULT_PATHS.uploads, { recursive: true, mode: 0o700 })
for (const name of ['og.ttf', 'calendar.ttf']) {
  const dest = path.join(DEFAULT_PATHS.fonts, name)
  if (serverConfig.storage.defaultFont && existsSync(serverConfig.storage.defaultFont) && !existsSync(dest)) {
    try {
      copyFileSync(serverConfig.storage.defaultFont, dest)
    } catch {}
  }
}

export function getDefaultRuntimePaths(): RuntimePaths {
  return DEFAULT_PATHS
}

export const FONT_DIR = DEFAULT_PATHS.fonts
export const ANALYTICS_DEAD_LETTER_PATH = DEFAULT_PATHS.analyticsDeadLetter
export const ANALYTICS_ENV_DEAD_LETTER_PATH = DEFAULT_PATHS.analyticsEnvDeadLetter
export const AUDIT_DEAD_LETTER_PATH = DEFAULT_PATHS.auditDeadLetter
export const MAXMIND_DB_PATH = DEFAULT_PATHS.maxmind
export const MAXMIND_META_PATH = DEFAULT_PATHS.maxmindMeta
export const STORAGE_DIR = DEFAULT_PATHS.storage
export const UPLOADS_DIR = DEFAULT_PATHS.uploads

let storageDirOverride: string | null = null
let uploadsDirOverride: string | null = null

export function setStorageDirOverride(dir: string | null): void {
  storageDirOverride = dir
}

export function setUploadsDirOverride(dir: string | null): void {
  uploadsDirOverride = dir
}

export function storageDir(): string {
  if (storageDirOverride !== null) {
    return storageDirOverride
  }
  const rt = getActiveRuntime()
  return rt?.paths.storage ?? DEFAULT_PATHS.storage
}

export function uploadsDir(): string {
  if (uploadsDirOverride !== null) {
    return uploadsDirOverride
  }
  const rt = getActiveRuntime()
  return rt?.paths.uploads ?? DEFAULT_PATHS.uploads
}

export function resolveStorageDir(root: RuntimePaths | string): string {
  return typeof root === 'string' ? root : root.storage
}

export function resolveUploadsDir(root: RuntimePaths | string): string {
  return typeof root === 'string' ? root : root.uploads
}

export function isPathInside(target: string, root: string): boolean {
  const relative = path.relative(root, target)
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}
