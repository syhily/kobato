import { readReleaseManifest, releaseDir } from '@kobato/server/infra/distribution/layout'
import { realpathSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

export const RELEASE_STORE = {
  releasesDir: 'releases',
  currentLink: 'current',
  previousFile: '.previous',
  stagingPrefix: '.staging-',
  replacedPrefix: '.replaced-',
  keep: 3,
} as const

const STALE_STAGE_MAX_AGE_MS = 24 * 60 * 60 * 1000

export interface ReleaseStore {
  root: string
  releasesDir: string
  currentLink: string
  previousFile: string
}

export interface StoredRelease {
  name: string
  version: string | null
  modifiedAt: number
}

export interface ActivationResult {
  name: string
  releaseDir: string
  previousName: string | null
}

export interface RollbackResult {
  name: string
  releaseDir: string
  rolledBackTo: string
  leftName: string | null
  leftVersion: string | null
}

interface PreviousRecord {
  name: string
}

export function openReleaseStore(releaseDir: string): ReleaseStore | null {
  const releasesDir = dirname(releaseDir)
  if (basename(releasesDir) !== RELEASE_STORE.releasesDir) {
    return null
  }
  const root = dirname(releasesDir)
  return {
    root,
    releasesDir,
    currentLink: join(root, RELEASE_STORE.currentLink),
    previousFile: join(root, RELEASE_STORE.previousFile),
  }
}

export function releaseDirOf(store: ReleaseStore, name: string): string {
  return join(store.releasesDir, name)
}

export function currentReleaseDir(store: ReleaseStore): string | null {
  try {
    return realpathSync(store.currentLink)
  } catch {
    return null
  }
}

export interface ManagedInstall {
  store: ReleaseStore
  releaseDir: string
}

export function managedInstall(): ManagedInstall | null {
  const dir = releaseDir()
  if (dir === null) {
    return null
  }
  const store = openReleaseStore(dir)
  if (store === null || currentReleaseDir(store) !== dir) {
    return null
  }
  return { store, releaseDir: dir }
}

export async function stageRelease(store: ReleaseStore, name: string): Promise<string> {
  await mkdir(store.releasesDir, { recursive: true })
  return mkdtemp(join(store.releasesDir, `${RELEASE_STORE.stagingPrefix}${name}-`))
}

async function readPrevious(store: ReleaseStore): Promise<PreviousRecord | null> {
  let raw: string
  try {
    raw = await readFile(store.previousFile, 'utf-8')
  } catch {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed === 'object' && parsed !== null && 'name' in parsed && typeof parsed.name === 'string') {
      return { name: parsed.name }
    }
  } catch {}
  return null
}

async function writePrevious(store: ReleaseStore, name: string | null): Promise<void> {
  if (name === null) {
    await rm(store.previousFile, { force: true })
    return
  }
  const temp = `${store.previousFile}.${process.pid}.tmp`
  await writeFile(temp, `${JSON.stringify({ name } satisfies PreviousRecord)}\n`)
  await rename(temp, store.previousFile)
}

async function switchCurrent(store: ReleaseStore, name: string): Promise<void> {
  const temp = `${store.currentLink}.${process.pid}.tmp`
  await rm(temp, { force: true })
  await symlink(join(RELEASE_STORE.releasesDir, name), temp)
  try {
    await rename(temp, store.currentLink)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

export async function activateRelease(store: ReleaseStore, stagedDir: string, name: string): Promise<ActivationResult> {
  const target = releaseDirOf(store, name)
  const before = currentReleaseDir(store)
  const previousName = before === null ? null : basename(before)

  const replaced = `${target}.${RELEASE_STORE.replacedPrefix}${Date.now()}`
  const replacedExists = (await stat(target).catch(() => null)) !== null
  if (replacedExists) {
    await rename(target, replaced)
  }
  try {
    await rename(stagedDir, target)
  } catch (error) {
    if (replacedExists) {
      await rename(replaced, target).catch(() => undefined)
    }
    throw error
  }
  await stampActivationTime(target)
  await removeQuietly(replaced, 'the replaced release')

  const priorRecord = await readPrevious(store)
  if (previousName !== null && previousName !== name) {
    await writePrevious(store, previousName)
  }
  try {
    await switchCurrent(store, name)
  } catch (error) {
    await restorePrevious(store, priorRecord)
    throw error
  }
  return { name, releaseDir: target, previousName }
}

function stampActivationTime(dir: string): Promise<void> {
  const now = new Date()
  return utimes(dir, now, now)
}

async function removeQuietly(path: string, what: string): Promise<void> {
  if (!(await stat(path).catch(() => null))) {
    return
  }
  try {
    await rm(path, { recursive: true, force: true })
  } catch (error) {
    process.stderr.write(
      `release store: could not remove ${what} at ${path}: ${error instanceof Error ? error.message : String(error)}\n`,
    )
  }
}

async function restorePrevious(store: ReleaseStore, record: PreviousRecord | null): Promise<void> {
  await writePrevious(store, record?.name ?? null).catch(() => undefined)
}

export async function rollbackRelease(store: ReleaseStore): Promise<RollbackResult> {
  const previous = await readPrevious(store)
  if (previous === null) {
    throw new Error('no previous release is recorded; only a release activated over an earlier one can be rolled back')
  }
  const target = releaseDirOf(store, previous.name)
  const manifest = readReleaseManifest(target)
  if (manifest === null) {
    throw new Error(`the previous release ${previous.name} is missing or unreadable at ${target}`)
  }
  const current = currentReleaseDir(store)
  if (current !== null && realpathSync(target) === current) {
    throw new Error(`the previous release ${previous.name} is already the active release`)
  }
  const leftName = current === null ? null : basename(current)
  const leftVersion = current === null ? null : (readReleaseManifest(current)?.version ?? null)

  await writePrevious(store, leftName)
  try {
    await switchCurrent(store, previous.name)
  } catch (error) {
    await writePrevious(store, previous.name)
    throw error
  }
  return { name: previous.name, releaseDir: target, rolledBackTo: manifest.version, leftName, leftVersion }
}

function isReleaseName(name: string): boolean {
  return (
    !name.startsWith('.') && name !== RELEASE_STORE.currentLink && !name.includes(`.${RELEASE_STORE.replacedPrefix}`)
  )
}

export async function listReleases(store: ReleaseStore): Promise<StoredRelease[]> {
  let entries
  try {
    entries = await readdir(store.releasesDir, { withFileTypes: true })
  } catch {
    return []
  }
  const releases: StoredRelease[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !isReleaseName(entry.name)) {
      continue
    }
    const dir = releaseDirOf(store, entry.name)
    const manifest = readReleaseManifest(dir)
    if (manifest === null) {
      continue
    }
    const info = await stat(dir).catch(() => null)
    releases.push({
      name: entry.name,
      version: manifest.version,
      modifiedAt: info?.mtimeMs ?? 0,
    })
  }
  return releases.sort((left, right) => right.modifiedAt - left.modifiedAt)
}

export async function pruneReleases(store: ReleaseStore, keep: number = RELEASE_STORE.keep): Promise<string[]> {
  const current = currentReleaseDir(store)
  const currentName = current === null ? null : basename(current)
  const previousRecord = await readPrevious(store)
  const previous = previousRecord?.name ?? null
  const removed: string[] = []
  const releases = await listReleases(store)
  for (const [index, release] of releases.entries()) {
    const pinned = release.name === currentName || release.name === previous
    if (index < keep || pinned) {
      continue
    }
    await rm(releaseDirOf(store, release.name), { recursive: true, force: true })
    removed.push(release.name)
  }

  const now = Date.now()
  for (const entry of await readdir(store.releasesDir, { withFileTypes: true }).catch(() => [])) {
    const stale =
      entry.name.startsWith(RELEASE_STORE.stagingPrefix) || entry.name.includes(`.${RELEASE_STORE.replacedPrefix}`)
    if (!entry.isDirectory() || !stale) {
      continue
    }
    const dir = releaseDirOf(store, entry.name)
    const info = await stat(dir).catch(() => null)
    if (info !== null && now - info.mtimeMs < STALE_STAGE_MAX_AGE_MS) {
      continue
    }
    await rm(dir, { recursive: true, force: true })
    removed.push(entry.name)
  }
  return removed
}
