import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path/posix'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = process.cwd()

const PROCESS_ENTRIES = ['packages/server/src/bootstrap/start-kobato.ts', 'apps/kobato/src/zod-message-ids.ts']

const WRAPPER_DIRS = ['apps/kobato/tests/utils/setup', 'packages/server/tests/utils/setup']

const PRELOAD_CONFIG = 'apps/kobato/src/zod-config.ts'

const SPA_ENTRY = 'apps/kobato/src/root.tsx'

const API_SRC = join(REPO_ROOT, 'packages/api/src')

const INSTALLER = 'packages/api/src/contracts/primitives.ts'

const INSTALLER_BODY = /export function installZodMessageIds\([^)]*\)[^\n{]*\{[\s\S]*?\n\}\n/

const INSTALL_CALL = /\binstallZodMessageIds\(/

const ZOD_CONFIG = /\bz\.config\(/

function readRepoFile(file: string): string {
  return readFileSync(join(REPO_ROOT, file), 'utf8')
}

function wrapperFiles(dir: string): string[] {
  return readdirSync(join(REPO_ROOT, dir))
    .filter((name) => name.endsWith('.ts'))
    .map((name) => `${dir}/${name}`)
}

function sources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      sources(full, out)
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

describe('Zod message-id error map', () => {
  it('is installed by every process entry and every setup wrapper that renders kobato schemas', () => {
    const wrappers = WRAPPER_DIRS.flatMap(wrapperFiles)
    expect(wrappers.length).toBeGreaterThan(WRAPPER_DIRS.length)
    const missing = [...PROCESS_ENTRIES, ...wrappers].filter((file) => !INSTALL_CALL.test(readRepoFile(file)))

    expect(missing, 'a process that never installs the map answers Zod default issues in English').toEqual([])
  })

  it('is defined but never installed by the public api package', () => {
    const installer = readRepoFile(INSTALLER)
    expect(installer, 'the installer must stay a top-level function').toMatch(INSTALLER_BODY)

    const offenders = sources(API_SRC).flatMap((file) => {
      const relative = file.slice(REPO_ROOT.length + 1)
      const text = readFileSync(file, 'utf8')
      const moduleScope = relative === INSTALLER ? text.replace(INSTALLER_BODY, '') : text
      return INSTALL_CALL.test(moduleScope) || ZOD_CONFIG.test(moduleScope) ? [relative] : []
    })

    expect(offenders, 'importing @kobato/api must not touch the consumer’s Zod configuration').toEqual([])
  })

  it('reaches the browser right after the import-free config module that runs before Zod loads', () => {
    expect(readRepoFile(PRELOAD_CONFIG)).not.toMatch(/^\s*import\b/m)
    expect(readRepoFile(SPA_ENTRY).startsWith("import '@/zod-config'\nimport '@/zod-message-ids'\n")).toBe(true)
  })
})
