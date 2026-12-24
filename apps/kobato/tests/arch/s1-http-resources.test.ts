import { readRaw, readSource, walkFiles } from '@tests/arch/repo-files'
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const STREAM_SIDECAR_PATTERN =
  /RESOURCE_STREAM_HEADER|x-kobato-resource-stream|resource-stream|takeResourceStream|recoverLeakedResponse|recoverResponseCause/
const BLOB_RESOURCE_ENVELOPE_SCHEMA =
  /z\.literal\('ok'\)[\s\S]{0,160}z\.instanceof\(Blob\)|kind:\s*['"]redirect['"][\s\S]{0,120}cacheControl/

function findOffenders(files: readonly { path: string; source: string }[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(file.source)).map((file) => file.path)
}

function sourceTree(root: string): { path: string; source: string }[] {
  return walkFiles(root, { extensions: ['.ts', '.tsx'], missing: 'skip' })
    .filter((file) => !file.includes('/tests/'))
    .map((file) => ({ path: file, source: readSource(file) }))
}

describe('S1 plain-HTTP resource boundary', () => {
  const RETIRED_FILES = [
    'packages/api/src/client/resource-stream.ts',
    'packages/server/src/http/leaked-response.ts',
    'packages/server/src/http/media-resource.ts',
    'packages/server/src/http/pipelines/resource-read.ts',
    'packages/api/src/contracts/public/storage.ts',
    'packages/api/src/contracts/public/fonts.ts',
    'packages/api/src/contracts/public/feeds.ts',
    'packages/api/src/contracts/public/sitemap.ts',
    'packages/api/src/contracts/public/branding.ts',
    'packages/server/src/http/controllers/public/branding.controller.ts',
    'packages/server/src/http/controllers/public/feeds.controller.ts',
    'packages/server/src/http/controllers/public/fonts.controller.ts',
    'packages/server/src/http/controllers/public/sitemap.controller.ts',
    'packages/server/src/http/controllers/public/storage.controller.ts',
    'apps/sayaka/src/server/resource-response.ts',
    'apps/sayaka/src/server/png-route.ts',
    'apps/sayaka/src/routes/storage.ts',
    'apps/sayaka/src/routes/feed.ts',
    'apps/sayaka/src/routes/sitemap-xml.ts',
  ]

  it('has deleted the stream-capture, leaked-response and RPC resource envelope modules', () => {
    for (const file of RETIRED_FILES) {
      expect(existsSync(file), `${file} must stay deleted`).toBe(false)
    }
  })

  it('detects stream side-channel markers with positive probes', () => {
    const offenders = findOffenders(
      [
        { path: 'a.ts', source: "headers.set('x-kobato-resource-stream', '200')" },
        { path: 'b.ts', source: "import { RESOURCE_STREAM_HEADER } from './resource-stream'" },
        { path: 'c.ts', source: 'const stream = ctx.takeResourceStream("public.storage.object")' },
        { path: 'd.ts', source: 'return recoverLeakedResponse(err, c)' },
        { path: 'ok.ts', source: 'return new Response(stream, { status: 206, headers })' },
      ],
      STREAM_SIDECAR_PATTERN,
    )
    expect(offenders).toEqual(['a.ts', 'b.ts', 'c.ts', 'd.ts'])
  })

  it('detects Blob/redirect resource envelopes on contracts with a positive probe', () => {
    const offenders = findOffenders(
      [
        {
          path: 'contract-probe.ts',
          source:
            "z.object({ kind: z.literal('ok'), contentType: z.string(), body: z.instanceof(Blob), etag: z.string() })",
        },
        { path: 'ok.ts', source: 'z.object({ thumbhash: z.string().nullable() })' },
      ],
      BLOB_RESOURCE_ENVELOPE_SCHEMA,
    )
    expect(offenders).toEqual(['contract-probe.ts'])
  })

  it('keeps all api contracts, server domains/controllers and sayaka free of stream side-channels and Blob RPC outputs', () => {
    const files = [
      ...sourceTree('packages/api/src/contracts'),
      ...sourceTree('packages/server/src/domains'),
      ...sourceTree('packages/server/src/http/controllers'),
      ...sourceTree('apps/sayaka/src'),
    ]
    expect(findOffenders(files, STREAM_SIDECAR_PATTERN)).toEqual([])
    expect(findOffenders(files, BLOB_RESOURCE_ENVELOPE_SCHEMA)).toEqual([])
  })

  it('keeps domains off client serialization and keeps create-server-client free of fake Response synthesis', () => {
    for (const file of walkFiles('packages/server/src/domains', { extensions: ['.ts'], missing: 'skip' })) {
      const source = readSource(file)
      expect(source.includes('rpc-serialization'), `${file} imports rpc-serialization`).toBe(false)
    }
    const client = readRaw('packages/api/src/client/create-server-client.ts')
    expect(client).not.toMatch(/new Response\(\s*null/)
  })

  it('serves public resources on canonical URLs from http/public-resources.ts without RPC resource handlers', () => {
    const route = readSource('packages/server/src/http/public-resources.ts')
    for (const literal of [
      "'/feed'",
      "'/feed/atom'",
      "'/sitemap.xml'",
      "'/images/og/:filename'",
      "'/images/calendar/:year/:filename'",
      "'/images/avatar/:filename'",
      "'/storage/*'",
      "'/admin/music/proxy/cover'",
      "'/admin/music/proxy/audio'",
    ]) {
      expect(route).toContain(literal)
    }
    expect(route).not.toContain("searchParams.get('path')")
  })
})
