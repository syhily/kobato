import {
  MIN_NODE_VERSION,
  RELEASE_LAYOUT,
  parseReleaseManifest,
  parseVersionTriple,
  readReleaseManifest,
  releaseDir,
  releaseName,
  releaseResource,
  releaseTarget,
  satisfiesMinNodeVersion,
  verifyReleaseIntegrity,
} from '@kobato/server/infra/distribution/layout'
import { sha256, writeReleaseDir } from '@kobato/server/tests/utils/release-fixture'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

let hostDir: string

beforeEach(() => {
  hostDir = realpathSync(mkdtempSync(join(tmpdir(), 'kobato-release-layout-')))
})

afterEach(() => {
  chmodSync(hostDir, 0o755)
  rmSync(hostDir, { recursive: true, force: true })
})

describe('distribution/layout — manifest schema', () => {
  it('pins the release layout paths', () => {
    expect(RELEASE_LAYOUT).toEqual({
      manifest: 'manifest.json',
      server: 'server',
      serverEntry: 'server/index.js',
      serverCli: 'server/cli.js',
      worker: 'server/process-worker.js',
      client: 'client',
      drizzle: 'drizzle',
      observability: 'observability',
      natives: 'node_modules',
    })
    expect(MIN_NODE_VERSION).toBe('26.0.0')
  })

  it('accepts a well-formed manifest', () => {
    const manifest = parseReleaseManifest(
      JSON.stringify({
        layout: 'kobato-release',
        app: 'kobato',
        version: '1.2.3',
        target: 'linux-x64',
        minNodeVersion: '26.0.0',
        files: [{ path: 'server/cli.js', sha256: 'a'.repeat(64), size: 3 }],
      }),
    )
    expect(manifest?.version).toBe('1.2.3')
    expect(manifest?.files[0]?.path).toBe('server/cli.js')
  })

  it('rejects anything that is not a release manifest', () => {
    expect(parseReleaseManifest('not json')).toBeNull()
    expect(parseReleaseManifest('{}')).toBeNull()
    expect(parseReleaseManifest(JSON.stringify({ layout: 'other', app: 'kobato' }))).toBeNull()
    expect(
      parseReleaseManifest(
        JSON.stringify({
          layout: 'kobato-release',
          app: 'postgres',
          version: '1.0.0',
          target: 'linux-x64',
          minNodeVersion: '26.0.0',
          files: [],
        }),
      ),
    ).toBeNull()
    expect(
      parseReleaseManifest(
        JSON.stringify({
          layout: 'kobato-release',
          app: 'kobato',
          version: '1.0.0',
          target: 'linux-x64',
          minNodeVersion: '26.0.0',
          files: [{ path: 'x', sha256: 'zz', size: 1 }],
        }),
      ),
    ).toBeNull()
  })

  it('names and targets a release', () => {
    expect(releaseName('kobato', '8.3.0')).toBe('kobato-8.3.0')
    expect(releaseTarget()).toBe(`${process.platform}-${process.arch}`)
  })
})

describe('distribution/layout — releaseDir', () => {
  it('finds the release directory one level above the entry and returns its real path', () => {
    writeReleaseDir(join(hostDir, 'releases', 'kobato-1.0.0'), 'kobato', { 'server/cli.js': 'x' })
    const entry = join(hostDir, 'releases', 'kobato-1.0.0', RELEASE_LAYOUT.serverCli)

    expect(releaseDir(entry)).toBe(join(hostDir, 'releases', 'kobato-1.0.0'))
  })

  it('releaseResource() resolves nothing under the test runner (no release above the entry)', () => {
    expect(releaseResource(RELEASE_LAYOUT.client)).toBeNull()
  })

  it('returns null when no manifest sits above the entry (source tree, build/server)', () => {
    mkdirSync(join(hostDir, 'build', 'server'), { recursive: true })
    writeFileSync(join(hostDir, 'build', 'server', 'cli.js'), '')
    expect(releaseDir(join(hostDir, 'build', 'server', 'cli.js'))).toBeNull()
    expect(releaseDir(undefined)).toBeNull()
    expect(releaseDir('')).toBeNull()
  })

  it('stops at an unrelated manifest.json instead of climbing past it', () => {
    mkdirSync(join(hostDir, 'app', 'server'), { recursive: true })
    writeFileSync(join(hostDir, 'app', 'manifest.json'), '{"name":"pwa"}')
    writeReleaseDir(hostDir, 'kobato', { 'server/cli.js': 'x' })
    expect(releaseDir(join(hostDir, 'app', 'server', 'cli.js'))).toBeNull()
  })

  it('does not search deeper than the entry directory and its parent', () => {
    writeReleaseDir(hostDir, 'kobato', { 'a/b/c.js': 'x' })
    expect(releaseDir(join(hostDir, 'a', 'b', 'c.js'))).toBeNull()
  })

  it('reads a manifest back from disk', () => {
    writeReleaseDir(hostDir, 'kobato', { 'server/cli.js': 'x' })
    expect(readReleaseManifest(hostDir)?.files).toHaveLength(1)
    expect(readReleaseManifest(join(hostDir, 'missing'))).toBeNull()
  })
})

describe('distribution/layout — verifyReleaseIntegrity', () => {
  it('reports not-installed without a release directory', async () => {
    expect(await verifyReleaseIntegrity(null)).toEqual({
      dir: null,
      status: 'not-installed',
      version: null,
      target: null,
      issues: [],
    })
  })

  it('passes when every listed file matches its hash', async () => {
    writeReleaseDir(hostDir, 'kobato', { 'server/cli.js': 'cli', 'client/index.html': '<html>' })
    const integrity = await verifyReleaseIntegrity(hostDir)
    expect(integrity).toMatchObject({ status: 'ok', version: '9.9.9', issues: [] })
  })

  it('reports missing and tampered files', async () => {
    writeReleaseDir(hostDir, 'kobato', { 'server/cli.js': 'cli', 'client/index.html': '<html>' })
    writeFileSync(join(hostDir, 'server', 'cli.js'), 'tampered')
    rmSync(join(hostDir, 'client', 'index.html'))
    const integrity = await verifyReleaseIntegrity(hostDir)
    expect(integrity.status).toBe('failed')
    expect(integrity.issues).toEqual(['client/index.html: missing', 'server/cli.js: sha256 mismatch'])
  })

  it('reports files the manifest does not describe', async () => {
    writeReleaseDir(hostDir, 'kobato', { 'server/cli.js': 'cli' }, '1.0.0')
    mkdirSync(join(hostDir, 'node_modules'))
    writeFileSync(join(hostDir, 'node_modules', 'stray.js'), 'export {};')
    const integrity = await verifyReleaseIntegrity(hostDir)
    expect(integrity.status).toBe('failed')
    expect(integrity.issues).toEqual(['node_modules/stray.js: not described by the manifest'])
  })

  it('rejects a manifest whose file paths leave the release', () => {
    expect(
      parseReleaseManifest(
        JSON.stringify({
          layout: 'kobato-release',
          app: 'kobato',
          version: '1.0.0',
          target: 'linux-x64',
          minNodeVersion: '26.0.0',
          files: [{ path: '../escape', sha256: 'a'.repeat(64), size: 1 }],
        }),
      ),
    ).toBeNull()
    expect(
      parseReleaseManifest(
        JSON.stringify({
          layout: 'kobato-release',
          app: 'kobato',
          version: '1.0.0',
          target: 'linux-x64',
          minNodeVersion: '26.0.0',
          files: [{ path: '/etc/passwd', sha256: 'a'.repeat(64), size: 1 }],
        }),
      ),
    ).toBeNull()
  })

  it('fails when the manifest itself is unreadable', async () => {
    mkdirSync(hostDir, { recursive: true })
    writeFileSync(join(hostDir, 'manifest.json'), '{')
    expect(await verifyReleaseIntegrity(hostDir)).toMatchObject({
      status: 'failed',
      issues: ['manifest.json: unreadable'],
    })
  })
})

describe('distribution/layout — node version floor', () => {
  it('compares triples numerically', () => {
    expect(parseVersionTriple('v26.13.1')).toEqual([26, 13, 1])
    expect(parseVersionTriple('8.2.2-dev')).toEqual([8, 2, 2])
    expect(parseVersionTriple('garbage')).toEqual([0, 0, 0])
  })

  it('accepts the floor and newer majors, refuses older', () => {
    expect(satisfiesMinNodeVersion('26.0.0')).toBe(true)
    expect(satisfiesMinNodeVersion('v27.1.0')).toBe(true)
    expect(satisfiesMinNodeVersion('25.9.9')).toBe(false)
    expect(satisfiesMinNodeVersion('26.0.0-rc.1')).toBe(true)
  })

  it('hashes fixture content deterministically', () => {
    expect(sha256('abc')).toHaveLength(64)
  })
})
