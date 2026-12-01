import {
  SEA_CLIENT_ASSET_PREFIX,
  SEA_DRIZZLE_ASSET_PREFIX,
  SEA_MANIFEST_KEY,
  SEA_NATIVE_ASSET_PREFIX,
  SEA_NATIVE_DUCKDB_ADDON_KEY,
  SEA_NATIVE_FONTS_ADDON_KEY,
  SEA_NATIVE_META_LIBVIPS_PACKAGE_KEY,
  SEA_NATIVE_META_LIBVIPS_VERSIONS_KEY,
  SEA_NATIVE_META_SHARP_PACKAGE_KEY,
  SEA_NATIVE_META_SHARP_VERSIONS_KEY,
  SEA_NATIVE_SHARP_ADDON_KEY,
  SEA_NATIVE_SKIA_ADDON_KEY,
  SEA_NATIVE_SKIA_ICU_KEY,
  SEA_OBSERVABILITY_ASSET_PREFIX,
  SEA_PROCESS_WORKER_BUNDLE_KEY,
  SEA_SAYAKA_CLIENT_ASSET_PREFIX,
  SEA_SMOKE_WORKER_BUNDLE_KEY,
  type SeaAssetCodec,
} from '@kobato/base/distribution/sea-assets'
import { fail, writeLine } from '@kobato/pack/instance/process'
import { run } from '@kobato/pack/sea/exec'
import {
  workspaceClientBuildDir,
  observabilitySourceAssetsDir,
  repoRoot,
  seaIntermediatesDir,
  seaManifestPath,
  seaPackedAssetsDir,
  seaSmokeWorkerBundlePath,
  seaStagedNativesDir,
  seaWorkerBundlePath,
  type SeaApp,
} from '@kobato/pack/sea/paths'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { constants as zlibConstants, zstdCompressSync } from 'node:zlib'

const requireFromRepo = createRequire(join(repoRoot, 'package.json'))

export function shouldPackAsset(key: string): boolean {
  return key.startsWith(SEA_NATIVE_ASSET_PREFIX)
}

export const SEA_COMPRESSION_MIN_BYTES = 1024

const ZSTD_PACK_WORKERS = Math.min(availableParallelism(), 8)

const ZSTD_MULTITHREAD_MIN_BYTES = 4 * 1024 * 1024

interface ManifestFileEntry {
  key: string
  path: string
  sha256: string
  codec: SeaAssetCodec
  size: number
}

interface SeaManifest {
  version: string
  target: string
  files: ManifestFileEntry[]
}

interface PackageJsonShape {
  version?: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
}

function sha256(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex')
}

export function packAssetBytes(raw: Buffer): { codec: SeaAssetCodec; bytes: Buffer } {
  if (raw.byteLength < SEA_COMPRESSION_MIN_BYTES) {
    return { codec: 'none', bytes: raw }
  }
  const params: Record<number, number> = { [zlibConstants.ZSTD_c_compressionLevel]: 9 }
  if (raw.byteLength >= ZSTD_MULTITHREAD_MIN_BYTES) {
    params[zlibConstants.ZSTD_c_nbWorkers] = ZSTD_PACK_WORKERS
  }
  return { codec: 'zstd', bytes: zstdCompressSync(raw, { params }) }
}

export function sortManifestFiles<T extends { key: string }>(files: T[]): T[] {
  return files.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
}

function toPosixPath(path: string) {
  return path.split('\\').join('/')
}

export function isDrizzleSnapshotArtifact(posixRelativePath: string): boolean {
  return (
    posixRelativePath === 'snapshot.json' ||
    posixRelativePath.endsWith('/snapshot.json') ||
    posixRelativePath.includes('/snapshot/')
  )
}

function isPackageJsonShape(value: unknown): value is PackageJsonShape {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsePackageJson(source: string, origin: string): PackageJsonShape {
  const parsed: unknown = JSON.parse(source)
  if (!isPackageJsonShape(parsed)) {
    throw new Error(`${origin}: package.json is not a JSON object`)
  }
  return parsed
}

async function readJson(path: string): Promise<PackageJsonShape> {
  return parsePackageJson(await readFile(path, 'utf-8'), path)
}

async function listFiles(root: string) {
  const files: string[] = []

  async function walk(dir: string) {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(path)
        continue
      }
      if (entry.isSymbolicLink()) {
        if (statSync(path).isDirectory()) {
          await walk(realpathSync(path))
          continue
        }
      }
      if (entry.isFile() || entry.isSymbolicLink()) {
        files.push(path)
      }
    }
  }

  await walk(root)
  return files
}

function resolvePackageRoot(name: string, resolveVia?: string) {
  try {
    return realpathSync(dirname(requireFromRepo.resolve(`${name}/package.json`)))
  } catch {
    if (resolveVia !== undefined) {
      const requireFromDep = createRequire(requireFromRepo.resolve(`${resolveVia}/package.json`))
      return realpathSync(dirname(requireFromDep.resolve(`${name}/package.json`)))
    }
    return realpathSync(join(repoRoot, 'node_modules', name))
  }
}

interface InstalledPackage {
  name: string
  root: string
}

function findPlatformPackage(
  entryName: string,
  match: (dep: string) => boolean,
  { required, resolveVia }: { required: boolean; resolveVia?: string },
): InstalledPackage | null {
  let entryRoot: string
  try {
    entryRoot = resolvePackageRoot(entryName, resolveVia)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    fail(`Native package ${entryName} is not installed. Run pnpm install first.\n${reason}`)
  }
  const pkg = parsePackageJson(readFileSync(join(entryRoot, 'package.json'), 'utf-8'), entryRoot)
  const storeDir = entryName.startsWith('@') ? dirname(dirname(entryRoot)) : dirname(entryRoot)

  const matches: InstalledPackage[] = []
  for (const dep of Object.keys(pkg.optionalDependencies ?? {})) {
    if (!match(dep)) {
      continue
    }
    const sibling = join(storeDir, dep)
    if (existsSync(sibling)) {
      matches.push({ name: dep, root: realpathSync(sibling) })
    }
  }
  if (matches.length > 1) {
    fail(
      `Expected at most one installed platform package for ${entryName}, found: ${matches.map((m) => m.name).join(', ')}`,
    )
  }
  const match0 = matches[0]
  if (match0 === undefined) {
    if (required) {
      fail(
        `No installed platform package found for ${entryName} (${process.platform}-${process.arch}). Run pnpm install first.`,
      )
    }
    return null
  }
  return match0
}

async function singleFile(dir: string, pattern: RegExp, what: string): Promise<string> {
  const entries = await readdir(dir)
  const matches = entries.filter((name) => pattern.test(name) && statSync(join(dir, name)).isFile())
  if (matches.length !== 1) {
    fail(`Expected exactly one ${what} in ${dir}, found ${matches.length}: ${matches.join(', ') || '(none)'}`)
  }
  return join(dir, matches[0]!)
}

function patchAddonRpath(stagedAddon: string, libraryFileNames: string[]) {
  if (process.platform === 'darwin') {
    for (const name of libraryFileNames) {
      run('install_name_tool', ['-change', `@rpath/${name}`, `@loader_path/${name}`, stagedAddon])
    }
    return
  }
  if (process.platform === 'linux') {
    run('patchelf', ['--set-rpath', '$ORIGIN', stagedAddon])
  }
}

async function addNativeAssets(assets: Map<string, string>, files: ManifestFileEntry[], ctx: PackContext) {
  const sharpPkg = findPlatformPackage(
    'sharp',
    (dep) => dep.startsWith('@img/sharp-') && !dep.startsWith('@img/sharp-libvips-') && !dep.includes('wasm32'),
    { required: true },
  )!
  const libvipsPkg = findPlatformPackage('sharp', (dep) => dep.startsWith('@img/sharp-libvips-'), { required: false })
  const canvasPkg = findPlatformPackage('@napi-rs/canvas', (dep) => dep.startsWith('@napi-rs/canvas-'), {
    required: true,
  })!
  const duckdbPkg = findPlatformPackage('@duckdb/node-bindings', (dep) => dep.startsWith('@duckdb/node-bindings-'), {
    required: true,
    resolveVia: '@duckdb/node-api',
  })!

  const sharpAddon = await singleFile(join(sharpPkg.root, 'lib'), /\.node$/, `${sharpPkg.name} addon (*.node)`)
  const libvipsDir = join((libvipsPkg ?? sharpPkg).root, 'lib')
  const libvipsEntries = await readdir(libvipsDir)
  const libvipsFileNames = libvipsEntries.filter(
    (name) => name.startsWith('libvips') && !name.endsWith('.js') && statSync(join(libvipsDir, name)).isFile(),
  )
  if (libvipsFileNames.length === 0) {
    fail(`No libvips library files found in ${libvipsDir}`)
  }
  const skiaAddon = await singleFile(canvasPkg.root, /^skia\..*\.node$/, `${canvasPkg.name} addon (skia.*.node)`)

  const duckdbAddon = await singleFile(duckdbPkg.root, /^duckdb\.node$/, `${duckdbPkg.name} addon (duckdb.node)`)
  const libduckdbName = await singleFile(
    duckdbPkg.root,
    /^(?:libduckdb\.(?:dylib|so)|duckdb\.dll)$/,
    `${duckdbPkg.name} libduckdb library`,
  ).then((path) => path.split(/[\\/]/).pop()!)

  const stagedDir = seaStagedNativesDir()
  await mkdir(stagedDir, { recursive: true })
  const stagedAddon = join(stagedDir, 'sharp.node')
  await copyFile(sharpAddon, stagedAddon)
  patchAddonRpath(stagedAddon, libvipsFileNames)
  const stagedDuckdbAddon = join(stagedDir, 'duckdb.node')
  await copyFile(duckdbAddon, stagedDuckdbAddon)
  patchAddonRpath(stagedDuckdbAddon, [libduckdbName])

  await addAsset(assets, files, SEA_NATIVE_SHARP_ADDON_KEY, stagedAddon, ctx)
  for (const name of libvipsFileNames) {
    await addAsset(assets, files, `${SEA_NATIVE_ASSET_PREFIX}${name}`, join(libvipsDir, name), ctx)
  }
  await addAsset(assets, files, SEA_NATIVE_SKIA_ADDON_KEY, skiaAddon, ctx)
  const skiaIcuData = join(canvasPkg.root, 'icudtl.dat')
  if (existsSync(skiaIcuData)) {
    await addAsset(assets, files, SEA_NATIVE_SKIA_ICU_KEY, skiaIcuData, ctx)
  }
  await addAsset(assets, files, SEA_NATIVE_DUCKDB_ADDON_KEY, stagedDuckdbAddon, ctx)
  await addAsset(assets, files, `${SEA_NATIVE_ASSET_PREFIX}${libduckdbName}`, join(duckdbPkg.root, libduckdbName), ctx)

  const fontsAddon = join(resolvePackageRoot('@kobato/fonts'), 'fonts.node')
  if (!existsSync(fontsAddon)) {
    fail(`@kobato/fonts addon missing: ${fontsAddon}. Run pnpm --filter @kobato/fonts run build first.`)
  }
  await addAsset(assets, files, SEA_NATIVE_FONTS_ADDON_KEY, fontsAddon, ctx)

  await addAsset(assets, files, SEA_NATIVE_META_SHARP_PACKAGE_KEY, join(sharpPkg.root, 'package.json'), ctx)
  const sharpVersions = join(sharpPkg.root, 'versions.json')
  if (existsSync(sharpVersions)) {
    await addAsset(assets, files, SEA_NATIVE_META_SHARP_VERSIONS_KEY, sharpVersions, ctx)
  }
  if (libvipsPkg !== null) {
    await addAsset(assets, files, SEA_NATIVE_META_LIBVIPS_VERSIONS_KEY, join(libvipsPkg.root, 'versions.json'), ctx)
    await addAsset(assets, files, SEA_NATIVE_META_LIBVIPS_PACKAGE_KEY, join(libvipsPkg.root, 'package.json'), ctx)
  }
}

interface PackContext {
  packedDir: string
  rawBytes: number
  packedBytes: number
}

async function addAsset(
  assets: Map<string, string>,
  files: ManifestFileEntry[],
  key: string,
  sourcePath: string,
  ctx: PackContext,
) {
  if (assets.has(key)) {
    fail(`Duplicate SEA asset key ${key} (from ${sourcePath})`)
  }
  const raw = await readFile(sourcePath)
  const packed = shouldPackAsset(key) ? packAssetBytes(raw) : { codec: 'none' as const, bytes: raw }
  ctx.rawBytes += raw.byteLength
  ctx.packedBytes += packed.bytes.byteLength
  let blobPath = sourcePath
  if (packed.codec !== 'none') {
    blobPath = join(ctx.packedDir, key)
    await mkdir(dirname(blobPath), { recursive: true })
    await writeFile(blobPath, packed.bytes)
  }
  assets.set(key, blobPath)
  files.push({ key, path: key, sha256: sha256(raw), codec: packed.codec, size: raw.byteLength })
}

async function addTree(
  assets: Map<string, string>,
  files: ManifestFileEntry[],
  keyPrefix: string,
  root: string,
  ctx: PackContext,
  exclude?: (posixRelativePath: string) => boolean,
) {
  for (const file of await listFiles(root)) {
    const rel = toPosixPath(relative(root, file))
    if (exclude?.(rel)) {
      continue
    }
    await addAsset(assets, files, `${keyPrefix}${rel}`, file, ctx)
  }
}

export async function collectSeaAssets(app: SeaApp = 'kobato') {
  const assets = new Map<string, string>()
  const files: ManifestFileEntry[] = []
  const ctx: PackContext = { packedDir: seaPackedAssetsDir(app), rawBytes: 0, packedBytes: 0 }
  await rm(ctx.packedDir, { recursive: true, force: true })

  if (app === 'sayaka') {
    await addTree(
      assets,
      files,
      SEA_SAYAKA_CLIENT_ASSET_PREFIX,
      join(repoRoot, 'apps', 'sayaka', 'build', 'client'),
      ctx,
    )
  } else {
    await addTree(assets, files, SEA_CLIENT_ASSET_PREFIX, workspaceClientBuildDir(), ctx)

    await addTree(
      assets,
      files,
      SEA_DRIZZLE_ASSET_PREFIX,
      join(repoRoot, 'packages', 'db', 'drizzle'),
      ctx,
      isDrizzleSnapshotArtifact,
    )

    await addAsset(assets, files, SEA_PROCESS_WORKER_BUNDLE_KEY, seaWorkerBundlePath(), ctx)

    await addAsset(assets, files, SEA_SMOKE_WORKER_BUNDLE_KEY, seaSmokeWorkerBundlePath(), ctx)

    await addTree(assets, files, SEA_OBSERVABILITY_ASSET_PREFIX, observabilitySourceAssetsDir(), ctx)

    await addNativeAssets(assets, files, ctx)
  }

  const pkg = await readJson(join(repoRoot, 'apps', app, 'package.json'))
  const manifest: SeaManifest = {
    version: pkg.version ?? fail('package.json has no "version" field'),
    target: `${process.platform}-${process.arch}`,
    files: sortManifestFiles(files),
  }
  await mkdir(seaIntermediatesDir(app), { recursive: true })
  const manifestPath = seaManifestPath(app)
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  assets.set(SEA_MANIFEST_KEY, manifestPath)

  const sorted = new Map([...assets.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  return { assets: sorted, manifest, stats: { rawBytes: ctx.rawBytes, packedBytes: ctx.packedBytes } }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { assets, manifest, stats } = await collectSeaAssets()
  const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1)
  writeLine(
    `Collected ${assets.size} assets for ${manifest.target} (${manifest.files.length} manifest files, ` +
      `${mb(stats.rawBytes)} MB raw -> ${mb(stats.packedBytes)} MB packed)`,
  )
}
