import { chmodSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ManagedInstall } from '../../../../../src/infra/distribution/release-store'

import {
  assertDownloadSize,
  parseSha256Sidecar,
  releaseArchiveName,
  releaseAssetsUrl,
  runSelfUpdate,
} from '../../../../../src/domains/update/pipeline'
import { RELEASE_STORE, openReleaseStore } from '../../../../../src/infra/distribution/release-store'
import { DomainError } from '../../../../../src/infra/http/errors'
import { createServerTranslator } from '../../../../../src/infra/i18n'
import { assertInstance, assertString } from '../../../../utils/assert'
import {
  buildReleaseTarGz,
  buildTarGz,
  releaseEntries,
  sha256,
  writeReleaseDir,
  type ReleaseFiles,
} from '../../../../utils/release-fixture'

const RELEASE_FILES: ReleaseFiles = {
  'server/cli.js': 'export {};',
  'server/index.js': 'export {};',
  'server/process-worker.js': 'export {};',
}

function captureError(fn: () => void): unknown {
  try {
    fn()
    return null
  } catch (error) {
    return error
  }
}

const fetchMock = vi.fn<typeof globalThis.fetch>()

describe('update/pipeline', () => {
  let root: string
  let releasesDir: string
  let install: ManagedInstall

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
    root = realpathSync(mkdtempSync(join(tmpdir(), 'kobato-update-')))
    releasesDir = join(root, 'releases')
    const current = join(releasesDir, 'kobato-1.0.0')
    writeReleaseDir(current, 'kobato', { 'server/cli.js': '1.0.0' }, '1.0.0')
    symlinkSync(join(RELEASE_STORE.releasesDir, 'kobato-1.0.0'), join(root, RELEASE_STORE.currentLink))
    const store = openReleaseStore(current)
    if (store === null) {
      throw new Error('fixture store did not open')
    }
    install = { store, releaseDir: current }
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    chmodSync(releasesDir, 0o755)
    rmSync(root, { recursive: true, force: true })
  })

  function serveUpdate(
    options: {
      archive?: Buffer
      sidecar?: string
      tagName?: string
      assetsBaseUrl?: string
      archiveStatus?: number
      sidecarStatus?: number
    } = {},
  ) {
    const archive = options.archive ?? buildReleaseTarGz('kobato', RELEASE_FILES)
    const archiveName = releaseArchiveName()
    const tagName = options.tagName ?? 'v9.9.9'
    const base = releaseAssetsUrl(tagName, options.assetsBaseUrl)
    const archiveSha = sha256(archive)
    fetchMock.mockImplementation(async (input: unknown) => {
      const url = assertString(input)
      if (url === `${base}/${archiveName}.sha256`) {
        return new Response(options.sidecar ?? `${archiveSha}  ${archiveName}\n`, {
          status: options.sidecarStatus ?? 200,
        })
      }
      if (url === `${base}/${archiveName}`) {
        return new Response(new Uint8Array(archive), { status: options.archiveStatus ?? 200 })
      }
      return new Response('not found', { status: 404 })
    })
    return { base, archiveName, archiveSha }
  }

  function currentTarget(): string {
    return realpathSync(join(root, RELEASE_STORE.currentLink))
  }

  it('downloads, verifies, extracts, activates the new release, and keeps the old one as previous', async () => {
    const { base, archiveName } = serveUpdate()
    const states: string[] = []

    const result = await runSelfUpdate({
      tagName: 'v9.9.9',
      install,
      onState: (state) => states.push(state),
    })

    expect(result).toEqual({ name: 'kobato-9.9.9', version: '9.9.9', releaseDir: join(releasesDir, 'kobato-9.9.9') })
    expect(states).toEqual(['downloading', 'verifying', 'swapping'])
    expect(currentTarget()).toBe(join(releasesDir, 'kobato-9.9.9'))
    expect(readFileSync(join(root, RELEASE_STORE.previousFile), 'utf-8')).toBe('{"name":"kobato-1.0.0"}\n')
    expect(readdirSync(releasesDir).sort()).toEqual(['kobato-1.0.0', 'kobato-9.9.9'])
    expect(readdirSync(join(releasesDir, 'kobato-9.9.9')).sort()).toEqual(['manifest.json', 'server'])

    const urls = fetchMock.mock.calls.map((call) => assertString(call[0]))
    expect(base).toBe('https://github.com/syhily/kobato/releases/download/v9.9.9')
    expect(urls).toEqual([`${base}/${archiveName}`, `${base}/${archiveName}.sha256`])
  })

  it('honours an assets base URL from the release feed', async () => {
    const { base, archiveName } = serveUpdate({ assetsBaseUrl: 'https://mirror.example/releases/download/v9.9.9/' })

    await runSelfUpdate({
      tagName: 'v9.9.9',
      assetsBaseUrl: 'https://mirror.example/releases/download/v9.9.9/',
      install,
    })

    expect(base).toBe('https://mirror.example/releases/download/v9.9.9')
    expect(fetchMock.mock.calls.map((call) => assertString(call[0]))).toEqual([
      `${base}/${archiveName}`,
      `${base}/${archiveName}.sha256`,
    ])
  })

  it('refuses to run outside a managed installation', async () => {
    serveUpdate()

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install: null })).rejects.toMatchObject({
      code: 'FORBIDDEN',
      descriptor: { messageKey: 'update.gate.notManaged' },
    })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(currentTarget()).toBe(join(releasesDir, 'kobato-1.0.0'))
  })

  it('aborts on archive sha256 mismatch without touching the live release', async () => {
    serveUpdate({ sidecar: `${'0'.repeat(64)}  ${releaseArchiveName()}\n` })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.archiveHashMismatch' },
    })

    expect(currentTarget()).toBe(join(releasesDir, 'kobato-1.0.0'))
    expect(readdirSync(releasesDir)).toEqual(['kobato-1.0.0'])
  })

  it('aborts when an extracted file fails its manifest hash', async () => {
    const entries = releaseEntries('kobato', RELEASE_FILES)
    entries[1] = { ...entries[1]!, data: 'tampered' }
    serveUpdate({ archive: buildTarGz(entries) })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.contentsHashMismatch' },
    })

    expect(currentTarget()).toBe(join(releasesDir, 'kobato-1.0.0'))
    expect(readdirSync(releasesDir)).toEqual(['kobato-1.0.0'])
  })

  it('aborts when the package targets another platform', async () => {
    const other = `${process.platform === 'linux' ? 'darwin' : 'linux'}-x64`
    serveUpdate({ archive: buildReleaseTarGz('kobato', RELEASE_FILES, { manifest: { target: other } }) })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: {
        messageKey: 'update.error.targetMismatch',
        params: { target: other, current: `${process.platform}-${process.arch}` },
      },
    })
    expect(currentTarget()).toBe(join(releasesDir, 'kobato-1.0.0'))
  })

  it('aborts when the package carries no kobato release manifest', async () => {
    serveUpdate({ archive: buildReleaseTarGz('sayaka', RELEASE_FILES) })
    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.releaseInvalid' },
    })

    fetchMock.mockReset()
    serveUpdate({ archive: buildTarGz([{ path: 'kobato-9.9.9/server/cli.js', data: 'x' }]) })
    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.releaseInvalid' },
    })
    expect(currentTarget()).toBe(join(releasesDir, 'kobato-1.0.0'))
  })

  it('aborts when the package needs a newer Node.js than this machine runs', async () => {
    serveUpdate({ archive: buildReleaseTarGz('kobato', RELEASE_FILES, { manifest: { minNodeVersion: '99.0.0' } }) })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: {
        messageKey: 'update.error.nodeTooOld',
        params: { required: '99.0.0', current: process.versions.node },
      },
    })
    expect(readdirSync(releasesDir)).toEqual(['kobato-1.0.0'])
  })

  it('aborts when the archive carries a file the manifest does not describe', async () => {
    const entries = releaseEntries('kobato', RELEASE_FILES)
    entries.splice(entries.length - 1, 0, { path: 'kobato-9.9.9/node_modules/evil.js', data: 'export {};' })
    serveUpdate({ archive: buildTarGz(entries) })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.contentsHashMismatch' },
    })
    expect(readdirSync(releasesDir)).toEqual(['kobato-1.0.0'])
  })

  it('aborts when the manifest describes a path outside the release', async () => {
    const files: ReleaseFiles = { 'server/cli.js': 'x' }
    const archive = buildTarGz([
      ...releaseEntries('kobato', files).slice(0, -1),
      {
        path: 'kobato-9.9.9/manifest.json',
        data: JSON.stringify({
          layout: 'kobato-release',
          app: 'kobato',
          version: '9.9.9',
          target: `${process.platform}-${process.arch}`,
          minNodeVersion: '26.0.0',
          files: [{ path: '../escape', sha256: 'a'.repeat(64), size: 1 }],
        }),
      },
    ])
    serveUpdate({ archive })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.releaseInvalid' },
    })
  })

  it('aborts when the package is the release already running', async () => {
    serveUpdate({ archive: buildReleaseTarGz('kobato', RELEASE_FILES, { manifest: { version: '1.0.0' } }) })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.alreadyLatest' },
    })
    expect(readdirSync(releasesDir)).toEqual(['kobato-1.0.0'])
  })

  it('aborts on a corrupt archive without touching the live release', async () => {
    serveUpdate({ archive: Buffer.from('not-a-gzip-archive') })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.extractFailed' },
    })

    expect(currentTarget()).toBe(join(releasesDir, 'kobato-1.0.0'))
    expect(readdirSync(releasesDir)).toEqual(['kobato-1.0.0'])
  })

  it('aborts on download HTTP failure without touching the live release', async () => {
    serveUpdate({ archiveStatus: 404 })

    const error = await runSelfUpdate({ tagName: 'v9.9.9', install }).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(DomainError)
    expect(assertInstance(error, DomainError).code).toBe('INTERNAL_SERVER_ERROR')
    expect(assertInstance(error, DomainError).descriptor).toEqual(
      expect.objectContaining({
        messageKey: 'update.error.downloadFailed',
        params: { status: 404 },
        fallbackMessage: 'Downloading the update package failed (HTTP 404)',
      }),
    )
    expect(assertInstance(error, DomainError).message).not.toMatch(/[\u3400-\u4DBF\u4E00-\u9FFF]/)

    expect(currentTarget()).toBe(join(releasesDir, 'kobato-1.0.0'))
    expect(readdirSync(releasesDir)).toEqual(['kobato-1.0.0'])
  })

  it('parses the sha256 sidecar format produced by the release workflow', () => {
    const hash = 'a'.repeat(64)
    expect(parseSha256Sidecar(`${hash}  kobato-linux-x64.tar.gz\n`)).toBe(hash)
    expect(parseSha256Sidecar(`${hash} kobato-linux-arm64.tar.gz`)).toBe(hash)
    expect(parseSha256Sidecar(`${hash.toUpperCase()}  kobato-linux-x64.tar.gz`)).toBe(hash)
  })

  it('rejects malformed sha256 sidecars', () => {
    const malformed = captureError(() => parseSha256Sidecar('not-a-hash  kobato'))
    expect(assertInstance(malformed, DomainError).descriptor).toMatchObject({
      messageKey: 'update.error.sidecarInvalid',
    })
    const empty = captureError(() => parseSha256Sidecar(''))
    expect(assertInstance(empty, DomainError).descriptor).toMatchObject({ messageKey: 'update.error.sidecarInvalid' })
  })

  it('reports a served sidecar that does not parse as a descriptor, not raw prose', async () => {
    serveUpdate({ sidecar: 'garbage\n' })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.sidecarInvalid' },
    })
    expect(currentTarget()).toBe(join(releasesDir, 'kobato-1.0.0'))
  })

  it('reports a sidecar download HTTP failure with its status', async () => {
    serveUpdate({ sidecarStatus: 502 })

    await expect(runSelfUpdate({ tagName: 'v9.9.9', install })).rejects.toMatchObject({
      descriptor: { messageKey: 'update.error.sidecarDownloadFailed', params: { status: 502 } },
    })
    expect(currentTarget()).toBe(join(releasesDir, 'kobato-1.0.0'))
  })

  it('size cap: reports the descriptor with the formatted ceiling', () => {
    const error = captureError(() => assertDownloadSize(101, 100))
    expect(assertInstance(error, DomainError).descriptor).toMatchObject({
      messageKey: 'update.error.packageTooLarge',
      params: { max: '100 bytes' },
    })
    expect(() => assertDownloadSize(4 * 1024 * 1024, 4 * 1024 * 1024)).not.toThrow()
    try {
      assertDownloadSize(512 * 1024 * 1024 + 1)
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError)
      expect(assertInstance(error, DomainError).descriptor).toMatchObject({
        messageKey: 'update.error.packageTooLarge',
        params: { max: '512 MB' },
      })
      expect(assertInstance(error, DomainError).message).toBe(
        createServerTranslator('en-US').format('update.error.packageTooLarge', { max: '512 MB' }),
      )
      expect(assertInstance(error, DomainError).message).not.toMatch(/[\u3400-\u4DBF\u4E00-\u9FFF]/)
    }
  })

  it('reads an archive whose top-level directory carries an unrelated version string', async () => {
    serveUpdate({ archive: buildReleaseTarGz('kobato', RELEASE_FILES, { topLevelDir: 'kobato-v9.9.9' }) })

    const result = await runSelfUpdate({ tagName: 'v9.9.9', install })

    expect(result.name).toBe('kobato-9.9.9')
    expect(currentTarget()).toBe(join(releasesDir, 'kobato-9.9.9'))
  })
})
