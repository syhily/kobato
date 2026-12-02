import type { ReleaseApp } from '@kobato/server/infra/distribution/layout'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { fail, writeLine } from '@kobato/pack/instance/process'
import { prepareRelease, type ReleaseSource } from '@kobato/pack/instance/release-instance'
import { RELEASE_STORE } from '@kobato/server/infra/distribution/release-store'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const KOBATO_PORT = 4391
const SAYAKA_PORT = 4392
const SERVICE_USER = 'kobato-install-leg'
const ACTIVE_TIMEOUT_MS = 90_000
const POLL_MS = 500
const RESTAMPED_VERSION = '9.9.9'

export interface InstallLegResult {
  skipped: string | null
}

export function installLegSkipReason(): string | null {
  if (process.platform !== 'linux') {
    return `not Linux (${process.platform})`
  }
  if (!existsSync('/run/systemd/system')) {
    return 'systemd is not running'
  }
  const probe = spawnSync('sudo', ['-n', 'true'], { encoding: 'utf-8' })
  if (probe.status !== 0) {
    return 'passwordless sudo is unavailable'
  }
  return null
}

function run(command: string, args: string[], options: { allowFailure?: boolean } = {}): string {
  const result = spawnSync(command, args, { encoding: 'utf-8', timeout: 180_000 })
  if (result.error) {
    if (options.allowFailure) {
      return ''
    }
    fail(`${command} ${args.join(' ')} failed to run: ${result.error.message}`)
  }
  if (result.status !== 0 && !options.allowFailure) {
    fail(`${command} ${args.join(' ')} exited ${result.status}:\n${result.stdout}\n${result.stderr}`)
  }
  return `${result.stdout ?? ''}${result.stderr ?? ''}`
}

function rootCommandPath(command: string): string {
  return sudo(['sh', '-c', `command -v "${command}"`]).trim()
}

function sudo(args: string[], options: { allowFailure?: boolean } = {}): string {
  return run('sudo', ['-n', ...args], options)
}

async function waitUntil(label: string, probe: () => string | null | Promise<string | null>): Promise<string> {
  const deadline = Date.now() + ACTIVE_TIMEOUT_MS
  let last: string | null = null
  while (Date.now() < deadline) {
    last = await probe()
    if (last !== null) {
      return last
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
  throw new Error(`${label} did not become ready within ${ACTIVE_TIMEOUT_MS / 1000}s (last: ${last ?? 'nothing'})`)
}

function serviceActive(service: string): string | null {
  const status = spawnSync('systemctl', ['is-active', service], { encoding: 'utf-8' })
  return status.status === 0 && status.stdout.trim() === 'active' ? 'active' : null
}

async function httpStatus(url: string, expected: number): Promise<string | null> {
  try {
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(2_000) })
    return res.status === expected ? String(res.status) : null
  } catch {
    return null
  }
}

async function restamp(source: string, dest: string, version: string): Promise<void> {
  await cp(source, dest, { recursive: true, dereference: true })
  const manifestPath = join(dest, 'manifest.json')
  const manifest: unknown = JSON.parse(await readFile(manifestPath, 'utf-8'))
  if (typeof manifest !== 'object' || manifest === null) {
    fail(`${manifestPath} is not an object`)
  }
  const stamped = { ...unsafeCast<Record<string, unknown>>(manifest), version }
  await writeFile(manifestPath, `${JSON.stringify(stamped, null, 2)}\n`)
}

export async function runInstallLeg(sources: {
  kobato: ReleaseSource
  sayaka: ReleaseSource
}): Promise<InstallLegResult> {
  const skip = installLegSkipReason()
  if (skip !== null) {
    writeLine(`==> install leg: skipped (${skip})`)
    return { skipped: skip }
  }
  const root = join('/var/lib', `kobato-install-leg-${randomUUID()}`)
  sudo(['install', '-d', '-o', run('id', ['-un']).trim(), '-g', run('id', ['-gn']).trim(), '-m', '755', root])
  const kobatoPrefix = join(root, 'kobato')
  const sayakaPrefix = join(root, 'sayaka')
  const kobatoConfig = join(root, 'etc-kobato')
  const sayakaConfig = join(root, 'etc-sayaka')
  const dataDir = join(root, 'data')
  const uninstallArgs = (app: ReleaseApp) => {
    const base = [
      '--prefix',
      app === 'kobato' ? kobatoPrefix : sayakaPrefix,
      '--config-dir',
      app === 'kobato' ? kobatoConfig : sayakaConfig,
    ]
    return app === 'kobato' ? [...base, '--data-dir', dataDir, '--purge'] : [...base, '--purge']
  }
  const kobatoOptions = [
    '--prefix',
    kobatoPrefix,
    '--config-dir',
    kobatoConfig,
    '--data-dir',
    dataDir,
    '--port',
    String(KOBATO_PORT),
    '--service-user',
    SERVICE_USER,
  ]
  const sayakaOptions = [
    '--prefix',
    sayakaPrefix,
    '--config-dir',
    sayakaConfig,
    '--port',
    String(SAYAKA_PORT),
    '--kobato-rpc-url',
    `http://127.0.0.1:${KOBATO_PORT}/rpc`,
    '--service-user',
    SERVICE_USER,
  ]

  try {
    const kobato = await prepareRelease(sources.kobato, 'kobato', join(root, 'extracted'))
    const sayaka = await prepareRelease(sources.sayaka, 'sayaka', join(root, 'extracted'))
    writeLine(`==> install leg (systemd): kobato ${kobato.manifest.version} from ${kobato.releaseDir}`)

    sudo(['sh', join(kobato.releaseDir, 'scripts', 'uninstall.sh'), ...uninstallArgs('kobato')], { allowFailure: true })
    sudo(['sh', join(sayaka.releaseDir, 'scripts', 'uninstall.sh'), ...uninstallArgs('sayaka')], { allowFailure: true })

    sudo(['sh', join(kobato.releaseDir, 'scripts', 'install.sh'), ...kobatoOptions])
    sudo(['sh', join(sayaka.releaseDir, 'scripts', 'install.sh'), ...sayakaOptions])
    await waitUntil('kobato.service', () => serviceActive('kobato.service'))
    await waitUntil('sayaka.service', () => serviceActive('sayaka.service'))
    await waitUntil('kobato /health', () => httpStatus(`http://127.0.0.1:${KOBATO_PORT}/health`, 303))
    await waitUntil('sayaka /', () => httpStatus(`http://127.0.0.1:${SAYAKA_PORT}/`, 303))
    writeLine('    fresh install: both services active behind the install gate')

    const currentLink = join(kobatoPrefix, RELEASE_STORE.currentLink)
    const firstTarget = run('readlink', [currentLink]).trim()
    const systemctlBin = rootCommandPath('systemctl')
    const sudoers = sudo(['cat', '/etc/sudoers.d/kobato']).trim()
    if (sudoers !== `${SERVICE_USER} ALL=(root) NOPASSWD: ${systemctlBin} restart kobato.service`) {
      fail(`unexpected sudoers rule: ${sudoers}`)
    }
    const launcher = run('/usr/local/bin/kobato', ['--version']).trim()
    if (launcher !== `kobato ${kobato.manifest.version}`) {
      fail(`/usr/local/bin/kobato --version printed ${launcher}`)
    }
    const rendered = sudo(['cat', '/etc/systemd/system/kobato.service'])
    if (!rendered.includes(`ExecStart=${rootCommandPath('node')} ${kobatoPrefix}/current/server/cli.js`)) {
      fail(`unexpected ExecStart in the rendered unit:\n${rendered}`)
    }
    writeLine('    sudoers rule, command symlink, and rendered unit verified')

    const upgradedDir = join(root, `kobato-${RESTAMPED_VERSION}`)
    await restamp(kobato.releaseDir, upgradedDir, RESTAMPED_VERSION)
    sudo(['sh', join(upgradedDir, 'scripts', 'install.sh'), ...kobatoOptions])
    await waitUntil('kobato.service after the upgrade', () => serviceActive('kobato.service'))
    const secondTarget = run('readlink', [currentLink]).trim()
    if (secondTarget !== `${RELEASE_STORE.releasesDir}/kobato-${RESTAMPED_VERSION}`) {
      fail(`current points at ${secondTarget} after the upgrade`)
    }
    const previousText = await readFile(join(kobatoPrefix, RELEASE_STORE.previousFile), 'utf-8')
    const previous = previousText.trim()
    if (previous !== JSON.stringify({ name: firstTarget.slice(RELEASE_STORE.releasesDir.length + 1) })) {
      fail(`unexpected previous record: ${previous}`)
    }
    writeLine(`    upgrade: current → ${secondTarget}, previous recorded`)

    const nodeBin = rootCommandPath('node')
    const rollback = sudo([
      '-u',
      SERVICE_USER,
      nodeBin,
      join(kobatoPrefix, RELEASE_STORE.currentLink, 'server', 'cli.js'),
      'rollback',
    ])
    if (!rollback.includes('Rolled back kobato')) {
      fail(`rollback printed ${JSON.stringify(rollback)}`)
    }
    const rolledBack = run('readlink', [currentLink]).trim()
    if (rolledBack !== firstTarget) {
      fail(`current points at ${rolledBack} after the rollback, expected ${firstTarget}`)
    }
    sudo(['systemctl', 'restart', 'kobato.service'])
    await waitUntil('kobato.service after the rollback', () => serviceActive('kobato.service'))
    await waitUntil('kobato /health after the rollback', () =>
      httpStatus(`http://127.0.0.1:${KOBATO_PORT}/health`, 303),
    )
    writeLine('    rollback: current → the previous release, service active again')

    sudo(['sh', join(upgradedDir, 'scripts', 'uninstall.sh'), ...uninstallArgs('kobato')])
    sudo(['sh', join(sayaka.releaseDir, 'scripts', 'uninstall.sh'), ...uninstallArgs('sayaka')])
    if (serviceActive('kobato.service') !== null || serviceActive('sayaka.service') !== null) {
      fail('a service is still active after uninstall')
    }
    if (existsSync('/usr/local/bin/kobato') || existsSync('/usr/local/bin/sayaka')) {
      fail('the command symlinks survived the uninstall')
    }
    if (existsSync(kobatoPrefix) || existsSync(kobatoConfig) || existsSync(dataDir)) {
      fail('--purge left the release store, the configuration, or the data behind')
    }
    writeLine('==> install leg: passed')
    return { skipped: null }
  } finally {
    sudo(['systemctl', 'stop', 'kobato.service'], { allowFailure: true })
    sudo(['systemctl', 'stop', 'sayaka.service'], { allowFailure: true })
    sudo(['rm', '-rf', root], { allowFailure: true })
  }
}
