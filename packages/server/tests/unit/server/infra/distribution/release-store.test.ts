import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ReleaseStore } from '../../../../../src/infra/distribution/release-store'

import { releaseName } from '../../../../../src/infra/distribution/layout'
import {
  RELEASE_STORE,
  activateRelease,
  currentReleaseDir,
  listReleases,
  managedInstall,
  openReleaseStore,
  pruneReleases,
  rollbackRelease,
  stageRelease,
} from '../../../../../src/infra/distribution/release-store'
import { writeReleaseDir } from '../../../../utils/release-fixture'

const fsMocks = vi.hoisted(() => {
  const symlinkRecords: string[] = []
  return { symlinkRecords, previousFile: '', failSwitch: false }
})

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    symlink: async (target: string, path: string) => {
      fsMocks.symlinkRecords.push(await actual.readFile(fsMocks.previousFile, 'utf-8').catch(() => 'none'))
      if (fsMocks.failSwitch) {
        throw Object.assign(new Error('injected EACCES'), { code: 'EACCES' })
      }
      return actual.symlink(target, path)
    },
  }
})

let root: string
let releasesDir: string
let currentLink: string

function previousRecord(): string | null {
  try {
    return readFileSync(join(root, RELEASE_STORE.previousFile), 'utf-8')
  } catch {
    return null
  }
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kobato-release-store-')))
  releasesDir = join(root, 'releases')
  currentLink = join(root, 'current')
  fsMocks.previousFile = join(root, RELEASE_STORE.previousFile)
  fsMocks.failSwitch = false
  mkdirSync(releasesDir)
})

afterEach(() => {
  chmodSync(releasesDir, 0o755)
  rmSync(root, { recursive: true, force: true })
})

function releasePath(version: string): string {
  return join(releasesDir, releaseName('kobato', version))
}

function install(version: string, content = version): string {
  writeReleaseDir(releasePath(version), 'kobato', { 'server/cli.js': content }, version)
  return releasePath(version)
}

function pointCurrent(version: string): void {
  symlinkSync(join(RELEASE_STORE.releasesDir, releaseName('kobato', version)), currentLink)
}

function store(): ReleaseStore {
  install('1.0.0')
  const opened = openReleaseStore(releasePath('1.0.0'))
  if (opened === null) {
    throw new Error('the fixture store did not open')
  }
  return opened
}

async function stage(store: ReleaseStore, version: string, content = version): Promise<string> {
  const dir = await stageRelease(store, releaseName('kobato', version))
  writeReleaseDir(dir, 'kobato', { 'server/cli.js': content }, version)
  return dir
}

describe('distribution/release-store — openReleaseStore', () => {
  it('opens the store around a release directory', () => {
    expect(store()).toEqual({
      root,
      releasesDir,
      currentLink,
      previousFile: join(root, RELEASE_STORE.previousFile),
    })
  })

  it('rejects an ad-hoc extraction that is not under a releases directory', () => {
    const adHoc = join(root, 'kobato-1.0.0')
    writeReleaseDir(adHoc, 'kobato', { 'server/cli.js': 'x' }, '1.0.0')
    expect(openReleaseStore(adHoc)).toBeNull()
  })

  it('managedInstall() resolves nothing under the test runner', () => {
    install('1.0.0')
    pointCurrent('1.0.0')
    expect(managedInstall()).toBeNull()
  })
})

describe('distribution/release-store — activateRelease', () => {
  it('moves the staged release into place, points current at it, and records the release it replaced', async () => {
    pointCurrent('1.0.0')
    const currentStore = store()
    const staged = await stage(currentStore, '2.0.0')

    const result = await activateRelease(currentStore, staged, releaseName('kobato', '2.0.0'))

    expect(result).toEqual({
      name: 'kobato-2.0.0',
      releaseDir: releasePath('2.0.0'),
      previousName: 'kobato-1.0.0',
    })
    expect(currentReleaseDir(currentStore)).toBe(releasePath('2.0.0'))
    expect(readdirSync(releasesDir).sort()).toEqual(['kobato-1.0.0', 'kobato-2.0.0'])
    expect(previousRecord()).toBe('{"name":"kobato-1.0.0"}\n')
    expect(readlinkSync(currentLink)).toBe('releases/kobato-2.0.0')
  })

  it('writes the previous record before the switch and restores it when the switch fails', async () => {
    pointCurrent('1.0.0')
    writeFileSync(join(root, RELEASE_STORE.previousFile), '{"name":"kobato-0.9.0"}\n')
    const currentStore = store()
    const staged = await stage(currentStore, '2.0.0')
    fsMocks.symlinkRecords.length = 0
    fsMocks.failSwitch = true

    await expect(activateRelease(currentStore, staged, releaseName('kobato', '2.0.0'))).rejects.toThrow(
      'injected EACCES',
    )

    expect(fsMocks.symlinkRecords.at(-1)).toBe('{"name":"kobato-1.0.0"}\n')
    expect(previousRecord()).toBe('{"name":"kobato-0.9.0"}\n')
    expect(currentReleaseDir(currentStore)).toBe(releasePath('1.0.0'))
  })

  it('keeps the rollback target recorded when the rollback switch fails', async () => {
    pointCurrent('1.0.0')
    const currentStore = store()
    await activateRelease(currentStore, await stage(currentStore, '2.0.0'), releaseName('kobato', '2.0.0'))
    fsMocks.failSwitch = true

    await expect(rollbackRelease(currentStore)).rejects.toThrow('injected EACCES')

    expect(previousRecord()).toBe('{"name":"kobato-1.0.0"}\n')
    expect(currentReleaseDir(currentStore)).toBe(releasePath('2.0.0'))
  })

  it('puts the replaced release back when the staged release cannot be moved into place', async () => {
    pointCurrent('1.0.0')
    const currentStore = store()
    const before = readdirSync(releasePath('1.0.0'))

    await expect(
      activateRelease(currentStore, join(releasesDir, '.staging-missing'), releaseName('kobato', '1.0.0')),
    ).rejects.toThrow()

    expect(readdirSync(releasePath('1.0.0'))).toEqual(before)
    expect(currentReleaseDir(currentStore)).toBe(releasePath('1.0.0'))
    expect(readdirSync(releasesDir).filter((entry) => entry.includes('.replaced-'))).toEqual([])
  })

  it('stamps the activation time so pruning orders releases by activation, not by archive mtime', async () => {
    const past = new Date('1980-01-01T00:00:00Z')
    const currentStore = store()
    utimesSync(releasePath('1.0.0'), past, past)
    pointCurrent('1.0.0')
    const activated = await activateRelease(
      currentStore,
      await stage(currentStore, '2.0.0'),
      releaseName('kobato', '2.0.0'),
    )
    expect(statSync(activated.releaseDir).mtimeMs).toBeGreaterThan(past.getTime())
    const middle = new Date('2000-01-01T00:00:00Z')
    utimesSync(activated.releaseDir, middle, middle)
    await activateRelease(currentStore, await stage(currentStore, '3.0.0'), releaseName('kobato', '3.0.0'))

    const releases = await listReleases(currentStore)
    expect(releases.map((release) => release.name)).toEqual(['kobato-3.0.0', 'kobato-2.0.0', 'kobato-1.0.0'])
  })

  it('records no previous release when nothing was current before', async () => {
    const currentStore = store()
    const staged = await stage(currentStore, '1.1.0')

    await activateRelease(currentStore, staged, releaseName('kobato', '1.1.0'))

    expect(previousRecord()).toBeNull()
    expect(currentReleaseDir(currentStore)).toBe(releasePath('1.1.0'))
  })

  it('replaces an existing release of the same version and keeps the previous record', async () => {
    pointCurrent('1.0.0')
    writeFileSync(join(root, RELEASE_STORE.previousFile), '{"name":"kobato-0.9.0"}\n')
    const currentStore = store()
    const staged = await stage(currentStore, '1.0.0', '1.0.0-rebuilt')

    await activateRelease(currentStore, staged, releaseName('kobato', '1.0.0'))

    expect(readFileSync(join(releasePath('1.0.0'), 'server', 'cli.js'), 'utf-8')).toBe('1.0.0-rebuilt')
    expect(previousRecord()).toBe('{"name":"kobato-0.9.0"}\n')
    expect(readdirSync(releasesDir)).toEqual(['kobato-1.0.0'])
  })

  it('leaves the previous release active and no temporary link behind when current cannot be replaced', async () => {
    pointCurrent('1.0.0')
    const currentStore = store()
    const staged = await stage(currentStore, '2.0.0')
    rmSync(currentLink)
    mkdirSync(currentLink)

    await expect(activateRelease(currentStore, staged, releaseName('kobato', '2.0.0'))).rejects.toThrow()

    expect(readdirSync(currentLink)).toEqual([])
    expect(readdirSync(root).filter((name) => name.startsWith(`${RELEASE_STORE.currentLink}.`))).toEqual([])
    expect(previousRecord()).toBeNull()
  })
})

describe('distribution/release-store — rollbackRelease', () => {
  async function upgradedStore(): Promise<ReleaseStore> {
    pointCurrent('1.0.0')
    const currentStore = store()
    const second = await stage(currentStore, '2.0.0')
    await activateRelease(currentStore, second, releaseName('kobato', '2.0.0'))
    return currentStore
  }

  it('switches current back to the recorded previous release and records the one it left', async () => {
    const currentStore = await upgradedStore()

    const result = await rollbackRelease(currentStore)

    expect(result).toEqual({
      name: 'kobato-1.0.0',
      releaseDir: releasePath('1.0.0'),
      rolledBackTo: '1.0.0',
      leftName: 'kobato-2.0.0',
      leftVersion: '2.0.0',
    })
    expect(currentReleaseDir(currentStore)).toBe(releasePath('1.0.0'))
    expect(previousRecord()).toBe('{"name":"kobato-2.0.0"}\n')
  })

  it('toggles between the two releases on repeated rollbacks', async () => {
    const currentStore = await upgradedStore()
    await rollbackRelease(currentStore)
    await rollbackRelease(currentStore)

    expect(currentReleaseDir(currentStore)).toBe(releasePath('2.0.0'))
  })

  it('refuses when no previous release is recorded', async () => {
    pointCurrent('1.0.0')
    await expect(rollbackRelease(store())).rejects.toThrow('no previous release is recorded')
  })

  it('refuses when the recorded previous release is gone', async () => {
    const currentStore = await upgradedStore()
    rmSync(releasePath('1.0.0'), { recursive: true })

    await expect(rollbackRelease(currentStore)).rejects.toThrow('missing or unreadable')
    expect(currentReleaseDir(currentStore)).toBe(releasePath('2.0.0'))
  })
})

describe('distribution/release-store — pruneReleases', () => {
  function backdate(path: string, ageMs: number): void {
    const stamp = new Date(Date.now() - ageMs)
    utimesSync(path, stamp, stamp)
  }

  it('keeps the newest releases plus the current and previous ones', async () => {
    const currentStore = store()
    backdate(releasePath('1.0.0'), 3 * 60 * 60 * 1000)
    pointCurrent('1.0.0')
    await activateRelease(currentStore, await stage(currentStore, '2.0.0'), releaseName('kobato', '2.0.0'))
    backdate(releasePath('2.0.0'), 2 * 60 * 60 * 1000)
    const third = await stage(currentStore, '3.0.0')
    await activateRelease(currentStore, third, releaseName('kobato', '3.0.0'))
    backdate(releasePath('3.0.0'), 60 * 60 * 1000)
    const releases = await listReleases(currentStore)
    expect(releases.map((release) => release.name)).toEqual(['kobato-3.0.0', 'kobato-2.0.0', 'kobato-1.0.0'])

    expect(await pruneReleases(currentStore, 3)).toEqual([])
    expect(await pruneReleases(currentStore, 2)).toEqual(['kobato-1.0.0'])
    expect(readdirSync(releasesDir).sort()).toEqual(['kobato-2.0.0', 'kobato-3.0.0'])
    expect(await pruneReleases(currentStore, 1)).toEqual([])
    expect(readdirSync(releasesDir).sort()).toEqual(['kobato-2.0.0', 'kobato-3.0.0'])
  })

  it('drops stale staging directories and leaves fresh ones alone', async () => {
    const currentStore = store()
    const stale = join(releasesDir, `${RELEASE_STORE.stagingPrefix}kobato-3.0.0-abandoned`)
    const fresh = join(releasesDir, `${RELEASE_STORE.stagingPrefix}kobato-3.0.0-inflight`)
    mkdirSync(stale)
    mkdirSync(fresh)
    backdate(stale, 48 * 60 * 60 * 1000)

    expect(await pruneReleases(currentStore, 3)).toEqual([`${RELEASE_STORE.stagingPrefix}kobato-3.0.0-abandoned`])
    expect(readdirSync(fresh)).toEqual([])
  })
})
