import { readSource, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const ROUTE_DIRS = ['apps/kobato/src/routes/admin', 'apps/kobato/src/routes/editor'] as const

function routeFiles(): { path: string; source: string }[] {
  return ROUTE_DIRS.flatMap((dir) =>
    walkFiles(dir, { extensions: ['.ts', '.tsx'], missing: 'skip' }).map((file) => ({
      path: file,
      source: readSource(file),
    })),
  )
}

function clientLoaderBody(source: string): string | null {
  const start = source.search(/export\s+(?:async\s+function|const)\s+clientLoader\b/)
  if (start === -1) {
    return null
  }
  const braceStart = source.indexOf('{', start)
  if (braceStart === -1) {
    return null
  }
  let depth = 0
  for (let i = braceStart; i < source.length; i += 1) {
    if (source[i] === '{') {
      depth += 1
    } else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) {
        return source.slice(braceStart, i + 1)
      }
    }
  }
  return source.slice(braceStart)
}

function routeClientLoadersCallingOrpc(files: readonly { path: string; source: string }[]): string[] {
  return files
    .filter((file) => {
      const body = clientLoaderBody(file.source)
      return body !== null && /\borpc\.(admin|account|public)\.[a-zA-Z.]+\(/.test(body)
    })
    .map((file) => file.path)
}

describe('T3 route data loading via TanStack Query cache', () => {
  it('never calls orpc.* directly inside admin/editor clientLoaders', () => {
    expect(routeClientLoadersCallingOrpc(routeFiles())).toEqual([])
  })

  it('detects direct orpc business calls inside synthetic clientLoader samples with positive probes', () => {
    const bad = 'export async function clientLoader() { return orpc.admin.posts.list({ offset: 0 }) }'
    const okPrefetch =
      'export async function clientLoader() { await queryClient.query(orpcQuery.admin.posts.list.queryOptions({ input: {} })) }'
    expect(
      routeClientLoadersCallingOrpc([
        { path: 'bad.tsx', source: bad },
        { path: 'ok.tsx', source: okPrefetch },
      ]),
    ).toEqual(['bad.tsx'])
  })

  it('reads route data from useQuery or useSuspenseQuery and never from Outlet settings/user context', () => {
    const dataRouteOffenders = routeFiles()
      .filter((file) => {
        const source = file.source
        return (
          (source.includes('orpcQuery.') || source.includes('rootBootstrapQueryOptions')) &&
          (source.includes('loaderData.') || source.includes('useOutletContext'))
        )
      })
      .map((file) => file.path)
    expect(dataRouteOffenders).toEqual([])
  })
})
