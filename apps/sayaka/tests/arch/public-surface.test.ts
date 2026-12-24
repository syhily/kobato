import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path/posix'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = process.cwd()

function read(path: string): string {
  return readFileSync(join(REPO_ROOT, path), 'utf8')
}

function sourceFiles(root: string, out: string[] = []): string[] {
  for (const entry of readdirSync(join(REPO_ROOT, root), { withFileTypes: true })) {
    const full = join(root, entry.name)
    if (entry.isDirectory()) {
      sourceFiles(full, out)
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      out.push(full)
    }
  }
  return out
}

const FORWARDER_FILE = 'packages/sdk/src/server/forward.ts'
const FORWARDER_FAMILIES = "const FORWARDED_FAMILIES = ['/rpc', '/admin', '/editor'] as const"

const ROUTES_FILE = 'apps/sayaka/src/routes.ts'
const PERIMETER_FILE = 'apps/sayaka/src/server/perimeter.ts'

const SAYAKA_DOCUMENT_ROUTE_ROWS = [
  "route('robots.txt', 'routes/robots-txt.ts')",
  "route('manifest.webmanifest', 'routes/manifest-webmanifest.ts')",
  "route('tags', 'routes/tags.ts')",
  "route('search', 'routes/search.ts')",
]

const SAYAKA_RESOURCE_ROUTE_LOADERS = [
  'routes/feed.ts',
  'routes/feed-atom.ts',
  'routes/sitemap-xml.ts',
  'routes/branding-asset.ts',
  'routes/images-og.ts',
  'routes/images-og-category.ts',
  'routes/images-calendar.ts',
  'routes/images-calendar-dark.ts',
  'routes/images-avatar.ts',
  'routes/fonts-embedded.ts',
  'routes/storage.ts',
  'server/resource-response.ts',
  'server/png-route.ts',
]

const PERIMETER_HANDLER_ROWS = ['app.use(perimeter.rumIntakeRelay)', 'app.use(perimeter.webmentionReceive)']

describe('sayaka public surface — forwarding is final', () => {
  it('forwards the /rpc, /admin, /editor families plus public HTTP resource paths', () => {
    expect(read(FORWARDER_FILE)).toContain(FORWARDER_FAMILIES)
    expect(read(FORWARDER_FILE)).toContain('isPublicResourcePath(c.req.path)')
  })

  it('keeps no forwarding module of its own — the forwarder is @kobato/sdk', () => {
    const forwarders = sourceFiles('apps/sayaka/src').filter((file) => read(file).includes('forwardToKobato'))
    expect(forwarders).toEqual([])
    expect(existsSync(join(REPO_ROOT, 'apps/sayaka/src/server/forward.ts'))).toBe(false)
    expect(existsSync(join(REPO_ROOT, 'apps/sayaka/src/server/forward-legacy-resources.ts'))).toBe(false)
    expect(read(PERIMETER_FILE)).not.toContain('forwardLegacyResources')
  })

  it('answers the two inbound protocols in the perimeter itself — never by forwarding', () => {
    const perimeter = read(PERIMETER_FILE)
    for (const row of PERIMETER_HANDLER_ROWS) {
      expect(perimeter).toContain(row)
    }
    expect(perimeter).not.toContain("'/webmention'")
    expect(perimeter).not.toContain('/api/rum/intake')
  })

  it('serves binary, feed and sitemap URLs by proxying to kobato plain HTTP, not React Router loaders', () => {
    const routes = read(ROUTES_FILE)
    for (const row of SAYAKA_DOCUMENT_ROUTE_ROWS) {
      expect(routes).toContain(row)
    }
    for (const loader of SAYAKA_RESOURCE_ROUTE_LOADERS) {
      expect(existsSync(join(REPO_ROOT, 'apps/sayaka/src', loader))).toBe(false)
    }
    expect(routes).not.toContain('routes/storage.ts')
    expect(routes).not.toContain('routes/feed.ts')
  })
})
