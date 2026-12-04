import { runInstallLeg } from '@kobato/pack/dist/install-leg'
import { describeSource, parseReleaseSources } from '@kobato/pack/dist/sources'
import { fail, writeLine } from '@kobato/pack/instance/process'
import { readConvergedConfig } from '@kobato/pack/instance/seed'
import { bootSuiteInstance, stopSuiteInstance } from '@kobato/pack/instance/suite-instance'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import process from 'node:process'

interface SuiteResult {
  label: string
  status: number
}

function runVitest(configPath: string, env: Record<string, string>, label: string): SuiteResult {
  writeLine(`==> vitest run (${label})`)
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
  return { label, status: result.status ?? 1 }
}

async function main(): Promise<number> {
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
  const results: SuiteResult[] = []
  try {
    const converged = await readConvergedConfig(join(instance.dirs.root, 'kobato.config.json'))
    if (converged.database !== instance.databases.database) {
      throw new Error(
        `config file did not converge: storage.database is ${converged.database}, expected ${instance.databases.database}`,
      )
    }
    writeLine('    config file converged (env written back)')

    const env = {
      baseUrl: instance.baseUrl,
      publicBaseUrl: instance.publicBaseUrl,
      adminEmail: instance.adminEmail,
      adminPassword: instance.adminPassword,
      database: instance.databases.database,
    }
    results.push(runVitest('apps/kobato/tests/e2e/vitest.config.ts', env, 'tests/e2e (kobato)'))
    results.push(runVitest('apps/sayaka/tests/e2e/vitest.config.ts', env, 'tests/e2e (sayaka public)'))
  } finally {
    await stopSuiteInstance(instance)
  }

  const failed = results.filter((result) => result.status !== 0)
  if (failed.length === 0) {
    writeLine('==> release e2e: passed')
  } else {
    writeLine(`==> release e2e: failed (${failed.map((result) => `${result.label} exit ${result.status}`).join(', ')})`)
  }

  const leg = await runInstallLeg(sources).catch((error: unknown) => {
    writeLine(`==> install leg: failed — ${error instanceof Error ? error.message : String(error)}`)
    return { failed: true }
  })
  return failed.length === 0 && !('failed' in leg) ? 0 : 1
}

process.exit(
  await main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error))
    return 1
  }),
)
