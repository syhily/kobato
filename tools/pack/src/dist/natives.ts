import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { fail, writeLine } from '@kobato/pack/instance/process'
import { FONTS_ADDON_SPEC } from '@kobato/server/infra/distribution/native-require'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { cp, mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

export const NATIVE_ROOT_PACKAGES = ['sharp', '@napi-rs/canvas', '@duckdb/node-api', '@kobato/fonts'] as const

const WORKSPACE_ADDON = '@kobato/fonts'
const PACKAGE_SEARCH_DEPTH = 12

interface PackageJson {
  name: string
  version: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
}

export interface StagedPackage {
  name: string
  version: string
}

function isMuslLinux(): boolean {
  if (typeof process.report?.getReport !== 'function') {
    return false
  }
  const report = unsafeCast<{ header?: { glibcVersionRuntime?: string } }>(process.report.getReport())
  return report.header?.glibcVersionRuntime === undefined
}

function libcSuffix(): string {
  return process.platform === 'linux' && isMuslLinux() ? 'musl' : ''
}

export function sharpPlatform(): string {
  return `${process.platform}${libcSuffix()}-${process.arch}`
}

export function canvasTriple(): string {
  if (process.platform === 'linux') {
    return `linux-${process.arch}-${isMuslLinux() ? 'musl' : 'gnu'}`
  }
  if (process.platform === 'win32') {
    return `win32-${process.arch}-msvc`
  }
  return `${process.platform}-${process.arch}`
}

export function duckdbPlatformArch(): string {
  return process.platform === 'linux' && isMuslLinux()
    ? `linux-${process.arch}-musl`
    : `${process.platform}-${process.arch}`
}

export function requiredPlatformPackages(): string[] {
  const required = [
    `@img/sharp-${sharpPlatform()}`,
    `@napi-rs/canvas-${canvasTriple()}`,
    `@duckdb/node-bindings-${duckdbPlatformArch()}`,
  ]
  if (process.platform === 'linux' || process.platform === 'darwin') {
    required.push(`@img/sharp-libvips-${sharpPlatform()}`)
  }
  return required
}

async function readPackageJson(dir: string): Promise<PackageJson | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(join(dir, 'package.json'), 'utf-8'))
    if (typeof parsed !== 'object' || parsed === null) {
      return null
    }
    const candidate = unsafeCast<Record<string, unknown>>(parsed)
    if (typeof candidate.name !== 'string' || typeof candidate.version !== 'string') {
      return null
    }
    return unsafeCast<PackageJson>(parsed)
  } catch {
    return null
  }
}

async function isPackageDir(dir: string, name: string): Promise<boolean> {
  const pkg = await readPackageJson(dir)
  return pkg?.name === name
}

async function packageDirOf(entryPath: string, name: string): Promise<string | null> {
  let dir = dirname(entryPath)
  for (let depth = 0; depth < PACKAGE_SEARCH_DEPTH; depth += 1) {
    if (await isPackageDir(dir, name)) {
      return realpath(dir)
    }
    const parent = dirname(dir)
    if (parent === dir) {
      return null
    }
    dir = parent
  }
  return null
}

export async function locatePackage(name: string, dependentDir: string): Promise<string | null> {
  const sibling = join(dirname(dependentDir), name)
  if (await isPackageDir(sibling, name)) {
    return realpath(sibling)
  }
  const require = createRequire(join(dependentDir, 'package.json'))
  for (const specifier of [`${name}/package.json`, name]) {
    try {
      const resolved = require.resolve(specifier)
      const dir = await packageDirOf(resolved, name)
      if (dir !== null) {
        return dir
      }
    } catch {}
  }
  return null
}

function dependencyNames(pkg: PackageJson): string[] {
  return Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })
}

export interface NativeClosure {
  packages: StagedPackage[]
}

async function collect(name: string, dependentDir: string, seen: Map<string, StagedPackage & { dir: string }>) {
  if (seen.has(name)) {
    return
  }
  const dir = await locatePackage(name, dependentDir)
  if (dir === null) {
    return
  }
  const pkg = await readPackageJson(dir)
  if (pkg === null) {
    return
  }
  seen.set(name, { name, version: pkg.version, dir })
  for (const dependency of dependencyNames(pkg)) {
    await collect(dependency, dir, seen)
  }
}

export async function resolveNativeClosure(): Promise<Map<string, StagedPackage & { dir: string }>> {
  const seen = new Map<string, StagedPackage & { dir: string }>()
  for (const root of NATIVE_ROOT_PACKAGES) {
    await collect(root, REPO_ROOT, seen)
  }
  const missing = requiredPlatformPackages().filter((name) => !seen.has(name))
  if (missing.length > 0) {
    fail(
      `Native platform packages missing for ${process.platform}-${process.arch}: ${missing.join(', ')}. Run pnpm install first.`,
    )
  }
  return seen
}

async function copyWorkspaceAddon(dir: string, dest: string): Promise<void> {
  await mkdir(dest, { recursive: true })
  const pkg = await readPackageJson(dir)
  if (pkg === null) {
    fail(`@kobato/fonts has no readable package.json at ${dir}`)
  }
  const addonFile = FONTS_ADDON_SPEC.slice(`${WORKSPACE_ADDON}/`.length)
  const addonPath = join(dir, addonFile)
  if (!(await stat(addonPath).catch(() => null))) {
    fail(`${WORKSPACE_ADDON} addon missing: ${addonPath}. Run pnpm --filter @kobato/fonts run build first.`)
  }
  await writeFile(
    join(dest, 'package.json'),
    `${JSON.stringify(
      {
        name: pkg.name,
        version: pkg.version,
        private: true,
        type: 'module',
        exports: { [`./${addonFile}`]: `./${addonFile}`, './package.json': './package.json' },
      },
      null,
      2,
    )}\n`,
  )
  await cp(addonPath, join(dest, addonFile))
}

export async function stageNativeModules(destRoot: string): Promise<StagedPackage[]> {
  const closure = await resolveNativeClosure()
  await mkdir(destRoot, { recursive: true })
  for (const pkg of closure.values()) {
    const dest = join(destRoot, pkg.name)
    if (pkg.name === WORKSPACE_ADDON) {
      await copyWorkspaceAddon(pkg.dir, dest)
    } else {
      await cp(pkg.dir, dest, { recursive: true, dereference: true })
    }
    writeLine(`    node_modules/${pkg.name}@${pkg.version}`)
  }
  return [...closure.values()]
    .map(({ name, version }) => ({ name, version }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}
