import type { SmokeServer } from '@kobato/pack/instance/release-instance'

import { TARBALL_MAX_BYTES } from '@kobato/pack/dist/budget'
import { describeSource, parseReleaseSources, type ReleaseSources } from '@kobato/pack/dist/sources'
import { scanAccessEvents } from '@kobato/pack/instance/analytics'
import { createCheckRunner, type CheckResult } from '@kobato/pack/instance/check'
import {
  FETCH_TIMEOUT_MS,
  fail,
  fetchManual,
  pickFreePort,
  runEntry,
  scrubbedParentEnv,
  sleep,
  writeLine,
} from '@kobato/pack/instance/process'
import {
  prepareRelease,
  releaseInstanceEnv,
  runDoctor,
  runLauncher,
  sayakaInstanceEnv,
  verifyTarballSidecar,
} from '@kobato/pack/instance/release-instance'
import { readConvergedConfig, seedInstalledInstance } from '@kobato/pack/instance/seed'
import { waitForLogClose } from '@kobato/pack/instance/server-process'
import { runSmokeSuite, type SmokeStopLedger } from '@kobato/pack/instance/smoke-suite'
import { extractAssetUrls } from '@kobato/pack/instance/split-smoke-probes'
import { bootSuiteKobato, bootSuiteSayaka, shutdownSuiteServer } from '@kobato/pack/instance/suite-instance'
import { makeTempDirs, smokeDatabases, type SmokeDatabases, type TempDirs } from '@kobato/pack/instance/temp'
import { verifyReleaseIntegrity } from '@kobato/server/infra/distribution/layout'
import { spawnSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

const NATIVES_TIMEOUT_MS = 120_000
const LOG_TAIL_LINES = 50

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47]
const CALENDAR_MIN_BYTES = 2_048

const results: CheckResult[] = []
const { check } = createCheckRunner({ results, write: writeLine })

function tailLines(text: string, count: number) {
  return text.trim().split('\n').slice(-count).join('\n')
}

async function logTail(path: string) {
  try {
    const log = await readFile(path, 'utf-8')
    console.error(`\n--- last ${LOG_TAIL_LINES} lines of ${path} ---`)
    console.error(tailLines(log, LOG_TAIL_LINES))
  } catch {
    console.error(`(no server log at ${path})`)
  }
}

function trackServerKill(ledger: SmokeStopLedger, server: SmokeServer) {
  ledger.track(() => {
    if (!server.exitState.exited) {
      server.child.kill('SIGKILL')
    }
  })
}

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1)

async function checkTarball(label: string, source: { tarball: string }) {
  await check(`${label} tarball within the size budget`, async () => {
    const info = await stat(source.tarball).catch(() => null)
    if (info === null) {
      throw new Error(`${source.tarball} not found — run pnpm run dist:build first`)
    }
    if (info.size > TARBALL_MAX_BYTES) {
      throw new Error(`tarball is ${mb(info.size)} MB, over the ${mb(TARBALL_MAX_BYTES)} MB budget`)
    }
    return `${mb(info.size)} MB, within the ${mb(TARBALL_MAX_BYTES)} MB budget`
  })
  await check(`${label} tarball matches its .sha256 sidecar`, async () => {
    const digest = await verifyTarballSidecar(source.tarball)
    return digest.slice(0, 16)
  })
}

function runReleaseCommand(entry: string, args: string[], env: Record<string, string>, cwd: string, expected: string) {
  const result = spawnSync(process.execPath, [entry, ...args], {
    encoding: 'utf-8',
    timeout: NATIVES_TIMEOUT_MS,
    cwd,
    env: { ...scrubbedParentEnv(), ...env },
  })
  if (result.error) {
    throw new Error(`spawn failed: ${result.error.message}`)
  }
  const output = `${result.stdout}\n${result.stderr}`.trim()
  if (result.status !== 0) {
    throw new Error(`exit code ${result.status ?? 'unknown'}:\n${tailLines(output, 20)}`)
  }
  if (!output.includes(expected)) {
    throw new Error(`missing "${expected}" in the output:\n${tailLines(output, 20)}`)
  }
  return output.split('\n').find((line) => line.includes(expected)) ?? expected
}

interface ReleaseContext {
  sources: ReleaseSources
  dirs: TempDirs
  databases: SmokeDatabases
}

async function runServiceFreeChecks(context: ReleaseContext) {
  for (const [label, source] of [
    ['kobato', context.sources.kobato],
    ['sayaka', context.sources.sayaka],
  ] as const) {
    if ('tarball' in source) {
      await checkTarball(label, source)
    }
  }

  const kobato = await prepareRelease(context.sources.kobato, 'kobato', context.dirs.root)
  const sayaka = await prepareRelease(context.sources.sayaka, 'sayaka', context.dirs.root)
  writeLine(`    kobato:   ${kobato.releaseDir} (${kobato.manifest.version})`)
  writeLine(`    sayaka:   ${sayaka.releaseDir} (${sayaka.manifest.version})`)

  await check('bin/kobato --version prints the manifest version through the launcher', async () => {
    const result = runLauncher(kobato.releaseDir, 'kobato', ['--version'])
    if (result.status !== 0 || result.stdout.trim() !== `kobato ${kobato.manifest.version}`) {
      throw new Error(
        `exit ${result.status}, stdout ${JSON.stringify(result.stdout)}, stderr ${JSON.stringify(result.stderr)}`,
      )
    }
    return result.stdout.trim()
  })
  await check('bin/sayaka --version and --help answer through the launcher', async () => {
    const version = runLauncher(sayaka.releaseDir, 'sayaka', ['--version'])
    if (version.status !== 0 || version.stdout.trim() !== `sayaka ${sayaka.manifest.version}`) {
      throw new Error(`exit ${version.status}, stdout ${JSON.stringify(version.stdout)}`)
    }
    const help = runLauncher(sayaka.releaseDir, 'sayaka', ['--help'])
    if (help.status !== 0 || !help.stdout.includes('SAYAKA_KOBATO_RPC_URL')) {
      throw new Error(`--help exit ${help.status}, stdout ${JSON.stringify(help.stdout)}`)
    }
    return `${version.stdout.trim()} + usage`
  })
  await check('the extracted kobato tree matches manifest.json', async () => {
    const integrity = await verifyReleaseIntegrity(kobato.releaseDir)
    if (integrity.status !== 'ok') {
      throw new Error(integrity.issues.join('; '))
    }
    return `${kobato.manifest.files.length} files verified`
  })
  await check('the extracted sayaka tree matches manifest.json', async () => {
    const integrity = await verifyReleaseIntegrity(sayaka.releaseDir)
    if (integrity.status !== 'ok') {
      throw new Error(integrity.issues.join('; '))
    }
    return `${sayaka.manifest.files.length} files verified`
  })
  await check('kobato --smoke-intl (four-locale Intl data of the running Node.js)', async () => {
    const entry = join(kobato.releaseDir, 'server', 'cli.js')
    return runReleaseCommand(entry, ['--smoke-intl'], {}, context.dirs.cwd, 'Intl probe passed:')
  })
  await check('kobato --smoke-natives (sharp + canvas + duckdb + fonts from the shipped natives)', async () => {
    const entry = join(kobato.releaseDir, 'server', 'cli.js')
    return runReleaseCommand(entry, ['--smoke-natives'], {}, context.dirs.cwd, 'natives smoke passed:')
  })
  const configPath = join(context.dirs.root, 'kobato.config.json')
  await check('kobato doctor --json reports a verified release', async () => {
    const report = runDoctor(kobato.releaseDir, {
      configPath,
      cwd: context.dirs.cwd,
      env: releaseInstanceEnv(context.dirs, context.databases),
    })
    if (report.distribution.integrity !== 'ok' || report.distribution.version !== kobato.manifest.version) {
      throw new Error(`distribution ${JSON.stringify(report.distribution)}`)
    }
    for (const [key, probe] of [
      ['natives', report.natives],
      ['intl', report.intl],
      ['config', report.config],
    ] as const) {
      if (probe.ok !== true) {
        throw new Error(`${key} failed: ${JSON.stringify(probe)}`)
      }
    }
    return `integrity ok, natives/intl/config ok, version ${report.distribution.version}`
  })
  await check('kobato --smoke-worker (sharp worker pool over the shipped process-worker.js)', async () => {
    const entry = join(kobato.releaseDir, 'server', 'cli.js')
    return runReleaseCommand(
      entry,
      ['--config', configPath, '--smoke-worker'],
      releaseInstanceEnv(context.dirs, context.databases),
      context.dirs.cwd,
      'worker smoke passed:',
    )
  })
  return { kobato, sayaka }
}

async function fetchSsrPage(baseUrl: string, path: string) {
  const res = await fetchManual(`${baseUrl}${path}`)
  const body = await res.text()
  const contentType = res.headers.get('content-type') ?? ''
  if (res.status !== 200) {
    throw new Error(`expected 200, got ${res.status}`)
  }
  if (!contentType.includes('text/html')) {
    throw new Error(`unexpected content-type: ${contentType}`)
  }
  if (!body.includes('<')) {
    throw new Error('response contains no markup')
  }
  return body
}

function calendarPath() {
  return `/images/calendar/${new Date().getFullYear()}/0101.png`
}

async function assertCalendarPng(res: Response) {
  const contentType = res.headers.get('content-type') ?? ''
  if (res.status !== 200) {
    const location = res.headers.get('location')
    throw new Error(`expected 200, got ${res.status}${location ? ` (location: ${location})` : ''}`)
  }
  if (!contentType.includes('image/png')) {
    throw new Error(`unexpected content-type: ${contentType}`)
  }
  const body = Buffer.from(await res.arrayBuffer())
  if (body.length < PNG_MAGIC.length || PNG_MAGIC.some((byte, index) => body[index] !== byte)) {
    throw new Error('body does not start with the PNG magic bytes')
  }
  if (body.length <= CALENDAR_MIN_BYTES) {
    throw new Error(`suspiciously small body: ${body.length} bytes`)
  }
  return `200 ${contentType.split(';')[0]}, ${body.length} bytes`
}

async function runHttpChecks(publicBaseUrl: string, kobatoOrigin: string | null, healthResponse: Response | null) {
  if (kobatoOrigin !== null) {
    await check('GET /health — boot + install gate (kobato origin)', async () => {
      const res = healthResponse ?? (await fetchManual(`${kobatoOrigin}/health`))
      if (res.status === 303 && res.headers.get('location') === '/admin/setup') {
        return '303 → /admin/setup (fresh install)'
      }
      if (res.status === 200) {
        return '200 (instance already installed)'
      }
      throw new Error(`expected 303 → /admin/setup or 200, got ${res.status}`)
    })
  }

  let homeHtml: string | null = null
  await check('GET / — SSR home document (sayaka origin)', async () => {
    homeHtml = await fetchSsrPage(publicBaseUrl, '/')
    return `200 text/html, ${homeHtml.length} bytes`
  })

  if (homeHtml !== null) {
    const html = homeHtml
    await check('one /assets/* fingerprint asset from the home document answers 200', async () => {
      const urls = extractAssetUrls(html, /(?:href|src)="(\/assets\/[^"]+?\.js)"/g)
      if (urls.length === 0) {
        throw new Error('no /assets/*.js reference found in the home document')
      }
      const res = await fetchManual(`${publicBaseUrl}${urls[0]}`)
      const body = await res.arrayBuffer()
      const contentType = res.headers.get('content-type') ?? ''
      if (res.status !== 200) {
        throw new Error(`expected 200, got ${res.status}`)
      }
      if (!/javascript|ecmascript/i.test(contentType)) {
        throw new Error(`unexpected content-type: ${contentType}`)
      }
      if (body.byteLength <= 1024) {
        throw new Error(`suspiciously small body: ${body.byteLength} bytes`)
      }
      return `200 ${contentType.split(';')[0]}, ${body.byteLength} bytes`
    })
  }
}

async function checkCalendar(publicBaseUrl: string, { optional }: { optional: boolean }) {
  await check(`GET ${calendarPath()} — canvas render over HTTP (sayaka origin)`, async () => {
    const res = await fetchManual(`${publicBaseUrl}${calendarPath()}`)
    if (optional && res.status >= 300 && res.status < 400) {
      return `SKIP — ${res.status} redirect (uninstalled instance)`
    }
    if (optional && res.status >= 500) {
      return `SKIP — HTTP ${res.status} (uninstalled instance: no settings snapshot)`
    }
    return assertCalendarPng(res)
  })
}

async function runManaged(sources: ReleaseSources) {
  const dirs = await makeTempDirs()
  const databases = smokeDatabases(dirs)
  const logPath = join(dirs.root, 'kobato.log')
  const sayakaLogPath = join(dirs.root, 'sayaka.log')
  const env = releaseInstanceEnv(dirs, databases)
  const kobatoPort = await pickFreePort()
  const sayakaPort = await pickFreePort()
  const kobatoOrigin = `http://127.0.0.1:${kobatoPort}`
  const publicBaseUrl = `http://127.0.0.1:${sayakaPort}`

  await runSmokeSuite({
    title: 'release smoke (managed pair over the tarballs)',
    results,
    tempRoot: dirs.root,
    failLogLine: `    logs: ${logPath} / ${sayakaLogPath}`,
    onFailure: () => logTail(logPath),
    run: async (ledger) => {
      const { kobato: kobatoRelease, sayaka: sayakaRelease } = await runServiceFreeChecks({ sources, dirs, databases })
      const freshBoots: { kobato: SmokeServer | null; sayaka: SmokeServer | null } = { kobato: null, sayaka: null }

      const booted = await check('kobato boot (migrations from the release, natives from natives/)', async () => {
        const boot = await bootSuiteKobato({
          release: kobatoRelease,
          dirs,
          env,
          logPath,
          port: kobatoPort,
          note: `log: ${logPath}`,
          log: writeLine,
          track: (server) => {
            freshBoots.kobato = server
            trackServerKill(ledger, server)
          },
        })
        return `HTTP ${boot.healthResponse.status} after ${boot.waitSeconds}s on port ${kobatoPort}`
      })

      if (booted && freshBoots.kobato !== null) {
        const freshKobato = freshBoots.kobato
        await check('install gate on kobato — /health 303 → /admin/setup', async () => {
          const res = freshKobato.healthResponse ?? fail('fresh kobato boot produced no health response')
          if (res.status !== 303 || res.headers.get('location') !== '/admin/setup') {
            throw new Error(`got ${res.status} location=${res.headers.get('location') ?? '(none)'}`)
          }
          return '303 → /admin/setup (fresh install)'
        })

        const sayakaBooted = await check('sayaka boot on the fresh pair', async () => {
          const boot = await bootSuiteSayaka({
            release: sayakaRelease,
            env: sayakaInstanceEnv(kobatoOrigin, sayakaPort),
            logPath: sayakaLogPath,
            port: sayakaPort,
            cwd: dirs.cwd,
            note: `sayaka; log: ${sayakaLogPath}`,
            log: writeLine,
            track: (server) => {
              freshBoots.sayaka = server
              trackServerKill(ledger, server)
            },
          })
          return `HTTP ${boot.healthResponse.status} after ${boot.waitSeconds}s on port ${sayakaPort}`
        })

        if (sayakaBooted && freshBoots.sayaka !== null) {
          const freshSayaka = freshBoots.sayaka
          await check('install gate through sayaka — / 303 → /admin/setup', async () => {
            const res = freshSayaka.healthResponse ?? fail('fresh sayaka boot produced no health response')
            if (
              res.status !== 303 ||
              new URL(res.headers.get('location') ?? '', publicBaseUrl).pathname !== '/admin/setup'
            ) {
              throw new Error(`got ${res.status} location=${res.headers.get('location') ?? '(none)'}`)
            }
            return '303 → /admin/setup'
          })
          await check('/admin/setup through sayaka — SPA shell + one shipped asset', async () => {
            const res = await fetchManual(`${publicBaseUrl}/admin/setup`)
            if (res.status !== 200) {
              throw new Error(`got ${res.status}`)
            }
            const body = await res.text()
            const urls = extractAssetUrls(body, /(?:href|src)="(\/admin\/assets\/[^"]+?\.js)"/g)
            if (urls.length === 0) {
              throw new Error('no /admin/assets/*.js reference found in the setup shell')
            }
            const asset = await fetchManual(`${publicBaseUrl}${urls[0]}`)
            const bytes = await asset.arrayBuffer()
            const contentType = asset.headers.get('content-type') ?? ''
            if (asset.status !== 200) {
              throw new Error(`asset ${urls[0]} answered ${asset.status}`)
            }
            if (!/javascript|ecmascript/i.test(contentType)) {
              throw new Error(`unexpected asset content-type: ${contentType}`)
            }
            if (bytes.byteLength <= 1024) {
              throw new Error(`suspiciously small asset: ${bytes.byteLength} bytes`)
            }
            return `200 shell, asset ${contentType.split(';')[0]} ${bytes.byteLength} bytes`
          })
        }

        await check('kobato SIGTERM clean shutdown', () => shutdownSuiteServer(freshKobato, 'kobato'))
        await waitForLogClose(freshKobato)
        if (freshBoots.sayaka !== null) {
          const stoppedSayaka = freshBoots.sayaka
          await check('sayaka SIGTERM clean shutdown', () => shutdownSuiteServer(stoppedSayaka, 'sayaka'))
        }
        await check('config file converged (env written back)', async () => {
          const converged = await readConvergedConfig(join(dirs.root, 'kobato.config.json'))
          if (converged.database !== databases.database) {
            throw new Error(`storage.database is ${converged.database}, expected ${databases.database}`)
          }
          return 'storage.database + sessionSecret persisted'
        })
      }

      const seeded =
        booted &&
        (await check('seed admin + core settings (SQL)', () =>
          seedInstalledInstance(databases.database, { email: SEED_ADMIN_EMAIL, passwordHash: SEED_ADMIN_PASSWORD }),
        ))
      if (seeded) {
        const seededBoots: { kobato: SmokeServer | null; sayaka: SmokeServer | null } = {
          kobato: null,
          sayaka: null,
        }
        const restarted = await check('kobato restart (seeded install, config file only)', async () => {
          const boot = await bootSuiteKobato({
            release: kobatoRelease,
            dirs,
            env: { NODE_ENV: 'production' },
            logPath,
            port: kobatoPort,
            note: `log: ${logPath}`,
            log: writeLine,
            track: (server) => {
              seededBoots.kobato = server
              trackServerKill(ledger, server)
            },
          })
          return `HTTP ${boot.healthResponse.status} after ${boot.waitSeconds}s on port ${kobatoPort}`
        })

        if (restarted && seededBoots.kobato !== null) {
          const seededKobato = seededBoots.kobato
          const sayakaRestarted = await check('sayaka boot on the seeded pair', async () => {
            const boot = await bootSuiteSayaka({
              release: sayakaRelease,
              env: sayakaInstanceEnv(kobatoOrigin, sayakaPort),
              logPath: sayakaLogPath,
              port: sayakaPort,
              cwd: dirs.cwd,
              note: `sayaka; log: ${sayakaLogPath}`,
              log: writeLine,
              track: (server) => {
                seededBoots.sayaka = server
                trackServerKill(ledger, server)
              },
            })
            return `HTTP ${boot.healthResponse.status} after ${boot.waitSeconds}s`
          })

          if (sayakaRestarted && seededBoots.sayaka !== null) {
            const seededSayaka = seededBoots.sayaka
            await check('GET /health — installed instance (kobato origin)', async () => {
              const res = seededKobato.healthResponse ?? fail('seeded kobato boot produced no health response')
              if (res.status !== 200) {
                throw new Error(`expected 200, got ${res.status}`)
              }
              return '200 (admin present)'
            })
            await runHttpChecks(publicBaseUrl, kobatoOrigin, null)
            await checkCalendar(publicBaseUrl, { optional: false })
            const BROWSER_UA =
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
            const PAGE_VIEWS = 3
            await check(`${PAGE_VIEWS} page views recorded over HTTP (sayaka origin)`, async () => {
              for (let i = 0; i < PAGE_VIEWS; i++) {
                const res = await fetchManual(
                  `${publicBaseUrl}/`,
                  { headers: { 'user-agent': BROWSER_UA } },
                  FETCH_TIMEOUT_MS,
                )
                if (res.status !== 200) {
                  throw new Error(`page view ${i + 1}: expected 200, got ${res.status}`)
                }
              }
              await sleep(1_500)
              return `${PAGE_VIEWS} GET / with a browser UA through sayaka`
            })
            await check('kobato SIGTERM clean shutdown (seeded install)', () =>
              shutdownSuiteServer(seededKobato, 'kobato'),
            )
            await waitForLogClose(seededKobato)
            await check('sayaka SIGTERM clean shutdown (seeded install)', () =>
              shutdownSuiteServer(seededSayaka, 'sayaka'),
            )
            await check('DuckDB analytics round-trip (page views → access_events)', async () => {
              const { rows, paths } = await scanAccessEvents(databases.analytics)
              if (rows < PAGE_VIEWS) {
                throw new Error(
                  `expected ≥ ${PAGE_VIEWS} access_events rows after ${PAGE_VIEWS} page views, found ${rows}`,
                )
              }
              return `${rows} access_events rows, ${paths} distinct paths`
            })
          } else if (seededBoots.kobato !== null && !seededBoots.kobato.exitState.exited) {
            await shutdownSuiteServer(seededKobato, 'kobato')
          }
        }
      }
    },
  })
}

async function runServiceFree(sources: ReleaseSources) {
  const dirs = await makeTempDirs()
  await runSmokeSuite({
    title: 'release smoke (service-free)',
    results,
    tempRoot: dirs.root,
    run: async () => {
      writeLine(`    kobato:   ${describeSource(sources.kobato)}`)
      writeLine(`    sayaka:   ${describeSource(sources.sayaka)}`)
      writeLine(`    temp dir: ${dirs.root}`)
      await runServiceFreeChecks({ sources, dirs, databases: smokeDatabases(dirs) })
    },
  })
}

function normalizeBaseUrl(rawBaseUrl: string) {
  let url: URL
  try {
    url = new URL(rawBaseUrl)
  } catch {
    fail(`Invalid base URL: ${rawBaseUrl}`)
  }
  return `${url.origin}${url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '')}`
}

const SEED_ADMIN_PASSWORD = '$2b$12$EIX9MbHN0xG0yKqfNR4XPezHbhVzQzMn/37uD.LR8VgNTbQjD/II.'
const SEED_ADMIN_EMAIL = 'smoke-admin@kobato.local'

async function main() {
  const { sources, rest } = parseReleaseSources(process.argv.slice(2))

  const externalIndex = rest.indexOf('--external')
  if (externalIndex !== -1) {
    const raw = rest[externalIndex + 1]
    if (raw === undefined) {
      fail('Usage: pnpm run dist:smoke --external <sayakaBaseUrl>')
    }
    const publicBaseUrl = normalizeBaseUrl(raw)
    writeLine(`==> release smoke (external: ${publicBaseUrl})`)
    await runSmokeSuite({
      title: `release smoke (external: ${publicBaseUrl})`,
      results,
      tempRoot: null,
      run: async () => {
        await runHttpChecks(publicBaseUrl, null, null)
        await checkCalendar(publicBaseUrl, { optional: true })
      },
    })
  } else if (rest.includes('--service-free')) {
    writeLine('==> release smoke (service-free)')
    await runServiceFree(sources)
  } else {
    if (rest.length > 0) {
      fail('Usage: pnpm run dist:smoke [--external <sayakaBaseUrl> | --service-free] [kobato release] [sayaka release]')
    }
    writeLine('==> release smoke (managed pair over the tarballs)')
    await runManaged(sources)
  }
}

await runEntry(main)
