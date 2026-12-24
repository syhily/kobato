import { RELEASE_LAYOUT, releaseDir } from '@kobato/server/infra/distribution/layout'
import { releaseNativeBindingRoutes } from '@kobato/server/infra/distribution/native-bindings'
import { getGlobalSlot, setGlobalSlot } from '@kobato/server/infra/global-slot'
import { createRequire, Module } from 'node:module'
import { join } from 'node:path'

const nodeRequire = createRequire(import.meta.url)

type ModuleLoad = (request: string, parent: Module | undefined, isMain: boolean) => unknown

const BINDING_HOOK_SLOT = Symbol.for('kobato.server.native-binding-locator')

const BINDING_FAMILIES: readonly { prefix: string; wrapper: () => string }[] = [
  { prefix: '@img/sharp-', wrapper: () => nodeRequire.resolve('sharp') },
  { prefix: '@napi-rs/canvas-', wrapper: () => nodeRequire.resolve('@napi-rs/canvas') },
  {
    prefix: '@duckdb/node-bindings-',
    wrapper: () => createRequire(nodeRequire.resolve('@duckdb/node-api')).resolve('@duckdb/node-bindings'),
  },
  { prefix: 'font-shard-', wrapper: () => nodeRequire.resolve('font-shard') },
]

function familyFor(request: string): string | null {
  for (const { prefix } of BINDING_FAMILIES) {
    if (request.startsWith(prefix)) {
      return prefix
    }
  }
  return null
}

function wrapperEntryOf(prefix: string): string | null {
  const family = BINDING_FAMILIES.find((entry) => entry.prefix === prefix)
  if (family === undefined) {
    return null
  }
  try {
    return family.wrapper()
  } catch {
    return null
  }
}

export interface NativeBindingFamily {
  readonly prefix: string
  readonly wrapperEntry: string | null
}

export function nativeBindingFamilies(): readonly NativeBindingFamily[] {
  return BINDING_FAMILIES.map((family) => ({ prefix: family.prefix, wrapperEntry: wrapperEntryOf(family.prefix) }))
}

const familyRequires = new Map<string, NodeJS.Require>()

function familyRequire(prefix: string): NodeJS.Require | null {
  const existing = familyRequires.get(prefix)
  if (existing !== undefined) {
    return existing
  }
  const wrapperEntry = wrapperEntryOf(prefix)
  if (wrapperEntry === null) {
    return null
  }
  const created = createRequire(wrapperEntry)
  familyRequires.set(prefix, created)
  return created
}

let releaseRoutes: Map<string, string> | null | undefined

function releaseRouteMap(): Map<string, string> | null {
  if (releaseRoutes === undefined) {
    const dir = releaseDir()
    releaseRoutes =
      dir === null
        ? null
        : new Map(
            releaseNativeBindingRoutes().map((route) => [
              route.specifier,
              join(dir, RELEASE_LAYOUT.natives, route.path),
            ]),
          )
  }
  return releaseRoutes
}

function locateNative(request: string): string | undefined {
  const target = releaseRouteMap()?.get(request)
  if (target !== undefined) {
    return target
  }
  const prefix = familyFor(request)
  const anchored = prefix === null ? null : familyRequire(prefix)
  if (anchored === null) {
    return undefined
  }
  try {
    return anchored.resolve(request)
  } catch {
    return undefined
  }
}

function nativeRequirePath(specifier: string): string {
  return locateNative(specifier) ?? nodeRequire.resolve(specifier)
}

export function nativeRequire(specifier: string): unknown {
  return nodeRequire(nativeRequirePath(specifier))
}

function isModuleLoader(value: unknown): value is ModuleLoad {
  return typeof value === 'function'
}

function installNativeBindingLocator(): void {
  if (getGlobalSlot(BINDING_HOOK_SLOT) === true) {
    return
  }
  setGlobalSlot(BINDING_HOOK_SLOT, true)
  const originalLoad: unknown = Reflect.get(Module, '_load')
  if (!isModuleLoader(originalLoad)) {
    return
  }
  Reflect.set(Module, '_load', (request: string, parent: Module | undefined, isMain: boolean) =>
    originalLoad.call(Module, locateNative(request) ?? request, parent, isMain),
  )
}

installNativeBindingLocator()
