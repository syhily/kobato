import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const CONTENT_CONTRACT_FILE = 'packages/api/src/contracts/public/content.ts'
const SAYAKA_SERVER_DIR = 'apps/sayaka/src/server'
const SDK_SRC_DIR = 'packages/sdk/src'

const OK_ENVELOPE_PATTERN = /kind:\s*z\.literal\('ok'\)[\s\S]{0,160}(etag|payload|listing)/
const LEGACY_UNWRAP_FN_PATTERN =
  /\b(unwrapListing|unwrapListingPayload|unwrapDetail|respondListingPayload|loadDetailWithExtras|sinkUnhandledRejection)\b/

function findMatches(files: readonly { path: string; source: string }[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(file.source)).map((file) => file.path)
}

function readDir(dir: string): { path: string; source: string }[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
    .map((entry) => ({ path: `${dir}/${entry.name}`, source: readFileSync(`${dir}/${entry.name}`, 'utf8') }))
}

function findNonServerSdkHonoFiles(): string[] {
  const offenders: string[] = []
  for (const entry of readdirSync(SDK_SRC_DIR, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.ts')) {
      continue
    }
    const full = `${SDK_SRC_DIR}/${entry.name}`
    const source = readFileSync(full, 'utf8')
    if (/from\s+['"]hono(?:\/[^'"]*)?['"]/.test(source) || source.includes('KobatoHonoOptions')) {
      offenders.push(full)
    }
  }
  return offenders
}

describe('M2 read envelope and SDK boundary guards', () => {
  it('detects pure ok-envelope schemas with a positive probe', () => {
    const probe = "z.object({ kind: z.literal('ok'), etag: z.string(), payload: detailSchema })"
    expect(findMatches([{ path: 'probe.ts', source: probe }], OK_ENVELOPE_PATTERN)).toEqual(['probe.ts'])
    expect(
      findMatches(
        [{ path: 'ok.ts', source: 'z.union([contentRedirectSignalSchema, postDetailPayloadSchema])' }],
        OK_ENVELOPE_PATTERN,
      ),
    ).toEqual([])
  })

  it('keeps public content contracts free of { kind: ok, etag, payload/listing } envelopes', () => {
    const source = readFileSync(CONTENT_CONTRACT_FILE, 'utf8')
    expect(findMatches([{ path: CONTENT_CONTRACT_FILE, source }], OK_ENVELOPE_PATTERN)).toEqual([])
  })

  it('detects legacy unwrap helpers with a positive probe', () => {
    expect(
      findMatches([{ path: 'probe.ts', source: 'export function unwrapListing() {}' }], LEGACY_UNWRAP_FN_PATTERN),
    ).toEqual(['probe.ts'])
  })

  it('keeps sayaka server modules free of unwrap.ts and legacy listing/detail envelope unwrappers', () => {
    const files = readDir(SAYAKA_SERVER_DIR)
    expect(files.map((file) => file.path)).not.toContain(`${SAYAKA_SERVER_DIR}/unwrap.ts`)
    expect(findMatches(files, LEGACY_UNWRAP_FN_PATTERN)).toEqual([])
  })

  it('keeps KobatoHonoOptions and Hono imports out of root sdk source modules', () => {
    expect(findNonServerSdkHonoFiles()).toEqual([])
  })
})
