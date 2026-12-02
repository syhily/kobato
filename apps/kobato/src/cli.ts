import '@kobato/server/infra/distribution/native-require'
import { APP_VERSION } from '@kobato/server/infra/app-identity'

const USAGE = `kobato — self-hosted blog CMS

Usage:
  kobato                   Start the server (see configuration below)
  kobato --version, -v     Print the version and exit
  kobato --help, -h        Print this help and exit
  kobato doctor [--json]   Print an aggregated diagnostic report: version,
                           Node.js, release integrity, native libraries
                           (sharp, @napi-rs/canvas, DuckDB, fonts), Intl
                           data, configuration validation, and self-update
                           readiness. Exits 1 when a check fails.
  kobato rollback          Point the installation back at the previous
                           release (one installed through install.sh), then
                           restart the service to run it, e.g.
                           sudo systemctl restart kobato
  kobato --smoke-natives   Load the native packages, run a tiny render and a
                           tiny aggregate, and exit
  kobato --smoke-worker    Round-trip a real sharp job through the
                           worker_threads image pool and exit. Requires the
                           full configuration (validated, never connected to).
  kobato --smoke-intl      Verify the Intl data on all four UI locales:
                           supportedLocalesOf plus real DateTimeFormat /
                           RelativeTimeFormat / DisplayNames / PluralRules /
                           ListFormat / Collator output. No config, no
                           database. Exits 1 on failure.

Configuration:
  --config, -c <path>      Config file to use. Resolution order without it:
                           $KOBATO_CONFIG_FILE, then ./kobato.config.json, then
                           ~/.config/kobato.config.json. The file is created
                           with defaults when missing.
  Environment variables    Override config values and are written back into
                           the file. Names follow the nested path with a
                           double underscore, e.g.:
                             storage.database       → storage__database
                             security.sessionSecret → security__sessionSecret
                             security.encryptionKey → security__encryptionKey
                             storage.data           → storage__data

Optional environment variables:
  KOBATO_SERVICES          systemd units the self-update restarts after
                           activating a release (the unit install.sh writes
                           sets it), e.g. "kobato.service"
  KOBATO_UPDATE_FEED       URL of a JSON release feed { tagName, htmlUrl,
                           assetsBaseUrl } that replaces the GitHub
                           latest-release lookup (mirrors); assetsBaseUrl is
                           the directory holding that release's archives
`

const COMMAND_FLAGS = [
  'doctor',
  'rollback',
  '--smoke-natives',
  '--smoke-worker',
  '--smoke-intl',
  '--doctor-config-probe',
] as const

const argv = process.argv.slice(2)
const args = new Set(argv)

function hasAny(...flags: string[]): boolean {
  return flags.some((flag) => args.has(flag))
}

async function probeConfig(): Promise<{ ok: boolean; issues: string[] }> {
  const { parseConfigArg } = await import('@kobato/server/infra/config-arg')
  const { spawnSync } = await import('node:child_process')
  const { parseProbeIssues } = await import('@kobato/server/infra/distribution/doctor-report')
  const explicit = parseConfigArg(argv)
  const forward = explicit !== undefined ? ['--config', explicit] : []
  const entry = process.argv[1] ?? ''
  const res = spawnSync(process.execPath, [entry, '--doctor-config-probe', ...forward], {
    encoding: 'utf-8',
    timeout: 30_000,
  })
  if (res.status === 0) {
    return { ok: true, issues: [] }
  }
  return { ok: false, issues: parseProbeIssues(res.stderr ?? '') }
}

async function runDoctor(json: boolean): Promise<number> {
  const [{ collectDoctorReport, doctorOk, formatDoctorText }, layout, gate, probes] = await Promise.all([
    import('@kobato/server/infra/distribution/doctor-report'),
    import('@kobato/server/infra/distribution/layout'),
    import('@kobato/server/infra/distribution/self-update-gate'),
    import('@kobato/server/infra/distribution/probes'),
  ])
  const integrity = await layout.verifyReleaseIntegrity()
  const report = await collectDoctorReport({
    version: APP_VERSION,
    distribution: {
      releaseDir: integrity.dir,
      version: integrity.version,
      target: integrity.target,
      integrity: integrity.status,
      issues: integrity.issues,
    },
    checkNatives: probes.checkNatives,
    evaluateGate: gate.evaluateSelfUpdateGate,
    probeConfig,
  })
  process.stdout.write(json ? `${JSON.stringify(report, null, 2)}\n` : formatDoctorText(report))
  return doctorOk(report) ? 0 : 1
}

async function runRollback(): Promise<number> {
  const { managedInstall, rollbackRelease } = await import('@kobato/server/infra/distribution/release-store')
  const managed = managedInstall()
  if (managed === null) {
    process.stderr.write(
      'kobato rollback: no managed installation found — run this command from a release installed through install.sh\n',
    )
    return 1
  }
  const result = await rollbackRelease(managed.store)
  process.stdout.write(
    `Rolled back kobato ${result.leftVersion ?? result.leftName ?? 'unknown'} → ${result.rolledBackTo}. ` +
      'Restart the service to run the restored release (e.g. sudo systemctl restart kobato).\n',
  )
  return 0
}

async function run(): Promise<number> {
  if (args.has('--doctor-config-probe')) {
    await import('@kobato/server/infra/config')
    return 0
  }
  if (args.has('--smoke-intl')) {
    const { runIntlProbe } = await import('@kobato/server/infra/distribution/intl-probe')
    runIntlProbe()
    return 0
  }
  if (args.has('--smoke-natives')) {
    const { checkNatives } = await import('@kobato/server/infra/distribution/probes')
    await checkNatives()
    process.stdout.write(`natives smoke passed: ${process.platform}-${process.arch}\n`)
    return 0
  }
  if (args.has('--smoke-worker')) {
    const { checkWorker } = await import('@kobato/server/infra/distribution/worker-probe')
    await checkWorker()
    process.stdout.write(`worker smoke passed: ${process.platform}-${process.arch}\n`)
    return 0
  }
  if (args.has('doctor')) {
    return runDoctor(args.has('--json'))
  }
  if (args.has('rollback')) {
    return runRollback()
  }
  throw new Error(`unhandled command flags: ${[...args].join(' ')}`)
}

const COMMAND_EXIT_GRACE_MS = 2_000

if (hasAny('--version', '-v')) {
  process.stdout.write(`kobato ${APP_VERSION}\n`)
} else if (hasAny('--help', '-h')) {
  process.stdout.write(USAGE)
} else if (hasAny(...COMMAND_FLAGS)) {
  let code = 1
  try {
    code = await run()
  } catch (error) {
    process.stderr.write(`kobato: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
  }
  process.exitCode = code
  const forceExit = setTimeout(() => process.exit(code), COMMAND_EXIT_GRACE_MS)
  forceExit.unref()
} else {
  await import('@/server')
}
