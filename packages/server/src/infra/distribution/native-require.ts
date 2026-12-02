import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { RELEASE_LAYOUT, releaseDir } from '@kobato/server/infra/distribution/layout'
import { releaseNativeBindingRoutes } from '@kobato/server/infra/distribution/native-bindings'
import { createRequire, Module } from 'node:module'
import { join } from 'node:path'

const nodeRequire = createRequire(import.meta.url)

type ModuleLoad = (request: string, parent: Module | undefined, isMain: boolean) => unknown

const BINDING_HOOK_SLOT = Symbol.for('kobato.server.native-binding-locator')

const BINDING_FAMILIES: readonly { prefix: string; require: () => NodeJS.Require }[] = [
  {
    prefix: '@img/sharp-',
    require: () => createRequire(nodeRequire.resolve('sharp/package.json')),
  },
  {
    prefix: '@napi-rs/canvas-',
    require: () => createRequire(nodeRequire.resolve('@napi-rs/canvas/package.json')),
  },
  {
    prefix: '@duckdb/node-bindings-',
    require: () => {
      const apiRequire = createRequire(nodeRequire.resolve('@duckdb/node-api/package.json'))
      return createRequire(apiRequire.resolve('@duckdb/node-bindings/package.json'))
    },
  },
]

const familyRequires = new Map<string, NodeJS.Require>()

function familyFor(request: string): string | null {
  for (const { prefix } of BINDING_FAMILIES) {
    if (request.startsWith(prefix)) {
      return prefix
    }
  }
  return null
}

function familyRequire(prefix: string): NodeJS.Require | null {
  const existing = familyRequires.get(prefix)
  if (existing !== undefined) {
    return existing
  }
  const family = BINDING_FAMILIES.find((entry) => entry.prefix === prefix)
  if (family === undefined) {
    return null
  }
  try {
    const created = family.require()
    familyRequires.set(prefix, created)
    return created
  } catch {
    return null
  }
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

export function nativeRequire(specifier: string): unknown {
  const target = releaseRouteMap()?.get(specifier)
  return target === undefined ? nodeRequire(specifier) : nodeRequire(target)
}

const moduleInternals = unsafeCast<{ _load: ModuleLoad }>(Module)
const originalLoad = moduleInternals._load

function installNativeBindingLocator(): void {
  const slots = unsafeCast<Record<symbol, boolean>>(globalThis)
  if (slots[BINDING_HOOK_SLOT] === true) {
    return
  }
  slots[BINDING_HOOK_SLOT] = true
  moduleInternals._load = (request, parent, isMain) => {
    const routes = releaseRouteMap()
    if (routes !== null) {
      const target = routes.get(request)
      return originalLoad.call(Module, target ?? request, parent, isMain)
    }
    const prefix = familyFor(request)
    if (prefix !== null) {
      const anchored = familyRequire(prefix)
      if (anchored !== null) {
        try {
          return anchored(request)
        } catch {}
      }
    }
    return originalLoad.call(Module, request, parent, isMain)
  }
}

installNativeBindingLocator()
