import { REPO_ROOT } from '@kobato/test/repo-root'
import { readRaw, readSource, walkFiles } from '@tests/arch/repo-files'
import { importDeclarations } from '@tests/arch/repo-imports'
import { readdirSync } from 'node:fs'
import { join } from 'node:path/posix'
import { describe, expect, it } from 'vitest'

const PROCESS_ENTRIES = ['packages/server/src/bootstrap/start-kobato.ts', 'apps/kobato/src/zod-message-ids.ts']

const WRAPPER_DIRS = ['apps/kobato/tests/utils/setup', 'packages/server/tests/utils/setup']

const PRELOAD_CONFIG = 'apps/kobato/src/zod-config.ts'

const SPA_ENTRY = 'apps/kobato/src/root.tsx'

const API_SRC = 'packages/api/src'

const INSTALLER = 'packages/api/src/contracts/zod-message-ids.ts'

const INSTALLER_BODY = /export function installZodMessageIds\([^)]*\)[^\n{]*\{[\s\S]*?\n\}\n/

const INSTALL_CALL = /\binstallZodMessageIds\(/

const ZOD_CONFIG = /\bz\.config\(/

function wrapperFiles(dir: string): string[] {
  return readdirSync(join(REPO_ROOT, dir))
    .filter((name) => name.endsWith('.ts'))
    .map((name) => `${dir}/${name}`)
}

describe('Zod message-id error map', () => {
  it('is installed by every process entry and every setup wrapper that renders kobato schemas', () => {
    const wrappers = WRAPPER_DIRS.flatMap(wrapperFiles)
    expect(wrappers.length).toBeGreaterThan(WRAPPER_DIRS.length)
    const missing = [...PROCESS_ENTRIES, ...wrappers].filter((file) => !INSTALL_CALL.test(readRaw(file)))

    expect(missing, 'a process that never installs the map answers Zod default issues in English').toEqual([])
  })

  it('is defined but never installed by the public api package', () => {
    const installer = readRaw(INSTALLER)
    expect(installer, 'the installer must stay a top-level function').toMatch(INSTALLER_BODY)

    const offenders = walkFiles(API_SRC, { extensions: ['.ts', '.tsx'] }).flatMap((file) => {
      const text = readRaw(file)
      const moduleScope = file === INSTALLER ? text.replace(INSTALLER_BODY, '') : text
      return INSTALL_CALL.test(moduleScope) || ZOD_CONFIG.test(moduleScope) ? [file] : []
    })

    expect(offenders, 'importing @kobato/api must not touch the consumer’s Zod configuration').toEqual([])
  })

  it('reaches the browser right after the import-free config module that runs before Zod loads', () => {
    expect(importDeclarations(readSource(PRELOAD_CONFIG))).toEqual([])
    expect(importDeclarations(readSource(SPA_ENTRY)).slice(0, 2)).toEqual([
      expect.objectContaining({ kind: 'side-effect', specifier: '@/zod-config' }),
      expect.objectContaining({ kind: 'side-effect', specifier: '@/zod-message-ids' }),
    ])
  })
})
