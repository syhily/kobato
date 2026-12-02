import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { fail } from '@kobato/pack/instance/process'
import {
  canvasTriple,
  duckdbPlatformArch,
  FONTS_ADDON_SPEC,
  releaseNativeBindingRoutes,
  requiredPlatformPackages,
  sharpPlatform,
} from '@kobato/server/infra/distribution/native-bindings'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { cp, mkdir, readFile, readdir, realpath, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

export const NATIVE_ROOT_PACKAGES = ['sharp', '@napi-rs/canvas', '@duckdb/node-api', '@kobato/fonts'] as const

const WORKSPACE_ADDON = '@kobato/fonts'
const PACKAGE_SEARCH_DEPTH = 12

interface PackageJson {
  name: string
  version: string
}

export interface StagedNativeFile {
  path: string
  source: string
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

async function requiredPackage(name: string, anchorDir: string): Promise<{ dir: string; version: string }> {
  const dir = await locatePackage(name, anchorDir)
  if (dir === null) {
    fail(`${name} is not installed beside ${anchorDir}. Run pnpm install first.`)
  }
  const pkg = await readPackageJson(dir)
  if (pkg === null) {
    fail(`${name} has no readable package.json at ${dir}`)
  }
  return { dir, version: pkg.version }
}

function isDynamicLibraryFile(name: string): boolean {
  return name.endsWith('.node') || name.endsWith('.dylib') || /\.so(\.\d+)*$/.test(name)
}

async function stageFile(source: string, dest: string): Promise<void> {
  await mkdir(dirname(dest), { recursive: true })
  await cp(source, dest)
}

async function stageSharpBinding(destRoot: string, routes: Map<string, string>): Promise<StagedNativeFile[]> {
  const platform = sharpPlatform()
  const anchor = await requiredPackage('sharp', REPO_ROOT)
  const pkg = await requiredPackage(`@img/sharp-${platform}`, anchor.dir)
  const libDir = join(pkg.dir, 'lib')
  const entries = await readdir(libDir)
  const binding = entries.find((name) => name.endsWith('.node'))
  if (binding === undefined) {
    fail(`@img/sharp-${platform} has no .node binding under ${libDir}`)
  }
  const path = routes.get(`@img/sharp-${platform}/sharp.node`) ?? fail(`no natives route for @img/sharp-${platform}`)
  await stageFile(join(libDir, binding), join(destRoot, path))
  return [{ path, source: `@img/sharp-${platform}@${pkg.version}` }]
}

async function stageLibvips(destRoot: string): Promise<StagedNativeFile[]> {
  const platform = sharpPlatform()
  const name = `@img/sharp-libvips-${platform}`
  if (!requiredPlatformPackages().includes(name)) {
    return []
  }
  const anchor = await requiredPackage('sharp', REPO_ROOT)
  const pkg = await requiredPackage(name, anchor.dir)
  const libDir = join(pkg.dir, 'lib')
  const entries = await readdir(libDir)
  const libraries = entries.filter(isDynamicLibraryFile)
  if (libraries.length === 0) {
    fail(`${name} has no dynamic libraries under ${libDir}`)
  }
  const staged: StagedNativeFile[] = []
  for (const library of libraries) {
    const path = `sharp-libvips-${platform}/lib/${library}`
    await stageFile(join(libDir, library), join(destRoot, path))
    staged.push({ path, source: `${name}@${pkg.version}` })
  }
  return staged
}

async function stageCanvasBinding(destRoot: string, routes: Map<string, string>): Promise<StagedNativeFile[]> {
  const triple = canvasTriple()
  const anchor = await requiredPackage('@napi-rs/canvas', REPO_ROOT)
  const pkg = await requiredPackage(`@napi-rs/canvas-${triple}`, anchor.dir)
  const entries = await readdir(pkg.dir)
  const binding = entries.find((name) => name.endsWith('.node'))
  if (binding === undefined) {
    fail(`@napi-rs/canvas-${triple} has no .node binding at ${pkg.dir}`)
  }
  const path = routes.get(`@napi-rs/canvas-${triple}`) ?? fail(`no natives route for @napi-rs/canvas-${triple}`)
  await stageFile(join(pkg.dir, binding), join(destRoot, path))
  return [{ path, source: `@napi-rs/canvas-${triple}@${pkg.version}` }]
}

async function stageDuckdbBinding(destRoot: string, routes: Map<string, string>): Promise<StagedNativeFile[]> {
  const platform = duckdbPlatformArch()
  const anchor = await requiredPackage('@duckdb/node-api', REPO_ROOT)
  const bindings = await requiredPackage('@duckdb/node-bindings', anchor.dir)
  const pkg = await requiredPackage(`@duckdb/node-bindings-${platform}`, bindings.dir)
  const specifier = `@duckdb/node-bindings-${platform}/duckdb.node`
  const bindingRoute = routes.get(specifier) ?? fail(`no natives route for ${specifier}`)
  const entries = await readdir(pkg.dir)
  const libraries = entries.filter(isDynamicLibraryFile)
  if (!libraries.includes('duckdb.node')) {
    fail(`@duckdb/node-bindings-${platform} has no duckdb.node at ${pkg.dir}`)
  }
  const staged: StagedNativeFile[] = []
  for (const library of libraries) {
    const path = library === 'duckdb.node' ? bindingRoute : join(dirname(bindingRoute), library)
    await stageFile(join(pkg.dir, library), join(destRoot, path))
    staged.push({ path, source: `@duckdb/node-bindings-${platform}@${pkg.version}` })
  }
  return staged
}

async function stageFontsAddon(destRoot: string, routes: Map<string, string>): Promise<StagedNativeFile[]> {
  const dir = await locatePackage(WORKSPACE_ADDON, REPO_ROOT)
  if (dir === null) {
    fail(`${WORKSPACE_ADDON} is not resolvable. Run pnpm install first.`)
  }
  const addonPath = join(dir, 'fonts.node')
  if ((await stat(addonPath).catch(() => null)) === null) {
    fail(`${WORKSPACE_ADDON} addon missing: ${addonPath}. Run pnpm --filter @kobato/fonts run build first.`)
  }
  const pkg = await readPackageJson(dir)
  if (pkg === null) {
    fail(`${WORKSPACE_ADDON} has no readable package.json at ${dir}`)
  }
  const path = routes.get(FONTS_ADDON_SPEC) ?? fail(`no natives route for ${FONTS_ADDON_SPEC}`)
  await stageFile(addonPath, join(destRoot, path))
  return [{ path, source: `${WORKSPACE_ADDON}@${pkg.version}` }]
}

export async function stageNativeBinaries(destRoot: string): Promise<StagedNativeFile[]> {
  const routes = new Map(releaseNativeBindingRoutes().map((route) => [route.specifier, route.path]))
  await mkdir(destRoot, { recursive: true })
  const staged: StagedNativeFile[] = [
    ...(await stageSharpBinding(destRoot, routes)),
    ...(await stageLibvips(destRoot)),
    ...(await stageCanvasBinding(destRoot, routes)),
    ...(await stageDuckdbBinding(destRoot, routes)),
    ...(await stageFontsAddon(destRoot, routes)),
  ]
  return staged.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}
