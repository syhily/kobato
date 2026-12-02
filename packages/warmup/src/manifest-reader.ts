import type { WarmupManifest } from '@kobato/warmup/warmup-manifest'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { WARMUP_MANIFEST_FILE_NAME } from '@kobato/warmup/protocol'
import { isWarmupManifest } from '@kobato/warmup/warmup-manifest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { matchRoutes, type RouteObject } from 'react-router'

export interface WarmupManifestReader {
  getWarmupManifest(): WarmupManifest | null
  getCriticalChunksForPathname(pathname: string): string[] | null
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

export function createWarmupManifestReader(assetsDir: () => string): WarmupManifestReader {
  let cached: WarmupManifest | null | undefined
  let routeTreeCache: RouteObject[] | undefined

  function getWarmupManifest(): WarmupManifest | null {
    if (cached !== undefined) {
      return cached
    }
    try {
      const file = join(assetsDir(), WARMUP_MANIFEST_FILE_NAME)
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

  function getCriticalChunksForPathname(pathname: string): string[] | null {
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

  return { getWarmupManifest, getCriticalChunksForPathname }
}
