import type { ReleaseSource } from '@kobato/pack/instance/release-instance'

import { parseReleaseSources } from '@kobato/pack/dist/sources'
import { fail, writeLine } from '@kobato/pack/instance/process'
import { bootSuiteInstance, stopSuiteInstance } from '@kobato/pack/instance/suite-instance'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import process from 'node:process'

const USAGE = 'Usage: pnpm run dist:browser [--managed] [kobato release dir | tarball] [sayaka release dir | tarball]'
const PLAYWRIGHT_CONFIG = join(REPO_ROOT, 'tools', 'pack', 'playwright.config.ts')
const PLAYWRIGHT_PACKAGE = '@kobato/pack'

function uniquePostSlug() {
  return `browser-journey-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`
}

function runPlaywright(extraEnv: Record<string, string>) {
  const args = ['--filter', PLAYWRIGHT_PACKAGE, 'exec', 'playwright', 'test', '--config', PLAYWRIGHT_CONFIG]
  const grep = process.env.KOBATO_BROWSER_TEST_GREP
  if (grep !== undefined && grep !== '') {
    args.push('--grep', grep)
  }
  const result = spawnSync('pnpm', args, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      KOBATO_BROWSER_POST_SLUG: uniquePostSlug(),
      ...extraEnv,
    },
  })
  if (result.error) {
    throw new Error(`Failed to spawn Playwright: ${result.error.message}`)
  }
  return result.status ?? 1
}

function runExternal(publicBaseUrl: string) {
  const { KOBATO_BROWSER_ADMIN_EMAIL, KOBATO_BROWSER_ADMIN_PASSWORD } = process.env
  if (!KOBATO_BROWSER_ADMIN_EMAIL || !KOBATO_BROWSER_ADMIN_PASSWORD) {
    fail(
      'KOBATO_BROWSER_BASE_URL is set but KOBATO_BROWSER_ADMIN_EMAIL / KOBATO_BROWSER_ADMIN_PASSWORD are missing. ' +
        'Point KOBATO_BROWSER_BASE_URL at the sayaka origin — the journeys sign in and stage one post through the forwarded admin surface.',
    )
  }
  writeLine(`==> browser journeys (external instance ${publicBaseUrl})`)
  console.warn(
    '    the global setup stages one post and resets the general settings baseline on THIS instance — never point this at production',
  )
  return runPlaywright({ KOBATO_BROWSER_BASE_URL: publicBaseUrl })
}

async function runManaged(kobato: ReleaseSource, sayaka: ReleaseSource) {
  writeLine('==> release browser journeys (managed pair boot over the releases + Playwright)')
  const instance = await bootSuiteInstance({
    kobato,
    sayaka,
    adminEmail: 'browser-admin@kobato.local',
    log: writeLine,
  })
  try {
    return runPlaywright({
      KOBATO_BROWSER_BASE_URL: instance.publicBaseUrl,
      KOBATO_BROWSER_ADMIN_EMAIL: instance.adminEmail,
      KOBATO_BROWSER_ADMIN_PASSWORD: instance.adminPassword,
    })
  } finally {
    await stopSuiteInstance(instance)
  }
}

async function main(): Promise<number> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--')
  const managed = args.includes('--managed')
  const positional = args.filter((arg) => arg !== '--managed')
  const externalBaseUrl = process.env.KOBATO_BROWSER_BASE_URL
  if (!managed && externalBaseUrl !== undefined && positional.length === 0) {
    return runExternal(externalBaseUrl.replace(/\/+$/, ''))
  }
  const { sources, rest } = parseReleaseSources(positional)
  if (rest.length > 0) {
    fail(USAGE)
  }
  return runManaged(sources.kobato, sources.sayaka)
}

const status = await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})

writeLine(status === 0 ? '==> release browser: passed' : `==> release browser: failed (Playwright exit ${status})`)
process.exit(status)
