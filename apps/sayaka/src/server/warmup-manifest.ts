import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { matchRoutes, type RouteObject } from 'react-router'

import type { WarmupManifest } from '@/route-warmup/warmup-manifest'

import { isWarmupManifest } from '@/route-warmup/warmup-manifest'
import { seaVfsRoot } from '@/server/sea'
import { SEA_SAYAKA_CLIENT_ASSET_PREFIX } from '@/server/sea-assets'

let cached: WarmupManifest | null | undefined

let testAssetsDir: string | null = null

let routeTreeCache: RouteObject[] | undefined

export function __setWarmupAssetsDirForTests(dir: string | null): void {
  testAssetsDir = dir
  cached = undefined
  routeTreeCache = undefined
}

function assetsRoot(): string {
  const diskRoot = testAssetsDir ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'assets')
  const root = seaVfsRoot()
  return root === null ? diskRoot : join(root, SEA_SAYAKA_CLIENT_ASSET_PREFIX, 'assets')
}

export function getWarmupManifest(): WarmupManifest | null {
  if (cached !== undefined) {
    return cached
  }
  if (import.meta.env.DEV && testAssetsDir === null) {
    cached = null
    return null
  }

  try {
    const file = join(assetsRoot(), 'warmup-manifest.json')
    if (!existsSync(file)) {
      cached = null
      return null
    }
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!isWarmupManifest(parsed)) {
      cached = null
      return null
    }
    cached = parsed
    return cached
  } catch {
    cached = null
    return null
  }
}

function buildRouteTree(routes: WarmupManifest['routes']): RouteObject[] {
  const childrenByParent = new Map<string, string[]>()
  const byId = new Map(routes.map((route) => [route.id, route]))
  for (const route of routes) {
    const parentId = route.parentId ?? ''
    const siblings = childrenByParent.get(parentId)
    if (siblings) {
      siblings.push(route.id)
    } else {
      childrenByParent.set(parentId, [route.id])
    }
  }

  function build(id: string): RouteObject {
    const route = byId.get(id)
    const children = (childrenByParent.get(id) ?? []).map((child) => build(child))
    return unsafeCast<RouteObject>({
      id,
      path: route?.path,
      index: route?.index,
      children: children.length > 0 ? children : undefined,
    })
  }

  return [build('root')]
}

export function getCriticalChunksForPathname(pathname: string): string[] | null {
  const manifest = getWarmupManifest()
  if (!manifest) {
    return null
  }

  if (!routeTreeCache) {
    routeTreeCache = buildRouteTree(manifest.routes)
  }

  const matches = matchRoutes(routeTreeCache, pathname)
  if (!matches || matches.length === 0) {
    return null
  }

  const byId = new Map(manifest.routes.map((route) => [route.id, route]))
  const chunks = new Set<string>(manifest.entry)
  for (const match of matches) {
    const id = match.route.id
    if (typeof id !== 'string') {
      continue
    }
    for (const chunk of byId.get(id)?.chunks ?? []) {
      chunks.add(chunk)
    }
  }
  return [...chunks]
}
