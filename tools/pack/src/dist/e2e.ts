import type { CheckResult } from '@kobato/pack/instance/check'

import { runInstallLeg } from '@kobato/pack/dist/install-leg'
import { describeSource, parseReleaseSources } from '@kobato/pack/dist/sources'
import { createCheckRunner } from '@kobato/pack/instance/check'
import { fail, runEntry, writeLine } from '@kobato/pack/instance/process'
import { readConvergedConfig } from '@kobato/pack/instance/seed'
import { runSmokeSuite } from '@kobato/pack/instance/smoke-suite'
import { bootSuiteInstance, stopSuiteInstance } from '@kobato/pack/instance/suite-instance'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import process from 'node:process'

const results: CheckResult[] = []
const { check } = createCheckRunner({ results, write: writeLine })

interface SuiteEnv {
  baseUrl: string
  publicBaseUrl: string
  adminEmail: string
  adminPassword: string
  database: string
}

function runVitest(configPath: string, env: SuiteEnv): void {
  const result = spawnSync('pnpm', ['exec', 'vitest', 'run', '--config', configPath], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      KOBATO_E2E_BASE_URL: env.baseUrl,
      KOBATO_E2E_PUBLIC_URL: env.publicBaseUrl,
      KOBATO_E2E_ADMIN_EMAIL: env.adminEmail,
      KOBATO_E2E_ADMIN_PASSWORD: env.adminPassword,
      KOBATO_E2E_DATABASE: env.database,
    },
  })
  if (result.error) {
    throw new Error(`Failed to spawn vitest: ${result.error.message}`)
  }
  if ((result.status ?? 1) !== 0) {
    throw new Error(`vitest exited ${result.status ?? 1}`)
  }
}

async function main(): Promise<void> {
  const { sources, rest } = parseReleaseSources(process.argv.slice(2))
  if (rest.length > 0) {
    fail('Usage: pnpm run dist:e2e [kobato release dir | tarball] [sayaka release dir | tarball]')
  }

  writeLine('==> release e2e (managed pair over the releases + tests/e2e)')
  writeLine(`    kobato:   ${describeSource(sources.kobato)}`)
  writeLine(`    sayaka:   ${describeSource(sources.sayaka)}`)
  const instance = await bootSuiteInstance({
    kobato: sources.kobato,
    sayaka: sources.sayaka,
    adminEmail: 'e2e-admin@kobato.local',
    log: writeLine,
  })
  await runSmokeSuite({
    title: 'release e2e',
    results,
    tempRoot: instance.dirs.root,
    failLogLine: `    logs: ${instance.serverLogPath} / ${instance.sayakaLogPath}`,
    run: async (ledger) => {
      ledger.track(() => stopSuiteInstance(instance, { removeRoot: false, write: writeLine }))

      const converged = await readConvergedConfig(join(instance.dirs.root, 'kobato.config.json'))
      if (converged.database !== instance.databases.database) {
        throw new Error(
          `config file did not converge: storage.database is ${converged.database}, expected ${instance.databases.database}`,
        )
      }
      writeLine('    config file converged (env written back)')

      const env: SuiteEnv = {
        baseUrl: instance.baseUrl,
        publicBaseUrl: instance.publicBaseUrl,
        adminEmail: instance.adminEmail,
        adminPassword: instance.adminPassword,
        database: instance.databases.database,
      }
      await check('tests/e2e (kobato)', () => {
        writeLine('==> vitest run (tests/e2e (kobato))')
        runVitest('apps/kobato/tests/e2e/vitest.config.ts', env)
      })
      await check('tests/e2e (sayaka public)', () => {
        writeLine('==> vitest run (tests/e2e (sayaka public))')
        runVitest('apps/sayaka/tests/e2e/vitest.config.ts', env)
      })
      await check('install leg (systemd)', async () => {
        const leg = await runInstallLeg(sources)
        return leg.skipped === null ? 'fresh install, upgrade, and rollback verified' : `skipped: ${leg.skipped}`
      })
    },
  })
}

await runEntry(main)
