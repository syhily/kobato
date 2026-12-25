import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import {
  MIN_NODE_VERSION,
  RELEASE_LAYOUT,
  RELEASE_LAYOUT_ID,
  releaseTarget,
} from '@kobato/server/infra/distribution/layout'
import { RELEASE_STORE } from '@kobato/server/infra/distribution/release-store'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { readRaw } from '@tests/arch/repo-files'
import { importsOf, isRuntimeImport } from '@tests/arch/repo-imports'
import { resolveImport } from '@tests/arch/workspace-specifier'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const LAYOUT_MODULE = 'packages/server/src/infra/distribution/layout.ts'

interface Party {
  file: string
  names: string[]
  forbiddenLiterals?: string[]
}

const READERS: Party[] = [
  {
    file: 'apps/kobato/src/server/client-assets-root.ts',
    names: ['RELEASE_LAYOUT.client', 'releaseResource'],
    forbiddenLiterals: [`join(import.meta.dirname, 'client')`],
  },
  {
    file: 'packages/server/src/infra/db/paths.ts',
    names: ['RELEASE_LAYOUT.drizzle', 'releaseResource'],
    forbiddenLiterals: [`'drizzle'`],
  },
  {
    file: 'packages/server/src/domains/observability/assets.ts',
    names: ['RELEASE_LAYOUT.observability', 'releaseResource'],
    forbiddenLiterals: [`'observability'`],
  },
  {
    file: 'packages/server/src/infra/image/process-pool.ts',
    names: ['RELEASE_LAYOUT.worker', 'releaseResource'],
  },
  {
    file: 'packages/server/src/infra/distribution/restart.ts',
    names: ['RELEASE_LAYOUT.serverCli', 'RELEASE_STORE.currentLink'],
  },
]

const WRITERS: Party[] = [
  {
    file: 'tools/pack/src/dist/build.ts',
    names: [
      'RELEASE_LAYOUT.server',
      'RELEASE_LAYOUT.client',
      'RELEASE_LAYOUT.drizzle',
      'RELEASE_LAYOUT.observability',
      'RELEASE_LAYOUT.natives',
      'RELEASE_LAYOUT.manifest',
      'releaseName',
      'releaseTarget',
    ],
  },
  {
    file: 'tools/pack/src/dist/manifest.ts',
    names: ['RELEASE_LAYOUT.manifest', 'RELEASE_LAYOUT_ID', 'MIN_NODE_VERSION', 'releaseTarget'],
  },
  {
    file: 'tools/pack/src/instance/release-instance.ts',
    names: ['RELEASE_LAYOUT.serverCli', 'RELEASE_LAYOUT.serverEntry', 'RELEASE_LAYOUT.manifest', 'RELEASE_LAYOUT_ID'],
  },
]

function importsReleaseLayout(file: string): boolean {
  return importsOf(file).some(
    (occurrence) => isRuntimeImport(occurrence) && resolveImport(file, occurrence.specifier) === LAYOUT_MODULE,
  )
}

describe('contract: release layout', () => {
  it('pins the layout paths, the layout id, and the node floor in the shared module', () => {
    expect(RELEASE_LAYOUT).toEqual({
      manifest: 'manifest.json',
      server: 'server',
      serverEntry: 'server/index.js',
      serverCli: 'server/cli.js',
      worker: 'server/process-worker.js',
      client: 'client',
      drizzle: 'drizzle',
      observability: 'observability',
      natives: 'natives',
    })
    expect(RELEASE_LAYOUT_ID).toBe('kobato-release')
    expect(MIN_NODE_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
    expect(releaseTarget()).toBe(`${process.platform}-${process.arch}`)
    expect(RELEASE_STORE.releasesDir).toBe('releases')
    expect(RELEASE_STORE.currentLink).toBe('current')
  })

  it('the declared Node floor is the one the repository engines field asks for', () => {
    const pkg: unknown = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf-8'))
    const engines = testFixture<{ engines?: { node?: string } }>(pkg).engines?.node
    expect(engines).toBe(`>=${MIN_NODE_VERSION}`)
  })

  it('every reader takes its release paths from the layout module, never a literal', () => {
    for (const { file, names, forbiddenLiterals } of READERS) {
      expect(importsReleaseLayout(file), `${file} must import the release layout`).toBe(true)
      const source = readRaw(file)
      for (const name of names) {
        expect(source, `${file} must reference ${name}`).toContain(name)
      }
      for (const literal of forbiddenLiterals ?? []) {
        expect(source, `${file} must not hardcode ${literal} (owned by ${LAYOUT_MODULE})`).not.toContain(literal)
      }
    }
  })

  it('the packaging pipeline writes the layout the readers open', () => {
    for (const { file, names } of WRITERS) {
      expect(importsReleaseLayout(file), `${file} must import the release layout`).toBe(true)
      const source = readRaw(file)
      for (const name of names) {
        expect(source, `${file} must reference ${name}`).toContain(name)
      }
    }
  })

  it('the manifest schema pins the layout id and the target shape', () => {
    const source = readRaw(LAYOUT_MODULE)
    expect(source).toContain('layout: z.literal(RELEASE_LAYOUT_ID)')
    expect(source).toMatch(/target: z\.string\(\)\.trim\(\)\.min\(1\)/)
    expect(source).toMatch(/sha256: z\s*\.string\(\)\s*\.trim\(\)\s*\.regex\(\/\^\[0-9a-f\]\{64\}\$\/\)/)
  })
})
