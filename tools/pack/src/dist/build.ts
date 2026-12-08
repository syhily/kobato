import { TARBALL_MAX_BYTES } from '@kobato/pack/dist/budget'
import { checkReleaseServer } from '@kobato/pack/dist/check-release'
import { readTarballSha256, writeReleaseManifest } from '@kobato/pack/dist/manifest'
import { stageNativeBinaries } from '@kobato/pack/dist/natives'
import {
  APP_DIRS,
  RELEASE_APPS,
  distSha256Path,
  distStageDir,
  distTarballPath,
  drizzleSourceDir,
  observabilitySourceAssetsDir,
  workspaceClientBuildDir,
  type ReleaseApp,
} from '@kobato/pack/dist/paths'
import { stagePayload } from '@kobato/pack/dist/payload'
import { writeTarGz } from '@kobato/pack/dist/tarball'
import { fail, runCommand, runEntry, writeLine } from '@kobato/pack/instance/process'
import { readAppPackage } from '@kobato/pack/vite/app-metadata'
import { RELEASE_LAYOUT, releaseName, releaseTarget } from '@kobato/server/infra/distribution/layout'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { cp, mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import process from 'node:process'

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1)

function isDrizzleSnapshotArtifact(posixRelativePath: string): boolean {
  return (
    posixRelativePath === 'AGENTS.md' ||
    posixRelativePath === 'snapshot.json' ||
    posixRelativePath.endsWith('/snapshot.json') ||
    posixRelativePath.includes('/snapshot/')
  )
}

async function copyTree(source: string, dest: string, exclude?: (posixRelativePath: string) => boolean): Promise<void> {
  await cp(source, dest, {
    recursive: true,
    dereference: true,
    filter: (src) => {
      if (src === source) {
        return true
      }
      return (
        exclude === undefined ||
        !exclude(
          src
            .slice(source.length + 1)
            .split('\\')
            .join('/'),
        )
      )
    },
  })
}

async function requireExists(path: string, hint: string): Promise<void> {
  if ((await stat(path).catch(() => null)) === null) {
    fail(`${path} is missing. ${hint}`)
  }
}

async function stageApp(app: ReleaseApp): Promise<void> {
  const stageDir = distStageDir(app)
  await rm(stageDir, { recursive: true, force: true })
  await mkdir(stageDir, { recursive: true })

  const serverBuild = join(REPO_ROOT, APP_DIRS[app], 'build', 'server')
  await requireExists(join(serverBuild, app === 'kobato' ? 'cli.js' : 'index.js'), 'Run pnpm run build first.')
  await copyTree(serverBuild, join(stageDir, RELEASE_LAYOUT.server))

  if (app === 'kobato') {
    await copyTree(workspaceClientBuildDir(), join(stageDir, RELEASE_LAYOUT.client))
    await copyTree(drizzleSourceDir(), join(stageDir, RELEASE_LAYOUT.drizzle), isDrizzleSnapshotArtifact)
    await copyTree(observabilitySourceAssetsDir(), join(stageDir, RELEASE_LAYOUT.observability))
    writeLine('==> natives')
    const natives = await stageNativeBinaries(join(stageDir, RELEASE_LAYOUT.natives))
    for (const file of natives) {
      writeLine(`    natives/${file.path} (${file.source})`)
    }
  } else {
    await copyTree(join(REPO_ROOT, APP_DIRS[app], 'build', 'client'), join(stageDir, RELEASE_LAYOUT.client))
  }

  writeLine(`==> release check (${app})`)
  checkReleaseServer(app, join(stageDir, RELEASE_LAYOUT.server))
}

async function main(): Promise<void> {
  const skipBuild = process.argv.includes('--skip-build')
  const target = releaseTarget()
  writeLine(`==> release build (${releaseTarget()}, node ${process.versions.node})`)

  if (!skipBuild) {
    writeLine('==> pnpm run build (workspace, backend, sayaka)')
    runCommand('pnpm', ['run', 'build'], {
      cwd: REPO_ROOT,
      env: { ...process.env, NODE_ENV: 'production' },
      shell: process.platform === 'win32',
    })
  } else {
    writeLine('==> reusing the existing builds (--skip-build)')
  }

  for (const app of RELEASE_APPS) {
    writeLine(`==> stage ${app}`)
    await stageApp(app)
    const version = readAppPackage(APP_DIRS[app]).version
    const stageDir = distStageDir(app)
    await stagePayload(stageDir, app, { version })
    const manifest = await writeReleaseManifest(stageDir, { app, version })
    writeLine(`    ${manifest.files.length} files described by ${RELEASE_LAYOUT.manifest}`)

    writeLine(`==> tarball (${app})`)
    const tarballPath = distTarballPath(app, target)
    const result = await writeTarGz(stageDir, tarballPath, { topLevelDir: releaseName(app, version) })
    const { size } = await stat(tarballPath)
    const sha256 = await readTarballSha256(tarballPath)
    await writeFile(distSha256Path(tarballPath), `${sha256}  ${basename(tarballPath)}\n`)
    if (size > TARBALL_MAX_BYTES) {
      fail(`the ${app} tarball is ${mb(size)} MB, over the ${mb(TARBALL_MAX_BYTES)} MB budget`)
    }
    writeLine(
      `==> ${app} ${version}: ${tarballPath} (${mb(size)} MB compressed, ${result.entries} entries, within the ${mb(
        TARBALL_MAX_BYTES,
      )} MB budget)`,
    )
  }
}

await runEntry(main)
