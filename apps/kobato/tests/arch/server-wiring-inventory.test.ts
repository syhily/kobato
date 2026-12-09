import { readSource, walkFiles } from '@tests/arch/repo-files'
import { importsOf, isRuntimeImport } from '@tests/arch/repo-imports'
import { resolveImport } from '@tests/arch/workspace-specifier'
import { describe, expect, it } from 'vitest'

const SERVER_DIR = 'packages/server/src'
const COMPOSITION_ROOT = 'bootstrap/start-kobato.ts'
const PARITY_TEST = 'packages/server/tests/unit/server/infra/job-registry-parity.test.ts'

const SETTER_NAME = '(?:wire[A-Z][A-Za-z0-9]*|setJobHandleGetter)'
const SETTER_NAME_EXACTLY = new RegExp(`^${SETTER_NAME}$`)
const FUNCTION_DECLARATION = new RegExp(`export (?:async )?function (${SETTER_NAME})\\(`, 'g')
const CONST_DECLARATION = new RegExp(`export const (${SETTER_NAME})\\b`, 'g')
const EXPORT_LIST = /export \{([^}]*)\}/g
const REGISTER_JOB_CALL = /\bregisterJob\(/

const ARMING_MODULE: Record<string, string> = {
  wireSessionStorageDb: 'bootstrap/db-lifecycle.ts',
  wireJobRunRecorder: 'bootstrap/db-lifecycle.ts',
  wireJobFailureNotifier: 'bootstrap/db-lifecycle.ts',
  setJobHandleGetter: 'bootstrap/db-lifecycle.ts',
  wireBackupSnapshots: 'bootstrap/db-lifecycle.ts',
  wireBackupEncryption: 'bootstrap/db-lifecycle.ts',
  wireWebmentionPostPublishHook: 'bootstrap/db-lifecycle.ts',
  wireS3Migration: 'bootstrap/db-lifecycle.ts',
  wireRestoreMachine: 'bootstrap/db-lifecycle.ts',
  wireAccessLogBatcher: 'bootstrap/analytics-lifecycle.ts',
  wireDeviceEnvBeaconBatcher: 'bootstrap/analytics-lifecycle.ts',
  wireAnalyticsQueryTelemetry: 'bootstrap/analytics-lifecycle.ts',
  wirePostPublishHook: 'domains/webmentions/enqueue.ts',
  wireContentRenderWarmup: 'render/warmup/content-cache.ts',
}

const files = walkFiles(SERVER_DIR)
const sources = new Map(files.map((file) => [file, readSource(file)]))

function exportedSetterNames(source: string): string[] {
  const names = [
    [...source.matchAll(FUNCTION_DECLARATION)].map((match) => match[1]!),
    [...source.matchAll(CONST_DECLARATION)].map((match) => match[1]!),
  ].flat()
  for (const match of source.matchAll(EXPORT_LIST)) {
    for (const entry of match[1]!.split(',')) {
      const trimmed = entry.trim()
      const exported = trimmed.includes(' as ') ? trimmed.slice(trimmed.lastIndexOf(' as ') + 4) : trimmed
      if (SETTER_NAME_EXACTLY.test(exported)) {
        names.push(exported)
      }
    }
  }
  return [...new Set(names)]
}

const setters = files.flatMap((file) => exportedSetterNames(sources.get(file)!).map((name) => ({ name, file })))

const setterNames = new Set(Object.keys(ARMING_MODULE))

function localSetterBindings(clause: string): Array<[string, string]> {
  const body = clause.trim().replace(/^type\s+/, '')
  const openAt = body.indexOf('{')
  const closeAt = body.lastIndexOf('}')
  if (openAt === -1 || closeAt === -1) {
    return []
  }
  const pairs: Array<[string, string]> = []
  for (const entry of body.slice(openAt + 1, closeAt).split(',')) {
    const trimmed = entry.trim()
    if (trimmed === '') {
      continue
    }
    const asAt = trimmed.indexOf(' as ')
    const imported = (asAt === -1 ? trimmed : trimmed.slice(0, asAt)).trim().replace(/^type\s+/, '')
    const local = (asAt === -1 ? trimmed : trimmed.slice(asAt + 4)).trim()
    pairs.push([imported, local])
  }
  return pairs
}

const setterBindingsByFile = new Map(
  files.map((file) => [
    file,
    (() => {
      const byImported = new Map<string, string[]>()
      for (const occurrence of importsOf(file)) {
        if (occurrence.clause === null) {
          continue
        }
        for (const [imported, local] of localSetterBindings(occurrence.clause)) {
          if (!setterNames.has(imported)) {
            continue
          }
          const locals = byImported.get(imported) ?? []
          locals.push(local)
          byImported.set(imported, locals)
        }
      }
      return byImported
    })(),
  ]),
)

const registerJobFiles = files
  .filter((file) => file !== `${SERVER_DIR}/infra/job-registry.ts`)
  .filter((file) => REGISTER_JOB_CALL.test(sources.get(file)!))

function callSiteFiles(name: string): string[] {
  const canonicalPattern = new RegExp(`\\b${name}\\(`, 'g')
  const declarationPattern = new RegExp(`export (?:async )?function ${name}\\(`, 'g')
  return files.filter((file) => {
    const source = sources.get(file)!
    const declared = [...source.matchAll(declarationPattern)].length
    const aliasCalls = (setterBindingsByFile.get(file)?.get(name) ?? []).flatMap((local) =>
      [...source.matchAll(new RegExp(`\\b${local}\\(`, 'g'))].map(() => local),
    ).length
    const canonicalCalls = [...source.matchAll(canonicalPattern)].length
    return canonicalCalls + aliasCalls - declared > 0
  })
}

const ENTRY = `${SERVER_DIR}/${COMPOSITION_ROOT}`

const reachableFromCompositionRoot = (() => {
  const reachable = new Set<string>([ENTRY])
  const queue = [ENTRY]
  while (queue.length > 0) {
    const file = queue.pop()!
    for (const occurrence of importsOf(file)) {
      if (!isRuntimeImport(occurrence)) {
        continue
      }
      const target = resolveImport(file, occurrence.specifier)
      if (target !== null && !reachable.has(target)) {
        reachable.add(target)
        queue.push(target)
      }
    }
  }
  return reachable
})()

describe('server wiring inventory', () => {
  it('every exported wire* / setJobHandleGetter setter carries an arming-module row', () => {
    const missing = setters.filter(({ name }) => !(name in ARMING_MODULE)).map(({ name, file }) => `${file}: ${name}`)
    expect(
      missing,
      'a new boot-wiring setter needs an ARMING_MODULE row naming the one module the boot arms it from',
    ).toEqual([])
  })

  it('every arming-module row names a setter that still exists', () => {
    const declared = new Set(setters.map(({ name }) => name))
    const stale = Object.keys(ARMING_MODULE).filter((name) => !declared.has(name))
    expect(stale, 'drop the stale ARMING_MODULE row — the setter is gone from packages/server/src').toEqual([])
  })

  it('every setter is armed from exactly one module and it is the row', () => {
    const offenders = setters.flatMap(({ name }) => {
      const expected = ARMING_MODULE[name]
      if (expected === undefined) {
        return []
      }
      const rows = callSiteFiles(name).map((file) => file.slice(SERVER_DIR.length + 1))
      return rows.length === 1 && rows[0] === expected ? [] : [`${name}: armed from [${rows.join(', ')}]`]
    })
    expect(
      offenders,
      'wiring setters have one arming call site — arm it from the module the table names, or move the row with the call',
    ).toEqual([])
  })

  it('every arming module is reachable from the composition root through static and boot-step dynamic imports', () => {
    const unreachable = Object.entries(ARMING_MODULE)
      .map(([name, module]) => ({ name, path: `${SERVER_DIR}/${module}` }))
      .filter(({ path }) => !reachableFromCompositionRoot.has(path))
      .map(({ name, path }) => `${name}: ${path}`)
    expect(
      unreachable,
      'an arming module the composition root never loads arms nothing in production — reach it from start-kobato through a static import or a boot-step dynamic import',
    ).toEqual([])
  })

  it('every registerJob module is imported by the parity test', () => {
    const paritySpecifiers = new Set(importsOf(PARITY_TEST).map((occurrence) => occurrence.specifier))
    const missing = registerJobFiles
      .map((file) => `@kobato/server/${file.slice(SERVER_DIR.length + 1).replace(/\.tsx?$/, '')}`)
      .filter((specifier) => !paritySpecifiers.has(specifier))
    expect(
      missing,
      'a registering module must be imported by job-registry-parity.test.ts, or its job is invisible to the parity pin',
    ).toEqual([])
  })

  it('every registerJob module is reachable from the composition root', () => {
    const unreachable = registerJobFiles
      .map((file) => file.slice(SERVER_DIR.length + 1))
      .filter((module) => !reachableFromCompositionRoot.has(`${SERVER_DIR}/${module}`))
    expect(
      unreachable,
      'a registerJob module the composition root never loads registers nothing in production — import it from start-kobato through a static import or a boot-step dynamic import',
    ).toEqual([])
  })
})
