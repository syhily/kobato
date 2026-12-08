import type { CommandOutcome, ExitOutcome } from '@kobato/pack/instance/process'
import type { BootedServer } from '@kobato/pack/instance/server-process'
import type { SmokeDatabases, TempDirs } from '@kobato/pack/instance/temp'
import type { ReleaseApp, ReleaseManifest } from '@kobato/server/infra/distribution/layout'

import { fail, pickFreePort, raceChildExit, runCommand, scrubbedParentEnv } from '@kobato/pack/instance/process'
import { bootServerProcess } from '@kobato/pack/instance/server-process'
import {
  RELEASE_LAYOUT,
  RELEASE_LAYOUT_ID,
  readReleaseManifest,
  releaseTarget,
  sha256File,
} from '@kobato/server/infra/distribution/layout'
import { extractTarGz } from '@kobato/server/infra/distribution/tarball'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import z from 'zod'

export const RELEASE_ARCHIVE_SUFFIX = '.tar.gz'

export function releaseArchiveName(app: ReleaseApp): string {
  return `${app}-${releaseTarget()}${RELEASE_ARCHIVE_SUFFIX}`
}

export function releaseLauncherPath(releaseDir: string, app: ReleaseApp): string {
  return join(releaseDir, 'bin', app)
}

export function releaseServerEntry(releaseDir: string, app: ReleaseApp): string {
  return join(releaseDir, app === 'kobato' ? RELEASE_LAYOUT.serverCli : RELEASE_LAYOUT.serverEntry)
}

export function kobatoServerEntry(releaseDir: string): string {
  return join(releaseDir, RELEASE_LAYOUT.serverCli)
}

export interface SmokeServer extends BootedServer {
  healthResponse: Response | null
  releaseDir: string
}

export function releaseInstanceEnv(dirs: TempDirs, databases: SmokeDatabases): Record<string, string> {
  return {
    storage__database: databases.database,
    storage__analyticsDatabase: databases.analytics,
    security__sessionSecret: randomBytes(32).toString('hex'),
    security__encryptionKey: randomBytes(32).toString('hex'),
    storage__data: dirs.data,
    NODE_ENV: 'production',
  }
}

export function sayakaInstanceEnv(kobatoOrigin: string, sayakaPort: number): Record<string, string> {
  return {
    SAYAKA_HOST: '127.0.0.1',
    SAYAKA_PORT: String(sayakaPort),
    SAYAKA_KOBATO_RPC_URL: `${kobatoOrigin}/rpc`,
    NODE_ENV: 'production',
  }
}

export type ReleaseSource = { tarball: string } | { dir: string }

export interface PreparedRelease {
  releaseDir: string
  manifest: ReleaseManifest
}

export async function ensureRelease(dir: string, app: ReleaseApp): Promise<ReleaseManifest> {
  const manifest = readReleaseManifest(dir)
  if (manifest === null || manifest.app !== app || manifest.layout !== RELEASE_LAYOUT_ID) {
    fail(`${dir} is not a ${app} release (no ${RELEASE_LAYOUT.manifest} with layout ${RELEASE_LAYOUT_ID})`)
  }
  return manifest
}

export async function extractReleaseTarball(tarball: string, destRoot: string): Promise<string> {
  const info = await stat(tarball).catch(() => null)
  if (info === null) {
    fail(`release archive not found at ${tarball}. Run pnpm run dist:build first.`)
  }
  const extractDir = join(destRoot, 'extracted')
  await mkdir(extractDir, { recursive: true })
  await extractTarGz(tarball, extractDir, { stripComponents: 1 })
  return realpath(extractDir)
}

export async function prepareRelease(
  source: ReleaseSource,
  app: ReleaseApp,
  extractRoot: string,
): Promise<PreparedRelease> {
  const releaseDir =
    'tarball' in source ? await extractReleaseTarball(source.tarball, join(extractRoot, app)) : source.dir
  return { releaseDir, manifest: await ensureRelease(releaseDir, app) }
}

export async function verifyTarballSidecar(tarball: string): Promise<string> {
  const digest = await sha256File(tarball)
  if (digest === null) {
    fail(`could not hash ${tarball}`)
  }
  const sidecarText = await readFile(`${tarball}.sha256`, 'utf-8')
  const sidecar = sidecarText.trim().split(/\s+/)[0]
  if (sidecar !== digest) {
    fail(`checksum mismatch for ${tarball}: sidecar ${sidecar}, archive ${digest}`)
  }
  return digest
}

const RELEASE_COMMAND_TIMEOUT_MS = 120_000

export function runLauncher(releaseDir: string, app: ReleaseApp, args: readonly string[] = []): CommandOutcome {
  return runCommand('sh', [releaseLauncherPath(releaseDir, app), ...args], {
    timeoutMs: RELEASE_COMMAND_TIMEOUT_MS,
    env: { ...scrubbedParentEnv(), NODE_ENV: 'production' },
    capture: true,
    allowFailure: true,
  })
}

const doctorReportSchema = z.object({
  version: z.string().trim(),
  distribution: z.object({
    integrity: z.string().trim(),
    version: z.string().trim().nullable(),
    releaseDir: z.string().trim().nullable(),
  }),
  natives: z.object({ ok: z.boolean() }),
  intl: z.object({ ok: z.boolean() }),
  config: z.object({ ok: z.boolean() }),
})

export type DoctorReportSummary = z.output<typeof doctorReportSchema>

export function runDoctor(
  releaseDir: string,
  options: { configPath: string; cwd: string; env: Record<string, string> },
): DoctorReportSummary {
  const outcome = runCommand(
    process.execPath,
    [kobatoServerEntry(releaseDir), 'doctor', '--json', '--config', options.configPath],
    {
      cwd: options.cwd,
      env: { ...scrubbedParentEnv(), ...options.env },
      timeoutMs: RELEASE_COMMAND_TIMEOUT_MS,
      capture: true,
    },
  )
  const parsed = doctorReportSchema.safeParse(JSON.parse(outcome.stdout))
  if (!parsed.success) {
    fail(`doctor printed an unexpected report: ${parsed.error.message}`)
  }
  return parsed.data
}

export interface BootServerOptions {
  port?: number
}

export async function bootServer(
  releaseDir: string,
  dirs: TempDirs,
  env: Record<string, string>,
  logPath: string,
  options: BootServerOptions = {},
): Promise<SmokeServer> {
  const port = options.port ?? (await pickFreePort())
  const booted = await bootServerProcess({
    command: process.execPath,
    args: [kobatoServerEntry(releaseDir), '--config', join(dirs.root, 'kobato.config.json')],
    cwd: dirs.cwd,
    env: { ...scrubbedParentEnv(), ...env, server__port: String(port) },
    port,
    logPath,
    flags: 'w',
  })
  return { ...booted, healthResponse: null, releaseDir }
}

export interface BootSayakaServerOptions {
  cwd?: string
}

export async function bootSayakaServer(
  releaseDir: string,
  env: Record<string, string>,
  logPath: string,
  options: BootSayakaServerOptions = {},
): Promise<SmokeServer> {
  const port = Number(env.SAYAKA_PORT)
  if (!Number.isInteger(port) || port <= 0) {
    fail(`sayaka needs SAYAKA_PORT in its environment, got ${env.SAYAKA_PORT}`)
  }
  const booted = await bootServerProcess({
    command: process.execPath,
    args: [releaseServerEntry(releaseDir, 'sayaka')],
    cwd: options.cwd ?? process.cwd(),
    env: { ...scrubbedParentEnv(), ...env },
    port,
    logPath,
    flags: 'w',
  })
  return { ...booted, healthResponse: null, releaseDir }
}

export function waitForExit(server: SmokeServer, timeoutMs: number): Promise<ExitOutcome> {
  return raceChildExit(server.child, server.exitState, timeoutMs)
}
