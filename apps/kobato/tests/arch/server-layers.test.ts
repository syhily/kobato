import { readRaw, readSource, walkFiles } from '@tests/arch/repo-files'
import { diffAuditedEdges } from '@tests/arch/repo-graph'
import { importsOf, specifiersOf } from '@tests/arch/repo-imports'
import { resolveImport } from '@tests/arch/workspace-specifier'
import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SERVER_DIR = 'packages/server/src'
const SERVER_SPECIFIER = '@kobato/server/'

interface Classified {
  layer: string | null
  domain: string | null
}

function classify(serverPath: string): Classified {
  if (serverPath.startsWith('domains/')) {
    return { layer: 'domains', domain: serverPath.slice('domains/'.length).split('/')[0] }
  }
  const layer = ['infra', 'http', 'render', 'bootstrap', 'assets', 'floor'].find((entry) =>
    serverPath.startsWith(`${entry}/`),
  )
  return layer === undefined ? { layer: null, domain: null } : { layer, domain: null }
}

const scanned = walkFiles(SERVER_DIR).flatMap((file) => {
  const path = file.slice(SERVER_DIR.length + 1)
  const source = classify(path)
  return specifiersOf(file).map((specifier) => {
    const resolved = resolveImport(file, specifier)
    const isServerInternal = specifier.startsWith(SERVER_SPECIFIER) || resolved?.startsWith(`${SERVER_DIR}/`) === true
    const serverRel = isServerInternal
      ? specifier.startsWith(SERVER_SPECIFIER)
        ? specifier.slice(SERVER_SPECIFIER.length)
        : (resolved ?? '').slice(SERVER_DIR.length + 1)
      : ''
    return {
      path,
      specifier,
      source,
      target: isServerInternal ? classify(serverRel) : null,
      serverRel,
    }
  })
})

function offendersOf(entries: typeof scanned): string[] {
  return entries.map((entry) => `packages/server/src/${entry.path}: ${entry.specifier}`)
}

const RENDER_DOMAIN_IMPORTS: Record<string, readonly string[]> = {
  'feed/generator.tsx': [
    'domains/publishing/body-html',
    'domains/publishing/feed',
    'domains/taxonomies/categories/query',
    'domains/taxonomies/tags/service',
  ],
  'og/assets.ts': ['domains/media/branding/routes'],
  'seo/listing-seo.ts': ['domains/publishing/model'],
  'warmup/content-cache.ts': ['domains/publishing/render-warmup', 'domains/publishing/types'],
}

const ALLOWED_CROSS_DOMAIN_IMPORTS: Record<string, readonly string[]> = {
  analytics: [],
  audit: [],
  backup: [],
  engagement: ['analytics', 'audit', 'identity', 'publishing'],
  friends: ['media'],
  identity: ['audit', 'settings'],
  media: ['audit', 'identity', 'settings'],
  music: ['identity'],
  newsletter: [],
  notifications: ['identity'],
  observability: [],
  publishing: ['engagement', 'identity', 'media', 'settings'],
  settings: [],
  taxonomies: ['media', 'publishing'],
  update: [],
}

const EXPECTED_DOMAIN_NAMES = [
  'analytics',
  'audit',
  'backup',
  'engagement',
  'friends',
  'identity',
  'media',
  'music',
  'newsletter',
  'notifications',
  'observability',
  'publishing',
  'settings',
  'taxonomies',
  'update',
] as const

const PUBLIC_DOMAIN_FILES = new Set(['service.ts', 'query.ts', 'types.ts', 'model.ts'])

interface CrossDomainTarget {
  sourceDomain: string
  targetDomain: string
  targetRelativePath: string
}

function crossDomainEntries(entries: readonly (typeof scanned)[number][]): CrossDomainTarget[] {
  const out: CrossDomainTarget[] = []
  for (const entry of entries) {
    if (entry.source.domain === null) {
      continue
    }
    const targetDomain = entry.target?.domain ?? null
    if (targetDomain === null || targetDomain === entry.source.domain) {
      continue
    }
    const rel = entry.serverRel.slice('domains/'.length).split('/').slice(1).join('/') + '.ts'
    out.push({ sourceDomain: entry.source.domain, targetDomain, targetRelativePath: rel })
  }
  return out
}

function nonPublicSurfaceTargets(targets: readonly CrossDomainTarget[]): CrossDomainTarget[] {
  return targets.filter((t) => !PUBLIC_DOMAIN_FILES.has(t.targetRelativePath))
}

describe('server layers', () => {
  it('reads no import.meta.hot — the dev host loads the graph through ssrLoadModule, whose runner has hmr: false, so the run-once state lives in the dev-host store', () => {
    const offenders = walkFiles(SERVER_DIR).filter((file) => readRaw(file).includes('import.meta.hot'))
    expect(
      offenders,
      'an HMR boundary or hot.data carrier in the server graph is dead code; use infra/dev-host-state',
    ).toEqual([])
  })

  it('references rawMessageDescriptor only in infra/http/errors', () => {
    const files = walkFiles(SERVER_DIR)
      .filter((file) => readSource(file).includes('rawMessageDescriptor'))
      .map((file) => file.slice(SERVER_DIR.length + 1))
    expect(
      files,
      "the raw passthrough wraps text kobato did not author — a throw site carries descriptorFor(…) or the code's default descriptor; drop a row once its file stops referencing the passthrough",
    ).toEqual(['infra/http/errors.ts'])
  })

  it('infra imports no domains/http/render/bootstrap module', () => {
    const banned = new Set(['domains', 'http', 'render', 'bootstrap'])
    const offenders = offendersOf(
      scanned.filter(
        (entry) =>
          entry.source.layer === 'infra' &&
          entry.target !== null &&
          entry.target.layer !== null &&
          banned.has(entry.target.layer),
      ),
    )
    expect(offenders, 'infra is the technical-leaf layer — it must know no upper module').toEqual([])
  })

  it('floor imports no infra/domains/http/render/bootstrap module', () => {
    const banned = new Set(['infra', 'domains', 'http', 'render', 'bootstrap'])
    const offenders = offendersOf(
      scanned.filter(
        (entry) =>
          entry.source.layer === 'floor' &&
          entry.target !== null &&
          entry.target.layer !== null &&
          banned.has(entry.target.layer),
      ),
    )
    expect(offenders, 'floor is the server-only vocabulary layer — it must know no other layer of the package').toEqual(
      [],
    )
  })

  it('domains import no bootstrap/http/render module', () => {
    const banned = new Set(['bootstrap', 'http', 'render'])
    const offenders = offendersOf(
      scanned.filter(
        (entry) =>
          entry.source.layer === 'domains' &&
          entry.target !== null &&
          entry.target.layer !== null &&
          banned.has(entry.target.layer),
      ),
    )
    expect(offenders, 'composition roots and perimeters wire domains, never the reverse').toEqual([])
  })

  it('render imports no http module', () => {
    const offenders = offendersOf(
      scanned.filter((entry) => entry.source.layer === 'render' && entry.target?.layer === 'http'),
    )
    expect(offenders, 'render output never crosses the HTTP perimeter').toEqual([])
  })

  it('nothing inside the package imports the composition root', () => {
    const offenders = offendersOf(
      scanned.filter(
        (entry) => entry.serverRel === 'bootstrap/start-kobato.ts' || entry.serverRel === 'bootstrap/start-kobato',
      ),
    )
    expect(
      offenders,
      'start-kobato is the composition root the kobato app calls — nothing inside the package imports it',
    ).toEqual([])
  })

  it('render domain consumers equal the audited module table exactly', () => {
    const actual = new Map<string, string[]>()
    for (const entry of scanned) {
      if (entry.source.layer !== 'render') {
        continue
      }
      const targetDomain = entry.target?.domain ?? null
      if (targetDomain === null) {
        continue
      }
      const file = entry.path.slice('render/'.length)
      const sites = actual.get(file) ?? []
      sites.push(entry.serverRel.replace(/\.ts$/, ''))
      actual.set(file, sites)
    }

    const unexpected: string[] = []
    for (const [file, targets] of actual) {
      for (const target of targets) {
        if (!RENDER_DOMAIN_IMPORTS[file]?.includes(target)) {
          unexpected.push(`render/${file}: @kobato/server/${target} — not in RENDER_DOMAIN_IMPORTS`)
        }
      }
    }
    expect(unexpected, 'a new render→domains seam needs a RENDER_DOMAIN_IMPORTS row after auditing').toEqual([])
  })

  it('contains exactly the fifteen canonical domain directories and no legacy directories', () => {
    const dirs = readdirSync(`${SERVER_DIR}/domains`, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
    expect(dirs).toEqual([...EXPECTED_DOMAIN_NAMES].sort())
    expect(Object.keys(ALLOWED_CROSS_DOMAIN_IMPORTS).sort()).toEqual([...EXPECTED_DOMAIN_NAMES].sort())
  })

  it('rejects cross-domain imports to non-public files with a positive probe', () => {
    const probe: CrossDomainTarget[] = [
      { sourceDomain: 'media', targetDomain: 'identity', targetRelativePath: 'session-storage.ts' },
      { sourceDomain: 'media', targetDomain: 'publishing', targetRelativePath: 'internal/mutate.ts' },
    ]
    expect(nonPublicSurfaceTargets(probe)).toHaveLength(2)
    expect(
      nonPublicSurfaceTargets([
        { sourceDomain: 'media', targetDomain: 'identity', targetRelativePath: 'service.ts' },
        { sourceDomain: 'media', targetDomain: 'publishing', targetRelativePath: 'query.ts' },
        { sourceDomain: 'media', targetDomain: 'identity', targetRelativePath: 'types.ts' },
        { sourceDomain: 'media', targetDomain: 'publishing', targetRelativePath: 'model.ts' },
      ]),
    ).toEqual([])
  })

  it('routes every cross-domain import through service.ts, query.ts, types.ts, or model.ts only', () => {
    const offenders = nonPublicSurfaceTargets(crossDomainEntries(scanned)).map(
      (t) => `domains/${t.sourceDomain} -> domains/${t.targetDomain}/${t.targetRelativePath}`,
    )
    expect(offenders).toEqual([])
  })

  it('keeps cross-domain imports within the audited allowlist', () => {
    const edgeKey = (from: string, to: string): string => `${from}->${to}`
    const actual = new Map<string, string[]>()
    for (const entry of scanned) {
      if (entry.source.domain === null) {
        continue
      }
      const targetDomain = entry.target?.domain ?? null
      if (targetDomain === null || targetDomain === entry.source.domain) {
        continue
      }
      const key = edgeKey(entry.source.domain, targetDomain)
      const sites = actual.get(key) ?? []
      sites.push(`packages/server/src/${entry.path}: ${entry.specifier}`)
      actual.set(key, sites)
    }

    const { unexpected } = diffAuditedEdges(actual, ALLOWED_CROSS_DOMAIN_IMPORTS, edgeKey)
    expect(
      unexpected.flatMap(({ key, sites }) => {
        const [from, to] = key.split('->')
        return sites.map((site) => `${site} — domains/${from} → domains/${to} is not allowlisted`)
      }),
      'extend ALLOWED_CROSS_DOMAIN_IMPORTS only after auditing the new edge',
    ).toEqual([])
  })

  it('domains, pipelines, and controllers know no frontend framework and throw no Response control flow', () => {
    const inScope = (path: string) =>
      path.startsWith('domains/') || path.startsWith('http/pipelines/') || path.startsWith('http/controllers/')
    const bannedSpecifiers = new Set(['react-router'])
    const bannedImports = offendersOf(
      scanned.filter((entry) => inScope(entry.path) && bannedSpecifiers.has(entry.specifier)),
    )
    expect(
      bannedImports,
      'domains, http/pipelines, and http/controllers are framework-free — pipelines return the content signal union instead of throwing Response control flow',
    ).toEqual([])

    const bannedPatterns = [/throw\s+redirect\(/, /throw\s+new\s+Response\(/, /\bnotFound\(/, /\bredirectPermanent\(/]
    const probeSnippets = [
      "throw redirect('/admin/setup', { status: 303 })",
      "throw new Response('Not Found', { status: 404 })",
      'notFound()',
      "redirectPermanent('/posts/x')",
    ]
    for (const snippet of probeSnippets) {
      expect(
        bannedPatterns.some((pattern) => pattern.test(snippet)),
        `the control-flow pin must catch: ${snippet}`,
      ).toBe(true)
    }

    const controlFlow: string[] = []
    for (const file of walkFiles(SERVER_DIR)) {
      const path = file.slice(SERVER_DIR.length + 1)
      if (!inScope(path)) {
        continue
      }
      const source = readSource(file)
      for (const pattern of bannedPatterns) {
        if (pattern.test(source)) {
          controlFlow.push(`packages/server/src/${path}: matches ${pattern.source}`)
        }
      }
    }
    expect(
      controlFlow,
      'procedure control flow is wire-shaped: return a ContentRedirectSignal or throw ORPCError — never a Response',
    ).toEqual([])
  })

  it('controllers and pipelines never import drizzle, sqlite, or duckdb drivers directly', () => {
    const offenders: string[] = []
    for (const file of walkFiles(SERVER_DIR)) {
      const path = file.slice(SERVER_DIR.length + 1)
      if (!path.startsWith('http/controllers/') && !path.startsWith('http/pipelines/')) {
        continue
      }
      if (
        importsOf(file).some(
          (entry) =>
            entry.value &&
            (entry.specifier === 'drizzle-orm' ||
              entry.specifier === 'node:sqlite' ||
              entry.specifier === '@duckdb/node-api'),
        )
      ) {
        offenders.push(`packages/server/src/${path}: direct query builder or transaction call`)
      }
    }
    expect(
      offenders,
      'HTTP handlers call domain operations or db operation functions; query construction belongs inside @kobato/db',
    ).toEqual([])
  })
})
